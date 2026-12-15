/**
 * Minimal text-only PDF writer (A4, Helvetica 10pt) — no dependencies.
 * Latin-1 only; anything outside Latin-1 is replaced with '?'.
 */

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 42;
const FONT_SIZE = 10;
const LINE_H = 13;
const LINES_PER_PAGE = Math.floor((PAGE_H - 2 * MARGIN) / LINE_H);

function sanitize(line: string): string {
  return line
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrap(line: string, max: number): string[] {
  if (line.length <= max) return [line];
  const words = line.split(" ");
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) out.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function textToPdf(inputLines: string[]): Uint8Array {
  const lines: string[] = [];
  for (const raw of inputLines) {
    for (const l of wrap(raw, 95)) lines.push(l);
  }
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }
  if (pages.length === 0) pages.push([""]);

  // Object layout: 1 catalog, 2 pages, 3 font, then per page: page obj + content obj
  const pageObjNums = pages.map((_, i) => 4 + i * 2);
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  const addObj = (num: number, body: string) => {
    offsets[num] = pdf.length;
    pdf += `${num} 0 obj\n${body}\nendobj\n`;
  };
  addObj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  addObj(
    2,
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  );
  addObj(
    3,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  );
  pages.forEach((pageLines, i) => {
    const pageNum = pageObjNums[i];
    const contentNum = pageNum + 1;
    addObj(
      pageNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNum} 0 R >>`,
    );
    const stream = [
      "BT",
      `/F1 ${FONT_SIZE} Tf`,
      `${MARGIN} ${PAGE_H - MARGIN} Td`,
      `${LINE_H} TL`,
      ...pageLines.map((l) => `(${sanitize(l)}) Tj T*`),
      "ET",
    ].join("\n");
    addObj(
      contentNum,
      `<< /Length ${Uint8Array.from(stream, (c) => c.charCodeAt(0)).length} >>\nstream\n${stream}\nendstream`,
    );
  });
  const maxObj = 3 + pages.length * 2;
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${maxObj + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= maxObj; n++) {
    pdf += `${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxObj + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
