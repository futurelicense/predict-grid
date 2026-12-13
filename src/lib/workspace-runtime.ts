import type { Project } from "./core";
import {
  advanceSimulation,
  createSimulation,
  readSimulation,
  saveSimulation,
  transitionSimulation,
  SIMULATION_INTERVAL_MS,
  SIMULATION_PREFIX,
  type Simulation,
  type Speed,
} from "./simulation";
type Store = Pick<Storage, "getItem" | "setItem">;
export type RuntimeSnapshot = {
  runs: Record<string, Simulation>;
  errors: Record<string, string>;
  notices: Record<string, string>;
  owned: string[];
  ready: boolean;
};
export const EMPTY_RUNTIME: RuntimeSnapshot = {
  runs: {},
  errors: {},
  notices: {},
  owned: [],
  ready: false,
};
// One controller per workspace. Screens only subscribe: they never create playback timers.
export class WorkspaceRuntime {
  private snapshot: RuntimeSnapshot = EMPTY_RUNTIME;
  private listeners = new Set<() => void>();
  private loaded = new Set<string>();
  private due = new Map<string, number>();
  constructor(
    private store: Store,
    private now: () => number = () => Date.now(),
  ) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(next: RuntimeSnapshot) {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
  private commit(run: Simulation, notice?: string) {
    let next = run,
      error = "";
    try {
      saveSimulation(this.store, run);
    } catch {
      next = transitionSimulation(run, "pause");
      error =
        "Playback paused: unable to save browser data. The current results remain in this workspace view. Enable browser storage or free space before resuming.";
    }
    if (next.status === "running") {
      this.due.set(
        next.baseline.id,
        this.now() + SIMULATION_INTERVAL_MS / next.speed,
      );
    } else this.due.delete(next.baseline.id);
    this.publish({
      ...this.snapshot,
      runs: { ...this.snapshot.runs, [next.baseline.id]: next },
      errors: { ...this.snapshot.errors, [next.baseline.id]: error },
      notices: {
        ...this.snapshot.notices,
        ...(notice ? { [next.baseline.id]: notice } : {}),
      },
      owned: [...this.due.keys()],
    });
    return next;
  }
  load(projects: Project[]) {
    const valid = new Set(projects.map((p) => p.id));
    for (const id of this.loaded)
      if (!valid.has(id)) {
        this.loaded.delete(id);
        this.due.delete(id);
      }
    const runs = { ...this.snapshot.runs },
      errors = { ...this.snapshot.errors },
      notices = { ...this.snapshot.notices };
    for (const id of Object.keys(runs)) if (!valid.has(id)) delete runs[id];
    for (const project of projects) {
      if (this.loaded.has(project.id)) continue;
      this.loaded.add(project.id);
      try {
        const run = readSimulation(this.store, project.id);
        if (run) {
          runs[project.id] = run;
          if (run.status === "paused")
            notices[project.id] =
              "Saved run restored paused. Resume to continue from the saved day.";
        }
      } catch {
        errors[project.id] =
          "Unable to restore this project's saved simulation. Stored data was left unchanged; you can start a new run.";
      }
    }
    this.publish({
      ...this.snapshot,
      runs,
      errors,
      notices,
      owned: [...this.due.keys()],
      ready: true,
    });
  }
  start(project: Project, budget: number, hours: number, speed: Speed = 1) {
    const run = createSimulation(project, budget, hours, crypto.randomUUID());
    run.speed = speed;
    this.loaded.add(project.id);
    return this.commit(
      run,
      "Initial assessment ready. Synthetic updates now stay synchronized across all dashboard screens.",
    );
  }
  action(id: string, action: "pause" | "resume" | "stop") {
    const run = this.snapshot.runs[id];
    if (!run) return;
    const next = transitionSimulation(run, action);
    if (next === run) return;
    this.commit(
      next,
      action === "pause"
        ? "Paused everywhere. Current inputs, scores and recommendations are frozen."
        : action === "resume"
          ? "Resumed. All dashboard screens continue from the saved simulated day."
          : "Stopped everywhere. Final simulated conditions and results are retained; the registered baseline is unchanged.",
    );
  }
  speed(id: string, speed: Speed) {
    const run = this.snapshot.runs[id];
    if (run) this.commit({ ...run, speed });
  }
  tick() {
    const now = this.now();
    for (const [id, due] of [...this.due]) {
      const run = this.snapshot.runs[id];
      if (!run || run.status !== "running") {
        this.due.delete(id);
        continue;
      }
      if (now >= due) this.commit(advanceSimulation(run));
    }
  }
  pauseOwned(
    reason = "Paused because this workspace was closed or the browser tab became hidden.",
  ) {
    for (const id of [...this.due.keys()]) {
      const run = this.snapshot.runs[id];
      if (run) this.commit(transitionSimulation(run, "pause"), reason);
    }
  }
  receive(projectId: string) {
    if (!this.loaded.has(projectId)) return;
    // Remote snapshots are observed without acquiring their clocks. Only explicit Resume takes control.
    this.due.delete(projectId);
    const runs = { ...this.snapshot.runs },
      errors = { ...this.snapshot.errors };
    try {
      const run = readSimulation(this.store, projectId, false);
      if (run) runs[projectId] = run;
      else delete runs[projectId];
      errors[projectId] = "";
    } catch {
      if (runs[projectId])
        runs[projectId] = transitionSimulation(runs[projectId], "pause");
      errors[projectId] =
        "Another tab changed this run to invalid data. Playback in this tab was paused.";
    }
    this.publish({
      ...this.snapshot,
      runs,
      errors,
      notices: {
        ...this.snapshot.notices,
        [projectId]: "Simulation state synchronized from another browser tab.",
      },
      owned: [...this.due.keys()],
    });
  }
  receiveStorage(key: string | null, prefix: string) {
    if (key === null) {
      for (const id of [...this.loaded]) this.receive(id);
      return;
    }
    const start = prefix + SIMULATION_PREFIX;
    if (key.startsWith(start)) this.receive(key.slice(start.length));
  }
}
