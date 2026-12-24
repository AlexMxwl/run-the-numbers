import { type Version, compareVersions } from "@rtn/data";

export interface ReleaseChoice {
  readonly version: Version;
  readonly label: string;
}

/**
 * The releases a list offers, newest first. The current and chosen ones are
 * there even before, or without, the list of those published.
 */
export function releaseChoices(
  current: Version,
  asked: Version,
  published: readonly Version[],
): ReleaseChoice[] {
  return [...new Set([current, asked, ...published])]
    .sort((a, b) => compareVersions(b, a))
    .map((version) => ({
      version,
      label: version === current ? `${version} (current)` : version,
    }));
}
