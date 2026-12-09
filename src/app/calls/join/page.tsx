import { InAppCallPanel } from "@/app/meetings/InAppCallPanel";

type JoinCallPageProps = {
  searchParams: Promise<{ invite?: string }>;
};

export default async function JoinCallPage({ searchParams }: JoinCallPageProps) {
  const { invite } = await searchParams;
  const inviteToken = invite?.trim() || "";

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <section className="detail-card space-y-4" aria-labelledby="join-call-title">
        <p className="eyebrow">
          <span className="eyebrow-line" /> PANGGILAN DALAM APLIKASI
        </p>
        <h1 id="join-call-title">Gabung ruang panggilan YeziMimo</h1>
        {inviteToken ? (
          <InAppCallPanel participantRole="guest" inviteToken={inviteToken} />
        ) : (
          <p className="error-message" role="alert">
            Tautan undangan tidak ditemukan. Minta pemilik rapat mengirimkan tautan yang valid.
          </p>
        )}
      </section>
    </main>
  );
}
