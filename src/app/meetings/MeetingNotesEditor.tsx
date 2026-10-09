"use client";

import { useActionState, useState } from "react";
import { saveMeetingEdits } from "@/app/meetings/actions";
import { initialMeetingEditActionState } from "@/lib/meetings/action-state";
import type { MeetingActionItem, MeetingDecision, MeetingNotesDraft } from "@/lib/meetings/notes";

type EditableDecision = MeetingDecision & { editorId: string };
type EditableActionItem = MeetingActionItem & { editorId: string };

type MeetingNotesEditorProps = {
  meetingId: string;
  initialNotes: MeetingNotesDraft;
  needsRegeneration: boolean;
};

export function MeetingNotesEditor({ meetingId, initialNotes, needsRegeneration }: MeetingNotesEditorProps) {
  const [summary, setSummary] = useState(initialNotes.summary);
  const [decisions, setDecisions] = useState<EditableDecision[]>(() => initialNotes.decisions.map((item) => ({ ...item, editorId: crypto.randomUUID() })));
  const [actionItems, setActionItems] = useState<EditableActionItem[]>(() => initialNotes.action_items.map((item) => ({ ...item, editorId: crypto.randomUUID() })));
  const [state, formAction, pending] = useActionState(saveMeetingEdits, initialMeetingEditActionState);
  const notesJson = JSON.stringify({
    summary,
    decisions: decisions.map(({ decision, evidence_text }) => ({ decision, evidence_text })),
    action_items: actionItems.map(({ task, owner, due_date, evidence_text }) => ({ task, owner, due_date, evidence_text })),
  });

  function updateDecision(index: number, field: "decision" | "evidence_text", value: string) {
    setDecisions((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
  }

  function updateActionItem(index: number, field: "task" | "owner" | "due_date" | "evidence_text", value: string) {
    setActionItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
  }

  return (
    <div className="meeting-notes-draft">
      <p className="draft-label">Draf — periksa sebelum digunakan</p>
      {needsRegeneration ? (
        <p className="draft-stale-notice" role="status">Transkrip telah berubah. Periksa kembali draf ini dan buat ulang agar sesuai dengan revisi. Perubahan notulen yang sudah Anda simpan tetap dipertahankan.</p>
      ) : null}
      <form action={formAction} className="meeting-edit-form notes-edit-form">
        <input type="hidden" name="meetingId" value={meetingId} />
        <input type="hidden" name="editType" value="notes" />
        <input type="hidden" name="notesJson" value={notesJson} />
        <label htmlFor="meeting-summary">Ringkasan</label>
        <textarea
          id="meeting-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={4}
        />

        <div className="editor-section-heading">
          <h3>Keputusan</h3>
          <button type="button" className="quiet-button" onClick={() => setDecisions((current) => [
            ...current,
            { decision: "", evidence_text: "", editorId: crypto.randomUUID() },
          ])}>Tambah keputusan</button>
        </div>
        {decisions.length ? decisions.map((item, index) => (
          <fieldset className="editable-note-item" key={item.editorId}>
            <legend>Keputusan {index + 1}</legend>
            <label htmlFor={`decision-${index}`}>Isi keputusan</label>
            <textarea id={`decision-${index}`} value={item.decision} onChange={(event) => updateDecision(index, "decision", event.target.value)} rows={2} />
            <label htmlFor={`decision-evidence-${index}`}>Bukti transkrip</label>
            <textarea id={`decision-evidence-${index}`} value={item.evidence_text} onChange={(event) => updateDecision(index, "evidence_text", event.target.value)} rows={2} />
            <button type="button" className="remove-note-button" onClick={() => setDecisions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Hapus keputusan {index + 1}</button>
          </fieldset>
        )) : <p className="editor-help">Belum ada keputusan yang dicatat.</p>}

        <div className="editor-section-heading">
          <h3>Tindak lanjut</h3>
          <button type="button" className="quiet-button" onClick={() => setActionItems((current) => [
            ...current,
            { task: "", owner: "", due_date: "", evidence_text: "", editorId: crypto.randomUUID() },
          ])}>Tambah tindak lanjut</button>
        </div>
        {actionItems.length ? actionItems.map((item, index) => (
          <fieldset className="editable-note-item" key={item.editorId}>
            <legend>Tindak lanjut {index + 1}</legend>
            <label htmlFor={`task-${index}`}>Tugas</label>
            <textarea id={`task-${index}`} value={item.task} onChange={(event) => updateActionItem(index, "task", event.target.value)} rows={2} />
            <div className="editable-note-fields">
              <div>
                <label htmlFor={`owner-${index}`}>Penanggung jawab</label>
                <input id={`owner-${index}`} value={item.owner} onChange={(event) => updateActionItem(index, "owner", event.target.value)} />
              </div>
              <div>
                <label htmlFor={`due-date-${index}`}>Tenggat</label>
                <input id={`due-date-${index}`} value={item.due_date} onChange={(event) => updateActionItem(index, "due_date", event.target.value)} />
              </div>
            </div>
            <label htmlFor={`action-evidence-${index}`}>Bukti transkrip</label>
            <textarea id={`action-evidence-${index}`} value={item.evidence_text} onChange={(event) => updateActionItem(index, "evidence_text", event.target.value)} rows={2} />
            <button type="button" className="remove-note-button" onClick={() => setActionItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Hapus tindak lanjut {index + 1}</button>
          </fieldset>
        )) : <p className="editor-help">Belum ada tindak lanjut yang dicatat.</p>}

        <p className="editor-help">Pastikan setiap keputusan, tugas, penanggung jawab, tenggat, dan petikan bukti sesuai dengan transkrip.</p>
        {state.message ? <p className={state.ok ? "editor-feedback editor-feedback-success" : "editor-feedback editor-feedback-error"} role={state.ok ? "status" : "alert"}>{state.message}</p> : null}
        <button className="quiet-button editor-save-button" type="submit" disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan notulen"}
        </button>
      </form>
    </div>
  );
}
