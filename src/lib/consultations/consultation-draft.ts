export type ConsultationConsentRecord = {
  clinicianId: string;
  noticePresented: boolean;
  patientConsentRecorded: boolean;
  recordedAt: string;
  retentionDays: number;
};

export type PatientStatement = {
  statement: string;
  evidence_text: string;
};

export type ClinicianExplanation = {
  explanation: string;
  evidence_text: string;
};

export type ConsultationFollowUp = {
  item: string;
  due_date: string;
  evidence_text: string;
};

export type ConsultationDraft = {
  summary: string;
  patient_statements: PatientStatement[];
  clinician_explanations: ClinicianExplanation[];
  follow_up_items: ConsultationFollowUp[];
  requires_clinician_review: true;
  draft_disclaimer: string;
  consent_disclaimer: string;
};

export const CONSULTATION_DRAFT_DISCLAIMER =
  "DRAF KONSULTASI UNTUK DITINJAU DOKTER/TENAGA KESEHATAN — BUKAN REKAM MEDIS RESMI. Sistem tidak menyimpulkan diagnosis, dosis, alergi, hasil pemeriksaan, atau rencana terapi.";

export const CONSULTATION_CONSENT_DISCLAIMER =
  "Pencatatan pemberitahuan dan persetujuan perekaman di aplikasi adalah catatan operasional alur kerja, bukan jaminan kepatuhan hukum/institusional secara otomatis.";

export const CONSULTATION_SYSTEM_PROMPT = [
  "Buat draf konsultasi pasien–dokter berbahasa Indonesia hanya dari transkrip yang diberikan.",
  "Pisahkan secara tegas pernyataan pasien (patient_statements) dari penjelasan tenaga kesehatan (clinician_explanations).",
  "DILARANG menyimpulkan atau mengarang diagnosis, dosis obat, riwayat alergi, hasil pemeriksaan, atau rencana terapi yang tidak diucapkan secara eksplisit.",
  "Setiap butir WAJIB menyertakan evidence_text berupa kutipan persis huruf demi huruf (verbatim) dari transkrip.",
  "Isi due_date dengan string kosong \"\" jika tidak disebut di dalam evidence_text.",
  "Kembalikan hanya objek JSON sesuai skema tanpa teks tambahan.",
].join(" ");

export const CONSULTATION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    patient_statements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          statement: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["statement", "evidence_text"],
      },
    },
    clinician_explanations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          explanation: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["explanation", "evidence_text"],
      },
    },
    follow_up_items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          item: { type: "string" },
          due_date: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["item", "due_date", "evidence_text"],
      },
    },
  },
  required: ["summary", "patient_statements", "clinician_explanations", "follow_up_items"],
} as const;

export function validateConsultationConsent(
  input: ConsultationConsentRecord,
): ConsultationConsentRecord & { retentionExpiresAt: string } {
  if (!input.clinicianId.trim()) {
    throw new Error("missing_clinician_id");
  }
  if (!input.noticePresented || !input.patientConsentRecorded) {
    throw new Error("recording_consent_required");
  }
  const recordedMs = Date.parse(input.recordedAt);
  if (Number.isNaN(recordedMs)) {
    throw new Error("invalid_consent_timestamp");
  }
  if (!Number.isInteger(input.retentionDays) || input.retentionDays < 1 || input.retentionDays > 365) {
    throw new Error("invalid_retention_days");
  }
  const expiresAt = new Date(recordedMs + input.retentionDays * 24 * 60 * 60 * 1000).toISOString();
  return {
    ...input,
    clinicianId: input.clinicianId.trim(),
    retentionExpiresAt: expiresAt,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function evidenceMentions(evidence: string, value: string): boolean {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u").test(evidence);
}

export function parseConsultationDraft(jsonText: string, transcript: string): ConsultationDraft {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("invalid_consultation_output");
  }

  if (
    !isRecord(parsed) ||
    typeof parsed.summary !== "string" ||
    !parsed.summary.trim() ||
    !Array.isArray(parsed.patient_statements) ||
    !Array.isArray(parsed.clinician_explanations) ||
    !Array.isArray(parsed.follow_up_items)
  ) {
    throw new Error("invalid_consultation_output");
  }

  const patient_statements: PatientStatement[] = parsed.patient_statements.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.statement !== "string" || typeof entry.evidence_text !== "string") {
      throw new Error("invalid_consultation_output");
    }
    const statement = entry.statement.trim();
    const evidence_text = entry.evidence_text.trim();
    if (!statement || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_consultation_evidence");
    }
    return { statement, evidence_text };
  });

  const clinician_explanations: ClinicianExplanation[] = parsed.clinician_explanations.map(
    (entry: unknown) => {
      if (
        !isRecord(entry) ||
        typeof entry.explanation !== "string" ||
        typeof entry.evidence_text !== "string"
      ) {
        throw new Error("invalid_consultation_output");
      }
      const explanation = entry.explanation.trim();
      const evidence_text = entry.evidence_text.trim();
      if (!explanation || !evidence_text || !transcript.includes(evidence_text)) {
        throw new Error("invalid_consultation_evidence");
      }
      return { explanation, evidence_text };
    },
  );

  const follow_up_items: ConsultationFollowUp[] = parsed.follow_up_items.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.item !== "string" || typeof entry.evidence_text !== "string") {
      throw new Error("invalid_consultation_output");
    }
    const item = entry.item.trim();
    const evidence_text = entry.evidence_text.trim();
    const rawDue = typeof entry.due_date === "string" ? entry.due_date.trim() : "";
    if (!item || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_consultation_evidence");
    }
    const due_date = rawDue && evidenceMentions(evidence_text, rawDue) ? rawDue : "";
    return { item, due_date, evidence_text };
  });

  return {
    summary: parsed.summary.trim(),
    patient_statements,
    clinician_explanations,
    follow_up_items,
    requires_clinician_review: true,
    draft_disclaimer: CONSULTATION_DRAFT_DISCLAIMER,
    consent_disclaimer: CONSULTATION_CONSENT_DISCLAIMER,
  };
}
