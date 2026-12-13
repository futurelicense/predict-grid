import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Brand, GridDiagram } from "../components/Brand";
import { readSession, SESSION_KEY } from "../lib/session";
import { preferredWorkspace } from "../lib/workspaces";
import "../public.css";
export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Workspace login | PREDICT-GRID" }] }),
  component: Login,
});
function Login() {
  const navigate = useNavigate(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (readSession()) void navigate({ to: "/dashboard", replace: true });
  }, [navigate]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(e.currentTarget),
      name = String(form.get("name") ?? "").trim(),
      email = String(form.get("email") ?? "").trim();
    if (
      name.length < 2 ||
      name.length > 80 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      setError("Enter your name and a valid email address.");
      setBusy(false);
      return;
    }
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          name,
          email,
          workspaceId: preferredWorkspace(localStorage),
        }),
      );
      await navigate({ to: "/dashboard", replace: true });
    } catch {
      setError(
        "Unable to open your workspace. Allow browser storage and try again.",
      );
      setBusy(false);
    }
  }
  return (
    <div className="pg-public pg-login">
      <aside className="pg-login-story">
        <Brand light />
        <div className="pg-login-story-copy">
          <p className="pg-kicker">CONTEXT FOR THE NEXT DECISION</p>
          <h1>
            Complex infrastructure.
            <br />
            <em>Clearer next steps.</em>
          </h1>
          <p>
            One place to inspect project pressure, check public signals, and
            compare mitigation options within your resources.
          </p>
          <GridDiagram />
          <div className="pg-login-story-bottom">
            <span>01 / UNDERSTAND</span>
            <span>02 / COMPARE</span>
            <span>03 / REVIEW</span>
          </div>
        </div>
        <p className="pg-login-footnote">
          Substations · Transmission · Distribution
        </p>
      </aside>
      <main className="pg-login-main">
        <Link to="/" className="pg-back-link">
          ← Back to platform
        </Link>
        <div className="pg-login-form-wrap">
          <span className="pg-login-badge">
            <i /> LOCAL RESEARCH WORKSPACE
          </span>
          <p className="pg-kicker">WORKSPACE LOGIN</p>
          <h2>
            Welcome to
            <br />
            PREDICT-GRID.
          </h2>
          <p className="pg-login-intro">
            Introduce yourself to open the project workspace.
          </p>
          <form onSubmit={submit}>
            <div className="pg-form-field">
              <label htmlFor="login-name">Your name</label>
              <input
                id="login-name"
                name="name"
                autoComplete="name"
                placeholder="Alex Morgan"
                minLength={2}
                maxLength={80}
                required
              />
            </div>
            <div className="pg-form-field">
              <label htmlFor="login-email">Email address</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="alex@organization.com"
                maxLength={254}
                required
              />
            </div>
            {error && (
              <p className="pg-form-error" role="alert">
                {error}
              </p>
            )}
            <button className="pg-button" disabled={busy} type="submit">
              {busy ? "Opening workspace…" : "Continue to workspace"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          </form>
          <div className="pg-login-disclosure">
            <span aria-hidden="true">i</span>
            <p>
              <b>Prototype access</b>This opens a local session; no account is
              created and no email is sent. Projects remain in this browser,
              organized by workspace. Create a new workspace to start with an
              empty portfolio. This is not secure account authentication.
            </p>
          </div>
          <p className="pg-login-help">
            New here? Explore the sample projects or create an empty workspace
            for your own registrations.
          </p>
        </div>
        <p className="pg-login-bottom">
          Research scores support review. They do not replace engineering
          judgment.
        </p>
      </main>
    </div>
  );
}
