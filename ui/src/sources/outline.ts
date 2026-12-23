/**
 * The sources page's outline, for its sidebar: the page's main sections and
 * the headings in each, and which heading the reader has scrolled to.
 */
import type { Group } from "@rtn/data";
import { type Section, sectionAnchor } from "./sections.ts";
import { keyAnchor } from "./sources.ts";

export interface Heading {
  /** The id of the element the heading links to. */
  readonly id: string;
  readonly label: string;
  readonly children: readonly Heading[];
  /** Shows its children only while the reader is somewhere in it. */
  readonly collapsible?: boolean;
}

/** The id of an area's heading among the assumptions. */
export const areaAnchor = (area: string): string =>
  `assumptions-${area
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/**
 * The page's parts in order: the values, by the home page's sections and
 * then group, the assumptions by area, and the sources.
 */
export function outline(
  sections: readonly Section<Group>[],
  areas: readonly string[],
  counts: { readonly values: number; readonly assumptions: number; readonly sources: number },
): Heading[] {
  return [
    {
      id: "values",
      label: `Default Values (${counts.values})`,
      children: sections.map((section) => ({
        id: sectionAnchor(section.title),
        label: section.title,
        collapsible: true,
        children: section.items.map((group) => ({
          id: keyAnchor(group.key),
          label: group.title,
          children: [],
        })),
      })),
    },
    {
      id: "assumptions",
      label: `Assumptions (${counts.assumptions})`,
      children: areas.map((area) => ({ id: areaAnchor(area), label: area, children: [] })),
    },
    { id: "sources", label: `Sources (${counts.sources})`, children: [] },
  ];
}

/** Every id in the outline, sections before the headings in them, in page order. */
export function outlineIds(headings: readonly Heading[]): string[] {
  return headings.flatMap((heading) => [heading.id, ...outlineIds(heading.children)]);
}

/**
 * The heading the reader is at: the last whose top has scrolled up past the
 * line `offset` pixels below the top of the window, given each heading's
 * distance from the top, in page order. None while above the first.
 */
export function currentHeading(
  tops: readonly (readonly [id: string, top: number])[],
  offset: number,
): string | undefined {
  let current: string | undefined;
  for (const [id, top] of tops) {
    if (top > offset) break;
    current = id;
  }
  return current;
}

/** Whether a heading is this one or comes somewhere under it. */
export function contains(heading: Heading, id: string | undefined): boolean {
  return heading.id === id || heading.children.some((child) => contains(child, id));
}

/** The labels from the top of the outline down to a heading, or none when it is not in it. */
export function trail(headings: readonly Heading[], id: string | undefined): string[] {
  for (const heading of headings) {
    if (heading.id === id) return [heading.label];
    const below = trail(heading.children, id);
    if (below.length > 0) return [heading.label, ...below];
  }
  return [];
}
