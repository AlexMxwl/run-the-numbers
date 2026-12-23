/**
 * The dataset that ships with the app: the files in data/values put
 * together and checked. Every default in the other packages is read from it.
 */
import { parseDataset } from "./dataset.ts";
import { DATASET_FILES } from "./files.ts";
import { readDataset } from "./reader.ts";

export const BUNDLED_DATASET = parseDataset(DATASET_FILES);

/** Read the bundled dataset's values by key, such as data.number("solar.peakKW"). */
export const data = readDataset(BUNDLED_DATASET);
