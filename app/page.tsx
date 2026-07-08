"use client";

import Link from "next/link";
import {
  KPIS, VOLUME_7D, OUTCOME_MIX, AUTHORIZATIONS, SPECIALTY_VOLUME, NETWORK_AGENTS,
} from "./data";
import { PageHead, Stat, Card, BarChart, Donut, Pill } from "./ui";
import { IconBolt, IconShield, IconCalendar, IconHub, IconArrowR, IconCheck } from "./icons";

export default function Home() {
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <PageHead eyebrow="Utilization Management" title="Operations Overview"
        sub="Live cross-organization referral orchestration on Agent Fabric"
        right={
          <Link href="/referrals" style={{ textDecoration: "none", background: "var(--brand)", color: "#fff",
            fontSize: 13, fontWeight: 600, padding: "9px 16px", borderRadius: 4, display: "inline-flex", alignItems: "center", gap: 8 }}>
            <IconBolt size={15} /> Open Referral Console
          </Link>
        } />

      {/* KPI row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12 }}>
        <Stat label="Referrals today" value={String(KPIS.referralsToday)} delta="+14% vs. yesterday" deltaTone="ok" icon={<IconArrowR size={14} />} />
        <Stat label="Auto-resolved" value={`${KPIS.autoResolvedPct}%`} delta="+6 pts this week" deltaTone="ok" icon={<IconCheck size={14} />} />
        <Stat label="Avg. turnaround" value={`${KPIS.avgMinutes} min`} delta="vs. ~11 days manual" deltaTone="ok" icon={<IconBolt size={14} />} />
        <Stat label="Denial rate" value={`${KPIS.denialRatePct}%`} delta="-2 pts this week" deltaTone="ok" icon={<IconShield size={14} />} />
        <Stat label="Human touch rate" value={`${KPIS.humanTouchPct}%`} delta="escalations only" icon={<IconHub size={14} />} />
      </div>

      {/* charts row */}
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 14 }}>
        <Card icon={<IconArrowR />} title="Referral Volume · Last 7 days" badge="642 total">
          <BarChart data={VOLUME_7D} height={150} />
        </Card>
        <Card icon={<IconCheck />} title="Outcome Mix">
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <Donut segments={OUTCOME_MIX} label={`${KPIS.autoResolvedPct}%`} sub="auto" />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 9 }}>
              {OUTCOME_MIX.map(o => (
                <div key={o.label} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 12 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: o.color }} />
                  <span style={{ flex: 1, color: "var(--ink-2)" }}>{o.label}</span>
                  <b>{o.value}%</b>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* bottom row */}
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 14 }}>
        <Card icon={<IconShield />} title="Recent Authorizations"
          action={<Link href="/authorizations" style={{ fontSize: 12, color: "var(--brand)", textDecoration: "none", fontWeight: 600 }}>View all →</Link>} pad={false}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ color: "var(--mut)", textAlign: "left" }}>
                {["Patient", "Specialty", "Payer", "Decision", "Updated"].map(h => (
                  <th key={h} style={{ fontWeight: 600, fontSize: 10.5, textTransform: "uppercase", letterSpacing: .3, padding: "9px 14px", borderBottom: "1px solid var(--border)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {AUTHORIZATIONS.slice(0, 6).map(a => (
                <tr key={a.id} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "9px 14px", fontWeight: 600 }}>{a.patient}</td>
                  <td style={{ padding: "9px 14px", color: "var(--ink-2)" }}>{a.specialty}</td>
                  <td style={{ padding: "9px 14px", color: "var(--mut)" }}>{a.payer}</td>
                  <td style={{ padding: "9px 14px" }}><Pill label={a.decision} t={a.tone} /></td>
                  <td style={{ padding: "9px 14px", color: "var(--mut)" }}>{a.updated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card icon={<IconHub />} title="Agent Fabric Health">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {NETWORK_AGENTS.map(a => (
                <div key={a.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: a.color }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{a.name}</div>
                    <div style={{ fontSize: 11, color: "var(--mut)" }}>{a.org}</div>
                  </div>
                  <span style={{ fontSize: 11, color: "var(--mut)" }}>{a.latency}</span>
                  <Pill label={a.status} t={a.status === "Healthy" ? "ok" : "warn"} />
                </div>
              ))}
            </div>
          </Card>
          <Card icon={<IconCalendar />} title="Referrals by Specialty">
            <BarChart data={SPECIALTY_VOLUME} height={110} />
          </Card>
        </div>
      </div>
    </div>
  );
}
