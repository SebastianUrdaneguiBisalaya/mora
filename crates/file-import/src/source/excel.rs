use std::{
    borrow::Cow,
    fs::File,
    io::{BufReader, Read},
    path::Path,
};

use calamine::{
    Data, DataRef, ExcelDateTime, OdsError, Reader, SheetType, SheetVisible, Sheets, XlsError,
    open_workbook_auto,
};
use chrono::NaiveDateTime;

use super::OnRow;
use crate::{Error, Result};
use mora_values::Raw;

/// A spreadsheet, of which one sheet is read.
pub struct Excel {
    workbook: Sheets<BufReader<File>>,
    sheets: Vec<String>,
    selected: usize,
}

impl Excel {
    pub fn open(path: &Path) -> Result<Self> {
        check_password(path)?;
        let workbook = open_workbook_auto(path).map_err(to_error)?;
        let sheets: Vec<_> = workbook
            .sheets_metadata()
            .iter()
            .filter(|sheet| {
                sheet.typ == SheetType::WorkSheet && sheet.visible == SheetVisible::Visible
            })
            .map(|sheet| sheet.name.clone())
            .collect();
        if sheets.is_empty() {
            return Err(Error::Empty);
        }
        Ok(Self {
            workbook,
            sheets,
            selected: 0,
        })
    }

    pub fn sheets(&self) -> &[String] {
        &self.sheets
    }

    pub fn sheet(&self) -> &str {
        &self.sheets[self.selected]
    }

    pub fn select(&mut self, name: &str) -> Result<()> {
        self.selected = self
            .sheets
            .iter()
            .position(|sheet| sheet == name)
            .ok_or(Error::SheetNotFound)?;
        Ok(())
    }

    /// Goes to the next sheet. Returns `false` if there are no more.
    pub fn select_next(&mut self) -> bool {
        let has_next = self.selected + 1 < self.sheets.len();
        self.selected += usize::from(has_next);
        has_next
    }

    pub fn read(&mut self, on_row: OnRow<'_>) -> Result<()> {
        let name = &self.sheets[self.selected];
        // Only the modern format can be read without holding the whole sheet.
        let Sheets::Xlsx(workbook) = &mut self.workbook else {
            let range = self.workbook.worksheet_range(name).map_err(to_error)?;
            let height = range.height().max(1) as f64;
            for (index, row) in range.rows().enumerate() {
                let row: Vec<_> = row.iter().map(read_cell).collect();
                on_row(&row, (index + 1) as f64 / height)?;
            }
            return Ok(());
        };

        let damaged = |error: calamine::XlsxError| to_error(error.into());
        let mut reader = workbook.worksheet_cells_reader(name).map_err(damaged)?;
        let is_percentage: Vec<_> = reader
            .styles()
            .iter()
            .map(|style| {
                style
                    .number_format
                    .as_ref()
                    .is_some_and(|format| format.format_code.contains('%'))
            })
            .collect();
        let height = f64::from(reader.dimensions().end.0) + 1.0;
        let mut row = Vec::new();
        let mut current = 0;
        while let Some((cell, style)) = reader.next_cell_with_style_id().map_err(damaged)? {
            let (index, column) = cell.get_position();
            if index != current {
                on_row(&row, (f64::from(index) / height).min(1.0))?;
                row.clear();
                current = index;
            }
            let column = column as usize;
            if row.len() <= column {
                row.resize(column + 1, Raw::Empty);
            }
            row[column] = match read_cell_ref(cell.get_value()) {
                Raw::Number(number) if is_percentage.get(style) == Some(&true) => {
                    Raw::Percentage(number)
                }
                value => value,
            };
        }
        on_row(&row, 1.0)
    }
}

fn read_cell(cell: &Data) -> Raw<'_> {
    match cell {
        Data::Int(number) => Raw::Number(*number as f64),
        Data::Float(number) => Raw::Number(*number),
        Data::String(text) | Data::DateTimeIso(text) | Data::DurationIso(text) => {
            Raw::Text(Cow::Borrowed(text))
        }
        Data::Bool(value) => Raw::Text(Cow::Borrowed(if *value { "true" } else { "false" })),
        Data::DateTime(date) => read_date(date),
        Data::Error(_) | Data::Empty => Raw::Empty,
    }
}

/// Shared strings belong to the workbook, so they are not copied.
fn read_cell_ref<'a>(cell: &DataRef<'a>) -> Raw<'a> {
    match cell {
        DataRef::SharedString(text) => Raw::Text(Cow::Borrowed(text)),
        other => read_cell(&Data::from(other.clone())).into_owned(),
    }
}

fn read_date(date: &ExcelDateTime) -> Raw<'static> {
    let days = date.as_f64();
    let at: Option<NaiveDateTime> = date.as_datetime();
    match at {
        // A time without a day, which Excel counts from 1900.
        Some(at) if (0.0..1.0).contains(&days) => {
            Raw::Text(at.format("%H:%M:%S").to_string().into())
        }
        Some(at) if date.is_datetime() => Raw::Date(at),
        // A duration, in days.
        _ => Raw::Number(days),
    }
}

/// With a password, a modern workbook becomes a container of the old format.
fn check_password(path: &Path) -> Result<()> {
    let is_modern = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.to_ascii_lowercase().starts_with("xls") && extension.len() == 4
        });
    let mut start = Vec::new();
    File::open(path)?.take(4).read_to_end(&mut start)?;
    if is_modern && start == [0xd0, 0xcf, 0x11, 0xe0] {
        return Err(Error::Protected);
    }
    Ok(())
}

fn to_error(error: calamine::Error) -> Error {
    match error {
        calamine::Error::Io(error) => Error::Io(error),
        calamine::Error::Xls(XlsError::Password) | calamine::Error::Ods(OdsError::Password) => {
            Error::Protected
        }
        error => Error::Damaged(error.to_string()),
    }
}
