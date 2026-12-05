#!/usr/bin/env bash
# Builds the proposal: Word file (LRM bidi marks, safest in Word) and PDF (isolate marks, cleanest in LibreOffice).
set -euo pipefail
cd "$(dirname "$0")"
SOFFICE_PY="${SOFFICE_PY:-$HOME/.claude/skills/docx/scripts/office/soffice.py}"
TMP="$(mktemp -d)"
CIT_MODE=lrm OUT=../Murshid-Proposal-AR.docx node proposal.js
python3 fix_docx.py ../Murshid-Proposal-AR.docx
CIT_MODE=iso OUT="$TMP/Murshid-Proposal-AR.docx" node proposal.js
python3 fix_docx.py "$TMP/Murshid-Proposal-AR.docx"
python3 "$SOFFICE_PY" --headless --convert-to pdf --outdir "$TMP" "$TMP/Murshid-Proposal-AR.docx" >/dev/null 2>&1
cp "$TMP/Murshid-Proposal-AR.pdf" ../Murshid-Proposal-AR.pdf
echo "built ../Murshid-Proposal-AR.docx and ../Murshid-Proposal-AR.pdf"
