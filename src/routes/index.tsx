import { createFileRoute, Link } from "@tanstack/react-router";
import { Brand, GridDiagram } from "../components/Brand";
import "../public.css";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PREDICT-GRID | See delivery risk. Compare your next move." },
      {
        name: "description",
        content:
          "Bring electricity project baselines, public observations, and constrained mitigation planning into one clear workspace.",
      },
    ],
  }),
  component: Landing,
});
function Landing() {
  return (
    <div className="pg-public">
      <header className="pg-header">
        <div className="pg-container pg-nav">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#platform">The platform</a>
            <a href="#workflow">How it works</a>
            <Link to="/login" className="pg-nav-login">
              Log in <span aria-hidden="true">↗</span>
            </Link>
          </nav>
        </div>
      </header>
      <main>
        <section className="pg-hero pg-container">
          <div className="pg-hero-copy">
            <div className="pg-kicker">
              <span /> ELECTRICITY INFRASTRUCTURE DELIVERY
            </div>
            <h1>
              See the risk.
              <br />
              Plan the response.
              <br />
              <em>Keep delivery moving.</em>
            </h1>
            <p className="pg-lede">
              Turn project baselines and public observations into a clearer view
              of delivery pressure—and compare what you can do about it.
            </p>
            <div className="pg-actions">
              <Link to="/login" className="pg-button">
                Enter your workspace <span aria-hidden="true">↗</span>
              </Link>
              <a href="#workflow" className="pg-text-link">
                See how it works <span aria-hidden="true">↓</span>
              </a>
            </div>
            <p className="pg-hero-note">
              For substation, transmission, and distribution projects.
            </p>
          </div>
          <div className="pg-hero-visual">
            <div className="pg-visual-top">
              <span>
                <i /> PROJECT DELIVERY / RESEARCH VIEW
              </span>
              <span>PG—001</span>
            </div>
            <div className="pg-visual-title">
              <span>
                From scattered signals
                <br />
                to a considered next move.
              </span>
              <span className="pg-coordinate">
                35.2271° N<br />
                80.8431° W
              </span>
            </div>
            <GridDiagram />
            <div className="pg-preview">
              <div className="pg-preview-top">
                <span>Piedmont substation expansion</span>
                <span className="pg-demo">ILLUSTRATIVE EXAMPLE</span>
              </div>
              <div className="pg-preview-grid">
                <div>
                  <span className="pg-preview-label">Baseline risk score</span>
                  <strong>
                    54.1<small>/100</small>
                  </strong>
                  <span className="pg-preview-meter">
                    <i />
                  </span>
                </div>
                <div className="pg-preview-signals">
                  <span>
                    Equipment delay <b>45 days</b>
                  </span>
                  <span>
                    Crew availability <b>82%</b>
                  </span>
                  <span>
                    Schedule variance <b>+21 days</b>
                  </span>
                </div>
              </div>
              <div className="pg-preview-bottom">
                <span>Next step</span>
                <b>
                  Compare feasible mitigations <span aria-hidden="true">→</span>
                </b>
              </div>
            </div>
            <p className="pg-visual-caption">
              Synthetic project data · Uncalibrated score, not a probability
            </p>
          </div>
        </section>
        <section className="pg-source-strip">
          <div className="pg-container">
            <span>PUBLIC OBSERVATIONS, IN CONTEXT</span>
            <div>
              <b>
                NOAA <small>Weather alerts</small>
              </b>
              <b>
                USGS <small>Earthquakes</small>
              </b>
              <b>
                FRED <small>Commodity prices</small>
              </b>
              <b>
                EIA <small>Electricity data</small>
              </b>
            </div>
            <p>Available on request. FRED and EIA require API keys.</p>
          </div>
        </section>
        <section id="platform" className="pg-container pg-section">
          <div className="pg-section-heading">
            <div>
              <p className="pg-kicker">
                ONE WORKSPACE. THREE PRACTICAL QUESTIONS.
              </p>
              <h2>
                Know what needs attention.
                <br />
                Understand your options.
              </h2>
            </div>
            <p>
              Built for the decisions between a project status meeting and the
              next action on site.
            </p>
          </div>
          <div className="pg-capabilities">
            {[
              [
                "01",
                "Where is delivery under pressure?",
                "Bring your project into focus.",
                "Register budget, progress, schedule variance, procurement delays, crew availability, and outage constraints. See the inputs behind an illustrative execution-risk score.",
                "PROJECT PORTFOLIO + RISK",
              ],
              [
                "02",
                "What is happening around the project?",
                "Put external signals in context.",
                "Check weather alerts and nearby earthquakes, alongside commodity price and electricity data. Each source shows whether it is live, unavailable, or not configured.",
                "LIVE INTELLIGENCE",
              ],
              [
                "03",
                "What can we do with the resources we have?",
                "Compare the next move.",
                "Evaluate mitigation combinations against your available budget and staff-hours. Use an optional AI explanation to prepare for qualified project review.",
                "SCENARIOS + OPTIMIZATION",
              ],
            ].map(([n, q, title, text, tag]) => (
              <article key={n}>
                <div className="pg-capability-number">
                  {n}
                  <span aria-hidden="true">↗</span>
                </div>
                <p className="pg-question">{q}</p>
                <h3>{title}</h3>
                <p>{text}</p>
                <span className="pg-capability-tag">{tag}</span>
              </article>
            ))}
          </div>
        </section>
        <section id="workflow" className="pg-workflow">
          <div className="pg-container pg-workflow-layout">
            <div>
              <p className="pg-kicker">FROM BASELINE TO REVIEW</p>
              <h2>
                A clear path through
                <br />a complex decision.
              </h2>
              <p>
                Start with what you know. Make assumptions visible. Take a
                reasoned recommendation to the people who approve the work.
              </p>
              <Link to="/login" className="pg-text-link">
                Open the workspace <span aria-hidden="true">↗</span>
              </Link>
            </div>
            <ol>
              {[
                [
                  "Define your project",
                  "Add an authorized baseline or explore the three synthetic seed projects.",
                ],
                [
                  "Inspect the pressure",
                  "Review schedule, procurement, crew, and cost inputs. Refresh public sources for additional context.",
                ],
                [
                  "Compare feasible actions",
                  "Set your budget and staff-hour limits. Evaluate a selection or search all 32 illustrative mitigation combinations.",
                ],
                [
                  "Bring the decision to review",
                  "Use the score, constraints, and optional Groq explanation to support a qualified discussion. Owner approvals remain with the owner.",
                ],
              ].map(([title, body], i) => (
                <li key={title}>
                  <span>0{i + 1}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="pg-container pg-section pg-boundaries">
          <div>
            <p className="pg-kicker">BUILT WITH VISIBLE ASSUMPTIONS</p>
            <h2>
              Clarity includes
              <br />
              knowing the limits.
            </h2>
            <p>
              PREDICT-GRID is a working research prototype. Its value is making
              inputs, tradeoffs, and uncertainty easier to inspect.
            </p>
          </div>
          <div>
            <div>
              <span className="pg-boundary-label">LIVE WHEN AVAILABLE</span>
              <h3>Real public observations</h3>
              <p>
                Public APIs return actual observations. Failed connections are
                shown explicitly; simulated feeds never stand in for live data.
              </p>
            </div>
            <div>
              <span className="pg-boundary-label">ILLUSTRATIVE BY DESIGN</span>
              <h3>Transparent research scoring</h3>
              <p>
                Risk scores, mitigation effects, and recovered days are
                assumptions—not trained forecasts, calibrated probabilities, or
                verified outcomes.
              </p>
            </div>
            <div>
              <span className="pg-boundary-label">YOUR BROWSER WORKSPACE</span>
              <h3>Project data stays local</h3>
              <p>
                Projects are stored in this browser. AI explanations send the
                selected project and question to Groq only when you request
                them.
              </p>
            </div>
          </div>
        </section>
        <section className="pg-container pg-bottom-cta">
          <div>
            <p className="pg-kicker">START WITH A CLEARER VIEW</p>
            <h2>
              Your next project decision,
              <br />
              with the context in front of you.
            </h2>
          </div>
          <Link to="/login" className="pg-button">
            Enter your workspace <span aria-hidden="true">↗</span>
          </Link>
        </section>
      </main>
      <footer className="pg-container pg-public-footer">
        <Brand />
        <p>Research prototype · Human review remains essential.</p>
        <Link to="/login">Workspace login ↗</Link>
      </footer>
    </div>
  );
}
