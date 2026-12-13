import { test } from "node:test";
import assert from "node:assert/strict";
import { SEEDS } from "../src/lib/core";
import { readProjects, saveProject, STORAGE_PREFIX } from "../src/lib/storage";
import {
  createSimulation,
  saveSimulation,
  readSimulation,
  SIMULATION_PREFIX,
} from "../src/lib/simulation";
import {
  LEGACY_WORKSPACE,
  LEGACY_WORKSPACE_ID,
  WORKSPACE_PREFIX,
  PREFERRED_WORKSPACE_KEY,
  createWorkspace,
  listWorkspaces,
  preferredWorkspace,
  workspaceStorage,
  workspacePrefix,
} from "../src/lib/workspaces";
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
const idA = "f970ee96-de39-4dc2-8a37-752c28100001",
  idB = "f970ee96-de39-4dc2-8a37-752c28100002",
  at = "2026-12-12T17:00:00.000Z";
test("new workspaces start with no projects, no seeds and no simulation history", () => {
  const store = new MemoryStore();
  saveProject(store, { ...SEEDS[0], id: "old" });
  saveSimulation(
    store,
    createSimulation({ ...SEEDS[0], id: "old" }, 600000, 220, "old-run", at),
  );
  const before = new Map(store.data),
    workspace = createWorkspace(store, "Client review", idA, at),
    scope = workspaceStorage(store, workspace);
  assert.equal(workspace.includeSeeds, false);
  assert.equal(scope.length, 0);
  assert.deepEqual(readProjects(scope, workspace.includeSeeds), []);
  assert.equal(readSimulation(scope, "old"), null);
  for (const [key, value] of before) assert.equal(store.getItem(key), value);
  assert.equal(readProjects(store).length, 4);
  assert.equal(listWorkspaces(store).length, 2);
});
test("project and simulation data remain separate even when workspaces use identical project IDs", () => {
  const store = new MemoryStore(),
    a = createWorkspace(store, "Workspace A", idA, at),
    b = createWorkspace(store, "Workspace B", idB, at),
    scopeA = workspaceStorage(store, a),
    scopeB = workspaceStorage(store, b);
  saveProject(scopeA, { ...SEEDS[0], id: "shared-id", name: "Project A" });
  saveProject(scopeB, { ...SEEDS[1], id: "shared-id", name: "Project B" });
  saveSimulation(
    scopeA,
    createSimulation(
      { ...SEEDS[0], id: "shared-id" },
      600000,
      220,
      "run-A",
      at,
    ),
  );
  saveSimulation(
    scopeB,
    createSimulation({ ...SEEDS[1], id: "shared-id" }, 0, 0, "run-B", at),
  );
  assert.equal(readProjects(scopeA, false)[0].name, "Project A");
  assert.equal(readProjects(scopeB, false)[0].name, "Project B");
  assert.equal(readSimulation(scopeA, "shared-id")!.runId, "run-A");
  assert.equal(readSimulation(scopeB, "shared-id")!.runId, "run-B");
  assert.equal(scopeA.length, 2);
  assert.ok(store.getItem(workspacePrefix(a) + STORAGE_PREFIX + "shared-id"));
  assert.ok(
    store.getItem(workspacePrefix(b) + SIMULATION_PREFIX + "shared-id"),
  );
  assert.equal(readProjects(store).length, 3);
  assert.equal(readSimulation(store, "shared-id"), null);
});
test("legacy workspace keeps existing records at their original keys", () => {
  const store = new MemoryStore(),
    project = { ...SEEDS[0], id: "legacy" };
  saveProject(store, project);
  const before = JSON.stringify([...store.data]);
  const legacy = workspaceStorage(store, LEGACY_WORKSPACE);
  assert.strictEqual(legacy, store);
  assert.equal(workspacePrefix(LEGACY_WORKSPACE), "");
  assert.equal(readProjects(legacy, true).length, 4);
  assert.equal(JSON.stringify([...store.data]), before);
});
test("reopening a fresh workspace never injects demo data", () => {
  const store = new MemoryStore();
  createWorkspace(store, "Fresh", idA, at);
  store.setItem(PREFERRED_WORKSPACE_KEY, idA);
  const restored = listWorkspaces(store).find(
    (w) => w.id === preferredWorkspace(store),
  )!;
  assert.equal(restored.id, idA);
  assert.deepEqual(
    readProjects(workspaceStorage(store, restored), restored.includeSeeds),
    [],
  );
  store.setItem(PREFERRED_WORKSPACE_KEY, "missing");
  assert.equal(preferredWorkspace(store), LEGACY_WORKSPACE_ID);
});
test("workspace validation rejects bad names and duplicate identities without replacing data", () => {
  const store = new MemoryStore();
  assert.throws(() => createWorkspace(store, "  ", idA, at));
  assert.equal(store.length, 0);
  createWorkspace(store, "Original", idA, at);
  const original = store.getItem(WORKSPACE_PREFIX + idA);
  assert.throws(() => createWorkspace(store, "Replacement", idA, at));
  assert.equal(store.getItem(WORKSPACE_PREFIX + idA), original);
});
test("corrupt data in one workspace cannot break another workspace", () => {
  const store = new MemoryStore(),
    a = createWorkspace(store, "Corrupt", idA, at),
    b = createWorkspace(store, "Clean", idB, at);
  workspaceStorage(store, a).setItem(STORAGE_PREFIX + "broken", "{");
  assert.throws(() => readProjects(workspaceStorage(store, a), false));
  assert.deepEqual(readProjects(workspaceStorage(store, b), false), []);
  assert.equal(
    workspaceStorage(store, a).getItem(STORAGE_PREFIX + "broken"),
    "{",
  );
});
