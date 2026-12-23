#!/usr/bin/env node
import { main } from "../src/main.ts";

const interrupt = new AbortController();
process.once("SIGINT", () => interrupt.abort());

process.exit(
  await main(process.argv.slice(2), { interrupt: interrupt.signal }),
);
