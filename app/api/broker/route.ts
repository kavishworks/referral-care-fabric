// Server-side A2A client for the Agent Fabric brokers. The browser hits this
// route; this route POSTs the JSON-RPC A2A envelope to the CloudHub broker and
// returns the clean task result. Keeps CORS + the broker host off the client.
//
// The three brokers live in one CloudHub app behind the private-space ingress
// gateway. Each broker is its own A2A endpoint (path).

const BROKER_BASE = "https://referral-care-fabric-broker-4spple.r1qvzt.usa-e2.cloudhub.io";

const BROKER_PATHS: Record<string, string> = {
  referral: "/referralBroker",
  payer: "/payer-broker",
  scheduler: "/scheduler-broker",
};

type BrokerRequest = { broker: string; text: string };

// A2A Message object needs the "kind":"message" discriminator or the broker
// rejects it with -32600 "Invalid params".
function a2aBody(text: string) {
  return {
    jsonrpc: "2.0",
    id: "1",
    method: "message/send",
    params: {
      message: {
        kind: "message",
        role: "user",
        messageId: `ui-${Date.now()}`,
        parts: [{ kind: "text", text }],
      },
    },
  };
}

// Pull a human-readable answer + state out of the A2A task response. On success
// the text is in result.artifacts[].parts[]; on failed/input-required it is in
// result.status.message.parts[].
function extract(rpc: {
  result?: {
    status?: { state?: string; message?: { parts?: { text?: string }[] } };
    artifacts?: { parts?: { text?: string }[] }[];
  };
  error?: { code?: number; message?: string };
}) {
  if (rpc?.error) return { state: "error", text: rpc.error.message ?? "broker error" };
  const r = rpc?.result;
  const state = r?.status?.state ?? "unknown";
  const artifactText = r?.artifacts?.flatMap((a) => a.parts ?? []).map((p) => p.text).filter(Boolean).join("\n\n");
  const statusText = r?.status?.message?.parts?.map((p) => p.text).filter(Boolean).join("\n\n");
  return { state, text: artifactText || statusText || "" };
}

export async function POST(request: Request) {
  const started = Date.now();
  try {
    const { broker, text } = (await request.json()) as BrokerRequest;
    const path = BROKER_PATHS[broker];
    if (!path) {
      return Response.json({ ok: false, error: `Unknown broker '${broker}'`, ms: Date.now() - started }, { status: 400 });
    }
    if (!text || !text.trim()) {
      return Response.json({ ok: false, error: "Empty prompt", ms: Date.now() - started }, { status: 400 });
    }

    const res = await fetch(BROKER_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(a2aBody(text)),
    });

    const rpc = await res.json().catch(() => null);
    if (!rpc) {
      return Response.json({ ok: false, error: `Broker returned non-JSON (HTTP ${res.status})`, ms: Date.now() - started }, { status: 502 });
    }

    const { state, text: answer } = extract(rpc);
    // Classify the outcome. A broker `failed` state is ambiguous: it can be a
    // real infra error OR a deliberate business escalation (e.g. auth pended/
    // denied → halt and route to human). Distinguish by the message: an
    // infra failure carries the generic "reasoning engine" string (or no text);
    // an escalation carries a substantive explanation.
    const infraError = /issue accessing reasoning engine|reasoning engine|unable to|internal error/i.test(answer) || !answer.trim();
    let outcome: "completed" | "escalated" | "error";
    if (state === "completed" || state === "input-required") outcome = "completed";
    else if (state === "failed" && !infraError) outcome = "escalated";
    else outcome = "error";
    const ok = outcome !== "error";
    return Response.json({ ok, outcome, broker, state, text: answer, raw: rpc.result ?? rpc, ms: Date.now() - started });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "broker call failed", ms: Date.now() - started }, { status: 502 });
  }
}
