//! Cells of a file and how to read numbers and dates written as text.
//!
//! `file-import` uses it to find the type of a column, and `storage` when the
//! user changes that type.

#![warn(missing_docs)]

use std::borrow::Cow;

use chrono::{NaiveDate, NaiveDateTime, NaiveTime, TimeDelta};

/// A cell as the file has it. Only Excel and JSON tell numbers from text.
#[derive(Debug, Clone, PartialEq)]
pub enum Raw<'a> {
    /// Nothing.
    Empty,
    /// Anything written, also numbers and dates in text formats.
    Text(Cow<'a, str>),
    /// A number of a typed format.
    Number(f64),
    /// As a fraction: 0.5 is 50 %.
    Percentage(f64),
    /// A date of a typed format, without time zone.
    Date(NaiveDateTime),
}

impl Raw<'_> {
    /// Detaches the cell from the row it was read from.
    #[must_use]
    pub fn into_owned(self) -> Raw<'static> {
        match self {
            Self::Empty => Raw::Empty,
            Self::Text(text) => Raw::Text(Cow::Owned(text.into_owned())),
            Self::Number(number) => Raw::Number(number),
            Self::Percentage(number) => Raw::Percentage(number),
            Self::Date(date) => Raw::Date(date),
        }
    }

    /// Empty, or only spaces.
    #[must_use]
    pub fn is_blank(&self) -> bool {
        match self {
            Self::Empty => true,
            Self::Text(text) => text.trim().is_empty(),
            _ => false,
        }
    }

    /// Blank, or one of the marks people write where a value is missing.
    #[must_use]
    pub fn is_missing(&self) -> bool {
        const MARKS: [&str; 10] = [
            "-", "–", "—", "na", "n/a", "n/d", "s/d", "null", "nan", "none",
        ];
        match self {
            Self::Text(text) => {
                let text = text.trim();
                // No mark is longer, and most cells are not one.
                text.is_empty()
                    || (text.len() <= 4 && MARKS.iter().any(|mark| text.eq_ignore_ascii_case(mark)))
            }
            _ => self.is_blank(),
        }
    }

    /// The cell as text, for columns that mix types.
    #[must_use]
    pub fn to_text(&self) -> Option<String> {
        match self {
            _ if self.is_blank() => None,
            Self::Empty => None,
            Self::Text(text) => Some(text.trim().to_owned()),
            Self::Number(number) => Some(number.to_string()),
            Self::Percentage(number) => Some(format!("{}%", round(number * 100.0))),
            Self::Date(at) => Some(write_date(*at, false, at.time() != NaiveTime::MIN)),
        }
    }
}

/// Character that separates the decimals.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decimal {
    /// `1,234.5`.
    Point,
    /// `1.234,5`.
    Comma,
}

/// How a column writes its values.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    /// With or without currency and separators.
    Number(Decimal),
    /// Ending in `%`.
    Percentage(Decimal),
    /// With numbers, with or without time.
    Date {
        /// 3/4/2025 is in April, and not in March.
        day_first: bool,
    },
}

/// A cell that fits a format.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Parsed {
    /// Percentages are fractions.
    Number(f64),
    /// `utc` tells an exact instant from a date without a time zone.
    Date {
        /// In UTC if it is an instant, and as written if not.
        at: NaiveDateTime,
        /// It had a time zone.
        utc: bool,
    },
}

impl Format {
    /// Reads a cell, or returns `None` if it does not fit.
    #[must_use]
    pub fn read(self, cell: &Raw<'_>) -> Option<Parsed> {
        match (self, cell) {
            (Self::Number(_), Raw::Number(number) | Raw::Percentage(number))
            | (Self::Percentage(_), Raw::Percentage(number)) => Some(Parsed::Number(*number)),
            (Self::Number(decimal), Raw::Text(text)) => {
                read_number(text.trim(), decimal).map(Parsed::Number)
            }
            (Self::Percentage(decimal), Raw::Text(text)) => {
                let number = text.trim().strip_suffix('%')?.trim_end();
                read_number(number, decimal).map(|number| Parsed::Number(round(number / 100.0)))
            }
            (Self::Date { .. }, Raw::Date(at)) => Some(Parsed::Date {
                at: *at,
                utc: false,
            }),
            (Self::Date { day_first }, Raw::Text(text)) => {
                read_date(text.trim(), day_first).map(|(at, utc)| Parsed::Date { at, utc })
            }
            _ => None,
        }
    }
}

/// Removes the error of moving the decimal point, as in 0.07 * 100.
fn round(number: f64) -> f64 {
    format!("{number:.14e}").parse().unwrap_or(number)
}

/// Reads numbers such as `-1,234.5`, `1.234,5`, `S/ 12.50`, `(300)` or `1.2E+5`.
fn read_number(text: &str, decimal: Decimal) -> Option<f64> {
    const CURRENCIES: [&str; 8] = ["S/.", "S/", "US$", "R$", "$", "€", "£", "¥"];
    let (text, in_parentheses) = match text.strip_prefix('(') {
        Some(inner) => (inner.strip_suffix(')')?, true),
        None => (text, false),
    };
    let (text, is_negative) = read_sign(text);
    let unmarked = CURRENCIES
        .iter()
        .find_map(|mark| text.strip_prefix(mark).or_else(|| text.strip_suffix(mark)));
    let (text, is_negative_after) = unmarked.map_or((text, false), |rest| read_sign(rest.trim()));

    let number = if text.contains(['E', 'e']) {
        read_scientific(text, decimal)?
    } else {
        read_plain(text, decimal)?
    };
    Some(if in_parentheses || is_negative || is_negative_after {
        -number
    } else {
        number
    })
}

fn read_sign(text: &str) -> (&str, bool) {
    match text.strip_prefix(['-', '−']) {
        Some(rest) => (rest.trim_start(), true),
        None => (text.strip_prefix('+').unwrap_or(text), false),
    }
}

/// Only with a signed exponent, as spreadsheets write it: `12E4` may be a code.
fn read_scientific(text: &str, decimal: Decimal) -> Option<f64> {
    let (base, exponent) = text.split_once(['E', 'e'])?;
    let digits = exponent.strip_prefix(['+', '-'])?;
    if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let base = read_plain(base, decimal)?;
    format!("{base}e{exponent}").parse().ok()
}

fn read_plain(text: &str, decimal: Decimal) -> Option<f64> {
    /// Beyond it, a decimal number loses digits. Long codes stay as text.
    const MAX_DIGITS: usize = 15;
    let (point, separator) = match decimal {
        Decimal::Point => ('.', ','),
        Decimal::Comma => (',', '.'),
    };
    let (whole, fraction) = match text.split_once(point) {
        Some((whole, fraction)) => (whole, Some(fraction)),
        None => (text, None),
    };
    let is_digits = |text: &str| text.bytes().all(|byte| byte.is_ascii_digit());
    if fraction.is_some_and(|fraction| fraction.is_empty() || !is_digits(fraction)) {
        return None;
    }
    let whole: Cow<'_, str> = if is_digits(whole) {
        Cow::Borrowed(whole)
    } else {
        let separator = whole
            .chars()
            .find(|character| !character.is_ascii_digit())
            .filter(|&found| {
                found == separator || matches!(found, ' ' | '\u{a0}' | '\u{202f}' | '\'')
            })?;
        let mut groups = whole.split(separator);
        let first = groups.next()?;
        if !(1..=3).contains(&first.len())
            || !is_digits(first)
            || !groups.all(|group| group.len() == 3 && is_digits(group))
        {
            return None;
        }
        Cow::Owned(whole.replace(separator, ""))
    };
    // `007` is a code, and so are the numbers of many identity cards.
    if whole.len() > MAX_DIGITS
        || (whole.len() > 1 && whole.starts_with('0'))
        || (whole.is_empty() && fraction.is_none())
    {
        return None;
    }
    match fraction {
        Some(fraction) => format!("{whole}.{fraction}").parse().ok(),
        None => whole.parse().ok(),
    }
}

/// Reads dates with numbers, with or without time. Tells if it is an exact instant.
fn read_date(text: &str, day_first: bool) -> Option<(NaiveDateTime, bool)> {
    if !text.is_ascii()
        || !(6..=40).contains(&text.len())
        || !text.starts_with(|first: char| first.is_ascii_digit())
    {
        return None;
    }
    let (date, time) = match text.split_once(['T', ' ']) {
        Some((date, time)) => (date, Some(time.trim())),
        None => (text, None),
    };
    let date = read_day(date, day_first)?;
    let Some(time) = time else {
        return Some((date.and_time(NaiveTime::MIN), false));
    };
    let (time, offset) = split_offset(time)?;
    let time = ["%H:%M:%S%.f", "%H:%M", "%I:%M:%S %p", "%I:%M %p"]
        .iter()
        .find_map(|format| NaiveTime::parse_from_str(time, format).ok())?;
    let at = date.and_time(time);
    Some(match offset {
        Some(offset) => (at.checked_sub_signed(offset)?, true),
        None => (at, false),
    })
}

fn read_day(text: &str, day_first: bool) -> Option<NaiveDate> {
    let separator = text.chars().find(|character| !character.is_ascii_digit())?;
    if !matches!(separator, '-' | '/' | '.') {
        return None;
    }
    let parts: Vec<&str> = text.split(separator).collect();
    let number = |part: &str, lengths: std::ops::RangeInclusive<usize>| -> Option<u32> {
        (lengths.contains(&part.len()) && part.bytes().all(|byte| byte.is_ascii_digit()))
            .then(|| part.parse().ok())?
    };
    let (year, month, day) = match *parts.as_slice() {
        [year, month] if separator == '-' => (number(year, 4..=4)?, number(month, 2..=2)?, 1),
        [year, month, day] if year.len() == 4 => (
            number(year, 4..=4)?,
            number(month, 1..=2)?,
            number(day, 1..=2)?,
        ),
        [first, second, year] => {
            let year = match year.len() {
                4 => number(year, 4..=4)?,
                // With other separators it could be a version, like 1.2.13.
                2 if separator == '/' => match number(year, 2..=2)? {
                    year if year < 70 => 2000 + year,
                    year => 1900 + year,
                },
                _ => return None,
            };
            let (first, second) = (number(first, 1..=2)?, number(second, 1..=2)?);
            if day_first {
                (year, second, first)
            } else {
                (year, first, second)
            }
        }
        _ => return None,
    };
    NaiveDate::from_ymd_opt(i32::try_from(year).ok()?, month, day)
}

/// Separates `Z`, `+05:30`, `-0500` or `+02` from the end of a time.
fn split_offset(time: &str) -> Option<(&str, Option<TimeDelta>)> {
    if let Some(time) = time.strip_suffix(['Z', 'z']) {
        return Some((time, Some(TimeDelta::zero())));
    }
    let Some(index) = time.rfind(['+', '-']) else {
        return Some((time, None));
    };
    let (time, offset) = time.split_at(index);
    let digits = offset[1..].replace(':', "");
    if !matches!(digits.len(), 2 | 4) || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let hours: i64 = digits[..2].parse().ok()?;
    let minutes: i64 = digits.get(2..4).map_or(Ok(0), str::parse).ok()?;
    let total = TimeDelta::minutes(hours * 60 + minutes);
    Some((
        time.trim_end(),
        Some(if offset.starts_with('-') {
            -total
        } else {
            total
        }),
    ))
}

/// ISO 8601. Instants end in `Z`; the rest have no time zone, like in the file.
#[must_use]
pub fn write_date(at: NaiveDateTime, utc: bool, with_time: bool) -> String {
    let format = match (with_time, utc) {
        (false, _) => "%Y-%m-%d",
        (true, false) => "%Y-%m-%dT%H:%M:%S%.f",
        (true, true) => "%Y-%m-%dT%H:%M:%S%.fZ",
    };
    at.format(format).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_follow_their_decimal_format() {
        let point = |text| read_number(text, Decimal::Point);
        let comma = |text| read_number(text, Decimal::Comma);
        assert_eq!(point("1,234,567.5"), Some(1_234_567.5));
        assert_eq!(comma("1.234.567,5"), Some(1_234_567.5));
        assert_eq!(comma("1 234,5"), Some(1234.5));
        assert_eq!(point("1,23"), None);
        assert_eq!(comma("1,23"), Some(1.23));
        assert_eq!(point("S/ 12.50"), Some(12.5));
        assert_eq!(comma("-12,50 €"), Some(-12.5));
        assert_eq!(point("$-3"), Some(-3.0));
        assert_eq!(point("(300)"), Some(-300.0));
        assert_eq!(point("1.2E+5"), Some(120_000.0));
        assert_eq!(point(".5"), Some(0.5));
        // Codes that a number would change.
        for code in [
            "007",
            "12E4",
            "1234567890123456",
            "1-2",
            "",
            "-",
            "$",
            "inf",
            "1.",
            "12,",
            "1,2,3",
        ] {
            assert_eq!(point(code), None, "{code}");
        }
        assert_eq!(
            Format::Percentage(Decimal::Point).read(&Raw::Text("7 %".into())),
            Some(Parsed::Number(0.07))
        );
    }

    #[test]
    fn dates_follow_their_order_and_offsets_become_utc() {
        let read = |text, day_first| {
            read_date(text, day_first)
                .map(|(at, utc)| write_date(at, utc, at.time() != NaiveTime::MIN))
        };
        assert_eq!(read("2025-12-31", true).as_deref(), Some("2025-12-31"));
        assert_eq!(read("2025-12", true).as_deref(), Some("2025-12-01"));
        assert_eq!(read("3/4/2025", true).as_deref(), Some("2025-04-03"));
        assert_eq!(read("3/4/2025", false).as_deref(), Some("2025-03-04"));
        assert_eq!(
            read("31.12.2025 18:05", true).as_deref(),
            Some("2025-12-31T18:05:00")
        );
        assert_eq!(
            read("12/31/25 6:05 PM", false).as_deref(),
            Some("2025-12-31T18:05:00")
        );
        assert_eq!(
            read("2025-12-31T20:00:00-05:00", true).as_deref(),
            Some("2026-01-01T01:00:00Z")
        );
        for other in [
            "31/12/2025 x",
            "2025-02-30",
            "1.2.13",
            "20251231",
            "12:30:00",
            "2025",
        ] {
            assert_eq!(read(other, true), None, "{other}");
        }
    }
}
