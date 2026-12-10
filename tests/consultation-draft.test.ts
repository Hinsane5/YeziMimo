import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CONSULTATION_CONSENT_DISCLAIMER,
  CONSULTATION_DRAFT_DISCLAIMER,
  CONSULTATION_SYSTEM_PROMPT,
  parseConsultationDraft,
  validateConsultationConsent,
} from "../src/lib/consultations/consultation-draft";

describe("patient-clinician consultation workflow (B1.11)", () => {
  const transcript =
    "Pasien: Saya merasa pusing berputar sejak kemarin malam. Dokter: Saya akan menjadwalkan pemeriksaan lanjutan minggu depan untuk memastikan penyebabnya.";

  it("enforces recording notice, patient consent, and retention window", () => {
    assert.throws(
      () =>
        validateConsultationConsent({
          clinicianId: "doc-1",
          noticePresented: true,
          patientConsentRecorded: false,
          recordedAt: "2026-12-10T02:00:00.000Z",
          retentionDays: 30,
        }),
      /recording_consent_required/,
    );

    const valid = validateConsultationConsent({
      clinicianId: "doc-1",
      noticePresented: true,
      patientConsentRecorded: true,
      recordedAt: "2026-12-10T02:00:00.000Z",
      retentionDays: 30,
    });
    assert.equal(valid.retentionExpiresAt, "2027-01-09T02:00:00.000Z");
  });

  it("parses consultation draft with strict party attribution and clinical disclaimers", () => {
    const rawJson = JSON.stringify({
      summary: "Pasien melaporkan keluhan pusing berputar dan dokter menjadwalkan pemeriksaan lanjutan.",
      patient_statements: [
        {
          statement: "Merasa pusing berputar sejak kemarin malam.",
          evidence_text: "Pasien: Saya merasa pusing berputar sejak kemarin malam.",
        },
      ],
      clinician_explanations: [
        {
          explanation: "Menjadwalkan pemeriksaan lanjutan minggu depan.",
          evidence_text:
            "Dokter: Saya akan menjadwalkan pemeriksaan lanjutan minggu depan untuk memastikan penyebabnya.",
        },
      ],
      follow_up_items: [
        {
          item: "Pemeriksaan lanjutan",
          due_date: "minggu depan",
          evidence_text:
            "Dokter: Saya akan menjadwalkan pemeriksaan lanjutan minggu depan untuk memastikan penyebabnya.",
        },
      ],
    });

    const draft = parseConsultationDraft(rawJson, transcript);
    assert.equal(draft.requires_clinician_review, true);
    assert.equal(draft.draft_disclaimer, CONSULTATION_DRAFT_DISCLAIMER);
    assert.equal(draft.consent_disclaimer, CONSULTATION_CONSENT_DISCLAIMER);
    assert.equal(draft.patient_statements.length, 1);
    assert.equal(draft.clinician_explanations.length, 1);
    assert.equal(draft.follow_up_items[0].due_date, "minggu depan");
  });

  it("rejects fabricated diagnosis/allergy evidence not in transcript", () => {
    const badJson = JSON.stringify({
      summary: "Ringkasan.",
      patient_statements: [],
      clinician_explanations: [
        {
          explanation: "Diagnosis vertigo sentral, alergi penisilin.",
          evidence_text: "Pasien didiagnosis vertigo sentral dan alergi penisilin.",
        },
      ],
      follow_up_items: [],
    });

    assert.throws(() => parseConsultationDraft(badJson, transcript), /invalid_consultation_evidence/);
  });

  it("system prompt and migration enforce clinical boundaries and separate RLS", () => {
    assert.match(CONSULTATION_SYSTEM_PROMPT, /DILARANG menyimpulkan atau mengarang diagnosis/i);
    const sql = readFileSync("supabase/migrations/20261210010000_consultations.sql", "utf8");
    assert.match(sql, /create table if not exists public\.consultations/i);
    assert.match(sql, /alter table public\.consultations enable row level security/i);
    assert.match(sql, /auth\.uid\(\) = clinician_id/i);
  });
});
