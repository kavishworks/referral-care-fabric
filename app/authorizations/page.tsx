"use client";

import { useState } from "react";
import { AUTHORIZATIONS, KPIS } from "../data";
import { PageHead, Stat, Card, Pill } from "../ui";
import { IconShield, IconCheck, IconStop, IconBolt } from "../icons";

const FILTERS = ["All", "Approved", "Pended", "Denied", "In review"] as const;

export default function Authorizations() {
  const [f, setF] = useState<(typeof FILTERS)[number]>("All");
  const rows = AUTHORIZATIONS.filter(a => f === "All" || a.decision === f);

  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <PageHead eyebrow="Utilization Management" title="Prior Authorizations"
        sub="Every authorization decision adjudicated by the Payer Agent across connected plans" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        <Stat label="Approved today" value="104" delta="81% of decisions" deltaTone="ok" icon={<IconCheck size={14} />} />
        <Stat label="Pended → resolved" value={`${KPIS.pendedResolvedPct}%`} delta="via clinical notes" deltaTone="ok" icon={<IconBolt size={14} />} />
        <Stat label="Denied" value="8" delta="routed to review" deltaTone="bad" icon={<IconStop size={14} />} />
        <Stat label="Avg. decision time" value="3.2s" delta="policy-adjudicated" icon={<IconShield size={14} />} />
      </div>

      <Card icon={<IconShield />} title="Authorization Ledger" badge={`${rows.length}`}
        action={
          <div style={{ display: "flex", gap: 4 }}>
            {FILTERS.map(x => (
              <button key={x} onClick={() => setF(x)} style={{ border: "none", cursor: "pointer", fontFamily: "inherit",
                fontSize: 11.5, fontWeight: 600, padding: "4px 10px", borderRadius: 4,
                color: f === x ? "#fff" : "var(--ink-2)", background: f === x ? "var(--brand)" : "var(--surface-2)" }}>{x}</button>
            ))}
          </div>
        } pad={false}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ color: "var(--mut)", textAlign: "left" }}>
              {["Auth ID", "Patient", "MRN", "Specialty", "CPT", "Payer", "Decision", "Reference", "Updated"].map(h => (
                <th key={h} style={{ fontWeight: 600, fontSize: 10.5, textTransform: "uppercase", letterSpacing: .3, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(a => (
              <tr key={a.id} style={{ borderBottom: "1px solid var(--border)" }}>
                <td style={{ padding: "10px 14px", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 11.5, color: "var(--brand)" }}>{a.id}</td>
                <td style={{ padding: "10px 14px", fontWeight: 600 }}>{a.patient}</td>
                <td style={{ padding: "10px 14px", color: "var(--mut)" }}>{a.mrn}</td>
                <td style={{ padding: "10px 14px", color: "var(--ink-2)" }}>{a.specialty}</td>
                <td style={{ padding: "10px 14px", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 11.5, color: "var(--mut)" }}>{a.cpt}</td>
                <td style={{ padding: "10px 14px", color: "var(--mut)" }}>{a.payer}</td>
                <td style={{ padding: "10px 14px" }}><Pill label={a.decision} t={a.tone} /></td>
                <td style={{ padding: "10px 14px", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 11.5, color: a.ref === "—" ? "var(--mut-2)" : "var(--ink-2)" }}>{a.ref}</td>
                <td style={{ padding: "10px 14px", color: "var(--mut)" }}>{a.updated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
