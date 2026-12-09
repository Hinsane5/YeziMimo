import { calculateWer, normalizeWords } from "../../scripts/wer.mjs";

export type BenchmarkDomain = "general_meeting" | "synthetic_medical_terms";

export interface AsrBenchmarkThresholds {
  maxWerPercent: number;
  maxCerPercent: number;
  minTermRecallPercent: number;
  maxFalseInsertions: number;
  maxRtf: number;
  maxPeakVramMb: number;
}

export const DEFAULT_B16_THRESHOLDS: Record<BenchmarkDomain, AsrBenchmarkThresholds> = {
  general_meeting: {
    maxWerPercent: 15,
    maxCerPercent: 8,
    minTermRecallPercent: 85,
    maxFalseInsertions: 0,
    maxRtf: 0.5,
    maxPeakVramMb: 12000,
  },
  synthetic_medical_terms: {
    maxWerPercent: 12,
    maxCerPercent: 6,
    minTermRecallPercent: 85,
    maxFalseInsertions: 0,
    maxRtf: 0.5,
    maxPeakVramMb: 12000,
  },
};

export interface AsrBenchmarkSample {
  id: string;
  audioDurationSec: number;
  latencyMs: number;
  reference: string;
  hypothesis: string;
}

export interface AsrBenchmarkInput {
  candidateId: string;
  modelName: string;
  license: string;
  domain: BenchmarkDomain;
  hardware: string;
  peakVramMb: number;
  hourlyComputeUsd: number;
  samples: AsrBenchmarkSample[];
  glossaryTerms: string[];
}

export interface CerResult {
  S: number;
  D: number;
  I: number;
  N: number;
  CER: number | null;
}

export interface GlossaryEvaluationResult {
  referenceTermCount: number;
  recalledTermCount: number;
  missedTermCount: number;
  falseInsertionCount: number;
  falseInsertions: string[];
  termRecallPercent: number | null;
}

export interface AsrBenchmarkMetrics {
  sampleCount: number;
  totalAudioDurationSec: number;
  totalLatencyMs: number;
  wordSubstitutions: number;
  wordDeletions: number;
  wordInsertions: number;
  referenceWordCount: number;
  werPercent: number | null;
  charSubstitutions: number;
  charDeletions: number;
  charInsertions: number;
  referenceCharCount: number;
  cerPercent: number | null;
  referenceTermCount: number;
  recalledTermCount: number;
  missedTermCount: number;
  termRecallPercent: number | null;
  falseInsertionCount: number;
  rtf: number;
  throughputAudioMinPerHour: number;
  peakVramMb: number;
  estimatedCostPerAudioHourUsd: number;
}

export interface AsrBenchmarkReport {
  candidateId: string;
  modelName: string;
  license: string;
  domain: BenchmarkDomain;
  hardware: string;
  status: "LULUS" | "GAGAL";
  failedChecks: string[];
  thresholds: AsrBenchmarkThresholds;
  metrics: AsrBenchmarkMetrics;
}

function normalizeChars(text: string): string[] {
  return normalizeWords(text).join(" ").split("");
}

export function calculateCer(referenceText: string, hypothesisText: string): CerResult {
  const reference = normalizeChars(referenceText);
  const hypothesis = normalizeChars(hypothesisText);
  const rows = reference.length + 1;
  const columns = hypothesis.length + 1;
  const costs = Array.from({ length: rows }, () => Array<number>(columns).fill(0));
  const steps = Array.from({ length: rows }, () =>
    Array<"match" | "substitution" | "deletion" | "insertion" | null>(columns).fill(null),
  );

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
      const diagCost = costs[i - 1][j - 1] + (isMatch ? 0 : 1);
      const delCost = costs[i - 1][j] + 1;
      const insCost = costs[i][j - 1] + 1;

      if (diagCost <= delCost && diagCost <= insCost) {
        costs[i][j] = diagCost;
        steps[i][j] = isMatch ? "match" : "substitution";
      } else if (delCost <= insCost) {
        costs[i][j] = delCost;
        steps[i][j] = "deletion";
      } else {
        costs[i][j] = insCost;
        steps[i][j] = "insertion";
      }
    }
  }

  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  let i = reference.length;
  let j = hypothesis.length;

  while (i > 0 || j > 0) {
    const op = steps[i][j];
    if (op === "match") {
      i -= 1;
      j -= 1;
    } else if (op === "substitution") {
      substitutions += 1;
      i -= 1;
      j -= 1;
    } else if (op === "deletion") {
      deletions += 1;
      i -= 1;
    } else if (op === "insertion") {
      insertions += 1;
      j -= 1;
    } else {
      throw new Error("Internal error while aligning characters.");
    }
  }

  const N = reference.length;
  const errors = substitutions + deletions + insertions;
  return {
    S: substitutions,
    D: deletions,
    I: insertions,
    N,
    CER: N === 0 ? null : (errors / N) * 100,
  };
}

function countPhraseOccurrences(words: string[], phraseWords: string[]): number {
  if (phraseWords.length === 0 || words.length < phraseWords.length) {
    return 0;
  }
  let count = 0;
  for (let i = 0; i <= words.length - phraseWords.length; i += 1) {
    let matched = true;
    for (let k = 0; k < phraseWords.length; k += 1) {
      if (words[i + k] !== phraseWords[k]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      count += 1;
    }
  }
  return count;
}

export function evaluateGlossaryTerms(
  referenceText: string,
  hypothesisText: string,
  glossaryTerms: string[],
): GlossaryEvaluationResult {
  const refWords = normalizeWords(referenceText);
  const hypWords = normalizeWords(hypothesisText);

  let referenceTermCount = 0;
  let recalledTermCount = 0;
  let falseInsertionCount = 0;
  const falseInsertions: string[] = [];

  for (const rawTerm of glossaryTerms) {
    const termWords = normalizeWords(rawTerm);
    if (termWords.length === 0) continue;

    const refCount = countPhraseOccurrences(refWords, termWords);
    const hypCount = countPhraseOccurrences(hypWords, termWords);

    if (refCount > 0) {
      referenceTermCount += refCount;
      recalledTermCount += Math.min(refCount, hypCount);
    }
    if (hypCount > refCount) {
      const extra = hypCount - refCount;
      falseInsertionCount += extra;
      falseInsertions.push(rawTerm);
    }
  }

  return {
    referenceTermCount,
    recalledTermCount,
    missedTermCount: referenceTermCount - recalledTermCount,
    falseInsertionCount,
    falseInsertions,
    termRecallPercent:
      referenceTermCount === 0 ? null : (recalledTermCount / referenceTermCount) * 100,
  };
}

export function evaluateAsrBenchmark(
  input: AsrBenchmarkInput,
  thresholds: AsrBenchmarkThresholds,
): AsrBenchmarkReport {
  let wordS = 0;
  let wordD = 0;
  let wordI = 0;
  let wordN = 0;
  let charS = 0;
  let charD = 0;
  let charI = 0;
  let charN = 0;
  let refTerms = 0;
  let recalledTerms = 0;
  let falseInsertions = 0;
  let totalAudioDurationSec = 0;
  let totalLatencyMs = 0;

  for (const sample of input.samples) {
    const wer = calculateWer(sample.reference, sample.hypothesis);
    wordS += wer.S;
    wordD += wer.D;
    wordI += wer.I;
    wordN += wer.N;

    const cer = calculateCer(sample.reference, sample.hypothesis);
    charS += cer.S;
    charD += cer.D;
    charI += cer.I;
    charN += cer.N;

    const terms = evaluateGlossaryTerms(sample.reference, sample.hypothesis, input.glossaryTerms);
    refTerms += terms.referenceTermCount;
    recalledTerms += terms.recalledTermCount;
    falseInsertions += terms.falseInsertionCount;

    totalAudioDurationSec += sample.audioDurationSec;
    totalLatencyMs += sample.latencyMs;
  }

  const werPercent = wordN === 0 ? null : ((wordS + wordD + wordI) / wordN) * 100;
  const cerPercent = charN === 0 ? null : ((charS + charD + charI) / charN) * 100;
  const termRecallPercent = refTerms === 0 ? null : (recalledTerms / refTerms) * 100;
  const totalLatencySec = totalLatencyMs / 1000;
  const rtf = totalAudioDurationSec > 0 ? totalLatencySec / totalAudioDurationSec : Number.POSITIVE_INFINITY;
  const throughputAudioMinPerHour =
    totalLatencySec > 0 ? (totalAudioDurationSec / 60) * (3600 / totalLatencySec) : 0;
  const estimatedCostPerAudioHourUsd =
    Number.isFinite(rtf) ? input.hourlyComputeUsd * rtf : Number.POSITIVE_INFINITY;

  const failedChecks: string[] = [];
  if (werPercent !== null && werPercent > thresholds.maxWerPercent) {
    failedChecks.push("werPercent");
  }
  if (cerPercent !== null && cerPercent > thresholds.maxCerPercent) {
    failedChecks.push("cerPercent");
  }
  if (termRecallPercent !== null && termRecallPercent < thresholds.minTermRecallPercent) {
    failedChecks.push("termRecallPercent");
  }
  if (falseInsertions > thresholds.maxFalseInsertions) {
    failedChecks.push("falseInsertionCount");
  }
  if (rtf > thresholds.maxRtf) {
    failedChecks.push("rtf");
  }
  if (input.peakVramMb > thresholds.maxPeakVramMb) {
    failedChecks.push("peakVramMb");
  }

  return {
    candidateId: input.candidateId,
    modelName: input.modelName,
    license: input.license,
    domain: input.domain,
    hardware: input.hardware,
    status: failedChecks.length === 0 ? "LULUS" : "GAGAL",
    failedChecks,
    thresholds,
    metrics: {
      sampleCount: input.samples.length,
      totalAudioDurationSec,
      totalLatencyMs,
      wordSubstitutions: wordS,
      wordDeletions: wordD,
      wordInsertions: wordI,
      referenceWordCount: wordN,
      werPercent,
      charSubstitutions: charS,
      charDeletions: charD,
      charInsertions: charI,
      referenceCharCount: charN,
      cerPercent,
      referenceTermCount: refTerms,
      recalledTermCount: recalledTerms,
      missedTermCount: refTerms - recalledTerms,
      termRecallPercent,
      falseInsertionCount: falseInsertions,
      rtf,
      throughputAudioMinPerHour,
      peakVramMb: input.peakVramMb,
      estimatedCostPerAudioHourUsd,
    },
  };
}

function fmtPercent(value: number | null): string {
  return value === null ? "N/A" : `${value.toFixed(2)}%`;
}

export function formatBenchmarkMarkdown(report: AsrBenchmarkReport): string {
  const m = report.metrics;
  const t = report.thresholds;
  return [
    `## Hasil Benchmark ASR: ${report.modelName} (\`${report.candidateId}\`)`,
    "",
    `- **Status:** ${report.status}${report.failedChecks.length > 0 ? ` (gagal: ${report.failedChecks.join(", ")})` : ""}`,
    `- **Lisensi:** ${report.license}`,
    `- **Domain:** ${report.domain}`,
    `- **Hardware:** ${report.hardware}`,
    `- **Jumlah sampel:** ${m.sampleCount} (total audio ${m.totalAudioDurationSec.toFixed(1)} dtk)`,
    "",
    "| Metrik | Nilai | Ambang |",
    "| --- | ---: | ---: |",
    `| WER (S=${m.wordSubstitutions}, D=${m.wordDeletions}, I=${m.wordInsertions}, N=${m.referenceWordCount}) | ${fmtPercent(m.werPercent)} | <= ${t.maxWerPercent}% |`,
    `| CER (S=${m.charSubstitutions}, D=${m.charDeletions}, I=${m.charInsertions}, N=${m.referenceCharCount}) | ${fmtPercent(m.cerPercent)} | <= ${t.maxCerPercent}% |`,
    `| Recall istilah (${m.recalledTermCount}/${m.referenceTermCount}) | ${fmtPercent(m.termRecallPercent)} | >= ${t.minTermRecallPercent}% |`,
    `| False insertion istilah | ${m.falseInsertionCount} | <= ${t.maxFalseInsertions} |`,
    `| Real-Time Factor (RTF) | ${m.rtf.toFixed(3)} | <= ${t.maxRtf} |`,
    `| Throughput (menit audio/jam) | ${m.throughputAudioMinPerHour.toFixed(1)} | — |`,
    `| Peak VRAM (MB) | ${m.peakVramMb} | <= ${t.maxPeakVramMb} |`,
    `| Estimasi biaya compute / jam audio | $${m.estimatedCostPerAudioHourUsd.toFixed(4)} | — |`,
  ].join("\n");
}
