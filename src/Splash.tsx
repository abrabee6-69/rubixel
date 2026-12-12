import { useEffect, useRef, useState } from "react";
import { LogoMark } from "./Logo";

const HOLD_MS = 2100;
const FADE_MS = 500;

export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = reduce ? 600 : HOLD_MS;
    const fade = reduce ? 150 : FADE_MS;
    const leaveTimer = window.setTimeout(() => setLeaving(true), hold);
    const doneTimer = window.setTimeout(() => done.current(), hold + fade);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  return (
    <div
      className={`splash${leaving ? " leaving" : ""}`}
      role="status"
      aria-label="Rubixel is loading"
    >
      <div className="splash-glow" />

      <div className="splash-mark">
        <span className="splash-ring" />
        <LogoMark size={92} />
      </div>

      <div className="splash-word" aria-hidden="true">
        Rubi<span className="brand-x">x</span>el
      </div>

      <p className="splash-tag">Watch · Shop · Learn</p>

      <div className="splash-bar">
        <i />
      </div>
    </div>
  );
}
