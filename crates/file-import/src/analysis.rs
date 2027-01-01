//! Finds the header and the type of each column. Needs every row: a single
//! value that does not fit makes the column text, so no value is ever lost.

use std::collections::HashSet;

use chrono::NaiveTime;
use mora_storage::Cell;
use serde::Serialize;

use crate::{
    Error, MAX_COLUMNS, MAX_ROWS, Result,
    value::{Decimal, Format, Parsed, Raw, write_date},
};

/// Rows where the header is looked for. Above it there may be titles.
const HEADER_ROWS: usize = 20;
/// Different values of a text column given to who must recognize places.
const MAX_SAMPLES: usize = 200;

/// Type of an imported column.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ColumnType {
    /// Anything else, or a mix.
    Text,
    /// Numbers and amounts of money.
    Number,
    /// Stored as a fraction: 0.5 is 50 %.
    Percentage,
    /// Stored in ISO 8601.
    Date,
}

/// An imported column.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Column {
    /// Unique in its table.
    pub name: String,
    /// What its values are.
    #[serde(rename = "type")]
    pub kind: ColumnType,
    /// Some of its different values, only if it is text.
    pub samples: Vec<String>,
}

/// What the file suggests when a value can be read in two ways, like 1,234 or 3/4/2025.
#[derive(Debug, Clone, Copy)]
pub struct Hints {
    pub decimal: Decimal,
    pub day_first: bool,
}

/// What is known of a column so far.
struct Tally {
    /// Formats every value fits, in order of preference.
    formats: Vec<Format>,
    has_values: bool,
    has_time: bool,
    samples: HashSet<String>,
    ordered_samples: Vec<String>,
}

impl Tally {
    fn new(hints: Hints) -> Self {
        let other = match hints.decimal {
            Decimal::Point => Decimal::Comma,
            Decimal::Comma => Decimal::Point,
        };
        let day_first = hints.day_first;
        Self {
            formats: vec![
                Format::Percentage(hints.decimal),
                Format::Percentage(other),
                Format::Number(hints.decimal),
                Format::Number(other),
                Format::Date { day_first },
                Format::Date {
                    day_first: !day_first,
                },
            ],
            has_values: false,
            has_time: false,
            samples: HashSet::new(),
            ordered_samples: Vec::new(),
        }
    }

    fn add(&mut self, cell: &Raw<'_>) {
        if cell.is_missing() {
            return;
        }
        self.has_values = true;
        let mut has_time = false;
        self.formats.retain(|format| match format.read(cell) {
            Some(Parsed::Date { at, utc }) => {
                has_time |= utc || at.time() != NaiveTime::MIN;
                true
            }
            parsed => parsed.is_some(),
        });
        self.has_time |= has_time;
        if let Raw::Text(text) = cell
            && self.samples.len() < MAX_SAMPLES
            && !self.samples.contains(text.trim())
        {
            self.samples.insert(text.trim().to_owned());
            self.ordered_samples.push(text.trim().to_owned());
        }
    }

    fn format(&self) -> Option<Format> {
        self.formats.first().copied().filter(|_| self.has_values)
    }
}

/// Reads every row once to learn what the table is like.
pub struct Analysis {
    hints: Hints,
    /// Rows kept until the header is found.
    first_rows: Vec<Vec<Raw<'static>>>,
    header: Option<(usize, Vec<Raw<'static>>)>,
    /// Columns have names of their own, so no row is a header.
    has_names: bool,
    tallies: Vec<Tally>,
    rows: usize,
}

impl Analysis {
    pub fn new(hints: Hints, has_names: bool) -> Self {
        Self {
            hints,
            first_rows: Vec::new(),
            header: None,
            has_names,
            tallies: Vec::new(),
            rows: 0,
        }
    }

    /// Rows must not be blank.
    pub fn add(&mut self, row: &[Raw<'_>]) -> Result<()> {
        if self.has_names || self.header.is_some() {
            return self.count(row);
        }
        let row = row.iter().cloned().map(Raw::into_owned).collect();
        self.first_rows.push(row);
        if self.first_rows.len() == HEADER_ROWS {
            self.find_header()?;
        }
        Ok(())
    }

    /// The first row that fills at least half of the table. Titles fill less.
    fn find_header(&mut self) -> Result<()> {
        let filled = |row: &Vec<Raw<'_>>| row.iter().filter(|cell| !cell.is_blank()).count();
        let width = self.first_rows.iter().map(filled).max().unwrap_or(0);
        let mut rows = std::mem::take(&mut self.first_rows).into_iter().enumerate();
        self.header = rows.find(|(_, row)| filled(row) * 2 >= width);
        rows.try_for_each(|(_, row)| self.count(&row))
    }

    fn count(&mut self, row: &[Raw<'_>]) -> Result<()> {
        if self.rows == MAX_ROWS {
            return Err(Error::TooManyRows);
        }
        self.rows += 1;
        self.tally(row)
    }

    fn tally(&mut self, row: &[Raw<'_>]) -> Result<()> {
        // Spreadsheets often have empty cells far to the right.
        let width = row
            .iter()
            .rposition(|cell| !cell.is_blank())
            .map_or(0, |last| last + 1);
        if width > MAX_COLUMNS {
            return Err(Error::TooManyColumns);
        }
        while self.tallies.len() < width {
            self.tallies.push(Tally::new(self.hints));
        }
        for (tally, cell) in self.tallies.iter_mut().zip(row) {
            tally.add(cell);
        }
        Ok(())
    }

    /// Closes the analysis. `names` are those of the columns, if the file has them apart.
    pub fn finish(mut self, names: &[String]) -> Result<Table> {
        if !self.has_names && self.header.is_none() {
            self.find_header()?;
        }
        let (mut skip, mut header) = (0, Vec::new());
        if let Some((index, row)) = self.header.take() {
            if self.is_data(&row) {
                skip = index;
                self.count(&row)?;
            } else {
                skip = index + 1;
                header = row;
            }
        }
        if self.rows == 0 {
            return Err(Error::Empty);
        }
        let width = self.tallies.len().max(header.len());
        while self.tallies.len() < width {
            self.tallies.push(Tally::new(self.hints));
        }

        let mut used = HashSet::new();
        let mut table = Table {
            columns: Vec::new(),
            readers: Vec::new(),
            skip,
            rows: self.rows,
        };
        for (index, tally) in self.tallies.into_iter().enumerate() {
            let written = names
                .get(index)
                .cloned()
                .or_else(|| header.get(index).and_then(Raw::to_text))
                .map(|name| name.split_whitespace().collect::<Vec<_>>().join(" "))
                .filter(|name| !name.is_empty());
            if written.is_none() && !tally.has_values {
                continue;
            }
            let format = tally.format();
            table.columns.push(Column {
                name: unique(written.unwrap_or_else(|| letters(index)), &mut used),
                kind: match format {
                    None => ColumnType::Text,
                    Some(Format::Number(_)) => ColumnType::Number,
                    Some(Format::Percentage(_)) => ColumnType::Percentage,
                    Some(Format::Date { .. }) => ColumnType::Date,
                },
                samples: if format.is_none() {
                    tally.ordered_samples
                } else {
                    Vec::new()
                },
            });
            table.readers.push(ColumnReader {
                index,
                format,
                with_time: tally.has_time,
            });
        }
        if table.columns.len() > MAX_COLUMNS {
            return Err(Error::TooManyColumns);
        }
        Ok(table)
    }

    /// A row without header has values like the ones below. Years are common headers.
    fn is_data(&self, row: &[Raw<'_>]) -> bool {
        row.iter().zip(&self.tallies).any(|(cell, tally)| {
            let Some(parsed) = tally.format().and_then(|format| format.read(cell)) else {
                return false;
            };
            !matches!(parsed, Parsed::Number(number) if number.fract() == 0.0 && (1900.0..=2100.0).contains(&number))
        })
    }
}

struct ColumnReader {
    /// Position in the file, which may have empty columns.
    index: usize,
    format: Option<Format>,
    with_time: bool,
}

/// What the table is like, to read it again and store it.
pub struct Table {
    pub columns: Vec<Column>,
    pub rows: usize,
    /// Rows above the data: titles and header.
    pub skip: usize,
    readers: Vec<ColumnReader>,
}

impl Table {
    /// Converts a row to what is stored.
    pub fn convert(&self, row: &[Raw<'_>]) -> Result<Vec<Cell>> {
        self.readers
            .iter()
            .map(|reader| {
                let Some(cell) = row.get(reader.index) else {
                    return Ok(Cell::Null);
                };
                let Some(format) = reader.format else {
                    return Ok(cell.to_text().map_or(Cell::Null, Cell::Text));
                };
                if cell.is_missing() {
                    return Ok(Cell::Null);
                }
                // Every value fitted a moment ago.
                Ok(match format.read(cell).ok_or(Error::Changed)? {
                    Parsed::Number(number) => Cell::Real(number),
                    Parsed::Date { at, utc } => Cell::Text(write_date(at, utc, reader.with_time)),
                })
            })
            .collect()
    }
}

/// Names a column without header as spreadsheets do: A, B, ..., Z, AA.
fn letters(mut index: usize) -> String {
    let mut name = Vec::new();
    loop {
        name.push(char::from(b'A' + (index % 26) as u8));
        if index < 26 {
            break;
        }
        index = index / 26 - 1;
    }
    name.iter().rev().collect()
}

fn unique(name: String, used: &mut HashSet<String>) -> String {
    let mut candidate = name.clone();
    let mut count = 2;
    while !used.insert(candidate.clone()) {
        candidate = format!("{name} {count}");
        count += 1;
    }
    candidate
}
