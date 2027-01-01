//! Readers of each format. All give the same: rows of cells, one at a time.

mod csv;
mod excel;
mod json;
mod text;

use std::path::Path;

use serde::Serialize;

use crate::{
    Error, Result,
    analysis::Hints,
    value::{Decimal, Raw},
};

pub use excel::Excel;
use text::Input;

/// Receives each row with the part of the file already read, from 0 to 1.
pub type OnRow<'a> = &'a mut dyn FnMut(&[Raw<'_>], f64) -> Result<()>;

/// Format of an imported file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FileFormat {
    /// Text with separators.
    Csv,
    /// Any spreadsheet.
    Excel,
    /// An array of objects, alone or inside an object, or one object per line.
    Json,
}

impl FileFormat {
    /// Recognizes it by the extension.
    ///
    /// # Errors
    ///
    /// Fails if Mora does not read that extension.
    pub fn of(path: &Path) -> Result<Self> {
        let extension = path
            .extension()
            .and_then(|extension| extension.to_str())
            .map(str::to_ascii_lowercase);
        match extension.as_deref() {
            Some("csv" | "tsv" | "txt") => Ok(Self::Csv),
            Some("xlsx" | "xlsm" | "xlsb" | "xls" | "ods") => Ok(Self::Excel),
            Some("json" | "jsonl" | "ndjson") => Ok(Self::Json),
            _ => Err(Error::Unsupported),
        }
    }
}

/// An open file or a pasted table. It can be read more than once.
pub enum Source {
    Csv(csv::Csv),
    Excel(Box<Excel>),
    Json(json::Json),
}

impl Source {
    pub fn open(path: &Path) -> Result<Self> {
        Ok(match FileFormat::of(path)? {
            FileFormat::Csv => Self::Csv(csv::Csv::new(Input::file(path)?)?),
            FileFormat::Json => Self::Json(json::Json::new(Input::file(path)?)?),
            FileFormat::Excel => Self::Excel(Box::new(Excel::open(path)?)),
        })
    }

    /// Spreadsheets copy with tabs, but any format is accepted.
    pub fn pasted(text: String) -> Result<Self> {
        let is_json = text.trim_start().starts_with(['[', '{']);
        let input = Input::text(text);
        Ok(if is_json {
            Self::Json(json::Json::new(input)?)
        } else {
            Self::Csv(csv::Csv::new(input)?)
        })
    }

    pub const fn hints(&self, day_first: bool) -> Hints {
        Hints {
            // A semicolon is used where the comma separates decimals.
            decimal: match self {
                Self::Csv(csv) if csv.delimiter() == b';' => Decimal::Comma,
                _ => Decimal::Point,
            },
            day_first,
        }
    }

    /// Names of the columns, if they are not in a row. Complete after reading once.
    pub fn names(&self) -> &[String] {
        match self {
            Self::Json(json) => json.names(),
            _ => &[],
        }
    }

    pub const fn has_names(&self) -> bool {
        matches!(self, Self::Json(json) if json.has_objects())
    }

    /// Reads every row that is not blank.
    pub fn read(&mut self, on_row: OnRow<'_>) -> Result<()> {
        let skip_blank: OnRow<'_> = &mut |row, done| {
            if row.iter().all(Raw::is_blank) {
                Ok(())
            } else {
                on_row(row, done)
            }
        };
        match self {
            Self::Csv(csv) => csv.read(skip_blank),
            Self::Excel(excel) => excel.read(skip_blank),
            Self::Json(json) => json.read(skip_blank),
        }
    }
}
