"use client";

import { NETWORK_AGENTS, MCP_SERVERS } from "../data";
import { PageHead, Stat, Card, Pill } from "../ui";
import { IconHub, IconShield, IconDoc, IconCheck } from "../icons";

export default function Networks() {
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <PageHead eyebrow="Agent Fabric" title="Care Networks"
        sub="Registered agents and MCP tool servers participating in the fabric" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        <Stat label="Connected agents" value={String(NETWORK_AGENTS.length)} delta="3 organizations" deltaTone="ok" icon={<IconHub size={14} />} />
        <Stat label="MCP servers" value={String(MCP_SERVERS.length)} icon={<IconDoc size={14} />} />
        <Stat label="Registered tools" value={String(MCP_SERVERS.reduce((a, s) => a + s.tools.length, 0))} icon={<IconCheck size={14} />} />
        <Stat label="Broker uptime" value="99.98%" delta="30-day" deltaTone="ok" icon={<IconShield size={14} />} />
      </div>

      <Card icon={<IconHub />} title="Registered Agents" badge={`${NETWORK_AGENTS.length}`}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }}>
          {NETWORK_AGENTS.map(a => (
            <div key={a.key} style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
              <div style={{ height: 4, background: a.color }} />
              <div style={{ padding: 13 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <b style={{ fontSize: 13 }}>{a.name}</b>
                  <Pill label={a.status} t={a.status === "Healthy" ? "ok" : "warn"} />
                </div>
                <div style={{ fontSize: 11.5, color: "var(--mut)", marginTop: 2 }}>{a.org}</div>
                <div style={{ marginTop: 11, display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
                  <Row k="Owner type" v={a.kind} />
                  <Row k="Runtime" v={a.host} />
                  <Row k="MCP server" v={a.mcp} mono />
                  <Row k="Tools" v={String(a.tools)} />
                  <Row k="Avg. latency" v={a.latency} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card icon={<IconDoc />} title="MCP Tool Servers" badge={`${MCP_SERVERS.length}`}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {MCP_SERVERS.map(s => (
            <div key={s.name} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 13 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 26, height: 26, borderRadius: 6, background: "var(--surface-2)", border: "1px solid var(--border)",
                  display: "grid", placeItems: "center", color: "var(--brand)" }}><IconDoc size={14} /></span>
                <div style={{ flex: 1 }}>
                  <b style={{ fontSize: 13, fontFamily: "ui-monospace,Menlo,monospace" }}>{s.name}</b>
                  <div style={{ fontSize: 11.5, color: "var(--mut)" }}>Owner: {s.owner} · Gateway: <code style={{ color: "var(--ink-2)" }}>{s.gateway}</code></div>
                </div>
                <Pill label={s.status} t="ok" />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 11 }}>
                {s.tools.map(t => (
                  <span key={t} style={{ fontSize: 11, fontFamily: "ui-monospace,Menlo,monospace", color: "var(--ink-2)",
                    background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 4, padding: "3px 8px" }}>{t}()</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span style={{ color: "var(--mut)" }}>{k}</span>
      <span style={{ fontWeight: 600, fontFamily: mono ? "ui-monospace,Menlo,monospace" : "inherit", fontSize: mono ? 11.5 : 12 }}>{v}</span>
    </div>
  );
}
