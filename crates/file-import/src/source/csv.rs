use std::{borrow::Cow, io::Read};

use csv::{ErrorKind, ReaderBuilder, StringRecord};

use super::{OnRow, text::Input};
use crate::{Error, Result};
use mora_values::Raw;

/// Text enough to recognize the separator.
const SAMPLE: u64 = 64 * 1024;

/// Text with separators.
pub struct Csv {
    input: Input,
    delimiter: u8,
}

impl Csv {
    pub fn new(input: Input) -> Result<Self> {
        let mut sample = Vec::new();
        input.open()?.reader.take(SAMPLE).read_to_end(&mut sample)?;
        Ok(Self {
            delimiter: find_delimiter(&sample),
            input,
        })
    }

    pub const fn delimiter(&self) -> u8 {
        self.delimiter
    }

    pub fn read(&self, on_row: OnRow<'_>) -> Result<()> {
        let text = self.input.open()?;
        let mut reader = reader(self.delimiter).from_reader(text.reader);
        let mut record = StringRecord::new();
        while reader.read_record(&mut record).map_err(to_error)? {
            let row: Vec<_> = record
                .iter()
                .map(|cell| Raw::Text(Cow::Borrowed(cell)))
                .collect();
            on_row(&row, text.progress.done())?;
        }
        Ok(())
    }
}

fn reader(delimiter: u8) -> ReaderBuilder {
    let mut builder = ReaderBuilder::new();
    builder
        .delimiter(delimiter)
        .has_headers(false)
        .flexible(true);
    builder
}

/// The separator that splits most rows in the same number of cells.
fn find_delimiter(sample: &[u8]) -> u8 {
    const ROWS: usize = 50;
    let score = |delimiter: u8| {
        let widths: Vec<_> = reader(delimiter)
            .from_reader(sample)
            .byte_records()
            .take(ROWS)
            .map_while(std::result::Result::ok)
            .map(|record| record.len())
            .collect();
        let same = |width: usize| widths.iter().filter(|&&other| other == width).count();
        widths
            .iter()
            .filter(|&&width| width > 1)
            .map(|&width| (same(width), width))
            .max()
            .unwrap_or_default()
    };
    // `max_by_key` keeps the last of equals, so the comma goes at the end.
    (*b"|\t;,")
        .into_iter()
        .max_by_key(|&delimiter| score(delimiter))
        .unwrap_or(b',')
}

fn to_error(error: csv::Error) -> Error {
    let message = error.to_string();
    match error.into_kind() {
        ErrorKind::Io(error) => Error::Io(error),
        _ => Error::Damaged(message),
    }
}
