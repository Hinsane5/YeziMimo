export default async function MeetingDetailPage() {
  return (
    <section className="private-content" aria-labelledby="meeting-detail-title">
      <p className="eyebrow"><span className="eyebrow-line" /> AREA PRIBADI</p>
      <h1 id="meeting-detail-title">Detail rapat</h1>
      <div className="private-empty-state">
        <h2>Detail rapat belum tersedia</h2>
        <p>Halaman ini akan menampilkan data rapat setelah pengelolaan rapat diaktifkan.</p>
      </div>
    </section>
  );
}
