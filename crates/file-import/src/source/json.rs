use std::{
    borrow::Cow,
    collections::HashMap,
    fmt,
    io::{BufRead, BufReader, Read},
};

use serde::de::{
    DeserializeSeed, Deserializer, Error as _, IgnoredAny, MapAccess, SeqAccess, Visitor,
};
use serde_json::{Map, Value};

use super::{
    OnRow,
    text::{Input, Progress},
};
use crate::{Error, MAX_COLUMNS, Result};
use mora_values::Raw;

#[derive(Clone, Copy)]
enum Layout {
    /// `[{...}, {...}]`, or `{"data": [{...}]}` and similar.
    Document,
    /// One value per line.
    Lines,
}

/// An array of objects or of arrays, or one of them per line.
pub struct Json {
    input: Input,
    layout: Layout,
    has_objects: bool,
    columns: Columns,
}

impl Json {
    pub fn new(input: Input) -> Result<Self> {
        let layout = find_layout(&input)?;
        let mut json = Self {
            input,
            layout,
            has_objects: false,
            columns: Columns::default(),
        };
        // Only the first row is needed to know if the rows have names.
        let mut has_rows = false;
        let result = json.read(&mut |_, _| {
            has_rows = true;
            Err(Error::Cancelled)
        });
        match result {
            Err(Error::Cancelled) => {}
            Err(error) => return Err(error),
            Ok(()) if !has_rows => return Err(Error::Empty),
            Ok(()) => {}
        }
        json.has_objects = !json.columns.names.is_empty();
        Ok(json)
    }

    pub const fn has_objects(&self) -> bool {
        self.has_objects
    }

    pub fn names(&self) -> &[String] {
        &self.columns.names
    }

    pub fn read(&mut self, on_row: OnRow<'_>) -> Result<()> {
        let text = self.input.open()?;
        let reader = BufReader::new(text.reader);
        let mut rows = Rows {
            columns: &mut self.columns,
            progress: &text.progress,
            on_row,
            count: 0,
            failure: None,
        };
        let result = match self.layout {
            Layout::Document => {
                let mut deserializer = serde_json::Deserializer::from_reader(reader);
                Document(&mut rows)
                    .deserialize(&mut deserializer)
                    .and_then(|()| deserializer.end())
            }
            Layout::Lines => serde_json::Deserializer::from_reader(reader)
                .into_iter::<Value>()
                .try_for_each(|value| rows.add(value?)),
        };
        match (rows.failure, result) {
            (Some(failure), _) => Err(failure),
            (None, Err(error)) if error.is_io() => Err(Error::Io(error.into())),
            (None, Err(error)) => Err(Error::Damaged(error.to_string())),
            (None, Ok(())) => Ok(()),
        }
    }
}

fn find_layout(input: &Input) -> Result<Layout> {
    const LONGEST_LINE: u64 = 1 << 20;
    let mut reader = BufReader::new(input.open()?.reader);
    let mut line = String::new();
    while line.trim().is_empty() {
        line.clear();
        if reader.by_ref().take(LONGEST_LINE).read_line(&mut line)? == 0 {
            return Err(Error::Empty);
        }
    }
    let is_complete = serde_json::from_str::<IgnoredAny>(&line).is_ok();
    let mut next = String::new();
    while next.trim().is_empty() {
        next.clear();
        if reader.by_ref().take(LONGEST_LINE).read_line(&mut next)? == 0 {
            return Ok(Layout::Document);
        }
    }
    Ok(if is_complete {
        Layout::Lines
    } else {
        Layout::Document
    })
}

/// Position of each property. Objects may not have all, or have them in another order.
#[derive(Default)]
struct Columns {
    names: Vec<String>,
    positions: HashMap<String, usize>,
}

impl Columns {
    fn position(&mut self, name: String) -> usize {
        *self.positions.entry(name).or_insert_with_key(|name| {
            self.names.push(name.clone());
            self.names.len() - 1
        })
    }

    /// Puts each property in its column. Nested ones are called `parent.child`.
    fn fill(&mut self, row: &mut Vec<Raw<'static>>, prefix: &str, object: Map<String, Value>) {
        for (key, value) in object {
            let name = if prefix.is_empty() {
                key
            } else {
                format!("{prefix}.{key}")
            };
            match value {
                Value::Object(child) => self.fill(row, &name, child),
                value => {
                    let position = self.position(name);
                    if row.len() <= position {
                        row.resize(position + 1, Raw::Empty);
                    }
                    row[position] = read_value(&value);
                }
            }
        }
    }
}

fn read_value(value: &Value) -> Raw<'static> {
    /// From here on, a decimal number loses digits.
    const MAX_INTEGER: u64 = 1 << 53;
    match value {
        Value::Null => Raw::Empty,
        Value::String(text) => Raw::Text(Cow::Owned(text.clone())),
        Value::Number(number) => match (number.as_f64(), number.is_f64()) {
            (Some(value), is_decimal) if is_decimal || value.abs() < MAX_INTEGER as f64 => {
                Raw::Number(value)
            }
            _ => Raw::Text(Cow::Owned(number.to_string())),
        },
        other => Raw::Text(Cow::Owned(other.to_string())),
    }
}

struct Rows<'a> {
    columns: &'a mut Columns,
    progress: &'a Progress,
    on_row: OnRow<'a>,
    count: usize,
    /// The reader of JSON has its own errors, so ours waits here.
    failure: Option<Error>,
}

impl Rows<'_> {
    fn add(&mut self, value: Value) -> serde_json::Result<()> {
        self.count += 1;
        let mut row = Vec::new();
        match value {
            Value::Object(object) => self.columns.fill(&mut row, "", object),
            Value::Array(cells) => row.extend(cells.iter().map(read_value)),
            value => row.push(read_value(&value)),
        }
        let result = if self.columns.names.len() > MAX_COLUMNS {
            Err(Error::TooManyColumns)
        } else {
            (self.on_row)(&row, self.progress.done())
        };
        result.map_err(|failure| {
            self.failure = Some(failure);
            serde_json::Error::custom("stopped")
        })
    }
}

/// Reads the array of rows, or the first property that has one.
struct Document<'a, 'b>(&'a mut Rows<'b>);

impl<'de> DeserializeSeed<'de> for Document<'_, '_> {
    type Value = ();

    fn deserialize<D: Deserializer<'de>>(
        self,
        deserializer: D,
    ) -> std::result::Result<(), D::Error> {
        deserializer.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for Document<'_, '_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("an array of rows")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut array: A) -> std::result::Result<(), A::Error> {
        while let Some(value) = array.next_element()? {
            self.0.add(value).map_err(A::Error::custom)?;
        }
        Ok(())
    }

    fn visit_map<A: MapAccess<'de>>(self, mut object: A) -> std::result::Result<(), A::Error> {
        while object.next_key::<IgnoredAny>()?.is_some() {
            if self.0.count == 0 {
                object.next_value_seed(Property(self.0))?;
            } else {
                object.next_value::<IgnoredAny>()?;
            }
        }
        Ok(())
    }
}

/// A property of the document, which may have the rows or not.
struct Property<'a, 'b>(&'a mut Rows<'b>);

impl<'de> DeserializeSeed<'de> for Property<'_, '_> {
    type Value = ();

    fn deserialize<D: Deserializer<'de>>(
        self,
        deserializer: D,
    ) -> std::result::Result<(), D::Error> {
        deserializer.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for Property<'_, '_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("any value")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, array: A) -> std::result::Result<(), A::Error> {
        Document(self.0).visit_seq(array)
    }

    fn visit_map<A: MapAccess<'de>>(self, object: A) -> std::result::Result<(), A::Error> {
        Document(self.0).visit_map(object)
    }

    fn visit_bool<E>(self, _: bool) -> std::result::Result<(), E> {
        Ok(())
    }

    fn visit_i64<E>(self, _: i64) -> std::result::Result<(), E> {
        Ok(())
    }

    fn visit_u64<E>(self, _: u64) -> std::result::Result<(), E> {
        Ok(())
    }

    fn visit_f64<E>(self, _: f64) -> std::result::Result<(), E> {
        Ok(())
    }

    fn visit_str<E>(self, _: &str) -> std::result::Result<(), E> {
        Ok(())
    }

    fn visit_unit<E>(self) -> std::result::Result<(), E> {
        Ok(())
    }
}
