import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { calculateWer, formatWerReport, normalizeWords } from "../scripts/wer.mjs";

test("normalization lowercases, removes punctuation, and tokenizes on cleaned whitespace", () => {
  assert.deepEqual(normalizeWords("Besok, KITA rapat!\nPukul 10."), ["besok", "kita", "rapat", "pukul", "10"]);
  assert.deepEqual(calculateWer("Besok, KITA rapat!\nPukul 10.", "besok kita RAPAT pukul 10"), {
    S: 0,
    D: 0,
    I: 0,
    N: 5,
    WER: 0,
  });
});

test("counts substitutions against the reference word count", () => {
  assert.deepEqual(calculateWer("saya hadir rapat", "saya ikut rapat"), {
    S: 1,
    D: 0,
    I: 0,
    N: 3,
    WER: (1 / 3) * 100,
  });
});

test("counts deletions from the hypothesis", () => {
  assert.deepEqual(calculateWer("saya akan datang", "saya datang"), {
    S: 0,
    D: 1,
    I: 0,
    N: 3,
    WER: (1 / 3) * 100,
  });
});

test("counts insertions in the hypothesis", () => {
  assert.deepEqual(calculateWer("saya datang", "saya akan datang"), {
    S: 0,
    D: 0,
    I: 1,
    N: 2,
    WER: 50,
  });
});

test("reports N/A when the reference contains no words", () => {
  const result = calculateWer("...", "ada dua kata");
  assert.deepEqual(result, { S: 0, D: 0, I: 3, N: 0, WER: null });
  assert.equal(formatWerReport(result), "S: 0\nD: 0\nI: 3\nN: 0\nWER: N/A");
});

test("CLI reads UTF-8 reference and hypothesis files and prints a stable report", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "yezi-wer-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const referencePath = join(directory, "reference.txt");
  const hypothesisPath = join(directory, "hypothesis.txt");
  const referenceText = "Besok, kita bahas agenda rapat.";
  const hypothesisText = "besok kita membahas agenda rapat dan selesai.";
  writeFileSync(referencePath, referenceText, "utf8");
  writeFileSync(hypothesisPath, hypothesisText, "utf8");

  assert.equal(readFileSync(referencePath, "utf8"), referenceText);
  const scriptPath = fileURLToPath(new URL("../scripts/wer.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [scriptPath, referencePath, hypothesisPath], { encoding: "utf8" });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, "S: 1\nD: 0\nI: 2\nN: 5\nWER: 60.00%\n");
});

test("CLI reports usage for missing file paths", () => {
  const scriptPath = fileURLToPath(new URL("../scripts/wer.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [scriptPath], { encoding: "utf8" });

  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "Usage: node scripts/wer.mjs <reference.txt> <hypothesis.txt>\n");
});
