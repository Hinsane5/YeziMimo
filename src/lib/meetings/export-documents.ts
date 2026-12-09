import { deflateRawSync } from "node:zlib";
import {
  DRAFT_EXPORT_NOTICE,
  formatActionItemLabel,
  formatMeetingDateLabel,
  type MeetingExportData,
} from "@/lib/meetings/export";
import { formatSegmentTimestamp } from "@/lib/meetings/speaker-segments";

type DocumentBlock =
  | { kind: "title"; text: string }
  | { kind: "meta"; text: string }
  | { kind: "notice"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullet"; text: string; indent?: number };

function buildDocumentBlocks({ title, meetingDate, notes, transcript, speakerSegments }: MeetingExportData): DocumentBlock[] {
  const blocks: DocumentBlock[] = [
    { kind: "title", text: title },
    { kind: "meta", text: `Tanggal: ${formatMeetingDateLabel(meetingDate)}` },
    { kind: "notice", text: DRAFT_EXPORT_NOTICE },
    { kind: "heading", text: "Ringkasan" },
    { kind: "paragraph", text: notes.summary },
    { kind: "heading", text: "Keputusan" },
  ];

  if (notes.decisions.length > 0) {
    for (const item of notes.decisions) {
      blocks.push({ kind: "bullet", text: item.decision });
      blocks.push({ kind: "bullet", text: `Bukti transkrip: ${item.evidence_text}`, indent: 1 });
    }
  } else {
    blocks.push({ kind: "paragraph", text: "Belum ada keputusan yang dicatat." });
  }

  blocks.push({ kind: "heading", text: "Tindak lanjut" });
  if (notes.action_items.length > 0) {
    for (const item of notes.action_items) {
      blocks.push({ kind: "bullet", text: formatActionItemLabel(item) });
      blocks.push({ kind: "bullet", text: `Bukti transkrip: ${item.evidence_text}`, indent: 1 });
    }
  } else {
    blocks.push({ kind: "paragraph", text: "Belum ada tindak lanjut yang dicatat." });
  }

  const trimmedTranscript = transcript?.trim();
  if (trimmedTranscript) {
    blocks.push({ kind: "heading", text: "Transkrip rapat" });
    for (const line of trimmedTranscript.split(/\r?\n/)) {
      const cleanLine = line.trim();
      if (cleanLine) {
        blocks.push({ kind: "paragraph", text: cleanLine });
      }
    }
  }

  if (speakerSegments && speakerSegments.length > 0) {
    blocks.push({ kind: "heading", text: "Transkrip per pembicara" });
    for (const segment of speakerSegments) {
      blocks.push({
        kind: "bullet",
        text: `[${formatSegmentTimestamp(segment.start_sec)}–${formatSegmentTimestamp(segment.end_sec)}] ${segment.speaker}: ${segment.text}`,
      });
    }
  }

  return blocks;
}

// --- PDF 1.4 generator (Type1 Helvetica / Helvetica-Bold, multi-page) ---

function sanitizePdfText(input: string): string {
  return input
    .replace(/\u2014|\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function escapePdfLiteral(input: string): string {
  return sanitizePdfText(input)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text).trim();
  if (!clean) return [""];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const slice = word.slice(i, i + maxChars);
          if (slice.length === maxChars) {
            lines.push(slice);
          } else {
            current = slice;
          }
        }
      }
      continue;
    }

    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = "";
        for (let i = 0; i < word.length; i += maxChars) {
          const slice = word.slice(i, i + maxChars);
          if (slice.length === maxChars) {
            lines.push(slice);
          } else {
            current = slice;
          }
        }
      }
    }
  }

  if (current) lines.push(current);
  return lines;
}

type PdfLineSpec = {
  font: "F1" | "F2";
  size: number;
  x: number;
  text: string;
  spaceBefore: number;
  lineHeight: number;
};

function layoutPdfLines(blocks: DocumentBlock[]): PdfLineSpec[] {
  const result: PdfLineSpec[] = [];
  const marginX = 50;

  for (const block of blocks) {
    if (block.kind === "title") {
      const wrapped = wrapText(block.text, 54);
      wrapped.forEach((line, idx) => {
        result.push({ font: "F2", size: 16, x: marginX, text: line, spaceBefore: idx === 0 ? 0 : 0, lineHeight: 22 });
      });
    } else if (block.kind === "meta") {
      result.push({ font: "F1", size: 10, x: marginX, text: block.text, spaceBefore: 4, lineHeight: 14 });
    } else if (block.kind === "notice") {
      const wrapped = wrapText(block.text, 82);
      wrapped.forEach((line, idx) => {
        result.push({ font: "F2", size: 10, x: marginX, text: line, spaceBefore: idx === 0 ? 8 : 0, lineHeight: 15 });
      });
    } else if (block.kind === "heading") {
      result.push({ font: "F2", size: 12, x: marginX, text: block.text, spaceBefore: 14, lineHeight: 17 });
    } else if (block.kind === "bullet") {
      const indent = (block.indent ?? 0) * 16;
      const prefix = block.indent ? "  - " : "- ";
      const wrapped = wrapText(`${prefix}${block.text}`, Math.max(40, 82 - Math.floor(indent / 6)));
      wrapped.forEach((line, idx) => {
        result.push({ font: "F1", size: 10, x: marginX + indent, text: line, spaceBefore: idx === 0 ? 3 : 0, lineHeight: 14 });
      });
    } else {
      const wrapped = wrapText(block.text, 84);
      wrapped.forEach((line, idx) => {
        result.push({ font: "F1", size: 10, x: marginX, text: line, spaceBefore: idx === 0 ? 4 : 0, lineHeight: 14 });
      });
    }
  }

  return result;
}

export function buildMeetingPdf(data: MeetingExportData): Uint8Array {
  const lines = layoutPdfLines(buildDocumentBlocks(data));
  const pageHeight = 842; // A4
  const pageWidth = 595;
  const topMargin = 54;
  const bottomMargin = 54;

  const pages: string[][] = [];
  let currentOps: string[] = [];
  let cursorY = pageHeight - topMargin;

  for (const line of lines) {
    const needed = line.spaceBefore + line.lineHeight;
    if (cursorY - needed < bottomMargin && currentOps.length > 0) {
      pages.push(currentOps);
      currentOps = [];
      cursorY = pageHeight - topMargin;
    }
    cursorY -= line.spaceBefore + line.lineHeight;
    currentOps.push(`BT /${line.font} ${line.size} Tf ${line.x} ${cursorY} Td (${escapePdfLiteral(line.text)}) Tj ET`);
  }

  if (currentOps.length > 0 || pages.length === 0) {
    pages.push(currentOps);
  }

  // Objects:
  // 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Helvetica-Bold (F2)
  // For each page i: (5 + 2*i) = Page, (6 + 2*i) = Content stream
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    pageObjectIds.push(5 + i * 2);
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");

  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = 5 + i * 2;
    const contentObjId = 6 + i * 2;
    const stream = pages[i].join("\n");
    const streamBytes = Buffer.byteLength(stream, "latin1");

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(`${contentObjId} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj\n`);
  }

  const header = "%PDF-1.4\n";
  const chunks: Buffer[] = [Buffer.from(header, "latin1")];
  const offsets: number[] = [0];
  let currentOffset = chunks[0].byteLength;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, "latin1");
    chunks.push(buf);
    currentOffset += buf.byteLength;
  }

  const xrefOffset = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  xrefLines.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  chunks.push(Buffer.from(xrefLines.join(""), "latin1"));

  return new Uint8Array(Buffer.concat(chunks));
}

// --- OpenXML DOCX generator (pure TypeScript + node:zlib deflate) ---

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildDocxParagraph(block: DocumentBlock): string {
  const escaped = escapeXml(block.text);
  if (block.kind === "title") {
    return `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
  }
  if (block.kind === "meta") {
    return `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
  }
  if (block.kind === "notice") {
    return `<w:p><w:pPr><w:spacing w:before="80" w:after="160"/></w:pPr><w:r><w:rPr><w:b/><w:i/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
  }
  if (block.kind === "heading") {
    return `<w:p><w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
  }
  if (block.kind === "bullet") {
    const leftIndent = block.indent ? 720 : 360;
    const prefix = block.indent ? "◦ " : "• ";
    return `<w:p><w:pPr><w:ind w:left="${leftIndent}"/><w:spacing w:after="60"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(prefix)}${escaped}</w:t></w:r></w:p>`;
  }
  return `<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = Buffer.from(file.name, "utf8");
    const uncompressed = Buffer.from(file.content, "utf8");
    const compressed = deflateRawSync(uncompressed);
    const checksum = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.byteLength, 18);
    localHeader.writeUInt32LE(uncompressed.byteLength, 22);
    localHeader.writeUInt16LE(nameBytes.byteLength, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBytes, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.byteLength, 20);
    centralHeader.writeUInt32LE(uncompressed.byteLength, 24);
    centralHeader.writeUInt16LE(nameBytes.byteLength, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.byteLength + nameBytes.byteLength + compressed.byteLength;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.byteLength, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localParts, ...centralParts, eocd]));
}

export function buildMeetingDocx(data: MeetingExportData): Uint8Array {
  const paragraphs = buildDocumentBlocks(data).map(buildDocxParagraph).join("");
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${paragraphs}<w:sectPr/></w:body>` +
    "</w:document>";

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    "</Types>";

  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    "</Relationships>";

  const documentRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

  return buildZipArchive([
    { name: "[Content_Types].xml", content: contentTypesXml },
    { name: "_rels/.rels", content: relsXml },
    { name: "word/_rels/document.xml.rels", content: documentRelsXml },
    { name: "word/document.xml", content: documentXml },
  ]);
}
