import { projectSchema, SEEDS, type Project } from "./core";
export const STORAGE_PREFIX = "predict-grid:v1:project:";
type Store = Pick<Storage, "getItem" | "setItem" | "key" | "length">;
// One immutable key per new project prevents two tabs overwriting a shared portfolio array.
export function readProjects(store: Store, includeSeeds = true): Project[] {
  const result = new Map<string, Project>(
    (includeSeeds ? SEEDS : []).map((p) => [p.id, { ...p }]),
  );
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(STORAGE_PREFIX)) continue;
    const raw = store.getItem(key);
    if (raw === null) continue;
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      throw Error(
        "A saved project contains invalid JSON. Export or repair browser storage before continuing.",
      );
    }
    const p = projectSchema.safeParse(data);
    if (!p.success || key !== STORAGE_PREFIX + p.data.id)
      throw Error(
        "A saved project is invalid. Browser data was left unchanged.",
      );
    result.set(p.data.id, p.data);
  }
  return [...result.values()];
}
export function saveProject(store: Store, project: Project) {
  const p = projectSchema.parse(project);
  const key = STORAGE_PREFIX + p.id;
  if (store.getItem(key) !== null || SEEDS.some((s) => s.id === p.id))
    throw Error("Project ID already exists. Try again.");
  store.setItem(key, JSON.stringify(p));
}
