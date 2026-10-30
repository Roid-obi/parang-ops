import { useEffect, useState } from "react";
import { subscribeInFlight } from "../api/responseCache";

/**
 * A thin animated bar across the top of the screen while any API request
 * is on the network. Pages keep their current data on screen while they
 * refresh in the background, so this is the only cue that something is
 * still loading. Waits 150ms before appearing so instant (cached)
 * responses never flash it.
 */
export default function NetworkActivityBar() {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeInFlight((count) => {
      clearTimeout(timer);
      if (count > 0) timer = setTimeout(() => setBusy(true), 150);
      else setBusy(false);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  if (!busy) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-accent-primary/20">
      <div className="h-full w-1/3 bg-accent-primary animate-[shimmer_1.2s_ease-in-out_infinite]" />
    </div>
  );
}
