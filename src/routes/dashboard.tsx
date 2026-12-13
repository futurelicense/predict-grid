import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useMemo, useState, type FormEvent } from "react";
import {
  CONTROLS,
  forecast,
  scenario,
  optimize,
  projectSchema,
  type Feed,
  type Project,
} from "../lib/core";
import { useWorkspaceRuntime } from "../hooks/useWorkspaceRuntime";
import { projectView } from "../lib/project-view";
import { eligibleSimulationActions } from "../lib/simulation";
import { NewWorkspaceDialog } from "../components/NewWorkspaceDialog";
import {
  LEGACY_WORKSPACE,
  LEGACY_WORKSPACE_ID,
  WORKSPACE_PREFIX,
  PREFERRED_WORKSPACE_KEY,
  listWorkspaces,
  createWorkspace,
  workspaceStorage,
  workspacePrefix,
  type LocalWorkspace,
} from "../lib/workspaces";
import "../workspaces.css";
import { ProjectSimulation } from "../components/ProjectSimulation";
import { getConfiguration, getFeeds, getExplanation } from "../lib/providers";
import { readProjects, saveProject, STORAGE_PREFIX } from "../lib/storage";
import {
  readSession,
  SESSION_KEY,
  type WorkspaceSession,
} from "../lib/session";
export const Route = createFileRoute("/dashboard")({ component: Workspace });
function Workspace() {
  const navigate = useNavigate();
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [workspaces, setWorkspaces] = useState<LocalWorkspace[]>([
    LEGACY_WORKSPACE,
  ]);
  const [creating, setCreating] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const value = readSession();
    if (!value) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    setSession(value);
    try {
      setWorkspaces(listWorkspaces(localStorage));
    } catch {
      setError(
        "Unable to read saved workspaces. Browser data was left unchanged.",
      );
    }
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(WORKSPACE_PREFIX)) {
        try {
          setWorkspaces(listWorkspaces(localStorage));
        } catch {
          setError(
            "Unable to read saved workspaces. Browser data was left unchanged.",
          );
        }
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [navigate]);
  function signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    void navigate({ to: "/login", replace: true });
  }
  if (!session)
    return (
      <main className="pg-session-loading" aria-live="polite">
        Opening your workspace…
      </main>
    );
  const workspace = workspaces.find(
    (w) => w.id === (session.workspaceId ?? LEGACY_WORKSPACE_ID),
  );
  function switchWorkspace(id: string) {
    if (!session) return;
    const next = { ...session, workspaceId: id };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    setError("");
    try {
      localStorage.setItem(PREFERRED_WORKSPACE_KEY, id);
    } catch {
      setError(
        "Workspace opened, but the selection could not be remembered for your next login.",
      );
    }
  }
  function addWorkspace(name: string) {
    const next = createWorkspace(localStorage, name, crypto.randomUUID());
    setWorkspaces(listWorkspaces(localStorage));
    switchWorkspace(next.id);
  }
  if (!workspace)
    return (
      <main className="pg-session-loading">
        <div>
          <p role="alert">
            The selected workspace is unavailable. Your saved data was left
            unchanged.
          </p>
          <button
            className="btn secondary"
            onClick={() => switchWorkspace(LEGACY_WORKSPACE_ID)}
          >
            Open existing workspace
          </button>
          <button className="btn secondary" onClick={signOut}>
            Sign out
          </button>
        </div>
      </main>
    );
  return (
    <>
      <Dashboard
        key={workspace.id}
        session={session}
        workspace={workspace}
        workspaces={workspaces}
        workspaceError={error}
        onSwitchWorkspace={(id) => {
          try {
            switchWorkspace(id);
          } catch {
            setError(
              "Unable to switch workspace. Check browser storage and try again.",
            );
          }
        }}
        onNewWorkspace={() => setCreating(true)}
        onSignOut={signOut}
      />
      {creating && (
        <NewWorkspaceDialog
          onCreate={addWorkspace}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
const tabs = [
  ["overview", "▦", "Command Center"],
  ["projects", "▤", "Project Portfolio"],
  ["forecast", "◉", "Predictive Risk"],
  ["simulation", "◷", "Delivery Simulation"],
  ["optimize", "◈", "Resource Optimizer"],
  ["feeds", "↗", "Live Intelligence"],
  ["ai", "✧", "Groq AI Advisor"],
] as const;
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
function Dashboard({
  session,
  onSignOut,
  workspace,
  workspaces,
  workspaceError,
  onSwitchWorkspace,
  onNewWorkspace,
}: {
  session: WorkspaceSession;
  workspace: LocalWorkspace;
  workspaces: LocalWorkspace[];
  workspaceError: string;
  onSwitchWorkspace: (id: string) => void;
  onNewWorkspace: () => void;
  onSignOut: () => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]),
    [current, setCurrent] = useState(""),
    [tab, setTab] = useState(workspace.includeSeeds ? "overview" : "projects"),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const [feedStates, setFeedStates] = useState<
      Record<string, Record<string, Feed>>
    >({}),
    [feedBusy, setFeedBusy] = useState(false),
    [aiBusy, setAiBusy] = useState(false),
    [config, setConfig] = useState<{
      groq: boolean;
      fred: boolean;
      eia: boolean;
    } | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [budget, setBudget] = useState("600000"),
    [hours, setHours] = useState("220"),
    [scenarioMode, setScenarioMode] = useState<"auto" | "manual">("auto"),
    [answer, setAnswer] = useState(""),
    [answerSnapshot, setAnswerSnapshot] = useState<{
      day: number;
      runId: string;
    } | null>(null),
    [question, setQuestion] = useState(
      "Explain the highest execution risks and propose mitigation options for qualified review.",
    );
  const generation = useRef(0),
    feedSequence = useRef(0),
    aiSequence = useRef(0);
  const store = useMemo(
    () =>
      workspaceStorage(
        {
          getItem: (k) => localStorage.getItem(k),
          setItem: (k, v) => localStorage.setItem(k, v),
          get length() {
            return localStorage.length;
          },
          key: (i) => localStorage.key(i),
        },
        workspace,
      ),
    [workspace.id],
  );
  const { runtime, snapshot } = useWorkspaceRuntime(
    store,
    workspacePrefix(workspace),
  );
  const views = projects.map((project) =>
    projectView(
      project,
      snapshot.runs[project.id],
      feedStates[project.id]?.noaa,
    ),
  );
  const view = views.find((v) => v.project.id === current) ?? views[0];
  const p = view?.project,
    baseline = view?.baseline,
    run = view?.run;
  const feeds = p ? (feedStates[p.id] ?? null) : null;
  const f = view?.forecast ?? null;
  const activeRuns = Object.values(snapshot.runs).filter(
    (r) => r.status === "running",
  ).length;
  const activity = Object.values(snapshot.runs)
    .flatMap((r) =>
      r.events.map((event) => ({
        ...event,
        projectName: r.baseline.name,
        projectId: r.baseline.id,
        runId: r.runId,
      })),
    )
    .sort((a, b) => b.at.localeCompare(a.at) || b.day - a.day)
    .slice(0, 8);
  useEffect(() => {
    if (ready) runtime.load(projects);
  }, [ready, projects, runtime]);
  useEffect(() => {
    setBudget(String(run?.budget ?? baseline?.mitigation_budget ?? 600000));
    setHours(String(run?.hours ?? baseline?.mitigation_hours ?? 220));
    setSelected([]);
    setScenarioMode("auto");
  }, [p?.id, run?.runId, run?.budget, run?.hours]);
  const scenarioState = (() => {
    if (!p) return { result: null, error: "" };
    try {
      if (!budget.trim() || !hours.trim())
        throw Error("Enter budget and staff-hour limits.");
      return {
        result:
          scenarioMode === "manual"
            ? scenario(
                p,
                Number(budget),
                Number(hours),
                selected,
                view?.weather,
              )
            : optimize(
                p,
                Number(budget),
                Number(hours),
                view?.weather,
                run ? eligibleSimulationActions(p) : undefined,
              ),
        error: "",
      };
    } catch (e) {
      return {
        result: null,
        error: e instanceof Error ? e.message : "Unable to calculate scenario.",
      };
    }
  })();
  const result = scenarioState.result;
  const displayedSelected =
    scenarioMode === "auto"
      ? (result?.selected.map((c) => c.id) ?? [])
      : selected;
  useEffect(() => {
    try {
      setProjects(readProjects(store, workspace.includeSeeds));
      setReady(true);
    } catch {
      setError(
        "Unable to read saved projects. Browser storage was left unchanged.",
      );
    }
    getConfiguration()
      .then(setConfig)
      .catch(() => setError("Unable to check server configuration."));
    const sync = (e: StorageEvent) => {
      if (
        e.key === null ||
        e.key.startsWith(workspacePrefix(workspace) + STORAGE_PREFIX)
      ) {
        try {
          setProjects(readProjects(store, workspace.includeSeeds));
        } catch {
          setError(
            "Unable to read saved projects. Browser storage was left unchanged.",
          );
        }
      }
    };
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
      generation.current++;
    };
  }, []);
  function select(id: string) {
    generation.current++;
    feedSequence.current++;
    aiSequence.current++;
    setCurrent(id);
    setScenarioMode("auto");
    setAnswer("");
    setAnswerSnapshot(null);
    setSelected([]);
    setFeedBusy(false);
    setAiBusy(false);
    setError("");
  }
  async function refresh() {
    if (!p) return;
    const epoch = generation.current,
      request = ++feedSequence.current,
      id = p.id;
    setFeedBusy(true);
    setError("");
    try {
      const entries = await getFeeds({ data: { lat: p.lat, lon: p.lon } });
      if (epoch !== generation.current || request !== feedSequence.current)
        return;
      setFeedStates((previous) => ({ ...previous, [id]: entries }));
      setScenarioMode("auto");
      setAnswer("");
      aiSequence.current++;
      setAiBusy(false);
    } catch {
      if (epoch === generation.current && request === feedSequence.current)
        setError("Unable to request live feeds.");
    } finally {
      if (epoch === generation.current && request === feedSequence.current)
        setFeedBusy(false);
    }
  }
  function calculate(auto: boolean) {
    if (!auto) setSelected(displayedSelected);
    setScenarioMode(auto ? "auto" : "manual");
    setError(scenarioState.error);
  }
  async function ask() {
    if (!p) return;
    const epoch = generation.current,
      request = ++aiSequence.current;
    setAiBusy(true);
    setAnswer("");
    setAnswerSnapshot(run ? { day: run.day, runId: run.runId } : null);
    setError("");
    try {
      const r = await getExplanation({
        data: {
          project: p,
          question,
          ...(run ? { syntheticAlerts: run.alertCount } : {}),
        },
      });
      if (epoch !== generation.current || request !== aiSequence.current)
        return;
      setAnswer(
        `${r.status.toUpperCase()}\nAssessment used: ${(r.forecast.delay_risk_score * 100).toFixed(1)} / 100 ${run ? `(synthetic snapshot: Day ${run.day})` : "(public weather rechecked for this explanation)"}\n\n${r.message}`,
      );
    } catch {
      if (epoch === generation.current && request === aiSequence.current)
        setError("Unable to request AI explanation.");
    } finally {
      if (epoch === generation.current && request === aiSequence.current)
        setAiBusy(false);
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      fd = new FormData(form),
      data: Record<string, unknown> = Object.fromEntries(fd.entries());
    for (const k of [
      "lat",
      "lon",
      "budget_m",
      "duration_months",
      "progress",
      "schedule_variance_days",
      "cost_variance_pct",
      "procurement_delay_days",
      "crew_availability_pct",
      "mitigation_budget",
      "mitigation_hours",
    ])
      data[k] = Number(data[k]);
    try {
      const item = projectSchema.parse({
        ...data,
        id: crypto.randomUUID(),
        demo: false,
        status: "New",
        outage_constraint: fd.has("outage_constraint"),
      });
      saveProject(store, item);
      setProjects(readProjects(store, workspace.includeSeeds));
      select(item.id);
      runtime.start(
        item,
        item.mitigation_budget ?? 600000,
        item.mitigation_hours ?? 220,
      );
      setTab("simulation");
      form.reset();
    } catch (e) {
      setError(
        e instanceof Error
          ? `Unable to save project: ${e.message}`
          : "Unable to save project.",
      );
    }
  }
  const row = (registered: Project) => {
    const item = views.find((v) => v.project.id === registered.id)!;
    const x = item.project;
    const live = item.run;
    return (
      <button
        key={x.id}
        className={`project-row ${x.id === p?.id ? "selected" : ""}`}
        data-project-id={x.id}
        onClick={() => select(x.id)}
      >
        <div>
          <div className="project-title">
            {x.name}{" "}
            {registered.demo && <span className="tag muted">DEMO</span>}
          </div>
          <div className="project-sub">
            {x.region} · {x.type} · {money(x.budget_m * 1000000)}
          </div>
          <div className="bar" style={{ width: 170 }}>
            <span style={{ width: `${x.progress}%` }} />
          </div>
          <small className="muted">
            <span data-field="progress">{x.progress}</span>% progress ·{" "}
            {x.status}
          </small>
          {live && (
            <div className="project-sync-label" data-field="playback">
              Synthetic · {live.status} · Day{" "}
              <span data-field="day">{live.day}</span>
            </div>
          )}
        </div>
        <span
          className={`tag ${item.forecast.delay_risk_score > 0.5 ? "" : "good"}`}
        >
          <span data-field="risk">
            {(item.forecast.delay_risk_score * 100).toFixed(1)}
          </span>{" "}
          / 100
        </span>
      </button>
    );
  };
  const feedView = feeds ? (
    Object.entries(feeds).map(([key, entry]) => (
      <div className="feed" key={key}>
        <div>
          <strong>{entry.source}</strong>
          <small>
            {entry.count !== undefined ? `${entry.count} observations. ` : ""}
            {entry.latest}
          </small>
          <small>{entry.note}</small>
          {entry.observed_at && (
            <small>
              Checked {new Date(entry.observed_at).toLocaleString()}
            </small>
          )}
        </div>
        <span className={`status ${entry.status}`}>
          {entry.status.replaceAll("_", " ")}
        </span>
      </div>
    ))
  ) : (
    <p className="muted">
      Refresh sources to load observations for this project.
    </p>
  );
  const riskView =
    p && f ? (
      <>
        <p className="muted">{p.name}</p>
        <div className="metric">
          <span data-testid="shared-risk">
            {(f.delay_risk_score * 100).toFixed(1)}
          </span>{" "}
          / 100
        </div>
        <div className="bar">
          <span style={{ width: `${f.delay_risk_score * 100}%` }} />
        </div>
        <p className="small muted">
          Uncalibrated risk score, not a probability.{" "}
          {run ? `Synthetic snapshot · Day ${run.day} · ${run.status}. ` : ""}
          {f.external_data_used
            ? `${f.active_weather_alerts} weather alerts included (capped at 3).`
            : run
              ? `${run.alertCount} synthetic weather alerts included. Registered baseline remains available for comparison.`
              : "Project baseline; weather has not been loaded or is unavailable."}
        </p>
        <div className="lineitem">
          <span>Schedule variance</span>
          <b>{p.schedule_variance_days} days</b>
        </div>
        <div className="lineitem">
          <span>Procurement delay</span>
          <b data-testid="shared-equipment">{p.procurement_delay_days} days</b>
        </div>
        <div className="lineitem">
          <span>Crew availability</span>
          <b data-testid="shared-crew">{p.crew_availability_pct}%</b>
        </div>
        <div className="lineitem">
          <span>Cost variance</span>
          <b>{p.cost_variance_pct}%</b>
        </div>
      </>
    ) : null;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="logo">
          <div className="symbol">⌁</div>
          <div className="brand">
            PREDICT·GRID<small>DELIVERY INTELLIGENCE</small>
          </div>
        </div>
        <div className="nav-title">WORKSPACE</div>
        {tabs.map(([id, icon, label]) => (
          <button
            key={id}
            title={label}
            aria-label={label}
            aria-current={tab === id ? "page" : undefined}
            className={`nav ${tab === id ? "active" : ""}`}
            onClick={() => setTab(id)}
          >
            <span>{icon}</span>
            <span className="nav-text">{label}</span>
          </button>
        ))}
        <div className="bottom">
          RESEARCH PROTOTYPE
          <br />
          Browser-local project portfolio
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            Infrastructure Intelligence /{" "}
            <b>{tabs.find((t) => t[0] === tab)?.[2]}</b>
          </div>
          <div className="right">
            <span className="small muted">{session.name}</span>
            <button className="btn secondary" onClick={onSignOut}>
              Sign out
            </button>
            <span className="chip">
              {activeRuns > 0
                ? `${activeRuns} simulation${activeRuns === 1 ? "" : "s"} running`
                : tab === "simulation"
                  ? "Synthetic simulation"
                  : feedBusy
                    ? "Querying providers…"
                    : feeds
                      ? `${Object.values(feeds).filter((x) => x.status === "live").length} / 4 feeds live`
                      : "Ready to check APIs"}
            </span>
          </div>
        </header>
        <div className="content">
          <section className="workspace-bar" aria-label="Workspace controls">
            <div className="field">
              <label htmlFor="workspace-select">Current workspace</label>
              <select
                id="workspace-select"
                value={workspace.id}
                onChange={(e) => onSwitchWorkspace(e.target.value)}
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn secondary" onClick={onNewWorkspace}>
              New workspace
            </button>
            <p>
              {workspace.includeSeeds
                ? "Demo and previously saved projects"
                : "Separate browser-local projects and simulation history"}
            </p>
          </section>
          {workspaceError && (
            <p className="banner warning" role="alert">
              {workspaceError}
            </p>
          )}
          <div className="headrow">
            <div>
              <p className="eyebrow">Infrastructure performance intelligence</p>
              <h1>{tabs.find((t) => t[0] === tab)?.[2]}</h1>
              <p className="subtitle">
                {tab === "simulation"
                  ? "Watch synthetic conditions change and inspect the system’s automatic response."
                  : "Predict, prioritize, optimize and deliver critical electricity infrastructure."}
              </p>
            </div>
            <div className="right">
              <select
                aria-label="Selected project"
                className="switcher"
                value={p?.id ?? ""}
                disabled={!p}
                onChange={(e) => select(e.target.value)}
              >
                {!p && <option value="">No projects registered</option>}
                {projects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              {tab !== "simulation" && p && (
                <button
                  className="btn secondary"
                  onClick={refresh}
                  disabled={feedBusy}
                >
                  ↻ Refresh sources
                </button>
              )}
            </div>
          </div>
          {error && (
            <div className="banner warning" role="alert">
              {error}
            </div>
          )}
          {p && Object.keys(snapshot.runs).length > 0 && (
            <section
              className="workspace-sync"
              aria-label="Synchronized project state"
            >
              <div>
                <strong>
                  {run ? "Synthetic project state" : "Registered project state"}
                </strong>
                <span>
                  {run
                    ? `Day ${run.day} · ${run.status}${run.status === "running" && !snapshot.owned.includes(p.id) ? " in another browser tab" : ""}`
                    : "No simulation for this project"}{" "}
                  · {activeRuns} running in this workspace
                </span>
                <span>
                  Command Center, Portfolio, Risk and Optimizer share these
                  inputs. Public observations remain separate.
                </span>
              </div>
              {run && (
                <div className="right">
                  <button
                    className="btn secondary"
                    disabled={run.status !== "running"}
                    onClick={() => runtime.action(p.id, "pause")}
                  >
                    Pause project
                  </button>
                  <button
                    className="btn secondary"
                    disabled={run.status !== "paused"}
                    onClick={() => runtime.action(p.id, "resume")}
                  >
                    Resume project
                  </button>
                  <button
                    className="btn secondary"
                    disabled={
                      run.status !== "running" && run.status !== "paused"
                    }
                    onClick={() => runtime.action(p.id, "stop")}
                  >
                    Stop project
                  </button>
                </div>
              )}
            </section>
          )}
          {p && snapshot.errors[p.id] && tab !== "simulation" && (
            <p className="banner warning" role="alert">
              {snapshot.errors[p.id]}
            </p>
          )}
          {tab === "overview" && p && (
            <>
              <div className="cards">
                {[
                  ["Registered projects", projects.length],
                  [
                    "Registered capital budget",
                    money(
                      projects.reduce((s, x) => s + x.budget_m * 1000000, 0),
                    ),
                  ],
                  [
                    "Current projects at risk",
                    views.filter((v) => v.forecast.delay_risk_score > 0.5)
                      .length,
                  ],
                  [
                    "Average progress",
                    `${(views.reduce((sum, v) => sum + v.project.progress, 0) / Math.max(1, views.length)).toFixed(1)}%`,
                  ],
                ].map(([label, value]) => (
                  <div className="card" key={label}>
                    <div className="micro">{label}</div>
                    <div className="metric">{value}</div>
                    <div className="hint">Research portfolio</div>
                  </div>
                ))}
              </div>
              <div className="rowgrid">
                <section className="panel">
                  <div className="panel-header">
                    <h2>Active infrastructure portfolio</h2>
                    <span className="pill">{projects.length} projects</span>
                  </div>
                  {projects.map(row)}
                </section>
                <section className="panel">
                  <h2>Selected project risk</h2>
                  {riskView}
                </section>
              </div>
              <div className="rowgrid">
                <section className="panel">
                  <h2>Decision intelligence workflow</h2>
                  <div className="timeline" style={{ marginTop: 20 }}>
                    {[
                      "DATA",
                      "PREDICT",
                      "PRIORITIZE",
                      "OPTIMIZE",
                      "VALIDATE",
                    ].map((s, i) => (
                      <div className="stage" key={s}>
                        0{i + 1}
                        <br />
                        {s}
                      </div>
                    ))}
                  </div>
                  <div className="banner">
                    Project scores and mitigation effects are illustrative.
                    Public observations provide context; no trained or validated
                    prediction model is supplied.
                  </div>
                </section>
                <section className="panel">
                  <h2>Source connectivity</h2>
                  {feedView}
                </section>
              </div>
              <section className="panel workspace-activity">
                <h2>Workspace activity</h2>
                {activity.length ? (
                  <ol>
                    {activity.map((event) => (
                      <li key={`${event.runId}-${event.day}`}>
                        <div>
                          <strong>{event.projectName}</strong>
                          <span>
                            Synthetic day {event.day} · {event.title}
                          </span>
                          <small>{event.detail}</small>
                        </div>
                        <span>{(event.risk * 100).toFixed(1)} / 100</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="shared-context">
                    Start a simulation to see project changes here.
                  </p>
                )}
              </section>
            </>
          )}
          {tab === "simulation" && baseline && (
            <ProjectSimulation
              key={baseline.id}
              project={baseline}
              run={run ?? null}
              runtime={runtime}
              loaded={snapshot.ready}
              error={snapshot.errors[baseline.id] ?? ""}
              notice={snapshot.notices[baseline.id] ?? ""}
              owned={snapshot.owned.includes(baseline.id)}
            />
          )}
          {tab === "projects" && (
            <div className="rowgrid">
              <section className="panel">
                <h2>Project register</h2>
                <p className="storage-note">
                  Projects are saved in this browser. Clearing site data removes
                  your added projects.
                </p>
                {projects.map(row)}
                {ready && projects.length === 0 && (
                  <div className="workspace-empty-register">
                    <h3>No projects yet</h3>
                    <p>
                      This workspace has no demo projects, simulations, or saved
                      results. Register your first project to start a fresh
                      delivery simulation.
                    </p>
                  </div>
                )}
              </section>
              <section className="panel">
                <h2>Register new project</h2>
                <p className="muted small">
                  Use authorized project information. After registration, a
                  synthetic simulation starts automatically. Mitigation
                  resources are separate from the total project budget.
                </p>
                <form onSubmit={add}>
                  <div className="field">
                    <label htmlFor="name">Project name</label>
                    <input
                      id="name"
                      name="name"
                      required
                      minLength={3}
                      maxLength={120}
                    />
                  </div>
                  <div className="formgrid">
                    <div className="field">
                      <label htmlFor="region">State</label>
                      <input
                        id="region"
                        name="region"
                        required
                        minLength={2}
                        maxLength={2}
                        defaultValue="NC"
                      />
                    </div>
                    {(
                      [
                        ["lat", "Latitude", 35.2271, 24, 50],
                        ["lon", "Longitude", -80.8431, -125, -66],
                        ["budget_m", "Budget ($M)", 25, 0.001, 100000],
                        ["duration_months", "Duration (months)", 18, 1, 240],
                        ["progress", "Progress (%)", 30, 0, 100],
                        [
                          "mitigation_budget",
                          "Mitigation budget ($)",
                          600000,
                          0,
                          100000000,
                        ],
                        [
                          "mitigation_hours",
                          "Available staff-hours",
                          220,
                          0,
                          100000,
                        ],
                        [
                          "schedule_variance_days",
                          "Schedule variance (days)",
                          15,
                          -365,
                          365,
                        ],
                        [
                          "cost_variance_pct",
                          "Cost variance (%)",
                          4,
                          -100,
                          200,
                        ],
                        [
                          "procurement_delay_days",
                          "Procurement delay (days)",
                          25,
                          0,
                          365,
                        ],
                        [
                          "crew_availability_pct",
                          "Crew availability (%)",
                          85,
                          0,
                          100,
                        ],
                      ] as const
                    ).map(([key, label, value, min, max]) => (
                      <div className="field" key={key}>
                        <label htmlFor={key}>{label}</label>
                        <input
                          id={key}
                          name={key}
                          type="number"
                          required
                          step={key === "duration_months" ? 1 : "any"}
                          defaultValue={value}
                          min={min}
                          max={max}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="field">
                    <label htmlFor="type">Project type</label>
                    <select id="type" name="type">
                      <option>Substation</option>
                      <option>Transmission</option>
                      <option>Distribution</option>
                    </select>
                  </div>
                  <label className="small">
                    <input name="outage_constraint" type="checkbox" /> Requires
                    owner-approved outage changes
                  </label>
                  <p>
                    <button className="btn" disabled={!ready}>
                      Register & simulate
                    </button>
                  </p>
                </form>
              </section>
            </div>
          )}
          {tab === "forecast" && p && f && (
            <div className="rowgrid">
              <section className="panel">
                <h2>Execution-risk forecast</h2>
                {riskView}
                <div className="sidebys">
                  <div className="card">
                    <span className="small muted">
                      Indicative schedule pressure
                    </span>
                    <div className="value">{f.schedule_pressure_days} days</div>
                  </div>
                  <div className="card">
                    <span className="small muted">
                      Indicative cost pressure
                    </span>
                    <div className="value">{f.cost_pressure_pct}%</div>
                  </div>
                </div>
              </section>
              <section className="panel">
                <h2>Current drivers and baseline</h2>
                <p className="shared-context">
                  {view?.source}
                  {run ? ` · Day ${run.day}` : ""}. Lower bounds and scoring
                  assumptions are applied consistently across views.
                </p>
                <table className="shared-input-table">
                  <thead>
                    <tr>
                      <th>Signal</th>
                      <th>Registered</th>
                      <th>Current</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        [
                          "Schedule variance",
                          baseline!.schedule_variance_days,
                          p.schedule_variance_days,
                          "days",
                        ],
                        [
                          "Equipment delay",
                          baseline!.procurement_delay_days,
                          p.procurement_delay_days,
                          "days",
                        ],
                        [
                          "Crew availability",
                          baseline!.crew_availability_pct,
                          p.crew_availability_pct,
                          "%",
                        ],
                        [
                          "Cost variance",
                          baseline!.cost_variance_pct,
                          p.cost_variance_pct,
                          "%",
                        ],
                        [
                          "Weather alerts",
                          0,
                          run?.alertCount ?? feeds?.noaa.count ?? 0,
                          "alerts",
                        ],
                      ] as const
                    ).map(([label, original, value, unit]) => (
                      <tr key={label}>
                        <th>{label}</th>
                        <td>
                          {original} {unit}
                        </td>
                        <td>
                          {value} {unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h2>Scoring assumptions</h2>
                <p>
                  Schedule variance is clamped at zero before procurement and
                  crew pressure are added. All views use the same calculation.
                </p>
                <p>
                  Live NOAA alerts contribute 0.025 per alert, up to three
                  alerts. Other feeds provide context only.
                </p>
                <div className="banner warning">
                  No calibrated probability, trained model, or measured
                  intervention effectiveness. Historical project outcomes and
                  validation are required before operational use.
                </div>
              </section>
            </div>
          )}
          {tab === "optimize" && p && (
            <div className="rowgrid">
              <section className="panel">
                <h2>Mitigation & resource optimization</h2>
                {run &&
                  (Number(budget) !== run.budget ||
                    Number(hours) !== run.hours) && (
                    <p className="shared-context">
                      Custom scenario limits. These resource edits compare
                      alternatives without changing the simulation’s configured
                      limits.
                    </p>
                  )}
                <p className="muted small">
                  Five illustrative actions; exhaustive search of 32
                  combinations.
                </p>
                {CONTROLS.map((c) => (
                  <label className="control" key={c.id}>
                    <input
                      type="checkbox"
                      checked={displayedSelected.includes(c.id)}
                      onChange={(e) => {
                        setSelected(
                          e.target.checked
                            ? [...displayedSelected, c.id]
                            : displayedSelected.filter((id) => id !== c.id),
                        );
                        setScenarioMode("manual");
                      }}
                    />
                    <span>
                      <b>{c.label}</b>
                      <br />
                      <span className="small muted">
                        {money(c.cost)} · {c.hours} staff-hours · assumed{" "}
                        {Math.round(c.effect * 100)}% score reduction
                      </span>
                      {c.requires.length > 0 && (
                        <>
                          <br />
                          <span className="small error">
                            Utility owner approval required
                          </span>
                        </>
                      )}
                    </span>
                  </label>
                ))}
                <div className="sidebys">
                  <div className="field">
                    <label htmlFor="budget">Available budget ($)</label>
                    <input
                      id="budget"
                      type="number"
                      min={0}
                      max={100000000}
                      value={budget}
                      onChange={(e) => {
                        setBudget(e.target.value);
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="hours">Staff-hours available</label>
                    <input
                      id="hours"
                      type="number"
                      min={0}
                      max={100000}
                      value={hours}
                      onChange={(e) => {
                        setHours(e.target.value);
                      }}
                    />
                  </div>
                </div>
                <div className="right">
                  <button
                    className="btn secondary"
                    onClick={() => calculate(false)}
                  >
                    Evaluate selection
                  </button>
                  <button className="btn" onClick={() => calculate(true)}>
                    Find optimum
                  </button>
                </div>
              </section>
              <section className="panel">
                <h2>Scenario comparison</h2>
                <p className="shared-context">
                  {scenarioMode === "auto"
                    ? "Automatic feasible recommendation"
                    : "Manual selection"}{" "}
                  ·{" "}
                  {run
                    ? `Synthetic day ${run.day}; recalculated from the synchronized project state.`
                    : "Registered project inputs."}
                </p>
                {scenarioState.error && (
                  <p role="alert" className="error">
                    {scenarioState.error}
                  </p>
                )}
                {result ? (
                  <>
                    <p className="muted small">{p.name}</p>
                    <div className="sidebys">
                      <div className="card">
                        <div className="micro">Before</div>
                        <div className="value" data-testid="optimizer-before">
                          {(result.risk_score_before * 100).toFixed(1)}
                        </div>
                      </div>
                      <div className="card">
                        <div className="micro">After (illustrative)</div>
                        <div className="value" data-testid="optimizer-after">
                          {(result.risk_score_after * 100).toFixed(1)}
                        </div>
                      </div>
                    </div>
                    <div className="lineitem">
                      <span>Budget allocated</span>
                      <b>
                        {money(result.budget_used)} / {money(Number(budget))}
                      </b>
                    </div>
                    <div className="lineitem">
                      <span>Staff allocated</span>
                      <b>
                        {result.staff_hours_used} / {hours} hours
                      </b>
                    </div>
                    <div className="lineitem">
                      <span>Assumed recovery</span>
                      <b>{result.days_recovered} days</b>
                    </div>
                    <div className="lineitem">
                      <span>Numeric feasibility</span>
                      <b>
                        {result.budget_feasible && result.hours_feasible
                          ? "Within limits"
                          : "INFEASIBLE"}
                      </b>
                    </div>
                    {result.review_flags.map((flag) => (
                      <div className="banner warning" key={flag}>
                        {flag}
                      </div>
                    ))}
                    <div className="note">
                      Effectiveness and additive day recovery are illustrative.
                      All actions require qualified review; approval is never
                      automatically granted.
                    </div>
                  </>
                ) : (
                  <p className="muted">
                    Select mitigation options, then evaluate or optimize.
                  </p>
                )}
              </section>
            </div>
          )}
          {tab === "feeds" && p && (
            <div className="rowgrid">
              <section className="panel">
                <h2>Live data source monitor</h2>
                {feedView}
              </section>
              <section className="panel">
                <h2>Integration boundaries</h2>
                <p>
                  NOAA and USGS use public endpoints. FRED and EIA use
                  server-side API keys.
                </p>
                <p>
                  Observations are requested on refresh. No simulated response
                  replaces unavailable data.
                </p>
                <div className="note">
                  NOAA alerts affect the illustrative score. Earthquake, price,
                  and electricity observations provide context only.
                </div>
              </section>
            </div>
          )}
          {tab === "ai" && p && (
            <div className="rowgrid">
              <section className="panel">
                <div className="panel-header">
                  <h2>Groq AI risk explanation</h2>
                  <span className="pill">
                    {config
                      ? config.groq
                        ? "Groq configured"
                        : "Groq key required"
                      : "Checking configuration"}
                  </span>
                </div>
                <p className="muted">
                  Explain the selected project’s research assessment for
                  qualified review.
                </p>
                <div className="field">
                  <label htmlFor="question">Question to the advisor</label>
                  <input
                    id="question"
                    value={question}
                    maxLength={500}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                </div>
                <button
                  className="btn"
                  onClick={ask}
                  disabled={aiBusy || !question.trim()}
                >
                  {aiBusy
                    ? "Requesting explanation…"
                    : "✧ Generate explanation"}
                </button>
                {answerSnapshot && (
                  <p className="shared-context">
                    Explanation snapshot: synthetic day {answerSnapshot.day}.
                    {run &&
                    (answerSnapshot.day !== run.day ||
                      answerSnapshot.runId !== run.runId)
                      ? ` The project is now on day ${run.day}; request a new explanation for its latest conditions.`
                      : ""}
                  </p>
                )}
                <div
                  className="output"
                  aria-live="polite"
                  style={{ marginTop: 18 }}
                >
                  {answer || "An explanation will appear here."}
                </div>
              </section>
              <section className="panel">
                <h2>AI boundaries</h2>
                <p>
                  The server calculates the supplied assessment. For simulation
                  requests it uses the labeled synthetic snapshot; for baseline
                  requests it rechecks public weather. Each response shows its
                  score and snapshot context.
                </p>
                <p>
                  Generating an explanation sends the selected project and your
                  question to Groq. Only submit authorized, non-sensitive
                  information.
                </p>
                <div className="note">
                  AI explanations do not grant engineering or utility owner
                  approval.
                </div>
              </section>
            </div>
          )}
          {!p && tab !== "projects" && ready && (
            <section className="panel workspace-empty">
              <h2>Your workspace is ready</h2>
              <p>
                No projects or simulation history yet. Register a project to
                unlock forecasts, live context, and delivery simulation.
              </p>
              <button className="btn" onClick={() => setTab("projects")}>
                Register first project
              </button>
            </section>
          )}
          <footer className="footer">
            PREDICT-GRID · Research prototype · Browser-local projects · Scores
            and mitigation outcomes are illustrative and unvalidated.
          </footer>
        </div>
      </main>
    </div>
  );
}
