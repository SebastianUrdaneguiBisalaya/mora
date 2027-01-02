//! Local piece rendering.
use base64::{Engine, prelude::BASE64_STANDARD};
use resvg::{tiny_skia, usvg};
use std::sync::{Arc, LazyLock};
use std::{
    io::{Cursor, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

/// The typefaces of the editor.
static FONTS: LazyLock<Arc<usvg::fontdb::Database>> = LazyLock::new(|| Arc::new(bundled()));

/// Also the fonts of the computer, which the editor falls back to for the
/// characters that its typefaces lack. Reading them is slow, so it waits until
/// a piece needs them.
static ALL_FONTS: LazyLock<Arc<usvg::fontdb::Database>> = LazyLock::new(|| {
    let mut fonts = bundled();
    fonts.load_system_fonts();
    // macOS has a font with every character, but it only draws boxes.
    let boxes: Vec<_> = fonts
        .faces()
        .filter(|face| {
            face.families
                .iter()
                .any(|(name, _)| name.to_lowercase().contains("lastresort"))
        })
        .map(|face| face.id)
        .collect();
    for id in boxes {
        fonts.remove_face(id);
    }
    Arc::new(fonts)
});

fn bundled() -> usvg::fontdb::Database {
    let mut fonts = usvg::fontdb::Database::new();
    macro_rules! family {
        ($slug:literal) => {
            fonts.load_font_data(include_bytes!(concat!("../fonts/", $slug, "-400.ttf")).to_vec());
            fonts.load_font_data(include_bytes!(concat!("../fonts/", $slug, "-500.ttf")).to_vec());
            fonts.load_font_data(include_bytes!(concat!("../fonts/", $slug, "-600.ttf")).to_vec());
            fonts.load_font_data(include_bytes!(concat!("../fonts/", $slug, "-700.ttf")).to_vec());
        };
    }
    family!("dm-sans");
    family!("manrope");
    family!("source-serif-4");
    fonts.set_sans_serif_family("DM Sans Variable");
    fonts
}

/// Rendering failures are stable codes for the export dialog.
#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Error {
    /// Malformed drawing or encoding failure.
    Render,
    /// Outside the raster memory budget.
    TooLarge,
    /// No font, bundled or of the computer, covers a character.
    MissingGlyph,
    /// Preserve existing files until replacement is confirmed.
    Exists,
    /// Stopped before publication.
    Cancelled,
    /// The folder, filename or file write failed.
    Io,
}

/// A font of the user that a drawing needs.
#[derive(serde::Deserialize)]
pub struct Typeface {
    /// As the drawing names it, which can differ from what the file says.
    pub family: String,
    /// The weights it is used for, from the first to the last.
    pub weights: (u16, u16),
    /// TTF or OTF, in Base64.
    pub content: String,
}

/// Parse with only local typefaces and data images.
pub fn parse(svg: &str) -> Result<usvg::Tree, Error> {
    parse_using(svg, &[])
}

/// The same, with typefaces of the user too.
pub fn parse_using(svg: &str, typefaces: &[Typeface]) -> Result<usvg::Tree, Error> {
    match parse_with(svg, &with_typefaces(&FONTS, typefaces)?) {
        Err(Error::MissingGlyph) => parse_with(svg, &with_typefaces(&ALL_FONTS, typefaces)?),
        result => result,
    }
}

fn with_typefaces(
    fonts: &Arc<usvg::fontdb::Database>,
    typefaces: &[Typeface],
) -> Result<Arc<usvg::fontdb::Database>, Error> {
    if typefaces.is_empty() {
        return Ok(Arc::clone(fonts));
    }
    let mut fonts = usvg::fontdb::Database::clone(fonts);
    // One of the computer with the same name must not win.
    let others: Vec<_> = fonts
        .faces()
        .filter(|face| {
            face.families
                .iter()
                .any(|(name, _)| typefaces.iter().any(|own| own.family == *name))
        })
        .map(|face| face.id)
        .collect();
    for id in others {
        fonts.remove_face(id);
    }
    for Typeface {
        family,
        weights: (first, last),
        content,
    } in typefaces
    {
        let content = BASE64_STANDARD.decode(content).map_err(|_| Error::Render)?;
        let source = usvg::fontdb::Source::Binary(Arc::new(content));
        let loaded = fonts.load_font_source(source);
        let id = *loaded.first().ok_or(Error::Render)?;
        let info = fonts.face(id).ok_or(Error::Render)?.clone();
        fonts.remove_face(id);
        // Exactly the weights that the editor uses it for.
        for weight in [400, 500, 600, 700] {
            if (*first..=*last).contains(&weight) {
                let mut face = info.clone();
                face.families =
                    vec![(family.clone(), usvg::fontdb::Language::English_UnitedStates)];
                face.weight = usvg::fontdb::Weight(weight);
                face.style = usvg::fontdb::Style::Normal;
                face.stretch = usvg::fontdb::Stretch::Normal;
                fonts.push_face_info(face);
            }
        }
    }
    Ok(Arc::new(fonts))
}

fn parse_with(svg: &str, fonts: &Arc<usvg::fontdb::Database>) -> Result<usvg::Tree, Error> {
    let missing = AtomicBool::new(false);
    let invalid = AtomicBool::new(false);
    let fallback = usvg::FontResolver::default_fallback_selector();
    let resolve = usvg::ImageHrefResolver::default_data_resolver();
    let mut options = usvg::Options {
        fontdb: Arc::clone(fonts),
        font_family: "DM Sans Variable".into(),
        ..Default::default()
    };

    options.image_href_resolver.resolve_string = Box::new(|_, _| None);
    options.font_resolver.select_fallback = Box::new(|c, used, db| {
        let id = fallback(c, used, db);
        if id.is_none() {
            missing.store(true, Ordering::Relaxed);
        }
        id
    });
    options.image_href_resolver.resolve_data = Box::new(|mime, data, opts| {
        let valid = match mime {
            "image/svg+xml" => {
                data.starts_with(b"<")
                    || std::str::from_utf8(&data).is_ok_and(|s| s.trim_start().starts_with('<'))
            }
            "image/png" | "image/jpeg" => image::ImageReader::new(Cursor::new(data.as_slice()))
                .with_guessed_format()
                .ok()
                .and_then(|r| r.into_dimensions().ok())
                .is_some_and(|(w, h)| fits(w, h)),
            _ => false,
        };
        let image = if valid {
            resolve(mime, data, opts)
        } else {
            None
        };
        if image.is_none() {
            invalid.store(true, Ordering::Relaxed);
        }
        image
    });
    let tree = usvg::Tree::from_str(svg, &options).map_err(|_| Error::Render)?;
    if invalid.load(Ordering::Relaxed) {
        return Err(Error::Render);
    }
    if missing.load(Ordering::Relaxed) {
        return Err(Error::MissingGlyph);
    }
    Ok(tree)
}

/// Scale paths before rasterization so text remains sharp.
pub fn png(tree: &usvg::Tree, scale: u32) -> Result<Vec<u8>, Error> {
    let size = tree.size().to_int_size();
    let w = size.width().saturating_mul(scale);
    let h = size.height().saturating_mul(scale);
    if !(1..=3).contains(&scale) || !fits(w, h) {
        return Err(Error::TooLarge);
    }
    let mut pixels = tiny_skia::Pixmap::new(w, h).ok_or(Error::TooLarge)?;
    resvg::render(
        tree,
        tiny_skia::Transform::from_scale(scale as f32, scale as f32),
        &mut pixels.as_mut(),
    );
    pixels.encode_png().map_err(|_| Error::Render)
}

/// The benchmark also renders outlines to check the cost of selectable text.
pub fn pdf(tree: &usvg::Tree, embed_text: bool, dpi: f32) -> Result<Vec<u8>, Error> {
    svg2pdf::to_pdf(
        tree,
        svg2pdf::ConversionOptions {
            embed_text,
            ..Default::default()
        },
        svg2pdf::PageOptions { dpi },
    )
    .map_err(|_| Error::Render)
}

fn fits(w: u32, h: u32) -> bool {
    w.min(h) > 0 && w.max(h) <= 16384 && w.saturating_mul(h) <= 24_000_000
}

/// Show a folder in the file manager. Anything that is not a folder is refused,
/// because the system would run it or open it with its program.
pub fn show_folder(folder: &Path) -> Result<(), Error> {
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(Error::Io);
    }
    open::that_detached(folder).map_err(|_| Error::Io)
}

/// Restrict the destination suffix to the requested document type.
#[derive(serde::Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    /// Rasterize at the requested density.
    Png,
    /// Keep vector paths and selectable type.
    Pdf,
    /// Standalone drawing.
    Svg,
    /// Self-contained interactive document.
    Html,
}

/// A single composition, so a batch never holds all its raster buffers at once.
#[derive(serde::Deserialize)]
pub struct Request {
    /// User-selected existing directory.
    pub folder: std::path::PathBuf,
    /// One file name including the extension.
    pub name: String,
    /// Composed SVG or complete HTML.
    pub source: String,
    /// Fonts of the user that the drawing uses. Only for PNG and PDF.
    #[serde(default)]
    pub typefaces: Vec<Typeface>,
    /// Select the encoder.
    pub format: Format,
    /// PNG multiplier.
    pub scale: u32,
    /// A4 uses 150 pixels per inch.
    pub a4: bool,
    /// Explicit consent to overwrite this file.
    pub replace: bool,
}

impl Request {
    /// Render off the async runtime and publish only a completed file.
    pub fn write(&self, cancelled: &AtomicBool) -> Result<(), Error> {
        let check = || {
            if cancelled.load(Ordering::Relaxed) {
                Err(Error::Cancelled)
            } else {
                Ok(())
            }
        };
        check()?;
        let extension = match self.format {
            Format::Png => "png",
            Format::Pdf => "pdf",
            Format::Svg => "svg",
            Format::Html => "html",
        };
        if !self.folder.is_absolute()
            || self.name.contains(['/', '\\', ':'])
            || Path::new(&self.name).extension().and_then(|s| s.to_str()) != Some(extension)
        {
            return Err(Error::Io);
        }
        let path = self.folder.join(&self.name);
        if !self.replace && path.try_exists().map_err(|_| Error::Io)? {
            return Err(Error::Exists);
        }
        let rendered;
        let bytes = match self.format {
            Format::Svg | Format::Html => self.source.as_bytes(),
            Format::Pdf | Format::Png => {
                let tree = parse_using(&self.source, &self.typefaces)?;
                check()?;
                let size = tree.size().to_int_size();
                if !fits(size.width(), size.height()) {
                    return Err(Error::TooLarge);
                }
                rendered = match self.format {
                    Format::Png => png(&tree, self.scale)?,
                    _ => pdf(&tree, true, if self.a4 { 150. } else { 96. })?,
                };
                &rendered
            }
        };
        check()?;
        let mut file = tempfile::NamedTempFile::new_in(&self.folder).map_err(|_| Error::Io)?;
        file.write_all(bytes)
            .and_then(|()| file.as_file().sync_all())
            .map_err(|_| Error::Io)?;
        check()?;
        if self.replace {
            file.persist(path)
        } else {
            file.persist_noclobber(path)
        }
        .map(|_| ())
        .map_err(|e| {
            if e.error.kind() == std::io::ErrorKind::AlreadyExists {
                Error::Exists
            } else {
                Error::Io
            }
        })
    }
}
