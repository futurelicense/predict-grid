import { useEffect, useRef, useState } from "react";
import { forecast, type Project } from "../lib/core";
import {
  advanceSimulation,
  createSimulation,
  readSimulation,
  saveSimulation,
  simulationAssessment,
  transitionSimulation,
  SIMULATION_PREFIX,
  SIMULATION_INTERVAL_MS,
  MAX_SIMULATION_DAYS,
  type Simulation,
  type Speed,
} from "../lib/simulation";
import "../simulation.css";
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
const score = (n: number) => (n * 100).toFixed(1);

export function ProjectSimulation({
  project,
  autoStart,
  onAutoStartConsumed,
  store,
  storagePrefix,
}: {
  project: Project;
  store: Pick<Storage, "getItem" | "setItem">;
  storagePrefix: string;
  autoStart: boolean;
  onAutoStartConsumed: () => void;
}) {
  const [run, setRun] = useState<Simulation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [budget, setBudget] = useState(
    String(project.mitigation_budget ?? 600000),
  );
  const [hours, setHours] = useState(String(project.mitigation_hours ?? 220));
  const [speed, setSpeed] = useState<Speed>(1);
  const runRef = useRef<Simulation | null>(null);
  const initial = useRef({ project, autoStart, onAutoStartConsumed });
  function commit(value: Simulation) {
    let next = value;
    try {
      saveSimulation(store, next);
      setError("");
    } catch {
      next = next.status === "running" ? { ...next, status: "paused" } : next;
      setError(
        "Simulation paused: unable to save browser data. Free storage or enable localStorage, then try again. This view still holds the current result.",
      );
    }
    runRef.current = next;
    setRun(next);
  }
  useEffect(() => {
    const props = initial.current;
    try {
      const saved = readSimulation(store, props.project.id);
      if (props.autoStart) {
        commit(
          createSimulation(
            props.project,
            props.project.mitigation_budget ?? 600000,
            props.project.mitigation_hours ?? 220,
            crypto.randomUUID(),
          ),
        );
      } else if (saved) {
        runRef.current = saved;
        setRun(saved);
        setBudget(String(saved.budget));
        setHours(String(saved.hours));
        setSpeed(saved.speed);
        if (saved.status === "paused")
          setNotice(
            "Saved run restored paused. Resume when you are ready; no simulated days elapsed while away.",
          );
      }
    } catch {
      setError(
        "Unable to restore the saved simulation. The stored data was left unchanged. You can start a new run from the registered baseline.",
      );
    }
    setLoaded(true);
    if (props.autoStart) props.onAutoStartConsumed();
    const visibility = () => {
      if (document.hidden && runRef.current?.status === "running") {
        commit(transitionSimulation(runRef.current, "pause"));
        setNotice(
          "Paused because this browser tab is hidden. Resume to continue.",
        );
      }
    };
    const storage = (event: StorageEvent) => {
      if (
        event.key !== storagePrefix + SIMULATION_PREFIX + props.project.id &&
        event.key !== null
      )
        return;
      try {
        const latest = readSimulation(store, props.project.id);
        runRef.current = latest;
        setRun(latest);
        if (latest) {
          setBudget(String(latest.budget));
          setHours(String(latest.hours));
          setSpeed(latest.speed);
        }
        setNotice(
          latest?.status === "paused"
            ? "Another browser tab changed this run. This view is paused; Resume to take control."
            : "Another browser tab changed the saved run. Results synchronized.",
        );
      } catch {
        if (runRef.current) {
          const paused = transitionSimulation(runRef.current, "pause");
          runRef.current = paused;
          setRun(paused);
        }
        setError(
          "Another tab changed the saved simulation to invalid data. This view was paused.",
        );
      }
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("storage", storage);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("storage", storage);
      const current = runRef.current;
      if (current?.status === "running") {
        const paused = transitionSimulation(current, "pause");
        runRef.current = paused;
        try {
          saveSimulation(store, paused);
        } catch {
          /* Retain last successful snapshot. */
        }
      }
    };
  }, []);
  useEffect(() => {
    if (run?.status !== "running") return;
    const timer = window.setInterval(() => {
      const latest = runRef.current;
      if (latest?.status === "running" && !document.hidden)
        commit(advanceSimulation(latest));
    }, SIMULATION_INTERVAL_MS / run.speed);
    return () => window.clearInterval(timer);
  }, [run?.status, run?.speed]);

  function start() {
    const b = Number(budget),
      h = Number(hours);
    if (
      !budget.trim() ||
      !hours.trim() ||
      !Number.isFinite(b) ||
      !Number.isFinite(h) ||
      b < 0 ||
      b > 100000000 ||
      h < 0 ||
      h > 100000
    ) {
      setError(
        "Enter a mitigation budget from $0 to $100,000,000 and available staff-hours from 0 to 100,000.",
      );
      return;
    }
    try {
      const next = createSimulation(project, b, h, crypto.randomUUID());
      next.speed = speed;
      commit(next);
      setNotice(
        "Initial assessment ready. Synthetic project updates will now recalculate risks and recommendations automatically.",
      );
    } catch {
      setError(
        "Unable to start this simulation. Check the project and resource limits.",
      );
    }
  }
  function action(value: "pause" | "resume" | "stop") {
    const latest = runRef.current;
    if (!latest) return;
    commit(transitionSimulation(latest, value));
    setNotice(
      value === "stop"
        ? "Run stopped. Results and the event timeline are retained in this browser. A new run starts from the registered baseline."
        : value === "pause"
          ? "Run paused. Inputs, scores, and recommendations are frozen for inspection."
          : "Simulation resumed from the saved day.",
    );
  }
  function changeSpeed(value: Speed) {
    setSpeed(value);
    if (runRef.current) commit({ ...runRef.current, speed: value });
  }
  const assessment = run ? simulationAssessment(run) : null;
  const recommendation = assessment?.recommendation;
  const baseline = run?.baseline ?? project;
  const current = run?.current ?? project;
  const hasFinished = run?.status === "stopped" || run?.status === "completed";
  const metrics = [
    [
      "Registered baseline",
      forecast(baseline).delay_risk_score,
      "Original project inputs",
    ],
    [
      "Current simulated risk",
      assessment?.forecast.delay_risk_score ??
        forecast(project).delay_risk_score,
      "Synthetic conditions before mitigation",
    ],
    [
      "With recommended actions",
      recommendation?.risk_score_after ?? forecast(project).delay_risk_score,
      "Illustrative outcome; actions not applied",
    ],
  ] as const;
  const inputs = [
    [
      "Schedule variance",
      baseline.schedule_variance_days,
      current.schedule_variance_days,
      "days",
    ],
    [
      "Equipment delay",
      baseline.procurement_delay_days,
      current.procurement_delay_days,
      "days",
    ],
    [
      "Crew availability",
      baseline.crew_availability_pct,
      current.crew_availability_pct,
      "%",
    ],
    [
      "Cost variance",
      baseline.cost_variance_pct,
      current.cost_variance_pct,
      "%",
    ],
    ["Project progress", baseline.progress, current.progress, "%"],
    ["Weather alerts", 0, run?.alertCount ?? 0, "alerts"],
  ] as const;
  return (
    <div className="sim-workspace" data-testid="simulation-workspace">
      <div className="sim-mode">
        <strong>Simulation mode — synthetic updates</strong>
        <span>
          Actual public observations remain separate in Live Intelligence. No
          real project inputs are changed.
        </span>
      </div>
      <section className="panel sim-controls">
        <div className="panel-header">
          <div>
            <h2>Delivery simulation</h2>
            <p className="sim-description">{project.name}</p>
          </div>
          <span
            className={`sim-status sim-${run?.status ?? "ready"}`}
            data-testid="simulation-status"
          >
            {run?.status ?? "Ready to run"}
          </span>
        </div>
        <div className="sim-settings">
          <div className="field">
            <label htmlFor="sim-budget">Mitigation budget ($)</label>
            <input
              id="sim-budget"
              type="number"
              min="0"
              max="100000000"
              value={budget}
              disabled={!!run && !hasFinished}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-hours">Available staff-hours</label>
            <input
              id="sim-hours"
              type="number"
              min="0"
              max="100000"
              value={hours}
              disabled={!!run && !hasFinished}
              onChange={(e) => setHours(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-speed">Playback speed</label>
            <select
              id="sim-speed"
              value={speed}
              onChange={(e) => changeSpeed(Number(e.target.value) as Speed)}
            >
              <option value={1}>1× · one day every 4 seconds</option>
              <option value={2}>2× · one day every 2 seconds</option>
              <option value={4}>4× · one day every second</option>
            </select>
          </div>
        </div>
        <div className="sim-actions">
          <div className="right">
            <button
              className="btn"
              disabled={!loaded || (!!run && !hasFinished)}
              onClick={start}
            >
              {hasFinished ? "Run new simulation" : "Run simulation"}
            </button>
            <button
              className="btn secondary"
              onClick={() => action("pause")}
              disabled={run?.status !== "running"}
            >
              Pause
            </button>
            <button
              className="btn secondary"
              onClick={() => action("resume")}
              disabled={run?.status !== "paused"}
            >
              Resume
            </button>
            <button
              className="btn secondary"
              onClick={() => action("stop")}
              disabled={!run || hasFinished}
            >
              Stop
            </button>
          </div>
          <span className="sim-clock">
            Simulated day <b data-testid="simulation-day">{run?.day ?? 0}</b> /{" "}
            {MAX_SIMULATION_DAYS}
          </span>
        </div>
        {notice && (
          <p className="sim-notice" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="sim-error" role="alert">
            {error}
          </p>
        )}
        {run?.status === "completed" && (
          <p className="sim-notice">
            Run completed:{" "}
            {run.current.progress >= 100
              ? "simulated progress reached 100%."
              : "the 120-day scenario horizon was reached."}{" "}
            Final results are retained.
          </p>
        )}
      </section>
      <div className="sim-metrics">
        {metrics.map(([label, value, note]) => (
          <section className="card" key={label}>
            <h3>{label}</h3>
            <div className="metric">
              <span
                data-testid={
                  label === "Current simulated risk"
                    ? "simulation-risk"
                    : undefined
                }
              >
                {score(value)}
              </span>
              <small> / 100</small>
            </div>
            <div className="bar">
              <span style={{ width: `${value * 100}%` }} />
            </div>
            <p className="sim-meta">{note}</p>
          </section>
        ))}
      </div>
      <div className="sim-columns">
        <section className="panel">
          <h2>Inputs in sync</h2>
          <div className="sim-table-wrap">
            <table className="sim-table">
              <caption className="sim-description">
                Registered baseline compared with the current synthetic state
              </caption>
              <thead>
                <tr>
                  <th scope="col">Signal</th>
                  <th scope="col">Baseline</th>
                  <th scope="col">Simulated</th>
                </tr>
              </thead>
              <tbody>
                {inputs.map(([label, before, after, unit]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>
                      {before} {unit}
                    </td>
                    <td data-changed={before !== after}>
                      {after} {unit}
                    </td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Outage constraint</th>
                  <td>{baseline.outage_constraint ? "Active" : "None"}</td>
                  <td
                    data-changed={
                      baseline.outage_constraint !== current.outage_constraint
                    }
                  >
                    {current.outage_constraint ? "Active" : "None"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="sim-meta">
            Scores are uncalibrated research assumptions, not probabilities or
            validated forecasts.
          </p>
        </section>
        <section className="panel">
          <div className="panel-header">
            <h2>Automatic recommendation</h2>
            <span className="sim-label">32 combinations</span>
          </div>
          {recommendation ? (
            <>
              <div className="sim-allocation">
                <span>
                  {money(recommendation.budget_used)} / {money(run!.budget)}
                </span>
                <span>
                  {recommendation.staff_hours_used} / {run!.hours} staff-hours
                </span>
              </div>
              {recommendation.selected.length ? (
                <ul className="sim-recommendations">
                  {recommendation.selected.map((c) => (
                    <li key={c.id}>
                      <strong>{c.label}</strong>
                      <span>
                        {money(c.cost)} · {c.hours} staff-hours
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sim-description">
                  No mitigation action fits the available resource limits. The
                  original simulated risk remains.
                </p>
              )}
              <p className="sim-description">
                Assumed recovery: {recommendation.days_recovered} days.
                Effectiveness and day recovery are illustrative.
              </p>
              {recommendation.review_flags.map((flag) => (
                <p className="sim-approval" key={flag}>
                  {flag}
                </p>
              ))}
              <p className="sim-meta">
                Recalculated after each synthetic update using applicable
                actions. Recommendations are not executed and do not consume the
                project’s actual budget or hours.
              </p>
            </>
          ) : (
            <p className="sim-description">
              Run a simulation to generate a resource-feasible mitigation
              comparison.
            </p>
          )}
        </section>
      </div>
      {run && (
        <section className="panel">
          <div className="panel-header">
            <h2>Risk across simulated days</h2>
            <div className="sim-legend">
              <span>
                <i className="sim-before-key" /> Before mitigation
              </span>
              <span>
                <i className="sim-after-key" /> With recommendations
              </span>
            </div>
          </div>
          <RiskHistory run={run} />
        </section>
      )}
      <section className="panel">
        <div className="panel-header">
          <h2>Event timeline</h2>
          <span className="sim-label">Synthetic events only</span>
        </div>
        {run ? (
          <ol className="sim-events" data-testid="simulation-timeline">
            {[...run.events].reverse().map((event) => (
              <li key={event.day}>
                <div className="sim-event-heading">
                  <span>Day {event.day}</span>
                  <time dateTime={event.at}>
                    {new Date(event.at).toLocaleTimeString()}
                  </time>
                </div>
                <div>
                  <h3>{event.title}</h3>
                  <p>{event.detail}</p>
                  <p className="sim-meta">
                    Risk {score(event.risk)} / 100 · With recommendations{" "}
                    {score(event.residual)} / 100 · {event.actions.length}{" "}
                    suggested actions
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="sim-description">
            The initial assessment and every subsequent change will appear here.
          </p>
        )}
      </section>
    </div>
  );
}
function RiskHistory({ run }: { run: Simulation }) {
  const points = (key: "risk" | "residual") =>
    run.events
      .map(
        (event, i) =>
          `${(i / Math.max(1, run.day)) * 600},${150 - event[key] * 150}`,
      )
      .join(" ");
  return (
    <div className="sim-chart">
      <div className="sim-chart-y">
        <span>100</span>
        <span>50</span>
        <span>0</span>
      </div>
      <div className="sim-chart-body">
        <svg
          viewBox="0 0 600 150"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Synthetic risk history from day 0 to day ${run.day}; current risk ${score(run.events[run.events.length - 1].risk)} and mitigated risk ${score(run.events[run.events.length - 1].residual)} out of 100.`}
        >
          <path
            className="sim-chart-grid"
            d="M0 0H600M0 75H600M0 150H600"
            fill="none"
          />
          {run.day === 0 ? (
            <>
              <circle
                className="sim-point-before"
                cx="0"
                cy={150 - run.events[0].risk * 150}
                r="3"
              />
              <circle
                className="sim-point-after"
                cx="0"
                cy={150 - run.events[0].residual * 150}
                r="3"
              />
            </>
          ) : (
            <>
              <polyline
                className="sim-line-before"
                points={points("risk")}
                fill="none"
              />
              <polyline
                className="sim-line-after"
                points={points("residual")}
                fill="none"
              />
            </>
          )}
        </svg>
        <div className="sim-chart-x">
          <span>Day 0</span>
          <span>Day {run.day}</span>
        </div>
      </div>
    </div>
  );
}
