"use client";

import { useActionState, useState } from "react";
import { saveMeetingEdits } from "@/app/meetings/actions";
import { initialMeetingEditActionState } from "@/lib/meetings/action-state";
import {
  formatSegmentTimestamp,
  getUniqueSpeakers,
  MAX_SPEAKER_LABEL_LENGTH,
  renameSpeakerLabel,
  type SpeakerSegment,
} from "@/lib/meetings/speaker-segments";

type SpeakerSegmentsEditorProps = {
  meetingId: string;
  rawSegments: SpeakerSegment[];
  editedSegments: SpeakerSegment[] | null;
};

export function SpeakerSegmentsEditor({
  meetingId,
  rawSegments,
  editedSegments,
}: SpeakerSegmentsEditorProps) {
  const [segments, setSegments] = useState<SpeakerSegment[]>(editedSegments ?? rawSegments);
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [state, formAction, pending] = useActionState(saveMeetingEdits, initialMeetingEditActionState);

  const uniqueSpeakers = getUniqueSpeakers(segments);

  function handleRenameSpeaker(fromSpeaker: string) {
    const target = (renameDrafts[fromSpeaker] ?? "").trim();
    if (!target || target === fromSpeaker) return;
    setSegments((current) => renameSpeakerLabel(current, fromSpeaker, target));
    setRenameDrafts((current) => {
      const next = { ...current };
      delete next[fromSpeaker];
      return next;
    });
  }

  function handleSegmentChange(index: number, field: "speaker" | "text", value: string) {
    setSegments((current) =>
      current.map((segment, currentIndex) =>
        currentIndex === index ? { ...segment, [field]: value } : segment,
      ),
    );
  }

  return (
    <div className="meeting-editor">
      <p className="draft-label">
        Draf label pembicara · periksa sebelum digunakan (label awal bersifat anonim)
      </p>

      <fieldset className="speaker-rename-list">
        <legend>Ganti nama label pembicara</legend>
        {uniqueSpeakers.map((speaker) => (
          <div key={speaker} className="speaker-rename-row">
            <label htmlFor={`rename-${speaker}`}>Ganti label “{speaker}”</label>
            <input
              id={`rename-${speaker}`}
              type="text"
              value={renameDrafts[speaker] ?? ""}
              placeholder={speaker}
              maxLength={MAX_SPEAKER_LABEL_LENGTH}
              onChange={(event) =>
                setRenameDrafts((current) => ({ ...current, [speaker]: event.target.value }))
              }
            />
            <button
              className="quiet-button"
              type="button"
              onClick={() => handleRenameSpeaker(speaker)}
            >
              Terapkan ke semua
            </button>
          </div>
        ))}
      </fieldset>

      <form action={formAction} className="meeting-edit-form">
        <input type="hidden" name="meetingId" value={meetingId} />
        <input type="hidden" name="editType" value="speaker_segments" />
        <input type="hidden" name="speakerSegmentsJson" value={JSON.stringify(segments)} />

        <div className="speaker-segments-list">
          {segments.map((segment, index) => (
            <div key={`${segment.start_sec}-${segment.end_sec}`} className="speaker-segment-item">
              <div className="speaker-segment-meta">
                <span>
                  {formatSegmentTimestamp(segment.start_sec)}–{formatSegmentTimestamp(segment.end_sec)}
                </span>
                <input
                  aria-label={`Label pembicara segmen ${index + 1}`}
                  type="text"
                  value={segment.speaker}
                  maxLength={MAX_SPEAKER_LABEL_LENGTH}
                  onChange={(event) => handleSegmentChange(index, "speaker", event.target.value)}
                />
              </div>
              <textarea
                aria-label={`Teks segmen ${index + 1}`}
                rows={2}
                value={segment.text}
                onChange={(event) => handleSegmentChange(index, "text", event.target.value)}
              />
            </div>
          ))}
        </div>

        <p className="editor-help">
          Segmen pembicara mentah tetap tersimpan terpisah sebagai pembanding dan tidak ditimpa.
        </p>

        {state.message ? (
          <p
            className={state.ok ? "editor-feedback editor-feedback-success" : "editor-feedback editor-feedback-error"}
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        ) : null}

        <button className="quiet-button editor-save-button" type="submit" disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan revisi label pembicara"}
        </button>
      </form>

      <details>
        <summary>Lihat segmen pembicara mentah (tanpa perubahan)</summary>
        <ul>
          {rawSegments.map((segment) => (
            <li key={`raw-${segment.start_sec}-${segment.end_sec}-${segment.speaker}`}>
              [{formatSegmentTimestamp(segment.start_sec)}–{formatSegmentTimestamp(segment.end_sec)}]{" "}
              <strong>{segment.speaker}</strong>: {segment.text}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
