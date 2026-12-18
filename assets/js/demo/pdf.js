const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 45;
const BODY_WIDTH = A4.width - 2 * MARGIN;
const encoder = new TextEncoder();
let fontPromise;

async function fetchAsset(name) {
  const response = await fetch(new URL(`../../fonts/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`Не удалось загрузить ${name}: HTTP ${response.status}`);
  return response;
}

async function loadFonts() {
  const metrics = await (await fetchAsset("golos-pdf-metrics.json")).json();
  return Promise.all(Object.values(metrics).map(async font => ({
    ...font,
    bytes: new Uint8Array(await (await fetchAsset(font.file)).arrayBuffer()),
  })));
}

class Pdf {
  objects = [];

  add(...parts) {
    return this.objects.push(parts);
  }

  stream(value, attributes = "") {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    return this.add(`<< /Length ${bytes.length} ${attributes}>>\nstream\n`, bytes, "\nendstream");
  }

  finish(root) {
    const chunks = [];
    let length = 0;
    function append(part) {
      const bytes = typeof part === "string" ? encoder.encode(part) : part;
      length += bytes.length;
      chunks.push(bytes);
    }
    append("%PDF-1.4\n");
    append(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const offsets = this.objects.map((parts, index) => {
      const offset = length;
      append(`${index + 1} 0 obj\n`);
      for (const part of parts) append(part);
      append("\nendobj\n");
      return offset;
    });
    const xref = length;
    const size = offsets.length + 1;
    const entries = offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`);
    append(`xref\n0 ${size}\n0000000000 65535 f \n${entries.join("")}`);
    append(`trailer\n<< /Size ${size} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: "application/pdf" });
  }
}

function hex(value) {
  return value.toString(16).padStart(4, "0");
}

function unicodeMap(glyphs) {
  const lines = [...glyphs].map(([character, { cid }]) => `<${hex(cid)}> <${hex(character.codePointAt(0))}>`);
  const groups = [];
  for (let index = 0; index < lines.length; index += 100) {
    const group = lines.slice(index, index + 100);
    groups.push(`${group.length} beginbfchar\n${group.join("\n")}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Golos-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${groups.join("\n")}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

function embedFont(pdf, font, label, stem) {
  const scale = units => Math.round(units * 1000 / font.unitsPerEm);
  const entries = Object.entries(font.glyphs);
  const cidToGid = new DataView(new ArrayBuffer(2 * (entries.length + 1)));
  // Разные символы могут иметь общий глиф. CID назначается символу, сохраняя текст в ToUnicode.
  const glyphs = new Map(entries.map(([character, [gid, advance]], index) => {
    const cid = index + 1;
    cidToGid.setUint16(cid * 2, gid);
    return [character, { cid, width: scale(advance) }];
  }));
  const program = pdf.stream(font.bytes, `/Length1 ${font.bytes.length} `);
  const descriptor = pdf.add(`<< /Type /FontDescriptor /FontName /${font.name} /Flags 32
/FontBBox [${font.bbox.map(scale).join(" ")}] /ItalicAngle 0 /Ascent ${scale(font.ascent)}
/Descent ${scale(font.descent)} /CapHeight ${scale(font.capHeight)} /StemV ${stem} /FontFile2 ${program} 0 R >>`);
  const cidMap = pdf.stream(new Uint8Array(cidToGid.buffer));
  const widths = [...glyphs.values()].map(glyph => glyph.width).join(" ");
  const descendant = pdf.add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name}
/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>
/FontDescriptor ${descriptor} 0 R /CIDToGIDMap ${cidMap} 0 R /W [1 [${widths}]] >>`);
  const unicode = pdf.stream(unicodeMap(glyphs));
  const ref = pdf.add(`<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H
/DescendantFonts [${descendant} 0 R] /ToUnicode ${unicode} 0 R >>`);
  function glyph(character) {
    const value = glyphs.get(character);
    if (!value) throw new Error(`Нет символа «${character}» в шрифте PDF`);
    return value;
  }
  return {
    label,
    ref,
    width(text, size) {
      return Array.from(text).reduce((sum, character) => sum + glyph(character).width, 0) * size / 1000;
    },
    encode(text) {
      return Array.from(text, character => hex(glyph(character).cid)).join("");
    },
  };
}

function wrap(text, font, size, maxWidth) {
  let line = "";
  const lines = [];
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.width(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (font.width(line + character, size) > maxWidth && line) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

function point(value) {
  return Number(value.toFixed(3));
}

function invoiceContents(invoice, regular, semibold) {
  const commands = [`q 1 g 0 0 ${A4.width} ${A4.height} re f Q`];
  let y = A4.height - MARGIN;

  function drawText(text, x, baseline, font, size, { gray = 0, matrix = "1 0 0 1" } = {}) {
    if (!text) return;
    commands.push(
      `BT /${font.label} ${size} Tf ${gray} g ${matrix} ${point(x)} ${point(baseline)} Tm <${font.encode(text)}> Tj ET`
    );
  }

  function paragraph(text, { font = regular, size = 11, right = false, gap = 4 } = {}) {
    for (const line of wrap(text, font, size, BODY_WIDTH)) {
      y -= size;
      const x = right ? MARGIN + BODY_WIDTH - font.width(line, size) : MARGIN;
      drawText(line, x, y, font, size);
      y -= 4;
    }
    y -= gap;
  }

  function table(rows, widths, { numeric = [], header = false } = {}) {
    const padding = 6;
    const size = 10;
    rows.forEach((row, index) => {
      const heading = header && index === 0;
      const font = heading ? semibold : regular;
      const cells = row.map((text, col) => wrap(text, font, size, widths[col] - 2 * padding));
      const rowHeight = Math.max(...cells.map(lines => lines.length)) * 14 + 2 * padding;
      let x = MARGIN;
      if (heading) {
        commands.push(`q 0.95 g ${MARGIN} ${point(y - rowHeight)} ${BODY_WIDTH} ${rowHeight} re f Q`);
      }
      cells.forEach((lines, col) => {
        const width = widths[col];
        commands.push(`q 0.75 G 0.5 w ${point(x)} ${point(y - rowHeight)} ${point(width)} ${rowHeight} re S Q`);
        lines.forEach((line, i) => {
          const left = numeric.includes(col) ? x + width - padding - font.width(line, size) : x + padding;
          drawText(line, left, y - padding - size - i * 14, font, size);
        });
        x += width;
      });
      y -= rowHeight;
    });
  }

  const stampSize = 87;
  const angle = Math.PI * 28 / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const stampWidth = semibold.width(invoice.watermark, stampSize);
  drawText(invoice.watermark, (A4.width - stampWidth * cos) / 2, (A4.height - stampWidth * sin) / 2,
    semibold, stampSize, { gray: 0.87, matrix: [cos, sin, -sin, cos].map(point).join(" ") });

  paragraph(invoice.bankOwner, { size: 10, gap: 2 });
  table(invoice.bankRows, [BODY_WIDTH - 195, 55, 140]);
  y -= 23;
  paragraph(invoice.title, { font: semibold, size: 16, gap: 8 });
  for (const line of [...invoice.parties, invoice.basis]) paragraph(line);
  y -= 6;
  const columns = [28, BODY_WIDTH - 298, 45, 38, 86, 101];
  table([invoice.table.headers, ...invoice.table.rows], columns, { numeric: invoice.table.numeric, header: true });
  y -= 9;
  invoice.totals.forEach((line, index) => {
    const font = index === invoice.totals.length - 1 ? semibold : regular;
    paragraph(line, { font, right: true, gap: 0 });
  });
  y -= 9;
  paragraph(invoice.summary);
  paragraph(invoice.words, { font: semibold });
  y -= 14;
  invoice.signatures.forEach(({ label, line }, index) => {
    const x = MARGIN + index * BODY_WIDTH / 2;
    drawText(label, x, y, semibold, 11);
    drawText(line, x, y - 17, regular, 11);
  });
  return commands.join("\n");
}

export async function makeInvoicePdf(invoice) {
  fontPromise ??= loadFonts().catch(error => {
    fontPromise = undefined;
    throw error;
  });
  const [regularFont, semiboldFont] = await fontPromise;
  const pdf = new Pdf();
  const regular = embedFont(pdf, regularFont, "F1", 80);
  const semibold = embedFont(pdf, semiboldFont, "F2", 110);
  const contents = pdf.stream(invoiceContents(invoice, regular, semibold));
  const pages = pdf.add();
  const page = pdf.add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${A4.width} ${A4.height}]
/Resources << /Font << /F1 ${regular.ref} 0 R /F2 ${semibold.ref} 0 R >> >> /Contents ${contents} 0 R >>`);
  pdf.objects[pages - 1] = [`<< /Type /Pages /Count 1 /Kids [${page} 0 R] >>`];
  const root = pdf.add(`<< /Type /Catalog /Pages ${pages} 0 R >>`);
  return pdf.finish(root);
}
