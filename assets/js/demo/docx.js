const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE_RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const encoder = new TextEncoder();
const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
const SIDE_MARGIN = 950;
const BODY_WIDTH = PAGE_WIDTH - 2 * SIDE_MARGIN;

function xmlText(text) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  return text.replace(/[&<>"']/g, character => entities[character]);
}

function paragraph(text, { align = "left", before = 0, after = 85, size = 22, bold = false } = {}) {
  return `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/><w:jc w:val="${align}"/></w:pPr>
  <w:r><w:rPr>${bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/></w:rPr>
  <w:t xml:space="preserve">${xmlText(text)}</w:t></w:r></w:p>`;
}

function table(widths, rows, { borders = false, header = false } = {}) {
  const lines = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map(side => `<w:${side} w:val="single" w:sz="4" w:color="CCCCCC"/>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${BODY_WIDTH}" w:type="dxa"/>
  ${borders ? `<w:tblBorders>${lines}</w:tblBorders>` : ""}<w:tblLayout w:type="fixed"/></w:tblPr>
  <w:tblGrid>${widths.map(width => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>
  ${rows.map((row, index) => {
    const heading = header && index === 0;
    const cells = row.map((body, col) => `<w:tc><w:tcPr><w:tcW w:w="${widths[col]}" w:type="dxa"/>
      ${heading ? '<w:shd w:fill="F2F2F2"/>' : ""}
      </w:tcPr>${body}</w:tc>`).join("");
    return `<w:tr><w:trPr><w:cantSplit/>${heading ? "<w:tblHeader/>" : ""}</w:trPr>${cells}</w:tr>`;
  }).join("")}</w:tbl>`;
}

function partySignatures(contract) {
  const widths = [BODY_WIDTH / 2, BODY_WIDTH / 2];
  const details = contract.signatures.map(signature =>
    paragraph(signature.label, { bold: true }) +
    signature.details.map(line => paragraph(line, { size: 20, after: 40 })).join("")
  );
  const signatures = contract.signatures.map(signature => paragraph(signature.line, { before: 130 }));
  return table(widths, [details, signatures]);
}

function documentXml(contract) {
  const widths = [560, 4000, 800, 750, 1720, BODY_WIDTH - 7830];
  const rows = [contract.table.headers, ...contract.table.rows].map((row, rowIndex) =>
    row.map((cell, index) => paragraph(cell, {
      align: contract.table.numeric.includes(index) ? "right" : "left",
      bold: rowIndex === 0,
      size: 20,
      before: 70,
      after: 70,
    }))
  );
  const [place, date] = contract.placeDate;
  return `${XML}<w:document xmlns:w="${WORD}" xmlns:r="${OFFICE_RELS}"><w:body>
${paragraph(contract.title, { bold: true, size: 32, align: "center", after: 190 })}
${table([BODY_WIDTH / 2, BODY_WIDTH / 2], [[paragraph(place), paragraph(date, { align: "right" })]])}
${paragraph(contract.introduction, { before: 140, after: 170 })}
${table(widths, rows, { borders: true, header: true })}
${contract.totals.map((line, index) => paragraph(line, {
    align: "right", bold: index === 0, before: index === 0 ? 130 : 0,
  })).join("")}
${paragraph(contract.words, { bold: true, before: 85 })}
${paragraph(contract.payment, { after: 245 })}
${paragraph(contract.signaturesTitle, { bold: true, after: 100 })}
${partySignatures(contract)}
<w:sectPr><w:headerReference w:type="default" r:id="rId2"/>
<w:pgSz w:w="${PAGE_WIDTH}" w:h="${PAGE_HEIGHT}"/>
<w:pgMar w:top="1020" w:right="${SIDE_MARGIN}" w:bottom="950" w:left="${SIDE_MARGIN}"
  w:header="420" w:footer="420" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;
}

function watermarkXml(text) {
  return `${XML}<w:hdr xmlns:w="${WORD}" xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word">
<w:p><w:r><w:pict>
<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800"
  path="m@7,l@8,m@5,21600l@6,21600e">
  <v:formulas>
    <v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/>
    <v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/>
    <v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/>
    <v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/>
    <v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/>
  </v:formulas>
  <v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800"
    o:connectangles="270,180,90,0"/>
  <v:textpath on="t" fitshape="t"/>
  <v:handles><v:h position="#0,bottomRight" xrange="6629,14971"/></v:handles>
  <o:lock v:ext="edit" text="t" shapetype="t"/>
</v:shapetype>
<v:shape id="PowerPlusWaterMarkObject1" o:spid="_x0000_s2049" type="#_x0000_t136"
  style="position:absolute;margin-left:0;margin-top:0;width:335pt;height:98pt;rotation:315;z-index:-251654144;mso-position-horizontal:center;mso-position-horizontal-relative:page;mso-position-vertical:center;mso-position-vertical-relative:page"
  fillcolor="#C4C4C4" stroked="f">
  <v:fill opacity="0.5"/>
  <v:textpath style="font-family:&quot;Arial&quot;;font-size:1pt" string="${xmlText(text)}"/>
  <w10:wrap anchorx="page" anchory="page"/>
</v:shape>
</w:pict></w:r></w:p></w:hdr>`;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(parts) {
  const records = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  const dosDate = 33; // 1 января 1980, минимальная дата ZIP.
  for (const [path, text] of Object.entries(parts)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    records.push(local.buffer, name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, dosDate, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    directory.push(entry.buffer, name);
    directorySize += entry.byteLength + name.length;
    offset += local.byteLength + name.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  const count = Object.keys(parts).length;
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...records, ...directory, end.buffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

export function makeContractDocx(contract) {
  return zipStored({
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
</Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${PACKAGE_RELS}">
<Relationship Id="rId1" Type="${OFFICE_RELS}/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    "word/document.xml": documentXml(contract),
    "word/styles.xml": `${XML}<w:styles xmlns:w="${WORD}">
<w:docDefaults>
  <w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>
    <w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault>
  <w:pPrDefault><w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults></w:styles>`,
    "word/_rels/document.xml.rels": `${XML}<Relationships xmlns="${PACKAGE_RELS}">
<Relationship Id="rId1" Type="${OFFICE_RELS}/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="${OFFICE_RELS}/header" Target="header1.xml"/>
</Relationships>`,
    "word/header1.xml": watermarkXml(contract.watermark),
  });
}
