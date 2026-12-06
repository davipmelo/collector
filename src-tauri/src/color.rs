//! Color analysis: dominant palette, color families and brightness.
//! Runs on a small downscaled copy of the image, so it is fast and needs no AI.

use image::RgbaImage;
use serde_json::{Map, Value, json};

fn srgb_to_linear(c: f32) -> f32 {
    if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
}

pub fn rgb_to_lab(r: u8, g: u8, b: u8) -> [f32; 3] {
    let (r, g, b) = (
        srgb_to_linear(r as f32 / 255.0),
        srgb_to_linear(g as f32 / 255.0),
        srgb_to_linear(b as f32 / 255.0),
    );
    let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
    let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    let f = |t: f32| if t > 0.008856 { t.cbrt() } else { 7.787 * t + 16.0 / 116.0 };
    let (fx, fy, fz) = (f(x), f(y), f(z));
    [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
}

fn dist2(a: &[f32; 3], b: &[f32; 3]) -> f32 {
    (a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)
}

/// Name of the color family a pixel belongs to.
pub fn family(r: u8, g: u8, b: u8) -> &'static str {
    let (rf, gf, bf) = (r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0);
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let v = max;
    let chroma = max - min;
    let s = if max > 0.0 { chroma / max } else { 0.0 };
    if v < 0.13 {
        return "black";
    }
    if s < 0.16 || chroma < 0.07 {
        return if v > 0.86 { "white" } else { "gray" };
    }
    let mut h = if chroma == 0.0 {
        0.0
    } else if max == rf {
        60.0 * (((gf - bf) / chroma) % 6.0)
    } else if max == gf {
        60.0 * ((bf - rf) / chroma + 2.0)
    } else {
        60.0 * ((rf - gf) / chroma + 4.0)
    };
    if h < 0.0 {
        h += 360.0;
    }
    if (12.0..48.0).contains(&h) && v < 0.62 {
        return "brown";
    }
    match h {
        h if !(12.0..345.0).contains(&h) => "red",
        h if h < 40.0 => "orange",
        h if h < 68.0 => "yellow",
        h if h < 160.0 => "green",
        h if h < 195.0 => "teal",
        h if h < 255.0 => "blue",
        h if h < 290.0 => "purple",
        _ => "pink",
    }
}

/// Version of the color analysis below, kept in the media record as "cv". Items analyzed by an
/// older version are analyzed again in the background (see `refresh_colors`).
/// 2: more clusters, small vivid accent colors kept, lightness range and mean chroma.
/// 3: lightness range measured on the whole thumbnail, leaving out only stray pixels.
pub const COLOR_VERSION: u32 = 3;

/// What the color analysis finds in an image.
pub struct Colors {
    /// [["#rrggbb", share], ...]: the main colors by share, then up to 3 small accents.
    pub palette: Value,
    /// {"red": share, ...}
    pub fam: Value,
    /// Average lightness, 0–1.
    pub lum: f32,
    /// Lightness of the darkest and lightest parts, 0–1 (see `light_range`).
    pub lo: f32,
    pub hi: f32,
    /// Average chroma of all pixels (Lab units): how colorful the image is.
    pub chroma: f32,
}

impl Colors {
    /// The fields this analysis sets in an item's media record.
    pub fn fields(&self) -> Value {
        let r3 = |v: f32| (v as f64 * 1000.0).round() / 1000.0;
        json!({
            "palette": self.palette, "fam": self.fam, "lum": r3(self.lum),
            "lo": r3(self.lo), "hi": r3(self.hi), "chroma": (self.chroma as f64 * 10.0).round() / 10.0,
            "cv": COLOR_VERSION,
        })
    }
}

/// Clusters smaller than this share of the image are left out of the palette, unless they are accents.
const MAIN_MIN: f32 = 0.02;
/// An accent: at least this share of the image…
const ACCENT_MIN: f32 = 0.004;
/// …this colorful (Lab chroma)…
const ACCENT_CHROMA: f32 = 25.0;
/// …and at least this far (ΔE) from every color already in the palette.
const ACCENT_APART: f32 = 20.0;

/// Lightness (L*, 0–100) of the darkest and the lightest parts of an image, leaving out only
/// the 0.05% at each end (stray pixels, compression noise). Meant for the full thumbnail: on a
/// small copy a thin bright line (lightning, a lit sign, a star) blurs into gray, and a larger
/// cut would leave it out, though it is what makes the picture contrasted.
pub fn light_range(img: &RgbaImage) -> (f32, f32) {
    let lin: Vec<f32> = (0..=255u8)
        .map(|c| {
            let c = c as f32 / 255.0;
            if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
        })
        .collect();
    // Histogram of L* in steps of 0.1.
    let mut hist = vec![0u32; 1001];
    let mut n = 0u32;
    for p in img.pixels() {
        if p[3] < 128 {
            continue;
        }
        let y = 0.2126 * lin[p[0] as usize] + 0.7152 * lin[p[1] as usize] + 0.0722 * lin[p[2] as usize];
        let f = if y > 0.008856 { y.cbrt() } else { 7.787 * y + 16.0 / 116.0 };
        let l = (116.0 * f - 16.0).clamp(0.0, 100.0);
        hist[(l * 10.0).round() as usize] += 1;
        n += 1;
    }
    if n == 0 {
        return (0.0, 0.0);
    }
    let cut = (n as f32 * 0.0005) as u32;
    let at = |from_top: bool| {
        let mut seen = 0;
        for i in 0..hist.len() {
            let b = if from_top { hist.len() - 1 - i } else { i };
            seen += hist[b];
            if seen > cut {
                return b as f32 / 10.0;
            }
        }
        0.0
    };
    (at(false), at(true))
}

/// Colors of `img` (a small copy: 96 px is plenty for the palette), and the lightness range of
/// `full` (the thumbnail).
pub fn analyze(img: &RgbaImage, full: &RgbaImage) -> Colors {
    let mut px: Vec<[u8; 3]> = Vec::with_capacity((img.width() * img.height()) as usize);
    for p in img.pixels() {
        if p[3] >= 128 {
            px.push([p[0], p[1], p[2]]);
        }
    }
    if px.is_empty() {
        return Colors { palette: json!([]), fam: json!({}), lum: 0.0, lo: 0.0, hi: 0.0, chroma: 0.0 };
    }
    let n = px.len() as f32;

    // Families, lightness and chroma from every pixel.
    let mut fam: std::collections::BTreeMap<&str, f32> = Default::default();
    let mut lum = 0.0;
    let mut chroma = 0.0;
    let labs: Vec<[f32; 3]> = px.iter().map(|p| rgb_to_lab(p[0], p[1], p[2])).collect();
    for (p, lab) in px.iter().zip(&labs) {
        *fam.entry(family(p[0], p[1], p[2])).or_default() += 1.0;
        lum += lab[0];
        chroma += (lab[1] * lab[1] + lab[2] * lab[2]).sqrt();
    }
    let mut fam_json = Map::new();
    for (k, v) in fam {
        let share = v / n;
        if share >= 0.01 {
            fam_json.insert(k.into(), json!((share as f64 * 1000.0).round() / 1000.0));
        }
    }
    let (lo, hi) = light_range(full);

    // k-means in Lab space, deterministic farthest-point initialisation (which starts a cluster
    // on any color far from the rest, so a small red detail on white gets one of its own).
    let k = 10.min(px.len());
    let mut mean = [0.0f32; 3];
    for l in &labs {
        for i in 0..3 {
            mean[i] += l[i] / n;
        }
    }
    let mut centers: Vec<[f32; 3]> = Vec::with_capacity(k);
    let first = labs
        .iter()
        .min_by(|a, b| dist2(a, &mean).partial_cmp(&dist2(b, &mean)).unwrap())
        .copied()
        .unwrap();
    centers.push(first);
    // Distance of each pixel to its nearest center so far, kept up to date (one pass per center).
    let mut near: Vec<f32> = labs.iter().map(|l| dist2(l, &first)).collect();
    while centers.len() < k {
        let (far, _) = near
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
            .unwrap();
        let c = labs[far];
        centers.push(c);
        for (d, l) in near.iter_mut().zip(&labs) {
            *d = d.min(dist2(l, &c));
        }
    }
    let mut assign = vec![0usize; labs.len()];
    for _ in 0..12 {
        for (i, l) in labs.iter().enumerate() {
            let mut best = 0;
            let mut bd = f32::MAX;
            for (c, center) in centers.iter().enumerate() {
                let d = dist2(l, center);
                if d < bd {
                    bd = d;
                    best = c;
                }
            }
            assign[i] = best;
        }
        let mut sums = vec![[0.0f32; 4]; k];
        for (i, l) in labs.iter().enumerate() {
            let s = &mut sums[assign[i]];
            s[0] += l[0];
            s[1] += l[1];
            s[2] += l[2];
            s[3] += 1.0;
        }
        for c in 0..k {
            if sums[c][3] > 0.0 {
                centers[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
            }
        }
    }
    // Average sRGB of each cluster (more faithful than converting Lab back).
    let mut clusters: Vec<([f32; 3], [f32; 3], f32)> = (0..k).map(|c| (centers[c], [0.0; 3], 0.0)).collect();
    for (i, p) in px.iter().enumerate() {
        let c = &mut clusters[assign[i]];
        c.1[0] += p[0] as f32;
        c.1[1] += p[1] as f32;
        c.1[2] += p[2] as f32;
        c.2 += 1.0;
    }
    clusters.retain(|c| c.2 > 0.0);
    // Merge near-identical clusters (the many shades of one white, say).
    let mut merged: Vec<([f32; 3], [f32; 3], f32)> = Vec::new();
    clusters.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap());
    for c in clusters {
        if let Some(m) = merged.iter_mut().find(|m| dist2(&m.0, &c.0) < 100.0) {
            let (wm, wc) = (m.2, c.2);
            for i in 0..3 {
                m.1[i] += c.1[i];
                m.0[i] = (m.0[i] * wm + c.0[i] * wc) / (wm + wc);
            }
            m.2 += c.2;
        } else {
            merged.push(c);
        }
    }
    merged.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap());
    // The main colors by how much of the image they cover; then small accents: vivid and unlike
    // anything already in, the most visible first.
    let mut chosen: Vec<&([f32; 3], [f32; 3], f32)> = merged.iter().filter(|c| c.2 / n >= MAIN_MIN).take(6).collect();
    let mut accents: Vec<&([f32; 3], [f32; 3], f32)> = merged
        .iter()
        .filter(|c| {
            let share = c.2 / n;
            share >= ACCENT_MIN && share < MAIN_MIN && (c.0[1] * c.0[1] + c.0[2] * c.0[2]).sqrt() >= ACCENT_CHROMA
        })
        .collect();
    accents.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap());
    for a in accents {
        if chosen.len() >= 9 {
            break;
        }
        if chosen.iter().all(|c| dist2(&c.0, &a.0) >= ACCENT_APART * ACCENT_APART) {
            chosen.push(a);
        }
    }
    let palette: Vec<Value> = chosen
        .iter()
        .map(|c| {
            let r = (c.1[0] / c.2).round() as u8;
            let g = (c.1[1] / c.2).round() as u8;
            let b = (c.1[2] / c.2).round() as u8;
            json!([format!("#{r:02x}{g:02x}{b:02x}"), ((c.2 / n) as f64 * 1000.0).round() / 1000.0])
        })
        .collect();

    Colors { palette: Value::Array(palette), fam: Value::Object(fam_json), lum: (lum / n) / 100.0, lo: lo / 100.0, hi: hi / 100.0, chroma: chroma / n }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_red_detail_on_white_is_kept() {
        let mut img = RgbaImage::from_pixel(96, 96, image::Rgba([245, 245, 242, 255]));
        for y in 40..47 {
            for x in 40..47 {
                img.put_pixel(x, y, image::Rgba([210, 30, 35, 255]));
            }
        }
        let c = analyze(&img, &img);
        let pal = c.palette.as_array().unwrap();
        assert!(pal.iter().any(|p| p[0].as_str().unwrap() == "#d21e23"), "{pal:?}");
        assert!(c.hi > 0.9 && c.lo < 0.5, "{} {}", c.lo, c.hi);
    }
}
