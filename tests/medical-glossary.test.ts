import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  applyReviewedCandidates,
  findGlossaryCandidates,
  validateGlossaryEntry,
} from "../src/lib/glossary/medical-glossary";

describe("medical glossary and candidate review (B1.9)", () => {
  it("validates scoped glossary entries and isolates entries by ownerId", () => {
    const ownerEntry = validateGlossaryEntry({
      id: "term-1",
      ownerId: "user-a",
      canonicalTerm: "Vertigo",
      aliases: ["pusing berputar"],
      specialty: "neurologi",
      language: "id",
      version: "1.0",
      source: "ICD-10 ID",
    });
    const otherOwnerEntry = validateGlossaryEntry({
      id: "term-2",
      ownerId: "user-b",
      canonicalTerm: "brakhial",
      aliases: ["brachiel"],
      specialty: "bedah",
      language: "id",
      version: "1.0",
      source: "Kamus Bedah",
    });

    const candidates = findGlossaryCandidates(
      "Fartigo dan sinus brachiel ditemukan pada pasien.",
      [ownerEntry, otherOwnerEntry],
      "user-a",
    );

    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].matchedText, "Fartigo");
    assert.equal(candidates[0].suggestedTerm, "Vertigo");
    assert.equal(candidates[0].reason, "fuzzy");
  });

  it("never inserts unspoken glossary terms (zero false insertion)", () => {
    const entries = [
      validateGlossaryEntry({
        id: "term-3",
        ownerId: "user-a",
        canonicalTerm: "fibromyalgia",
        aliases: [],
        specialty: "reumatologi",
        language: "id",
        version: "1.0",
        source: "Kamus Reumatologi",
      }),
    ];

    const raw = "Rapat membahas jadwal kontrol rutin minggu depan.";
    const candidates = findGlossaryCandidates(raw, entries, "user-a");
    assert.equal(candidates.length, 0);
  });

  it("keeps rawTranscript immutable and records approved/rejected decisions in reviewLog", () => {
    const entries = [
      validateGlossaryEntry({
        id: "term-1",
        ownerId: "user-a",
        canonicalTerm: "Vertigo",
        aliases: [],
        specialty: "neurologi",
        language: "id",
        version: "1.0",
        source: "ICD-10 ID",
      }),
      validateGlossaryEntry({
        id: "term-2",
        ownerId: "user-a",
        canonicalTerm: "brakhial",
        aliases: ["brachiel"],
        specialty: "bedah",
        language: "id",
        version: "1.0",
        source: "Kamus Bedah",
      }),
    ];

    const raw = "Fartigo dan sinus brachiel perlu diperiksa.";
    const found = findGlossaryCandidates(raw, entries, "user-a");
    assert.equal(found.length, 2);

    const reviewed = found.map((c) => ({
      ...c,
      status: c.suggestedTerm === "Vertigo" ? ("approved" as const) : ("rejected" as const),
    }));

    const result = applyReviewedCandidates(raw, reviewed);
    assert.equal(result.rawTranscript, raw);
    assert.equal(result.revisedTranscript, "Vertigo dan sinus brachiel perlu diperiksa.");
    assert.equal(result.reviewLog.length, 2);
    assert.equal(result.reviewLog[0].decision, "approved");
    assert.equal(result.reviewLog[1].decision, "rejected");
  });

  it("migration enables RLS on medical_glossary_terms and transcript_term_reviews", () => {
    const sql = readFileSync("supabase/migrations/20261210000000_medical_glossary.sql", "utf8");
    assert.match(sql, /alter table public\.medical_glossary_terms enable row level security/i);
    assert.match(sql, /alter table public\.transcript_term_reviews enable row level security/i);
    assert.match(sql, /auth\.uid\(\) = owner_id/i);
  });
});
