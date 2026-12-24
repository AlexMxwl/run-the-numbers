/**
 * What a note's words can carry. A note names a source by its key in braces,
 * such as "About £7,600 for 4.5 kWp {est-solar}.", and whatever shows the
 * note puts its own mark there, such as the source's number. The key must be
 * one the value or group cites. A note links to another value or group as
 * "[battery reserve](battery.reserveFraction)": the words, then the key.
 */

/** Part of a note: some of its words, the key of a source cited at that point, or a link to a value or group. */
export type NotePart =
  | { readonly text: string }
  | { readonly source: string }
  | { readonly link: string; readonly key: string };

const MARKER = /\{([a-z0-9]+(?:-[a-z0-9]+)*)\}|\[([^[\]]+)\]\(([A-Za-z0-9.-]+)\)/g;

/** A note split at its markers, in order. */
export function noteParts(note: string): NotePart[] {
  const parts: NotePart[] = [];
  let end = 0;
  const addText = (text: string) => {
    if (text !== "") parts.push({ text });
  };
  for (const match of note.matchAll(MARKER)) {
    const [whole, source, link, key] = match;
    addText(note.slice(end, match.index));
    parts.push(source === undefined ? { link: link!, key: key! } : { source });
    end = match.index + whole.length;
  }
  addText(note.slice(end));
  return parts;
}

/** The keys of the sources a note marks, each once, in the order it first marks them. */
export function sourcesInNote(note: string): string[] {
  return [...new Set(noteParts(note).flatMap((part) => ("source" in part ? [part.source] : [])))];
}
