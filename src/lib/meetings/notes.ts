export type MeetingDecision = {
  decision: string;
  evidence_text: string;
};

export type MeetingActionItem = {
  task: string;
  owner: string;
  due_date: string;
  evidence_text: string;
};

export type MeetingNotesDraft = {
  summary: string;
  decisions: MeetingDecision[];
  action_items: MeetingActionItem[];
};

export type EditableMeetingNotesDraft = MeetingNotesDraft;

export const MEETING_NOTES_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string", description: "Ringkasan singkat rapat dalam Bahasa Indonesia." },
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          decision: { type: "string", description: "Keputusan yang dinyatakan dalam transkrip." },
          evidence_text: { type: "string", description: "Petikan persis dari transkrip yang mendukung keputusan." },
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
          task: { type: "string", description: "Tindak lanjut yang secara jelas disepakati." },
          owner: { type: "string", description: "Penanggung jawab yang disebut; string kosong jika tidak disebut." },
          due_date: { type: "string", description: "Tenggat yang disebut; string kosong jika tidak disebut." },
          evidence_text: { type: "string", description: "Petikan persis dari transkrip yang mendukung tindak lanjut." },
        },
        required: ["task", "owner", "due_date", "evidence_text"],
      },
    },
  },
  required: ["summary", "decisions", "action_items"],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function evidenceMentions(evidence: string, value: string) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u").test(evidence);
}

export function isMeetingNotesDraft(value: unknown): value is MeetingNotesDraft {
  if (!isRecord(value) || !isString(value.summary) || !value.summary.trim() || !Array.isArray(value.decisions) || !Array.isArray(value.action_items)) {
    return false;
  }
  return value.decisions.every((item: unknown) =>
    isRecord(item) && hasExactKeys(item, ["decision", "evidence_text"]) && isString(item.decision) && isString(item.evidence_text)
  ) && value.action_items.every((item: unknown) =>
    isRecord(item) && hasExactKeys(item, ["task", "owner", "due_date", "evidence_text"]) && isString(item.task) && isString(item.owner) &&
    isString(item.due_date) && isString(item.evidence_text)
  );
}

/** Parse and verify provider output before it can be persisted or shown as a draft. */
export function parseMeetingNotesDraft(jsonText: string, transcript: string): MeetingNotesDraft {
  let value: unknown;
  try {
    value = JSON.parse(jsonText);
  } catch {
    throw new Error("invalid_notes_output");
  }

  if (
    !isRecord(value) || !hasExactKeys(value, ["summary", "decisions", "action_items"]) ||
    !isString(value.summary) || !value.summary.trim() || !Array.isArray(value.decisions) || !Array.isArray(value.action_items)
  ) {
    throw new Error("invalid_notes_output");
  }

  const decisions: MeetingDecision[] = value.decisions.map((item: unknown) => {
    if (!isRecord(item) || !hasExactKeys(item, ["decision", "evidence_text"]) || !isString(item.decision) || !isString(item.evidence_text)) {
      throw new Error("invalid_notes_output");
    }
    const decision = item.decision.trim();
    const evidence_text = item.evidence_text.trim();
    if (!decision || !evidence_text || !transcript.includes(evidence_text)) {
      throw new Error("invalid_notes_evidence");
    }
    return { decision, evidence_text };
  });

  const action_items: MeetingActionItem[] = value.action_items.map((item: unknown) => {
    if (
      !isRecord(item) || !hasExactKeys(item, ["task", "owner", "due_date", "evidence_text"]) ||
      !isString(item.task) || !isString(item.owner) || !isString(item.due_date) || !isString(item.evidence_text)
    ) {
      throw new Error("invalid_notes_output");
    }
    const task = item.task.trim();
    const owner = item.owner.trim();
    const due_date = item.due_date.trim();
    const evidence_text = item.evidence_text.trim();
    if (
      !task || !evidence_text || !transcript.includes(evidence_text) ||
      (owner && !evidenceMentions(evidence_text, owner)) || (due_date && !evidenceMentions(evidence_text, due_date))
    ) {
      throw new Error("invalid_notes_evidence");
    }
    return { task, owner, due_date, evidence_text };
  });

  return { summary: value.summary.trim(), decisions, action_items };
}
