//! SQL functions `SQLite` lacks. `packages/data-engine` uses them in its queries.

use std::borrow::Cow;

use chrono::{NaiveDateTime, NaiveTime};
use chrono_tz::Tz;
use mora_values::{Decimal, Format, Parsed, Raw, write_date};
use rusqlite::{
    Connection, Error, Result,
    functions::{Aggregate, Context, FunctionFlags},
    types::{FromSql, FromSqlError, FromSqlResult, Value, ValueRef},
};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// Adds them to a connection:
///
/// - `median(number)`: aggregate that ignores empty values.
/// - `comparable(text)`: without case or accents, to search.
/// - `sort_key(text)`: the same, but with `ñ` between `n` and `o`.
/// - `local_time(date, zone)`: an instant in UTC as the clock of a time zone
///   shows it, without `Z`. Other texts do not change.
/// - `read_as(cell, format)`: a cell as another type, or empty if it does not
///   fit. The formats are those of `ReadAs` in `packages/core`.
pub fn register(connection: &Connection) -> Result<()> {
    let flags = FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC;
    connection.create_aggregate_function("median", 1, flags, Median)?;
    for (name, keeps_enye) in [("comparable", false), ("sort_key", true)] {
        connection.create_scalar_function(name, 1, flags, move |context| {
            let text = context.get::<Option<Cow<'_, str>>>(0)?;
            Ok(text.map(|text| fold(&text, keeps_enye)))
        })?;
    }
    connection.create_scalar_function("local_time", 2, flags, |context| {
        // Rows share the zone, so its name is read only once per query.
        let zone = context.get_or_create_aux(1, |zone| -> Result<Tz> {
            zone.as_str()?
                .parse()
                .map_err(|error| Error::UserFunctionError(Box::new(error)))
        })?;
        let text = context.get::<Option<String>>(0)?;
        Ok(text.map(|text| to_local(&text, *zone).unwrap_or(text)))
    })?;
    connection.create_scalar_function("read_as", 2, flags, |context| {
        let reading = context.get_or_create_aux(1, |name| -> Result<Reading> {
            Ok(Reading::column_result(name)?)
        })?;
        Ok(reading.read(context.get_raw(0)))
    })
}

/// Type a stored cell is read as.
#[derive(Clone, Copy)]
enum Reading {
    Text,
    Format(Format),
}

impl FromSql for Reading {
    fn column_result(name: ValueRef<'_>) -> FromSqlResult<Self> {
        Ok(Self::Format(match name.as_str()? {
            "text" => return Ok(Self::Text),
            "number-point" => Format::Number(Decimal::Point),
            "number-comma" => Format::Number(Decimal::Comma),
            "percentage-point" => Format::Percentage(Decimal::Point),
            "percentage-comma" => Format::Percentage(Decimal::Comma),
            "date-day-first" => Format::Date { day_first: true },
            "date-month-first" => Format::Date { day_first: false },
            _ => return Err(FromSqlError::InvalidType),
        }))
    }
}

impl Reading {
    fn read(self, cell: ValueRef<'_>) -> Value {
        let number = match cell {
            ValueRef::Integer(number) => Some(number as f64),
            ValueRef::Real(number) => Some(number),
            _ => None,
        };
        let text = match cell {
            ValueRef::Text(text) => String::from_utf8_lossy(text),
            _ => Cow::Borrowed(""),
        };
        match (self, number) {
            (Self::Text, Some(number)) => Value::Text(number.to_string()),
            (Self::Text, None) if text.is_empty() => Value::Null,
            (Self::Text, None) => Value::Text(text.into_owned()),
            (Self::Format(Format::Date { .. }), Some(number)) => read_year(&number.to_string()),
            (Self::Format(_), Some(number)) => Value::Real(number),
            (Self::Format(format), None) => match format.read(&Raw::Text(Cow::Borrowed(&text))) {
                Some(Parsed::Number(number)) => Value::Real(number),
                Some(Parsed::Date { at, utc }) => {
                    Value::Text(write_date(at, utc, utc || at.time() != NaiveTime::MIN))
                }
                None if matches!(format, Format::Date { .. }) => read_year(text.trim()),
                None => Value::Null,
            },
        }
    }
}

/// A year alone is its first day, as when dates are grouped by year.
fn read_year(text: &str) -> Value {
    if text.len() == 4 && text.bytes().all(|byte| byte.is_ascii_digit()) {
        Value::Text(format!("{text}-01-01"))
    } else {
        Value::Null
    }
}

fn to_local(text: &str, zone: Tz) -> Option<String> {
    let instant = text.strip_suffix('Z')?;
    let instant = NaiveDateTime::parse_from_str(instant, "%Y-%m-%dT%H:%M:%S%.f").ok()?;
    let local = instant.and_utc().with_timezone(&zone).naive_local();
    Some(local.format("%Y-%m-%dT%H:%M:%S%.f").to_string())
}

fn fold(text: &str, keeps_enye: bool) -> String {
    // Most texts have no accents, and decomposing them is slower.
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    let mut folded = String::with_capacity(text.len());
    for character in text.nfd() {
        if !is_combining_mark(character) {
            folded.extend(character.to_lowercase().filter(|&c| !is_combining_mark(c)));
        } else if keeps_enye && character == '\u{303}' && folded.ends_with('n') {
            // It goes after every letter, so `ñ` follows any `n`.
            folded.push('~');
        }
    }
    folded
}

struct Median;

impl Aggregate<Vec<f64>, Option<f64>> for Median {
    fn init(&self, _: &mut Context<'_>) -> Result<Vec<f64>> {
        Ok(Vec::new())
    }

    fn step(&self, context: &mut Context<'_>, values: &mut Vec<f64>) -> Result<()> {
        values.extend(context.get::<Option<f64>>(0)?);
        Ok(())
    }

    fn finalize(&self, _: &mut Context<'_>, values: Option<Vec<f64>>) -> Result<Option<f64>> {
        Ok(values.and_then(median))
    }
}

fn median(mut values: Vec<f64>) -> Option<f64> {
    let middle = values.len() / 2;
    let is_even = values.len().is_multiple_of(2);
    if values.is_empty() {
        return None;
    }
    let (lower, &mut upper, _) = values.select_nth_unstable_by(middle, f64::total_cmp);
    if !is_even {
        return Some(upper);
    }
    let below = lower.iter().copied().max_by(f64::total_cmp)?;
    Some(f64::midpoint(below, upper))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn connection() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        register(&connection).unwrap();
        connection
    }

    fn median_of(values: &str) -> Option<f64> {
        let sql = format!("SELECT median(value) FROM json_each('{values}')");
        connection().query_row(&sql, [], |row| row.get(0)).unwrap()
    }

    #[test]
    fn median_takes_the_middle_and_ignores_empty_values() {
        assert_eq!(median_of("[5, 1, 9]"), Some(5.0));
        assert_eq!(median_of("[4, null, 1, 3, 2.5]"), Some(2.75));
        assert_eq!(median_of("[2, 2]"), Some(2.0));
        assert_eq!(median_of("[null]"), None);
        assert_eq!(median_of("[]"), None);
    }

    #[test]
    fn texts_lose_case_and_accents() {
        let (found, key, empty): (String, String, Option<String>) = connection()
            .query_row(
                "SELECT comparable('ÑANDÚ Çà'), sort_key('Ñandú'), sort_key(NULL)",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(found, "nandu ca");
        assert_eq!(key, "n~andu");
        assert_eq!(empty, None);
        // The same letter in its other Unicode form.
        assert_eq!(fold("n\u{303}", true), fold("ñ", true));
    }

    #[test]
    fn instants_become_local_time() {
        let local = |text: &str, zone: &str| -> Result<Option<String>> {
            connection().query_row("SELECT local_time(?, ?)", [text, zone], |row| row.get(0))
        };
        let lima = |text| local(text, "America/Lima").unwrap().unwrap();
        assert_eq!(lima("2026-02-01T01:00:00Z"), "2026-01-31T20:00:00");
        assert_eq!(lima("2026-02-01T01:00:00.500Z"), "2026-01-31T20:00:00.500");
        for unchanged in ["2026-02-01", "2026-02-01T01:00:00", "Z"] {
            assert_eq!(lima(unchanged), unchanged);
        }
        // Daylight saving changes the difference with UTC.
        let madrid = |text| local(text, "Europe/Madrid").unwrap().unwrap();
        assert_eq!(madrid("2026-01-01T12:00:00Z"), "2026-01-01T13:00:00");
        assert_eq!(madrid("2026-07-01T12:00:00Z"), "2026-07-01T14:00:00");
        assert!(local("2026-02-01T01:00:00Z", "Nowhere").is_err());
    }

    #[test]
    fn cells_can_be_read_as_another_type() {
        let read = |cell: &str, format: &str| -> Value {
            let sql = format!("SELECT read_as({cell}, '{format}')");
            connection().query_row(&sql, [], |row| row.get(0)).unwrap()
        };
        let text = |text: &str| Value::Text(text.to_owned());
        assert_eq!(read("'1,234.5'", "number-point"), Value::Real(1234.5));
        assert_eq!(read("'1.234,5'", "number-comma"), Value::Real(1234.5));
        assert_eq!(read("'n/d'", "number-point"), Value::Null);
        assert_eq!(read("'1,5'", "number-point"), Value::Null);
        assert_eq!(read("'7 %'", "percentage-point"), Value::Real(0.07));
        assert_eq!(read("'3/4/2025'", "date-day-first"), text("2025-04-03"));
        assert_eq!(read("'3/4/2025'", "date-month-first"), text("2025-03-04"));
        assert_eq!(read("2025.0", "date-day-first"), text("2025-01-01"));
        assert_eq!(read("12.5", "date-day-first"), Value::Null);
        assert_eq!(read("12.0", "text"), text("12"));
        // What already has the type does not change.
        for cell in ["2026-01-31", "2026-01-31T20:00:00", "2026-02-01T00:00:00Z"] {
            assert_eq!(read(&format!("'{cell}'"), "date-day-first"), text(cell));
        }
        assert_eq!(read("0.5", "percentage-comma"), Value::Real(0.5));
        for format in ["text", "number-point", "date-day-first"] {
            assert_eq!(read("NULL", format), Value::Null);
        }
    }

    #[test]
    fn texts_sort_as_in_spanish() {
        let mut words = ["Ocaña", "ñandú", "Ángel", "nz", "zeta", "azul", "Nube"];
        words.sort_by_key(|word| fold(word, true));
        assert_eq!(
            words,
            ["Ángel", "azul", "Nube", "nz", "ñandú", "Ocaña", "zeta"]
        );
    }
}
