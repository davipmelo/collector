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

/// Returns (palette, families, luminance).
/// palette: [["#rrggbb", share], ...] sorted by share.
/// families: {"red": share, ...}.
pub fn analyze(img: &RgbaImage) -> (Value, Value, f32) {
    let mut px: Vec<[u8; 3]> = Vec::with_capacity((img.width() * img.height()) as usize);
    for p in img.pixels() {
        if p[3] >= 128 {
            px.push([p[0], p[1], p[2]]);
        }
    }
    if px.is_empty() {
        return (json!([]), json!({}), 0.0);
    }
    let n = px.len() as f32;

    // Families and luminance from every pixel.
    let mut fam: std::collections::BTreeMap<&str, f32> = Default::default();
    let mut lum = 0.0;
    let labs: Vec<[f32; 3]> = px.iter().map(|p| rgb_to_lab(p[0], p[1], p[2])).collect();
    for (p, lab) in px.iter().zip(&labs) {
        *fam.entry(family(p[0], p[1], p[2])).or_default() += 1.0;
        lum += lab[0];
    }
    let mut fam_json = Map::new();
    for (k, v) in fam {
        let share = v / n;
        if share >= 0.01 {
            fam_json.insert(k.into(), json!((share * 1000.0).round() / 1000.0));
        }
    }

    // k-means in Lab space, deterministic farthest-point initialisation.
    let k = 6.min(px.len());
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
    while centers.len() < k {
        let far = labs
            .iter()
            .max_by(|a, b| {
                let da = centers.iter().map(|c| dist2(a, c)).fold(f32::MAX, f32::min);
                let db = centers.iter().map(|c| dist2(b, c)).fold(f32::MAX, f32::min);
                da.partial_cmp(&db).unwrap()
            })
            .copied()
            .unwrap();
        centers.push(far);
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
    // Merge near-identical clusters.
    let mut merged: Vec<([f32; 3], [f32; 3], f32)> = Vec::new();
    clusters.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap());
    for c in clusters {
        if let Some(m) = merged.iter_mut().find(|m| dist2(&m.0, &c.0) < 100.0) {
            for i in 0..3 {
                m.1[i] += c.1[i];
            }
            m.2 += c.2;
        } else {
            merged.push(c);
        }
    }
    merged.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap());
    let palette: Vec<Value> = merged
        .iter()
        .filter(|c| c.2 / n >= 0.02)
        .map(|c| {
            let r = (c.1[0] / c.2).round() as u8;
            let g = (c.1[1] / c.2).round() as u8;
            let b = (c.1[2] / c.2).round() as u8;
            json!([format!("#{r:02x}{g:02x}{b:02x}"), ((c.2 / n) * 1000.0).round() / 1000.0])
        })
        .collect();

    (Value::Array(palette), Value::Object(fam_json), ((lum / n) / 100.0 * 1000.0).round() / 1000.0)
}
