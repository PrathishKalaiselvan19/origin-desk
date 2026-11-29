"""Normalisation contract tests.

These encode the specific hazards found in the Avonbrook dataset: hedged country values,
mixed percentage conventions, 6- vs 8-digit tariff codes, and EDI date formats.
"""

from __future__ import annotations

import datetime as dt

import pytest

from pipeline.normalize import (
    blanket_period_months,
    format_percent,
    hs_agree,
    metal_fraction,
    normalize_country,
    normalize_date,
    normalize_hs,
    normalize_percent,
    weights_balance,
)

# ----------------------------------------------------------------------------- countries


@pytest.mark.parametrize(
    ("raw", "code"),
    [
        ("Canada", "CA"),
        ("canada", "CA"),
        ("CA", "CA"),
        ("Canada (QC)", "CA"),
        ("Québec, Canada", "CA"),
        ("Quebec, Canada", "CA"),
        ("México", "MX"),
        ("Mexico", "MX"),
        ("MX", "MX"),
        ("United States", "US"),
        ("USA", "US"),
        ("Taiwan", "TW"),
        ("United Arab Emirates", "AE"),
        ("Made in Canada", "CA"),
        ("Hamilton, ON", "CA"),
    ],
)
def test_country_resolves(raw: str, code: str) -> None:
    result = normalize_country(raw)
    assert result.code == code
    assert result.uncertain is False


@pytest.mark.parametrize("raw", ["Canada?", "Various / unknown", "unknown", "n/a", "", None])
def test_hedged_country_is_not_usable(raw: object) -> None:
    assert normalize_country(raw).usable is False


def test_hedged_country_still_resolves_the_letter() -> None:
    # 'Canada?' should not be silently dropped, but must never count as evidence.
    result = normalize_country("Canada?")
    assert result.code == "CA"
    assert result.uncertain is True
    assert result.raw == "Canada?"


def test_accented_and_plain_spellings_agree() -> None:
    assert normalize_country("México").code == normalize_country("Mexico").code


# ---------------------------------------------------------------------------- HS codes


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("7326.90", "7326.90"),
        ("7326.90.90", "7326.90"),
        ("732690", "7326.90"),
        ("HTS 8431.39", "8431.39"),
        ("7208.51", "7208.51"),
        ("7616.99", "7616.99"),
    ],
)
def test_hs_normalises_to_six_digits(raw: str, expected: str) -> None:
    assert normalize_hs(raw) == expected


@pytest.mark.parametrize("raw", [None, "", "n/a", "12", "abc"])
def test_hs_rejects_non_codes(raw: object) -> None:
    assert normalize_hs(raw) is None


def test_hs_conflict_between_po_and_cert() -> None:
    # The real dispute in this dataset: PO says 8431.39, invoice and cert say 7326.90.
    assert hs_agree("8431.39", "7326.90") is False


def test_hs_agrees_across_six_and_eight_digit_forms() -> None:
    assert hs_agree("7326.90", "7326.90.90") is True


def test_hs_comparison_unparseable_returns_none() -> None:
    assert hs_agree("7326.90", "") is None


# ---------------------------------------------------------------------------- percentages


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("30%", 0.30),
        (30, 0.30),
        ("30", 0.30),
        (0.9719, 0.9719),
        ("0.30", 0.30),
        (0.3, 0.3),
        ("97.19%", 0.9719),
    ],
)
def test_percent_normalises_to_fraction(raw: object, expected: float) -> None:
    assert normalize_percent(raw) == pytest.approx(expected)


@pytest.mark.parametrize("raw", [None, "", "[TBD]", "N/A", True])
def test_percent_rejects_non_numbers(raw: object) -> None:
    assert normalize_percent(raw) is None


def test_percent_round_trip_display() -> None:
    assert format_percent(normalize_percent(0.9719)) == "97.19%"


# --------------------------------------------------------------------------------- dates


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2026-09-01", "2026-09-01"),
        ("20260912", "2026-09-12"),
        (dt.datetime(2026, 9, 1, 14, 30), "2026-09-01"),
        (dt.date(2026, 9, 1), "2026-09-01"),
    ],
)
def test_date_normalises_to_iso(raw: object, expected: str) -> None:
    assert normalize_date(raw) == expected


@pytest.mark.parametrize("raw", [None, "", "09/01/2026", "Sept 1 2026"])
def test_date_refuses_ambiguous_forms(raw: object) -> None:
    assert normalize_date(raw) is None


def test_blanket_period_is_twelve_months() -> None:
    assert blanket_period_months("2026-09-01", "2027-08-31") == 11
    assert blanket_period_months("2026-01-01", "2026-12-31") == 11
    assert blanket_period_months("2026-01-01", "2027-01-01") == 12


# ------------------------------------------------------------------------------- weights


def test_metal_fraction_matches_the_section_232_sheet() -> None:
    # AMB-220: steel 6.22, aluminium 0, net 6.40 -> 0.9719
    assert metal_fraction(6.40, 6.22, 0.0) == pytest.approx(0.9719, abs=1e-4)
    # AMB-240: steel 6.32, aluminium 0.62, net 7.10 -> 0.9775
    assert metal_fraction(7.10, 6.32, 0.62) == pytest.approx(0.9775, abs=1e-4)


def test_metal_fraction_without_net_is_none() -> None:
    assert metal_fraction(None, 6.22) is None
    assert metal_fraction(0.0, 6.22) is None


def test_weights_balance_detects_arithmetic_that_does_not_close() -> None:
    assert weights_balance(6.40, 6.22, 0.0, 0.18) is True
    assert weights_balance(7.10, 6.32, 0.62, 0.16) is True
    assert weights_balance(7.10, 6.32, 0.62, 0.90) is False
