"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHeart } from "./icons";

const TABS = [
  { label: "Home", href: "/" },
  { label: "Referrals", href: "/referrals" },
  { label: "Authorizations", href: "/authorizations" },
  { label: "Patients", href: "/patients" },
  { label: "Care Networks", href: "/networks" },
  { label: "Reports", href: "/reports" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const active = (href: string) => href === "/" ? path === "/" : path.startsWith(href);
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header style={{ height: 50, background: "linear-gradient(180deg,var(--brand-hd1),var(--brand-hd2))",
        display: "flex", alignItems: "center", gap: 16, padding: "0 16px", color: "#fff", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div style={{ width: 30, height: 30, borderRadius: 6, background: "rgba(255,255,255,.16)", display: "grid", placeItems: "center" }}>
            <IconHeart size={17} />
          </div>
          <span style={{ fontWeight: 700, fontSize: 14 }}>Care Coordination Console</span>
        </div>
        <div style={{ flex: 1, maxWidth: 440 }}>
          <div style={{ height: 30, borderRadius: 15, background: "rgba(255,255,255,.16)", display: "flex", alignItems: "center",
            padding: "0 14px", fontSize: 12.5, color: "rgba(255,255,255,.75)" }}>
            Search referrals, patients, authorizations…
          </div>
        </div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11.5, fontWeight: 600,
          background: "rgba(0,0,0,.18)", borderRadius: 13, padding: "5px 12px" }}
          title="Orchestrated by MuleSoft Agent Fabric · reasoning by Claude Sonnet 4.6 on Amazon Bedrock">
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--ok)", animation: "blink 1.4s infinite" }} />
          Powered by MuleSoft Agent Fabric
          <span style={{ width: 1, height: 12, background: "rgba(255,255,255,.28)" }} />
          <span style={{ opacity: .9 }}>Claude Sonnet 4.6</span>
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 12.5 }}>
          <span style={{ opacity: .85 }}>Utilization Management</span>
          <div style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(255,255,255,.2)", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>KS</div>
        </div>
      </header>

      <nav style={{ height: 40, background: "var(--surface)", borderBottom: "1px solid var(--border)",
        display: "flex", alignItems: "stretch", padding: "0 16px", gap: 2, flexShrink: 0 }}>
        {TABS.map(t => {
          const on = active(t.href);
          return (
            <Link key={t.href} href={t.href} style={{ display: "flex", alignItems: "center", padding: "0 14px", fontSize: 13,
              textDecoration: "none", fontWeight: on ? 700 : 400, color: on ? "var(--brand)" : "var(--ink-2)",
              borderBottom: `3px solid ${on ? "var(--brand)" : "transparent"}` }}>{t.label}</Link>
          );
        })}
      </nav>

      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{children}</main>

      <footer style={{ height: 30, flexShrink: 0, background: "var(--surface)", borderTop: "1px solid var(--border)",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontSize: 11, color: "var(--mut)" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, color: "var(--ink-2)" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--brand)" }} />
          Powered by MuleSoft Agent Fabric
        </span>
        <span style={{ color: "var(--border-2)" }}>·</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          Reasoning by <b style={{ color: "var(--ink-2)" }}>Claude Sonnet 4.6</b> on Amazon Bedrock
        </span>
      </footer>
    </div>
  );
}
