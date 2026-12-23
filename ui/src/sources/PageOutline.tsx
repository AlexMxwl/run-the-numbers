import { useEffect, useState } from "react";
import { useNarrow } from "../use-narrow.ts";
import { type Heading, contains, currentHeading, outlineIds, trail } from "./outline.ts";

/** How far below the top of the window a heading counts as reached: just under a sticky bar. */
const READING_LINE_PX = 96;

/** The heading the reader has scrolled to, kept up to date as they scroll. */
function useCurrentHeading(ids: readonly string[]): string | undefined {
  const [current, setCurrent] = useState<string>();
  const key = ids.join(" ");
  useEffect(() => {
    // A few dozen headings to measure, so measuring on every scroll is cheap.
    const update = () => {
      const tops = ids.flatMap((id) => {
        const element = document.getElementById(id);
        return element ? [[id, element.getBoundingClientRect().top] as const] : [];
      });
      setCurrent(currentHeading(tops, READING_LINE_PX));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
    // The ids, by value: a new array with the same ids needs no new listeners.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return current;
}

interface PageOutlineProps {
  readonly headings: readonly Heading[];
}

/**
 * The page's headings, to see the whole of it at once and jump to any part:
 * a sidebar beside the page, as in software documentation, or a menu at the
 * top on a phone. Its parts are always listed; a section opens to show its
 * groups while the reader is in it, and the heading being read is marked.
 */
export function PageOutline({ headings }: PageOutlineProps) {
  const narrow = useNarrow();
  const current = useCurrentHeading(outlineIds(headings));
  const [menuOpen, setMenuOpen] = useState(false);
  // The part that scrolls: the sidebar beside the page, or the list in the menu.
  const [scroller, setScroller] = useState<HTMLElement | null>(null);

  // Keep the marked heading in view in the outline, which scrolls on its own when it is long.
  useEffect(() => {
    const box = scroller;
    const link = box?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!box || !link) return;
    // Where the link sits in the sidebar's own scrolling, whatever its offset parent.
    const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop) box.scrollTop = top - 8;
    else if (top + link.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top + link.offsetHeight - box.clientHeight + 8;
  }, [current, menuOpen, scroller]);

  const list = (
    <OutlineList headings={headings} current={current} onFollow={() => setMenuOpen(false)} />
  );

  if (narrow) {
    // Where the reader is, by its last two headings: "Heating › Heat pump".
    const reading = trail(headings, current).slice(-2).join(" › ");
    return (
      <nav className="outline-menu" aria-label="On this page">
        <details open={menuOpen} onToggle={(event) => setMenuOpen(event.currentTarget.open)}>
          <summary>
            On this page
            {reading && <span className="outline-reading">: {reading}</span>}
          </summary>
          <div ref={setScroller} className="outline-scroll">
            {list}
          </div>
        </details>
      </nav>
    );
  }
  return (
    <nav ref={setScroller} className="outline-sidebar" aria-label="On this page">
      {list}
    </nav>
  );
}

interface OutlineListProps {
  readonly headings: readonly Heading[];
  readonly current: string | undefined;
  readonly onFollow: () => void;
  readonly depth?: number;
}

/** Headings and, under each, its own: a collapsible one's only while the reader is in it. */
function OutlineList({ headings, current, onFollow, depth = 0 }: OutlineListProps) {
  return (
    <ul className={depth === 0 ? "outline" : undefined}>
      {headings.map((heading) => {
        const inside = contains(heading, current);
        const open = heading.children.length > 0 && (!heading.collapsible || inside);
        return (
          <li key={heading.id} className={inside && heading.id !== current ? "reading" : undefined}>
            <OutlineLink heading={heading} current={current} onFollow={onFollow} />
            {open && (
              <OutlineList
                headings={heading.children}
                current={current}
                onFollow={onFollow}
                depth={depth + 1}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function OutlineLink({
  heading,
  current,
  onFollow,
}: {
  readonly heading: Heading;
  readonly current: string | undefined;
  readonly onFollow: () => void;
}) {
  return (
    <a
      href={`#${heading.id}`}
      aria-current={heading.id === current ? "location" : undefined}
      onClick={onFollow}
    >
      {heading.label}
    </a>
  );
}
