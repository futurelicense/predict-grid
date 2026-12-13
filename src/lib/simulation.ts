import { z } from "zod";
import { forecast, optimize, projectSchema, type Project } from "./core";

export const SIMULATION_PREFIX = "predict-grid:v1:simulation:";
export const MAX_SIMULATION_DAYS = 120;
export const SIMULATION_INTERVAL_MS = 4000;
const budget = z.number().finite().min(0).max(100000000);
const hours = z.number().finite().min(0).max(100000);
const eventSchema = z.object({
  day: z.number().int().min(0).max(MAX_SIMULATION_DAYS),
  at: z.string().datetime(),
  title: z.string().max(150),
  detail: z.string().max(600),
  risk: z.number().min(0).max(1),
  residual: z.number().min(0).max(1),
  actions: z.array(z.string()).max(5),
});
export const simulationSchema = z.object({
  version: z.literal(1),
  runId: z.string(),
  baseline: projectSchema,
  current: projectSchema,
  day: z.number().int().min(0).max(MAX_SIMULATION_DAYS),
  status: z.enum(["running", "paused", "stopped", "completed"]),
  speed: z.union([z.literal(1), z.literal(2), z.literal(4)]),
  alertCount: z.number().int().min(0).max(3),
  budget,
  hours,
  events: z
    .array(eventSchema)
    .min(1)
    .max(MAX_SIMULATION_DAYS + 1),
});
export type Simulation = z.infer<typeof simulationSchema>;
export type SimulationStatus = Simulation["status"];
export type Speed = Simulation["speed"];
const clamp = (n: number, min: number, max: number) =>
  Number(Math.max(min, Math.min(max, n)).toFixed(2));
export function eligibleSimulationActions(p: Project) {
  return [
    ...(p.procurement_delay_days > 0 ? ["procure", "logistics"] : []),
    ...(p.crew_availability_pct < 100 ? ["crew"] : []),
    ...(p.schedule_variance_days > 0 && p.progress < 100 ? ["resequence"] : []),
    ...(p.outage_constraint ? ["outage"] : []),
  ];
}
export function simulationAssessment(run: Simulation) {
  const weather = { status: "synthetic", count: run.alertCount };
  const eligibleActions = eligibleSimulationActions(run.current);
  return {
    forecast: forecast(run.current, weather),
    recommendation: optimize(
      run.current,
      run.budget,
      run.hours,
      weather,
      eligibleActions,
    ),
  };
}
function eventFor(run: Simulation, title: string, detail: string, at: string) {
  const { forecast: f, recommendation: r } = simulationAssessment(run);
  return {
    day: run.day,
    at,
    title,
    detail,
    risk: f.delay_risk_score,
    residual: r.risk_score_after,
    actions: r.selected.map((c) => c.id),
  };
}
export function createSimulation(
  project: Project,
  availableBudget: number,
  availableHours: number,
  runId: string,
  at = new Date().toISOString(),
): Simulation {
  const baseline = projectSchema.parse(project);
  const run: Simulation = {
    version: 1,
    runId,
    baseline: { ...baseline },
    current: { ...baseline },
    day: 0,
    status: baseline.progress >= 100 ? "completed" : "running",
    speed: 1,
    alertCount: 0,
    budget: budget.parse(availableBudget),
    hours: hours.parse(availableHours),
    events: [],
  };
  run.events = [
    eventFor(
      run,
      "Initial assessment ready",
      "Registered baseline copied into a synthetic run. All 32 mitigation combinations evaluated; no actions applied to the real project.",
      at,
    ),
  ];
  return run;
}
export function advanceSimulation(
  run: Simulation,
  at = new Date().toISOString(),
): Simulation {
  if (run.status !== "running") return run;
  if (run.day >= MAX_SIMULATION_DAYS || run.current.progress >= 100)
    return { ...run, status: "completed" };
  const next: Simulation = {
    ...run,
    current: { ...run.current },
    day: run.day + 1,
  };
  const p = next.current;
  let title: string, detail: string;
  switch (run.day % 10) {
    case 0: {
      const before = p.procurement_delay_days;
      p.procurement_delay_days = clamp(before + 7, 0, 365);
      title = "Supplier delivery update";
      detail = `Equipment delay changed from ${before} to ${p.procurement_delay_days} days.`;
      break;
    }
    case 1: {
      const before = p.crew_availability_pct;
      p.crew_availability_pct = clamp(before - 8, 0, 100);
      title = "Crew availability reduced";
      detail = `Available qualified crew changed from ${before}% to ${p.crew_availability_pct}%.`;
      break;
    }
    case 2:
      next.alertCount = 2;
      title = "Example weather alerts introduced";
      detail =
        "Two synthetic weather alerts now contribute to the illustrative score. This is not an observation from NOAA.";
      break;
    case 3: {
      const before = p.schedule_variance_days;
      p.schedule_variance_days = clamp(before + 3, -365, 365);
      p.cost_variance_pct = clamp(p.cost_variance_pct + 0.6, -100, 200);
      title = "Schedule and cost pressure updated";
      detail = `Schedule variance changed from ${before} to ${p.schedule_variance_days} days; cost variance is now ${p.cost_variance_pct}%.`;
      break;
    }
    case 4: {
      const before = p.progress;
      p.progress = clamp(before + 2.5, 0, 100);
      p.procurement_delay_days = clamp(p.procurement_delay_days - 4, 0, 365);
      title = "Partial equipment delivery received";
      detail = `Progress changed from ${before}% to ${p.progress}%; equipment delay is now ${p.procurement_delay_days} days.`;
      break;
    }
    case 5:
      next.alertCount = 0;
      title = "Example weather alerts cleared";
      detail =
        "Synthetic weather pressure removed. Other project delivery pressures remain in the assessment.";
      break;
    case 6: {
      const before = p.crew_availability_pct;
      p.crew_availability_pct = clamp(before + 6, 0, 100);
      title = "Crew availability recovered";
      detail = `Qualified crew availability changed from ${before}% to ${p.crew_availability_pct}%.`;
      break;
    }
    case 7:
      p.procurement_delay_days = clamp(p.procurement_delay_days + 3, 0, 365);
      p.cost_variance_pct = clamp(p.cost_variance_pct + 0.4, -100, 200);
      title = "Logistics constraint introduced";
      detail = `Equipment delay is now ${p.procurement_delay_days} days and cost variance ${p.cost_variance_pct}%.`;
      break;
    case 8: {
      const before = p.progress;
      p.progress = clamp(before + 3, 0, 100);
      p.schedule_variance_days = clamp(p.schedule_variance_days - 2, -365, 365);
      title = "Work package completed";
      detail = `Progress changed from ${before}% to ${p.progress}%; schedule variance is now ${p.schedule_variance_days} days.`;
      break;
    }
    default:
      p.outage_constraint = !p.outage_constraint;
      title = "Outage constraint updated";
      detail = p.outage_constraint
        ? "An example outage constraint is now active. Outage-window changes still require owner approval."
        : "The example outage constraint was removed from the project conditions.";
  }
  if (next.day >= MAX_SIMULATION_DAYS || p.progress >= 100)
    next.status = "completed";
  next.events = [...run.events, eventFor(next, title, detail, at)];
  return next;
}
export function transitionSimulation(
  run: Simulation,
  action: "pause" | "resume" | "stop",
): Simulation {
  if (action === "pause" && run.status === "running")
    return { ...run, status: "paused" };
  if (action === "resume" && run.status === "paused")
    return { ...run, status: "running" };
  if (
    action === "stop" &&
    (run.status === "running" || run.status === "paused")
  )
    return { ...run, status: "stopped" };
  return run;
}
type SimulationStore = Pick<Storage, "getItem" | "setItem">;
export function saveSimulation(store: SimulationStore, run: Simulation) {
  store.setItem(SIMULATION_PREFIX + run.baseline.id, JSON.stringify(run));
}
export function readSimulation(
  store: SimulationStore,
  projectId: string,
  pauseRunning = true,
): Simulation | null {
  const raw = store.getItem(SIMULATION_PREFIX + projectId);
  if (raw === null) return null;
  const run = simulationSchema.parse(JSON.parse(raw));
  if (
    run.baseline.id !== projectId ||
    run.current.id !== projectId ||
    run.events.length !== run.day + 1 ||
    run.events.some((e, i) => e.day !== i)
  )
    throw Error("Saved simulation does not match this project.");
  return pauseRunning && run.status === "running"
    ? { ...run, status: "paused" }
    : run;
}
