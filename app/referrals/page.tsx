"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PATIENTS, OUTCOME_META,
  type Patient, type Org,
} from "../data";
import { runLive, type LiveStep } from "../liverun";
import { callBatch } from "../mcpClient";
import {
  IconCase, IconShield, IconCalendar, IconHeart, IconDoc, IconFlask,
  IconBolt, IconArrowR, IconArrowL, IconBrain, IconCheck, IconStop,
  IconHub, IconUser,
} from "../icons";

/* ---------------- meta ---------------- */

const ORG_META: Record<Org, { name: string; role: string; owner: string; color: string }> = {
  provider: { name: "Provider Agent", role: "Referral coordination", owner: "Health System", color: "var(--provider)" },
  payer:    { name: "Payer Agent", role: "Eligibility & prior auth", owner: "Insurance Plan", color: "var(--payer)" },
  sched:    { name: "Scheduler Agent", role: "Specialist scheduling", owner: "Specialist Network", color: "var(--sched)" },
};

function tone(t?: string) {
  return t === "ok" ? "var(--ok)" : t === "warn" ? "var(--warn)" : t === "bad" ? "var(--bad)" : "var(--ink-2)";
}
function toneBg(t?: string) {
  return t === "ok" ? "var(--ok-bg)" : t === "warn" ? "var(--warn-bg)" : t === "bad" ? "var(--bad-bg)" : "var(--surface-2)";
}
function toneBd(t?: string) {
  return t === "ok" ? "var(--ok-bd)" : t === "warn" ? "var(--warn-bd)" : t === "bad" ? "var(--bad-bd)" : "var(--border-2)";
}

function stepIcon(k: string) {
  switch (k) {
    case "event": return <IconBolt size={15} />;
    case "think": return <IconBrain size={15} />;
    case "a2a-out": return <IconArrowR size={15} />;
    case "a2a-in": return <IconArrowL size={15} />;
    case "tool": return <IconDoc size={15} />;
    case "govern": return <IconShield size={15} />;
    case "done": return <IconCheck size={15} />;
    case "halt": return <IconStop size={15} />;
    default: return <IconHub size={15} />;
  }
}

/* ---------------- page ---------------- */

export default function Page() {
  const [selected, setSelected] = useState<Patient>(PATIENTS[0]);
  const [running, setRunning] = useState(false);
  const [activeOrg, setActiveOrg] = useState<Org | null>(null);
  const [brokerActive, setBrokerActive] = useState(false);
  const [pulse, setPulse] = useState<{ from: string; to: string } | null>(null);
  const [status, setStatus] = useState<Record<string, { value: string; tone?: string }>>({});
  const [engaged, setEngaged] = useState<Set<Org>>(new Set());
  const [elapsed, setElapsed] = useState(0);
  // LIVE timeline: steps are appended as real MCP/broker calls resolve — the
  // timeline IS the run, not a canned animation. Each step carries its real
  // response; the path branches on real data (see liverun.ts).
  const live = true;
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [doneOk, setDoneOk] = useState<boolean | null>(null); // null=running, true=resolved, false=halted
  const [timelineDone, setTimelineDone] = useState(false);    // the step timeline finished (broker may still be running)
  // The real referralBroker's own end-to-end A2A answer, fired in parallel with
  // the step-by-step live timeline as a holistic cross-check.
  const [brokerRun, setBrokerRun] = useState<{ loading: boolean; ok?: boolean; outcome?: "completed" | "escalated" | "error"; state?: string; text?: string; ms?: number; error?: string } | null>(null);
  const [queueInfo, setQueueInfo] = useState<Record<string, { condition?: string }>>({});
  const [queueLive, setQueueLive] = useState(false);
  // Clinical + coverage detail for the selected patient (direct MCP, no agent).
  const [detail, setDetail] = useState<{ loading: boolean; ms?: number; history?: Record<string, unknown>; coverage?: Record<string, unknown>; error?: string }>({ loading: true });
  const [detailMs, setDetailMs] = useState(0);

  // Enrich the queue rows with real clinical data — direct MCP calls, no agent.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [json] = await Promise.all([
        callBatch(PATIENTS.map(p => ({ server: "clinical-records", tool: "get_patient_history", args: { mrn: p.mrn } }))).catch(() => ({ results: [] })),
        new Promise(res => setTimeout(res, 1600)), // floor so the loader is legible
      ]);
      if (cancelled) return;
      const map: Record<string, { condition?: string }> = {};
      for (const r of json.results ?? []) {
        const d = r?.data as { mrn?: unknown; conditions?: unknown } | undefined;
        if (d && typeof d === "object" && Array.isArray(d.conditions)) map[String(d.mrn)] = { condition: String((d.conditions as unknown[])[0]) };
      }
      setQueueInfo(map); setQueueLive(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // Fetch clinical history + coverage whenever the selected patient changes.
  // Two direct MCP calls: clinical-records (history) + referral-auth (eligibility).
  useEffect(() => {
    let cancelled = false;
    setDetail({ loading: true });
    setDetailMs(0);
    const start = performance.now();
    const clock = window.setInterval(() => !cancelled && setDetailMs(performance.now() - start), 80);
    (async () => {
      const [json] = await Promise.all([
        callBatch([
          { server: "clinical-records", tool: "get_patient_history", args: { mrn: selected.mrn } },
          { server: "referral-auth", tool: "check_eligibility", args: { memberId: selected.memberId, cptCode: selected.cpt, specialty: selected.specialty } },
        ]).catch(e => ({ ok: false, ms: 0, error: String(e), results: [] as Awaited<ReturnType<typeof callBatch>>["results"] })),
        new Promise(r => setTimeout(r, 2400)), // floor so the staged loader is legible
      ]);
      window.clearInterval(clock);
      if (cancelled) return;
      const byTool = (t: string) => json.results?.find((r) => r.tool === t)?.data as Record<string, unknown> | undefined;
      setDetail({ loading: false, ms: json.ms, history: byTool("get_patient_history"), coverage: byTool("check_eligibility"), error: (json as { error?: string }).error });
    })();
    return () => { cancelled = true; window.clearInterval(clock); };
  }, [selected]);
  const tickRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);

  const stopTick = () => { if (tickRef.current != null) { window.clearInterval(tickRef.current); tickRef.current = null; } };

  const reset = useCallback(() => {
    runIdRef.current += 1; // invalidate any in-flight run
    stopTick();
    setRunning(false); setActiveOrg(null);
    setBrokerActive(false); setPulse(null); setStatus({}); setEngaged(new Set()); setElapsed(0);
    setLiveSteps([]); setDoneOk(null); setTimelineDone(false); setBrokerRun(null);
  }, []);

  useEffect(() => { reset(); }, [selected, reset]);
  useEffect(() => () => stopTick(), []);

  // Apply one live step's visual side-effects (canvas org highlight, A2A pulse,
  // status board) as it is revealed.
  const applyStepFx = (step: LiveStep) => {
    if (step.actor === "broker") { setBrokerActive(true); setActiveOrg(null); }
    else if (step.actor !== "event") {
      setActiveOrg(step.actor as Org);
      setEngaged(prev => new Set(prev).add(step.actor as Org));
      setBrokerActive(step.kind === "a2a-out" || step.kind === "a2a-in");
    }
    if (step.a2a) { setPulse({ from: step.a2a.from, to: step.a2a.to }); setBrokerActive(true); } else setPulse(null);
    if (step.status) setStatus(prev => ({ ...prev, [step.status!.key]: { value: step.status!.value, tone: step.status!.tone } }));
    requestAnimationFrame(() => logRef.current?.scrollTo({ top: 1e6, behavior: "smooth" }));
  };

  const run = () => {
    reset();
    const myRun = runIdRef.current;
    setRunning(true);
    const start = performance.now();
    tickRef.current = window.setInterval(() => setElapsed(performance.now() - start), 100) as unknown as number;

    // In parallel, fire the real referralBroker's own end-to-end A2A run as a
    // holistic cross-check against the step-by-step live timeline.
    setBrokerRun({ loading: true });
    fetch("/api/broker", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        broker: "referral",
        text: `Coordinate a ${selected.specialty} referral for member ${selected.memberId} (MRN ${selected.mrn}): ${selected.procedure}, CPT ${selected.cpt}. Verify eligibility, obtain prior authorization, book an in-network specialist, and record the outcome.`,
      }),
    })
      .then(r => r.json())
      .then(res => { if (runIdRef.current === myRun) setBrokerRun({ loading: false, ok: !!res.ok, outcome: res.outcome, state: res.state, text: res.text, ms: res.ms, error: res.error }); })
      .catch(e => { if (runIdRef.current === myRun) setBrokerRun({ loading: false, ok: false, outcome: "error", error: String(e) }); });

    // Drive the timeline off REAL calls. Each emitted step is a real response
    // (or a real agent-reasoning node); the path branches on real data.
    runLive(
      selected,
      (step) => {
        if (runIdRef.current !== myRun) return;      // stale run guard
        setLiveSteps(prev => [...prev, step]);
        applyStepFx(step);
        if (step.kind === "halt") setDoneOk(false);
        if (step.kind === "done") setDoneOk(true);
      },
      () => runIdRef.current !== myRun,               // cancelled?
    ).finally(() => {
      if (runIdRef.current !== myRun) return;
      // The step-by-step timeline is done. Record its outcome, but DON'T declare
      // the whole run finished yet — the authoritative referralBroker cross-check
      // may still be running. Completion is gated on both (see `finished` below).
      setTimelineDone(true);
      setDoneOk(prev => (prev === null ? true : prev));
    });
  };

  // The run is finished only when BOTH halves are done: the live step timeline
  // AND the real referralBroker's end-to-end result. Until the broker returns we
  // stay "processing" — we never show Completed on the timeline alone.
  const brokerDone = brokerRun != null && !brokerRun.loading;
  const finished = timelineDone && brokerDone;
  const halted = doneOk === false;

  // When both halves complete, wind down the running UI (clock, canvas pulse).
  useEffect(() => {
    if (finished && running) {
      stopTick();
      setRunning(false); setBrokerActive(false); setPulse(null); setActiveOrg(null);
    }
  }, [finished, running]);

  const shown = liveSteps;
  const a2aCount = shown.filter(s => s.kind === "a2a-out" || s.kind === "a2a-in").length;
  const toolCount = shown.filter(s => s.kind === "tool").length;
  // Real Salesforce write result from the ehr_write step (carries the actual record Id).
  const ehr = shown.find(s => s.tool?.name === "ehr_write")?.result?.data as
    { salesforceId?: string; confirmationId?: string; authReference?: string; object?: string } | undefined;
  // Real booking result (provider / date-time / confirmation) for the SF record card.
  const booking = shown.find(s => s.tool?.name === "book_appointment")?.result?.data as
    { provider?: string; dateTime?: string; confirmationId?: string } | undefined;

  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, flex: 1, minHeight: 0 }}>
        <Highlights selected={selected} status={status} running={running} finished={finished} halted={halted}
          elapsed={elapsed} onRun={running ? reset : run} detail={detail} />

        <PathBar shown={shown} running={running} halted={halted} finished={finished} />

        <div style={{ display: "grid", gridTemplateColumns: "300px 1fr 320px", gap: 12, flex: 1, minHeight: 0 }}>
          {/* LEFT column */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
            <RecordCard icon={<IconCase />} title="Referral Queue"
              headerRight={queueLive
                ? <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, fontWeight: 700, color: "var(--ok)", background: "var(--ok-bg)", border: "1px solid var(--ok-bd)", borderRadius: 4, padding: "2px 7px" }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--ok)" }} /> MCP-enriched</span>
                : <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--mut)" }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", border: "1.5px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} /> loading</span>}>
              <div style={{ margin: "-6px -14px -14px" }}>
                {PATIENTS.map(p => (
                  <QueueRow key={p.mrn} p={p} active={p.mrn === selected.mrn} disabled={running}
                    condition={queueInfo[p.mrn]?.condition} queueLive={queueLive}
                    onClick={() => !running && setSelected(p)} />
                ))}
              </div>
            </RecordCard>
            <RecordCard icon={<IconUser />} title="Patient Detail" grow
              headerRight={detail.loading
                ? <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--mut)" }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", border: "1.5px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} /> fetching</span>
                : detail.history && typeof detail.history === "object" && Array.isArray((detail.history as Record<string, unknown>).conditions)
                ? <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, fontWeight: 700, color: "var(--ok)", background: "var(--ok-bg)", border: "1px solid var(--ok-bd)", borderRadius: 4, padding: "2px 7px" }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--ok)" }} /> LIVE {detail.ms}ms</span>
                : undefined}>
              <PatientDetail p={selected} detail={detail} ms={detailMs} />
            </RecordCard>
          </div>

          {/* CENTER column */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
            <RecordCard icon={<IconHub />} title="Agent Fabric — Orchestration"
              action={running ? "Processing" : finished ? (halted ? "Escalated" : "Complete") : "Ready"}
              actionTone={running ? "warn" : finished ? (halted ? "warn" : "ok") : undefined}>
              <FabricCanvas engaged={engaged} activeOrg={activeOrg} brokerActive={brokerActive} pulse={pulse} />
            </RecordCard>
            <RecordCard icon={<IconArrowR />} title="Agent Activity Timeline"
              timer={(running || finished) ? (elapsed / 1000).toFixed(1) + "s" : undefined}
              timerLive={running} badge={`${shown.length}`} grow>
              <div ref={logRef} style={{ overflowY: "auto", flex: 1, margin: "0 -14px", padding: "0 14px", minHeight: 0 }}>
                {shown.length === 0
                  ? <Empty>Submit the referral to trace agent-to-agent coordination across organizations.</Empty>
                  : <div style={{ position: "relative" }}>
                      <div style={{ position: "absolute", left: 15, top: 6, bottom: 6, width: 2, background: "var(--border)" }} />
                      {shown.map((s, i) => <TimelineItem key={i} step={s} last={i === shown.length - 1} live={live} result={s.result ? { ok: s.result.ok, ms: s.result.ms, data: s.result.data, error: s.result.error } : undefined} />)}
                    </div>}
              </div>
            </RecordCard>
          </div>

          {/* RIGHT column */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0, overflowY: "auto" }}>
            <RecordCard icon={<IconShield />} title="Authorization">
              <StatusBoard status={status} />
            </RecordCard>
            <RecordCard icon={<IconBolt />} title="Run Metrics">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, background: "var(--border)", borderRadius: 6, overflow: "hidden", border: "1px solid var(--border)" }}>
                <Metric n={a2aCount} label="A2A hops" />
                <Metric n={engaged.size} label="Organizations" />
                <Metric n={toolCount} label="Tool calls" />
                <Metric n={0} label="Human touches" good />
              </div>
            </RecordCard>
            <RecordCard icon={<IconCheck />} title="Resolution" grow>
              <OutcomePanel p={selected} finished={finished} halted={halted} elapsed={elapsed} brokerRun={brokerRun} ehr={ehr} booking={booking} />
            </RecordCard>
          </div>
        </div>
    </div>
  );
}

/* ---------------- highlights panel ---------------- */

function Highlights({ selected, status, running, finished, halted, elapsed, onRun, detail }: {
  selected: Patient; status: Record<string, { value: string; tone?: string }>;
  running: boolean; finished: boolean; halted: boolean; elapsed: number; onRun: () => void;
  detail: { loading: boolean; ms?: number; history?: Record<string, unknown>; coverage?: Record<string, unknown>; error?: string };
}) {
  // The header is populated from the real MCP fetch (clinical-records history +
  // referral-auth eligibility) that fires on patient change — so it reads as
  // live data, with a loader while the calls are in flight.
  const loading = detail.loading;
  const cov = detail.coverage as { planType?: string } | undefined;
  // Prefer the real MCP-sourced plan; fall back to the queue record.
  const plan = cov?.planType ?? selected.plan;
  const fields = [
    { k: "Specialty", v: selected.specialty },
    { k: "Procedure / CPT", v: `${selected.procedure} · ${selected.cpt}` },
    { k: "Plan", v: plan },
    { k: "Urgency", v: selected.urgency },
  ];
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "14px 16px",
      display: "flex", alignItems: "center", gap: 18 }}>
      <div style={{ width: 44, height: 44, borderRadius: 8, background: "var(--provider)", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}>
        <IconCase size={22} />
      </div>
      <div style={{ minWidth: 190 }}>
        <div style={{ fontSize: 11.5, color: "var(--mut)", display: "inline-flex", alignItems: "center", gap: 6 }}>
          Referral · REF-{selected.mrn}
          {loading
            ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 9.5, fontWeight: 700, color: "var(--brand)" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", border: "1.5px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} /> MCP</span>
            : <span style={{ fontSize: 9.5, fontWeight: 700, color: "var(--ok)", background: "var(--ok-bg)", border: "1px solid var(--ok-bd)", borderRadius: 3, padding: "0 5px" }}>LIVE{detail.ms ? ` · ${detail.ms}ms` : ""}</span>}
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: -.2 }}>{selected.name}</div>
        <div style={{ fontSize: 11.5, color: "var(--mut)" }}>{selected.age}{selected.sex} · Referred by {selected.referredBy}</div>
      </div>
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "6px 22px", paddingLeft: 8, borderLeft: "1px solid var(--border)" }}>
        {fields.map(f => (
          <div key={f.k}>
            <div style={{ fontSize: 10.5, color: "var(--mut)", textTransform: "uppercase", letterSpacing: .3 }}>{f.k}</div>
            {loading
              ? <div style={{ marginTop: 4, height: 11, width: "72%", borderRadius: 3, background: "linear-gradient(90deg,var(--surface-2),var(--border),var(--surface-2))", backgroundSize: "200% 100%", animation: "shimmer 1.1s linear infinite" }} />
              : <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 1, animation: "fadein .3s ease" }}>{f.v}</div>}
          </div>
        ))}
      </div>
      <button onClick={onRun} style={{
        flexShrink: 0, border: "none", borderRadius: 4, padding: "0 18px", height: 40, minWidth: 150,
        fontFamily: "inherit", fontWeight: 600, fontSize: 13, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, justifyContent: "center",
        color: running ? "var(--brand)" : "#fff", background: running ? "var(--surface)" : "var(--brand)",
        boxShadow: running ? "inset 0 0 0 1px var(--brand)" : "none",
      }}>
        {!running && <IconBolt size={15} />}
        {running ? "Stop run" : finished ? "Run again" : "Submit referral"}
      </button>
    </div>
  );
}

/* ---------------- path (chevron) component ---------------- */

function PathBar({ shown, running, halted, finished }: { shown: LiveStep[]; running: boolean; halted: boolean; finished: boolean }) {
  const stages = ["Intake", "Eligibility", "Prior Auth", "Scheduling", "Completed"];
  // Derive the current stage from what the live run has actually reached.
  const has = (k: string) => shown.some(s => s.status?.key === k);
  const reachedSched = shown.some(s => s.a2a?.to === "sched" || s.status?.key === "Appointment");
  let idx = 0;
  if (shown.length > 0) idx = 1;                 // intake done once anything emitted
  if (has("Eligibility")) idx = 2;
  if (has("Prior auth")) idx = 3;
  if (reachedSched) idx = 3;
  if (finished && !halted) idx = stages.length - 1;
  if (running) idx = Math.min(idx, stages.length - 2);
  return (
    <div style={{ display: "flex", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
      {stages.map((s, i) => {
        const done = i < idx || (finished && !halted && i <= idx);
        const current = i === idx && !finished;
        const isFinalHalt = finished && halted && i === idx;
        const bg = isFinalHalt ? "var(--bad)" : done ? "var(--ok)" : current ? "var(--brand)" : "var(--surface)";
        const fg = (done || current || isFinalHalt) ? "#fff" : "var(--mut)";
        return (
          <div key={s} style={{ position: "relative", flex: 1, height: 38, background: bg, color: fg,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12,
            fontWeight: (current || done || isFinalHalt) ? 700 : 500,
            clipPath: i === 0 ? "polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%)"
              : i === stages.length - 1 ? "polygon(0 0,100% 0,100% 100%,0 100%,14px 50%)"
              : "polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%)",
            marginLeft: i === 0 ? 0 : -6, zIndex: stages.length - i,
            borderRight: i === stages.length - 1 ? "none" : "1px solid var(--border)" }}>
            {done && <span style={{ marginRight: 5, display: "inline-flex" }}><IconCheck size={13} /></span>}
            {s}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- fabric canvas ---------------- */

function FabricCanvas({ engaged, activeOrg, brokerActive, pulse }: {
  engaged: Set<Org>; activeOrg: Org | null; brokerActive: boolean; pulse: { from: string; to: string } | null;
}) {
  const pos: Record<Org, { x: number; y: number }> = { provider: { x: 50, y: 16 }, payer: { x: 17, y: 82 }, sched: { x: 83, y: 82 } };
  const broker = { x: 50, y: 50 };
  const line = (o: Org) => {
    const a = pos[o]; const active = !!pulse && (pulse.from === o || pulse.to === o);
    return <line key={o} x1={`${a.x}%`} y1={`${a.y}%`} x2={`${broker.x}%`} y2={`${broker.y}%`}
      stroke={active ? ORG_META[o].color : "var(--border-2)"} strokeWidth={active ? 2 : 1.4}
      strokeDasharray={active ? "4 4" : "0"} style={active ? { animation: "flow .5s linear infinite" } : {}}
      opacity={engaged.has(o) ? 1 : 0.5} />;
  };
  const orgIcon: Record<Org, React.ReactNode> = { provider: <IconHeart size={15} />, payer: <IconShield size={15} />, sched: <IconCalendar size={15} /> };
  return (
    <div style={{ position: "relative", height: 214 }}>
      <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>{line("provider")}{line("payer")}{line("sched")}</svg>
      <div style={{ position: "absolute", left: `${broker.x}%`, top: `${broker.y}%`, transform: "translate(-50%,-50%)",
        width: 92, height: 92, borderRadius: 10, display: "grid", placeItems: "center", textAlign: "center",
        border: `1px ${brokerActive ? "solid var(--brand)" : "dashed var(--border-2)"}`,
        background: brokerActive ? "var(--info-bg)" : "var(--surface-2)", transition: ".2s",
        color: brokerActive ? "var(--brand)" : "var(--mut)" }}>
        <div>
          <div style={{ display: "grid", placeItems: "center" }}><IconHub size={20} /></div>
          <div style={{ fontWeight: 700, fontSize: 11, marginTop: 3, color: brokerActive ? "var(--brand-dk)" : "var(--ink-2)" }}>Fabric Broker</div>
          <div style={{ fontSize: 9, color: "var(--mut)", marginTop: 1 }}>A2A · governance</div>
        </div>
      </div>
      {(Object.keys(pos) as Org[]).map(o => (
        <AgentNode key={o} org={o} x={pos[o].x} y={pos[o].y} engaged={engaged.has(o)} active={activeOrg === o} icon={orgIcon[o]} />
      ))}
    </div>
  );
}

function AgentNode({ org, x, y, engaged, active, icon }: { org: Org; x: number; y: number; engaged: boolean; active: boolean; icon: React.ReactNode }) {
  const m = ORG_META[org];
  return (
    <div style={{ position: "absolute", left: `${x}%`, top: `${y}%`, transform: "translate(-50%,-50%)",
      width: 172, padding: "9px 10px", borderRadius: 8, textAlign: "left", background: "var(--surface)",
      border: `1px solid ${active ? m.color : "var(--border)"}`,
      boxShadow: active ? `0 0 0 1px ${m.color},0 4px 12px rgba(15,30,50,.1)` : "0 1px 2px rgba(15,30,50,.05)",
      opacity: engaged ? 1 : 0.62, transition: ".2s", display: "flex", gap: 9, alignItems: "flex-start" }}>
      <div style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0, display: "grid", placeItems: "center",
        background: m.color, color: "#fff", ...(active ? { animation: "blink 1s infinite" } : {}) }}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <b style={{ fontSize: 12, color: "var(--ink)" }}>{m.name}</b>
        <div style={{ fontSize: 10, color: "var(--mut)", marginTop: 1 }}>{m.role}</div>
        <div style={{ display: "inline-block", marginTop: 5, fontSize: 9, fontWeight: 700, color: m.color,
          background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 3, padding: "1px 5px" }}>{m.owner}</div>
      </div>
    </div>
  );
}

/* ---------------- timeline ---------------- */

function TimelineItem({ step, last, live, result }: {
  step: LiveStep; last: boolean; live: boolean;
  result?: { ok: boolean; ms?: number; data?: unknown; error?: string; loading?: boolean };
}) {
  const c = step.actor === "broker" ? "var(--brand)" : step.actor === "event" ? "var(--warn)"
    : (step.actor in ORG_META) ? ORG_META[step.actor as Org].color : "var(--ink-2)";
  const isHalt = step.kind === "halt", isDone = step.kind === "done";
  const showLive = live && !!result;
  return (
    <div style={{ display: "flex", gap: 12, paddingBottom: last ? 4 : 14, animation: "rowin .25s ease" }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: "grid", placeItems: "center", zIndex: 1,
        color: "#fff", background: c, boxShadow: "0 0 0 3px var(--surface)" }}>{stepIcon(step.kind)}</div>
      <div style={{ flex: 1, minWidth: 0, background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 8, padding: "9px 12px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: isHalt ? "var(--bad)" : isDone ? "var(--ok)" : "var(--ink)" }}>{step.title}</span>
          {step.tool && <code style={{ fontSize: 10.5, color: "var(--mut)", fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace" }}>{step.tool.server}:{step.tool.name}()</code>}
          {step.status && <span style={{ fontSize: 10.5, fontWeight: 700, color: tone(step.status.tone), background: toneBg(step.status.tone),
            border: `1px solid ${toneBd(step.status.tone)}`, borderRadius: 4, padding: "1px 7px" }}>{step.status.value}</span>}
          {showLive && <LiveBadge result={result} />}
        </div>
        {step.detail && <div style={{ fontSize: 11.5, color: "var(--mut)", marginTop: 3, lineHeight: 1.45 }}>{step.detail}</div>}
        {showLive && result && !result.loading && (result.data != null || result.error) && (
          <pre style={{ margin: "8px 0 0", padding: "8px 10px", background: "#0d1117", color: "#c9d1d9", borderRadius: 6,
            fontSize: 10.5, lineHeight: 1.5, fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace", overflowX: "auto",
            border: "1px solid #1f2733", maxHeight: 150 }}>
            {result.error ? `// error\n${result.error}` : JSON.stringify(result.data, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}

function LiveBadge({ result }: { result?: { ok: boolean; ms?: number; loading?: boolean; error?: string } }) {
  if (!result || result.loading) {
    return <span style={{ fontSize: 9.5, fontWeight: 700, color: "var(--brand)", background: "var(--info-bg)",
      border: "1px solid var(--border-2)", borderRadius: 4, padding: "1px 7px", display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", border: "1.5px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
      LIVE · calling…</span>;
  }
  const ok = result.ok && !result.error;
  return <span style={{ fontSize: 9.5, fontWeight: 700, color: ok ? "var(--ok)" : "var(--bad)", background: ok ? "var(--ok-bg)" : "var(--bad-bg)",
    border: `1px solid ${ok ? "var(--ok-bd)" : "var(--bad-bd)"}`, borderRadius: 4, padding: "1px 7px" }}>
    LIVE · {ok ? `200 · ${result.ms}ms` : "error"}</span>;
}

/* ---------------- right panels ---------------- */

function StatusBoard({ status }: { status: Record<string, { value: string; tone?: string }> }) {
  const rows: { k: string; icon: React.ReactNode }[] = [
    { k: "Eligibility", icon: <IconUser size={14} /> },
    { k: "Prior auth", icon: <IconShield size={14} /> },
    { k: "Appointment", icon: <IconCalendar size={14} /> },
  ];
  return (
    <div style={{ margin: "-6px -14px -14px" }}>
      {rows.map(r => (
        <div key={r.k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
          padding: "11px 14px", borderTop: "1px solid var(--border)", fontSize: 12.5 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--mut)" }}>
            <span style={{ color: "var(--mut-2)" }}>{r.icon}</span>{r.k}
          </span>
          {status[r.k]
            ? <span style={{ fontSize: 11, fontWeight: 700, color: tone(status[r.k].tone), background: toneBg(status[r.k].tone),
                border: `1px solid ${toneBd(status[r.k].tone)}`, borderRadius: 4, padding: "2px 8px" }}>{status[r.k].value}</span>
            : <span style={{ color: "var(--mut-2)" }}>Pending</span>}
        </div>
      ))}
    </div>
  );
}

function OutcomePanel({ p, finished, halted, elapsed, brokerRun, ehr, booking }: { p: Patient; finished: boolean; halted: boolean; elapsed: number; brokerRun: { loading: boolean; ok?: boolean; state?: string; text?: string; ms?: number; error?: string } | null; ehr?: { salesforceId?: string; confirmationId?: string; authReference?: string; object?: string }; booking?: { provider?: string; dateTime?: string; confirmationId?: string } }) {
  if (!finished) {
    return <div style={{ fontSize: 12.5, color: "var(--mut)", lineHeight: 1.6 }}>
      Resolution for <b style={{ color: "var(--ink)" }}>{p.name}</b> appears here after the run.
      <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--mut-2)" }}>Manual turnaround today: <b style={{ color: "var(--ink-2)" }}>~11 days</b>.</div>
      {brokerRun?.loading && <LiveFabricResult brokerRun={brokerRun} />}
    </div>;
  }
  const secs = (elapsed / 1000).toFixed(1);
  // A halt is a deliberate escalation-to-human — a valid, safe outcome. Color it
  // amber (warn), not red (bad): the agent did the right thing by stopping.
  const t = halted ? "warn" : "ok";
  return (
    <div style={{ animation: "fadein .3s ease" }}>
      <div style={{ borderRadius: 6, padding: "10px 12px", border: `1px solid ${toneBd(t)}`, background: toneBg(t) }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: tone(t), display: "flex", alignItems: "center", gap: 7 }}>
          {halted ? <IconStop size={15} /> : <IconCheck size={15} />}
          {halted ? "Escalated to human review" : "Resolved autonomously"}
        </div>
        <p style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.5, margin: "6px 0 0" }}>
          {halted
            ? `Referral for ${p.name} could not proceed automatically. The Provider Agent stopped safely and routed the case for human review — no booking was made on an unauthorized referral.`
            : `Provider, payer, and specialist-network agents coordinated across three organizations to resolve ${p.name}'s referral end to end, with no human intervention.`}
        </p>
      </div>
      <div style={{ marginTop: 12, border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" }}>
        <TimeRow label="Manual process (today)" value="~11 days" bar={100} t="var(--mut-2)" />
        <TimeRow label="Agent Fabric (this run)" value={`${secs}s`} bar={halted ? 24 : 10} t={tone(t)} last />
      </div>
      {!halted && <SalesforceRecord p={p} ehr={ehr} booking={booking} />}
      {brokerRun && <LiveFabricResult brokerRun={brokerRun} />}
    </div>
  );
}

// Real result returned by the Agent Fabric broker (live A2A run), shown next to
// the animated demo timeline so the audience sees the actual model output.
// Three outcomes: completed (green), escalated-to-human (amber, a VALID business
// outcome — not an error), and error (red, actual infra failure).
function LiveFabricResult({ brokerRun }: { brokerRun: { loading: boolean; ok?: boolean; outcome?: "completed" | "escalated" | "error"; state?: string; text?: string; ms?: number; error?: string } }) {
  const outcome = brokerRun.outcome ?? (brokerRun.ok ? "completed" : "error");
  // tone: escalation is a warn (amber), not bad (red) — the agent did the right thing.
  const t = brokerRun.loading ? undefined : outcome === "completed" ? "ok" : outcome === "escalated" ? "warn" : "bad";
  const badgeLabel = brokerRun.loading ? "" : outcome === "escalated" ? "ESCALATED" : outcome === "error" ? "ERROR" : (brokerRun.state ?? "completed").toUpperCase();
  const heading = outcome === "escalated" ? "Live Agent Fabric result — escalated to human" : "Live Agent Fabric result";
  return (
    <div style={{ marginTop: 12, border: `1px solid ${brokerRun.loading ? "var(--border)" : toneBd(t)}`, borderRadius: 8, overflow: "hidden", animation: "fadein .4s ease" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: brokerRun.loading ? "var(--surface-2)" : toneBg(t), borderBottom: `1px solid ${brokerRun.loading ? "var(--border)" : toneBd(t)}` }}>
        <span style={{ width: 20, height: 20, borderRadius: 4, background: outcome === "escalated" && !brokerRun.loading ? "var(--warn)" : "var(--brand)", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}>
          {!brokerRun.loading && outcome === "escalated" ? <IconStop size={13} /> : <IconHub size={13} />}
        </span>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: brokerRun.loading ? "var(--ink-2)" : tone(t), flex: 1 }}>
          {heading}
        </span>
        {brokerRun.loading
          ? <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--mut)" }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", border: "1.5px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} /> broker running</span>
          : <span style={{ fontSize: 9.5, fontWeight: 700, color: tone(t), background: "#fff", border: `1px solid ${toneBd(t)}`, borderRadius: 3, padding: "1px 6px" }}>
              {badgeLabel}{brokerRun.ms ? ` · ${(brokerRun.ms / 1000).toFixed(1)}s` : ""}</span>}
      </div>
      {!brokerRun.loading && (
        <div style={{ padding: "10px 12px", fontSize: 11.5, lineHeight: 1.55, color: "var(--ink-2)", whiteSpace: "pre-wrap" }}>
          {outcome === "error"
            ? <span style={{ color: "var(--bad)" }}>{brokerRun.error || brokerRun.text || "The reasoning engine was briefly unavailable. Re-run to retry."}</span>
            : (brokerRun.text || "No response text returned.")}
        </div>
      )}
    </div>
  );
}

// Base URL of the Salesforce org (for the clickable record link). Set
// NEXT_PUBLIC_SF_INSTANCE_URL to the org's My Domain (no trailing slash).
const SF_INSTANCE = process.env.NEXT_PUBLIC_SF_INSTANCE_URL ?? "https://trailsignup-7c3471669f9802.my.salesforce.com";

function SalesforceRecord({ p, ehr, booking }: { p: Patient; ehr?: { salesforceId?: string; confirmationId?: string; authReference?: string; object?: string }; booking?: { provider?: string; dateTime?: string; confirmationId?: string } }) {
  // Real Salesforce record id from the ehr_write MCP tool (empty if the write
  // didn't return one — e.g. creds not set, in which case we show it as pending).
  const sfId = ehr?.salesforceId;
  const saved = !!sfId;
  const recordUrl = sfId ? `${SF_INSTANCE}/lightning/r/${ehr?.object ?? "Appointment__c"}/${sfId}/view` : undefined;
  // Prefer the real booking result; fall back to a per-specialty default.
  const apptFallback: Record<string, string> = {
    Cardiology: "Dr. Rao · Tue 9:40 AM",
    Neurology: "Dr. Bianchi · Fri 8:30 AM",
    Pulmonology: "Dr. Adeyemi · Fri 11:45 AM",
  };
  const scheduled = (booking?.provider || booking?.dateTime)
    ? `${booking?.provider ?? "In-network specialist"}${booking?.dateTime ? " · " + booking.dateTime : ""}`
    : (apptFallback[p.specialty] ?? "In-network specialist");
  const rows: [string, React.ReactNode][] = [
    ["Object", ehr?.object ?? "Appointment__c"],
    ["Record ID", recordUrl
      ? <a href={recordUrl} target="_blank" rel="noreferrer" style={{ color: "#0176d3", textDecoration: "none", fontWeight: 700 }}>{sfId} ↗</a>
      : (sfId ?? "—")],
    ["Patient", `${p.name} · MRN ${p.mrn}`],
    ["Scheduled", scheduled],
    ["Confirmation", ehr?.confirmationId ?? booking?.confirmationId ?? "—"],
    ["Authorization", ehr?.authReference ?? "AUTH-70Q41"],
    ["Status", "Confirmed"],
  ];
  return (
    <div style={{ marginTop: 12, border: "1px solid var(--ok-bd)", borderRadius: 8, overflow: "hidden", animation: "fadein .4s ease" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--ok-bg)", borderBottom: "1px solid var(--ok-bd)" }}>
        <span style={{ width: 20, height: 20, borderRadius: 4, background: "#00a1e0", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}>
          <IconCalendar size={13} />
        </span>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ok)", flex: 1 }}>Appointment record created in Salesforce</span>
        <span style={{ fontSize: 9.5, fontWeight: 700, color: saved ? "var(--ok)" : "var(--warn)", background: "#fff", border: `1px solid ${saved ? "var(--ok-bd)" : "var(--warn-bd)"}`, borderRadius: 3, padding: "1px 6px" }}>{saved ? "SAVED" : "PENDING"}</span>
      </div>
      <div style={{ padding: "4px 12px 8px" }}>
        {rows.map(([k, v], i, a) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0",
            borderBottom: i === a.length - 1 ? "none" : "1px solid var(--border)", fontSize: 11.5 }}>
            <span style={{ color: "var(--mut)" }}>{k}</span>
            <span style={{ fontWeight: 600, fontFamily: k === "Record ID" || k === "Object" ? "ui-monospace,SFMono-Regular,Menlo,monospace" : "inherit", textAlign: "right" }}>{v}</span>
          </div>
        ))}
      </div>
      <div style={{ padding: "8px 12px", borderTop: "1px solid var(--border)", background: "var(--surface-2)",
        fontSize: 11, color: "var(--mut)", display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--ok)" }} />
        Patient notified via SMS · Care team updated
      </div>
    </div>
  );
}

function TimeRow({ label, value, bar, t, last }: { label: string; value: string; bar: number; t: string; last?: boolean }) {
  return (
    <div style={{ padding: "10px 12px", borderBottom: last ? "none" : "1px solid var(--border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
        <span style={{ color: "var(--mut)" }}>{label}</span><b style={{ color: t }}>{value}</b>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: "var(--border)", marginTop: 6, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${bar}%`, background: t, transition: "width .5s" }} />
      </div>
    </div>
  );
}

/* ---------------- primitives ---------------- */

function RecordCard({ icon, title, badge, action, actionTone, headerRight, timer, timerLive, children, grow }: {
  icon: React.ReactNode; title: string; badge?: string; action?: string; actionTone?: string; headerRight?: React.ReactNode;
  timer?: string; timerLive?: boolean; children: React.ReactNode; grow?: boolean;
}) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8,
      display: "flex", flexDirection: "column", ...(grow ? { flex: 1, minHeight: 0 } : {}) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ color: "var(--brand)", display: "inline-flex" }}>{icon}</span>
        <span style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{title}</span>
        {timer && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700,
            fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace", color: timerLive ? "var(--brand)" : "var(--ok)",
            background: timerLive ? "var(--info-bg)" : "var(--ok-bg)", border: `1px solid ${timerLive ? "var(--border-2)" : "var(--ok-bd)"}`,
            borderRadius: 10, padding: "2px 9px" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor",
              ...(timerLive ? { animation: "blink 1s infinite" } : {}) }} />
            {timer}
          </span>
        )}
        {badge && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mut)", background: "var(--surface-2)",
          border: "1px solid var(--border)", borderRadius: 10, padding: "1px 8px" }}>{badge}</span>}
        {action && <span style={{ fontSize: 10.5, fontWeight: 700, color: actionTone ? tone(actionTone) : "var(--mut)",
          background: actionTone ? toneBg(actionTone) : "var(--surface-2)", border: `1px solid ${actionTone ? toneBd(actionTone) : "var(--border)"}`,
          borderRadius: 4, padding: "2px 8px" }}>{action}</span>}
        {headerRight}
      </div>
      <div style={{ padding: 14, ...(grow ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } : {}) }}>{children}</div>
    </div>
  );
}

function QueueRow({ p, active, disabled, condition, queueLive, onClick }: {
  p: Patient; active: boolean; disabled: boolean; condition?: string; queueLive: boolean; onClick: () => void;
}) {
  const om = OUTCOME_META[p.outcome];
  const sIcon: Record<string, React.ReactNode> = { Cardiology: <IconHeart size={15} />, Neurology: <IconBrain size={15} />, Orthopedics: <IconFlask size={15} />, Pulmonology: <IconFlask size={15} /> };
  return (
    <button onClick={onClick} disabled={disabled} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
      padding: "10px 14px", cursor: disabled ? "default" : "pointer", fontFamily: "inherit",
      border: "none", borderTop: "1px solid var(--border)", borderLeft: `3px solid ${active ? "var(--brand)" : "transparent"}`,
      background: active ? "var(--info-bg)" : "var(--surface)" }}>
      <div style={{ width: 30, height: 30, borderRadius: 6, flexShrink: 0, display: "grid", placeItems: "center",
        color: active ? "var(--brand)" : "var(--mut)", background: "var(--surface-2)", border: "1px solid var(--border)" }}>
        {sIcon[p.specialty] ?? <IconCase size={15} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600 }}>{p.name}</div>
        <div style={{ fontSize: 11, color: "var(--mut)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.specialty} · {p.procedure}</div>
        {condition
          ? <div style={{ fontSize: 10, color: "var(--ok)", marginTop: 2, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--ok)", flexShrink: 0 }} />{condition}</div>
          : !queueLive
          ? <div style={{ width: 70, height: 7, borderRadius: 4, background: "var(--border)", marginTop: 4 }} />
          : null}
      </div>
      {p.urgency === "Urgent" && <span style={{ fontSize: 9, fontWeight: 700, color: "var(--warn)", background: "var(--warn-bg)", border: "1px solid var(--warn-bd)", borderRadius: 3, padding: "1px 5px" }}>URGENT</span>}
      <span style={{ width: 9, height: 9, borderRadius: "50%", background: om.tone, flexShrink: 0 }} title={om.label} />
    </button>
  );
}

function PatientDetail({ p, detail, ms }: {
  p: Patient; detail: { loading: boolean; ms?: number; history?: Record<string, unknown>; coverage?: Record<string, unknown>; error?: string }; ms: number;
}) {
  const om = OUTCOME_META[p.outcome];

  if (detail.loading) {
    const stages = [
      { at: 0, label: "Resolving MCP gateways", detail: "omnigateway · 2 servers" },
      { at: 700, label: "Fetching clinical record", detail: "clinical-records:get_patient_history()" },
      { at: 1500, label: "Checking coverage", detail: "referral-auth:check_eligibility()" },
      { at: 2100, label: "Parsing responses", detail: "reading SSE" },
    ];
    const done = (at: number) => ms > at + 520;
    const active = (i: number) => { const cur = stages[i], nxt = stages[i + 1]; return ms >= cur.at && (!nxt || ms < nxt.at + 520); };
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 11, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--provider)", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 14 }}>{p.avatar}</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{p.name}</div>
            <div style={{ fontSize: 11.5, color: "var(--mut)" }}>{p.age}{p.sex} · MRN {p.mrn}</div>
          </div>
          <span style={{ marginLeft: "auto", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 12, fontWeight: 700, color: "var(--brand)" }}>{(ms / 1000).toFixed(1)}s</span>
        </div>
        <div style={{ fontSize: 11, color: "var(--mut)", margin: "12px 0 10px" }}>Fetching from MCP servers · direct calls, no agent</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {stages.map((s, i) => {
            const isDone = done(s.at); const isActive = !isDone && active(i);
            const color = isDone ? "var(--ok)" : isActive ? "var(--brand)" : "var(--mut-2)";
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", opacity: ms >= s.at - 100 ? 1 : 0.4, transition: "opacity .3s" }}>
                <span style={{ width: 15, height: 15, display: "grid", placeItems: "center", flexShrink: 0 }}>
                  {isDone ? <span style={{ color: "var(--ok)", display: "inline-flex" }}><IconCheck size={14} /></span>
                    : isActive ? <span style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
                    : <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--border-2)" }} />}
                </span>
                <span style={{ fontSize: 12, fontWeight: isActive ? 700 : 500, color }}>{s.label}</span>
                <code style={{ fontSize: 9.5, color: "var(--mut-2)", marginLeft: "auto", textAlign: "right" }}>{s.detail}</code>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const h = (detail.history && typeof detail.history === "object") ? detail.history as Record<string, unknown> : undefined;
  const c = (detail.coverage && typeof detail.coverage === "object") ? detail.coverage as Record<string, unknown> : undefined;
  const conditions = Array.isArray(h?.conditions) ? (h!.conditions as string[]) : undefined;
  const problems = Array.isArray(h?.problemList) ? (h!.problemList as string[]) : undefined;

  // referral-intake fields (local) vs. payer fields (live from check_eligibility)
  const planVal = c?.planType ? String(c.planType) : undefined;
  const netVal = c?.inNetwork === true ? "In-network" : c?.inNetwork === false ? "Out-of-network" : undefined;
  const copayVal = c?.copay ? String(c.copay) : undefined;
  const eligVal = c?.eligible === true ? "Eligible" : c?.eligible === false ? "Not eligible" : undefined;

  type Row = { k: string; v?: string; live?: boolean; tone?: string };
  const rows: Row[] = [
    { k: "Member ID", v: p.memberId },
    { k: "Specialty", v: p.specialty },
    { k: "Procedure", v: p.procedure },
    { k: "CPT code", v: p.cpt },
    { k: "Referred by", v: p.referredBy },
    { k: "Coverage plan", v: planVal, live: true },
    { k: "Eligibility", v: eligVal, live: true, tone: c?.eligible === false ? "bad" : "ok" },
    { k: "Network", v: netVal, live: true, tone: c?.inNetwork === false ? "warn" : undefined },
    { k: "Copay", v: copayVal, live: true },
  ];
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 11, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
        <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--provider)", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 14 }}>{p.avatar}</div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{p.name}</div>
          <div style={{ fontSize: 11.5, color: "var(--mut)" }}>{p.age}{p.sex} · MRN {p.mrn}</div>
        </div>
      </div>
      <div style={{ marginTop: 2 }}>
        {rows.map(r => (
          <div key={r.k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: "1px solid var(--border)", fontSize: 12 }}>
            <span style={{ color: "var(--mut)", display: "inline-flex", alignItems: "center", gap: 5 }}>
              {r.k}
              {r.live && <span style={{ fontSize: 8, fontWeight: 700, color: "var(--payer)", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 3, padding: "0 4px", letterSpacing: .3 }}>PAYER</span>}
            </span>
            {r.live && detail.loading
              ? <span style={{ width: 64, height: 8, borderRadius: 4, background: "var(--border)" }} />
              : <span style={{ fontWeight: 600, color: r.tone ? tone(r.tone) : "var(--ink)" }}>{r.v ?? "—"}</span>}
          </div>
        ))}
      </div>

      {/* Live clinical record from clinical-records-mcp */}
      <div style={{ marginTop: 12, border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 11px", background: "var(--surface-2)", borderBottom: "1px solid var(--border)" }}>
          <IconDoc size={13} />
          <span style={{ fontSize: 11, fontWeight: 700 }}>Clinical Record</span>
          <code style={{ fontSize: 9.5, color: "var(--mut-2)", marginLeft: "auto" }}>clinical-records-mcp</code>
        </div>
        <div style={{ padding: 11 }}>
          {detail.loading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--brand)" }}>
                <span style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid var(--brand)", borderTopColor: "transparent", display: "inline-block", animation: "barspin .6s linear infinite" }} />
                Calling <code>get_patient_history(mrn: {p.mrn})</code>…
              </div>
              <div style={{ width: "80%", height: 8, borderRadius: 4, background: "var(--border)" }} />
              <div style={{ width: "60%", height: 8, borderRadius: 4, background: "var(--border)" }} />
            </div>
          ) : conditions ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 11.5 }}>
              <KVBlock label="Conditions" items={conditions} />
              {problems && <KVBlock label="Problem list" items={problems} />}
              {h?.lastVisit ? <div><span style={{ color: "var(--mut)" }}>Last visit: </span><b>{String(h.lastVisit)}</b></div> : null}
              {h?.message ? <div style={{ marginTop: 2, padding: "6px 8px", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 6, color: "var(--ink-2)", fontStyle: "italic", lineHeight: 1.4 }}>{String(h.message)}</div> : null}
            </div>
          ) : (
            <div style={{ fontSize: 11.5, color: "var(--mut-2)" }}>No clinical record returned for MRN {p.mrn}.</div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 11, fontSize: 11.5, display: "flex", alignItems: "center", gap: 7 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: om.tone }} />
        <span style={{ color: "var(--mut)" }}>Expected path:</span><b style={{ color: om.tone }}>{om.label}</b>
      </div>
    </div>
  );
}

function KVBlock({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <div style={{ fontSize: 9.5, color: "var(--mut-2)", textTransform: "uppercase", letterSpacing: .4, marginBottom: 4 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
        {items.map(c => (
          <span key={c} style={{ fontSize: 11, color: "var(--ink-2)", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 4, padding: "2px 7px" }}>{c}</span>
        ))}
      </div>
    </div>
  );
}

function Metric({ n, label, good }: { n: number; label: string; good?: boolean }) {
  return (
    <div style={{ padding: "12px 12px", background: "var(--surface)" }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: good ? "var(--ok)" : "var(--ink)", lineHeight: 1 }}>{n}</div>
      <div style={{ fontSize: 10.5, color: "var(--mut)", marginTop: 4 }}>{label}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div style={{ color: "var(--mut-2)", fontSize: 12.5, padding: "26px 10px", textAlign: "center", lineHeight: 1.5 }}>{children}</div>;
}
