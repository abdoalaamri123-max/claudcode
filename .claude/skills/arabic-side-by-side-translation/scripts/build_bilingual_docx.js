#!/usr/bin/env node
/**
 * build_bilingual_docx.js
 *
 * Builds a two-column bilingual DOCX (original | translation) from a JSON
 * content spec. See SKILL.md for the schema and design rationale.
 *
 * Usage:
 *   node build_bilingual_docx.js input.json output.docx [--font "Arial"]
 */

const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow,
  TableCell, WidthType, AlignmentType, ImageRun, BorderStyle, VerticalAlign,
} = require("docx");

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error("Usage: node build_bilingual_docx.js input.json output.docx [--font \"Arial\"]");
  process.exit(1);
}
const inputPath = args[0];
const outputPath = args[1];
const fontFlagIdx = args.indexOf("--font");
const fontName = fontFlagIdx !== -1 ? args[fontFlagIdx + 1] : "Arial";

const spec = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const baseDir = path.dirname(path.resolve(inputPath));

// US Letter, DXA units (1440 per inch). 1" margins each side -> 9360 DXA usable width.
const PAGE_WIDTH = 12240;
const MARGIN = 1440;
const USABLE_WIDTH = PAGE_WIDTH - MARGIN * 2;
const COL_WIDTH = Math.floor(USABLE_WIDTH / 2);
const CELL_MARGIN = 120;

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const THIN_BORDER = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const CELL_BORDERS = {
  top: THIN_BORDER, bottom: THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER,
};

function leftPara(children, opts = {}) {
  return new Paragraph({
    children,
    alignment: AlignmentType.LEFT,
    bidirectional: false,
    heading: opts.heading,
    spacing: { after: 120 },
  });
}

function rightPara(children, opts = {}) {
  return new Paragraph({
    children,
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    heading: opts.heading,
    spacing: { after: 120 },
    rightToLeft: true,
  });
}

function run(text, opts = {}) {
  return new TextRun({
    text: text == null ? "" : String(text),
    font: fontName,
    bold: !!opts.bold,
    size: opts.size,
    rightToLeft: !!opts.rtl,
  });
}

const HEADING_MAP = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
};

function headingContent(row, translated) {
  const text = translated ? row.translated : row.original;
  const size = row.level === 1 ? 32 : row.level === 2 ? 26 : 24;
  const p = translated ? rightPara : leftPara;
  return [p([run(text, { bold: true, size, rtl: translated })], { heading: HEADING_MAP[row.level] || HeadingLevel.HEADING_3 })];
}

function paragraphContent(row, translated) {
  const text = translated ? row.translated : row.original;
  const p = translated ? rightPara : leftPara;
  return [p([run(text, { rtl: translated })])];
}

function listContent(row, translated) {
  // In an RTL paragraph, the first character of the run renders at the
  // rightmost position (RTL text starts from the right and flows left) —
  // so the marker must be the FIRST thing in the string on both sides for
  // it to sit at the correct start-of-line edge (right edge for Arabic,
  // left edge for the original). We don't rely on docx's native numbering
  // XML here because it doesn't reliably flip marker position per-paragraph
  // direction; a literal marker character at the start of the run does.
  return row.items.map((item, i) => {
    const text = translated ? item.translated : item.original;
    const marker = row.style === "number" ? `${i + 1}.  ` : "•  ";
    const p = translated ? rightPara : leftPara;
    return p([run(marker + text, { rtl: translated })]);
  });
}

function nestedTable(rows2d, translated) {
  if (!rows2d || rows2d.length === 0) return null;
  const nCols = rows2d[0].length;
  const colWidth = Math.floor((COL_WIDTH - CELL_MARGIN * 2) / nCols);
  const tableRows = rows2d.map((cells, rIdx) =>
    new TableRow({
      children: cells.map((cellText) => {
        const p = translated ? rightPara : leftPara;
        return new TableCell({
          width: { size: colWidth, type: WidthType.DXA },
          borders: CELL_BORDERS,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 60, bottom: 60, left: 80, right: 80 },
          shading: rIdx === 0 ? { fill: "EEEEEE" } : undefined,
          children: [p([run(cellText, { bold: rIdx === 0, rtl: translated })])],
        });
      }),
    })
  );
  return new Table({
    width: { size: COL_WIDTH - CELL_MARGIN * 2, type: WidthType.DXA },
    columnWidths: Array(nCols).fill(colWidth),
    rows: tableRows,
  });
}

function tableContent(row, translated) {
  const t = nestedTable(translated ? row.translated_rows : row.original_rows, translated);
  return t ? [t] : [leftPara([run("")])];
}

function imageContent(row, translated) {
  const imgPath = path.isAbsolute(row.path) ? row.path : path.join(baseDir, row.path);
  const content = [];
  if (fs.existsSync(imgPath)) {
    const ext = path.extname(imgPath).replace(".", "").toLowerCase();
    const type = ext === "jpg" ? "jpeg" : ext;
    const data = fs.readFileSync(imgPath);
    content.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            data,
            type,
            transformation: { width: Math.min(COL_WIDTH - CELL_MARGIN * 2, 280), height: 180 },
          }),
        ],
      })
    );
  } else {
    const p = translated ? rightPara : leftPara;
    content.push(p([run(`[image not found: ${row.path}]`, { rtl: translated })]));
  }
  const caption = translated ? row.caption_translated : row.caption_original;
  const p = translated ? rightPara : leftPara;
  if (caption) content.push(p([run(caption, { bold: true, size: 18, rtl: translated })]));
  if (translated && row.labels_translated) {
    content.push(rightPara([run(row.labels_translated, { size: 18, rtl: true })]));
  }
  return content;
}

function buildCellContent(row, translated) {
  switch (row.type) {
    case "heading":
      return headingContent(row, translated);
    case "paragraph":
      return paragraphContent(row, translated);
    case "list":
      return listContent(row, translated);
    case "table":
      return tableContent(row, translated);
    case "image":
      return imageContent(row, translated);
    default:
      throw new Error(`Unknown row type: ${row.type}`);
  }
}

const bodyRows = [];

if (spec.column_headers !== false) {
  bodyRows.push(
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: COL_WIDTH, type: WidthType.DXA },
          borders: CELL_BORDERS,
          shading: { fill: "DDEBF7" },
          margins: { top: CELL_MARGIN, bottom: CELL_MARGIN, left: CELL_MARGIN, right: CELL_MARGIN },
          children: [leftPara([run(spec.left_language || "Original", { bold: true })])],
        }),
        new TableCell({
          width: { size: COL_WIDTH, type: WidthType.DXA },
          borders: CELL_BORDERS,
          shading: { fill: "DDEBF7" },
          margins: { top: CELL_MARGIN, bottom: CELL_MARGIN, left: CELL_MARGIN, right: CELL_MARGIN },
          children: [rightPara([run(spec.right_language || "Arabic", { bold: true })])],
        }),
      ],
    })
  );
}

for (const row of spec.rows) {
  bodyRows.push(
    new TableRow({
      children: [
        new TableCell({
          width: { size: COL_WIDTH, type: WidthType.DXA },
          borders: CELL_BORDERS,
          verticalAlign: VerticalAlign.TOP,
          margins: { top: CELL_MARGIN, bottom: CELL_MARGIN, left: CELL_MARGIN, right: CELL_MARGIN },
          children: buildCellContent(row, false),
        }),
        new TableCell({
          width: { size: COL_WIDTH, type: WidthType.DXA },
          borders: CELL_BORDERS,
          verticalAlign: VerticalAlign.TOP,
          margins: { top: CELL_MARGIN, bottom: CELL_MARGIN, left: CELL_MARGIN, right: CELL_MARGIN },
          children: buildCellContent(row, true),
        }),
      ],
    })
  );
}

const mainTable = new Table({
  width: { size: USABLE_WIDTH, type: WidthType.DXA },
  columnWidths: [COL_WIDTH, COL_WIDTH],
  rows: bodyRows,
});

const docChildren = [];
if (spec.title) {
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.TITLE,
      children: [run(spec.title, { bold: true, size: 40 })],
      spacing: { after: 240 },
    })
  );
}
docChildren.push(mainTable);

const doc = new Document({
  sections: [
    {
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: 15840 },
          margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
        },
      },
      children: docChildren,
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(outputPath, buffer);
  console.log(`Wrote ${outputPath}`);
});
