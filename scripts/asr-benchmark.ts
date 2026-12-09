#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type AsrBenchmarkInput,
  DEFAULT_B16_THRESHOLDS,
  evaluateAsrBenchmark,
  formatBenchmarkMarkdown,
} from "../src/lib/asr-benchmark";

function runCli(args: string[]): number {
  if (args.length < 1 || args.length > 2) {
    process.stderr.write(
      "Usage: node --import tsx scripts/asr-benchmark.ts <benchmark-input.json> [--json]\n",
    );
    return 2;
  }

  const inputPath = args[0];
  const outputJson = args[1] === "--json";

  try {
    const raw = readFileSync(inputPath, "utf8");
    const parsed = JSON.parse(raw) as AsrBenchmarkInput;
    const thresholds = DEFAULT_B16_THRESHOLDS[parsed.domain];
    if (!thresholds) {
      throw new Error(`Unsupported benchmark domain: ${String(parsed.domain)}`);
    }
    const report = evaluateAsrBenchmark(parsed, thresholds);
    if (outputJson) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatBenchmarkMarkdown(report)}\n`);
    }
    return report.status === "LULUS" ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`ASR benchmark error: ${message}\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli(process.argv.slice(2));
}
