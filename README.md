# PREDICT-GRID

TanStack Start + React + TypeScript migration of the supplied live API research prototype. The Python server is no longer required.

## Local development

Requires Node 24 (also pinned for the Vercel server runtime).

```sh
npm ci
# .env is already prepared locally. For a fresh checkout:
cp .env.example .env
npm run dev
```

Open the local URL printed by Vite (port 3000 by default; an available port is selected if occupied). Fill `.env` with your own credentials and restart the dev server after changes:

- `GROQ_API_KEY`: AI explanations; `GROQ_MODEL`: supported model identifier.
- `FRED_API_KEY`: commodity price context.
- `EIA_API_KEY`: electricity market context.
- `NWS_USER_AGENT`: descriptive application name and real contact address.

NOAA and USGS need no API keys. `.env` is ignored by Git. Keys stay on the server; never prefix them with `VITE_` or store them in localStorage. Vite loads the local server environment through dotenv in its configuration.

## Pages and local access

- `/`: public landing page explaining project inputs, external signals, mitigation planning, and research limitations.
- `/login`: name/email entry for a local prototype session. No password is collected, no account is created, and no email is sent.
- `/dashboard`: project workspace. Without a local session, browser navigation redirects to `/login`. Sign out clears the session and leaves project records intact.

The session uses sessionStorage and survives reloads in that tab. Projects continue to use localStorage within the selected workspace. Local sessions in the same browser can switch between the saved workspaces. This entry flow is not secure authentication and does not protect server functions. Production accounts require a server-backed identity provider.

## Persistence

Project records live in localStorage, independently per browser origin/profile. Three synthetic seed projects are supplied only in the original **Demo & existing projects** workspace. New workspaces do not include seed records. Each new project gets a UUID and its own versioned storage key; additions from separate tabs cannot overwrite a shared portfolio array. Other tabs reload project data on storage events. Saving reports storage failures. Invalid stored data is not silently erased.

Clearing site data removes added projects. This version does not include cloud sync, user accounts, or migration of the old Python `projects.json`. There is no shared server project file.

## New workspaces

Choose **New workspace** in the dashboard, enter a name, and create it. The active session opens an empty Project Portfolio ready for registration: no demo projects, prior simulation runs, feed results, scenario selections, or AI explanations carry over. Register & simulate works immediately after the first project is added. Other project views show a registration prompt until then.

The **Current workspace** switcher returns to previous workspaces. Creating or switching workspace pauses a running simulation and resets transient dashboard state; it does not erase previous workspaces. Reload keeps the current session's workspace, and the last selected workspace is remembered for the next local login. Workspaces are browser-local organization, not authenticated accounts or a security boundary between users.

New workspace metadata uses `predict-grid:v1:workspace:<workspace-id>`. Its project and simulation keys are wrapped in `predict-grid:v1:workspace-data:<workspace-id>:`. The original workspace continues using its existing unprefixed keys, so old records and runs require no destructive migration. Separate tabs can use different workspaces without changing one another's session selection.

## Delivery simulation

Register a project with a separate **mitigation budget** and **available staff-hours**, then choose **Register & simulate**. The dashboard opens Delivery Simulation and immediately evaluates the baseline. Existing projects can use the Delivery Simulation tab; older records retain compatibility and default to $600,000 / 220 staff-hours until a run is configured.

- **Run:** creates a new synthetic run from a copy of the registered baseline. After stopping or completing, Run new simulation replaces the last run for this project.
- **Pause / Resume:** freeze every input, day, score, recommendation, and event, then continue from that state.
- **Stop:** ends playback and retains the last results and timeline in localStorage. Stopped runs cannot resume; start a new run to simulate again.
- **Speed:** 1× advances one simulated day every four seconds; 2× every two seconds; 4× every second. Runs finish at 120 simulated days or 100% simulated progress.
- **Automatic updates:** supplier delay, crew availability, synthetic weather, schedule/cost pressure, progress, and outage constraints change in a repeatable ten-event sequence. This is scripted demonstration data, not a stochastic prediction or a connection to a utility feed.
- **Automatic recommendations:** all 32 control combinations are evaluated after each event, subject to the run's resource limits and the applicability of each action. For example, an outage-window recommendation is eligible only while a simulated outage constraint is active. Recommendations are never executed against real projects, and owner approvals remain mandatory.
- **Inspection:** compare registered versus simulated inputs, risk before/after proposed mitigations, a risk history chart, and a timestamped synthetic event timeline.

Simulation snapshots use a separate `predict-grid:v1:simulation:<project-id>` localStorage key. Registration records are never modified by playback. Playback belongs to the workspace, so navigating between dashboard screens or selecting another project does not pause it. Each project has its own clock, speed, and playback state. Switching workspace, signing out, or hiding the browser tab pauses this tab’s owned runs. Reload restores all saved project snapshots paused instead of advancing time in the background. Other tabs observe running snapshots without creating duplicate playback clocks; Pause and then Resume can transfer control. Browser-storage failures pause playback and show an error. Clearing site data removes saved runs.

Actual NOAA, USGS, FRED, and EIA observations remain separate under Live Intelligence. Synthetic weather contributes to simulation scores without setting `external_data_used`; it is explicitly marked `synthetic_data_used`. Simulation playback does not call Groq or external data APIs.

## Synchronized dashboard

One workspace-level simulation controller feeds all screens. Each registered project is projected from its current saved simulation when one exists, or from its registered baseline otherwise. Paused, stopped, and completed runs retain their current simulated conditions everywhere; original registration records remain unchanged.

- **Command Center:** current risk counts, average progress, selected risk inputs, and recent synthetic events across all workspace projects. Registered capital budget stays labeled as a baseline total.
- **Project Portfolio:** current progress, derived risk status, score, simulation day, and playback state for each project.
- **Predictive Risk:** the same current score, drivers, and pressure metrics, with a registered-versus-current comparison.
- **Resource Optimizer:** automatically recalculates eligible recommendations from the synchronized inputs and run resource limits. Manual selections also recalculate as conditions change. Custom scenario limits are explicitly labeled and do not modify run configuration.
- **AI Advisor:** explanations are requested manually for an explicitly labeled snapshot. Synthetic inputs are never passed off as public observations; explanations from earlier simulated days are labeled as older snapshots instead of being silently presented as current. Playback itself never triggers paid model requests.

Pause, Resume, and Stop are available on every project screen. Pausing one project does not pause another. Actual NOAA/USGS/FRED/EIA observations are cached per project in the current workspace view and remain separate from synthetic conditions; live NOAA counts are never added on top of synthetic alerts in simulation scoring.

## Review fixes

- Generic provider errors omit credentials, URLs, and raw exception text.
- One TypeScript engine calculates all forecast and scenario metrics, including schedule pressure for projects ahead of schedule.
- Refreshed NOAA alerts feed dashboard, forecast, and optimization scores consistently. USGS, FRED, and EIA remain contextual.
- AI calculates the assessment server-side: it uses explicitly synthetic inputs for simulation snapshots and rechecks NOAA for baseline requests. Responses display the exact score and snapshot context; older simulation explanations are marked with their day.
- Switching projects resets local scenario and AI selections. Per-project public observations and simulation state remain associated with their projects. Request generation checks discard responses for previous selections and superseded refresh requests.
- Separate localStorage records and UUIDs replace unsafe JSON read/modify/write persistence.

## Verification

```sh
npm test
npm run build
npm run typecheck
```

The build generates `src/routeTree.gen.ts`. Regression tests cover forecast consistency, schedule clamping, constrained optimization, browser persistence, and sanitized provider failures. Live keyed integrations require your actual credentials and provider access.

The scoring rules, control effectiveness, and recovery days are illustrative, untrained and uncalibrated. Scores are not probabilities. AI requests send the selected project and question to Groq when you click Generate; submit only authorized project data. No engineering or utility approval is granted by the software.

## Vercel deployment

The Nitro Vite adapter builds the server into Vercel Functions and places browser assets in `.vercel/output/static`. `vercel.json` selects the TanStack Start framework preset. Use `npm run build` and keep the Vercel Output Directory override disabled; deploying `dist/client` alone cannot serve SSR routes or server functions.

Set the repository root as the Root Directory. Add API keys in Vercel Environment Variables using the names from `.env.example`, without a `VITE_` prefix. Redeploy after changing environment variables. Missing optional provider keys do not prevent the landing page or local workspace from loading.
