import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

const HEALTH_URL = "/api/v1/health";

/** Without a provider (tests, a page rendered alone) the API counts as awake. */
const ApiAwakeContext = createContext(true);

/**
 * The free API host sleeps when idle and needs about a minute to wake. This polls /health
 * until it answers 200 and tells everything below whether the API is awake. It never hides
 * anything itself: pages that need the API wrap themselves in <WakeGate>, and the public home
 * page shows at once and waits only for its own data.
 */
export function ApiWakeProvider({
  children,
  intervalMs = 3000,
}: {
  children: ReactNode;
  intervalMs?: number;
}) {
  const [awake, setAwake] = useState(false);

  useEffect(() => {
    if (awake) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      try {
        const response = await fetch(HEALTH_URL);
        if (response.ok) {
          if (!cancelled) setAwake(true);
          return;
        }
      } catch {
        // offline, or the proxy gave up for now: try again
      }
      if (!cancelled) timer = setTimeout(check, intervalMs);
    }
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [awake, intervalMs]);

  return <ApiAwakeContext.Provider value={awake}>{children}</ApiAwakeContext.Provider>;
}

/** True once /health has answered 200 (and always true without an ApiWakeProvider). */
export function useApiAwake(): boolean {
  return useContext(ApiAwakeContext);
}

/** Says plainly that the server is waking, so the user isn't left on a page whose requests hang. */
export function WakingNotice({ inline = false }: { inline?: boolean }) {
  return (
    <div className={inline ? "wake wake--inline" : "wake"} role="status">
      <span className="wake__dot" aria-hidden="true" />
      Waking the server, this takes about a minute…
    </div>
  );
}

/** Shows the waking notice instead of its children until the API is awake. */
export function WakeGate({ children }: { children: ReactNode }) {
  return useApiAwake() ? children : <WakingNotice />;
}
