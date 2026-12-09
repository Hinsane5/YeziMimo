import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { buildMeetingDocx, buildMeetingPdf } from "../src/lib/meetings/export-documents";
import type { MeetingExportData } from "../src/lib/meetings/export";

function extractZipEntries(zip: Uint8Array): Map<string, string> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map<string, string>();
  let offset = 0;

  while (offset + 30 <= zip.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) break;
    const compressionMethod = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLength + extraLength;
    const name = decoder.decode(zip.subarray(nameStart, nameStart + fileNameLength));
    const rawData = zip.subarray(dataStart, dataStart + compressedSize);
    const content = compressionMethod === 8 ? inflateRawSync(rawData) : rawData;
    entries.set(name, decoder.decode(content));
    offset = dataStart + compressedSize;
  }

  return entries;
}

const sampleExport: MeetingExportData = {
  title: "Rapat Evaluasi Q4 & Rencana <2027>",
  meetingDate: "2026-10-09",
  notes: {
    summary: "Tim membahas progres rilis dan target kuartal berikutnya.",
    decisions: [
      {
        decision: "Rilis fitur ekspor dijadwalkan minggu depan.",
        evidence_text: "Kita jadwalkan rilis fitur ekspor minggu depan.",
      },
    ],
    action_items: [
      {
        task: "Siapkan dokumen pengujian akhir",
        owner: "Rina",
        due_date: "",
        evidence_text: "Rina akan menyiapkan dokumen pengujian akhir.",
      },
    ],
  },
  transcript: "Revisi transkrip terbaru: Kita jadwalkan rilis fitur ekspor minggu depan.",
  speakerSegments: [
    {
      speaker: "Pembicara 1",
      start_sec: 0,
      end_sec: 5,
      text: "Kita jadwalkan rilis fitur ekspor minggu depan.",
    },
  ],
};

test("buildMeetingPdf generates a valid PDF containing draft warning, notes, transcript, and speaker segments", () => {
  const pdf = buildMeetingPdf(sampleExport);
  const text = Buffer.from(pdf).toString("latin1");

  assert.ok(text.startsWith("%PDF-1.4\n"), "PDF must start with %PDF-1.4 header");
  assert.ok(text.trimEnd().endsWith("%%EOF"), "PDF must end with %%EOF");
  assert.match(text, /Draf .* periksa sebelum digunakan/);
  assert.match(text, /Rapat Evaluasi Q4 & Rencana <2027>/);
  assert.match(text, /9 Oktober 2026/);
  assert.match(text, /Tim membahas progres rilis/);
  assert.match(text, /Rilis fitur ekspor dijadwalkan minggu depan/);
  assert.match(text, /Siapkan dokumen pengujian akhir/);
  assert.match(text, /Tenggat: Belum disebut/);
  assert.match(text, /Revisi transkrip terbaru/);
  assert.match(text, /Pembicara 1/);
});

test("buildMeetingPdf paginates long transcripts into multiple pages", () => {
  const longTranscript = Array.from({ length: 120 }, (_, i) => `Baris transkrip nomor ${i + 1} untuk pengujian halaman ganda.`).join("\n");
  const pdf = buildMeetingPdf({ ...sampleExport, transcript: longTranscript, speakerSegments: null });
  const text = Buffer.from(pdf).toString("latin1");
  const pageMatches = text.match(/\/Type \/Page\b/g) ?? [];

  assert.ok(pageMatches.length >= 2, `expected at least 2 pages, got ${pageMatches.length}`);
});

test("buildMeetingDocx generates a valid OpenXML DOCX archive with escaped XML and draft warning", () => {
  const docx = buildMeetingDocx(sampleExport);
  assert.equal(docx[0], 0x50); // P
  assert.equal(docx[1], 0x4b); // K

  const entries = extractZipEntries(docx);
  assert.ok(entries.has("[Content_Types].xml"));
  assert.ok(entries.has("_rels/.rels"));
  assert.ok(entries.has("word/_rels/document.xml.rels"));
  assert.ok(entries.has("word/document.xml"));

  const docXml = entries.get("word/document.xml") ?? "";
  assert.match(docXml, /Draf — periksa sebelum digunakan/);
  assert.match(docXml, /Rapat Evaluasi Q4 &amp; Rencana &lt;2027&gt;/);
  assert.match(docXml, /9 Oktober 2026/);
  assert.match(docXml, /Tim membahas progres rilis/);
  assert.match(docXml, /Rilis fitur ekspor dijadwalkan minggu depan/);
  assert.match(docXml, /Siapkan dokumen pengujian akhir/);
  assert.match(docXml, /Revisi transkrip terbaru/);
  assert.match(docXml, /Pembicara 1/);
});
