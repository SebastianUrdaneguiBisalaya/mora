use mora_chart_export::{parse, pdf, png};
use std::time::Instant;

fn main() -> Result<(), String> {
    let mut svg = String::from(
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="white"/>"##,
    );
    for (i, name) in ["DM Sans", "Manrope", "Source Serif 4"].iter().enumerate() {
        for j in 0..4 {
            let weight = 400 + 100 * j;
            let y = 60 + (i * 4 + j) * 70;
            svg.push_str(&format!(r##"<text x="20" y="{y}" font-family="'{name} Variable'" font-size="40" font-weight="{weight}">{name} {weight} Café</text><rect x="650" y="{}" width="{}" height="44" fill="#346999"/>"##,y-40,weight));
        }
    }
    svg.push_str("</svg>");
    for name in ["png", "selectable", "outlines"] {
        let start = Instant::now();
        let tree = parse(&svg).map_err(|e| format!("{e:?}"))?;
        let bytes = if name == "png" {
            png(&tree, 3)
        } else {
            pdf(&tree, name == "selectable", 96.)
        }
        .map_err(|e| format!("{e:?}"))?;
        let ms = start.elapsed().as_secs_f64() * 1000.;
        if name != "png"
            && bytes.windows(10).any(|part| part == b"/ToUnicode") != (name == "selectable")
        {
            return Err("Unexpected PDF text mode".into());
        }
        if name == "png"
            && image::load_from_memory(&bytes)
                .map_err(|e| e.to_string())?
                .width()
                != 4800
        {
            return Err("Unexpected scale".into());
        }
        let ext = if name == "png" { "png" } else { "pdf" };
        std::fs::write(format!("target/benchmarks/{name}.{ext}"), &bytes)
            .map_err(|e| e.to_string())?;
        println!("{name} {ms} {}", bytes.len());
    }
    Ok(())
}
