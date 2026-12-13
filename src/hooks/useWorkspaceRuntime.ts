import { useEffect, useMemo, useSyncExternalStore } from "react";
import { EMPTY_RUNTIME, WorkspaceRuntime } from "../lib/workspace-runtime";
export function useWorkspaceRuntime(
  store: Pick<Storage, "getItem" | "setItem">,
  prefix: string,
) {
  const runtime = useMemo(() => new WorkspaceRuntime(store), [store]);
  const snapshot = useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot,
    () => EMPTY_RUNTIME,
  );
  useEffect(() => {
    const clock = window.setInterval(() => {
      if (!document.hidden) runtime.tick();
    }, 200);
    const visibility = () => {
      if (document.hidden)
        runtime.pauseOwned(
          "Paused because the browser tab is hidden. Resume when ready.",
        );
    };
    const storage = (event: StorageEvent) =>
      runtime.receiveStorage(event.key, prefix);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("storage", storage);
    return () => {
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("storage", storage);
      runtime.pauseOwned();
    };
  }, [runtime, prefix]);
  return { runtime, snapshot };
}
