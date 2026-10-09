"use client";

import { useActionState } from "react";
import { saveMeetingEdits } from "@/app/meetings/actions";
import { initialMeetingEditActionState } from "@/lib/meetings/action-state";

type TranscriptEditorProps = {
  meetingId: string;
  rawTranscript: string;
  editedTranscript: string | null;
};

export function TranscriptEditor({ meetingId, rawTranscript, editedTranscript }: TranscriptEditorProps) {
  const [state, formAction, pending] = useActionState(saveMeetingEdits, initialMeetingEditActionState);

  return (
    <div className="meeting-editor">
      <div>
        <p className="draft-label">Transkrip asli · tersimpan tanpa perubahan</p>
        <p className="transcript-text">{rawTranscript}</p>
      </div>
      <form action={formAction} className="meeting-edit-form">
        <input type="hidden" name="meetingId" value={meetingId} />
        <input type="hidden" name="editType" value="transcript" />
        <label htmlFor="edited-transcript">Revisi transkrip</label>
        <textarea
          id="edited-transcript"
          name="editedTranscript"
          defaultValue={editedTranscript ?? rawTranscript}
          rows={12}
          maxLength={500_000}
        />
        <p className="editor-help">Transkrip asli tetap tersimpan sebagai pembanding. Perubahan di sini tidak mengubah sumber aslinya.</p>
        {state.message ? <p className={state.ok ? "editor-feedback editor-feedback-success" : "editor-feedback editor-feedback-error"} role={state.ok ? "status" : "alert"}>{state.message}</p> : null}
        <button className="quiet-button editor-save-button" type="submit" disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan revisi transkrip"}
        </button>
      </form>
    </div>
  );
}
