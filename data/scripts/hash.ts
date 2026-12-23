import { createHash } from "node:crypto";
import { type Dataset, datasetContent } from "#src/dataset.ts";

/** SHA-256 of a dataset's content, everything but its release, hex. */
export function contentHash(dataset: Omit<Dataset, "release">): string {
  return createHash("sha256").update(datasetContent(dataset)).digest("hex");
}
