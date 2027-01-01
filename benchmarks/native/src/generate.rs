//! One table of invented sales, always the same, as CSV and as Excel.

use std::{
    fs::{self, File},
    io::{BufWriter, Write},
    path::Path,
};

use rust_xlsxwriter::{ExcelDateTime, Format, Workbook};

use crate::Result;

/// The most rows that Mora imports.
const ROWS: u32 = 1_000_000;

const HEADER: [&str; 14] = [
    "Pedido",
    "Fecha",
    "Ciudad",
    "Canal",
    "Cliente",
    "Producto",
    "Categoría",
    "Vendedor",
    "Unidades",
    "Precio",
    "Descuento",
    "Total",
    "Estado",
    "Comentario",
];
const CITIES: [&str; 10] = [
    "Lima", "Arequipa", "Trujillo", "Chiclayo", "Piura", "Cusco", "Iquitos", "Huancayo", "Tacna",
    "Áncash",
];
const CHANNELS: [&str; 4] = ["Tienda propia", "Mayorista", "En línea", "Distribuidor"];
const PRODUCTS: [&str; 8] = [
    "Café tostado",
    "Chocolate",
    "Quinua",
    "Aceite de oliva",
    "Miel",
    "Mermelada",
    "Pisco",
    "Galletas",
];
const CATEGORIES: [&str; 3] = ["Alimentos", "Bebidas", "Dulces"];
const STATES: [&str; 3] = ["Entregado", "En camino", "Devuelto"];
const COMMENTS: [&str; 5] = [
    "Entregar por la mañana, en la puerta principal",
    "Cliente frecuente: revisar si tiene descuento",
    "Llamar antes de salir del almacén",
    "El pedido va con factura y guía de remisión",
    "Sin observaciones",
];

/// A cell, as each format needs it.
enum Value {
    Text(String),
    Number(f64),
    Date { year: u16, month: u8, day: u8 },
}

/// Numbers that look random but are the same in every run: `SplitMix64`.
struct Random(u64);

impl Random {
    fn below(&mut self, limit: u32) -> u32 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut mixed = self.0;
        mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        mixed ^= mixed >> 31;
        (mixed % u64::from(limit)) as u32
    }

    fn one_of(&mut self, values: &[&str]) -> Value {
        Value::Text(values[self.below(values.len() as u32) as usize].to_owned())
    }
}

fn row(number: u32, random: &mut Random) -> [Value; 14] {
    let units = random.below(40) + 1;
    let cents = random.below(20_000) + 100;
    let discount = random.below(30);
    let total = (f64::from(units * cents) * f64::from(100 - discount) / 100.0).round() / 100.0;
    [
        Value::Text(format!("PED-{number:08}")),
        Value::Date {
            year: 2022 + random.below(4) as u16,
            month: random.below(12) as u8 + 1,
            day: random.below(28) as u8 + 1,
        },
        random.one_of(&CITIES),
        random.one_of(&CHANNELS),
        Value::Text(format!("Cliente {:06}", random.below(200_000))),
        random.one_of(&PRODUCTS),
        random.one_of(&CATEGORIES),
        Value::Text(format!("Vendedor {:03}", random.below(300))),
        Value::Number(units.into()),
        Value::Number(f64::from(cents) / 100.0),
        Value::Number(f64::from(discount) / 100.0),
        Value::Number(total),
        random.one_of(&STATES),
        random.one_of(&COMMENTS),
    ]
}

/// Writes `sales.csv` and `sales.xlsx`, unless they are already there.
pub fn files(folder: &Path) -> Result<()> {
    fs::create_dir_all(folder)?;
    let [csv, excel] = ["sales.csv", "sales.xlsx"].map(|name| folder.join(name));
    if !csv.exists() {
        write_csv(&csv)?;
    }
    if !excel.exists() {
        write_excel(&excel)?;
    }
    Ok(())
}

fn write_csv(path: &Path) -> Result<()> {
    // Under another name until it is whole, or an interrupted run would leave half.
    let partial = path.with_extension("partial");
    let mut file = BufWriter::new(File::create(&partial)?);
    writeln!(file, "{}", HEADER.join(","))?;
    let mut random = Random(42);
    for number in 1..=ROWS {
        let cells = row(number, &mut random).map(|value| match value {
            Value::Text(text) if text.contains(',') => format!("\"{text}\""),
            Value::Text(text) => text,
            Value::Number(number) => number.to_string(),
            Value::Date { year, month, day } => format!("{year}-{month:02}-{day:02}"),
        });
        writeln!(file, "{}", cells.join(","))?;
    }
    file.flush()?;
    fs::rename(partial, path)?;
    Ok(())
}

fn write_excel(path: &Path) -> Result<()> {
    let partial = path.with_extension("partial");
    let mut workbook = Workbook::new();
    let date = Format::new().set_num_format("yyyy-mm-dd");
    let sheet = workbook.add_worksheet_with_constant_memory()?;
    for (column, name) in (0..).zip(HEADER) {
        sheet.write_string(0, column, name)?;
    }
    let mut random = Random(42);
    for number in 1..=ROWS {
        for (column, value) in (0..).zip(row(number, &mut random)) {
            match value {
                Value::Text(text) => sheet.write_string(number, column, text)?,
                Value::Number(value) => sheet.write_number(number, column, value)?,
                Value::Date { year, month, day } => {
                    let day = ExcelDateTime::from_ymd(year, month, day)?;
                    sheet.write_datetime_with_format(number, column, day, &date)?
                }
            };
        }
    }
    workbook.save(&partial)?;
    fs::rename(partial, path)?;
    Ok(())
}
