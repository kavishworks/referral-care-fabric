"use client";

import React from "react";

export function tone(t?: string) {
  return t === "ok" ? "var(--ok)" : t === "warn" ? "var(--warn)" : t === "bad" ? "var(--bad)" : "var(--ink-2)";
}
export function toneBg(t?: string) {
  return t === "ok" ? "var(--ok-bg)" : t === "warn" ? "var(--warn-bg)" : t === "bad" ? "var(--bad-bg)" : "var(--surface-2)";
}
export function toneBd(t?: string) {
  return t === "ok" ? "var(--ok-bd)" : t === "warn" ? "var(--warn-bd)" : t === "bad" ? "var(--bad-bd)" : "var(--border-2)";
}

export function Card({ icon, title, badge, action, children, pad = true }: {
  icon?: React.ReactNode; title?: string; badge?: string; action?: React.ReactNode;
  children: React.ReactNode; pad?: boolean;
}) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, display: "flex", flexDirection: "column" }}>
      {title && (
        <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
          {icon && <span style={{ color: "var(--brand)", display: "inline-flex" }}>{icon}</span>}
          <span style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{title}</span>
          {badge && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mut)", background: "var(--surface-2)",
            border: "1px solid var(--border)", borderRadius: 10, padding: "1px 8px" }}>{badge}</span>}
          {action}
        </div>
      )}
      <div style={{ padding: pad ? 14 : 0 }}>{children}</div>
    </div>
  );
}

export function Pill({ label, t }: { label: string; t?: string }) {
  return (
    <span style={{ fontSize: 10.5, fontWeight: 700, color: tone(t), background: toneBg(t),
      border: `1px solid ${toneBd(t)}`, borderRadius: 4, padding: "2px 8px", whiteSpace: "nowrap" }}>{label}</span>
  );
}

export function PageHead({ eyebrow, title, sub, right }: { eyebrow?: string; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 4 }}>
      <div>
        {eyebrow && <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: "uppercase", color: "var(--mut)" }}>{eyebrow}</div>}
        <h1 style={{ margin: "2px 0 0", fontSize: 20, fontWeight: 700, letterSpacing: -.3 }}>{title}</h1>
        {sub && <div style={{ fontSize: 12.5, color: "var(--mut)", marginTop: 3 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function Stat({ label, value, delta, deltaTone, icon }: {
  label: string; value: string; delta?: string; deltaTone?: string; icon?: React.ReactNode;
}) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "14px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--mut)", fontSize: 11.5 }}>
        {icon && <span style={{ color: "var(--mut-2)", display: "inline-flex" }}>{icon}</span>}
        <span style={{ textTransform: "uppercase", letterSpacing: .3, fontWeight: 600 }}>{label}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: -.5, marginTop: 8 }}>{value}</div>
      {delta && <div style={{ fontSize: 11.5, fontWeight: 600, color: tone(deltaTone), marginTop: 2 }}>{delta}</div>}
    </div>
  );
}

/** Simple CSS bar chart */
export function BarChart({ data, height = 130 }: { data: { label: string; value: number; t?: string }[]; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height }}>
      {data.map(d => (
        <div key={d.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%" }}>
          <div style={{ flex: 1, width: "100%", display: "flex", alignItems: "flex-end" }}>
            <div title={`${d.value}`} style={{ width: "100%", height: `${(d.value / max) * 100}%`, minHeight: 4,
              background: d.t ? tone(d.t) : "var(--brand)", borderRadius: "4px 4px 0 0", opacity: .9 }} />
          </div>
          <div style={{ fontSize: 10, color: "var(--mut)" }}>{d.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Donut via conic-gradient */
export function Donut({ segments, size = 128, label, sub }: {
  segments: { value: number; color: string }[]; size?: number; label: string; sub?: string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  let acc = 0;
  const stops = segments.map(s => {
    const from = (acc / total) * 360; acc += s.value; const to = (acc / total) * 360;
    return `${s.color} ${from}deg ${to}deg`;
  }).join(",");
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <div style={{ width: size, height: size, borderRadius: "50%", background: `conic-gradient(${stops})` }} />
      <div style={{ position: "absolute", inset: size * 0.19, borderRadius: "50%", background: "var(--surface)",
        display: "grid", placeItems: "center", textAlign: "center" }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{label}</div>
          {sub && <div style={{ fontSize: 10, color: "var(--mut)" }}>{sub}</div>}
        </div>
      </div>
    </div>
  );
}
