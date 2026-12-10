import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HEALTHCARE_DRAFT_DISCLAIMER,
  HEALTHCARE_TEAM_SYSTEM_PROMPT,
  formatHealthcareTeamMeetingMarkdown,
  parseHealthcareTeamMeetingDraft,
} from "../src/lib/meetings/healthcare-team-template";

describe("healthcare team meeting template (B1.10)", () => {
  const transcript =
    "Dr. Rina menanyakan apakah hasil lab tiroid sudah keluar. Tim sepakat menjadwalkan evaluasi ulang besok pagi. Perawat Budi akan memverifikasi kelengkapan berkas hari Jumat.";

  it("parses case conference draft with verbatim evidence and enforces clinical disclaimer", () => {
    const rawJson = JSON.stringify({
      summary: "Tim membahas kelengkapan hasil lab tiroid dan jadwal evaluasi ulang.",
      open_questions: [
        {
          question: "Apakah hasil lab tiroid sudah keluar?",
          raised_by: "Dr. Rina",
          evidence_text: "Dr. Rina menanyakan apakah hasil lab tiroid sudah keluar.",
        },
      ],
      decisions: [
        {
          decision: "Menjadwalkan evaluasi ulang besok pagi.",
          evidence_text: "Tim sepakat menjadwalkan evaluasi ulang besok pagi.",
        },
      ],
      action_items: [
        {
          task: "Memverifikasi kelengkapan berkas",
          owner: "Perawat Budi",
          due_date: "hari Jumat",
          evidence_text: "Perawat Budi akan memverifikasi kelengkapan berkas hari Jumat.",
        },
      ],
    });

    const draft = parseHealthcareTeamMeetingDraft(rawJson, transcript, "case_conference");
    assert.equal(draft.profile, "case_conference");
    assert.equal(draft.requires_clinician_review, true);
    assert.equal(draft.draft_disclaimer, HEALTHCARE_DRAFT_DISCLAIMER);
    assert.equal(draft.open_questions[0].raised_by, "Dr. Rina");
    assert.equal(draft.action_items[0].owner, "Perawat Budi");
    assert.equal(draft.action_items[0].due_date, "hari Jumat");

    const md = formatHealthcareTeamMeetingMarkdown(draft, "Konferensi Kasus Tiroid", "2026-12-10");
    assert.match(md, /BUKAN REKAM MEDIS RESMI/);
    assert.match(md, /Konferensi Kasus/);
    assert.match(md, /Bukti transkrip:/);
  });

  it("rejects fabricated evidence not present in transcript", () => {
    const badJson = JSON.stringify({
      summary: "Ringkasan.",
      open_questions: [],
      decisions: [
        {
          decision: "Diagnosis hipertiroidisme",
          evidence_text: "Pasien didiagnosis hipertiroidisme dengan dosis 50mg.",
        },
      ],
      action_items: [],
    });

    assert.throws(
      () => parseHealthcareTeamMeetingDraft(badJson, transcript, "clinical_handover"),
      /invalid_healthcare_notes_evidence/,
    );
  });

  it("system prompt explicitly forbids diagnosis, dosing/therapy, and official medical record claims", () => {
    assert.match(HEALTHCARE_TEAM_SYSTEM_PROMPT, /DILARANG menghasilkan diagnosis/i);
    assert.match(HEALTHCARE_TEAM_SYSTEM_PROMPT, /dosis\/terapi/i);
    assert.match(HEALTHCARE_TEAM_SYSTEM_PROMPT, /rekam medis resmi/i);
  });
});
