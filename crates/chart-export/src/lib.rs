//! Local piece rendering.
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

/// Parse with only local typefaces and data images.
pub fn parse(svg: &str) -> Result<usvg::Tree, Error> {
    match parse_with(svg, &FONTS) {
        Err(Error::MissingGlyph) => parse_with(svg, &ALL_FONTS),
        result => result,
    }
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
                let tree = parse(&self.source)?;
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
