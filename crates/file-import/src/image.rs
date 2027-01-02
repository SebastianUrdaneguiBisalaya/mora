use std::{fs::File, io::Read, path::Path};

use crate::{Error, Result};

/// Largest image that is read: 25 MB.
pub const MAX_IMAGE_BYTES: u64 = 25_000_000;

/// Reads a PNG or JPEG of the user, told by its content and not by its name, so
/// any other file is never handed over.
///
/// # Errors
///
/// Fails if the file cannot be read, is too large or is not one of those images.
pub fn read_image(path: &Path) -> Result<Vec<u8>> {
    let mut content = Vec::new();
    // One byte more, to know that it is larger.
    File::open(path)?
        .take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut content)?;
    if content.len() as u64 > MAX_IMAGE_BYTES {
        return Err(Error::TooLarge);
    }
    let is_image =
        content.starts_with(b"\x89PNG\r\n\x1a\n") || content.starts_with(b"\xff\xd8\xff");
    if is_image {
        Ok(content)
    } else {
        Err(Error::Unsupported)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_images_are_read() {
        let folder = tempfile::tempdir().unwrap();
        let read = |name: &str, content: &[u8]| {
            let path = folder.path().join(name);
            std::fs::write(&path, content).unwrap();
            read_image(&path)
        };
        let png = b"\x89PNG\r\n\x1a\nrest";
        assert_eq!(read("photo", png).unwrap(), png);
        assert!(read("photo.jpg", b"\xff\xd8\xff\xe0").is_ok());
        for content in [b"secret".as_slice(), b"<svg/>", b""] {
            assert!(matches!(
                read("photo.png", content),
                Err(Error::Unsupported)
            ));
        }
        let mut large = png.to_vec();
        large.resize(MAX_IMAGE_BYTES as usize + 1, 0);
        assert!(matches!(read("large.png", &large), Err(Error::TooLarge)));
        assert!(matches!(
            read_image(&folder.path().join("none.png")),
            Err(Error::Io(_))
        ));
    }
}
