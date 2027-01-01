//! Text from a file or the clipboard, always as UTF-8.

use std::{
    cell::Cell,
    fs::File,
    io::{self, Cursor, Read},
    path::{Path, PathBuf},
    rc::Rc,
};

use chardetng::{EncodingDetector, Iso2022JpDetection, Utf8Detection};
use encoding_rs::Encoding;
use encoding_rs_io::{DecodeReaderBytes, DecodeReaderBytesBuilder};

use crate::{Error, Result};

const CHUNK: usize = 1 << 20;

enum Content {
    File(PathBuf),
    Text(Rc<[u8]>),
}

/// Where the text comes from and how to decode it.
pub struct Input {
    content: Content,
    size: u64,
    /// Without it, the text is UTF-8 or starts with a mark that tells its encoding.
    encoding: Option<&'static Encoding>,
}

impl Input {
    pub fn text(text: String) -> Self {
        Self {
            size: text.len() as u64,
            content: Content::Text(text.into_bytes().into()),
            encoding: None,
        }
    }

    pub fn file(path: &Path) -> Result<Self> {
        let mut file = File::open(path)?;
        let size = file.metadata()?.len();
        let encoding = detect_encoding(&mut file)?;
        Ok(Self {
            content: Content::File(path.to_owned()),
            size,
            encoding,
        })
    }

    /// Opens the text from the start.
    pub fn open(&self) -> Result<Text> {
        let source: Box<dyn Read> = match &self.content {
            Content::File(path) => Box::new(File::open(path)?),
            Content::Text(text) => Box::new(Cursor::new(Rc::clone(text))),
        };
        let bytes = Rc::new(Cell::new(0));
        let counter = Counter {
            source,
            bytes: Rc::clone(&bytes),
        };
        Ok(Text {
            reader: DecodeReaderBytesBuilder::new()
                .encoding(self.encoding)
                .build_with_buffer(counter, vec![0; 64 * 1024])?,
            progress: Progress {
                bytes,
                size: self.size,
            },
        })
    }
}

/// Decoded text and how much of it was read.
pub struct Text {
    pub reader: DecodeReaderBytes<Counter, Vec<u8>>,
    pub progress: Progress,
}

pub struct Progress {
    bytes: Rc<Cell<u64>>,
    size: u64,
}

impl Progress {
    pub fn done(&self) -> f64 {
        (self.bytes.get() as f64 / self.size.max(1) as f64).min(1.0)
    }
}

pub struct Counter {
    source: Box<dyn Read>,
    bytes: Rc<Cell<u64>>,
}

impl Read for Counter {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let count = self.source.read(buffer)?;
        self.bytes.set(self.bytes.get() + count as u64);
        Ok(count)
    }
}

/// Finds the encoding of files that are not UTF-8, such as the CSV of many
/// versions of Excel. It checks the whole file: the first accent may be far.
fn detect_encoding(file: &mut File) -> Result<Option<&'static Encoding>> {
    let mut buffer = vec![0; CHUNK];
    let mut pending = 0;
    let mut is_start = true;
    loop {
        let count = file.read(&mut buffer[pending..])?;
        let filled = &buffer[..pending + count];
        if is_start {
            if matches!(filled, [0xff, 0xfe, ..] | [0xfe, 0xff, ..]) {
                return Ok(None);
            }
            if filled.contains(&0) {
                return Err(Error::Damaged("it is not text".to_owned()));
            }
            is_start = false;
        }
        let Err(error) = str::from_utf8(filled) else {
            if count == 0 {
                return Ok(None);
            }
            pending = 0;
            continue;
        };
        // A character can be split between two chunks, but not at the end.
        if error.error_len().is_some() || count == 0 {
            let mut detector = EncodingDetector::new(Iso2022JpDetection::Deny);
            detector.feed(filled, true);
            return Ok(Some(detector.guess(None, Utf8Detection::Deny)));
        }
        let valid = error.valid_up_to();
        let length = filled.len();
        buffer.copy_within(valid..length, 0);
        pending = length - valid;
    }
}
