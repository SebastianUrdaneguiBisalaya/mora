use mora_storage::Statement;
use rust_xlsxwriter::{Format, Workbook};
use serde_json::{Value, json};
use tempfile::TempDir;

use super::*;

const ROWS_ID: &str = "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c11";
const TABLE: &str = "rows_6f1c1a526f0e4d0e9d3c2f8f6a3b1c11";

struct Test {
    folder: TempDir,
    storage: Storage,
}

impl Test {
    fn new() -> Self {
        let folder = TempDir::new().unwrap();
        let storage = Storage::new(folder.path().join("mora.db"));
        storage.open(&[]).unwrap();
        Self { folder, storage }
    }

    fn file(&self, name: &str, content: impl AsRef<[u8]>) -> Origin {
        let path = self.folder.path().join(name);
        fs::write(&path, content).unwrap();
        Origin::Path(path)
    }

    fn import(&self, origin: Origin, sheet: Option<&str>) -> Result<Imported> {
        let request = Request {
            rows_id: ROWS_ID.to_owned(),
            origin,
            sheet: sheet.map(str::to_owned),
            day_first: true,
        };
        import(
            &self.storage,
            &request,
            &AtomicBool::new(false),
            &mut |_| {},
        )
    }

    fn query(&self, sql: &str) -> Value {
        let statement = Statement {
            sql: sql.to_owned(),
            params: vec![],
        };
        let rows = self.storage.run(&[statement]).unwrap().remove(0);
        rows.into_iter()
            .map(|row| row.into_iter().map(|(_, value)| value).collect::<Value>())
            .collect()
    }

    /// Imports, and gives the columns with their types and the stored rows.
    fn read(&self, origin: Origin) -> (Value, Value) {
        let imported = self.import(origin, None).unwrap();
        // Each import has other columns, and statements are cached by their text.
        let sql = format!("SELECT * FROM {TABLE} -- {:?}", imported.columns);
        let rows = self.query(&sql);
        assert_eq!(rows.as_array().unwrap().len(), imported.row_count);
        self.storage.drop_rows(ROWS_ID).unwrap();
        (columns(&imported), rows)
    }

    fn fails(&self, origin: Origin) -> &'static str {
        let code = self.import(origin, None).unwrap_err().code();
        let tables = self.query("SELECT name FROM sqlite_schema WHERE name LIKE 'rows%'");
        assert_eq!(tables, json!([]), "something stayed stored");
        code
    }
}

fn columns(imported: &Imported) -> Value {
    imported
        .columns
        .iter()
        .map(|column| json!([column.name, column.kind]))
        .collect()
}

fn pasted(text: &str) -> Origin {
    Origin::Text(text.to_owned())
}

#[test]
fn reads_the_csv_of_a_spanish_excel() {
    let test = Test::new();
    // Windows-1252, with semicolons and decimal commas.
    let content = b"Regi\xf3n;Ventas;Margen;Fecha\r\nJun\xedn;1.234,5;12,5%;31/01/2025\r\n\r\n\"A; B\";7;3%;01/02/2025\r\n";
    assert_eq!(
        test.read(test.file("ventas.csv", content)),
        (
            json!([
                ["Región", "text"],
                ["Ventas", "number"],
                ["Margen", "percentage"],
                ["Fecha", "date"]
            ]),
            json!([
                ["Junín", 1234.5, 0.125, "2025-01-31"],
                ["A; B", 7.0, 0.03, "2025-02-01"]
            ])
        )
    );
}

#[test]
fn reads_utf_16_and_tabs() {
    let test = Test::new();
    let content: Vec<u8> = "\u{feff}año\tpaís\n2024\tPerú\n"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    assert_eq!(
        test.read(test.file("datos.txt", content)),
        (
            json!([["año", "number"], ["país", "text"]]),
            json!([[2024.0, "Perú"]])
        )
    );
}

#[test]
fn finds_accents_far_from_the_start() {
    let test = Test::new();
    let mut content = b"nombre,n\n".to_vec();
    content.extend(b"abcdefgh,1\n".repeat(200_000));
    content.extend(b"Jun\xedn,2\n");
    test.import(test.file("largo.csv", content), None).unwrap();
    assert_eq!(
        test.query(&format!("SELECT c0 FROM {TABLE} WHERE c1 = 2")),
        json!([["Junín"]])
    );
}

#[test]
fn types_need_every_value_to_fit() {
    let test = Test::new();
    let (columns, rows) = test.read(pasted(
        "mezcla\tcodigo\tcon vacios\thora\n1\t007\t5\t2025-01-01 10:30\nx\t008\tN/A\t2025-01-02\n",
    ));
    assert_eq!(
        columns,
        json!([
            ["mezcla", "text"],
            ["codigo", "text"],
            ["con vacios", "number"],
            ["hora", "date"]
        ])
    );
    assert_eq!(
        rows,
        json!([
            ["1", "007", 5.0, "2025-01-01T10:30:00"],
            ["x", "008", null, "2025-01-02T00:00:00"]
        ])
    );
}

#[test]
fn one_value_can_settle_the_order_of_a_date() {
    let test = Test::new();
    let (_, rows) = test.read(pasted("fecha,n\n3/4/2025,1\n12/31/2025,2\n"));
    assert_eq!(rows, json!([["2025-03-04", 1.0], ["2025-12-31", 2.0]]));
}

#[test]
fn finds_the_header() {
    let test = Test::new();
    let header = |text: &str| test.read(pasted(text)).0;
    // Titles above, repeated names and missing ones.
    assert_eq!(
        header("Ventas 2025,,\n,,\na,a,\n1,2,3\n"),
        json!([["a", "number"], ["a 2", "number"], ["C", "number"]])
    );
    // Years are names, not data.
    assert_eq!(
        header("pais,2023,2024\nPeru,1,2\n"),
        json!([["pais", "text"], ["2023", "number"], ["2024", "number"]])
    );
    assert_eq!(
        header("Lima,10\nCusco,20\n"),
        json!([["A", "text"], ["B", "number"]])
    );
}

#[test]
fn reads_excel_with_several_sheets() {
    let test = Test::new();
    let mut workbook = Workbook::new();
    workbook.add_worksheet().set_name("Portada").unwrap();
    let sheet = workbook.add_worksheet().set_name("Ventas").unwrap();
    let date = Format::new().set_num_format("dd/mm/yyyy");
    let percentage = Format::new().set_num_format("0.0%");
    for (column, name) in ["Región", "Fecha", "Margen", "Ventas"].iter().enumerate() {
        sheet.write(0, column as u16, *name).unwrap();
    }
    sheet.write(1, 0, "Lima").unwrap();
    // January 1, 2025.
    sheet.write_with_format(1, 1, 45_658.0, &date).unwrap();
    sheet.write_with_format(1, 2, 0.125, &percentage).unwrap();
    sheet.write(1, 3, 1200.5).unwrap();
    let other = workbook.add_worksheet().set_name("Países").unwrap();
    other.write(0, 0, "País").unwrap();
    other.write(1, 0, "Perú").unwrap();
    let path = test.folder.path().join("libro.xlsx");
    workbook.save(&path).unwrap();

    let imported = test.import(Origin::Path(path.clone()), None).unwrap();
    let file = imported.file.as_ref().unwrap();
    assert_eq!(file.sheet.as_deref(), Some("Ventas"));
    assert_eq!(file.sheets, ["Portada", "Ventas", "Países"]);
    assert_eq!(
        columns(&imported),
        json!([
            ["Región", "text"],
            ["Fecha", "date"],
            ["Margen", "percentage"],
            ["Ventas", "number"]
        ])
    );
    assert_eq!(
        test.query(&format!("SELECT * FROM {TABLE}")),
        json!([["Lima", "2025-01-01", 0.125, 1200.5]])
    );

    test.storage.drop_rows(ROWS_ID).unwrap();
    let other = test
        .import(Origin::Path(path.clone()), Some("Países"))
        .unwrap();
    assert_eq!(columns(&other), json!([["País", "text"]]));
    assert_eq!(other.columns[0].samples, ["Perú"]);
    test.storage.drop_rows(ROWS_ID).unwrap();
    assert!(matches!(
        test.import(Origin::Path(path), Some("Otra")),
        Err(Error::SheetNotFound)
    ));
}

#[test]
fn reads_every_layout_of_json() {
    let test = Test::new();
    let expected = (
        json!([
            ["pais", "text"],
            ["ventas.total", "number"],
            ["fecha", "date"]
        ]),
        json!([["Perú", 5.0, null], ["Chile", null, "2025-01-31"]]),
    );
    let rows = [
        r#"{"pais":"Perú","ventas":{"total":5}}"#,
        r#"{"fecha":"2025-01-31","pais":"Chile"}"#,
    ];
    let array = format!("[{}]", rows.join(","));
    assert_eq!(test.read(test.file("a.json", &array)), expected);
    let inside = format!(r#"{{"estado":"ok","datos":{array},"otros":[1]}}"#);
    assert_eq!(test.read(test.file("b.json", inside)), expected);
    assert_eq!(test.read(test.file("c.ndjson", rows.join("\n"))), expected);
    assert_eq!(test.read(pasted(&array)), expected);
    assert_eq!(
        test.read(pasted(r#"[["a","b"],["x",2]]"#)),
        (json!([["a", "text"], ["b", "number"]]), json!([["x", 2.0]]))
    );
}

#[test]
fn failures_store_nothing() {
    let test = Test::new();
    assert_eq!(test.fails(test.file("vacio.csv", "")), "empty");
    assert_eq!(test.fails(test.file("solo_titulos.csv", "a,b\n")), "empty");
    assert_eq!(test.fails(test.file("vacio.json", "[]")), "empty");
    assert_eq!(
        test.fails(test.file("sin_tabla.json", r#"{"a":1}"#)),
        "empty"
    );
    assert_eq!(
        test.fails(test.file("cortado.json", r#"[{"a":1},{"a":"#)),
        "damaged"
    );
    assert_eq!(test.fails(test.file("binario.csv", [1, 0, 2])), "damaged");
    assert_eq!(
        test.fails(test.file("falso.xlsx", "no es un libro")),
        "damaged"
    );
    let container = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1];
    assert_eq!(test.fails(test.file("clave.xlsx", container)), "protected");
    assert_eq!(test.fails(test.file("foto.png", "x")), "unsupported");
    assert_eq!(test.fails(Origin::Path("no/existe.csv".into())), "io");
    assert_eq!(
        test.fails(pasted(&"1\n".repeat(MAX_ROWS + 1))),
        "too-many-rows"
    );
    assert_eq!(
        test.fails(pasted(&format!("{}1\n1\n", "1,".repeat(MAX_COLUMNS)))),
        "too-many-columns"
    );
    let large = test.folder.path().join("grande.csv");
    fs::File::create(&large)
        .unwrap()
        .set_len(MAX_BYTES + 1)
        .unwrap();
    assert_eq!(test.fails(Origin::Path(large)), "too-large");
}

#[test]
fn reports_real_progress_and_can_be_cancelled_while_storing() {
    let test = Test::new();
    let request = Request {
        rows_id: ROWS_ID.to_owned(),
        origin: pasted(&format!("n\n{}", "1\n".repeat(300_000))),
        sheet: None,
        day_first: true,
    };
    let cancelled = AtomicBool::new(false);
    let mut reports = Vec::new();
    let result = import(&test.storage, &request, &cancelled, &mut |progress| {
        reports.push(progress);
        cancelled.store(progress.rows > 0, Ordering::Relaxed);
    });
    assert!(matches!(result, Err(Error::Cancelled)));
    assert!(reports.is_sorted_by(|a, b| a.done <= b.done && a.rows <= b.rows));
    assert_eq!(reports.last().unwrap().total, Some(300_000));
    assert_eq!(
        test.query("SELECT name FROM sqlite_schema WHERE name LIKE 'rows%'"),
        json!([])
    );
}
