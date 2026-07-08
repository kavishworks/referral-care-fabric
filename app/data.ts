// Dummy demo data — mirrors the two live MCP servers (referral-auth + clinical-records).
// Each patient drives a different orchestration path (happy / pended->resolved / denied / lapsed).

export type Org = "provider" | "payer" | "sched";

export type Patient = {
  mrn: string;
  name: string;
  age: number;
  sex: string;
  memberId: string;
  plan: string;
  specialty: string;
  cpt: string;
  procedure: string;
  referredBy: string;
  urgency: string;
  outcome: "approved" | "pended" | "denied" | "lapsed";
  avatar: string;
};

export const PATIENTS: Patient[] = [
  {
    mrn: "88231", name: "Maria Alvarez", age: 47, sex: "F", memberId: "XZ-44821",
    plan: "BlueShield PPO", specialty: "Cardiology", cpt: "93350",
    procedure: "Stress echocardiogram", referredBy: "Dr. Chen", urgency: "Routine",
    outcome: "approved", avatar: "MA",
  },
  {
    mrn: "88233", name: "Priya Nair", age: 38, sex: "F", memberId: "AE-33254",
    plan: "Aetna PPO", specialty: "Neurology", cpt: "70551",
    procedure: "Brain MRI w/o contrast", referredBy: "Dr. Lombardi", urgency: "Urgent",
    outcome: "pended", avatar: "PN",
  },
  {
    mrn: "88234", name: "Robert King", age: 72, sex: "M", memberId: "UH-11908",
    plan: "UnitedHealth Medicare Adv.", specialty: "Orthopedics", cpt: "27447",
    procedure: "Total knee replacement", referredBy: "Dr. Chen", urgency: "Routine",
    outcome: "denied", avatar: "RK",
  },
  {
    mrn: "88240", name: "Henry Adjei", age: 66, sex: "M", memberId: "UH-44771",
    plan: "UnitedHealth PPO", specialty: "Pulmonology", cpt: "94010",
    procedure: "Spirometry (PFT)", referredBy: "Dr. Park", urgency: "Routine",
    outcome: "lapsed", avatar: "HA",
  },
];

export type StepKind = "event" | "think" | "a2a-out" | "a2a-in" | "tool" | "govern" | "done" | "halt";

export type Step = {
  t: number;              // ms offset from start
  actor: Org | "broker" | "event";
  kind: StepKind;
  title: string;
  detail?: string;
  tool?: { server: string; name: string };
  a2a?: { from: Org | "broker"; to: Org };
  status?: { key: string; value: string; tone?: "ok" | "warn" | "bad" };
  // When present, Live mode fires this real MCP call as the step plays.
  live?: { server: string; tool: string; args: Record<string, unknown> };
};

// Build the orchestration timeline per patient.
export function buildScript(p: Patient): Step[] {
  const s: Step[] = [];
  let t = 0;
  const at = (ms: number) => (t += ms);

  s.push({ t: at(0), actor: "event", kind: "event",
    title: "Referral event received",
    detail: `${p.name} → ${p.specialty} · ${p.procedure} (CPT ${p.cpt}). No human initiated this.` });

  s.push({ t: at(700), actor: "provider", kind: "think",
    title: "Provider Agent engaged",
    detail: "Referral intake. Reading clinical context before coordinating authorization." });

  s.push({ t: at(650), actor: "provider", kind: "tool",
    title: "Pulled patient history",
    tool: { server: "clinical-records", name: "get_patient_history" },
    live: { server: "clinical-records", tool: "get_patient_history", args: { mrn: p.mrn } },
    detail: "Conditions, problem list, last visit retrieved from the health system's own records." });

  s.push({ t: at(700), actor: "broker", kind: "think",
    title: "Discovering agents by capability",
    detail: 'Provider requests "eligibility · prior-auth · specialist scheduling" across the fabric.' });

  s.push({ t: at(600), actor: "broker", kind: "think",
    title: "Matched Payer Agent + Scheduler Agent",
    detail: "Two agents in other organizations advertised the required capabilities." });

  // eligibility
  s.push({ t: at(650), actor: "provider", kind: "a2a-out",
    title: "A2A → Payer: verify eligibility", a2a: { from: "provider", to: "payer" },
    detail: `Member ${p.memberId} · ${p.plan}` });

  s.push({ t: at(900), actor: "payer", kind: "tool",
    title: "Adjudicating eligibility",
    tool: { server: "referral-auth", name: "check_eligibility" },
    live: { server: "referral-auth", tool: "check_eligibility", args: { memberId: p.memberId, cptCode: p.cpt, specialty: p.specialty } } });

  if (p.outcome === "lapsed") {
    s.push({ t: at(650), actor: "payer", kind: "a2a-in",
      title: "A2A ← Payer: NOT eligible", a2a: { from: "payer", to: "provider" },
      status: { key: "Eligibility", value: "Coverage lapsed", tone: "bad" },
      detail: "Member coverage lapsed — reinstatement required before authorization." });
    s.push({ t: at(700), actor: "provider", kind: "halt",
      title: "Halted — escalated to human",
      detail: "Provider Agent stops the workflow and routes to patient-services for coverage reinstatement. No booking attempted." });
    return s;
  }

  s.push({ t: at(650), actor: "payer", kind: "a2a-in",
    title: "A2A ← Payer: eligible", a2a: { from: "payer", to: "provider" },
    status: { key: "Eligibility", value: "Active · in-network", tone: "ok" } });

  // prior auth
  s.push({ t: at(600), actor: "provider", kind: "a2a-out",
    title: "A2A → Payer: request prior authorization", a2a: { from: "provider", to: "payer" },
    detail: `${p.procedure} · CPT ${p.cpt}` });

  s.push({ t: at(950), actor: "payer", kind: "tool",
    title: "Adjudicating against medical policy",
    tool: { server: "referral-auth", name: "request_prior_auth" },
    live: { server: "referral-auth", tool: "request_prior_auth", args: { memberId: p.memberId, cptCode: p.cpt } } });

  if (p.outcome === "denied") {
    s.push({ t: at(700), actor: "payer", kind: "a2a-in",
      title: "A2A ← Payer: DENIED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Denied", tone: "bad" },
      detail: "Conservative treatment not documented for CPT 27447." });
    s.push({ t: at(700), actor: "provider", kind: "halt",
      title: "Halted — surgical review queued",
      detail: "Provider Agent does not book. Denial + rationale written back; case routed for peer-to-peer review." });
    return s;
  }

  if (p.outcome === "pended") {
    s.push({ t: at(700), actor: "payer", kind: "a2a-in",
      title: "A2A ← Payer: PENDED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Pended · notes required", tone: "warn" },
      detail: "Payer needs clinical documentation before it can authorize the MRI." });

    s.push({ t: at(750), actor: "provider", kind: "think",
      title: "Resolving pend autonomously",
      detail: "Provider Agent recognizes it can satisfy the requirement from its own clinical system." });

    s.push({ t: at(650), actor: "provider", kind: "tool",
      title: "Retrieved referring physician's note",
      tool: { server: "clinical-records", name: "get_clinical_notes" },
      live: { server: "clinical-records", tool: "get_clinical_notes", args: { mrn: p.mrn } },
      detail: "Note documents new focal deficit — establishes medical necessity." });

    s.push({ t: at(650), actor: "provider", kind: "a2a-out",
      title: "A2A → Payer: resubmit with clinical notes", a2a: { from: "provider", to: "payer" } });

    s.push({ t: at(950), actor: "payer", kind: "tool",
      title: "Re-adjudicating with documentation",
      tool: { server: "referral-auth", name: "request_prior_auth" } });

    s.push({ t: at(700), actor: "payer", kind: "a2a-in",
      title: "A2A ← Payer: APPROVED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Approved · AUTH-70Q43", tone: "ok" },
      detail: "Clinical notes satisfied the policy. Authorization granted." });
  } else {
    s.push({ t: at(700), actor: "payer", kind: "a2a-in",
      title: "A2A ← Payer: APPROVED", a2a: { from: "payer", to: "provider" },
      status: { key: "Prior auth", value: "Approved · AUTH-70Q41", tone: "ok" } });
  }

  // scheduling
  s.push({ t: at(600), actor: "provider", kind: "a2a-out",
    title: "A2A → Scheduler: find specialist slot", a2a: { from: "provider", to: "sched" },
    detail: `${p.specialty}, in-network, honoring authorization` });

  s.push({ t: at(850), actor: "sched", kind: "tool",
    title: "Searching in-network availability",
    tool: { server: "referral-auth", name: "find_specialist_slot" },
    live: { server: "referral-auth", tool: "find_specialist_slot", args: { specialty: p.specialty } } });

  s.push({ t: at(650), actor: "sched", kind: "tool",
    title: "Reserved appointment",
    tool: { server: "referral-auth", name: "book_appointment" },
    live: { server: "referral-auth", tool: "book_appointment", args: { slotId: "SLOT-3391", authReference: "AUTH-70Q41", memberId: p.memberId } } });

  s.push({ t: at(650), actor: "sched", kind: "a2a-in",
    title: "A2A ← Scheduler: booked", a2a: { from: "sched", to: "provider" },
    status: { key: "Appointment", value: "Confirmed", tone: "ok" },
    detail: bookingFor(p) });

  // governance + writeback
  s.push({ t: at(650), actor: "broker", kind: "govern",
    title: "Governance enforced across all agents",
    detail: "PHI handling, HIPAA scope, and auth policy applied at every A2A hop — one control plane." });

  s.push({ t: at(650), actor: "provider", kind: "tool",
    title: "Created Appointment record in Salesforce",
    tool: { server: "referral-auth", name: "ehr_write" },
    live: { server: "referral-auth", tool: "ehr_write", args: { mrn: p.mrn, confirmationId: "APPT-55820", authReference: "AUTH-70Q41" } },
    detail: "Referral marked COMPLETED and written to Salesforce Health Cloud; patient notified via SMS." });

  s.push({ t: at(500), actor: "provider", kind: "done",
    title: "Referral resolved end-to-end",
    detail: "Three organizations coordinated autonomously. Zero human touches." });

  return s;
}

function bookingFor(p: Patient): string {
  const map: Record<string, string> = {
    Cardiology: "Dr. Rao · Tue 9:40 AM · Downtown Cardiology",
    Neurology: "Dr. Bianchi · Fri 8:30 AM · Neuro Care Associates",
    Pulmonology: "Dr. Adeyemi · Fri 11:45 AM · Respiratory Institute",
  };
  return map[p.specialty] ?? "In-network specialist · next available";
}

export const OUTCOME_META: Record<Patient["outcome"], { label: string; tone: string }> = {
  approved: { label: "Clean approval", tone: "var(--ok)" },
  pended: { label: "Pended → auto-resolved", tone: "var(--warn)" },
  denied: { label: "Denied → escalated", tone: "var(--bad)" },
  lapsed: { label: "Ineligible → escalated", tone: "var(--bad)" },
};

/* ============================================================
   Demo datasets for the rest of the app (Home / Authorizations
   / Patients / Networks / Reports). Static, illustrative.
   ============================================================ */

export const KPIS = {
  referralsToday: 128,
  autoResolvedPct: 82,
  avgMinutes: 3.4,
  denialRatePct: 6,
  pendedResolvedPct: 91,
  humanTouchPct: 18,
};

export const VOLUME_7D = [
  { label: "Mon", value: 96 }, { label: "Tue", value: 118 }, { label: "Wed", value: 104 },
  { label: "Thu", value: 133 }, { label: "Fri", value: 128 }, { label: "Sat", value: 42 }, { label: "Sun", value: 37 },
];

export const OUTCOME_MIX = [
  { label: "Auto-approved", value: 64, color: "var(--ok)" },
  { label: "Pended → resolved", value: 18, color: "var(--warn)" },
  { label: "Escalated", value: 12, color: "var(--bad)" },
  { label: "In progress", value: 6, color: "var(--brand)" },
];

export type AuthRow = {
  id: string; patient: string; mrn: string; specialty: string; cpt: string;
  payer: string; decision: "Approved" | "Pended" | "Denied" | "In review"; tone: string; ref: string; updated: string;
};

export const AUTHORIZATIONS: AuthRow[] = [
  { id: "AUTH-70Q41", patient: "Maria Alvarez", mrn: "88231", specialty: "Cardiology", cpt: "93350", payer: "BlueShield PPO", decision: "Approved", tone: "ok", ref: "AUTH-70Q41", updated: "2m ago" },
  { id: "AUTH-70Q43", patient: "Priya Nair", mrn: "88233", specialty: "Neurology", cpt: "70551", payer: "Aetna PPO", decision: "Pended", tone: "warn", ref: "AUTH-70Q43", updated: "5m ago" },
  { id: "AUTH-70Q39", patient: "Robert King", mrn: "88234", specialty: "Orthopedics", cpt: "27447", payer: "UHC Medicare Adv.", decision: "Denied", tone: "bad", ref: "—", updated: "12m ago" },
  { id: "AUTH-70Q44", patient: "Aisha Bello", mrn: "88235", specialty: "Dermatology", cpt: "11100", payer: "Cigna PPO", decision: "Approved", tone: "ok", ref: "AUTH-70Q44", updated: "18m ago" },
  { id: "AUTH-70Q45", patient: "Daniel Ortega", mrn: "88236", specialty: "Gastroenterology", cpt: "43239", payer: "Aetna HMO", decision: "Approved", tone: "ok", ref: "AUTH-70Q45", updated: "26m ago" },
  { id: "AUTH-70Q47", patient: "Thomas Reed", mrn: "88238", specialty: "Ophthalmology", cpt: "66984", payer: "Medicare Part B", decision: "In review", tone: undefined as unknown as string, ref: "AUTH-70Q47", updated: "31m ago" },
  { id: "AUTH-70Q48", patient: "Henry Adjei", mrn: "88240", specialty: "Pulmonology", cpt: "94010", payer: "UHC PPO", decision: "Denied", tone: "bad", ref: "—", updated: "44m ago" },
  { id: "AUTH-70Q46", patient: "Grace Liu", mrn: "88237", specialty: "Endocrinology", cpt: "95251", payer: "Kaiser HMO", decision: "Approved", tone: "ok", ref: "AUTH-70Q46", updated: "1h ago" },
];

export type PatientRec = {
  mrn: string; name: string; age: number; sex: string; plan: string; pcp: string;
  openReferrals: number; lastActivity: string; risk: "Low" | "Moderate" | "High"; riskTone: string;
};

export const PATIENT_RECORDS: PatientRec[] = [
  { mrn: "88231", name: "Maria Alvarez", age: 47, sex: "F", plan: "BlueShield PPO", pcp: "Dr. Chen", openReferrals: 1, lastActivity: "2m ago", risk: "Moderate", riskTone: "warn" },
  { mrn: "88233", name: "Priya Nair", age: 38, sex: "F", plan: "Aetna PPO", pcp: "Dr. Lombardi", openReferrals: 1, lastActivity: "5m ago", risk: "High", riskTone: "bad" },
  { mrn: "88234", name: "Robert King", age: 72, sex: "M", plan: "UHC Medicare Adv.", pcp: "Dr. Chen", openReferrals: 2, lastActivity: "12m ago", risk: "High", riskTone: "bad" },
  { mrn: "88235", name: "Aisha Bello", age: 34, sex: "F", plan: "Cigna PPO", pcp: "Dr. Park", openReferrals: 0, lastActivity: "18m ago", risk: "Low", riskTone: "ok" },
  { mrn: "88236", name: "Daniel Ortega", age: 55, sex: "M", plan: "Aetna HMO", pcp: "Dr. Lombardi", openReferrals: 1, lastActivity: "26m ago", risk: "Moderate", riskTone: "warn" },
  { mrn: "88237", name: "Grace Liu", age: 25, sex: "F", plan: "Kaiser HMO", pcp: "Dr. Park", openReferrals: 0, lastActivity: "1h ago", risk: "Low", riskTone: "ok" },
  { mrn: "88238", name: "Thomas Reed", age: 78, sex: "M", plan: "Medicare Part B", pcp: "Dr. Chen", openReferrals: 1, lastActivity: "31m ago", risk: "Moderate", riskTone: "warn" },
  { mrn: "88240", name: "Henry Adjei", age: 66, sex: "M", plan: "UHC PPO", pcp: "Dr. Park", openReferrals: 1, lastActivity: "44m ago", risk: "High", riskTone: "bad" },
];

export type AgentNode = {
  key: string; name: string; org: string; kind: "Provider" | "Payer" | "Specialist Network";
  host: string; mcp: string; tools: number; status: "Healthy" | "Degraded"; latency: string; color: string;
};

export const NETWORK_AGENTS: AgentNode[] = [
  { key: "provider", name: "Provider Agent", org: "Riverside Health System", kind: "Provider", host: "CloudHub 2", mcp: "clinical-records-mcp", tools: 3, status: "Healthy", latency: "180ms", color: "var(--provider)" },
  { key: "payer", name: "Payer Agent", org: "BlueShield Plan", kind: "Payer", host: "CloudHub 2", mcp: "referral-auth-mcp", tools: 5, status: "Healthy", latency: "210ms", color: "var(--payer)" },
  { key: "sched", name: "Scheduler Agent", org: "Metro Specialist Network", kind: "Specialist Network", host: "CloudHub 2", mcp: "referral-auth-mcp", tools: 5, status: "Healthy", latency: "165ms", color: "var(--sched)" },
];

export const MCP_SERVERS = [
  { name: "referral-auth-mcp", owner: "Payer + Specialist Network", tools: ["check_eligibility", "request_prior_auth", "find_specialist_slot", "book_appointment", "ehr_write"], status: "Live", gateway: "/referral-auth-mcp/mcp" },
  { name: "clinical-records-mcp", owner: "Health System", tools: ["get_patient_history", "get_clinical_notes", "get_lab_results"], status: "Live", gateway: "/clinical-records-mcp/mcp" },
];

export const SPECIALTY_VOLUME = [
  { label: "Cardio", value: 38, t: "ok" }, { label: "Neuro", value: 24, t: "warn" },
  { label: "Ortho", value: 19, t: "bad" }, { label: "GI", value: 16 },
  { label: "Derm", value: 14 }, { label: "Pulm", value: 11 }, { label: "Endo", value: 6 },
];

export const PAYER_PERF = [
  { payer: "BlueShield", auto: 88, avg: "2.9s", denial: "4%" },
  { payer: "Aetna", auto: 79, avg: "3.6s", denial: "7%" },
  { payer: "UnitedHealth", auto: 71, avg: "4.1s", denial: "11%" },
  { payer: "Cigna", auto: 84, avg: "3.1s", denial: "5%" },
  { payer: "Kaiser", auto: 92, avg: "2.4s", denial: "3%" },
];
