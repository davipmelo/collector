//! Finding possible duplicates.
//!
//! Each item gets a "print": a small grey copy of its thumbnail (64 px on the long side), with
//! flat borders trimmed off (black bars, a white frame). Prints are made once and kept in the
//! local index (`dup_prints`), so a search reads no thumbnails unless items are new.
//!
//! Two items are the same picture when their prints line up: if their proportions differ (one
//! is a crop of the other, or had bars), the wider one is cropped to the other's proportions at
//! several positions, and the best position counts. The comparison is of edges in grey (two
//! 256-bit difference hashes, across and down), so a black-and-white copy of a color picture,
//! a recompressed one or one a little lighter still matches, while two different foggy
//! landscapes don't. How far the proportions may differ and how many edges may disagree
//! depend on the sensitivity the user picks.

use image::{GrayImage, imageops::FilterType};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

pub struct Candidate {
    pub id: String,
    /// The 64-bit hash made at import, for items without a readable thumbnail.
    pub hash: u64,
    /// Width / height of the original.
    pub aspect: Option<f64>,
    pub video: bool,
    pub thumb: Option<PathBuf>,
    /// Changes when the thumbnail does (a replaced picture): a print made for another key is stale.
    pub key: String,
}

/// A small grey copy of the thumbnail, borders trimmed.
pub struct Print {
    pub w: u32,
    pub h: u32,
    pub px: Vec<u8>,
}

#[derive(Clone, Copy)]
pub struct Level {
    /// How far the proportions may differ (natural log of the ratio): crops and bars.
    aspect: f64,
    /// Share of the 512 edge bits that may disagree, at the best position.
    edges: f64,
    /// With the AI: how well two pictures must agree at their best overlap (see `look_alike`).
    /// None: the AI is not asked.
    ai: Option<f32>,
}

impl Level {
    pub fn named(s: &str) -> Level {
        match s {
            // The same picture, at most a different size or format.
            "strict" => Level { aspect: 0.04, edges: 0.07, ai: None },
            // Also loose versions: cropped, with bars, retouched, made black and white.
            // The AI's thresholds were set by looking at every pair it proposed on a real catalog
            // (2 661 pictures): from 0.86 up nearly all were copies (cropped, zoomed, regraded,
            // black and white, with or without bars); between 0.82 and 0.86 about half; below,
            // mostly other shots of a similar scene.
            "loose" => Level { aspect: 0.36, edges: 0.19, ai: Some(0.82) },
            _ => Level { aspect: 0.25, edges: 0.13, ai: Some(0.86) },
        }
    }
}

/// Without a readable thumbnail, the 64-bit hashes must be almost identical (and the
/// proportions within 3 %).
const COARSE_ONLY_MAX: u32 = 2;
/// Prints are this big on their long side.
const PRINT: u32 = 64;
/// Crop positions tried along the longer side (of the copy with the wider proportions).
const OFFSETS: usize = 9;

/// The print of a thumbnail.
pub fn make_print(path: &PathBuf) -> Option<Print> {
    let img = image::open(path).ok()?;
    let mut g = img.thumbnail(160, 160).to_luma8();
    let (w, h) = g.dimensions();
    if w < 4 || h < 4 {
        return None;
    }
    // Bars and frames at the edges: flat rows (or columns) of one color that end in a clear
    // edge, up to a quarter a side. A plain dark sky or a soft backdrop fades into the picture
    // instead, and is kept: trimmed, two copies would be cut differently.
    let line = |g: &GrayImage, vertical: bool, k: u32| -> Vec<f32> {
        if vertical { (0..h).map(|y| g.get_pixel(k, y)[0] as f32).collect() } else { (0..w).map(|x| g.get_pixel(x, k)[0] as f32).collect() }
    };
    let bar = |vertical: bool, from_end: bool| -> u32 {
        let len = if vertical { w } else { h };
        let at = |i: u32| line(&g, vertical, if from_end { len - 1 - i } else { i });
        let first = at(0);
        let mean = first.iter().sum::<f32>() / first.len() as f32;
        let flat = |v: &[f32]| v.iter().map(|x| (x - mean).abs()).sum::<f32>() / (v.len() as f32) < 3.0;
        let mut n = 0;
        while n < len / 4 && flat(&at(n)) {
            n += 1;
        }
        if n == 0 || n >= len / 4 {
            return 0;
        }
        // The first line past the bar must stand apart from it.
        let next = at(n);
        let step = next.iter().map(|x| (x - mean).abs()).sum::<f32>() / next.len() as f32;
        if step >= 12.0 { n } else { 0 }
    };
    let (t, b, l, r) = (bar(false, false), bar(false, true), bar(true, false), bar(true, true));
    if t + b > 0 || l + r > 0 {
        g = image::imageops::crop_imm(&g, l, t, w - l - r, h - t - b).to_image();
    }
    let (w, h) = g.dimensions();
    let (pw, ph) = if w >= h { (PRINT, ((h * PRINT) as f32 / w as f32).round().max(4.0) as u32) } else { (((w * PRINT) as f32 / h as f32).round().max(4.0) as u32, PRINT) };
    let g = image::imageops::resize(&g, pw, ph, FilterType::Triangle);
    Some(Print { w: pw, h: ph, px: g.into_raw() })
}

type Edges = [u64; 8];

fn differ(a: &Edges, b: &Edges) -> f64 {
    a.iter().zip(b).map(|(x, y)| (x ^ y).count_ones()).sum::<u32>() as f64 / 512.0
}

/// Rows of (part of) a print, ready for edge hashes of any span of columns. The hashes compare
/// a part scaled to 17×16 (across) and 16×17 (down): the rows are scaled to 16 and 17 once,
/// and along them a running sum gives the average of any span of columns at once, so any
/// crop's hashes cost a few hundred additions.
struct Rows {
    w: usize,
    /// Running sums of each row (w + 1 values a row), at 16 and at 17 rows.
    sums16: Vec<f32>,
    sums17: Vec<f32>,
}

impl Rows {
    fn new(img: &GrayImage) -> Rows {
        let sums = |rows: u32| {
            let (w, _) = img.dimensions();
            let r = image::imageops::resize(img, w, rows, FilterType::Triangle);
            let mut out = Vec::with_capacity(((w + 1) * rows) as usize);
            for y in 0..rows {
                let mut acc = 0.0;
                out.push(0.0);
                for x in 0..w {
                    acc += r.get_pixel(x, y)[0] as f32;
                    out.push(acc);
                }
            }
            out
        };
        Rows { w: img.width() as usize, sums16: sums(16), sums17: sums(17) }
    }

    /// Average of row `y` of `sums` over columns [a, b).
    fn span(&self, sums: &[f32], y: usize, a: f32, b: f32) -> f32 {
        let row = &sums[y * (self.w + 1)..(y + 1) * (self.w + 1)];
        let at = |x: f32| {
            let x = x.clamp(0.0, self.w as f32);
            let i = (x as usize).min(self.w - 1);
            row[i] + (row[i + 1] - row[i]) * (x - i as f32)
        };
        (at(b) - at(a)) / (b - a).max(1e-3)
    }

    /// Edge hashes of the columns [x0, x1).
    fn edges(&self, x0: f32, x1: f32) -> Edges {
        let mut out = [0u64; 8];
        let mut bit = 0usize;
        let mut push = |on: bool| {
            if on {
                out[bit / 64] |= 1 << (bit % 64);
            }
            bit += 1;
        };
        let cols = |n: usize, k: usize| (x0 + (x1 - x0) * k as f32 / n as f32, x0 + (x1 - x0) * (k + 1) as f32 / n as f32);
        for y in 0..16 {
            let v: Vec<f32> = (0..17).map(|k| cols(17, k)).map(|(a, b)| self.span(&self.sums16, y, a, b)).collect();
            for x in 0..16 {
                push(v[x] < v[x + 1]);
            }
        }
        let rows: Vec<Vec<f32>> = (0..17).map(|y| (0..16).map(|k| cols(16, k)).map(|(a, b)| self.span(&self.sums17, y, a, b)).collect()).collect();
        for y in 0..16 {
            for x in 0..16 {
                push(rows[y][x] < rows[y + 1][x]);
            }
        }
        out
    }
}

/// A print ready for comparing.
struct Prepared {
    aspect: f64,
    rows: Rows,
    whole: Edges,
    /// Proportion (in steps of 1 %) → edges at each crop position.
    crops: Mutex<HashMap<i32, Arc<Vec<Edges>>>>,
}

impl Prepared {
    fn new(p: &Print) -> Option<Prepared> {
        let img = GrayImage::from_raw(p.w, p.h, p.px.clone())?;
        let rows = Rows::new(&img);
        let whole = rows.edges(0.0, p.w as f32);
        Some(Prepared { aspect: p.w as f64 / p.h as f64, rows, whole, crops: Mutex::new(HashMap::new()) })
    }

    /// Edges of crops of this (wider) print to the proportions `ln_aspect`, along its width.
    fn crops_to(&self, ln_aspect: f64) -> Arc<Vec<Edges>> {
        let step = (ln_aspect * 100.0).round() as i32;
        if let Some(c) = self.crops.lock().unwrap_or_else(|e| e.into_inner()).get(&step) {
            return c.clone();
        }
        let w = self.rows.w as f32;
        let cw = (w * ((step as f64 / 100.0).exp() / self.aspect) as f32).min(w);
        let out: Vec<Edges> = (0..OFFSETS)
            .map(|k| {
                let x = (w - cw) * k as f32 / (OFFSETS - 1) as f32;
                self.rows.edges(x, x + cw)
            })
            .collect();
        let out = Arc::new(out);
        self.crops.lock().unwrap_or_else(|e| e.into_inner()).insert(step, out.clone());
        out
    }
}

/// Prepared prints, kept between searches (by item id and print key).
fn prepared_cache() -> &'static Mutex<HashMap<String, (String, Arc<Prepared>)>> {
    static C: OnceLock<Mutex<HashMap<String, (String, Arc<Prepared>)>>> = OnceLock::new();
    C.get_or_init(Default::default)
}

/// How far apart two prints are at their best alignment (share of edge bits), if their
/// proportions are within `max_ln` of each other.
fn distance(a: &Prepared, b: &Prepared, level: Level) -> Option<f64> {
    let q = (a.aspect / b.aspect).ln();
    if q.abs() > level.aspect {
        return None;
    }
    if q.abs() < 0.01 {
        return Some(differ(&a.whole, &b.whole));
    }
    let (wide, narrow) = if q > 0.0 { (a, b) } else { (b, a) };
    let crops = wide.crops_to(narrow.aspect.ln());
    crops.iter().map(|c| differ(c, &narrow.whole)).min_by(|x, y| x.partial_cmp(y).unwrap())
}

/// Groups of item ids that are probably the same picture. `prints` holds the print of each
/// item that has one; `not_dup` holds "a|b" pairs (a < b) the user marked as different;
/// `vecs`, the local AI's embeddings, if it is installed (it finds copies the edges miss).
pub fn find(items: Vec<Candidate>, prints: &HashMap<String, Print>, not_dup: &HashSet<String>, vecs: Option<&HashMap<String, Vec<f32>>>, level: Level) -> Vec<Vec<String>> {
    let n = items.len();
    let prepared: Vec<Option<Arc<Prepared>>> = {
        let mut cache = prepared_cache().lock().unwrap_or_else(|e| e.into_inner());
        let live: HashSet<&str> = items.iter().map(|c| c.id.as_str()).collect();
        cache.retain(|id, _| live.contains(id.as_str()));
        items
            .iter()
            .map(|c| {
                if let Some((k, p)) = cache.get(&c.id) {
                    if *k == c.key {
                        return Some(p.clone());
                    }
                }
                let p = Arc::new(Prepared::new(prints.get(&c.id)?)?);
                cache.insert(c.id.clone(), (c.key.clone(), p.clone()));
                Some(p)
            })
            .collect()
    };
    let marked = |a: &str, b: &str| {
        let key = if a < b { format!("{a}|{b}") } else { format!("{b}|{a}") };
        not_dup.contains(&key)
    };

    // Matching pairs, the outer loop shared among the processor's cores.
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
    let next = std::sync::atomic::AtomicUsize::new(0);
    let pairs: Vec<(usize, usize)> = std::thread::scope(|s| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut found = Vec::new();
                    loop {
                        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        if i >= n {
                            break;
                        }
                        for j in (i + 1)..n {
                            let (a, b) = (&items[i], &items[j]);
                            if a.video != b.video {
                                continue;
                            }
                            let ok = match (&prepared[i], &prepared[j]) {
                                (Some(pa), Some(pb)) => distance(pa, pb, level).is_some_and(|d| d <= level.edges),
                                _ => {
                                    (a.hash ^ b.hash).count_ones() <= COARSE_ONLY_MAX
                                        && match (a.aspect, b.aspect) {
                                            (Some(x), Some(y)) => (x / y).ln().abs() <= 0.03,
                                            _ => true,
                                        }
                                }
                            };
                            if ok && !marked(&a.id, &b.id) {
                                found.push((i, j));
                            }
                        }
                    }
                    found
                })
            })
            .collect();
        workers.into_iter().flat_map(|w| w.join().unwrap_or_default()).collect()
    });
    let mut pairs = pairs;
    if let (Some(vecs), Some(min)) = (vecs, level.ai) {
        let have: HashSet<(usize, usize)> = pairs.iter().copied().collect();
        for (i, j, _) in ai_pairs(&items, prints, vecs, min) {
            if !have.contains(&(i, j)) && !marked(&items[i].id, &items[j].id) {
                pairs.push((i, j));
            }
        }
    }
    let mut same = vec![Vec::<usize>::new(); n];
    for (i, j) in pairs {
        same[i].push(j);
        same[j].push(i);
    }

    // Each group: every member matches every other one (no chains of look-alikes).
    let mut taken = vec![false; n];
    let mut groups = Vec::new();
    for i in 0..n {
        if taken[i] || same[i].is_empty() {
            continue;
        }
        same[i].sort_unstable();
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


// ----- with the AI: copies the edges above miss -----
//
// The edge hashes need the two copies framed alike, give or take a crop at the sides. A copy
// that was zoomed in, cropped at the top and the bottom, moved, or regraded hard slips through.
// The local AI sees what a picture shows, not its pixels, so each picture's nearest neighbors in
// its embeddings are the candidates. But the AI alone can't tell a copy from another shot of the
// same scene (a series, the same place a minute later): on a real catalog such shots were closer
// (0.95–0.98) than a cropped and regraded copy (0.91). So each candidate pair is then checked
// picture against picture: one is slid over the other at several sizes, and at the best overlap
// the tones (equalized, so a regrade or black and white doesn't count) and the edges must agree.

/// Candidates: each picture's nearest neighbors in the AI's embeddings, this many...
const AI_NEIGHBORS: usize = 5;
/// ...if at least this close.
const AI_MIN_SIM: f32 = 0.85;
/// Long side of the small copies slid over each other.
const AL: f32 = 20.0;
/// Sizes tried (of one copy against the other): from 0.6 to 1/0.6, evenly on a log scale.
const AI_SCALES: usize = 9;
/// The overlap must cover at least this share of the smaller copy.
const AI_MIN_OVERLAP: f32 = 0.6;

/// A small grey copy at one size: tones equalized, and its edges across and down.
struct Plane {
    w: usize,
    h: usize,
    v: Vec<f32>,
    gx: Vec<f32>,
    gy: Vec<f32>,
}

impl Plane {
    fn new(p: &Print, scale: f32) -> Option<Plane> {
        let img = GrayImage::from_raw(p.w, p.h, p.px.clone())?;
        let k = AL * scale / p.w.max(p.h) as f32;
        let (w, h) = (((p.w as f32 * k).round() as u32).max(3), ((p.h as f32 * k).round() as u32).max(3));
        let r = image::imageops::resize(&img, w, h, FilterType::Triangle);
        // Equalized: each tone becomes the share of the picture darker than it.
        let mut hist = [0u32; 256];
        for px in r.pixels() {
            hist[px[0] as usize] += 1;
        }
        let mut cdf = [0f32; 256];
        let mut acc = 0u32;
        let total = (w * h) as f32;
        for (i, c) in hist.iter().enumerate() {
            cdf[i] = (acc as f32 + *c as f32 / 2.0) / total;
            acc += c;
        }
        let v: Vec<f32> = r.pixels().map(|px| cdf[px[0] as usize]).collect();
        let (w, h) = (w as usize, h as usize);
        let mut gx = vec![0f32; w * h];
        let mut gy = vec![0f32; w * h];
        for y in 0..h {
            for x in 0..w {
                if x + 1 < w {
                    gx[y * w + x] = v[y * w + x + 1] - v[y * w + x];
                }
                if y + 1 < h {
                    gy[y * w + x] = v[(y + 1) * w + x] - v[y * w + x];
                }
            }
        }
        Some(Plane { w, h, v, gx, gy })
    }
}

/// A print at every size tried.
struct Look {
    sizes: Vec<Plane>,
}

fn ai_scale(k: usize) -> f32 {
    let lo = 0.6f32.ln();
    (lo + (-2.0 * lo) * k as f32 / (AI_SCALES - 1) as f32).exp()
}

impl Look {
    fn new(p: &Print) -> Option<Look> {
        Some(Look { sizes: (0..AI_SCALES).map(|k| Plane::new(p, ai_scale(k))).collect::<Option<Vec<_>>>()? })
    }
    fn base(&self) -> &Plane {
        &self.sizes[AI_SCALES / 2]
    }
}

/// Correlation of `a` and `b` (each a plane's values) over the overlap where b's corner sits at
/// (dx, dy) on a.
#[allow(clippy::too_many_arguments)]
fn corr(a: &[f32], aw: usize, b: &[f32], bw: usize, x0: usize, x1: usize, y0: usize, y1: usize, dx: isize, dy: isize) -> f32 {
    let (mut sx, mut sy, mut sxx, mut syy, mut sxy) = (0f32, 0f32, 0f32, 0f32, 0f32);
    for y in y0..y1 {
        let by = (y as isize - dy) as usize;
        let ra = &a[y * aw + x0..y * aw + x1];
        let bx0 = (x0 as isize - dx) as usize;
        let rb = &b[by * bw + bx0..by * bw + bx0 + (x1 - x0)];
        for (p, q) in ra.iter().zip(rb) {
            sx += p;
            sy += q;
            sxx += p * p;
            syy += q * q;
            sxy += p * q;
        }
    }
    let n = ((x1 - x0) * (y1 - y0)) as f32;
    let cov = sxy - sx * sy / n;
    let var = ((sxx - sx * sx / n) * (syy - sy * sy / n)).max(0.0).sqrt();
    if var < 1e-6 { 0.0 } else { cov / var }
}

/// How well two pictures agree at their best overlap (−1–1): one slid over the other at every
/// size tried and every position where the overlap covers enough of the smaller one.
fn look_alike(a: &Look, b: &Look) -> f32 {
    let pa = a.base();
    let mut best = -1f32;
    for pb in &b.sizes {
        let (aw, ah, bw, bh) = (pa.w as isize, pa.h as isize, pb.w as isize, pb.h as isize);
        let need = AI_MIN_OVERLAP * (aw * ah).min(bw * bh) as f32;
        for dy in (1 - bh)..ah {
            let (y0, y1) = (dy.max(0), (dy + bh).min(ah));
            if y1 - y0 < 3 {
                continue;
            }
            for dx in (1 - bw)..aw {
                let (x0, x1) = (dx.max(0), (dx + bw).min(aw));
                if x1 - x0 < 3 || (((x1 - x0) * (y1 - y0)) as f32) < need {
                    continue;
                }
                let (x0, x1, y0, y1) = (x0 as usize, x1 as usize, y0 as usize, y1 as usize);
                let tone = corr(&pa.v, pa.w, &pb.v, pb.w, x0, x1, y0, y1, dx, dy);
                // The edges only where both have them: the last column (and row) has none.
                let ex = corr(&pa.gx, pa.w, &pb.gx, pb.w, x0, x1 - 1, y0, y1, dx, dy);
                let ey = corr(&pa.gy, pa.w, &pb.gy, pb.w, x0, x1, y0, y1 - 1, dx, dy);
                let s = 0.5 * tone + 0.25 * ex + 0.25 * ey;
                if s > best {
                    best = s;
                }
            }
        }
    }
    best
}

/// Pairs (indexes into `items`) the AI finds and the pictures confirm, with how well they agree.
fn ai_pairs(items: &[Candidate], prints: &HashMap<String, Print>, vecs: &HashMap<String, Vec<f32>>, min_alike: f32) -> Vec<(usize, usize, f32)> {
    use rayon::prelude::*;
    let usable: Vec<usize> = (0..items.len()).filter(|&i| !items[i].video && prints.contains_key(&items[i].id) && vecs.contains_key(&items[i].id)).collect();
    let near: Vec<(usize, usize)> = usable
        .par_iter()
        .flat_map_iter(|&i| {
            let v = &vecs[&items[i].id];
            let mut top: Vec<(f32, usize)> = Vec::with_capacity(AI_NEIGHBORS + 1);
            for &j in &usable {
                if j == i {
                    continue;
                }
                let s = crate::ai::dot(v, &vecs[&items[j].id]);
                if s < AI_MIN_SIM || (top.len() == AI_NEIGHBORS && s <= top[AI_NEIGHBORS - 1].0) {
                    continue;
                }
                top.push((s, j));
                top.sort_by(|a, b| b.0.total_cmp(&a.0));
                top.truncate(AI_NEIGHBORS);
            }
            top.into_iter().map(move |(_, j)| (i.min(j), i.max(j)))
        })
        .collect();
    let near: HashSet<(usize, usize)> = near.into_iter().collect();
    let looks: HashMap<usize, Look> = near
        .iter()
        .flat_map(|&(i, j)| [i, j])
        .collect::<HashSet<_>>()
        .into_par_iter()
        .filter_map(|i| Some((i, Look::new(&prints[&items[i].id])?)))
        .collect();
    near.into_par_iter()
        .filter_map(|(i, j)| {
            let (a, b) = (looks.get(&i)?, looks.get(&j)?);
            let s = look_alike(a, b).max(look_alike(b, a));
            (s >= min_alike).then_some((i, j, s))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs the search on a real catalog's index and thumbnails: set COLLECTOR_TEST_INDEX to
    /// the index file and COLLECTOR_TEST_ITEMS to the catalog's items folder.
    #[test]
    #[ignore]
    fn real_catalog() {
        let (Ok(db), Ok(dir)) = (std::env::var("COLLECTOR_TEST_INDEX"), std::env::var("COLLECTOR_TEST_ITEMS")) else { return };
        let db = rusqlite::Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        let mut st = db
            .prepare("SELECT id, name, phash, kind, media FROM items WHERE phash IS NOT NULL AND deleted_at IS NULL AND ext IS NOT NULL")
            .unwrap();
        let mut names = HashMap::new();
        let mut items = Vec::new();
        let rows: Vec<(String, String, String, Option<String>, Option<String>)> =
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).unwrap().map(|r| r.unwrap()).collect();
        for (id, name, ph, kind, media) in rows {
            let m: serde_json::Value = media.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            names.insert(id.clone(), name);
            items.push(Candidate {
                hash: u64::from_str_radix(&ph, 16).unwrap_or(0),
                aspect: None,
                video: kind.as_deref() == Some("video"),
                thumb: m["thumb"].as_str().map(|e| PathBuf::from(&dir).join(&id).join(format!("thumb.{e}"))),
                key: ph,
                id,
            });
        }
        let t = std::time::Instant::now();
        let prints: HashMap<String, Print> =
            items.iter().filter_map(|c| Some((c.id.clone(), make_print(c.thumb.as_ref()?)?))).collect();
        eprintln!("prints: {} in {:?}", prints.len(), t.elapsed());
        let by_name: HashMap<&str, &str> = names.iter().map(|(id, n)| (n.as_str(), id.as_str())).collect();
        for (x, y) in [("arch-0180", "arch-0726"), ("arch-0155", "arch-0642"), ("arch-0164", "INFERNO (51)"), ("arch-0772", "by_burned_2560"), ("l_ash04_big", "l_fb_10_big")] {
            let (Some(a), Some(b)) = (by_name.get(x), by_name.get(y)) else { continue };
            let (pa, pb) = (Prepared::new(&prints[*a]).unwrap(), Prepared::new(&prints[*b]).unwrap());
            eprintln!("{x} {}x{} / {y} {}x{}: {:?}", prints[*a].w, prints[*a].h, prints[*b].w, prints[*b].h, distance(&pa, &pb, Level { aspect: 1.0, edges: 0.0, ai: None }));
        }
        for level in ["strict", "normal", "loose"] {
            let t = std::time::Instant::now();
            let items2: Vec<Candidate> = items
                .iter()
                .map(|c| Candidate { id: c.id.clone(), hash: c.hash, aspect: c.aspect, video: c.video, thumb: None, key: c.key.clone() })
                .collect();
            let g = find(items2, &prints, &HashSet::new(), None, Level::named(level));
            eprintln!("\n{level}: {} groups in {:?}", g.len(), t.elapsed());
            for grp in g {
                eprintln!("  {:?}", grp.iter().map(|id| names[id].as_str()).collect::<Vec<_>>());
            }
        }
    }
    /// The AI's pairs on a real catalog: COLLECTOR_TEST_INDEX (the index, with its prints) and
    /// COLLECTOR_TEST_AI (its embeddings). Prints every pair the AI proposes with how well the
    /// pictures agree, so the threshold can be set by looking at them.
    #[test]
    #[ignore]
    fn real_catalog_ai() {
        let (Ok(db), Ok(ai)) = (std::env::var("COLLECTOR_TEST_INDEX"), std::env::var("COLLECTOR_TEST_AI")) else { return };
        let db = rusqlite::Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        let names: HashMap<String, String> = db
            .prepare("SELECT id, name FROM items WHERE deleted_at IS NULL")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        let prints: HashMap<String, Print> = db
            .prepare("SELECT id, w, h, px FROM dup_prints")
            .unwrap()
            .query_map([], |r| Ok((r.get::<_, String>(0)?, Print { w: r.get(1)?, h: r.get(2)?, px: r.get(3)? })))
            .unwrap()
            .map(|r| r.unwrap())
            .filter(|(id, _)| names.contains_key(id))
            .collect();
        let store = crate::ai::Store::open(std::path::Path::new(&ai)).unwrap();
        let items: Vec<Candidate> = names
            .keys()
            .map(|id| Candidate { id: id.clone(), hash: 0, aspect: None, video: false, thumb: None, key: String::new() })
            .collect();
        let any = store.vecs.values().next().unwrap();
        eprintln!("norm {}", crate::ai::dot(any, any));
        let t = std::time::Instant::now();
        let mut pairs = ai_pairs(&items, &prints, &store.vecs, -1.0);
        eprintln!("{} pairs in {:?}", pairs.len(), t.elapsed());
        pairs.sort_by(|a, b| b.2.total_cmp(&a.2));
        for (i, j, s) in pairs {
            let sim = crate::ai::dot(&store.vecs[&items[i].id], &store.vecs[&items[j].id]);
            eprintln!("PAIR\t{s:.3}\t{sim:.3}\t{}\t{}", names[&items[i].id], names[&items[j].id]);
        }
    }
}
