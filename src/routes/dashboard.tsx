import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  CONTROLS,
  forecast,
  scenario,
  optimize,
  projectSchema,
  type Feed,
  type Project,
} from "../lib/core";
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
type Result = ReturnType<typeof scenario>;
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
  const [feedState, setFeedState] = useState<{
      project: string;
      entries: Record<string, Feed>;
    } | null>(null),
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
    [result, setResult] = useState<Result | null>(null),
    [answer, setAnswer] = useState(""),
    [question, setQuestion] = useState(
      "Explain the highest execution risks and propose mitigation options for qualified review.",
    );
  const [autoSimulation, setAutoSimulation] = useState<string | null>(null);
  const consumeAutoSimulation = useCallback(() => setAutoSimulation(null), []);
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
  const p = projects.find((p) => p.id === current) ?? projects[0],
    feeds =
      feedState && p && feedState.project === p.id ? feedState.entries : null,
    f = p ? forecast(p, feeds?.noaa) : null;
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
    setAutoSimulation(null);
    setFeedState(null);
    setResult(null);
    setAnswer("");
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
      setFeedState({ project: id, entries });
      setResult(null);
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
    if (!p) return;
    try {
      setError("");
      const s = auto
        ? optimize(p, Number(budget), Number(hours), feeds?.noaa)
        : scenario(p, Number(budget), Number(hours), selected, feeds?.noaa);
      setResult(s);
      if (auto) setSelected(s.selected.map((c) => c.id));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to calculate scenario.",
      );
    }
  }
  async function ask() {
    if (!p) return;
    const epoch = generation.current,
      request = ++aiSequence.current;
    setAiBusy(true);
    setAnswer("");
    setError("");
    try {
      const r = await getExplanation({ data: { project: p, question } });
      if (epoch !== generation.current || request !== aiSequence.current)
        return;
      setAnswer(
        `${r.status.toUpperCase()}\nAssessment used: ${(r.forecast.delay_risk_score * 100).toFixed(1)} / 100 (weather rechecked for this explanation)\n\n${r.message}`,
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
      setAutoSimulation(item.id);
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
  const row = (x: Project) => (
    <button
      key={x.id}
      className={`project-row ${x.id === current ? "selected" : ""}`}
      onClick={() => select(x.id)}
    >
      <div>
        <div className="project-title">
          {x.name} {x.demo && <span className="tag muted">DEMO</span>}
        </div>
        <div className="project-sub">
          {x.region} · {x.type} · {money(x.budget_m * 1000000)}
        </div>
        <div className="bar" style={{ width: 170 }}>
          <span style={{ width: `${x.progress}%` }} />
        </div>
        <small className="muted">{x.progress}% progress</small>
      </div>
      <span
        className={`tag ${forecast(x, x.id === p?.id ? feeds?.noaa : undefined).delay_risk_score > 0.5 ? "" : "good"}`}
      >
        {(
          forecast(x, x.id === p?.id ? feeds?.noaa : undefined)
            .delay_risk_score * 100
        ).toFixed(1)}{" "}
        / 100
      </span>
    </button>
  );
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
          {(f.delay_risk_score * 100).toFixed(1)} / 100
        </div>
        <div className="bar">
          <span style={{ width: `${f.delay_risk_score * 100}%` }} />
        </div>
        <p className="small muted">
          Uncalibrated risk score, not a probability.{" "}
          {f.external_data_used
            ? `${f.active_weather_alerts} weather alerts included (capped at 3).`
            : "Project baseline; weather has not been loaded or is unavailable."}
        </p>
        <div className="lineitem">
          <span>Schedule variance</span>
          <b>{p.schedule_variance_days} days</b>
        </div>
        <div className="lineitem">
          <span>Procurement delay</span>
          <b>{p.procurement_delay_days} days</b>
        </div>
        <div className="lineitem">
          <span>Crew availability</span>
          <b>{p.crew_availability_pct}%</b>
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
              {tab === "simulation"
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
          {tab === "overview" && p && (
            <>
              <div className="cards">
                {[
                  ["Active projects", projects.length],
                  [
                    "Capital exposure",
                    money(
                      projects.reduce((s, x) => s + x.budget_m * 1000000, 0),
                    ),
                  ],
                  [
                    "Baseline projects at risk",
                    projects.filter((x) => forecast(x).delay_risk_score > 0.5)
                      .length,
                  ],
                  ["Data sources", 4],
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
            </>
          )}
          {tab === "simulation" && p && (
            <ProjectSimulation
              key={p.id}
              project={p}
              store={store}
              storagePrefix={workspacePrefix(workspace)}
              autoStart={autoSimulation === p.id}
              onAutoStartConsumed={consumeAutoSimulation}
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
                <p className="muted small">
                  Five illustrative actions; exhaustive search of 32
                  combinations.
                </p>
                {CONTROLS.map((c) => (
                  <label className="control" key={c.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(c.id)}
                      onChange={(e) => {
                        setSelected(
                          e.target.checked
                            ? [...selected, c.id]
                            : selected.filter((id) => id !== c.id),
                        );
                        setResult(null);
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
                        setResult(null);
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
                        setResult(null);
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
                {result ? (
                  <>
                    <p className="muted small">{p.name}</p>
                    <div className="sidebys">
                      <div className="card">
                        <div className="micro">Before</div>
                        <div className="value">
                          {(result.risk_score_before * 100).toFixed(1)}
                        </div>
                      </div>
                      <div className="card">
                        <div className="micro">After (illustrative)</div>
                        <div className="value">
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
                  The server rechecks weather and calculates the assessment
                  supplied to Groq. The response shows the exact score used.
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
