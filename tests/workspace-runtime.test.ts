import { test } from "node:test";
import assert from "node:assert/strict";
import { SEEDS } from "../src/lib/core";
import { projectView } from "../src/lib/project-view";
import { WorkspaceRuntime } from "../src/lib/workspace-runtime";
import { SIMULATION_PREFIX } from "../src/lib/simulation";
import { createWorkspace, workspaceStorage } from "../src/lib/workspaces";
class MemoryStore {
  data = new Map<string, string>();
  fail = false;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.fail) throw Error("quota");
    this.data.set(k, v);
  }
}
function setup() {
  const store = new MemoryStore();
  let now = 0;
  const runtime = new WorkspaceRuntime(store, () => now);
  runtime.load(SEEDS);
  return { store, runtime, setNow: (n: number) => (now = n) };
}
test("one workspace clock advances multiple projects independently without selection or navigation state", () => {
  const { runtime, setNow } = setup();
  runtime.start(SEEDS[0], 600000, 220, 1);
  runtime.start(SEEDS[1], 600000, 220, 4);
  setNow(1000);
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 0);
  assert.equal(runtime.getSnapshot().runs["PG-002"].day, 1);
  for (const n of [2000, 3000, 4000]) {
    setNow(n);
    runtime.tick();
  }
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 1);
  assert.equal(runtime.getSnapshot().runs["PG-002"].day, 4);
  const before = runtime.getSnapshot();
  runtime.tick();
  assert.strictEqual(runtime.getSnapshot(), before);
});
test("all subscribers and project projections observe the same conditions, risk and recommendation", () => {
  const { runtime, setNow } = setup(),
    original = JSON.stringify(SEEDS[0]);
  let notifications = 0;
  const unsubscribe = runtime.subscribe(() => notifications++);
  runtime.start(SEEDS[0], 600000, 220, 4);
  setNow(1000);
  runtime.tick();
  const snapshot = runtime.getSnapshot(),
    run = snapshot.runs["PG-001"];
  const views = ["command", "portfolio", "risk", "optimizer"].map(() =>
    projectView(SEEDS[0], run),
  );
  for (const view of views) {
    assert.equal(view.project.procurement_delay_days, 52);
    assert.equal(view.forecast.delay_risk_score, run.events.at(-1)!.risk);
    assert.equal(
      view.recommendation!.risk_score_after,
      run.events.at(-1)!.residual,
    );
    assert.equal(view.project.status, "At risk");
  }
  assert.equal(JSON.stringify(SEEDS[0]), original);
  assert.equal(notifications, 2);
  unsubscribe();
});
test("pause and stop freeze one project globally while another continues; resume does not catch up skipped days", () => {
  const { runtime, setNow } = setup();
  runtime.start(SEEDS[0], 600000, 220, 4);
  runtime.start(SEEDS[1], 600000, 220, 4);
  setNow(1000);
  runtime.tick();
  runtime.action("PG-001", "pause");
  const paused = runtime.getSnapshot().runs["PG-001"];
  setNow(2000);
  runtime.tick();
  assert.strictEqual(runtime.getSnapshot().runs["PG-001"], paused);
  assert.equal(runtime.getSnapshot().runs["PG-002"].day, 2);
  runtime.action("PG-002", "stop");
  const stopped = runtime.getSnapshot().runs["PG-002"];
  setNow(50000);
  runtime.tick();
  assert.strictEqual(runtime.getSnapshot().runs["PG-002"], stopped);
  runtime.action("PG-001", "resume");
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 1);
  setNow(51000);
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 2);
  runtime.action("PG-002", "resume");
  assert.strictEqual(runtime.getSnapshot().runs["PG-002"], stopped);
});
test("current simulated project stays visible after Stop instead of reverting to baseline", () => {
  const { runtime, setNow } = setup();
  runtime.start(SEEDS[0], 600000, 220, 4);
  setNow(1000);
  runtime.tick();
  runtime.action("PG-001", "stop");
  const view = projectView(SEEDS[0], runtime.getSnapshot().runs["PG-001"]);
  assert.equal(view.project.procurement_delay_days, 52);
  assert.equal(view.baseline.procurement_delay_days, 45);
  assert.equal(view.run!.status, "stopped");
});
test("synthetic snapshots never mix live public weather into simulated scores", () => {
  const { runtime } = setup();
  runtime.start(SEEDS[0], 600000, 220);
  const run = runtime.getSnapshot().runs["PG-001"];
  const synthetic = projectView(SEEDS[0], run, { status: "live", count: 3 });
  assert.equal(synthetic.forecast.delay_risk_score, 0.541);
  assert.equal(synthetic.forecast.synthetic_data_used, true);
  assert.equal(synthetic.forecast.external_data_used, false);
  const observed = projectView(SEEDS[0], undefined, {
    status: "live",
    count: 3,
  });
  assert.equal(observed.forecast.delay_risk_score, 0.616);
  assert.equal(observed.forecast.external_data_used, true);
});
test("workspace disposal pauses all owned projects and reload restores all snapshots paused", () => {
  const { runtime, store, setNow } = setup();
  runtime.start(SEEDS[0], 600000, 220, 4);
  runtime.start(SEEDS[1], 0, 0, 4);
  setNow(1000);
  runtime.tick();
  runtime.pauseOwned();
  assert.deepEqual(runtime.getSnapshot().owned, []);
  assert.equal(runtime.getSnapshot().runs["PG-001"].status, "paused");
  assert.equal(runtime.getSnapshot().runs["PG-002"].status, "paused");
  const restored = new WorkspaceRuntime(store);
  restored.load(SEEDS);
  assert.equal(restored.getSnapshot().runs["PG-001"].day, 1);
  assert.equal(restored.getSnapshot().runs["PG-002"].day, 1);
  assert.deepEqual(restored.getSnapshot().owned, []);
});
test("a second tab follows remote state without starting duplicate clocks and can pause or take control", () => {
  const { runtime: owner, store, setNow } = setup();
  let now = 0;
  const follower = new WorkspaceRuntime(store, () => now);
  follower.load(SEEDS);
  owner.start(SEEDS[0], 600000, 220, 4);
  follower.receive("PG-001");
  assert.equal(follower.getSnapshot().runs["PG-001"].status, "running");
  assert.deepEqual(follower.getSnapshot().owned, []);
  now = 1000;
  follower.tick();
  assert.equal(follower.getSnapshot().runs["PG-001"].day, 0);
  setNow(1000);
  owner.tick();
  follower.receive("PG-001");
  assert.equal(follower.getSnapshot().runs["PG-001"].day, 1);
  follower.action("PG-001", "pause");
  owner.receive("PG-001");
  assert.deepEqual(owner.getSnapshot().owned, []);
  assert.equal(owner.getSnapshot().runs["PG-001"].status, "paused");
  follower.action("PG-001", "resume");
  owner.receive("PG-001");
  assert.deepEqual(owner.getSnapshot().owned, []);
  now = 2000;
  follower.tick();
  owner.receive("PG-001");
  assert.equal(owner.getSnapshot().runs["PG-001"].day, 2);
});
test("storage failures pause only the affected clock and preserve the current in-memory result for recovery", () => {
  const { runtime, store, setNow } = setup();
  runtime.start(SEEDS[0], 600000, 220, 4);
  store.fail = true;
  setNow(1000);
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-001"].status, "paused");
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 1);
  assert.match(runtime.getSnapshot().errors["PG-001"], /unable to save/);
  assert.deepEqual(runtime.getSnapshot().owned, []);
  store.fail = false;
  runtime.action("PG-001", "resume");
  setNow(2000);
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-001"].day, 2);
  assert.equal(runtime.getSnapshot().errors["PG-001"], "");
});
test("separate workspace runtimes isolate identical project IDs and only pause their own clocks", () => {
  const store = new MemoryStore(),
    a = createWorkspace(
      store,
      "A workspace",
      "f970ee96-de39-4dc2-8a37-752c28100001",
    ),
    b = createWorkspace(
      store,
      "B workspace",
      "f970ee96-de39-4dc2-8a37-752c28100002",
    );
  let now = 0;
  const first = new WorkspaceRuntime(workspaceStorage(store, a), () => now),
    second = new WorkspaceRuntime(workspaceStorage(store, b), () => now);
  first.load(SEEDS);
  second.load(SEEDS);
  first.start(SEEDS[0], 600000, 220, 4);
  second.start(SEEDS[0], 0, 0, 1);
  first.pauseOwned();
  now = 4000;
  second.tick();
  assert.equal(first.getSnapshot().runs["PG-001"].day, 0);
  assert.equal(second.getSnapshot().runs["PG-001"].day, 1);
  assert.equal(second.getSnapshot().runs["PG-001"].budget, 0);
});
test("corrupt simulation snapshots cannot prevent other projects from running", () => {
  const { runtime, store, setNow } = setup();
  store.setItem(SIMULATION_PREFIX + "PG-001", "{");
  runtime.receive("PG-001");
  assert.match(runtime.getSnapshot().errors["PG-001"], /invalid data/);
  runtime.start(SEEDS[1], 0, 0, 4);
  setNow(1000);
  runtime.tick();
  assert.equal(runtime.getSnapshot().runs["PG-002"].day, 1);
});
