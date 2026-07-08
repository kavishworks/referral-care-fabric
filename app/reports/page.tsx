"use client";

import { PAYER_PERF, VOLUME_7D, OUTCOME_MIX, SPECIALTY_VOLUME, KPIS } from "../data";
import { PageHead, Stat, Card, BarChart, Donut, Pill } from "../ui";
import { IconBolt, IconCheck, IconShield, IconArrowR } from "../icons";

export default function Reports() {
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <PageHead eyebrow="Analytics" title="Reports"
        sub="Operational performance of the autonomous referral pipeline"
        right={
          <div style={{ display: "flex", gap: 6 }}>
            {["7 days", "30 days", "Quarter"].map((x, i) => (
              <span key={x} style={{ fontSize: 12, fontWeight: 600, padding: "6px 12px", borderRadius: 4,
                color: i === 0 ? "#fff" : "var(--ink-2)", background: i === 0 ? "var(--brand)" : "var(--surface)",
                border: "1px solid var(--border)", cursor: "pointer" }}>{x}</span>
            ))}
          </div>
        } />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        <Stat label="Total referrals" value="642" delta="+9% WoW" deltaTone="ok" icon={<IconArrowR size={14} />} />
        <Stat label="Auto-resolution" value={`${KPIS.autoResolvedPct}%`} delta="+6 pts" deltaTone="ok" icon={<IconCheck size={14} />} />
        <Stat label="Hours saved" value="1,240" delta="est. staff time" deltaTone="ok" icon={<IconBolt size={14} />} />
        <Stat label="Clean-auth rate" value="94%" delta="first-pass" deltaTone="ok" icon={<IconShield size={14} />} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 14 }}>
        <Card icon={<IconArrowR />} title="Weekly Referral Volume"><BarChart data={VOLUME_7D} height={160} /></Card>
        <Card icon={<IconCheck />} title="Outcome Distribution">
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <Donut segments={OUTCOME_MIX} label="642" sub="total" />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 9 }}>
              {OUTCOME_MIX.map(o => (
                <div key={o.label} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 12 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: o.color }} />
                  <span style={{ flex: 1, color: "var(--ink-2)" }}>{o.label}</span><b>{o.value}%</b>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 14 }}>
        <Card icon={<IconArrowR />} title="Referrals by Specialty"><BarChart data={SPECIALTY_VOLUME} height={150} /></Card>
        <Card icon={<IconShield />} title="Payer Performance" pad={false}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ color: "var(--mut)", textAlign: "left" }}>
                {["Payer", "Auto-approval", "Avg. decision", "Denial rate", "Grade"].map(h => (
                  <th key={h} style={{ fontWeight: 600, fontSize: 10.5, textTransform: "uppercase", letterSpacing: .3, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PAYER_PERF.map(p => (
                <tr key={p.payer} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "10px 14px", fontWeight: 600 }}>{p.payer}</td>
                  <td style={{ padding: "10px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ flex: 1, maxWidth: 90, height: 6, borderRadius: 3, background: "var(--border)", overflow: "hidden" }}>
                        <div style={{ width: `${p.auto}%`, height: "100%", background: p.auto >= 85 ? "var(--ok)" : p.auto >= 75 ? "var(--warn)" : "var(--bad)" }} />
                      </div>
                      <span style={{ color: "var(--ink-2)" }}>{p.auto}%</span>
                    </div>
                  </td>
                  <td style={{ padding: "10px 14px", color: "var(--ink-2)" }}>{p.avg}</td>
                  <td style={{ padding: "10px 14px", color: "var(--ink-2)" }}>{p.denial}</td>
                  <td style={{ padding: "10px 14px" }}>
                    <Pill label={p.auto >= 85 ? "A" : p.auto >= 75 ? "B" : "C"} t={p.auto >= 85 ? "ok" : p.auto >= 75 ? "warn" : "bad"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
