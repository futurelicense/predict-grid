import { test } from "node:test";
import assert from "node:assert/strict";
import { SEEDS, CONTROLS, forecast, scenario, optimize } from "../src/lib/core";
import { readProjects, saveProject, STORAGE_PREFIX } from "../src/lib/storage";
import { fetchFeeds, explainProject } from "../src/lib/providers.server";

test("forecast, scenarios, and optimizer share live weather baseline", () => {
  const weather = { status: "live", count: 3 },
    p = SEEDS[0];
  assert.equal(forecast(p).delay_risk_score, 0.541);
  assert.equal(forecast(p, weather).delay_risk_score, 0.616);
  assert.equal(scenario(p, 600000, 220, [], weather).risk_score_before, 0.616);
  assert.equal(optimize(p, 600000, 220, weather).risk_score_before, 0.616);
});
test("ahead-of-schedule variance cannot cancel procurement pressure", () => {
  const p = {
    ...SEEDS[0],
    schedule_variance_days: -30,
    procurement_delay_days: 50,
    crew_availability_pct: 100,
  };
  assert.equal(forecast(p).schedule_pressure_days, 22.5);
});
test("optimizer returns minimal score among all feasible combinations", () => {
  const p = SEEDS[0],
    budget = 600000,
    hours = 220;
  const winner = optimize(p, budget, hours);
  assert.ok(winner.budget_feasible && winner.hours_feasible);
  for (let mask = 0; mask < 32; mask++) {
    const s = scenario(
      p,
      budget,
      hours,
      CONTROLS.filter((_, i) => mask & (1 << i)).map((c) => c.id),
    );
    if (s.budget_feasible && s.hours_feasible)
      assert.ok(winner.risk_score_after <= s.risk_score_after);
  }
  assert.equal(optimize(p, 0, 0).selected.length, 0);
  assert.equal(scenario(p, 1, 1, ["procure"]).budget_feasible, false);
  assert.equal(scenario(p, 1, 1, ["procure"]).hours_feasible, false);
  assert.equal(scenario(p, 1000000, 500, ["outage"]).review_flags.length, 1);
  assert.throws(() => scenario(p, -1, 500, []));
  assert.throws(() => scenario(p, 100, 500, ["unknown"]));
});
class MemoryStore {
  data = new Map<string, string>();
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
    this.data.set(k, v);
  }
}
test("independent additions from two tabs survive reload without shared-array overwrite", () => {
  const store = new MemoryStore();
  const tabA = readProjects(store),
    tabB = readProjects(store);
  assert.equal(tabA.length, 3);
  assert.equal(tabB.length, 3);
  saveProject(store, { ...tabA[0], id: "a", name: "Project A", demo: false });
  saveProject(store, { ...tabB[0], id: "b", name: "Project B", demo: false });
  assert.equal(readProjects(store).length, 5);
  assert.throws(() => saveProject(store, { ...SEEDS[0], id: "a" }));
  assert.throws(() => saveProject(store, SEEDS[0]));
});
test("invalid saved data is reported without replacing storage", () => {
  const store = new MemoryStore();
  store.setItem(STORAGE_PREFIX + "broken", "{");
  assert.throws(() => readProjects(store));
  assert.equal(store.getItem(STORAGE_PREFIX + "broken"), "{");
});
test("provider HTTP failures never expose credentials or request URLs", async () => {
  const original = globalThis.fetch,
    oldFred = process.env.FRED_API_KEY,
    oldEia = process.env.EIA_API_KEY,
    oldGroq = process.env.GROQ_API_KEY;
  process.env.FRED_API_KEY = "fred-secret";
  process.env.EIA_API_KEY = "eia-secret";
  process.env.GROQ_API_KEY = "groq-secret";
  globalThis.fetch = async (input) => {
    throw Error(`Failure for ${input}; groq-secret`);
  };
  try {
    const feeds = await fetchFeeds(SEEDS[0]),
      ai = await explainProject(SEEDS[0], "Explain", forecast(SEEDS[0]));
    assert.ok(Object.values(feeds).every((f) => f.status === "unavailable"));
    assert.equal(ai.status, "unavailable");
    assert.doesNotMatch(
      JSON.stringify({ feeds, ai }),
      /fred-secret|eia-secret|groq-secret|api_key|https:/,
    );
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of Object.entries({
      FRED_API_KEY: oldFred,
      EIA_API_KEY: oldEia,
      GROQ_API_KEY: oldGroq,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test("valid public observations are live; missing keyed feeds stay explicit", async () => {
  const original = globalThis.fetch,
    oldFred = process.env.FRED_API_KEY,
    oldEia = process.env.EIA_API_KEY;
  delete process.env.FRED_API_KEY;
  delete process.env.EIA_API_KEY;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ features: [] }), { status: 200 });
  try {
    const feeds = await fetchFeeds(SEEDS[0]);
    assert.equal(feeds.noaa.status, "live");
    assert.equal(feeds.noaa.count, 0);
    assert.equal(feeds.usgs.status, "live");
    assert.equal(feeds.fred.status, "not_configured");
    assert.equal(feeds.eia.status, "not_configured");
  } finally {
    globalThis.fetch = original;
    if (oldFred !== undefined) process.env.FRED_API_KEY = oldFred;
    if (oldEia !== undefined) process.env.EIA_API_KEY = oldEia;
  }
});
