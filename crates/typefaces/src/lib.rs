//! Reads the typefaces of the user. Whatever the file is, the result is a plain
//! font without variations, which the editor and every exported file draw alike.

#![warn(missing_docs)]

mod error;

use std::{fs::File, io::Read, path::Path};

use allsorts::{
    binary::read::ReadScope,
    font_data::FontData,
    subset::whole_font,
    tables::{Fixed, FontTableProvider, variable_fonts::fvar::FvarTable},
    tag,
    variations::{VariationError, instance},
};
use base64::{Engine, prelude::BASE64_STANDARD};
use serde::Serialize;
use ttf_parser::{Face, PlatformId, Width, name_id};

pub use error::{Error, Result};

/// Largest font, before and after unpacking it. The ones with Chinese or
/// Japanese are around 5 MB, and each drawing carries its fonts.
pub const MAX_SIZE: usize = 10_000_000;
/// The weights that Mora draws with. The export has the same ones.
const WEIGHTS: [f32; 4] = [400., 500., 600., 700.];
const MAX_NAME: usize = 100;

/// A font with a single weight.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Typeface {
    /// What the fonts of the same typeface share, like `Inter`.
    pub family: String,
    /// From 1 to 1000. 400 is the regular one.
    pub weight: u16,
    /// Whether its letters are slanted.
    pub italic: bool,
    /// The font as TTF or OTF, in Base64.
    pub content: String,
}

/// Reads a file of the user. A variable font becomes one font for each weight.
///
/// # Errors
///
/// Fails if the file cannot be read, is too large or is not a font.
pub fn read(path: &Path) -> Result<Vec<Typeface>> {
    let mut content = Vec::new();
    // One byte more, to know that it is larger.
    File::open(path)?
        .take(MAX_SIZE as u64 + 1)
        .read_to_end(&mut content)?;
    if content.len() > MAX_SIZE {
        return Err(Error::TooLarge);
    }
    parse(&content)
}

fn parse(content: &[u8]) -> Result<Vec<Typeface>> {
    // Collections have several typefaces, and no browser reads them.
    let is_font = [b"\0\x01\0\0".as_slice(), b"OTTO", b"true", b"wOFF", b"wOF2"]
        .iter()
        .any(|magic| content.starts_with(magic));
    if !is_font {
        return Err(Error::Unsupported);
    }
    // The size once unpacked, which these formats say at the start.
    if content.starts_with(b"wOF") {
        let size = content
            .get(16..20)
            .and_then(|size| size.try_into().ok())
            .map(u32::from_be_bytes)
            .ok_or_else(|| Error::damaged("no header"))?;
        if size as usize > MAX_SIZE {
            return Err(Error::TooLarge);
        }
    }
    let provider = ReadScope::new(content)
        .read::<FontData<'_>>()?
        .table_provider(0)?;
    // The PDF cannot have these outlines.
    if provider.has_table(tag::CFF2) {
        return Err(Error::Variable);
    }
    if provider.has_table(tag::FVAR) {
        return instances(&provider);
    }
    let font = if content.starts_with(b"wOF") {
        let tags = provider
            .table_tags()
            .ok_or_else(|| Error::damaged("no tables"))?;
        whole_font(&provider, &tags)?
    } else {
        content.to_vec()
    };
    Ok(vec![describe(&font, None)?])
}

/// The weights of a variable font that Mora uses, each as a font.
fn instances(provider: &impl FontTableProvider) -> Result<Vec<Typeface>> {
    let data = provider.read_table_data(tag::FVAR)?;
    let table = ReadScope::new(&data).read::<FvarTable<'_>>()?;
    let axes: Vec<_> = table.axes().collect();
    let weight = axes.iter().position(|axis| axis.axis_tag == tag::WGHT);
    let Some(weight) = weight else {
        let defaults: Vec<_> = axes.iter().map(|axis| axis.default_value).collect();
        return Ok(vec![describe(&vary(provider, &defaults)?, None)?]);
    };
    let (min, max) = (
        f32::from(axes[weight].min_value),
        f32::from(axes[weight].max_value),
    );
    let mut weights = WEIGHTS.map(|wanted| wanted.min(max).max(min)).to_vec();
    weights.dedup();
    weights
        .into_iter()
        .map(|value| {
            let position: Vec<_> = axes
                .iter()
                .enumerate()
                .map(|(index, axis)| {
                    if index == weight {
                        Fixed::from(value)
                    } else {
                        axis.default_value
                    }
                })
                .collect();
            describe(&vary(provider, &position)?, Some(value))
        })
        .collect()
}

fn vary(provider: &impl FontTableProvider, position: &[Fixed]) -> Result<Vec<u8>> {
    match instance(provider, position) {
        Ok((font, _)) => Ok(font),
        Err(VariationError::NotImplemented) => Err(Error::Variable),
        Err(error) => Err(Error::damaged(error)),
    }
}

fn describe(font: &[u8], weight: Option<f32>) -> Result<Typeface> {
    if font.len() > MAX_SIZE {
        return Err(Error::TooLarge);
    }
    // The export reads it with this same library.
    let face = Face::parse(font, 0).map_err(Error::damaged)?;
    let tables = face.tables();
    if tables.cmap.is_none() || (tables.glyf.is_none() && tables.cff.is_none()) {
        return Err(Error::damaged("it has no letters"));
    }
    let weight = weight.map_or_else(|| face.weight().to_number(), |value| value as u16);
    Ok(Typeface {
        family: family_of(&face).ok_or_else(|| Error::damaged("it has no name"))?,
        weight: weight.clamp(1, 1000),
        italic: face.is_italic() || face.is_oblique(),
        content: BASE64_STANDARD.encode(font),
    })
}

/// The name that all its weights share, and the width if it is not the usual.
fn family_of(face: &Face<'_>) -> Option<String> {
    let find = |id| {
        let names = || {
            face.names()
                .into_iter()
                .filter(move |name| name.name_id == id)
        };
        /// English of the United States.
        const ENGLISH: u16 = 0x0409;
        names()
            .find(|name| name.platform_id == PlatformId::Windows && name.language_id == ENGLISH)
            .and_then(|name| name.to_string())
            .or_else(|| names().find_map(|name| name.to_string()))
            .map(|name| clean(&name))
            .filter(|name| !name.is_empty())
    };
    let family = find(name_id::TYPOGRAPHIC_FAMILY).or_else(|| find(name_id::FAMILY))?;
    let width = match face.width() {
        Width::Normal => return Some(family),
        Width::UltraCondensed | Width::ExtraCondensed => "Extra Condensed",
        Width::Condensed => "Condensed",
        Width::SemiCondensed => "Semi Condensed",
        Width::SemiExpanded => "Semi Expanded",
        Width::Expanded => "Expanded",
        Width::ExtraExpanded | Width::UltraExpanded => "Extra Expanded",
    };
    let known = family.to_lowercase();
    if [
        "condensed",
        "narrow",
        "compressed",
        "expanded",
        "extended",
        "wide",
    ]
    .iter()
    .any(|word| known.contains(word))
    {
        return Some(family);
    }
    Some(format!("{family} {width}"))
}

/// Names go inside CSS and SVG, so they only keep what never means something there.
fn clean(name: &str) -> String {
    let kept: String = name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || " -_.+".contains(c) {
                c
            } else {
                ' '
            }
        })
        .collect();
    let words: Vec<_> = kept.split_whitespace().collect();
    words.join(" ").chars().take(MAX_NAME).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const STATIC: &[u8] = include_bytes!("../../chart-export/fonts/manrope-600.ttf");

    /// The assets of the editor, which are variable and compressed.
    fn variable() -> Vec<u8> {
        std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2"
        ))
        .unwrap()
    }

    /// The same font as WOFF, with its tables compressed.
    fn woff(font: &[u8]) -> Vec<u8> {
        use std::io::Write;
        let count = u16::from_be_bytes([font[4], font[5]]);
        let mut directory = Vec::new();
        let mut tables = Vec::new();
        let start = 44 + 20 * usize::from(count);
        for entry in font[12..].chunks(16).take(count.into()) {
            let number = |at: usize| u32::from_be_bytes(entry[at..at + 4].try_into().unwrap());
            let (offset, length) = (number(8) as usize, number(12));
            let table = &font[offset..offset + length as usize];
            let mut encoder = flate2::write::ZlibEncoder::new(Vec::new(), Default::default());
            encoder.write_all(table).unwrap();
            let packed = encoder.finish().unwrap();
            // A table that does not get smaller is stored as it is.
            let stored = if packed.len() < table.len() {
                &packed
            } else {
                table
            };
            directory.extend_from_slice(&entry[..4]);
            for value in [
                (start + tables.len()) as u32,
                stored.len() as u32,
                length,
                number(4),
            ] {
                directory.extend_from_slice(&value.to_be_bytes());
            }
            tables.extend_from_slice(stored);
            tables.resize(tables.len().next_multiple_of(4), 0);
        }
        let mut file = b"wOFF".to_vec();
        file.extend_from_slice(&font[..4]);
        file.extend_from_slice(&((start + tables.len()) as u32).to_be_bytes());
        file.extend_from_slice(&count.to_be_bytes());
        file.extend_from_slice(&[0, 0]);
        file.extend_from_slice(&(font.len() as u32).to_be_bytes());
        file.resize(44, 0);
        file.extend(directory);
        file.extend(tables);
        file
    }

    fn width(font: &Typeface) -> u16 {
        let content = BASE64_STANDARD.decode(&font.content).unwrap();
        let face = Face::parse(&content, 0).unwrap();
        face.glyph_hor_advance(face.glyph_index('m').unwrap())
            .unwrap()
    }

    #[test]
    fn a_plain_font_is_kept_as_it_is() {
        let fonts = parse(STATIC).unwrap();
        assert_eq!(fonts.len(), 1);
        assert_eq!(fonts[0].family, "Manrope Variable");
        assert_eq!((fonts[0].weight, fonts[0].italic), (600, false));
        assert_eq!(fonts[0].content, BASE64_STANDARD.encode(STATIC));
    }

    #[test]
    fn a_woff_font_is_unpacked() {
        let file = woff(STATIC);
        assert!(file.len() < STATIC.len());
        let fonts = parse(&file).unwrap();
        assert_eq!(fonts.len(), 1);
        assert_eq!((fonts[0].weight, fonts[0].italic), (600, false));
        assert_eq!(width(&fonts[0]), width(&parse(STATIC).unwrap()[0]));
    }

    #[test]
    fn a_variable_font_becomes_one_for_each_weight() {
        let fonts = parse(&variable()).unwrap();
        let weights: Vec<_> = fonts.iter().map(|font| font.weight).collect();
        assert_eq!(weights, [400, 500, 600, 700]);
        assert!(fonts.iter().all(|font| font.family == fonts[0].family));
        assert!(width(&fonts[0]) < width(&fonts[3]));
    }

    #[test]
    fn what_is_not_a_font_is_rejected() {
        let code = |content: &[u8]| parse(content).unwrap_err().code();
        assert_eq!(code(b""), "unsupported");
        assert_eq!(code(b"<svg/>"), "unsupported");
        assert_eq!(code(b"ttcf\0\x01\0\0"), "unsupported");
        assert_eq!(code(&STATIC[..STATIC.len() / 2]), "damaged");
        assert_eq!(code(&variable()[..1000]), "damaged");
        let mut bomb = variable();
        bomb[16..20].copy_from_slice(&u32::MAX.to_be_bytes());
        assert_eq!(code(&bomb), "too-large");
        assert!(matches!(
            read(Path::new("/does/not/exist.ttf")),
            Err(Error::Io(_))
        ));
    }

    #[test]
    fn names_cannot_write_css() {
        assert_eq!(clean(" Mi';}</style> Fuente Ñ-2 "), "Mi style Fuente Ñ-2");
    }
}
