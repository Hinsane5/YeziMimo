import Link from "next/link";
import { createMeeting } from "@/app/meetings/actions";
import { requireVerifiedUser } from "@/lib/auth";
import { getMeetingStatusLabel } from "@/lib/meetings/validation";
import { listMeetingsForOwner, normalizeMeetingSearchQuery } from "@/lib/meetings/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type MeetingsPageProps = {
  searchParams: Promise<{ error?: string; status?: string; q?: string }>;
};

function getErrorMessage(error: string | undefined) {
  switch (error) {
    case "title": return "Masukkan judul rapat (maksimum 160 karakter).";
    case "date": return "Pilih tanggal rapat yang valid.";
    case "save": return "Rapat belum tersimpan. Pastikan migrasi Supabase sudah diterapkan, lalu coba lagi.";
    case "not-found": return "Rapat tidak ditemukan atau sudah dihapus.";
    default: return null;
  }
}

export default async function MeetingsPage({ searchParams }: MeetingsPageProps) {
  const user = await requireVerifiedUser();
  const params = await searchParams;
  const rawQuery = typeof params.q === "string" ? params.q.trim() : "";
  const activeQuery = normalizeMeetingSearchQuery(rawQuery);
  let meetings: Array<{ id: string; title: string; meeting_date: string; status: string; created_at: string }> = [];
  let loadFailed = false;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await listMeetingsForOwner(supabase, user.id, activeQuery);

    if (error) {
      loadFailed = true;
    } else {
      meetings = data ?? [];
    }
  } catch {
    loadFailed = true;
  }

  return (
    <section className="private-content" aria-labelledby="meetings-title">
      <p className="eyebrow"><span className="eyebrow-line" /> AREA PRIBADI</p>
      <h1 id="meetings-title">Ruang rapatmu</h1>

      {params.status === "deleted" ? <p className="success-message" role="status">Data rapat berhasil dihapus.</p> : null}
      {getErrorMessage(params.error) ? <p className="error-message" role="alert">{getErrorMessage(params.error)}</p> : null}

      <section className="meeting-create-card" aria-labelledby="create-meeting-title">
        <div>
          <h2 id="create-meeting-title">Buat rapat</h2>
          <p>Tambahkan judul dan tanggal. Audio dapat ditambahkan setelah rapat dibuat.</p>
        </div>
        <form className="meeting-create-form" action={createMeeting}>
          <label htmlFor="meeting-title">Judul rapat</label>
          <input id="meeting-title" name="title" type="text" maxLength={160} required placeholder="Contoh: Rapat koordinasi" />
          <label htmlFor="meeting-date">Tanggal rapat</label>
          <input id="meeting-date" name="meetingDate" type="date" required />
          <button className="primary-button" type="submit">Buat ruang rapat</button>
        </form>
      </section>

      <div className="meeting-list-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-line" /> ARSIP</p>
          <h2>Daftar rapat</h2>
        </div>
        <span className="meeting-count">{meetings.length} rapat</span>
      </div>

      <search>
        <form className="meeting-search-form" method="GET" action="/meetings">
          <label className="sr-only" htmlFor="meeting-search">Cari judul atau isi transkrip rapat</label>
          <input
            id="meeting-search"
            name="q"
            type="search"
            defaultValue={rawQuery}
            maxLength={120}
            placeholder="Cari judul atau isi transkrip rapat..."
          />
          <button className="quiet-button" type="submit">Cari</button>
          {rawQuery ? <Link className="quiet-button" href="/meetings">Reset</Link> : null}
        </form>
      </search>

      {loadFailed ? (
        <div className="notice-card" role="status">
          <h3>Daftar rapat belum dapat dimuat</h3>
          <p>Periksa koneksi Supabase dan pastikan migrasi pada <code>supabase/migrations</code> sudah diterapkan.</p>
        </div>
      ) : meetings.length === 0 ? (
        <div className="private-empty-state compact-empty-state">
          <span className="empty-state-icon" aria-hidden="true">✳</span>
          <h2>{activeQuery ? "Tidak ada rapat yang cocok" : "Belum ada rapat"}</h2>
          <p>
            {activeQuery
              ? `Tidak ditemukan rapat milikmu yang cocok dengan "${activeQuery}".`
              : "Rapat yang kamu buat akan tersimpan di sini dan hanya dapat dilihat oleh akunmu."}
          </p>
        </div>
      ) : (
        <ul className="meeting-list">
          {meetings.map((meeting) => (
            <li key={meeting.id}>
              <Link className="meeting-row" href={`/meetings/${meeting.id}`}>
                <span className="meeting-row-main">
                  <strong>{meeting.title}</strong>
                  <span>{new Date(`${meeting.meeting_date}T00:00:00Z`).toLocaleDateString("id-ID", { dateStyle: "long", timeZone: "UTC" })}</span>
                </span>
                <span className={`status-pill status-pill-${meeting.status}`}>
                  <span className="status-pill-dot" aria-hidden="true" />{getMeetingStatusLabel(meeting.status)}
                </span>
                <span className="meeting-row-arrow" aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
