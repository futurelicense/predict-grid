export const SESSION_KEY = "predict-grid:workspace-session:v1";
export type WorkspaceSession = { name: string; email: string };
export function readSession(): WorkspaceSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    return value &&
      typeof value.name === "string" &&
      value.name.trim() &&
      typeof value.email === "string" &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)
      ? { name: value.name, email: value.email }
      : null;
  } catch {
    return null;
  }
}
