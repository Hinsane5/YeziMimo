import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteMeetingForm } from "@/app/meetings/DeleteMeetingForm";
import { AudioCapturePanel } from "@/app/meetings/AudioCapturePanel";
import { InAppCallPanel } from "@/app/meetings/InAppCallPanel";
import { MeetingNotesEditor } from "@/app/meetings/MeetingNotesEditor";
import { SpeakerSegmentsEditor } from "@/app/meetings/SpeakerSegmentsEditor";
import { TranscriptEditor } from "@/app/meetings/TranscriptEditor";
import { retryMeetingSummary, retryMeetingTranscription } from "@/app/meetings/actions";
import { requireVerifiedUser } from "@/lib/auth";
import { getMeetingStatusLabel, getMeetingStatusMessage, isMeetingId, shouldShowMeetingNotes } from "@/lib/meetings/validation";
import { isMeetingNotesDraft } from "@/lib/meetings/notes";
import { parseSpeakerSegments } from "@/lib/meetings/speaker-segments";
import { getMeetingForOwner } from "@/lib/meetings/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type MeetingDetailPageProps = {
  params: Promise<{ meetingId: string }>;
  searchParams: Promise<{ error?: string }>;
};

export default async function MeetingDetailPage({ params, searchParams }: MeetingDetailPageProps) {
  const user = await requireVerifiedUser();
  const { meetingId } = await params;
  const query = await searchParams;

  if (!isMeetingId(meetingId)) {
    notFound();
  }

  let meeting: {
    id: string;
    title: string;
    meeting_date: string;
    status: string;
    audio_path: string | null;
    audio_mime: string | null;
    audio_size: number | null;
    raw_transcript: string | null;
    edited_transcript: string | null;
    raw_speaker_segments: unknown;
    edited_speaker_segments: unknown;
    notes_json: unknown;
    notes_needs_regeneration: boolean;
    error_code: string | null;
    created_at: string;
  } | null = null;
  let loadFailed = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await getMeetingForOwner(supabase, meetingId, user.id);

    if (error) {
      loadFailed = true;
    } else {
      meeting = data;
    }
  } catch {
    loadFailed = true;
  }

  if (!meeting && !loadFailed) {
    notFound();
  }

  const deleteError = query.error === "delete";
  const retrySummaryError = query.error === "retry-summary";
  const retryTranscriptionError = query.error === "retry-transcription";
  const transcriptOnlyResult = meeting?.status === "ready" && meeting.notes_json === null;
  const rawSpeakerSegments = meeting ? parseSpeakerSegments(meeting.raw_speaker_segments) : null;
  const editedSpeakerSegments = meeting ? parseSpeakerSegments(meeting.edited_speaker_segments) : null;

  return (
    <section className="private-content" aria-labelledby="meeting-detail-title">
      <Link className="back-link" href="/meetings">← Daftar rapat</Link>
      {loadFailed || !meeting ? (
        <div className="notice-card" role="status">
          <h1 id="meeting-detail-title">Detail rapat belum tersedia</h1>
          <p>Periksa koneksi Supabase dan pastikan migrasi skema sudah diterapkan.</p>
        </div>
      ) : (
        <>
          <div className="meeting-detail-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-line" /> RUANG RAPAT</p>
              <h1 id="meeting-detail-title">{meeting.title}</h1>
              <p className="meeting-date-detail">{new Date(`${meeting.meeting_date}T00:00:00Z`).toLocaleDateString("id-ID", { dateStyle: "long", timeZone: "UTC" })}</p>
            </div>
            <span className={`status-pill status-pill-${meeting.status}`}>
              <span className="status-pill-dot" aria-hidden="true" />{getMeetingStatusLabel(meeting.status, meeting.error_code, transcriptOnlyResult)}
            </span>
          </div>
          <p className={`meeting-processing-status${meeting.status === "failed" ? " meeting-processing-status-failed" : ""}`} role="status">
            {getMeetingStatusMessage(meeting.status, meeting.error_code, transcriptOnlyResult)}
          </p>

          {deleteError ? <p className="error-message" role="alert">Rapat belum terhapus. Muat ulang halaman dan coba lagi.</p> : null}
          {!transcriptOnlyResult && retrySummaryError ? <p className="error-message" role="alert">Draf belum dapat dimasukkan kembali ke antrean. Muat ulang halaman dan coba lagi.</p> : null}
          {retryTranscriptionError ? <p className="error-message" role="alert">Transkripsi belum dapat dimasukkan kembali ke antrean. Muat ulang halaman dan coba lagi.</p> : null}

          <div className="meeting-detail-grid">
            <section className="detail-card" aria-labelledby="audio-title">
              <p className="eyebrow"><span className="eyebrow-line" /> REKAMAN</p>
              <h2 id="audio-title">Audio rapat</h2>
              {meeting.audio_path ? (
                <p>File audio tersimpan secara privat{meeting.audio_size ? ` · ${(meeting.audio_size / (1024 * 1024)).toFixed(1)} MB` : ""}.</p>
              ) : (
                <>
                  <p className="audio-card-intro">Rekam percakapan melalui mikrofon atau pilih file untuk ditinjau sebelum diunggah.</p>
                  <AudioCapturePanel meetingId={meeting.id} />
                  <hr className="my-6 border-neutral-200" />
                  <p className="eyebrow"><span className="eyebrow-line" /> PANGGILAN DALAM APLIKASI (B1.4)</p>
                  <h3 className="text-base font-semibold">Ruang panggilan suara/video</h3>
                  <InAppCallPanel participantRole="host" meetingId={meeting.id} />
                </>
              )}
            </section>
            <section className="detail-card" aria-labelledby="transcript-title">
              <p className="eyebrow"><span className="eyebrow-line" /> TRANSKRIP</p>
              <h2 id="transcript-title">Transkrip rapat</h2>
              {meeting.raw_transcript !== null ? (
                <TranscriptEditor
                  meetingId={meeting.id}
                  rawTranscript={meeting.raw_transcript}
                  editedTranscript={meeting.edited_transcript}
                />
              ) : (
                <>
                  <p>{meeting.error_code === "transcription_failed" ? "Transkripsi belum berhasil. Audio tetap tersimpan dan dapat dicoba lagi." : "Transkrip akan muncul setelah audio diproses."}</p>
                  {meeting.error_code === "transcription_failed" ? (
                    <form action={retryMeetingTranscription}>
                      <input type="hidden" name="meetingId" value={meeting.id} />
                      <button className="quiet-button summary-retry-button" type="submit">Coba transkripsi lagi</button>
                    </form>
                  ) : null}
                </>
              )}
            </section>
            {rawSpeakerSegments ? (
              <section className="detail-card detail-card-wide" aria-labelledby="speakers-title">
                <p className="eyebrow"><span className="eyebrow-line" /> PEMBICARA</p>
                <h2 id="speakers-title">Segmen pembicara</h2>
                <SpeakerSegmentsEditor
                  meetingId={meeting.id}
                  rawSegments={rawSpeakerSegments}
                  editedSegments={editedSpeakerSegments}
                />
              </section>
            ) : null}
            {shouldShowMeetingNotes(meeting.notes_json, meeting.error_code, transcriptOnlyResult) ? (
              <section className="detail-card detail-card-wide" aria-labelledby="notes-title">
                <p className="eyebrow"><span className="eyebrow-line" /> NOTULEN</p>
                <h2 id="notes-title">Draf notulen</h2>
                {isMeetingNotesDraft(meeting.notes_json) ? (
                  <div className="notes-editor-wrap">
                    <MeetingNotesEditor
                      meetingId={meeting.id}
                      initialNotes={meeting.notes_json}
                      needsRegeneration={meeting.notes_needs_regeneration}
                    />
                    <nav className="meeting-export-links" aria-label="Unduh notulen">
                      <span>Unduh notulen:</span>
                      <a href={`/api/meetings/${meeting.id}/export?format=markdown`}>Markdown</a>
                      <a href={`/api/meetings/${meeting.id}/export?format=text`}>Teks UTF-8</a>
                      <a href={`/api/meetings/${meeting.id}/export?format=pdf`}>PDF</a>
                      <a href={`/api/meetings/${meeting.id}/export?format=docx`}>DOCX</a>
                    </nav>
                  </div>
                ) : meeting.notes_json ? (
                  <p>Draf tersimpan, tetapi formatnya belum dapat ditampilkan. Periksa kembali hasil pemrosesan.</p>
                ) : (
                  <>
                    <p>Draf belum tersedia. Setelah dibuat, hasilnya perlu diperiksa dan disunting sebelum digunakan.</p>
                    {meeting.error_code === "summary_failed" ? (
                      <form action={retryMeetingSummary}>
                        <input type="hidden" name="meetingId" value={meeting.id} />
                        <button className="quiet-button summary-retry-button" type="submit">Coba buat draf lagi</button>
                      </form>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}
          </div>

          <div className="meeting-detail-footer">
            <p>Penghapusan membersihkan file audio privat, rapat, dan job terkait. Jika terjadi gangguan, rapat tetap tersedia agar penghapusan dapat dicoba kembali.</p>
            <DeleteMeetingForm meetingId={meeting.id} />
          </div>
        </>
      )}
    </section>
  );
}
