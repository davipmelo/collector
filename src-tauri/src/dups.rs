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
}

impl Level {
    pub fn named(s: &str) -> Level {
        match s {
            // The same picture, at most a different size or format.
            "strict" => Level { aspect: 0.04, edges: 0.07 },
            // Also loose versions: cropped, with bars, retouched, made black and white.
            "loose" => Level { aspect: 0.36, edges: 0.19 },
            _ => Level { aspect: 0.25, edges: 0.13 },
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
/// item that has one; `not_dup` holds "a|b" pairs (a < b) the user marked as different.
pub fn find(items: Vec<Candidate>, prints: &HashMap<String, Print>, not_dup: &HashSet<String>, level: Level) -> Vec<Vec<String>> {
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
            eprintln!("{x} {}x{} / {y} {}x{}: {:?}", prints[*a].w, prints[*a].h, prints[*b].w, prints[*b].h, distance(&pa, &pb, Level { aspect: 1.0, edges: 0.0 }));
        }
        for level in ["strict", "normal", "loose"] {
            let t = std::time::Instant::now();
            let items2: Vec<Candidate> = items
                .iter()
                .map(|c| Candidate { id: c.id.clone(), hash: c.hash, aspect: c.aspect, video: c.video, thumb: None, key: c.key.clone() })
                .collect();
            let g = find(items2, &prints, &HashSet::new(), Level::named(level));
            eprintln!("\n{level}: {} groups in {:?}", g.len(), t.elapsed());
            for grp in g {
                eprintln!("  {:?}", grp.iter().map(|id| names[id].as_str()).collect::<Vec<_>>());
            }
        }
    }
}
