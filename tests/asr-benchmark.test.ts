import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_B16_THRESHOLDS,
  calculateCer,
  evaluateAsrBenchmark,
  evaluateGlossaryTerms,
  formatBenchmarkMarkdown,
} from "../src/lib/asr-benchmark";

describe("calculateCer", () => {
  it("computes character substitutions, deletions, insertions, and CER", () => {
    const result = calculateCer("halo dunia", "halo duna");
    assert.equal(result.S, 0);
    assert.equal(result.D, 1);
    assert.equal(result.I, 0);
    assert.equal(result.N, 10);
    assert.equal(Number(result.CER?.toFixed(2)), 10);
  });

  it("returns null CER when reference is empty", () => {
    const result = calculateCer("   ", "halo");
    assert.equal(result.N, 0);
    assert.equal(result.CER, null);
  });
});

describe("evaluateGlossaryTerms", () => {
  it("separates spoken term recall from false insertions of unspoken terms", () => {
    const glossary = ["fibroma", "fibromyalgia", "topikal", "parasetamol"];
    const result = evaluateGlossaryTerms(
      "pasien memiliki fibroma dan diberi obat topikal",
      "pasien memiliki fibromyalgia dan diberi obat",
      glossary,
    );

    assert.equal(result.referenceTermCount, 2);
    assert.equal(result.recalledTermCount, 0);
    assert.equal(result.missedTermCount, 2);
    assert.equal(result.falseInsertionCount, 1);
    assert.deepEqual(result.falseInsertions, ["fibromyalgia"]);
    assert.equal(result.termRecallPercent, 0);
  });

  it("achieves 100% recall and 0 false insertions when all spoken terms match", () => {
    const glossary = ["hipertensi", "amlodipin", "diabetes"];
    const result = evaluateGlossaryTerms(
      "pasien hipertensi rutin minum amlodipin",
      "pasien hipertensi rutin minum amlodipin",
      glossary,
    );

    assert.equal(result.referenceTermCount, 2);
    assert.equal(result.recalledTermCount, 2);
    assert.equal(result.missedTermCount, 0);
    assert.equal(result.falseInsertionCount, 0);
    assert.equal(result.termRecallPercent, 100);
  });
});

describe("evaluateAsrBenchmark", () => {
  it("passes a candidate that meets all pre-registered thresholds", () => {
    const report = evaluateAsrBenchmark(
      {
        candidateId: "qwen3-asr-0.6b-base",
        modelName: "Qwen/Qwen3-ASR-0.6B",
        license: "Apache-2.0",
        domain: "general_meeting",
        hardware: "A10G 24GB",
        peakVramMb: 3200,
        hourlyComputeUsd: 0.75,
        samples: [
          {
            id: "s1",
            audioDurationSec: 10,
            latencyMs: 1200,
            reference: "rapat proyek membahas jadwal rilis minggu depan",
            hypothesis: "rapat proyek membahas jadwal rilis minggu depan",
          },
          {
            id: "s2",
            audioDurationSec: 20,
            latencyMs: 2400,
            reference: "tim menyetujui penggunaan layanan privat tanpa api eksternal",
            hypothesis: "tim menyetujui penggunaan layanan privat tanpa api eksternal",
          },
        ],
        glossaryTerms: ["layanan privat", "fibromyalgia"],
      },
      DEFAULT_B16_THRESHOLDS.general_meeting,
    );

    assert.equal(report.status, "LULUS");
    assert.equal(report.metrics.werPercent, 0);
    assert.equal(report.metrics.cerPercent, 0);
    assert.equal(report.metrics.falseInsertionCount, 0);
    assert.equal(Number(report.metrics.rtf.toFixed(2)), 0.12);
    assert.ok(report.metrics.throughputAudioMinPerHour > 400);
    assert.ok(report.metrics.estimatedCostPerAudioHourUsd < 0.2);
  });

  it("fails a candidate that exceeds false insertion or WER thresholds", () => {
    const report = evaluateAsrBenchmark(
      {
        candidateId: "bad-checkpoint",
        modelName: "Qwen3-ASR-0.6B-checkpoint-23",
        license: "Apache-2.0",
        domain: "synthetic_medical_terms",
        hardware: "T4 16GB",
        peakVramMb: 4100,
        hourlyComputeUsd: 0.5,
        samples: [
          {
            id: "m1",
            audioDurationSec: 10,
            latencyMs: 3000,
            reference: "pasien memiliki fibroma dan terapi topikal",
            hypothesis: "pasien memiliki fibromyalgia dan terapi",
          },
        ],
        glossaryTerms: ["fibroma", "fibromyalgia", "topikal"],
      },
      DEFAULT_B16_THRESHOLDS.synthetic_medical_terms,
    );

    assert.equal(report.status, "GAGAL");
    assert.ok(report.failedChecks.includes("werPercent"));
    assert.ok(report.failedChecks.includes("termRecallPercent"));
    assert.ok(report.failedChecks.includes("falseInsertionCount"));
  });

  it("formats a markdown report without leaking raw reference or hypothesis text", () => {
    const report = evaluateAsrBenchmark(
      {
        candidateId: "qwen3-asr-0.6b-base",
        modelName: "Qwen/Qwen3-ASR-0.6B",
        license: "Apache-2.0",
        domain: "general_meeting",
        hardware: "CPU-only",
        peakVramMb: 0,
        hourlyComputeUsd: 0.2,
        samples: [
          {
            id: "s1",
            audioDurationSec: 10,
            latencyMs: 5000,
            reference: "rahasia jangan muncul di laporan",
            hypothesis: "rahasia jangan muncul di laporan",
          },
        ],
        glossaryTerms: [],
      },
      DEFAULT_B16_THRESHOLDS.general_meeting,
    );

    const md = formatBenchmarkMarkdown(report);
    assert.match(md, /Qwen\/Qwen3-ASR-0\.6B/);
    assert.match(md, /WER/);
    assert.match(md, /CER/);
    assert.doesNotMatch(md, /rahasia jangan muncul di laporan/);
  });
});
