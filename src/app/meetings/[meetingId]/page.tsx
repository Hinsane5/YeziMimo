import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteMeetingForm } from "@/app/meetings/DeleteMeetingForm";
import { AudioCapturePanel } from "@/app/meetings/AudioCapturePanel";
import { retryMeetingSummary } from "@/app/meetings/actions";
import { requireVerifiedUser } from "@/lib/auth";
import { getMeetingStatusLabel, getMeetingStatusMessage, isMeetingId } from "@/lib/meetings/validation";
import { isMeetingNotesDraft } from "@/lib/meetings/notes";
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
    notes_json: unknown;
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
              <span className="status-pill-dot" aria-hidden="true" />{getMeetingStatusLabel(meeting.status)}
            </span>
          </div>
          <p className={`meeting-processing-status${meeting.status === "failed" ? " meeting-processing-status-failed" : ""}`} role="status">
            {getMeetingStatusMessage(meeting.status, meeting.error_code)}
          </p>

          {deleteError ? <p className="error-message" role="alert">Rapat belum terhapus. Muat ulang halaman dan coba lagi.</p> : null}
          {retrySummaryError ? <p className="error-message" role="alert">Draf belum dapat dimasukkan kembali ke antrean. Muat ulang halaman dan coba lagi.</p> : null}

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
                </>
              )}
            </section>
            <section className="detail-card" aria-labelledby="transcript-title">
              <p className="eyebrow"><span className="eyebrow-line" /> TRANSKRIP</p>
              <h2 id="transcript-title">Transkrip rapat</h2>
              {meeting.edited_transcript || meeting.raw_transcript ? (
                <>
                  <p className="draft-label">Transkrip asli</p>
                  <p className="transcript-text">{meeting.raw_transcript ?? "Belum ada transkrip asli."}</p>
                  {meeting.edited_transcript ? <><p className="draft-label">Revisi pengguna</p><p className="transcript-text">{meeting.edited_transcript}</p></> : null}
                </>
              ) : <p>Transkrip akan muncul setelah audio diproses.</p>}
            </section>
            <section className="detail-card detail-card-wide" aria-labelledby="notes-title">
              <p className="eyebrow"><span className="eyebrow-line" /> NOTULEN</p>
              <h2 id="notes-title">Draf notulen</h2>
              {isMeetingNotesDraft(meeting.notes_json) ? (
                <div className="meeting-notes-draft">
                  <p className="draft-label">Draf — periksa sebelum digunakan</p>
                  <h3>Ringkasan</h3>
                  <p>{meeting.notes_json.summary}</p>
                  <h3>Keputusan</h3>
                  {meeting.notes_json.decisions.length ? (
                    <ul className="meeting-notes-list">
                      {meeting.notes_json.decisions.map((item) => (
                        <li key={`${item.decision}:${item.evidence_text}`}>
                          <p>{item.decision}</p>
                          <blockquote><span className="evidence-label">Bukti transkrip</span>{item.evidence_text}</blockquote>
                        </li>
                      ))}
                    </ul>
                  ) : <p>Belum ada keputusan yang teridentifikasi.</p>}
                  <h3>Tindak lanjut</h3>
                  {meeting.notes_json.action_items.length ? (
                    <ul className="meeting-notes-list">
                      {meeting.notes_json.action_items.map((item) => (
                        <li key={`${item.task}:${item.evidence_text}`}>
                          <p>{item.task}</p>
                          <p className="meeting-notes-meta">Penanggung jawab: {item.owner || "Belum disebut"} · Tenggat: {item.due_date || "Belum disebut"}</p>
                          <blockquote><span className="evidence-label">Bukti transkrip</span>{item.evidence_text}</blockquote>
                        </li>
                      ))}
                    </ul>
                  ) : <p>Belum ada tindak lanjut yang teridentifikasi.</p>}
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
          </div>

          <div className="meeting-detail-footer">
            <p>Penghapusan menghapus data rapat dan job terkait. Pembersihan file audio otomatis akan dilengkapi pada tahap berikutnya.</p>
            <DeleteMeetingForm meetingId={meeting.id} />
          </div>
        </>
      )}
    </section>
  );
}
