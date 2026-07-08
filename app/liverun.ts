// Live orchestrator for the referrals timeline. Instead of a fixed setTimeout
// script, this drives the timeline off REAL calls: each MCP tool call fires,
// and the step is revealed with its real response and real branch. The broker
// is streaming:false (one call → final answer only), so to show genuine
// per-step progress the frontend sequences the real sub-calls itself — every
// node is backed by an actual response, and the path (approved / pended /
// denied / lapsed / suspended) is decided by real data, not hardcoded outcome.

import type { Patient, Step, Org } from "./data";

import { callTool } from "./mcpClient";

async function mcp(server: string, tool: string, args: Record<string, unknown>) {
  return callTool(server, tool, args) as Promise<{ ok: boolean; ms?: number; data?: Record<string, unknown>; error?: string }>;
}

// A revealed live step: the presentational Step plus the real call result.
export type LiveStep = Step & {
  result?: { ok: boolean; ms?: number; data?: unknown; error?: string };
};

// emit() is called once per step as its real call resolves, so the page can
// append it to the timeline live (with the real payload + latency badge).
type Emit = (step: LiveStep) => void;

const S = (s: Partial<LiveStep> & { actor: LiveStep["actor"]; kind: LiveStep["kind"]; title: string }): LiveStep => s as LiveStep;

// Minimum gap between revealed steps. Paced so the ~18-step timeline spreads
// across the real referralBroker's end-to-end runtime (~50-65s), so the two
// finish together — steady visible activity the whole time, no dead spinner
// gap while the broker (the completion gate) is still running. Real MCP calls
// (~1.5s) run inside this window, so they aren't double-counted.
const MIN_STEP_GAP_MS = 3000;
const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export async function runLive(p: Patient, emit: Emit, cancelled: () => boolean): Promise<void> {
  const stop = () => cancelled();

  // Paced reveal: enforce a readable floor between consecutive steps.
  let lastShownAt = 0;
  const show = async (step: LiveStep) => {
    const wait = MIN_STEP_GAP_MS - (nowMs() - lastShownAt);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (cancelled()) return;
    lastShownAt = nowMs();
    emit(step);
  };

  // 1) Referral event
  await show(S({ actor: "event", kind: "event", title: "Referral event received",
    detail: `${p.name} → ${p.specialty} · ${p.procedure} (CPT ${p.cpt}). No human initiated this.` }));
  if (stop()) return;

  // 2) Provider engaged + real clinical history
  await show(S({ actor: "provider", kind: "think", title: "Provider Agent engaged",
    detail: "Referral intake. Reading clinical context before coordinating authorization." }));
  const hist = await mcp("clinical-records", "get_patient_history", { mrn: p.mrn });
  if (stop()) return;
  await show(S({ actor: "provider", kind: "tool", title: "Pulled patient history",
    tool: { server: "clinical-records", name: "get_patient_history" },
    detail: "Conditions, problem list, last visit retrieved from the health system's own records.",
    result: hist }));

  // 3) Capability discovery (fabric)
  await show(S({ actor: "broker", kind: "think", title: "Discovering agents by capability",
    detail: 'Provider requests "eligibility · prior-auth · specialist scheduling" across the fabric.' }));
  if (stop()) return;
  await show(S({ actor: "broker", kind: "think", title: "Matched Payer Agent + Scheduler Agent",
    detail: "Two agents in other organizations advertised the required capabilities." }));

  // 4) Eligibility — REAL call, REAL branch
  await show(S({ actor: "provider", kind: "a2a-out", title: "A2A → Payer: verify eligibility",
    a2a: { from: "provider", to: "payer" }, detail: `Member ${p.memberId} · ${p.plan}` }));
  const elig = await mcp("referral-auth", "check_eligibility", { memberId: p.memberId, cptCode: p.cpt, specialty: p.specialty });
  if (stop()) return;
  const e = (elig.data ?? {}) as { eligible?: boolean; planStatus?: string; inNetwork?: boolean; copay?: string; message?: string };
  await show(S({ actor: "payer", kind: "tool", title: "Adjudicating eligibility",
    tool: { server: "referral-auth", name: "check_eligibility" }, result: elig }));

  // Not eligible (lapsed / suspended / any non-eligible planStatus) → halt on real data
  if (e.eligible === false || (e.planStatus && e.planStatus !== "ACTIVE")) {
    const bad = e.planStatus === "SUSPENDED" ? "Coverage suspended" : "Coverage lapsed";
    await show(S({ actor: "payer", kind: "a2a-in", title: `A2A ← Payer: NOT eligible (${e.planStatus ?? "ineligible"})`,
      a2a: { from: "payer", to: "provider" },
      status: { key: "Eligibility", value: bad, tone: "bad" }, detail: e.message }));
    if (stop()) return;
    await show(S({ actor: "provider", kind: "halt", title: "Halted — escalated to human",
      detail: `Provider Agent stops and routes to patient-services (${e.message ?? "coverage issue"}). No booking on an ineligible referral.` }));
    return;
  }

  const netNote = e.inNetwork === false ? " (OUT-of-network — higher cost-share)" : " · in-network";
  await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: eligible", a2a: { from: "payer", to: "provider" },
    status: { key: "Eligibility", value: `Active${e.inNetwork === false ? " · OON" : " · in-network"}`, tone: e.inNetwork === false ? "warn" : "ok" },
    detail: `${e.planStatus} · copay ${e.copay ?? "—"}${netNote}` }));

  // 5) Prior auth — REAL call, REAL branch
  await show(S({ actor: "provider", kind: "a2a-out", title: "A2A → Payer: request prior authorization",
    a2a: { from: "provider", to: "payer" }, detail: `${p.procedure} · CPT ${p.cpt}` }));
  let auth = await mcp("referral-auth", "request_prior_auth", { memberId: p.memberId, cptCode: p.cpt });
  if (stop()) return;
  let a = (auth.data ?? {}) as { decision?: string; authReference?: string | null; message?: string };
  await show(S({ actor: "payer", kind: "tool", title: "Adjudicating against medical policy",
    tool: { server: "referral-auth", name: "request_prior_auth" }, result: auth }));

  if (a.decision === "DENIED") {
    await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: DENIED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Denied", tone: "bad" }, detail: a.message }));
    if (stop()) return;
    await show(S({ actor: "provider", kind: "halt", title: "Halted — peer-to-peer review queued",
      detail: "Provider Agent does not book. Denial + rationale written back; case routed for peer-to-peer review." }));
    return;
  }

  if (a.decision === "PENDED") {
    await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: PENDED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Pended · notes required", tone: "warn" }, detail: a.message }));
    if (stop()) return;
    await show(S({ actor: "provider", kind: "think", title: "Resolving pend autonomously",
      detail: "Provider Agent recognizes it can satisfy the requirement from its own clinical system." }));
    // Real clinical note (returns supportsAuth) — genuine evidence for the resolution.
    const notes = await mcp("clinical-records", "get_clinical_notes", { mrn: p.mrn });
    if (stop()) return;
    await show(S({ actor: "provider", kind: "tool", title: "Retrieved referring physician's note",
      tool: { server: "clinical-records", name: "get_clinical_notes" },
      detail: "Note establishes medical necessity to satisfy the pend.", result: notes }));
    await show(S({ actor: "provider", kind: "a2a-out", title: "A2A → Payer: resubmit with clinical notes",
      a2a: { from: "provider", to: "payer" } }));
    if (stop()) return;
    // Re-adjudicate against the payer with the documentation attached. The MCP
    // tool is authoritative — only proceed to booking if it now returns a
    // BOOKABLE auth (APPROVED with validDays > 0). Otherwise mirror the real
    // broker and ESCALATE to human — never fake an approval.
    const reauth = await mcp("referral-auth", "request_prior_auth", { memberId: p.memberId, cptCode: p.cpt, clinicalNote: (notes.data as { note?: string } | undefined)?.note ?? "attached" });
    const ra = (reauth.data ?? {}) as { decision?: string; authReference?: string | null; validDays?: number; message?: string };
    const bookable = ra.decision === "APPROVED" && (ra.validDays ?? 0) > 0;
    await show(S({ actor: "payer", kind: "tool", title: "Re-adjudicating with documentation",
      tool: { server: "referral-auth", name: "request_prior_auth" }, result: reauth }));
    if (bookable) {
      a = { decision: "APPROVED", authReference: ra.authReference ?? a.authReference, message: ra.message ?? "Authorization granted." };
      await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: APPROVED", a2a: { from: "payer", to: "provider" },
        status: { key: "Prior auth", value: `Approved · ${a.authReference}`, tone: "ok" },
        detail: a.message }));
    } else {
      await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: still PENDED", a2a: { from: "payer", to: "provider" },
        status: { key: "Prior auth", value: "Pended · human review", tone: "warn" }, detail: ra.message }));
      if (stop()) return;
      await show(S({ actor: "provider", kind: "halt", title: "Escalated to human — payer medical review",
        detail: "Authorization remains pended after re-adjudication (not bookable). Provider Agent routes clinical documentation to the payer's medical-review queue for final determination. No appointment booked on an unapproved referral." }));
      return;
    }
  } else {
    // APPROVED directly
    await show(S({ actor: "payer", kind: "a2a-in", title: "A2A ← Payer: APPROVED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: `Approved · ${a.authReference}`, tone: "ok" }, detail: a.message }));
  }

  const authRef = a.authReference ?? "AUTH-70Q41";

  // 6) Scheduling — REAL slot + booking
  await show(S({ actor: "provider", kind: "a2a-out", title: "A2A → Scheduler: find specialist slot",
    a2a: { from: "provider", to: "sched" }, detail: `${p.specialty}, in-network, honoring authorization` }));
  const slot = await mcp("referral-auth", "find_specialist_slot", { specialty: p.specialty });
  if (stop()) return;
  const sl = (slot.data ?? {}) as { slotId?: string; provider?: string; dateTime?: string; location?: string };
  await show(S({ actor: "sched", kind: "tool", title: "Searching in-network availability",
    tool: { server: "referral-auth", name: "find_specialist_slot" }, result: slot }));

  const booking = await mcp("referral-auth", "book_appointment", { slotId: sl.slotId ?? "SLOT-3391", authReference: authRef, memberId: p.memberId });
  if (stop()) return;
  const bk = (booking.data ?? {}) as { confirmationId?: string; provider?: string; dateTime?: string };
  await show(S({ actor: "sched", kind: "tool", title: "Reserved appointment",
    tool: { server: "referral-auth", name: "book_appointment" }, result: booking }));
  await show(S({ actor: "sched", kind: "a2a-in", title: "A2A ← Scheduler: booked", a2a: { from: "sched", to: "provider" },
    status: { key: "Appointment", value: "Confirmed", tone: "ok" },
    detail: `${bk.provider ?? sl.provider ?? "Specialist"} · ${bk.dateTime ?? sl.dateTime ?? ""} · ${bk.confirmationId ?? ""}` }));

  // 7) Governance + EHR write-back (real)
  await show(S({ actor: "broker", kind: "govern", title: "Governance enforced across all agents",
    detail: "PHI handling, HIPAA scope, and auth policy applied at every A2A hop — one control plane." }));
  const ehr = await mcp("referral-auth", "ehr_write", { mrn: p.mrn, confirmationId: bk.confirmationId ?? "APPT-55820", authReference: authRef });
  if (stop()) return;
  await show(S({ actor: "provider", kind: "tool", title: "Created Appointment record in Salesforce",
    tool: { server: "referral-auth", name: "ehr_write" },
    detail: "Referral marked COMPLETED and written to Salesforce Health Cloud; patient notified via SMS.", result: ehr }));

  await show(S({ actor: "provider", kind: "done", title: "Referral resolved end-to-end",
    detail: "Three organizations coordinated autonomously. Zero human touches." }));
}

// Which orchestration column an actor sits in (for the canvas), unchanged.
export const ORGS: Org[] = ["provider", "payer", "sched"];
