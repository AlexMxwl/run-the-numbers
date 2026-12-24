import { ACRONYMS } from "@rtn/data";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Subscripted } from "../Glossed.tsx";
import { definition } from "./definition.ts";

/** How long the tip stays once the pointer leaves, so it can be moved onto the tip to read it. */
const LINGER_MS = 150;
/** Space between the acronym and its tip, and between the tip and the window's edges. */
const GAP_PX = 6;

const acronymAt = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>("abbr[data-acronym]") : null;

/**
 * What an acronym stands for, shown beside it while the pointer is over it,
 * or when it is tapped. One tip serves the whole site: it listens for any
 * acronym that Glossed marked. The glossary lists the same definitions for
 * anyone not using a pointer.
 */
export function AcronymTip() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let leaving: number | undefined;
    const show = (element: HTMLElement | null) => {
      window.clearTimeout(leaving);
      setTarget(element);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const element = acronymAt(event.target);
      if (element) return show(element);
      window.clearTimeout(leaving);
      if (!tip.current?.contains(event.target as Node))
        leaving = window.setTimeout(() => setTarget(null), LINGER_MS);
    };
    // A tap on a link or button does what that does, so it does not open the tip as well.
    const tap = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || tip.current?.contains(event.target as Node)) return;
      const element = acronymAt(event.target);
      show(element?.closest("a, button, summary") ? null : element);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") show(null);
    };
    const hide = () => show(null);
    // A finger leaves the page each time it lifts, which must not close the tip it just opened.
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== "touch") hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerup", tap);
    document.addEventListener("keydown", escape);
    // Any part of the page can scroll, and a scroll does not bubble, so catch it on the way down.
    document.addEventListener("scroll", hide, { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.clearTimeout(leaving);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerup", tap);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", hide, { capture: true });
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  // Under the acronym, or above it where there is no room below, and always inside the window.
  useLayoutEffect(() => {
    const box = tip.current;
    if (!box || !target) return;
    const word = target.getBoundingClientRect();
    const { width, height } = box.getBoundingClientRect();
    const below = word.bottom + GAP_PX;
    const fits = below + height + GAP_PX <= window.innerHeight;
    box.style.top = `${fits ? below : Math.max(GAP_PX, word.top - GAP_PX - height)}px`;
    const furthest = document.documentElement.clientWidth - width - GAP_PX;
    box.style.left = `${Math.max(GAP_PX, Math.min(word.left, furthest))}px`;
  }, [target]);

  const key = target?.dataset["acronym"];
  const acronym = key === undefined ? undefined : ACRONYMS[key];
  if (!target?.isConnected || !acronym) return null;
  const { meaning, explanation } = definition(acronym);
  return (
    <div ref={tip} role="tooltip" className="acronym-tip">
      <strong>
        <Subscripted text={meaning} />
      </strong>
      {explanation && (
        <p>
          <Subscripted text={explanation} />
        </p>
      )}
    </div>
  );
}
