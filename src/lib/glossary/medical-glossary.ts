export type GlossaryEntry = {
  id: string;
  ownerId: string;
  canonicalTerm: string;
  aliases: string[];
  category: string;
  specialty: string;
  language: string;
  version: string;
  source: string;
  reviewedBy: string | null;
};

export type TermCandidateReason = "alias" | "fuzzy";
export type TermCandidateStatus = "pending" | "approved" | "rejected";

export type TermCandidate = {
  id: string;
  entryId: string;
  matchedText: string;
  suggestedTerm: string;
  startIndex: number;
  endIndex: number;
  reason: TermCandidateReason;
  status: TermCandidateStatus;
};

export type TermReviewAuditEntry = {
  candidateId: string;
  entryId: string;
  matchedText: string;
  suggestedTerm: string;
  decision: "approved" | "rejected";
};

export function validateGlossaryEntry(input: Partial<GlossaryEntry>): GlossaryEntry {
  const ownerId = input.ownerId?.trim() ?? "";
  const canonicalTerm = input.canonicalTerm?.trim() ?? "";
  const specialty = input.specialty?.trim() ?? "";
  const language = input.language?.trim() || "id";
  const version = input.version?.trim() || "1.0";
  const source = input.source?.trim() ?? "";
  const category = input.category?.trim() || "umum";

  if (!ownerId || !canonicalTerm || !specialty || !source) {
    throw new Error("invalid_glossary_entry");
  }

  const aliases = Array.from(
    new Set(
      (input.aliases ?? [])
        .map((a) => a.trim())
        .filter((a) => a.length > 0 && a.toLowerCase() !== canonicalTerm.toLowerCase()),
    ),
  );

  return {
    id: input.id?.trim() || crypto.randomUUID(),
    ownerId,
    canonicalTerm,
    aliases,
    category,
    specialty,
    language,
    version,
    source,
    reviewedBy: input.reviewedBy?.trim() || null,
  };
}

function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) dp[i][0] = i;
  for (let j = 0; j < cols; j += 1) dp[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

/**
 * Scan rawTranscript for heard alias or close phonetic matches from owner-scoped
 * glossary entries. Never inserts terms that do not correspond to a heard span.
 */
export function findGlossaryCandidates(
  rawTranscript: string,
  entries: GlossaryEntry[],
  ownerId: string,
): TermCandidate[] {
  const scopedEntries = entries.filter((e) => e.ownerId === ownerId);
  if (!rawTranscript.trim() || scopedEntries.length === 0) return [];

  const candidates: TermCandidate[] = [];
  const tokenRegex = /\p{L}[\p{L}\p{N}-]*/gu;
  let match: RegExpExecArray | null = tokenRegex.exec(rawTranscript);

  while (match !== null) {
    const token = match[0];
    const tokenLower = token.toLowerCase();
    const startIndex = match.index;
    const endIndex = startIndex + token.length;

    for (const entry of scopedEntries) {
      const canonicalLower = entry.canonicalTerm.toLowerCase();
      if (tokenLower === canonicalLower) {
        continue;
      }

      const aliasMatch = entry.aliases.some((alias) => alias.toLowerCase() === tokenLower);
      if (aliasMatch) {
        candidates.push({
          id: `${entry.id}:${startIndex}:${endIndex}`,
          entryId: entry.id,
          matchedText: token,
          suggestedTerm: entry.canonicalTerm,
          startIndex,
          endIndex,
          reason: "alias",
          status: "pending",
        });
        break;
      }

      if (
        !entry.canonicalTerm.includes(" ") &&
        tokenLower.length >= 6 &&
        canonicalLower.length >= 6 &&
        Math.abs(tokenLower.length - canonicalLower.length) <= 2 &&
        levenshtein(tokenLower, canonicalLower) <= 2
      ) {
        candidates.push({
          id: `${entry.id}:${startIndex}:${endIndex}`,
          entryId: entry.id,
          matchedText: token,
          suggestedTerm: entry.canonicalTerm,
          startIndex,
          endIndex,
          reason: "fuzzy",
          status: "pending",
        });
        break;
      }
    }

    match = tokenRegex.exec(rawTranscript);
  }

  return candidates;
}

/**
 * Apply ONLY user-approved candidates to produce a separate revised transcript
 * and review audit trail. rawTranscript is never mutated.
 */
export function applyReviewedCandidates(
  rawTranscript: string,
  candidates: TermCandidate[],
): {
  rawTranscript: string;
  revisedTranscript: string;
  reviewLog: TermReviewAuditEntry[];
} {
  const reviewLog: TermReviewAuditEntry[] = candidates
    .filter((c): c is TermCandidate & { status: "approved" | "rejected" } =>
      c.status === "approved" || c.status === "rejected",
    )
    .map((c) => ({
      candidateId: c.id,
      entryId: c.entryId,
      matchedText: c.matchedText,
      suggestedTerm: c.suggestedTerm,
      decision: c.status,
    }));

  const approved = candidates
    .filter((c) => c.status === "approved")
    .sort((a, b) => b.startIndex - a.startIndex);

  let revised = rawTranscript;
  let lastAppliedStart = Number.POSITIVE_INFINITY;

  for (const c of approved) {
    if (c.endIndex > lastAppliedStart) continue;
    if (revised.slice(c.startIndex, c.endIndex) !== c.matchedText) continue;
    revised = revised.slice(0, c.startIndex) + c.suggestedTerm + revised.slice(c.endIndex);
    lastAppliedStart = c.startIndex;
  }

  return {
    rawTranscript,
    revisedTranscript: revised,
    reviewLog,
  };
}
