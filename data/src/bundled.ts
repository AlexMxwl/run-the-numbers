/**
 * The dataset that ships with the app: the files in data/values put
 * together and checked. @rtn/api reads the defaults from it, or from a
 * dataset fetched in the same format.
 */
import { parseDataset } from "./dataset.ts";
import { DATASET_FILES } from "./files.ts";

export const BUNDLED_DATASET = parseDataset(DATASET_FILES);
