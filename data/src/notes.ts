/**
 * Notes that say where in their words each source belongs. A note names a
 * source by its key in braces, such as "About £7,600 for 4.5 kWp
 * {est-solar}.", and whatever shows the note puts its own mark there, such
 * as the source's number. The key must be one the value or group cites.
 */

/** Part of a note: some of its words, or the key of a source cited at that point. */
export type NotePart = { readonly text: string } | { readonly source: string };

const MARKER = /\{([a-z0-9]+(?:-[a-z0-9]+)*)\}/;

/** A note split at its source markers, in order. */
export function noteParts(note: string): NotePart[] {
  // Splitting on a pattern with a group keeps the keys, as every second item.
  return note
    .split(MARKER)
    .map((part, i): NotePart => (i % 2 === 1 ? { source: part } : { text: part }))
    .filter((part) => !("text" in part) || part.text !== "");
}

/** The keys of the sources a note marks, each once, in the order it first marks them. */
export function sourcesInNote(note: string): string[] {
  return [...new Set(noteParts(note).flatMap((part) => ("source" in part ? [part.source] : [])))];
}
