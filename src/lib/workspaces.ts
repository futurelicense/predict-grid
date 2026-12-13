import { z } from "zod";
export const LEGACY_WORKSPACE_ID = "existing";
export const WORKSPACE_PREFIX = "predict-grid:v1:workspace:";
export const WORKSPACE_DATA_PREFIX = "predict-grid:v1:workspace-data:";
export const PREFERRED_WORKSPACE_KEY = "predict-grid:v1:preferred-workspace";
const workspaceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  createdAt: z.string().datetime(),
  includeSeeds: z.literal(false),
});
export type LocalWorkspace = {
  id: string;
  name: string;
  createdAt: string | null;
  includeSeeds: boolean;
};
export const LEGACY_WORKSPACE: LocalWorkspace = {
  id: LEGACY_WORKSPACE_ID,
  name: "Demo & existing projects",
  createdAt: null,
  includeSeeds: true,
};
export type LocalStore = Pick<
  Storage,
  "getItem" | "setItem" | "length" | "key"
>;
export function listWorkspaces(store: LocalStore): LocalWorkspace[] {
  const result: LocalWorkspace[] = [LEGACY_WORKSPACE];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(WORKSPACE_PREFIX)) continue;
    const raw = store.getItem(key);
    if (raw === null) continue;
    const parsed = workspaceSchema.parse(JSON.parse(raw));
    if (key !== WORKSPACE_PREFIX + parsed.id)
      throw Error("Saved workspace does not match its identifier.");
    result.push(parsed);
  }
  return [
    result[0],
    ...result.slice(1).sort((a, b) => a.createdAt!.localeCompare(b.createdAt!)),
  ];
}
export function createWorkspace(
  store: LocalStore,
  name: string,
  id: string,
  at = new Date().toISOString(),
): LocalWorkspace {
  const value = workspaceSchema.parse({
    id,
    name,
    createdAt: at,
    includeSeeds: false,
  });
  const key = WORKSPACE_PREFIX + value.id;
  if (store.getItem(key) !== null)
    throw Error("Workspace already exists. Try again.");
  store.setItem(key, JSON.stringify(value));
  return value;
}
export function workspacePrefix(workspace: LocalWorkspace): string {
  return workspace.id === LEGACY_WORKSPACE_ID
    ? ""
    : WORKSPACE_DATA_PREFIX + workspace.id + ":";
}
// A fresh namespace is empty: old records, simulations and demo seeds never leak into it.
// Legacy data remains in its original keys, so no destructive migration is needed.
export function workspaceStorage(
  store: LocalStore,
  workspace: LocalWorkspace,
): LocalStore {
  const prefix = workspacePrefix(workspace);
  if (!prefix) return store;
  function keys() {
    const result: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(prefix)) result.push(key.slice(prefix.length));
    }
    return result;
  }
  return {
    getItem: (key) => store.getItem(prefix + key),
    setItem: (key, value) => store.setItem(prefix + key, value),
    get length() {
      return keys().length;
    },
    key: (index) => keys()[index] ?? null,
  };
}
export function preferredWorkspace(store: LocalStore): string {
  const id = store.getItem(PREFERRED_WORKSPACE_KEY);
  return listWorkspaces(store).some((w) => w.id === id)
    ? id!
    : LEGACY_WORKSPACE_ID;
}
