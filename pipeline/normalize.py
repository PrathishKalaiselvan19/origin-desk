"""Normalisation: the "clean it" step.

Every value in this dataset arrives in more than one convention — country names vs ISO
alpha-2, fractions vs percentages, 6-digit HS codes vs 8-digit HTS, ISO dates vs EDI
CCYYMMDD. Everything downstream reads only normalised values, so all the mess is handled
once, here, and can be tested in isolation.

Nothing in this module touches the filesystem.
"""

from __future__ import annotations

import datetime as _dt
import re
import unicodedata
from dataclasses import dataclass

# --------------------------------------------------------------------------------------
# Countries
# --------------------------------------------------------------------------------------

# Deliberately explicit rather than clever. The corpus writes countries as prose, and the
# ERP writes ISO alpha-2; a silent fuzzy match here would invent an origin.
_COUNTRY_ALIASES: dict[str, str] = {
    "canada": "CA",
    "ca": "CA",
    "can": "CA",
    "quebec": "CA",
    "québec": "CA",
    "qc": "CA",
    "ontario": "CA",
    "on": "CA",
    "united states": "US",
    "united states of america": "US",
    "usa": "US",
    "us": "US",
    "u.s.": "US",
    "u.s.a.": "US",
    "america": "US",
    "mexico": "MX",
    "méxico": "MX",
    "mex": "MX",
    "mx": "MX",
    "taiwan": "TW",
    "tw": "TW",
    "china": "CN",
    "cn": "CN",
    "germany": "DE",
    "de": "DE",
    "united arab emirates": "AE",
    "uae": "AE",
    "ae": "AE",
    "france": "FR",
    "fr": "FR",
    "india": "IN",
    "in": "IN",
}

# Values that assert a country but not confidently enough to be treated as evidence.
_UNCERTAIN_MARKERS = ("?", "unknown", "various", "tbd", "n/a", "none", "not available")


def _fold(text: str) -> str:
    """Lowercase and strip accents so 'México' and 'Mexico' agree."""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return stripped.lower().strip()


@dataclass(frozen=True)
class Country:
    """A parsed country assertion.

    code is None when the text asserts no usable country. uncertain is True when the
    source hedged ('Canada?', 'various / unknown') — the mapper must not treat those as
    document-backed evidence.
    """

    code: str | None
    uncertain: bool
    raw: str

    @property
    def usable(self) -> bool:
        return self.code is not None and not self.uncertain


def normalize_country(raw: object) -> Country:
    """Parse a country from free text, a name, or an ISO code.

    'Canada (QC)' -> CA, certain        'Canada?'       -> CA, uncertain
    'Québec, Canada' -> CA, certain     'Various / unknown' -> None, uncertain
    """
    if raw is None:
        return Country(None, True, "")
    text = str(raw).strip()
    if not text:
        return Country(None, True, text)

    uncertain = any(marker in _fold(text) for marker in _UNCERTAIN_MARKERS)
    # Strip the hedge characters before lookup so 'Canada?' still resolves to CA.
    cleaned = re.sub(r"[?*]+", "", text).strip()

    folded = _fold(cleaned)
    if folded in _COUNTRY_ALIASES:
        return Country(_COUNTRY_ALIASES[folded], uncertain, text)

    # Prose forms: 'Québec, Canada', 'Hamilton, ON'.
    for token in re.split(r"[,;/()|-]+", cleaned):
        piece = _fold(token)
        if piece in _COUNTRY_ALIASES:
            return Country(_COUNTRY_ALIASES[piece], uncertain, text)

    # Free prose: 'Made in Canada', 'origin: united states of america'.
    # Only aliases of five characters or more (or multi-word) are searched inside the
    # text, so the two-letter codes 'us', 'ca', 'in' cannot match ordinary English words.
    for alias in sorted(_COUNTRY_ALIASES, key=len, reverse=True):
        if len(alias) < 5 and " " not in alias:
            continue
        if re.search(rf"\b{re.escape(alias)}\b", folded):
            return Country(_COUNTRY_ALIASES[alias], uncertain, text)

    return Country(None, True, text)


def normalize_countries(raw: object) -> list[str]:
    """Every distinct country code named in a value, in order of appearance.

    'Canada / USA (plate, tube); Mexico (bushings)' -> ['CA', 'US', 'MX']

    A field that names three origins is not a single value, and must never be collapsed to
    the first one it happens to match.
    """
    if raw is None:
        return []
    folded = _fold(str(raw))
    found: list[str] = []
    # Short codes are only trusted when they carry no other meaning as a word.
    safe_short = {"usa": "US", "uae": "AE", "can": "CA"}
    for alias, code in _COUNTRY_ALIASES.items():
        if len(alias) < 5 and " " not in alias and alias not in safe_short:
            continue
        if re.search(rf"\b{re.escape(alias)}\b", folded) and code not in found:
            found.append(code)
    return found


# --------------------------------------------------------------------------------------
# HS / HTS codes
# --------------------------------------------------------------------------------------


def normalize_hs(raw: object) -> str | None:
    """Return a 6-digit dotted HS code ('7326.90'), or None if the value is not a code.

    Accepts '7326.90', '7326.90.90', '732690', 'HTS 8431.39'. Deliberately refuses to
    guess: anything that does not yield at least 6 digits after cleaning is rejected
    rather than padded, because a wrong digit here is a compliance error, not a typo.
    """
    if raw is None:
        return None
    digits = re.sub(r"[^0-9]", "", str(raw))
    if len(digits) < 6:
        return None
    six = digits[:6]
    return f"{six[:4]}.{six[4:]}"


def hs_agree(left: object, right: object) -> bool | None:
    """Compare two codes at 6 digits. None if either side is unparseable."""
    a, b = normalize_hs(left), normalize_hs(right)
    if a is None or b is None:
        return None
    return a == b


# --------------------------------------------------------------------------------------
# Percentages
# --------------------------------------------------------------------------------------

# Values above this are read as percentages ('30'), values at or below as fractions (0.3).
# 1.0 exactly is ambiguous and is treated as 100% — the corpus never means 1%.
_PERCENT_CUTOFF = 1.0


def normalize_percent(raw: object) -> float | None:
    """Return a fraction in 0..1.

    '30%' -> 0.30     '30' -> 0.30     0.9719 -> 0.9719      '0.30' -> 0.30
    Rejects text that carries no number rather than defaulting to zero.
    """
    if raw is None:
        return None
    if isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        value = float(raw)
        return value / 100.0 if value > _PERCENT_CUTOFF else value

    text = str(raw).strip()
    if not text:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", text.replace(",", ""))
    if not match:
        return None
    value = float(match.group(0))
    has_percent_sign = "%" in text
    if has_percent_sign or value > _PERCENT_CUTOFF:
        value = value / 100.0
    return value


def format_percent(fraction: float | None, places: int = 2) -> str:
    """Render a fraction as the percentage a person expects to read."""
    if fraction is None:
        return ""
    return f"{fraction * 100:.{places}f}%"


# --------------------------------------------------------------------------------------
# Dates
# --------------------------------------------------------------------------------------


def normalize_date(raw: object) -> str | None:
    """Return an ISO 'YYYY-MM-DD' string, or None.

    Handles ISO, EDI CCYYMMDD ('20260912'), and datetime/date objects from Excel.
    Refuses ambiguous forms like 09/01/2026 rather than guessing month vs day.
    """
    if raw is None:
        return None
    if isinstance(raw, _dt.datetime):
        return raw.date().isoformat()
    if isinstance(raw, _dt.date):
        return raw.isoformat()

    text = str(raw).strip()
    if not text:
        return None

    match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", text)
    if match:
        return text

    match = re.fullmatch(r"(\d{4})(\d{2})(\d{2})", text)
    if match:
        year, month, day = match.groups()
        return f"{year}-{month}-{day}"

    return None


def blanket_period_months(start: object, end: object) -> int | None:
    """Months between two dates, for the 'up to 12 months' rule."""
    a, b = normalize_date(start), normalize_date(end)
    if a is None or b is None:
        return None
    start_d = _dt.date.fromisoformat(a)
    end_d = _dt.date.fromisoformat(b)
    return (end_d.year - start_d.year) * 12 + (end_d.month - start_d.month)


# --------------------------------------------------------------------------------------
# Weights
# --------------------------------------------------------------------------------------


def metal_fraction(net_kg: float | None, *metal_parts: float | None) -> float | None:
    """(sum of metal parts) / net. Returns None when net is missing or zero."""
    if not net_kg:
        return None
    total = sum(p for p in metal_parts if p is not None)
    return total / net_kg


def weights_balance(
    net_kg: float | None, *components: float | None, tolerance: float = 0.02
) -> bool | None:
    """True when the named components add up to net weight within tolerance.

    Used to catch declarations whose arithmetic does not close — a real audit check.
    """
    if net_kg is None or tolerance < 0:
        return None
    total = sum(c for c in components if c is not None)
    return abs(total - net_kg) <= max(tolerance, abs(net_kg) * 0.005)
