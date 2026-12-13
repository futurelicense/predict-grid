import { forecast, type Project, type Weather } from "./core";
import { simulationAssessment, type Simulation } from "./simulation";
export function projectView(
  baseline: Project,
  run?: Simulation,
  observedWeather?: Weather,
) {
  const project = run?.current ?? baseline;
  const weather = run
    ? { status: "synthetic", count: run.alertCount }
    : observedWeather;
  const assessment = run ? simulationAssessment(run) : null;
  const risk = assessment?.forecast ?? forecast(project, weather);
  const status =
    project.progress >= 100
      ? "Complete"
      : risk.delay_risk_score > 0.5
        ? "At risk"
        : risk.delay_risk_score > 0.25
          ? "Monitoring"
          : "On track";
  return {
    baseline,
    project: { ...project, status },
    run,
    weather,
    forecast: risk,
    recommendation: assessment?.recommendation ?? null,
    source: run
      ? "Synthetic simulation"
      : risk.external_data_used
        ? "Baseline + public weather"
        : "Registered baseline",
  };
}
