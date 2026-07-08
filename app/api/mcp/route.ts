// Server-side MCP client. The browser hits this route; this route performs the
// MCP Streamable-HTTP handshake against the governed CloudHub gateway and returns
// clean JSON. Keeps CORS + SSE parsing off the client.

// Point straight at the MCP apps' own /mcp endpoints (the governed omnigateway
// route doubled the path to /mcp/mcp and 404'd). Clinical-records is on 5sc6y6-2.
const GATEWAYS: Record<string, string> = {
  "referral-auth": "https://referral-auth-fabric-mcp-app-4spple.5sc6y6-1.usa-e2.cloudhub.io/mcp",
  "clinical-records": "https://clinical-records-fabric-mcp-app-4spple.5sc6y6-2.usa-e2.cloudhub.io/mcp",
};

const MCP_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};

// Pull the JSON-RPC result out of an SSE body ("event: message\ndata: {...}")
function parseSse(text: string): unknown {
  const line = text.split("\n").find((l) => l.startsWith("data:"));
  if (!line) return null;
  try { return JSON.parse(line.slice(5).trim()); } catch { return null; }
}

// Read an SSE response body only until the first `data:` line arrives, then stop.
// The MCP server keeps the stream open, so we must not await full-body .text().
async function readFirstSseMessage(res: Response, timeoutMs = 12000): Promise<unknown> {
  if (!res.body) { const t = await res.text(); return parseSse(t); }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const dataLine = buf.split("\n").find((l) => l.startsWith("data:"));
      if (dataLine) { try { return JSON.parse(dataLine.slice(5).trim()); } catch { /* keep reading */ } }
    }
    return null;
  } finally {
    try { await reader.cancel(); } catch { /* ignore */ }
  }
}

async function initialize(base: string): Promise<string | null> {
  const res = await fetch(base, {
    method: "POST", headers: MCP_HEADERS,
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "care-console", version: "1.0" } },
    }),
  });
  const sid = res.headers.get("mcp-session-id");
  // consume+close the init stream so the connection doesn't dangle
  try { await res.body?.cancel(); } catch { /* ignore */ }
  return sid;
}

async function callTool(base: string, sid: string, name: string, args: Record<string, unknown>) {
  const res = await fetch(base, {
    method: "POST",
    headers: { ...MCP_HEADERS, "mcp-session-id": sid },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }),
  });
  const rpc = (await readFirstSseMessage(res)) as { result?: { content?: { text?: string }[]; isError?: boolean } } | null;
  const raw = rpc?.result?.content?.[0]?.text ?? "";
  let parsed: unknown = null;
  try { parsed = JSON.parse(raw); } catch { parsed = raw; }
  return { ok: !rpc?.result?.isError, data: parsed };
}

type Call = { server: string; tool: string; args?: Record<string, unknown> };

async function runOne({ server, tool, args }: Call) {
  const base = GATEWAYS[server];
  if (!base) return { ok: false, error: `Unknown server '${server}'`, server, tool };
  const sid = await initialize(base);
  if (!sid) return { ok: false, error: "No MCP session (init failed)", server, tool };
  const out = await callTool(base, sid, tool, args ?? {});
  return { ...out, server, tool };
}

export async function POST(request: Request) {
  const started = Date.now();
  try {
    const body = (await request.json()) as Call | { batch: Call[] };

    // Batch mode: many direct tool calls in one round trip (used by data pages).
    if ("batch" in body && Array.isArray(body.batch)) {
      const results = await Promise.all(body.batch.map(runOne));
      return Response.json({ ok: true, results, ms: Date.now() - started });
    }

    const out = await runOne(body as Call);
    return Response.json({ ...out, ms: Date.now() - started });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "call failed", ms: Date.now() - started }, { status: 502 });
  }
}
