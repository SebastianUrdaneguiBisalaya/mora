//! SQL functions `SQLite` lacks. `packages/data-engine` uses them in its queries.

use std::borrow::Cow;

use chrono::NaiveDateTime;
use chrono_tz::Tz;
use rusqlite::{
    Connection, Error, Result,
    functions::{Aggregate, Context, FunctionFlags},
};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// Adds them to a connection:
///
/// - `median(number)`: aggregate that ignores empty values.
/// - `comparable(text)`: without case or accents, to search.
/// - `sort_key(text)`: the same, but with `ñ` between `n` and `o`.
/// - `local_time(date, zone)`: an instant in UTC as the clock of a time zone
///   shows it, without `Z`. Other texts do not change.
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
    })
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
    fn texts_sort_as_in_spanish() {
        let mut words = ["Ocaña", "ñandú", "Ángel", "nz", "zeta", "azul", "Nube"];
        words.sort_by_key(|word| fold(word, true));
        assert_eq!(
            words,
            ["Ángel", "azul", "Nube", "nz", "ñandú", "Ocaña", "zeta"]
        );
    }
}
