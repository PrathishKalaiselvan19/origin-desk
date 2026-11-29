"""Ingest: get uniform text + word positions out of every PDF and image.

Native extraction where a text layer exists, OCR where it does not. Results are cached
per file hash, so re-running the pipeline is instant and the demo is exactly reproducible.

Word boxes are normalised to 0..1 of the page, so the browser can draw a highlight
overlay without knowing the rendered image size.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "Data"
INVENTORY = DATA / "_inventory.json"
CACHE = ROOT / "artifacts" / "text"

TESSERACT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
OCR_DPI = 300
# A page with fewer than this many characters is treated as image-only.
MIN_TEXT_CHARS = 50


@dataclass(frozen=True)
class Word:
    text: str
    x0: float
    y0: float
    x1: float
    y1: float

    def as_tuple(self) -> tuple[str, float, float, float, float]:
        return (self.text, self.x0, self.y0, self.x1, self.y1)


@dataclass
class Page:
    number: int
    text: str
    words: list[Word] = field(default_factory=list)
    method: str = "native"  # 'native' | 'ocr' | 'none'
    lang: str = "eng"

    def to_dict(self) -> dict:
        return {
            "number": self.number,
            "text": self.text,
            "words": [w.as_tuple() for w in self.words],
            "method": self.method,
            "lang": self.lang,
        }

    @classmethod
    def from_dict(cls, raw: dict) -> "Page":
        return cls(
            number=raw["number"],
            text=raw["text"],
            words=[Word(*w) for w in raw.get("words", [])],
            method=raw.get("method", "native"),
            lang=raw.get("lang", "eng"),
        )


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _configure_tesseract() -> None:
    import pytesseract

    if Path(TESSERACT).exists():
        pytesseract.pytesseract.tesseract_cmd = TESSERACT


def _ocr_page(image, lang: str) -> tuple[str, list[Word]]:
    """OCR a PIL image, returning text plus normalised word boxes."""
    import pytesseract
    from pytesseract import Output

    width, height = image.size
    if width == 0 or height == 0:
        return "", []
    data = pytesseract.image_to_data(
        image, lang=lang, output_type=Output.DICT, config="--psm 3"
    )
    words: list[Word] = []
    pieces: list[str] = []
    for i, token in enumerate(data["text"]):
        token = (token or "").strip()
        if not token:
            continue
        try:
            conf = float(data["conf"][i])
        except (TypeError, ValueError):
            conf = -1.0
        if conf < 0:
            continue
        left, top = data["left"][i], data["top"][i]
        w, h = data["width"][i], data["height"][i]
        words.append(
            Word(
                token,
                x0=left / width,
                y0=top / height,
                x1=(left + w) / width,
                y1=(top + h) / height,
            )
        )
        pieces.append(token)
    return " ".join(pieces), words


def _pdf_pages(path: Path, lang_hint: str) -> list[Page]:
    import pymupdf
    from PIL import Image

    pages: list[Page] = []
    with pymupdf.open(path) as doc:
        for index, page in enumerate(doc, start=1):
            rect = page.rect
            pw, ph = rect.width or 1.0, rect.height or 1.0
            text = page.get_text().strip()

            if len(text) >= MIN_TEXT_CHARS:
                words = [
                    Word(
                        w[4],
                        x0=max(0.0, w[0] / pw),
                        y0=max(0.0, w[1] / ph),
                        x1=min(1.0, w[2] / pw),
                        y1=min(1.0, w[3] / ph),
                    )
                    for w in page.get_text("words")
                    if w[4].strip()
                ]
                pages.append(Page(index, text, words, "native", lang_hint))
                continue

            # No usable text layer: render and OCR.
            pix = page.get_pixmap(dpi=OCR_DPI)
            image = Image.open(io.BytesIO(pix.tobytes("png")))
            ocr_text, ocr_words = _ocr_page(image, lang_hint)
            pages.append(
                Page(index, ocr_text or text, ocr_words, "ocr" if ocr_text else "none", lang_hint)
            )
    return pages


def _image_pages(path: Path, lang_hint: str) -> list[Page]:
    from PIL import Image

    with Image.open(path) as image:
        rgb = image.convert("RGB")
        text, words = _ocr_page(rgb, lang_hint)
    return [Page(1, text, words, "ocr" if text else "none", lang_hint)]


def _lang_for(entry: dict) -> str:
    """Pick one OCR language deliberately; fra for the Québec supplier folder."""
    if entry.get("lang") == "fr":
        return "fra"
    if "/Alumarel_FR/" in entry.get("path", "") or entry.get("name", "").startswith(
        ("Facture_", "facture_", "Certificat", "Bon_de", "Fiche_")
    ):
        return "fra"
    return "eng"


def load_inventory() -> dict:
    if not INVENTORY.exists():
        raise FileNotFoundError(
            f"{INVENTORY} missing — run: .venv\\Scripts\\python.exe tools\\inventory.py"
        )
    return json.loads(INVENTORY.read_text(encoding="utf-8"))


def ingest_file(rel_path: str, entry: dict, use_cache: bool = True) -> list[Page]:
    """Return pages for one file, using the on-disk cache when the bytes are unchanged."""
    abs_path = ROOT / rel_path
    digest = entry.get("sha256") or _sha256(abs_path)
    cache_file = CACHE / f"{digest}.json"

    if use_cache and cache_file.exists():
        try:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
            return [Page.from_dict(p) for p in cached["pages"]]
        except (json.JSONDecodeError, KeyError):
            pass  # corrupt cache is not fatal; fall through and rebuild

    suffix = abs_path.suffix.lower()
    lang = _lang_for(entry)
    _configure_tesseract()

    if suffix == ".pdf":
        pages = _pdf_pages(abs_path, lang)
    elif suffix in {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}:
        pages = _image_pages(abs_path, lang)
    else:
        # Office formats are read structurally elsewhere; ingest only records the path.
        return []

    CACHE.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(
        json.dumps({"path": rel_path, "pages": [p.to_dict() for p in pages]}, ensure_ascii=False),
        encoding="utf-8",
    )
    return pages


def ingest_scope(paths: list[str], use_cache: bool = True) -> dict[str, list[Page]]:
    """Ingest several files, reporting progress on stderr so the CLI stays pipeable."""
    inventory = load_inventory()
    by_path = {f["path"]: f for f in inventory["files"]}
    out: dict[str, list[Page]] = {}
    total = len(paths)
    for i, rel in enumerate(paths, start=1):
        entry = by_path.get(rel, {"path": rel})
        pages = ingest_file(rel, entry, use_cache=use_cache)
        out[rel] = pages
        methods = {p.method for p in pages}
        label = "/".join(sorted(methods)) if methods else "structural"
        print(f"  [{i:>2}/{total}] {rel}  ({len(pages)}p, {label})", file=os.sys.stderr)
    return out


def find_snippet(pages: list[Page], snippet: str, page_hint: int | None = None) -> dict | None:
    """Locate a snippet in the word boxes and return a normalised bounding box.

    Returns {page, bbox:[x0,y0,x1,y1], method} or None. Matching is done on the joined
    word sequence because OCR inserts and loses whitespace unpredictably.
    """
    needle = " ".join(snippet.split()).lower()
    if not needle:
        return None
    candidates = pages
    if page_hint is not None:
        candidates = [p for p in pages if p.number == page_hint] or pages

    for page in candidates:
        if not page.words:
            continue
        joined = " ".join(w.text for w in page.words).lower()
        pos = joined.find(needle)
        if pos < 0:
            # Fall back to the first few words, which survive OCR better than the whole line.
            head = " ".join(needle.split()[:4])
            pos = joined.find(head) if head else -1
            if pos < 0:
                continue
            needle = head
        # Map the character offset back to a word index.
        consumed = 0
        start_idx = 0
        for idx, word in enumerate(page.words):
            if consumed >= pos:
                start_idx = idx
                break
            consumed += len(word.text) + 1
        span = max(1, len(needle.split()))
        matched = page.words[start_idx : start_idx + span]
        if not matched:
            continue
        return {
            "page": page.number,
            "bbox": [
                min(w.x0 for w in matched),
                min(w.y0 for w in matched),
                max(w.x1 for w in matched),
                max(w.y1 for w in matched),
            ],
            "method": page.method,
        }
    return None
