---
name: arabic-side-by-side-translation
description: Translates any document into Modern Standard Arabic and lays the result out as a bilingual two-column document (original in column 1, Arabic translation in column 2, aligned row by row on every page). Use this whenever the user wants a document "translated to Arabic," a "bilingual" or "side-by-side" version, a "parallel" English/Arabic doc, or explicitly asks for a two-column translation layout — even if they just paste raw text in chat, forward a .docx/.pptx/.xlsx/.pdf, or link to a webpage. Handles charts, infographics, and diagrams by keeping the original graphic untouched and translating only the surrounding labels/captions. Do NOT use the older "document-translation-to-arabic" skill for this — that one just translates in place and does not produce the two-column layout.
---

# Arabic Side-by-Side (Bilingual) Translation

Produces a single document where every page shows two columns: the source content on the left (or right — see RTL note below), and its Modern Standard Arabic (MSA) translation next to it, row-aligned so the reader can compare paragraph-by-paragraph.

This skill does the translating itself — Claude reads the source text and writes the Arabic directly. There is no external translation API involved; the scripts in this skill only handle document assembly (turning already-translated pairs of text into a laid-out DOCX/PDF), never the translation itself. Translate faithfully into MSA (not a dialect) unless the user asks for a specific dialect.

## When to reach for this vs. other skills

- Plain "translate this to Arabic" with no mention of layout → the simpler `document-translation-to-arabic` skill (in-place translation) is more appropriate.
- Anything implying the person wants to **compare** original and translation, review it, or hand it to someone bilingual → this skill.

## Workflow

### 1. Get the source content and its structure

The source can arrive several ways — read it with whatever tool fits:

- **Pasted text in chat** — use it directly.
- **.docx** — use the `docx` skill (`pandoc -t markdown file.docx`, or read `word/document.xml` for finer structure) to pull out headings, paragraphs, list items, tables, and embedded images in reading order.
- **.pptx** — use the `pptx` skill to pull slide text (titles, body placeholders, text boxes) and exported slide images. Treat each slide's text as one block; keep native chart/SmartArt objects as images.
- **.xlsx** — use the `xlsx` skill; treat the sheet as a table (or several, one per used range) rather than free text — the row/column structure is the "content unit," not each cell individually.
- **.pdf** — use the `pdf-reading` skill to extract text, plus rasterize pages that are mostly graphical (infographics/scanned pages) so you can see what needs a translated caption.
- **A webpage URL** — fetch it and work from the rendered text, ignoring nav/boilerplate chrome.

Whatever the source, end up with an ordered list of **content units** — this is what the build script consumes. Don't flatten everything into one paragraph: preserve headings, paragraph breaks, list items, table rows, and images as distinct units, in their original order. This is what keeps the two columns meaningfully aligned — a heading should sit next to its translated heading, not drift down next to unrelated body text.

### 2. Translate each unit into Arabic

Translate the text of each unit yourself, unit by unit, into Modern Standard Arabic. Keep numbers, proper nouns, units, and any code/variable-like tokens as the user would expect (transliterate proper nouns sensibly; don't translate brand names, file names, or code). If a heading or list item is short, keep the translation similarly terse rather than padding it — long translations of short originals throw off the row alignment.

### 3. Handle charts, infographics, and diagrams

The instruction to "keep them as is and translate the available labels" means:

- **The graphic itself is never redrawn or edited.** Whatever image bytes came from the source (a chart export, a screenshot, a SmartArt render, an infographic) go into *both* columns unchanged, at the same row, so the visual stays identical side by side.
- **Translate whatever text is available alongside it**, not text baked into the pixels:
  - If the source format exposes editable labels (a native PPTX/XLSX chart's title, axis titles, legend, data labels; a docx SmartArt's text nodes; a figure caption), translate those and place them as a small labeled list under the image in the Arabic column (e.g., "Title: ... / X-axis: ... / Legend: ..."). Do not attempt to re-render the chart with translated axis text in place — that requires rebuilding the chart object and is out of scope; a translated label list next to the untouched image is the reliable, honest result.
  - If the image is a flat raster (screenshot, scanned diagram, infographic with no accompanying text) with no extractable labels, add a one-line note in the Arabic column such as "(الرسم كما هو في المصدر — لا توجد تسميات نصية منفصلة للترجمة)" — don't invent labels by guessing from the pixels.
- Treat each image as its own content unit (type `"image"` in the build script's input), captioned on both sides.

### 4. Build the two-column document

Use `scripts/build_bilingual_docx.js` — it takes a JSON description of the content units (see schema below) and produces a DOCX with one continuous two-column table running through the whole document, so every page naturally shows both columns. Do not use Word's native multi-column *section* feature for this — that flows text independently per column and will not keep the original and its translation on the same row. A table is what keeps them locked together.

```bash
cd /home/claude   # or wherever you're building
node <skill_path>/scripts/build_bilingual_docx.js input.json output.docx
```

**Input JSON schema** (`input.json`):

```json
{
  "title": "Optional document title",
  "left_language": "English",
  "right_language": "Arabic",
  "column_headers": true,
  "rows": [
    { "type": "heading", "level": 1, "original": "Executive Summary", "translated": "الملخص التنفيذي" },
    { "type": "paragraph", "original": "Revenue grew 12% year over year.", "translated": "نما الإيراد بنسبة 12٪ على أساس سنوي." },
    { "type": "list", "style": "bullet", "items": [
      { "original": "Reduce churn", "translated": "تقليل معدل التسرب" },
      { "original": "Expand into new markets", "translated": "التوسع في أسواق جديدة" }
    ]},
    { "type": "table", "original_rows": [["Region","Q1","Q2"],["North","10","12"]], "translated_rows": [["المنطقة","الربع 1","الربع 2"],["الشمال","10","12"]] },
    { "type": "image", "path": "figures/chart1.png", "caption_original": "Fig 1: Revenue by region", "caption_translated": "الشكل 1: الإيراد حسب المنطقة", "labels_translated": "Title: الإيراد حسب المنطقة | X-axis: الربع | Legend: الشمال، الجنوب" }
  ]
}
```

Row types: `heading` (levels 1–3), `paragraph`, `list` (`style`: `bullet` or `number`), `table` (parallel 2D arrays, same dimensions on both sides), `image` (`path` relative to the JSON file's directory; `labels_translated` is optional, omit it entirely for images with no extractable labels rather than leaving it empty).

The script:
- Sets the right (Arabic) column's paragraphs to right-to-left with right alignment, and the left column to left-to-right — regardless of which side is which, each column's own direction is set correctly rather than assuming the whole page is one direction.
- Uses "Arial" for both columns by default (renders Arabic correctly under LibreOffice/Word and is a safe cross-platform default); pass `--font "<name>"` to override if the user has a house font.
- Embeds each image identically in both cells of its row.
- Keeps table units as nested tables inside the row's cells so multi-row source tables don't break the outer two-column structure.

### 5. Verify before delivering

Same discipline as the `docx` skill: render it and actually look at it before handing it over — Arabic text direction and alignment issues are easy to miss without visual inspection.

```bash
python /mnt/skills/public/docx/scripts/office/soffice.py --headless --convert-to pdf output.docx
pdftoppm -jpeg -r 100 output.pdf page
```

View a couple of pages (`view` tool) and check: the Arabic column reads right-to-left and is right-aligned, rows line up (original and translation for the same idea sit side by side, not offset by a page), images appear identically in both columns, and no text is visibly cut off by the column width.

The `soffice.py --convert-to pdf` step above **is** the PDF deliverable — no separate PDF-specific build step is needed; DOCX and PDF are produced from the same source.

### 6. Deliver both files

Copy the final `.docx` and the converted `.pdf` to `/mnt/user-data/outputs/` and present both with `present_files`.

## RTL handling — what the script actually does

Getting the Arabic column merely "right-aligned" is not the same as making it correctly RTL. This skill's build script handles RTL at several levels, not just alignment:

- **Paragraph direction**: every Arabic-column paragraph is built with both `bidirectional: true` and `rightToLeft: true` (not alignment alone) — this is what makes punctuation, mixed Arabic/Latin-numeral runs, and line-start behavior read correctly, not just the block position on the page.
- **List/bullet markers**: the marker character is placed at the *start* of the string, not appended. In an RTL paragraph the first character in a run renders at the rightmost position (RTL text starts from the right and flows left), so a leading marker lands at the correct start-of-line edge — the right edge for Arabic, matching how a native RTL document places bullets. Docx's built-in numbering XML was deliberately avoided for this because it doesn't reliably flip marker position per paragraph direction; a literal leading marker character does, consistently, across Word and LibreOffice.
- **Per-column direction, not per-page**: the original column stays LTR and the Arabic column stays RTL independently — the skill never assumes the whole page or whole table takes on one direction, which matters once you have numbers, table headers, or file names mixed into the Arabic text.
- **Column order is fixed regardless of direction**: original always in column 1 (left), Arabic always in column 2 (right) — per the reading-vs-layout distinction, this is a *parallel document* convention (original then translation), not a full RTL page mirror, so the columns don't swap sides just because the right-hand content is RTL.
- **Table cells inherit the same column's direction**: a nested table's translated-side cells use the RTL paragraph settings too, so a table row doesn't read LTR while everything around it reads RTL.

If a future revision needs Eastern Arabic-Indic numerals instead of Western digits (0–9 vs ٠–٩), or true native list numbering restart/indentation control, those are the next things to add — flag it if the user needs either.

## Notes on scope

- This produces a **reading/reference** document, not a re-editable translated original — if the user later wants the Arabic-only version reflowed into the exact original layout (e.g., replacing pptx slide text in place), that's the `document-translation-to-arabic` skill's job, not this one.
- Very large sources (100+ page PDFs, huge spreadsheets) should be chunked: build and verify a section at a time rather than assembling one giant JSON blindly, so a formatting mistake doesn't ruin a 200-row table.
