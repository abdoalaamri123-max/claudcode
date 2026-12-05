"""Post-process a docx-js output: put <w:pBdr> children in schema order (top, left, bottom, right, between, bar)."""
import re
import sys
import zipfile

ORDER = ["top", "left", "bottom", "right", "between", "bar"]


def reorder(match):
    inner = match.group(1)
    parts = {side: re.search(r"<w:%s [^>]*/>" % side, inner) for side in ORDER}
    return "<w:pBdr>" + "".join(parts[s].group(0) for s in ORDER if parts[s]) + "</w:pBdr>"


def main(path):
    with zipfile.ZipFile(path) as z:
        items = [(i.filename, z.read(i.filename)) for i in z.infolist() if not i.filename.endswith("/")]
    out = []
    for name, data in items:
        if name == "word/document.xml":
            data = re.sub(r"<w:pBdr>(.*?)</w:pBdr>", reorder, data.decode("utf-8"), flags=re.S).encode("utf-8")
        out.append((name, data))
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in out:
            z.writestr(name, data)


if __name__ == "__main__":
    main(sys.argv[1])
