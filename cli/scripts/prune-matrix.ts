import { selectionMatrix } from "../src/prune/selection-matrix.ts";

// One line of JSON, which the CI job feeds to `strategy.matrix`.
process.stdout.write(
  `${JSON.stringify(selectionMatrix.map((selection) => JSON.stringify(selection)))}\n`,
);
