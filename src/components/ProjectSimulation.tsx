import { useEffect, useState } from "react";
import { forecast, type Project } from "../lib/core";
import {
  simulationAssessment,
  MAX_SIMULATION_DAYS,
  type Simulation,
  type Speed,
} from "../lib/simulation";
import type { WorkspaceRuntime } from "../lib/workspace-runtime";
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
  run,
  runtime,
  error,
  notice,
  loaded,
  owned,
}: {
  project: Project;
  run: Simulation | null;
  runtime: WorkspaceRuntime;
  error: string;
  notice: string;
  loaded: boolean;
  owned: boolean;
}) {
  const [budget, setBudget] = useState(
    String(run?.budget ?? project.mitigation_budget ?? 600000),
  );
  const [hours, setHours] = useState(
    String(run?.hours ?? project.mitigation_hours ?? 220),
  );
  const [speed, setSpeed] = useState<Speed>(run?.speed ?? 1);
  const [inputError, setInputError] = useState("");
  useEffect(() => {
    if (run) {
      setBudget(String(run.budget));
      setHours(String(run.hours));
      setSpeed(run.speed);
    }
  }, [run?.runId, run?.budget, run?.hours, run?.speed]);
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
      setInputError("Enter a valid mitigation budget and staff-hour limit.");
      return;
    }
    try {
      runtime.start(project, b, h, speed);
      setInputError("");
    } catch {
      setInputError(
        "Unable to start this simulation. Check the project and resource limits.",
      );
    }
  }
  function action(value: "pause" | "resume" | "stop") {
    runtime.action(project.id, value);
  }
  function changeSpeed(value: Speed) {
    setSpeed(value);
    if (run) runtime.speed(project.id, value);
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
        {run?.status === "running" && !owned && (
          <p className="sim-notice">
            Running in another browser tab. This view follows the saved updates
            without starting a second clock.
          </p>
        )}
        {notice && (
          <p className="sim-notice" role="status">
            {notice}
          </p>
        )}
        {(error || inputError) && (
          <p className="sim-error" role="alert">
            {inputError || error}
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
