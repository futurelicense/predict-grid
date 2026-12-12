import { test } from "node:test";
import assert from "node:assert/strict";
import { SEEDS, forecast, projectSchema } from "../src/lib/core";
import { readProjects, saveProject } from "../src/lib/storage";
import {
  advanceSimulation,
  createSimulation,
  readSimulation,
  saveSimulation,
  simulationAssessment,
  transitionSimulation,
  MAX_SIMULATION_DAYS,
  SIMULATION_PREFIX,
} from "../src/lib/simulation";
const at = "2026-12-12T15:00:00.000Z";
function initial() {
  return createSimulation(SEEDS[0], 600000, 220, "test-run", at);
}
class MemoryStore {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}
test("registration limits survive storage while older projects remain compatible", () => {
  const store = new MemoryStore();
  saveProject(store, {
    ...SEEDS[0],
    id: "registered",
    mitigation_budget: 123000,
    mitigation_hours: 80,
  });
  const saved = readProjects(store).find((p) => p.id === "registered")!;
  assert.equal(saved.mitigation_budget, 123000);
  assert.equal(saved.mitigation_hours, 80);
  assert.equal(projectSchema.parse(SEEDS[0]).mitigation_budget, undefined);
});
test("registration simulation immediately evaluates feasible responses", () => {
  const run = initial(),
    result = simulationAssessment(run);
  assert.equal(run.day, 0);
  assert.equal(run.status, "running");
  assert.equal(run.events.length, 1);
  assert.equal(result.forecast.delay_risk_score, 0.541);
  assert.equal(result.recommendation.risk_score_after, 0.318);
  assert.ok(
    result.recommendation.budget_feasible &&
      result.recommendation.hours_feasible,
  );
  assert.equal(result.recommendation.review_flags.length, 1);
});
test("synthetic changes recalculate risk and recommendations without mutating baseline or seeds", () => {
  const before = JSON.stringify(SEEDS),
    run = initial(),
    baseline = JSON.stringify(run.baseline);
  const next = advanceSimulation(run, at);
  assert.equal(next.day, 1);
  assert.equal(next.current.procurement_delay_days, 52);
  assert.ok(
    simulationAssessment(next).forecast.delay_risk_score >
      simulationAssessment(run).forecast.delay_risk_score,
  );
  assert.equal(next.events.length, 2);
  assert.equal(
    next.events[1].risk,
    simulationAssessment(next).forecast.delay_risk_score,
  );
  assert.equal(
    next.events[1].residual,
    simulationAssessment(next).recommendation.risk_score_after,
  );
  assert.equal(JSON.stringify(next.baseline), baseline);
  assert.equal(JSON.stringify(SEEDS), before);
  assert.equal(run.current.procurement_delay_days, 45);
});
test("pause freezes days, inputs, recommendations and timeline; resume continues the next day", () => {
  const dayOne = advanceSimulation(initial(), at),
    paused = transitionSimulation(dayOne, "pause");
  assert.equal(paused.status, "paused");
  assert.strictEqual(advanceSimulation(paused, at), paused);
  assert.deepEqual(simulationAssessment(paused), simulationAssessment(dayOne));
  const resumed = transitionSimulation(paused, "resume"),
    next = advanceSimulation(resumed, at);
  assert.equal(next.day, 2);
  assert.equal(next.current.crew_availability_pct, 74);
  assert.equal(next.events.length, 3);
});
test("stop retains results and cannot be resumed or advanced", () => {
  const progressed = advanceSimulation(initial(), at),
    stopped = transitionSimulation(progressed, "stop");
  assert.equal(stopped.status, "stopped");
  assert.strictEqual(transitionSimulation(stopped, "resume"), stopped);
  assert.strictEqual(advanceSimulation(stopped, at), stopped);
  assert.deepEqual(stopped.events, progressed.events);
  assert.equal(
    transitionSimulation(transitionSimulation(initial(), "pause"), "stop")
      .status,
    "stopped",
  );
});
test("synthetic weather contributes to score but never claims live provider data", () => {
  let run = initial();
  for (let i = 0; i < 3; i++) run = advanceSimulation(run, at);
  const assessment = simulationAssessment(run);
  assert.equal(run.alertCount, 2);
  assert.equal(assessment.forecast.external_data_used, false);
  assert.equal(assessment.forecast.synthetic_data_used, true);
  assert.equal(
    assessment.forecast.delay_risk_score,
    forecast(run.current).delay_risk_score + 0.05,
  );
  for (let i = 0; i < 3; i++) run = advanceSimulation(run, at);
  assert.equal(run.alertCount, 0);
});
test("all generated conditions stay valid and every recommended portfolio fits resource limits", () => {
  let run = createSimulation({ ...SEEDS[0], progress: 0 }, 0, 0, "bounded", at);
  for (let i = 0; i < MAX_SIMULATION_DAYS + 10; i++) {
    run = advanceSimulation(run, at);
    assert.ok(projectSchema.safeParse(run.current).success);
    const assessment = simulationAssessment(run);
    assert.equal(assessment.recommendation.selected.length, 0);
    assert.ok(
      assessment.recommendation.budget_feasible &&
        assessment.recommendation.hours_feasible,
    );
  }
  assert.equal(run.status, "completed");
  assert.equal(run.day, MAX_SIMULATION_DAYS);
  assert.equal(run.events.length, MAX_SIMULATION_DAYS + 1);
});
test("100% simulated progress completes and stays frozen", () => {
  let run = createSimulation(
    { ...SEEDS[0], progress: 99 },
    600000,
    220,
    "near-complete",
    at,
  );
  for (let i = 0; i < 5; i++) run = advanceSimulation(run, at);
  assert.equal(run.current.progress, 100);
  assert.equal(run.status, "completed");
  assert.strictEqual(advanceSimulation(run, at), run);
  assert.equal(
    createSimulation({ ...SEEDS[0], progress: 100 }, 600000, 220, "done", at)
      .status,
    "completed",
  );
});
test("reload restores running simulations paused, without advancing virtual time", () => {
  const store = new MemoryStore(),
    run = advanceSimulation(initial(), at);
  saveSimulation(store, run);
  const restored = readSimulation(store, SEEDS[0].id)!;
  assert.equal(restored.status, "paused");
  assert.equal(restored.day, 1);
  assert.deepEqual(restored.events, run.events);
  assert.deepEqual(restored.current, run.current);
  assert.equal(readSimulation(store, SEEDS[1].id), null);
  saveSimulation(store, transitionSimulation(run, "stop"));
  assert.equal(readSimulation(store, SEEDS[0].id)!.status, "stopped");
});
test("different project runs are isolated and corrupt snapshots are not silently erased", () => {
  const store = new MemoryStore();
  saveSimulation(store, initial());
  saveSimulation(store, createSimulation(SEEDS[1], 0, 0, "other", at));
  assert.equal(readSimulation(store, SEEDS[0].id)!.budget, 600000);
  assert.equal(readSimulation(store, SEEDS[1].id)!.budget, 0);
  const key = SIMULATION_PREFIX + SEEDS[0].id;
  store.setItem(key, "{");
  assert.throws(() => readSimulation(store, SEEDS[0].id));
  assert.equal(store.getItem(key), "{");
  store.setItem(
    key,
    JSON.stringify(createSimulation(SEEDS[1], 0, 0, "wrong", at)),
  );
  assert.throws(() => readSimulation(store, SEEDS[0].id));
});
test("invalid resource limits are rejected before a run starts", () => {
  for (const invalid of [-1, NaN, Infinity, 100000001])
    assert.throws(() => createSimulation(SEEDS[0], invalid, 220, "bad", at));
  assert.throws(() => createSimulation(SEEDS[0], 600000, 100001, "bad", at));
});

test("recommendations adapt to applicable drivers instead of proposing unconstrained outage changes", () => {
  let run = createSimulation(
    { ...SEEDS[0], outage_constraint: false },
    600000,
    220,
    "context",
    at,
  );
  assert.ok(
    !simulationAssessment(run).recommendation.selected.some(
      (c) => c.id === "outage",
    ),
  );
  const originalActions = simulationAssessment(run).recommendation.selected.map(
    (c) => c.id,
  );
  for (let i = 0; i < 10; i++) run = advanceSimulation(run, at);
  assert.equal(run.current.outage_constraint, true);
  assert.ok(
    simulationAssessment(run).recommendation.selected.some(
      (c) => c.id === "outage",
    ),
  );
  assert.notDeepEqual(
    simulationAssessment(run).recommendation.selected.map((c) => c.id),
    originalActions,
  );
  const calm = createSimulation(
    {
      ...SEEDS[2],
      schedule_variance_days: 0,
      procurement_delay_days: 0,
      crew_availability_pct: 100,
      outage_constraint: false,
    },
    1000000,
    1000,
    "calm",
    at,
  );
  assert.equal(simulationAssessment(calm).recommendation.selected.length, 0);
});
