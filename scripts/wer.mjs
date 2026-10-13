#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function normalizeWords(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/\p{P}/gu, " ")
    .split(/\s+/u)
    .filter(Boolean);
}

export function calculateWer(referenceText, hypothesisText) {
  const reference = normalizeWords(referenceText);
  const hypothesis = normalizeWords(hypothesisText);
  const rows = reference.length + 1;
  const columns = hypothesis.length + 1;
  const costs = Array.from({ length: rows }, () => Array(columns).fill(0));
  const steps = Array.from({ length: rows }, () => Array(columns).fill(null));

  for (let i = 1; i < rows; i += 1) {
    costs[i][0] = i;
    steps[i][0] = "deletion";
  }

  for (let j = 1; j < columns; j += 1) {
    costs[0][j] = j;
    steps[0][j] = "insertion";
  }

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      const isMatch = reference[i - 1] === hypothesis[j - 1];
      const candidates = isMatch
        ? [{ operation: "match", cost: costs[i - 1][j - 1] }]
        : [{ operation: "substitution", cost: costs[i - 1][j - 1] + 1 }];

      // Keep ties deterministic: match/substitution, then deletion, then insertion.
      candidates.push(
        { operation: "deletion", cost: costs[i - 1][j] + 1 },
        { operation: "insertion", cost: costs[i][j - 1] + 1 },
      );

      let best = candidates[0];
      for (const candidate of candidates.slice(1)) {
        if (candidate.cost < best.cost) best = candidate;
      }

      costs[i][j] = best.cost;
      steps[i][j] = best.operation;
    }
  }

  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  let i = reference.length;
  let j = hypothesis.length;

  while (i > 0 || j > 0) {
    const operation = steps[i][j];
    if (operation === "match") {
      i -= 1;
      j -= 1;
    } else if (operation === "substitution") {
      substitutions += 1;
      i -= 1;
      j -= 1;
    } else if (operation === "deletion") {
      deletions += 1;
      i -= 1;
    } else if (operation === "insertion") {
      insertions += 1;
      j -= 1;
    } else {
      throw new Error("Internal error while aligning words.");
    }
  }

  const N = reference.length;
  const errors = substitutions + deletions + insertions;

  return {
    S: substitutions,
    D: deletions,
    I: insertions,
    N,
    WER: N === 0 ? null : (errors / N) * 100,
  };
}

export function formatWerReport(result) {
  const wer = result.WER === null ? "N/A" : `${result.WER.toFixed(2)}%`;
  return [`S: ${result.S}`, `D: ${result.D}`, `I: ${result.I}`, `N: ${result.N}`, `WER: ${wer}`].join("\n");
}

function runCli(args) {
  if (args.length !== 2) {
    process.stderr.write("Usage: node scripts/wer.mjs <reference.txt> <hypothesis.txt>\n");
    return 2;
  }

  try {
    const referenceText = readFileSync(args[0], "utf8");
    const hypothesisText = readFileSync(args[1], "utf8");
    process.stdout.write(`${formatWerReport(calculateWer(referenceText, hypothesisText))}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`WER input error: ${message}\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli(process.argv.slice(2));
}
