export type HealthcareMeetingProfile = "case_conference" | "clinical_handover";

export type HealthcareOpenQuestion = {
  question: string;
  raised_by: string;
  evidence_text: string;
};

export type HealthcareDecision = {
  decision: string;
  evidence_text: string;
};

export type HealthcareActionItem = {
  task: string;
  owner: string;
  due_date: string;
  evidence_text: string;
};

export type HealthcareTeamMeetingDraft = {
  profile: HealthcareMeetingProfile;
  summary: string;
  open_questions: HealthcareOpenQuestion[];
  decisions: HealthcareDecision[];
  action_items: HealthcareActionItem[];
  requires_clinician_review: true;
  draft_disclaimer: string;
};

export const HEALTHCARE_DRAFT_DISCLAIMER =
  "DRAF UNTUK DITINJAU TENAGA KESEHATAN — BUKAN REKAM MEDIS RESMI. Sistem tidak menghasilkan diagnosis, dosis, atau rekomendasi terapi otomatis.";

export const HEALTHCARE_TEAM_SYSTEM_PROMPT = [
  "Buat draf notulen rapat tim kesehatan berbahasa Indonesia hanya dari transkrip yang diberikan.",
  "DILARANG menghasilkan diagnosis baru, rekomendasi dosis/terapi otomatis, atau klaim sebagai rekam medis resmi.",
  "Pisahkan ringkasan diskusi, pertanyaan terbuka (open_questions), keputusan yang benar-benar disebut (decisions), dan tindak lanjut (action_items).",
  "Setiap pertanyaan terbuka, keputusan, dan tindak lanjut WAJIB menyertakan evidence_text berupa kutipan persis huruf demi huruf (verbatim) dari transkrip.",
  "Isi owner, raised_by, dan due_date dengan string kosong \"\" jika tidak disebut secara eksplisit dalam evidence_text.",
  "Kembalikan hanya objek JSON sesuai skema tanpa teks tambahan.",
].join(" ");

export const HEALTHCARE_TEAM_MEETING_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string", description: "Ringkasan diskusi rapat tim kesehatan." },
    open_questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          question: { type: "string" },
          raised_by: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["question", "raised_by", "evidence_text"],
      },
    },
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          decision: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["decision", "evidence_text"],
      },
    },
    action_items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          task: { type: "string" },
          owner: { type: "string" },
          due_date: { type: "string" },
          evidence_text: { type: "string" },
        },
        required: ["task", "owner", "due_date", "evidence_text"],
      },
    },
  },
  required: ["summary", "open_questions", "decisions", "action_items"],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function evidenceMentions(evidence: string, value: string): boolean {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u").test(evidence);
}

export function parseHealthcareTeamMeetingDraft(
  jsonText: string,
  transcript: string,
  profile: HealthcareMeetingProfile,
): HealthcareTeamMeetingDraft {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("invalid_healthcare_notes_output");
  }

  if (
    !isRecord(parsed) ||
    typeof parsed.summary !== "string" ||
    !parsed.summary.trim() ||
    !Array.isArray(parsed.open_questions) ||
    !Array.isArray(parsed.decisions) ||
    !Array.isArray(parsed.action_items)
  ) {
    throw new Error("invalid_healthcare_notes_output");
  }

  const open_questions: HealthcareOpenQuestion[] = parsed.open_questions.map((item: unknown) => {
    if (!isRecord(item) || typeof item.question !== "string" || typeof item.evidence_text !== "string") {
      throw new Error("invalid_healthcare_notes_output");
    }
    const question = item.question.trim();
    const evidence_text = item.evidence_text.trim();
    const rawRaisedBy = typeof item.raised_by === "string" ? item.raised_by.trim() : "";
    if (!question || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_healthcare_notes_evidence");
    }
    const raised_by = rawRaisedBy && evidenceMentions(evidence_text, rawRaisedBy) ? rawRaisedBy : "";
    return { question, raised_by, evidence_text };
  });

  const decisions: HealthcareDecision[] = parsed.decisions.map((item: unknown) => {
    if (!isRecord(item) || typeof item.decision !== "string" || typeof item.evidence_text !== "string") {
      throw new Error("invalid_healthcare_notes_output");
    }
    const decision = item.decision.trim();
    const evidence_text = item.evidence_text.trim();
    if (!decision || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_healthcare_notes_evidence");
    }
    return { decision, evidence_text };
  });

  const action_items: HealthcareActionItem[] = parsed.action_items.map((item: unknown) => {
    if (!isRecord(item) || typeof item.task !== "string" || typeof item.evidence_text !== "string") {
      throw new Error("invalid_healthcare_notes_output");
    }
    const task = item.task.trim();
    const evidence_text = item.evidence_text.trim();
    const rawOwner = typeof item.owner === "string" ? item.owner.trim() : "";
    const rawDue = typeof item.due_date === "string" ? item.due_date.trim() : "";
    if (!task || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_healthcare_notes_evidence");
    }
    const owner = rawOwner && evidenceMentions(evidence_text, rawOwner) ? rawOwner : "";
    const due_date = rawDue && evidenceMentions(evidence_text, rawDue) ? rawDue : "";
    return { task, owner, due_date, evidence_text };
  });

  return {
    profile,
    summary: parsed.summary.trim(),
    open_questions,
    decisions,
    action_items,
    requires_clinician_review: true,
    draft_disclaimer: HEALTHCARE_DRAFT_DISCLAIMER,
  };
}

export function formatHealthcareTeamMeetingMarkdown(
  draft: HealthcareTeamMeetingDraft,
  title: string,
  meetingDate: string,
): string {
  const profileLabel =
    draft.profile === "case_conference" ? "Konferensi Kasus" : "Serah-Terima Tim Kesehatan";

  const lines: string[] = [
    `# ${title} (${profileLabel})`,
    `Tanggal: ${meetingDate}`,
    "",
    `> **PERINGATAN KLINIS:** ${draft.draft_disclaimer}`,
    "",
    "## Ringkasan Diskusi",
    draft.summary,
    "",
    "## Pertanyaan Terbuka",
    ...(draft.open_questions.length === 0
      ? ["- (Tidak ada pertanyaan terbuka yang tercatat)"]
      : draft.open_questions.map(
          (q) =>
            `- ${q.question}${q.raised_by ? ` *(oleh ${q.raised_by})*` : ""}\n  - Bukti transkrip: "${q.evidence_text}"`,
        )),
    "",
    "## Keputusan",
    ...(draft.decisions.length === 0
      ? ["- (Tidak ada keputusan yang tercatat)"]
      : draft.decisions.map((d) => `- ${d.decision}\n  - Bukti transkrip: "${d.evidence_text}"`)),
    "",
    "## Tindak Lanjut",
    ...(draft.action_items.length === 0
      ? ["- (Tidak ada tindak lanjut yang tercatat)"]
      : draft.action_items.map(
          (a) =>
            `- ${a.task} | Penanggung jawab: ${a.owner || "(perlu ditinjau)"} | Tenggat: ${a.due_date || "(tidak disebut)"}\n  - Bukti transkrip: "${a.evidence_text}"`,
        )),
  ];

  return lines.join("\n");
}
