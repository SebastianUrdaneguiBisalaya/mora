use base64::{Engine, prelude::BASE64_STANDARD};
use mora_chart_export::{Error, Format, Request, Typeface, parse, parse_using, pdf, png};
use std::{fs, sync::atomic::AtomicBool};

fn drawing(content: &str) -> String {
    format!(r#"<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50">{content}</svg>"#)
}

#[test]
fn all_weights_are_embedded_with_unicode_maps() {
    for slug in ["dm-sans", "manrope", "source-serif-4"] {
        let family = match slug {
            "dm-sans" => "DM Sans",
            "manrope" => "Manrope",
            _ => "Source Serif 4",
        };
        let mut density = Vec::new();
        for weight in [400, 500, 600, 700] {
            let svg = drawing(&format!(
                r#"<text y="30" font-family="'{family} Variable', sans-serif" font-size="20" font-weight="{weight}">Café</text>"#
            ));
            let tree = parse(&svg).unwrap();
            let bytes = pdf(&tree, true, 96.).unwrap();
            let content = String::from_utf8_lossy(&bytes);
            assert!(content.contains("/ToUnicode"));
            assert!(
                content.contains(&format!("Mora-{slug}-{weight}")),
                "{slug} {weight}"
            );
            assert!(!content.contains("/Subtype /Image"));
            let pixmap = resvg::tiny_skia::Pixmap::decode_png(&png(&tree, 3).unwrap()).unwrap();
            density.push(
                pixmap
                    .pixels()
                    .iter()
                    .map(|p| u64::from(p.alpha()))
                    .sum::<u64>(),
            );
        }
        assert!(
            density.windows(2).all(|pair| pair[0] < pair[1]),
            "{slug}: {density:?}"
        );
    }
}

#[test]
fn characters_out_of_the_typefaces_use_the_fonts_of_the_computer() {
    // Other systems may have no fonts at all.
    if cfg!(any(target_os = "macos", target_os = "windows")) {
        let greek = parse(&drawing(r#"<text y="20">Αθήνα</text>"#)).unwrap();
        assert!(!greek.root().children().is_empty());
    }
    // U+10FFFF is not a character, so no font should have it.
    assert!(matches!(
        parse(&drawing("<text y=\"20\">\u{10FFFF}</text>")),
        Err(Error::MissingGlyph)
    ));
}

#[test]
fn typefaces_of_the_user_are_used_for_the_weights_they_are_given() {
    let font = |slug: &str, weights| Typeface {
        family: "Mine".into(),
        weights,
        content: BASE64_STANDARD.encode(fs::read(format!("fonts/{slug}.ttf")).unwrap()),
    };
    let text = |family: &str, weight: u16| {
        drawing(&format!(
            r#"<text y="30" font-family="'{family}', 'DM Sans Variable'" font-size="20" font-weight="{weight}">Ag</text>"#
        ))
    };
    let draw = |svg: &str, own: &[Typeface]| png(&parse_using(svg, own).unwrap(), 2).unwrap();
    let own = [
        font("source-serif-4-400", (1, 599)),
        font("source-serif-4-700", (600, 1000)),
    ];
    // What each weight must look like: the same font by its own name.
    for (weight, same) in [(400, 400), (500, 400), (600, 700), (700, 700)] {
        assert_eq!(
            draw(&text("Mine", weight), &own),
            draw(&text("Source Serif 4 Variable", same), &[])
        );
    }
    // Without it, the default one.
    assert_eq!(
        draw(&text("Mine", 400), &[]),
        draw(&text("DM Sans Variable", 400), &[])
    );
    let embedded = pdf(&parse_using(&text("Mine", 400), &own).unwrap(), true, 96.).unwrap();
    assert!(String::from_utf8_lossy(&embedded).contains("Mora-source-serif-4-400"));
}

#[test]
fn scales_alpha_and_budget() {
    let tree = parse(&drawing(r#"<rect width="10" height="10"/>"#)).unwrap();
    for scale in 1..=3 {
        let bytes = png(&tree, scale).unwrap();
        let image = resvg::tiny_skia::Pixmap::decode_png(&bytes).unwrap();
        assert_eq!((image.width(), image.height()), (80 * scale, 50 * scale));
        assert_eq!(image.pixel(0, 0).unwrap().alpha(), 255);
        assert_eq!(image.pixel(79 * scale, 49 * scale).unwrap().alpha(), 0);
    }
    let large = parse(&drawing("").replace("80", "10000")).unwrap();
    assert_eq!(png(&large, 3), Err(Error::TooLarge));
}

#[test]
fn image_references_cannot_open_files() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("local.svg");
    fs::write(&path, drawing(r#"<rect width="10" height="10"/>"#)).unwrap();
    let tree = parse(&drawing(&format!(
        r#"<image width="80" height="50" href="{}"/>"#,
        path.display()
    )))
    .unwrap();
    assert!(tree.root().children().is_empty());
}

#[test]
fn files_are_published_once_and_failures_leave_no_debris() {
    let folder = tempfile::tempdir().unwrap();
    let mut request = Request {
        folder: folder.path().into(),
        name: "sample.svg".into(),
        format: Format::Svg,
        source: drawing(""),
        typefaces: Vec::new(),
        scale: 1,
        a4: false,
        replace: false,
    };
    let running = AtomicBool::new(false);
    for (format, suffix) in [
        (Format::Svg, "svg"),
        (Format::Html, "html"),
        (Format::Png, "png"),
        (Format::Pdf, "pdf"),
    ] {
        request.format = format;
        request.name = format!("sample.{suffix}");
        request.source = if suffix == "html" {
            "<!doctype html>".into()
        } else {
            drawing(r#"<rect width="10" height="10"/>"#)
        };
        request.write(&running).unwrap();
        let path = folder.path().join(&request.name);
        let before = fs::read(&path).unwrap();
        assert!(!before.is_empty());
        assert_eq!(request.write(&running), Err(Error::Exists));
        request.replace = true;
        assert_eq!(request.write(&AtomicBool::new(true)), Err(Error::Cancelled));
        assert_eq!(fs::read(&path).unwrap(), before);
        request.write(&running).unwrap();
        request.replace = false;
    }
    request.replace = true;
    request.source = "broken".into();
    assert_eq!(request.write(&running), Err(Error::Render));
    request.name = "../escape.pdf".into();
    assert_eq!(request.write(&running), Err(Error::Io));
    assert_eq!(folder.path().read_dir().unwrap().count(), 4);
}

#[test]
fn embedded_images_reach_both_encoders() {
    let pixel = image::RgbImage::from_pixel(2, 2, image::Rgb([255, 0, 0]));
    let mut images = vec![(
        "svg+xml",
        drawing(r#"<rect width="80" height="50" fill="red"/>"#).into_bytes(),
    )];
    for (mime, format) in [
        ("png", image::ImageFormat::Png),
        ("jpeg", image::ImageFormat::Jpeg),
    ] {
        let mut data = std::io::Cursor::new(Vec::new());
        pixel.write_to(&mut data, format).unwrap();
        images.push((mime, data.into_inner()));
    }
    for (mime, bytes) in images {
        use std::fmt::Write;
        let mut data = String::new();
        for byte in bytes {
            write!(&mut data, "%{byte:02X}").unwrap();
        }
        let tree = parse(&drawing(&format!(
            r#"<image width="80" height="50" href="data:image/{mime},{data}"/>"#
        )))
        .unwrap();
        let bitmap = resvg::tiny_skia::Pixmap::decode_png(&png(&tree, 1).unwrap()).unwrap();
        assert!(bitmap.pixel(40, 25).unwrap().red() > 240, "{mime}");
        assert!(pdf(&tree, true, 96.).unwrap().starts_with(b"%PDF"));
    }
}

#[test]
fn only_existing_folders_are_shown() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("run.sh");
    std::fs::write(&file, "").unwrap();
    for path in [
        file.as_path(),
        &folder.path().join("missing"),
        std::path::Path::new("."),
    ] {
        assert_eq!(mora_chart_export::show_folder(path), Err(Error::Io));
    }
}
