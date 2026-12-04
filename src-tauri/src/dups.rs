//! Finding possible duplicates.
//!
//! Each item has a 64-bit difference hash made from a 9×8 grey version of its image. That hash
//! alone is too loose: it ignores the image's proportions (a portrait and a landscape photo can
//! hash alike) and flat or dark images all hash alike. So two items count as duplicates only if:
//!
//! 1. they are the same kind (a video only matches a video),
//! 2. their proportions match (within 3 %),
//! 3. their overall brightness matches,
//! 4. their 64-bit hashes are close, and
//! 5. a much finer comparison of their thumbnails (two 256-bit hashes, across and down) agrees.
//!
//! The fine comparison reads only the thumbnails of items that passed 1–4, so it stays fast.

use image::imageops::FilterType;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

pub struct Candidate {
    pub id: String,
    pub hash: u64,
    /// Width / height.
    pub aspect: Option<f64>,
    pub video: bool,
    /// Mean brightness 0-1.
    pub lum: Option<f64>,
    pub thumb: Option<PathBuf>,
}

/// Bits that may differ in the 64-bit hash.
const COARSE_MAX: u32 = 6;
/// Without a readable thumbnail, the 64-bit hashes must be almost identical.
const COARSE_ONLY_MAX: u32 = 2;
/// Share of the 512 fine bits that may differ.
const FINE_MAX: f64 = 0.10;
const ASPECT_TOLERANCE: f64 = 0.03;
const LUM_TOLERANCE: f64 = 0.06;

/// 256-bit difference hashes of a thumbnail, across (17×16) and down (16×17).
fn fine_hash(path: &PathBuf) -> Option<[u64; 8]> {
    let img = image::open(path).ok()?;
    let across = img.resize_exact(17, 16, FilterType::Triangle).to_luma8();
    let down = img.resize_exact(16, 17, FilterType::Triangle).to_luma8();
    let mut out = [0u64; 8];
    let mut bit = 0usize;
    let mut push = |on: bool| {
        if on {
            out[bit / 64] |= 1 << (bit % 64);
        }
        bit += 1;
    };
    for y in 0..16 {
        for x in 0..16 {
            push(across.get_pixel(x, y)[0] < across.get_pixel(x + 1, y)[0]);
        }
    }
    for y in 0..16 {
        for x in 0..16 {
            push(down.get_pixel(x, y)[0] < down.get_pixel(x, y + 1)[0]);
        }
    }
    Some(out)
}

fn quick_match(a: &Candidate, b: &Candidate) -> bool {
    if a.video != b.video || (a.hash ^ b.hash).count_ones() > COARSE_MAX {
        return false;
    }
    if let (Some(x), Some(y)) = (a.aspect, b.aspect) {
        if (x / y).ln().abs() > ASPECT_TOLERANCE {
            return false;
        }
    }
    if let (Some(x), Some(y)) = (a.lum, b.lum) {
        if (x - y).abs() > LUM_TOLERANCE {
            return false;
        }
    }
    true
}

/// Groups of item ids that are probably the same picture. `not_dup` holds "a|b" pairs (a < b)
/// the user marked as different.
pub fn find(items: Vec<Candidate>, not_dup: &HashSet<String>) -> Vec<Vec<String>> {
    let n = items.len();
    let mut fine: HashMap<usize, Option<[u64; 8]>> = HashMap::new();
    let mut fine_of = |i: usize| -> Option<[u64; 8]> {
        *fine.entry(i).or_insert_with(|| items[i].thumb.as_ref().and_then(fine_hash))
    };
    let marked = |a: &str, b: &str| {
        let key = if a < b { format!("{a}|{b}") } else { format!("{b}|{a}") };
        not_dup.contains(&key)
    };

    // Pairs that pass the cheap checks, then the fine one.
    let mut same = vec![Vec::<usize>::new(); n];
    for i in 0..n {
        for j in (i + 1)..n {
            if !quick_match(&items[i], &items[j]) || marked(&items[i].id, &items[j].id) {
                continue;
            }
            let ok = match (fine_of(i), fine_of(j)) {
                (Some(a), Some(b)) => {
                    let d: u32 = a.iter().zip(b.iter()).map(|(x, y)| (x ^ y).count_ones()).sum();
                    (d as f64) / 512.0 <= FINE_MAX
                }
                _ => (items[i].hash ^ items[j].hash).count_ones() <= COARSE_ONLY_MAX,
            };
            if ok {
                same[i].push(j);
                same[j].push(i);
            }
        }
    }

    // Each group: every member matches every other one (no chains of look-alikes).
    let mut taken = vec![false; n];
    let mut groups = Vec::new();
    for i in 0..n {
        if taken[i] || same[i].is_empty() {
            continue;
        }
        let mut group = vec![i];
        for &j in &same[i] {
            if !taken[j] && group.iter().all(|&g| g == i || same[g].contains(&j)) {
                group.push(j);
            }
        }
        if group.len() > 1 {
            for &g in &group {
                taken[g] = true;
            }
            groups.push(group.into_iter().map(|g| items[g].id.clone()).collect());
        }
    }
    groups
}

