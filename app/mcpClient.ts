// Browser-side MCP client. In the CloudHub (static-export) deployment the Mule
// host serves /api/mcp/<server> as a THIN passthrough (it can't consume the MCP
// SSE stream itself), so the handshake — initialize → capture mcp-session-id →
// tools/call → parse the SSE `data:` line — happens here in the browser.
//
// In local `next dev` the /api/mcp route handler still answers the old
// { server, tool, args } shape; callTool() detects that and uses it directly.
// So the same call sites work in both environments.

export type ToolResult = { ok: boolean; ms?: number; data?: unknown; error?: string; server?: string; tool?: string };

// Pull the JSON-RPC object out of an SSE body ("event: message\ndata: {...}").
function parseSse(text: string): any {
  const line = text.split("\n").find((l) => l.startsWith("data:"));
  if (!line) {
    // Some servers answer plain JSON (no SSE framing) — try that too.
    try { return JSON.parse(text); } catch { return null; }
  }
  try { return JSON.parse(line.slice(5).trim()); } catch { return null; }
}

// Do one MCP tool call against the thin Mule proxy at /api/mcp/<server>.
async function viaProxy(server: string, tool: string, args: Record<string, unknown>): Promise<ToolResult> {
  const base = `/api/mcp/${server}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };

  // 1) initialize → capture mcp-session-id from the response header
  const initRes = await fetch(base, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "care-console", version: "1.0" } },
    }),
  });
  const sid = initRes.headers.get("mcp-session-id") ?? "";
  await initRes.text().catch(() => ""); // drain

  // 2) tools/call over that session
  const callRes = await fetch(base, {
    method: "POST",
    headers: sid ? { ...headers, "mcp-session-id": sid } : headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  const rpc = parseSse(await callRes.text());
  const raw = rpc?.result?.content?.[0]?.text ?? "";
  let parsed: unknown = null;
  try { parsed = JSON.parse(raw); } catch { parsed = raw || null; }
  return { ok: !rpc?.result?.isError && parsed != null, data: parsed, server, tool };
}

// Single entry point used by the app. Tries the local dev route first (which
// answers the { server, tool, args } shape); if that path isn't present
// (static/CloudHub build → 404/405), falls back to the browser handshake.
let useProxy: boolean | null = null;

export async function callTool(server: string, tool: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const started = performance.now();
  if (useProxy !== true) {
    try {
      const res = await fetch("/api/mcp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ server, tool, args }),
      });
      if (res.ok) {
        const j = await res.json();
        // The dev route returns { ok, data, ... }. If it looks right, use it.
        if (j && (j.ok !== undefined || j.data !== undefined)) {
          useProxy = false;
          return { ...j, ms: j.ms ?? Math.round(performance.now() - started) };
        }
      }
      // Non-JSON / wrong shape → switch to proxy mode.
      useProxy = true;
    } catch {
      useProxy = true;
    }
  }
  const out = await viaProxy(server, tool, args);
  return { ...out, ms: Math.round(performance.now() - started) };
}

// Batch helper (Patients/Queue pages fire many reads at once).
export async function callBatch(calls: { server: string; tool: string; args?: Record<string, unknown> }[]): Promise<{ ok: boolean; ms: number; results: ToolResult[]; error?: string }> {
  const started = performance.now();
  const results = await Promise.all(calls.map((c) => callTool(c.server, c.tool, c.args ?? {})));
  return { ok: true, ms: Math.round(performance.now() - started), results };
}
