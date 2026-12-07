//! Decoding, thumbnails, perceptual hash, EXIF and file type detection.

use crate::{color, library::write_atomic};
use anyhow::{Context, Result};
use image::{DynamicImage, GenericImageView, ImageDecoder, ImageReader, imageops::FilterType, metadata::Orientation};
use serde_json::{Map, Value, json};
use std::fs::{self, File};
use std::io::{BufReader, Cursor};
use std::path::Path;

pub const IMAGE_EXT: &[&str] = &[
    "jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic", "heif", "ico", "svg",
];
pub const VIDEO_EXT: &[&str] = &["mp4", "m4v", "mov", "webm", "mkv", "avi"];
/// Documents: their preview (first page), page count and text are made by the webview (pdf.js).
pub const DOC_EXT: &[&str] = &["pdf"];
/// Formats Rust can decode itself. Others get their preview from the webview.
const DECODABLE: &[&str] = &["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "ico"];

const THUMB_MAX_W: u32 = 720;
const THUMB_MAX_H: u32 = 2160;

pub fn is_supported(ext: &str) -> bool {
    IMAGE_EXT.contains(&ext) || VIDEO_EXT.contains(&ext) || DOC_EXT.contains(&ext)
}

pub fn is_decodable(ext: &str) -> bool {
    DECODABLE.contains(&ext)
}

pub fn kind_of(ext: &str) -> &'static str {
    if ext == "gif" {
        "gif"
    } else if ext == "pdf" {
        "pdf"
    } else if VIDEO_EXT.contains(&ext) {
        "video"
    } else {
        "image"
    }
}

/// Detect the real file type from its first bytes.
pub fn sniff(b: &[u8]) -> Option<&'static str> {
    if b.len() < 12 {
        return None;
    }
    if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("jpg");
    }
    if b.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Some("png");
    }
    if b.starts_with(b"GIF8") {
        return Some("gif");
    }
    if b.starts_with(b"RIFF") && &b[8..12] == b"WEBP" {
        return Some("webp");
    }
    if b.starts_with(b"BM") {
        return Some("bmp");
    }
    if b.starts_with(b"II*\0") || b.starts_with(b"MM\0*") {
        return Some("tif");
    }
    if &b[4..8] == b"ftyp" {
        return Some(match &b[8..12] {
            b"avif" | b"avis" => "avif",
            b"heic" | b"heix" | b"mif1" | b"msf1" | b"hevc" | b"heim" | b"heis" => "heic",
            b"qt  " => "mov",
            _ => "mp4",
        });
    }
    if b.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        return Some("webm");
    }
    // A PDF starts with "%PDF-" (some tools put a few bytes before it).
    if b[..b.len().min(1024)].windows(5).any(|w| w == b"%PDF-") {
        return Some("pdf");
    }
    let head = String::from_utf8_lossy(&b[..b.len().min(512)]).to_lowercase();
    if head.contains("<svg") {
        return Some("svg");
    }
    None
}

fn decode_oriented(reader: ImageReader<impl std::io::BufRead + std::io::Seek>) -> Result<DynamicImage> {
    let mut reader = reader.with_guessed_format()?;
    reader.no_limits();
    let mut decoder = reader.into_decoder()?;
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    Ok(img)
}

pub fn decode_file(path: &Path) -> Result<DynamicImage> {
    decode_oriented(ImageReader::open(path)?).with_context(|| format!("decoding {}", path.display()))
}

fn make_thumb(img: &DynamicImage) -> DynamicImage {
    let (w, h) = img.dimensions();
    let scale = (THUMB_MAX_W as f32 / w as f32)
        .min(THUMB_MAX_H as f32 / h as f32)
        .min(1.0);
    if scale >= 1.0 {
        return img.clone();
    }
    let tw = ((w as f32 * scale).round() as u32).max(1);
    let th = ((h as f32 * scale).round() as u32).max(1);
    let pre = if w > tw * 3 { img.thumbnail(tw * 2, th * 2) } else { img.clone() };
    pre.resize_exact(tw, th, FilterType::CatmullRom)
}

fn dhash(img: &DynamicImage) -> String {
    let g = img.resize_exact(9, 8, FilterType::Triangle).to_luma8();
    let mut bits: u64 = 0;
    for y in 0..8 {
        for x in 0..8 {
            bits <<= 1;
            if g.get_pixel(x, y)[0] < g.get_pixel(x + 1, y)[0] {
                bits |= 1;
            }
        }
    }
    format!("{bits:016x}")
}

pub fn read_exif(path: &Path) -> Value {
    let Ok(file) = File::open(path) else { return Value::Null };
    let mut br = BufReader::new(file);
    let Ok(ex) = exif::Reader::new().read_from_container(&mut br) else {
        return Value::Null;
    };
    use exif::Tag;
    let mut m = Map::new();
    for (tag, key) in [
        (Tag::Make, "make"),
        (Tag::Model, "model"),
        (Tag::LensModel, "lens"),
        (Tag::DateTimeOriginal, "taken"),
        (Tag::FNumber, "aperture"),
        (Tag::ExposureTime, "shutter"),
        (Tag::PhotographicSensitivity, "iso"),
        (Tag::FocalLength, "focal"),
    ] {
        if let Some(f) = ex.get_field(tag, exif::In::PRIMARY) {
            let s = f.display_value().with_unit(&ex).to_string();
            let s = s.trim().trim_matches('"').trim().to_string();
            if !s.is_empty() {
                m.insert(key.into(), Value::String(s));
            }
        }
    }
    if m.is_empty() { Value::Null } else { Value::Object(m) }
}

/// "2024-05-01 10:20:30" -> ms
pub fn exif_time_ms(exif: &Value) -> Option<i64> {
    let s = exif["taken"].as_str()?;
    chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S")
        .ok()
        .map(|d| d.and_utc().timestamp_millis())
}

fn write_thumb(thumb: &DynamicImage, dir: &Path) -> Result<&'static str> {
    let rgba = thumb.to_rgba8();
    let has_alpha = thumb.color().has_alpha() && rgba.pixels().any(|p| p[3] < 250);
    let mut buf = Vec::new();
    let ext = if has_alpha {
        DynamicImage::ImageRgba8(rgba).write_to(&mut Cursor::new(&mut buf), image::ImageFormat::Png)?;
        "png"
    } else {
        let rgb = thumb.to_rgb8();
        let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 86);
        rgb.write_with_encoder(enc)?;
        "jpg"
    };
    write_atomic(&dir.join(format!("thumb.{ext}")), &buf)?;
    let other = if ext == "png" { "jpg" } else { "png" };
    let _ = fs::remove_file(dir.join(format!("thumb.{other}")));
    Ok(ext)
}

/// Copies the fields of `from` (an object) into `into` (an object).
pub fn merge_fields(into: &mut Value, from: Value) {
    if let (Some(o), Value::Object(f)) = (into.as_object_mut(), from) {
        o.extend(f);
    }
}

/// The colors of an item analyzed again from its thumbnail (the analysis works on the thumbnail
/// and a small copy of it, so the original isn't needed). Returns the
/// media record with the new color fields.
pub fn reanalyze_colors(thumb: &Path, media: &Value) -> Result<Value> {
    let img = image::open(thumb).context("reading thumbnail")?;
    // Videos keep their color strip only at first analysis; their thumbnail is one good frame.
    let small = if media.get("dur").map_or(false, |d| !d.is_null()) { img.thumbnail(192, 96) } else { img.thumbnail(96, 96) };
    let mut v = media.clone();
    merge_fields(&mut v, color::analyze(&small.to_rgba8(), &img.to_rgba8()).fields());
    Ok(v)
}

/// Full analysis of a decoded image: writes the thumbnail into `dir` and
/// returns the media record (dimensions, palette, families, hash...).
pub fn analyze(img: &DynamicImage, dir: &Path, exif: Value) -> Result<Value> {
    let (w, h) = img.dimensions();
    let thumb = make_thumb(img);
    let thumb_ext = write_thumb(&thumb, dir)?;
    let small = thumb.thumbnail(96, 96).to_rgba8();
    let mut v = json!({
        "w": w, "h": h,
        "thumb": thumb_ext,
        "phash": dhash(&thumb),
        "exif": exif,
    });
    merge_fields(&mut v, color::analyze(&small, &thumb.to_rgba8()).fields());
    Ok(v)
}

/// Media record from a preview made by the webview (videos, AVIF, HEIC, SVG).
/// The preview is a PNG when the image has transparency, otherwise a JPEG. For a video,
/// `colors` is a strip of frames from across it, so the palette isn't one frame's (often a
/// black or faded first one).
pub fn analyze_client_thumb(bytes: &[u8], colors: Option<&[u8]>, w: u32, h: u32, dur: Option<f64>, dir: &Path) -> Result<Value> {
    analyze_preview_bytes(bytes, colors, w, h, dur, dir)
}

/// A picture to stand for an item that isn't a picture itself (a link's page image): its thumbnail
/// and colors, written into `dir`. Formats Rust can't read are refused.
pub fn analyze_bytes(bytes: &[u8], dir: &Path) -> Result<Value> {
    let img = decode_oriented(ImageReader::new(Cursor::new(bytes)))?;
    analyze(&img, dir, Value::Null)
}

fn analyze_preview_bytes(bytes: &[u8], colors: Option<&[u8]>, w: u32, h: u32, dur: Option<f64>, dir: &Path) -> Result<Value> {
    let img = image::load_from_memory(bytes).context("reading preview")?;
    let strip = colors.and_then(|c| image::load_from_memory(c).ok());
    let (ext, other) = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) { ("png", "jpg") } else { ("jpg", "png") };
    write_atomic(&dir.join(format!("thumb.{ext}")), bytes)?;
    let _ = fs::remove_file(dir.join(format!("thumb.{other}")));
    let small = strip.as_ref().unwrap_or(&img).thumbnail(192, 96).to_rgba8();
    let mut v = json!({
        "w": w, "h": h, "dur": dur,
        "thumb": ext,
        "pv": 2, // preview version: 2 = keeps transparency
        "phash": dhash(&img),
    });
    merge_fields(&mut v, color::analyze(&small, &img.to_rgba8()).fields());
    if strip.is_some() {
        v["vf"] = json!(1); // video frames: picked from several, not the first one
    }
    Ok(v)
}
