"use client";

import { useEffect, useState } from "react";
import { PATIENT_RECORDS, type PatientRec } from "../data";
import { PageHead, Stat, Card, Pill } from "../ui";
import { IconUser, IconCase, IconHeart, IconDoc, IconFlask, IconCheck } from "../icons";
import { callBatch } from "../mcpClient";

type Live = {
  loading: boolean; ms?: number;
  history?: Record<string, unknown>; notes?: Record<string, unknown>; labs?: Record<string, unknown>;
  error?: string;
};

type DirRow = { mrn: string; conditions?: string; lastVisit?: string };

export default function Patients() {
  const [openMrn, setOpenMrn] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [dir, setDir] = useState<Record<string, DirRow>>({});
  const [dirState, setDirState] = useState<"loading" | "live" | "error">("loading");
  const [loadMs, setLoadMs] = useState(0);

  // On load: batch-fetch real clinical history for every MRN to enrich the directory.
  // Direct MCP calls — no agent. A visible loader stages the connection so it's
  // clear the data is fetched from the MCP server, not hardcoded.
  useEffect(() => {
    let cancelled = false;
    const start = performance.now();
    const clock = window.setInterval(() => !cancelled && setLoadMs(performance.now() - start), 80);
    (async () => {
      try {
        const [json] = await Promise.all([
          callBatch(PATIENT_RECORDS.map(p => ({
            server: "clinical-records", tool: "get_patient_history", args: { mrn: p.mrn },
          }))),
          // floor the perceived latency so the staged loader is legible
          new Promise(res => setTimeout(res, 2100)),
        ]);
        if (cancelled) return;
        const map: Record<string, DirRow> = {};
        for (const r of json.results ?? []) {
          const d = r?.data as { mrn?: unknown; conditions?: unknown; lastVisit?: unknown } | undefined;
          if (d && typeof d === "object" && Array.isArray(d.conditions)) {
            map[String(d.mrn)] = { mrn: String(d.mrn), conditions: (d.conditions as unknown[]).join(", "), lastVisit: String(d.lastVisit ?? "") };
          }
        }
        setDir(map); setDirState("live");
      } catch {
        if (!cancelled) setDirState("error");
      } finally {
        window.clearInterval(clock);
      }
    })();
    return () => { cancelled = true; window.clearInterval(clock); };
  }, []);

  // Direct MCP calls — NO agent. Fetch/display pattern.
  const loadClinical = async (mrn: string) => {
    setLive(prev => ({ ...prev, [mrn]: { loading: true } }));
    try {
      const [json] = await Promise.all([
        callBatch([
          { server: "clinical-records", tool: "get_patient_history", args: { mrn } },
          { server: "clinical-records", tool: "get_clinical_notes", args: { mrn } },
          { server: "clinical-records", tool: "get_lab_results", args: { mrn } },
        ]),
        new Promise(r => setTimeout(r, 1400)),
      ]);
      const byTool = (t: string) => json.results?.find((r) => r.tool === t)?.data as Record<string, unknown> | undefined;
      setLive(prev => ({ ...prev, [mrn]: {
        loading: false, ms: json.ms,
        history: byTool("get_patient_history"), notes: byTool("get_clinical_notes"), labs: byTool("get_lab_results"),
      } }));
    } catch (e) {
      setLive(prev => ({ ...prev, [mrn]: { loading: false, error: String(e) } }));
    }
  };

  const toggle = (mrn: string) => {
    if (openMrn === mrn) { setOpenMrn(null); return; }
    setOpenMrn(mrn);
    if (!live[mrn]) loadClinical(mrn);
  };

  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <PageHead eyebrow="Member 360" title="Patients"
        sub="Directory enriched live from clinical-records-mcp — direct tool calls, no agent"
        right={<span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11.5, color: "var(--mut)",
          border: "1px solid var(--border)", borderRadius: 6, padding: "6px 11px", background: "var(--surface)" }}>
          {dirState === "loading"
            ? <><span style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} /> Loading from <code style={{ color: "var(--ink-2)" }}>clinical-records-mcp</code></>
            : dirState === "live"
            ? <><span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--ok)" }} /> Live · <code style={{ color: "var(--ink-2)" }}>clinical-records-mcp</code></>
            : <>Source: <code style={{ color: "var(--ink-2)" }}>clinical-records-mcp</code></>}
        </span>} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        <Stat label="Active members" value={String(PATIENT_RECORDS.length)} icon={<IconUser size={14} />} />
        <Stat label="Open referrals" value={String(PATIENT_RECORDS.reduce((a, p) => a + p.openReferrals, 0))} icon={<IconCase size={14} />} />
        <Stat label="High-risk" value={String(PATIENT_RECORDS.filter(p => p.risk === "High").length)} delta="care-managed" deltaTone="bad" icon={<IconHeart size={14} />} />
        <Stat label="Avg. age" value={`${Math.round(PATIENT_RECORDS.reduce((a, p) => a + p.age, 0) / PATIENT_RECORDS.length)}`} icon={<IconUser size={14} />} />
      </div>

      {dirState === "loading"
        ? <FetchLoader ms={loadMs} count={PATIENT_RECORDS.length} />
        : (
      <Card icon={<IconUser />} title="Patient Directory" badge={`${PATIENT_RECORDS.length}`} pad={false}>
        <div style={{ animation: "fadein .35s ease" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ color: "var(--mut)", textAlign: "left" }}>
              {["Patient", "MRN", "Age / Sex", "Conditions (live)", "PCP", "Open", "Risk", "Clinical detail"].map(h => (
                <th key={h} style={{ fontWeight: 600, fontSize: 10.5, textTransform: "uppercase", letterSpacing: .3, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PATIENT_RECORDS.map(p => (
              <PatientRowGroup key={p.mrn} p={p} open={openMrn === p.mrn} live={live[p.mrn]}
                dir={dir[p.mrn]} dirState={dirState} onToggle={() => toggle(p.mrn)} />
            ))}
          </tbody>
        </table>
        </div>
      </Card>
        )}
    </div>
  );
}

function PatientRowGroup({ p, open, live, dir, dirState, onToggle }: {
  p: PatientRec; open: boolean; live?: Live; dir?: DirRow; dirState: "loading" | "live" | "error"; onToggle: () => void;
}) {
  const hasClinical = true; // all patients now have records on clinical-records-mcp
  return (
    <>
      <tr style={{ borderBottom: open ? "none" : "1px solid var(--border)", background: open ? "var(--info-bg)" : undefined }}>
        <td style={{ padding: "10px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--provider)", color: "#fff",
              display: "grid", placeItems: "center", fontSize: 10.5, fontWeight: 700, flexShrink: 0 }}>
              {p.name.split(" ").map(w => w[0]).join("")}
            </div>
            <span style={{ fontWeight: 600 }}>{p.name}</span>
          </div>
        </td>
        <td style={{ padding: "10px 14px", color: "var(--mut)", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 11.5 }}>{p.mrn}</td>
        <td style={{ padding: "10px 14px", color: "var(--ink-2)" }}>{p.age}{p.sex}</td>
        <td style={{ padding: "10px 14px", maxWidth: 220 }}>
          {dir?.conditions
            ? <span style={{ color: "var(--ink-2)" }}>{dir.conditions}</span>
            : dirState === "loading"
            ? <span style={{ display: "inline-block", width: 90, height: 9, borderRadius: 4, background: "var(--border)" }} />
            : <span style={{ color: "var(--mut-2)" }}>—</span>}
        </td>
        <td style={{ padding: "10px 14px", color: "var(--mut)" }}>{p.pcp}</td>
        <td style={{ padding: "10px 14px" }}>{p.openReferrals > 0 ? <b style={{ color: "var(--brand)" }}>{p.openReferrals}</b> : <span style={{ color: "var(--mut-2)" }}>0</span>}</td>
        <td style={{ padding: "10px 14px" }}><Pill label={p.risk} t={p.riskTone} /></td>
        <td style={{ padding: "10px 14px" }}>
          {hasClinical
            ? <button onClick={onToggle} style={{ border: "1px solid var(--border-2)", background: open ? "var(--brand)" : "var(--surface)",
                color: open ? "#fff" : "var(--brand)", cursor: "pointer", fontFamily: "inherit", fontSize: 11.5, fontWeight: 600,
                borderRadius: 4, padding: "4px 10px", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <IconDoc size={13} /> {open ? "Hide" : "Load live"}
              </button>
            : <span style={{ fontSize: 11, color: "var(--mut-2)" }}>No records</span>}
        </td>
      </tr>
      {open && (
        <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--surface-2)" }}>
          <td colSpan={8} style={{ padding: "0 14px 14px" }}>
            <ClinicalDrawer live={live} />
          </td>
        </tr>
      )}
    </>
  );
}

function ClinicalDrawer({ live }: { live?: Live }) {
  if (!live || live.loading) {
    const tools = ["get_patient_history", "get_clinical_notes", "get_lab_results"];
    return (
      <div style={{ padding: "12px 4px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10, color: "var(--brand)", fontSize: 12.5, fontWeight: 600 }}>
          <span style={{ width: 12, height: 12, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
          Querying <code>clinical-records-mcp</code> · 3 direct tool calls
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {tools.map((t, i) => (
            <div key={t} style={{ flex: 1, border: "1px solid var(--border)", borderRadius: 6, padding: "8px 10px", background: "var(--surface)",
              display: "flex", alignItems: "center", gap: 8, animation: `fadein .3s ease ${i * 0.15}s both` }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
              <code style={{ fontSize: 10.5, color: "var(--ink-2)" }}>{t}()</code>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (live.error) return <div style={{ padding: 14, color: "var(--bad)", fontSize: 12.5 }}>Error: {live.error}</div>;

  const h = live.history ?? {}; const n = live.notes ?? {}; const l = live.labs ?? {};
  const conditions = (h.conditions as string[]) ?? [];
  const problems = (h.problemList as string[]) ?? [];
  const labResults = (l.results as { test: string; value: string; flag: string }[]) ?? [];

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 0", fontSize: 11, color: "var(--mut)" }}>
        <Pill label={`LIVE · ${live.ms}ms`} t="ok" />
        <span>3 direct MCP tool calls · no agent involved</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }}>
        <MiniCard icon={<IconHeart size={14} />} title="Patient History" server="get_patient_history">
          <FieldList rows={[["Conditions", conditions.join(", ") || "—"], ["Problem list", problems.join(", ") || "—"], ["Last visit", String(h.lastVisit ?? "—")]]} />
          {h.message ? <Note>{String(h.message)}</Note> : null}
        </MiniCard>
        <MiniCard icon={<IconDoc size={14} />} title="Clinical Notes" server="get_clinical_notes">
          <FieldList rows={[["Author", String(n.author ?? "—")], ["Date", String(n.date ?? "—")], ["Supports auth", n.supportsAuth === true ? "Yes" : n.supportsAuth === false ? "No" : "—"]]} />
          {n.note ? <Note>{String(n.note)}</Note> : null}
        </MiniCard>
        <MiniCard icon={<IconFlask size={14} />} title="Lab Results" server="get_lab_results">
          <FieldList rows={[["Panel", String(l.panel ?? "—")]]} />
          <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
            {labResults.map(r => (
              <div key={r.test} style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                <span style={{ color: "var(--mut)" }}>{r.test}</span>
                <span style={{ fontWeight: 600, color: r.flag === "HIGH" ? "var(--bad)" : "var(--ink-2)" }}>
                  {r.value}{r.flag === "HIGH" ? " ⚠" : ""}
                </span>
              </div>
            ))}
          </div>
        </MiniCard>
      </div>
    </div>
  );
}

function MiniCard({ icon, title, server, children }: { icon: React.ReactNode; title: string; server: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 9 }}>
        <span style={{ color: "var(--brand)", display: "inline-flex" }}>{icon}</span>
        <b style={{ fontSize: 12.5, flex: 1 }}>{title}</b>
      </div>
      {children}
      <code style={{ display: "block", marginTop: 10, fontSize: 10, color: "var(--mut-2)" }}>clinical-records:{server}()</code>
    </div>
  );
}

function FieldList({ rows }: { rows: [string, string][] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      {rows.map(([k, v]) => (
        <div key={k} style={{ fontSize: 11.5 }}>
          <span style={{ color: "var(--mut)" }}>{k}: </span><span style={{ fontWeight: 600 }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 8, padding: "7px 9px", background: "var(--surface-2)", border: "1px solid var(--border)",
      borderRadius: 6, fontSize: 11, color: "var(--ink-2)", lineHeight: 1.45, fontStyle: "italic" }}>{children}</div>
  );
}

/* Staged connection loader — visibly shows the MCP fetch happening. */
function FetchLoader({ ms, count }: { ms: number; count: number }) {
  const stages = [
    { at: 0,    label: "Resolving gateway", detail: "omnigateway · /clinical-records-mcp" },
    { at: 500,  label: "Opening MCP session", detail: "POST initialize → mcp-session-id" },
    { at: 1000, label: `Calling get_patient_history × ${count}`, detail: "clinical-records:get_patient_history()" },
    { at: 1650, label: "Parsing tool responses", detail: "reading SSE · building directory" },
  ];
  const done = (at: number) => ms > at + 480;
  const active = (i: number) => {
    const cur = stages[i]; const nxt = stages[i + 1];
    return ms >= cur.at && (!nxt || ms < nxt.at + 480);
  };
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "16px 18px", animation: "fadein .2s ease" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <span style={{ width: 26, height: 26, borderRadius: 6, background: "var(--info-bg)", border: "1px solid var(--border-2)",
          display: "grid", placeItems: "center", color: "var(--brand)" }}><IconDoc size={15} /></span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Fetching from MCP server</div>
          <div style={{ fontSize: 11.5, color: "var(--mut)" }}>Direct tool calls · no agent · <code style={{ color: "var(--ink-2)" }}>clinical-records-mcp</code></div>
        </div>
        <span style={{ fontFamily: "ui-monospace,Menlo,monospace", fontSize: 12, fontWeight: 700, color: "var(--brand)" }}>{(ms / 1000).toFixed(1)}s</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {stages.map((s, i) => {
          const isDone = done(s.at); const isActive = !isDone && active(i);
          const color = isDone ? "var(--ok)" : isActive ? "var(--brand)" : "var(--mut-2)";
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 11, padding: "7px 0",
              opacity: ms >= s.at - 100 ? 1 : 0.4, transition: "opacity .3s" }}>
              <span style={{ width: 16, height: 16, display: "grid", placeItems: "center", flexShrink: 0 }}>
                {isDone
                  ? <span style={{ color: "var(--ok)", display: "inline-flex" }}><IconCheck size={15} /></span>
                  : isActive
                  ? <span style={{ width: 12, height: 12, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
                  : <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--border-2)" }} />}
              </span>
              <span style={{ fontSize: 12.5, fontWeight: isActive ? 700 : 500, color }}>{s.label}</span>
              <code style={{ fontSize: 10.5, color: "var(--mut-2)", marginLeft: "auto" }}>{s.detail}</code>
            </div>
          );
        })}
      </div>
    </div>
  );
}
