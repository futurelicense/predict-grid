import { z } from "zod";
export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(3).max(120),
  region: z.string().length(2),
  lat: z.number().min(24).max(50),
  lon: z.number().min(-125).max(-66),
  type: z.enum(["Substation", "Transmission", "Distribution"]),
  budget_m: z.number().positive().max(100000),
  duration_months: z.number().int().min(1).max(240),
  progress: z.number().min(0).max(100),
  schedule_variance_days: z.number().min(-365).max(365),
  cost_variance_pct: z.number().min(-100).max(200),
  procurement_delay_days: z.number().min(0).max(365),
  crew_availability_pct: z.number().min(0).max(100),
  outage_constraint: z.boolean(),
  mitigation_budget: z.number().finite().min(0).max(100000000).optional(),
  mitigation_hours: z.number().finite().min(0).max(100000).optional(),
  status: z.string(),
  demo: z.boolean(),
});
export type Project = z.infer<typeof projectSchema>;
export type Weather = { status: string; count?: number };
export type Feed = {
  source: string;
  status: "live" | "unavailable" | "not_configured";
  count?: number;
  note: string;
  observed_at?: string;
  latest?: string;
};
export const SEEDS: Project[] = [
  {
    id: "PG-001",
    name: "Piedmont 230 kV Substation Expansion",
    region: "NC",
    lat: 35.2271,
    lon: -80.8431,
    type: "Substation",
    budget_m: 45,
    duration_months: 24,
    progress: 38,
    schedule_variance_days: 21,
    cost_variance_pct: 4.8,
    procurement_delay_days: 45,
    crew_availability_pct: 82,
    outage_constraint: true,
    status: "At risk",
    demo: true,
  },
  {
    id: "PG-002",
    name: "Gulf Coast Transmission Reinforcement",
    region: "TX",
    lat: 29.7604,
    lon: -95.3698,
    type: "Transmission",
    budget_m: 118,
    duration_months: 36,
    progress: 61,
    schedule_variance_days: 8,
    cost_variance_pct: 2.1,
    procurement_delay_days: 13,
    crew_availability_pct: 94,
    outage_constraint: false,
    status: "Monitoring",
    demo: true,
  },
  {
    id: "PG-003",
    name: "Mid-Atlantic Distribution Hardening",
    region: "VA",
    lat: 37.5407,
    lon: -77.436,
    type: "Distribution",
    budget_m: 27,
    duration_months: 18,
    progress: 74,
    schedule_variance_days: -4,
    cost_variance_pct: -1.3,
    procurement_delay_days: 2,
    crew_availability_pct: 98,
    outage_constraint: false,
    status: "On track",
    demo: true,
  },
];
export const CONTROLS = [
  {
    id: "procure",
    label: "Expedite long-lead equipment",
    cost: 420000,
    hours: 110,
    effect: 0.3,
    days: 30,
    requires: [],
  },
  {
    id: "crew",
    label: "Add qualified installation crew",
    cost: 280000,
    hours: 300,
    effect: 0.21,
    days: 16,
    requires: [],
  },
  {
    id: "resequence",
    label: "Resequence non-critical work",
    cost: 95000,
    hours: 65,
    effect: 0.12,
    days: 9,
    requires: [],
  },
  {
    id: "outage",
    label: "Request revised outage window",
    cost: 160000,
    hours: 80,
    effect: 0.16,
    days: 12,
    requires: ["owner_review"],
  },
  {
    id: "logistics",
    label: "Establish alternate logistics route",
    cost: 110000,
    hours: 75,
    effect: 0.11,
    days: 8,
    requires: [],
  },
];
const round = (v: number, n = 3) => Number(v.toFixed(n));
export function forecast(p: Project, weather?: Weather) {
  const delay = Math.max(0, p.schedule_variance_days),
    lead = p.procurement_delay_days,
    crew = 100 - p.crew_availability_pct,
    cost = Math.max(0, p.cost_variance_pct),
    external =
      weather?.status === "live" || weather?.status === "synthetic"
        ? Math.min(3, Math.max(0, weather.count ?? 0))
        : 0;
  return {
    delay_risk_score: round(
      Math.max(
        0.06,
        Math.min(
          0.92,
          0.1 +
            0.0035 * delay +
            0.0045 * lead +
            0.004 * crew +
            0.012 * cost +
            0.025 * external +
            (p.outage_constraint ? 0.035 : 0),
        ),
      ),
    ),
    schedule_pressure_days: round(
      Math.max(0, delay + 0.45 * lead + 0.1 * crew),
      1,
    ),
    cost_pressure_pct: round(cost + 0.028 * lead, 2),
    active_weather_alerts: external,
    external_data_used: weather?.status === "live",
    synthetic_data_used: weather?.status === "synthetic",
    calibrated: false,
  };
}
export function scenario(
  p: Project,
  budget: number,
  hours: number,
  selected: string[],
  weather?: Weather,
) {
  if (
    !Number.isFinite(budget) ||
    budget < 0 ||
    budget > 100000000 ||
    !Number.isFinite(hours) ||
    hours < 0 ||
    hours > 100000
  )
    throw Error("Enter valid budget and staff-hour limits.");
  const opts = [...new Set(selected)].map((id) => {
    const c = CONTROLS.find((c) => c.id === id);
    if (!c) throw Error("Unknown mitigation");
    return c;
  });
  const cost = opts.reduce((s, c) => s + c.cost, 0),
    effort = opts.reduce((s, c) => s + c.hours, 0),
    before = forecast(p, weather).delay_risk_score;
  return {
    selected: opts,
    budget_used: cost,
    staff_hours_used: effort,
    budget_feasible: cost <= budget,
    hours_feasible: effort <= hours,
    risk_score_before: before,
    risk_score_after: round(
      before * opts.reduce((s, c) => s * (1 - c.effect), 1),
    ),
    days_recovered: opts.reduce((s, c) => s + c.days, 0),
    review_flags: opts.some((c) => c.requires.includes("owner_review"))
      ? ["Outage-window change requires utility owner approval"]
      : [],
  };
}
export function optimize(
  p: Project,
  budget: number,
  hours: number,
  weather?: Weather,
  eligibleActions?: string[],
) {
  const candidates = Array.from({ length: 2 ** CONTROLS.length }, (_, mask) =>
    scenario(
      p,
      budget,
      hours,
      CONTROLS.filter((_, i) => mask & (1 << i)).map((c) => c.id),
      weather,
    ),
  ).filter(
    (s) =>
      s.budget_feasible &&
      s.hours_feasible &&
      (eligibleActions === undefined ||
        s.selected.every((c) => eligibleActions.includes(c.id))),
  );
  return candidates.sort(
    (a, b) =>
      a.risk_score_after - b.risk_score_after || a.budget_used - b.budget_used,
  )[0]!;
}
