//! Local AI: a picture-and-text model (SigLIP 2, multilingual) that runs on this computer.
//!
//! The model turns each picture into a list of numbers (an "embedding") that describes what is
//! in it; a text turns into the same kind of list, so a picture and a text that mean the same
//! thing end up close together. That gives:
//!
//! - Tagging (see `classify_tag`): for one tag, every picture that doesn't have it yet, from the most
//!   likely to fit to the least, judged by the tag's name and description, by the pictures that
//!   already have it, and by the ones the user said don't fit.
//! - Search by meaning (see `search`): the pictures closest to what the user typed, tagged or not.
//!
//! Nothing leaves the computer. The model (SigLIP 2 So400m, about 1.6 GB) is downloaded once, on
//! request, into the app's local folder. Pictures run on the graphics card when there is one
//! (DirectML on Windows, CoreML on Macs), on the processor otherwise; texts always on the
//! processor (a tag's words are read once). The embeddings are kept in a SQLite file next to
//! the catalog's index (`<catalog id>.ai.sqlite`), only on this computer: they are quick to make again, and keeping
//! them apart means a new index format never throws them away.

use anyhow::{Context, Result, anyhow, bail};
use rusqlite::{Connection, params};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

/// Folder (inside the app's local data) and files of the model.
pub const MODEL_DIR: &str = "siglip2-so400m-224";
/// Folders of earlier models, deleted once this one is installed.
pub const OLD_MODEL_DIRS: &[&str] = &["siglip2-base-224"];
const BASE_URL: &str = "https://huggingface.co/onnx-community/siglip2-so400m-patch14-224-ONNX/resolve/main";
/// (file in the model folder, path in the repository, approximate size in bytes)
/// The picture half is in half precision (what graphics cards run best); the text half is
/// compressed to 8 bits, as it only runs on the processor.
pub const FILES: &[(&str, &str, u64)] = &[
    ("tokenizer.json", "tokenizer.json", 34_363_039),
    ("vision_model_fp16.onnx", "onnx/vision_model_fp16.onnx", 855_944_382),
    ("text_model_quantized.onnx", "onnx/text_model_quantized.onnx", 711_126_655),
];
/// Name stored with each embedding: a different model makes them again.
pub const MODEL_KEY: &str = "siglip2-so400m-224";
/// Pictures sent to the model at once (a graphics card is much faster with several).
pub const BATCH: usize = 16;
const SIDE: usize = 224;
const TEXT_LEN: usize = 64;

pub fn installed(dir: &Path) -> bool {
    FILES.iter().all(|(f, _, _)| dir.join(f).is_file())
}

/// Downloads the model files that are missing, reporting (bytes so far, total).
pub fn download(dir: &Path, mut progress: impl FnMut(u64, u64), cancel: &dyn Fn() -> bool) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    let total: u64 = FILES.iter().map(|f| f.2).sum();
    let mut done: u64 = FILES.iter().filter(|(f, _, _)| dir.join(f).is_file()).map(|f| f.2).sum();
    let client = reqwest::blocking::Client::builder()
        .timeout(None)
        .connect_timeout(std::time::Duration::from_secs(30))
        .build()?;
    for (file, remote, _) in FILES {
        let dest = dir.join(file);
        if dest.is_file() {
            continue;
        }
        let part = dir.join(format!("{file}.part"));
        let mut resp = client
            .get(format!("{BASE_URL}/{remote}"))
            .send()
            .and_then(|r| r.error_for_status())
            .with_context(|| format!("downloading {file}"))?;
        let mut out = std::fs::File::create(&part)?;
        let mut buf = vec![0u8; 1 << 20];
        let mut last = std::time::Instant::now();
        loop {
            if cancel() {
                drop(out);
                let _ = std::fs::remove_file(&part);
                bail!("cancelled");
            }
            let n = resp.read(&mut buf)?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n])?;
            done += n as u64;
            if last.elapsed().as_millis() > 200 {
                progress(done, total.max(done));
                last = std::time::Instant::now();
            }
        }
        out.sync_all()?;
        drop(out);
        std::fs::rename(&part, &dest)?;
    }
    progress(total, total);
    Ok(())
}

/// Whether the model can run here. ONNX Runtime has no ready-made build for Intel Macs, so there
/// the app works as always and Tagging says the AI isn't available.
pub const AVAILABLE: bool = cfg!(not(all(target_os = "macos", target_arch = "x86_64")));

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
mod engine {
    use super::*;
    use ort::session::{Session, builder::GraphOptimizationLevel};
    use ort::value::Tensor;
    use rayon::prelude::*;
    use std::sync::Mutex;

    pub struct Model {
        _env: ort::environment::Environment,
        vision_path: PathBuf,
        /// Loaded the first time a picture is analyzed: a search only needs the text half, and
        /// this one takes several seconds.
        vision: Mutex<Option<Vision>>,
        text: Mutex<Session>,
        tok: tokenizers::Tokenizer,
        text_out: String,
        text_inputs: Vec<String>,
    }

    struct Vision {
        session: Session,
        out: String,
        /// Running on the graphics card (if that fails, it goes back to the processor).
        gpu: bool,
    }

    fn threads() -> usize {
        std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).clamp(1, 8)
    }

    fn cpu_session(env: &ort::environment::Environment, path: &Path) -> Result<Session> {
        Session::builder(env)
            .map_err(|e| anyhow!("{e}"))?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .map_err(|e| anyhow!("{e}"))?
            .with_intra_threads(threads())
            .map_err(|e| anyhow!("{e}"))?
            .commit_from_file(path)
            .map_err(|e| anyhow!("loading {}: {e}", path.display()))
    }

    /// The picture model on the graphics card, if this computer has one ONNX Runtime can use.
    #[allow(unused_variables)]
    fn gpu_session(env: &ort::environment::Environment, path: &Path) -> Result<Session> {
        #[cfg(windows)]
        {
            return Session::builder(env)
                .map_err(|e| anyhow!("{e}"))?
                .with_optimization_level(GraphOptimizationLevel::Level3)
                .map_err(|e| anyhow!("{e}"))?
                // DirectML wants these two off.
                .with_memory_pattern(false)
                .map_err(|e| anyhow!("{e}"))?
                .with_parallel_execution(false)
                .map_err(|e| anyhow!("{e}"))?
                .with_execution_providers([ort::ep::DirectML::default()
                    .with_performance_preference(ort::ep::directml::PerformancePreference::HighPerformance)
                    .build()
                    .error_on_failure()])
                .map_err(|e| anyhow!("{e}"))?
                .commit_from_file(path)
                .map_err(|e| anyhow!("loading {} on the graphics card: {e}", path.display()));
        }
        #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
        {
            use ort::ep::coreml::{ComputeUnits, ModelFormat};
            // CoreML turns the model into its own format the first time; the result is kept.
            let cache = path.parent().unwrap_or(path).join("coreml-cache");
            let _ = std::fs::create_dir_all(&cache);
            return Session::builder(env)
                .map_err(|e| anyhow!("{e}"))?
                .with_optimization_level(GraphOptimizationLevel::Level3)
                .map_err(|e| anyhow!("{e}"))?
                .with_intra_threads(threads())
                .map_err(|e| anyhow!("{e}"))?
                .with_execution_providers([ort::ep::CoreML::default()
                    .with_model_format(ModelFormat::MLProgram)
                    .with_compute_units(ComputeUnits::All)
                    .with_model_cache_dir(cache.display())
                    .build()
                    .error_on_failure()])
                .map_err(|e| anyhow!("{e}"))?
                .commit_from_file(path)
                .map_err(|e| anyhow!("loading {} with CoreML: {e}", path.display()));
        }
        #[allow(unreachable_code)]
        {
            bail!("no graphics card support in this build")
        }
    }

    /// The output that holds the embedding: the pooled one if the model names it.
    fn pick_output(s: &Session) -> String {
        let names: Vec<String> = s.outputs().iter().map(|o| o.name().to_string()).collect();
        for want in ["image_embeds", "text_embeds", "pooler_output"] {
            if let Some(n) = names.iter().find(|n| n.as_str() == want) {
                return n.clone();
            }
        }
        names.last().cloned().unwrap_or_default()
    }

    fn normalize(v: &mut [f32]) {
        let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
        if n > 0.0 {
            for x in v.iter_mut() {
                *x /= n;
            }
        }
    }

    /// SigLIP squeezes the whole picture to a square (no crop), then scales 0–255 to -1…1.
    /// A transparent picture is put on white first.
    fn pixels(img: &image::DynamicImage) -> Vec<f32> {
        let rgba = img.resize_exact(SIDE as u32, SIDE as u32, image::imageops::FilterType::Triangle).to_rgba8();
        let mut data = vec![0f32; 3 * SIDE * SIDE];
        for (i, p) in rgba.pixels().enumerate() {
            let a = p[3] as f32 / 255.0;
            for c in 0..3 {
                let v = p[c] as f32 * a + 255.0 * (1.0 - a);
                data[c * SIDE * SIDE + i] = v / 127.5 - 1.0;
            }
        }
        data
    }

    impl Model {
        pub fn load(dir: &Path) -> Result<Model> {
            // Telemetry off: ONNX Runtime's Windows build can report usage to Microsoft, and the app
            // promises that nothing leaves the computer.
            let env = ort::init().with_name("collector").with_telemetry(false).build().map_err(|e| anyhow!("{e}"))?;
            let vision_path = dir.join(FILES[1].0);
            let text = cpu_session(&env, &dir.join(FILES[2].0))?;
            let tok = tokenizers::Tokenizer::from_file(dir.join(FILES[0].0)).map_err(|e| anyhow!("tokenizer: {e}"))?;
            let text_out = pick_output(&text);
            let text_inputs = text.inputs().iter().map(|i| i.name().to_string()).collect();
            Ok(Model {
                _env: env,
                vision_path,
                vision: Mutex::new(None),
                text: Mutex::new(text),
                tok,
                text_out,
                text_inputs,
            })
        }

        fn load_vision(&self) -> Result<Vision> {
            let (session, gpu) = match gpu_session(&self._env, &self.vision_path) {
                Ok(session) => (session, true),
                Err(e) => {
                    eprintln!("AI: pictures on the processor ({e})");
                    (cpu_session(&self._env, &self.vision_path)?, false)
                }
            };
            Ok(Vision { out: pick_output(&session), session, gpu })
        }

        /// Whether pictures run on the graphics card (None until the first one is analyzed).
        pub fn on_gpu(&self) -> Option<bool> {
            // Busy analyzing: don't wait for it, the app asks again.
            self.vision.try_lock().ok().and_then(|v| v.as_ref().map(|v| v.gpu))
        }

        /// Embeddings of several picture files (the items' thumbnails are plenty: the model looks
        /// at 224 px), read side by side and sent to the model together. A file that can't be
        /// read gets an error of its own.
        pub fn embed_images(&self, paths: &[&Path]) -> Result<Vec<Result<Vec<f32>>>> {
            let read: Vec<Result<Vec<f32>>> = paths
                .par_iter()
                .map(|p| {
                    let img = image::open(p).with_context(|| format!("reading {}", p.display()))?;
                    Ok(pixels(&img))
                })
                .collect();
            let ok: Vec<&Vec<f32>> = read.iter().filter_map(|r| r.as_ref().ok()).collect();
            if ok.is_empty() {
                return Ok(read);
            }
            let k = ok.len();
            let mut data = Vec::with_capacity(k * 3 * SIDE * SIDE);
            for d in &ok {
                data.extend_from_slice(d);
            }
            let mut vecs = self.run_vision(k, data)?.into_iter();
            Ok(read.into_iter().map(|r| r.map(|_| vecs.next().unwrap_or_default())).collect())
        }

        fn run_vision(&self, k: usize, data: Vec<f32>) -> Result<Vec<Vec<f32>>> {
            let mut guard = self.vision.lock().map_err(|_| anyhow!("model busy"))?;
            if guard.is_none() {
                *guard = Some(self.load_vision()?);
            }
            let v = guard.as_mut().unwrap();
            let name = v.out.clone();
            let run = |s: &mut Session, data: Vec<f32>| -> Result<Vec<Vec<f32>>> {
                let input = Tensor::from_array(([k, 3, SIDE, SIDE], data.into_boxed_slice())).map_err(|e| anyhow!("{e}"))?;
                let out = s.run(ort::inputs!["pixel_values" => input]).map_err(|e| anyhow!("{e}"))?;
                let (_, flat) = out[name.as_str()].try_extract_tensor::<f32>().map_err(|e| anyhow!("{e}"))?;
                let dim = flat.len() / k;
                Ok(flat
                    .chunks_exact(dim)
                    .map(|c| {
                        let mut e = c.to_vec();
                        normalize(&mut e);
                        e
                    })
                    .collect())
            };
            if !v.gpu {
                return run(&mut v.session, data);
            }
            match run(&mut v.session, data.clone()) {
                Ok(r) => Ok(r),
                Err(e) => {
                    // The graphics card gave up (out of memory, an old driver…): the processor from now on.
                    eprintln!("AI: the graphics card failed ({e}); using the processor");
                    v.session = cpu_session(&self._env, &self.vision_path)?;
                    v.gpu = false;
                    run(&mut v.session, data)
                }
            }
        }

        /// Embedding of one picture file.
        #[allow(dead_code)]
        pub fn embed_image(&self, path: &Path) -> Result<Vec<f32>> {
            self.embed_images(&[path])?.pop().unwrap_or_else(|| Err(anyhow!("no picture")))
        }

        /// Embedding of a text (any language).
        pub fn embed_text(&self, text: &str) -> Result<Vec<f32>> {
            let enc = self.tok.encode(text.trim().to_lowercase(), true).map_err(|e| anyhow!("{e}"))?;
            let mut ids: Vec<i64> = enc.get_ids().iter().map(|&x| x as i64).collect();
            if ids.len() > TEXT_LEN {
                ids.truncate(TEXT_LEN - 1);
                ids.push(1); // <eos>
            }
            let real = ids.iter().filter(|&&x| x != 0).count();
            ids.resize(TEXT_LEN, 0);
            let input = Tensor::from_array(([1usize, TEXT_LEN], ids.into_boxed_slice())).map_err(|e| anyhow!("{e}"))?;
            let mut s = self.text.lock().map_err(|_| anyhow!("model busy"))?;
            let out = if self.text_inputs.iter().any(|n| n == "attention_mask") {
                let mut mask = vec![0i64; TEXT_LEN];
                mask[..real.min(TEXT_LEN)].fill(1);
                let mask = Tensor::from_array(([1usize, TEXT_LEN], mask.into_boxed_slice())).map_err(|e| anyhow!("{e}"))?;
                s.run(ort::inputs!["input_ids" => input, "attention_mask" => mask]).map_err(|e| anyhow!("{e}"))?
            } else {
                s.run(ort::inputs!["input_ids" => input]).map_err(|e| anyhow!("{e}"))?
            };
            let (_, v) = out[self.text_out.as_str()].try_extract_tensor::<f32>().map_err(|e| anyhow!("{e}"))?;
            let mut v = v.to_vec();
            normalize(&mut v);
            Ok(v)
        }
    }
}

#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
mod engine {
    use super::*;

    pub struct Model;

    impl Model {
        pub fn load(_dir: &Path) -> Result<Model> {
            bail!("The local AI is not available on Intel Macs")
        }
        pub fn embed_images(&self, _paths: &[&Path]) -> Result<Vec<Result<Vec<f32>>>> {
            bail!("The local AI is not available on Intel Macs")
        }
        pub fn on_gpu(&self) -> Option<bool> {
            None
        }
        pub fn embed_text(&self, _text: &str) -> Result<Vec<f32>> {
            bail!("The local AI is not available on Intel Macs")
        }
    }
}

pub use engine::Model;

pub fn dot(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

// ----- the embeddings of one catalog --------------------------------------

pub struct Store {
    db: Connection,
    /// Every embedding, by item id (kept in memory: 2 000 items are about 6 MB).
    pub vecs: HashMap<String, Vec<f32>>,
    /// Items whose picture could not be read (not tried again until the app restarts).
    pub failed: HashSet<String>,
    /// Text embeddings already made (tag names, searches), by text.
    pub text_cache: HashMap<String, Vec<f32>>,
    /// Each tag's trained classifier, with what it was trained from (see `fit_tag`).
    pub models: HashMap<String, (String, std::sync::Arc<TagModel>)>,
}

fn to_blob(v: &[f32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn from_blob(b: &[u8]) -> Vec<f32> {
    b.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect()
}

impl Store {
    pub fn open(path: &Path) -> Result<Store> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS emb(id TEXT PRIMARY KEY, model TEXT, v BLOB);
             CREATE TABLE IF NOT EXISTS tagmodel(tag TEXT PRIMARY KEY, key TEXT, m BLOB);",
        )?;
        // An earlier model's embeddings are of no use to this one.
        if db.execute("DELETE FROM emb WHERE model IS NOT ?1", [MODEL_KEY])? > 0 {
            db.execute("DELETE FROM tagmodel", [])?;
            let _ = db.execute_batch("VACUUM");
        }
        let mut vecs = HashMap::new();
        {
            let mut st = db.prepare("SELECT id, v FROM emb WHERE model = ?1")?;
            let rows = st.query_map([MODEL_KEY], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?)))?;
            for row in rows {
                let (id, b) = row?;
                vecs.insert(id, from_blob(&b));
            }
        }
        let mut models = HashMap::new();
        {
            let mut st = db.prepare("SELECT tag, key, m FROM tagmodel")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Vec<u8>>(2)?)))?;
            for row in rows {
                let (tag, key, b) = row?;
                if let Some(m) = TagModel::from_blob(&b) {
                    models.insert(tag, (key, std::sync::Arc::new(m)));
                }
            }
        }
        Ok(Store { db, vecs, failed: HashSet::new(), text_cache: HashMap::new(), models })
    }

    /// Keeps a tag's classifier (None: the tag has none any more).
    pub fn save_model(&mut self, tag: &str, key: &str, m: Option<TagModel>) -> Result<()> {
        match m {
            Some(m) => {
                self.db.execute("INSERT OR REPLACE INTO tagmodel(tag, key, m) VALUES(?1, ?2, ?3)", params![tag, key, m.to_blob()])?;
                self.models.insert(tag.to_string(), (key.to_string(), std::sync::Arc::new(m)));
            }
            None => {
                self.db.execute("DELETE FROM tagmodel WHERE tag = ?1", [tag])?;
                self.models.remove(tag);
            }
        }
        Ok(())
    }

    pub fn save(&mut self, batch: Vec<(String, Vec<f32>)>) -> Result<()> {
        let tx = self.db.transaction()?;
        {
            let mut st = tx.prepare("INSERT OR REPLACE INTO emb(id, model, v) VALUES(?1, ?2, ?3)")?;
            for (id, v) in &batch {
                st.execute(params![id, MODEL_KEY, to_blob(v)])?;
            }
        }
        tx.commit()?;
        for (id, v) in batch {
            self.vecs.insert(id, v);
        }
        Ok(())
    }

    /// Drops the embeddings of items that are gone, or whose picture changed.
    pub fn forget(&mut self, ids: &[String]) -> Result<()> {
        for id in ids {
            self.db.execute("DELETE FROM emb WHERE id = ?1", [id])?;
            self.vecs.remove(id);
        }
        Ok(())
    }
}

pub fn store_path(index_dir: &Path, lib_id: &str) -> PathBuf {
    index_dir.join(format!("{lib_id}.ai.sqlite"))
}

// ----- tagging ------------------------------------------------------------

/// What is known about one tag when ranking pictures for it.
pub struct TagEvidence<'a> {
    /// Embeddings of the tag's name and description (each already normalized), with how much each
    /// counts; may be empty. See `text_weights`.
    pub texts: Vec<(Vec<f32>, f32)>,
    /// Items that have the tag.
    pub positives: Vec<&'a str>,
    /// Items the user said don't fit it.
    pub negatives: Vec<&'a str>,
}

/// How much each kind of evidence counts (see `rank_tag`).
#[cfg(test)]
#[derive(Clone, Copy, Debug)]
pub struct Weights {
    /// Examples it takes for the pictures to count as much as the words.
    pub half: f32,
    /// What the words keep counting when there are many examples.
    pub text_floor: f32,
    /// How many nearest examples are averaged.
    pub k: usize,
    /// How much "looks like a picture that was turned down" pulls an item down.
    pub neg: f32,
}

/// How much the name and the description count among the words: a tag with a description is
/// judged by it alone. Checked on a real catalog (9 tags, 4 rounds of 50): the description found
/// 35% of each tag's pictures, the name 24%, and the two together 34% (a name like "Slice of
/// Life", "Pós Apocalíptico" or an artist's name says little about what a picture shows).
pub fn text_weights(has_desc: bool) -> (f32, f32) {
    if has_desc { (0.0, 1.0) } else { (1.0, 0.0) }
}

#[cfg(test)]
pub const WEIGHTS: Weights = Weights { half: 4.0, text_floor: 0.2, k: 3, neg: 0.6 };

/// Mean of the `k` largest values.
fn top_mean(vals: impl Iterator<Item = f32>, k: usize) -> f32 {
    let mut top: Vec<f32> = Vec::with_capacity(k + 1);
    for v in vals {
        if top.len() < k {
            top.push(v);
            top.sort_by(|a, b| b.total_cmp(a));
        } else if v > top[k - 1] {
            top[k - 1] = v;
            top.sort_by(|a, b| b.total_cmp(a));
        }
    }
    if top.is_empty() { 0.0 } else { top.iter().sum::<f32>() / top.len() as f32 }
}

/// Turns raw similarities into "how many standard deviations above the typical picture", so
/// words and pictures (whose similarities live on very different scales) can be added up.
fn standardize(v: &mut [f32]) {
    if v.is_empty() {
        return;
    }
    let (mean, sd) = stats(v);
    for x in v.iter_mut() {
        *x = (*x - mean) / sd;
    }
}

/// Mean and standard deviation (never 0).
fn stats(v: &[f32]) -> (f32, f32) {
    let n = v.len().max(1) as f32;
    let mean = v.iter().sum::<f32>() / n;
    let sd = (v.iter().map(|x| (x - mean) * (x - mean)).sum::<f32>() / n).sqrt().max(1e-6);
    (mean, sd)
}

/// The nearest-examples ranking `classify_tag` replaced, kept to compare with in the evaluation.
///
/// The `candidates` (items without the tag) with an embedding, most likely to fit first.
///
/// Each picture gets up to three marks, each standardized over all candidates:
/// - words: how close it is to the tag's name and description;
/// - examples: how close it is to its `k` nearest pictures that have the tag;
/// - turned down: how close it is to its nearest pictures the user said don't fit.
///
/// With no examples only the words count; each example shifts the weight toward the pictures
/// (at `half` examples they count the same), because the examples say what the user means by
/// the tag better than its name does. The words never drop below `text_floor`. A picture is
/// only pulled down by the turned-down ones where it looks more like them than like the examples.
#[cfg(test)]
pub fn rank_tag(
    vecs: &HashMap<String, Vec<f32>>,
    candidates: &[&str],
    ev: &TagEvidence,
    w: Weights,
) -> Vec<(String, f32)> {
    use rayon::prelude::*;
    let pos: Vec<&Vec<f32>> = ev.positives.iter().filter_map(|id| vecs.get(*id)).collect();
    let neg: Vec<&Vec<f32>> = ev.negatives.iter().filter_map(|id| vecs.get(*id)).collect();
    let ids: Vec<&str> = candidates.iter().copied().filter(|id| vecs.contains_key(*id)).collect();
    if ids.is_empty() {
        return vec![];
    }
    let raw: Vec<(f32, f32)> = ids
        .par_iter()
        .map(|id| {
            let v = &vecs[*id];
            let e = top_mean(pos.iter().map(|p| dot(v, p)), w.k);
            let n = top_mean(neg.iter().map(|p| dot(v, p)), w.k.min(2));
            (e, n)
        })
        .collect();
    // The words: each text standardized on its own, then weighted.
    let mut t = vec![0f32; ids.len()];
    for (q, weight) in &ev.texts {
        let mut s: Vec<f32> = ids.iter().map(|id| dot(&vecs[*id], q)).collect();
        standardize(&mut s);
        for (ti, si) in t.iter_mut().zip(s) {
            *ti += weight * si;
        }
    }
    let mut e: Vec<f32> = raw.iter().map(|r| r.0).collect();
    let mut n: Vec<f32> = raw.iter().map(|r| r.1).collect();
    standardize(&mut e);
    standardize(&mut n);
    let m = pos.len() as f32;
    let (wt, we) = match (ev.texts.is_empty(), pos.is_empty()) {
        (_, true) => (1.0, 0.0),
        (true, false) => (0.0, 1.0),
        (false, false) => {
            let we = m / (m + w.half);
            let wt = (1.0 - we).max(w.text_floor);
            (wt, 1.0 - wt)
        }
    };
    let wn = if neg.is_empty() { 0.0 } else { w.neg * neg.len() as f32 / (neg.len() as f32 + 2.0) };
    let mut out: Vec<(String, f32)> = ids
        .iter()
        .enumerate()
        .map(|(i, id)| {
            let base = wt * t[i] + we * e[i];
            // Without examples, the words are the yardstick for "looks more like the turned-down".
            let like = if pos.is_empty() { t[i] } else { e[i] };
            let pull = wn * (n[i] - like).max(0.0);
            (id.to_string(), base - pull)
        })
        .collect();
    out.sort_by(|a, b| b.1.total_cmp(&a.1));
    out
}

/// How the per-tag classifier is trained (see `classify_tag`).
#[derive(Clone, Copy, Debug)]
pub struct Clf {
    /// How strongly the picture weights are held small (less: follows the examples more closely).
    pub lambda: f32,
    /// What the pictures with neither the tag nor a "doesn't fit" count, all together, as
    /// negatives: this many times the number of examples.
    pub unlabeled: f32,
    /// What each "doesn't fit" counts, against 1 for each example.
    pub rejected: f32,
    pub iters: usize,
    /// The words alone: chance = sigmoid(text_scale · z + text_bias), z = how many standard
    /// deviations above the typical picture an item's closeness to the words is.
    pub text_scale: f32,
    pub text_bias: f32,
    /// Added to the trained classifier's logit before the chance is shown: the pictures counted
    /// as weak negatives include some that are only not tagged yet, which makes it too modest.
    pub shift: f32,
}

/// Checked on a real catalog (2 229 pictures, 29 tags, 4 rounds of "top 50, accept the right
/// ones, turn down the rest"): with SigLIP 2 So400m it found 79% of each tag's pictures (71%
/// with the Base model, 56% with the nearest examples it replaced); the words' scale was fitted
/// on the same tags.
pub const CLF: Clf = Clf { lambda: 0.02, unlabeled: 2.0, rejected: 2.0, iters: 200, text_scale: 1.0, text_bias: -3.27, shift: 0.8 };

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

/// Pictures are unit vectors whose differences are small: scaled up so the weights stay moderate.
const X: f32 = 10.0;

/// Trains one tag's classifier (see `classify_tag`): logistic regression over the pictures plus
/// the closeness to the words `z`. Returns the picture weights, the words' weight and the bias.
#[allow(clippy::too_many_arguments)]
fn train(
    vecs: &HashMap<String, Vec<f32>>,
    ids: &[&str],
    z: &[f32],
    pos: &HashSet<&str>,
    neg: &HashSet<&str>,
    n_pos: usize,
    ts: f32,
    tb: f32,
    c: Clf,
) -> (Vec<f32>, f32, f32) {
    // The training set: labels and weights.
    let n_unl = ids.iter().filter(|id| !pos.contains(*id) && !neg.contains(*id)).count().max(1);
    let w_unl = c.unlabeled * n_pos as f32 / n_unl as f32;
    let mut y = vec![0f32; ids.len()];
    let mut wt = vec![0f32; ids.len()];
    for (i, id) in ids.iter().enumerate() {
        if pos.contains(id) {
            y[i] = 1.0;
            wt[i] = 1.0;
        } else if neg.contains(id) {
            wt[i] = c.rejected;
        } else {
            wt[i] = w_unl;
        }
    }
    let total: f32 = wt.iter().sum();
    let dim = vecs[ids[0]].len();
    // Parameters: picture weights, word weight, bias. Adam, full batch.
    let mut w = vec![0f32; dim];
    let (mut a, mut b) = (ts, tb);
    let (mut mw, mut vw) = (vec![0f32; dim], vec![0f32; dim]);
    let (mut ma, mut va, mut mb, mut vb) = (0f32, 0f32, 0f32, 0f32);
    let (lr, b1, b2, eps) = (0.05f32, 0.9f32, 0.999f32, 1e-8f32);
    use rayon::prelude::*;
    for step in 1..=c.iters {
        let (gw, ga, gb) = ids
            .par_iter()
            .enumerate()
            .filter(|(i, _)| wt[*i] > 0.0)
            .fold(
                || (vec![0f32; dim], 0f32, 0f32),
                |(mut gw, ga, gb), (i, id)| {
                    let x = &vecs[*id];
                    let logit = X * dot(&w, x) + a * z[i] + b;
                    let g = wt[i] * (sigmoid(logit) - y[i]) / total;
                    for (gj, xj) in gw.iter_mut().zip(x) {
                        *gj += g * X * xj;
                    }
                    (gw, ga + g * z[i], gb + g)
                },
            )
            .reduce(
                || (vec![0f32; dim], 0f32, 0f32),
                |(mut g1, a1, b1_), (g2, a2, b2_)| {
                    for (x, y) in g1.iter_mut().zip(g2) {
                        *x += y;
                    }
                    (g1, a1 + a2, b1_ + b2_)
                },
            );
        let t = step as i32;
        let (c1, c2) = (1.0 - b1.powi(t), 1.0 - b2.powi(t));
        for j in 0..dim {
            let g = gw[j] + c.lambda * w[j];
            mw[j] = b1 * mw[j] + (1.0 - b1) * g;
            vw[j] = b2 * vw[j] + (1.0 - b2) * g * g;
            w[j] -= lr * (mw[j] / c1) / ((vw[j] / c2).sqrt() + eps);
        }
        ma = b1 * ma + (1.0 - b1) * ga;
        va = b2 * va + (1.0 - b2) * ga * ga;
        a -= lr * (ma / c1) / ((va / c2).sqrt() + eps);
        mb = b1 * mb + (1.0 - b1) * gb;
        vb = b2 * vb + (1.0 - b2) * gb * gb;
        b -= lr * (mb / c1) / ((vb / c2).sqrt() + eps);
    }
    (w, a, b)
}

/// For one tag: each of the `candidates` (items without it) with the chance, 0–1, that it fits,
/// most likely first.
///
/// With no examples, the chance comes from the words alone (the description, or the name), on a
/// scale fitted on a real catalog. With examples, a small classifier is trained right then
/// (logistic regression over the picture embeddings plus the closeness to the words): the
/// examples are the positives; the pictures marked "doesn't fit" are strong negatives; every
/// other picture is a weak negative (most pictures don't have a given tag, but some of them are
/// just not tagged yet, so together they count only `unlabeled` times the examples). The words
/// start as the classifier's guide and the examples move it from there.
pub fn classify_tag(
    vecs: &HashMap<String, Vec<f32>>,
    all: &[&str],
    candidates: &HashSet<&str>,
    ev: &TagEvidence,
    c: Clf,
) -> Vec<(String, f32)> {
    let ids: Vec<&str> = all.iter().copied().filter(|id| vecs.contains_key(*id)).collect();
    if ids.is_empty() {
        return vec![];
    }
    // Closeness to the words, standardized over every picture.
    let mut z = vec![0f32; ids.len()];
    for (q, weight) in &ev.texts {
        let mut s: Vec<f32> = ids.iter().map(|id| dot(&vecs[*id], q)).collect();
        standardize(&mut s);
        for (zi, si) in z.iter_mut().zip(s) {
            *zi += weight * si;
        }
    }
    let pos: HashSet<&str> = ev.positives.iter().copied().collect();
    let neg: HashSet<&str> = ev.negatives.iter().copied().collect();
    let n_pos = ids.iter().filter(|id| pos.contains(*id)).count();
    let has_text = !ev.texts.is_empty();
    let (ts, tb) = if has_text { (c.text_scale, c.text_bias) } else { (0.0, -3.0) };

    let probs: Vec<f32> = if n_pos == 0 {
        // Words alone; a picture that looks like the turned-down ones more than like the words goes down.
        let negv: Vec<&Vec<f32>> = ev.negatives.iter().filter_map(|id| vecs.get(*id)).collect();
        let mut near: Vec<f32> = ids.iter().map(|id| top_mean(negv.iter().map(|p| dot(&vecs[*id], p)), 2)).collect();
        if !negv.is_empty() {
            standardize(&mut near);
        }
        let wn = if negv.is_empty() { 0.0 } else { 0.6 * negv.len() as f32 / (negv.len() as f32 + 2.0) };
        (0..ids.len()).map(|i| sigmoid(ts * (z[i] - wn * (near[i] - z[i]).max(0.0)) + tb)).collect()
    } else {
        let (w, a, b) = train(vecs, &ids, &z, &pos, &neg, n_pos, ts, tb, c);
        ids.iter().enumerate().map(|(i, id)| sigmoid(X * dot(&w, &vecs[*id]) + a * z[i] + b + c.shift)).collect()
    };
    let mut out: Vec<(String, f32)> = ids
        .iter()
        .zip(probs)
        .filter(|(id, _)| candidates.contains(*id))
        .map(|(id, p)| (id.to_string(), p))
        .collect();
    out.sort_by(|a, b| b.1.total_cmp(&a.1));
    out
}

// ----- search by meaning ---------------------------------------------------

/// A picture is a result when it is at least this many standard deviations closer to the words
/// than the typical picture…
pub const SEARCH_MIN_Z: f32 = 2.2;
/// …but this many are always given (a rare thing may have few clear matches), and never more than
/// `SEARCH_MAX`.
pub const SEARCH_MIN: usize = 40;
pub const SEARCH_MAX: usize = 400;

/// What a text in each language has in common with every other text in it, whatever it is about:
/// the mean of the embeddings of `BANK_PT` and `BANK_EN`, made once with this model (see the test
/// `make_language_means`). Without taking it out, a search in Portuguese put pictures with
/// Portuguese writing on them first, whatever was asked.
static LANG_MEANS: &[u8] = include_bytes!("lang_means.bin");

/// The ways a search is put to the model: as typed, and as the caption of a picture (a single
/// word in Portuguese says little to the model by itself; "foto de cavalo" does).
fn search_phrases(q: &str) -> [String; 3] {
    let q = q.trim();
    [q.to_string(), format!("foto de {q}"), format!("imagem de {q}")]
}

fn mean(vs: &[Vec<f32>]) -> Vec<f32> {
    let mut m = vec![0f32; vs.first().map_or(0, |v| v.len())];
    for v in vs {
        for (a, b) in m.iter_mut().zip(v) {
            *a += b / vs.len() as f32;
        }
    }
    m
}

/// What to look for, from the text typed: the mean of its phrasings, less what it only has for
/// being in its language (of the two known ones, the closest). `embed` gives a text's embedding.
pub fn search_vector<E>(text: &str, embed: impl Fn(&str) -> std::result::Result<Vec<f32>, E>) -> std::result::Result<Vec<f32>, E> {
    let vs = search_phrases(text).iter().map(|p| embed(p)).collect::<std::result::Result<Vec<_>, E>>()?;
    let mut q = mean(&vs);
    let means = from_blob(LANG_MEANS);
    if !q.is_empty() && means.len() == 2 * q.len() {
        // The language is told from the words as typed (the phrasings are always in Portuguese).
        let (pt, en) = means.split_at(q.len());
        let cos = |m: &[f32]| dot(&vs[0], m) / dot(m, m).sqrt().max(1e-6);
        let lang = if cos(pt) >= cos(en) { pt } else { en };
        for (x, m) in q.iter_mut().zip(lang) {
            *x -= m;
        }
    }
    Ok(q)
}

/// The pictures closest to `q` (see `search_vector`), closest first, with how far each stands out
/// from the typical picture (standard deviations).
pub fn search(vecs: &HashMap<String, Vec<f32>>, all: &[&str], q: &[f32]) -> Vec<(String, f32)> {
    let ids: Vec<&str> = all.iter().copied().filter(|id| vecs.contains_key(*id)).collect();
    let mut z: Vec<f32> = ids.iter().map(|id| dot(&vecs[*id], q)).collect();
    standardize(&mut z);
    let mut out: Vec<(String, f32)> = ids.iter().zip(z).map(|(id, z)| (id.to_string(), z)).collect();
    out.sort_by(|a, b| b.1.total_cmp(&a.1));
    let clear = out.iter().take_while(|(_, z)| *z >= SEARCH_MIN_Z).count();
    out.truncate(clear.clamp(SEARCH_MIN, SEARCH_MAX));
    out
}

// ----- suggesting tags for a picture ----------------------------------------

/// A tag's trained classifier, kept so any picture can be judged against it at once (the right
/// panel's suggestions judge one picture against every tag, too many to train each time).
pub struct TagModel {
    w: Vec<f32>,
    /// Each word embedding with its weight, and the mean and spread of the pictures' closeness to
    /// it when the classifier was trained (so a new picture is standardized the same way).
    texts: Vec<(Vec<f32>, f32, f32, f32)>,
    a: f32,
    b: f32,
}

impl TagModel {
    /// The chance, 0–1, that a picture with embedding `x` fits the tag.
    pub fn chance(&self, x: &[f32]) -> f32 {
        let z: f32 = self.texts.iter().map(|(q, wt, m, sd)| wt * (dot(x, q) - m) / sd).sum();
        sigmoid(X * dot(&self.w, x) + self.a * z + self.b)
    }

    fn to_blob(&self) -> Vec<u8> {
        let mut v: Vec<f32> = vec![self.w.len() as f32, self.texts.len() as f32, self.a, self.b];
        v.extend(&self.w);
        for (q, wt, m, sd) in &self.texts {
            v.extend([*wt, *m, *sd]);
            v.extend(q);
        }
        to_blob(&v)
    }

    fn from_blob(b: &[u8]) -> Option<TagModel> {
        let v = from_blob(b);
        let (dim, nt) = (*v.first()? as usize, *v.get(1)? as usize);
        if v.len() != 4 + dim + nt * (3 + dim) {
            return None;
        }
        let w = v[4..4 + dim].to_vec();
        let texts = (0..nt)
            .map(|i| {
                let o = 4 + dim + i * (3 + dim);
                (v[o + 3..o + 3 + dim].to_vec(), v[o], v[o + 1], v[o + 2])
            })
            .collect();
        Some(TagModel { w, texts, a: v[2], b: v[3] })
    }
}

/// Trains a tag's classifier as `classify_tag` does, to keep (None without examples).
pub fn fit_tag(vecs: &HashMap<String, Vec<f32>>, all: &[&str], ev: &TagEvidence, c: Clf) -> Option<TagModel> {
    let ids: Vec<&str> = all.iter().copied().filter(|id| vecs.contains_key(*id)).collect();
    let pos: HashSet<&str> = ev.positives.iter().copied().collect();
    let neg: HashSet<&str> = ev.negatives.iter().copied().collect();
    let n_pos = ids.iter().filter(|id| pos.contains(*id)).count();
    if n_pos == 0 {
        return None;
    }
    let mut z = vec![0f32; ids.len()];
    let mut texts = Vec::new();
    for (q, weight) in &ev.texts {
        let s: Vec<f32> = ids.iter().map(|id| dot(&vecs[*id], q)).collect();
        let (m, sd) = stats(&s);
        for (zi, si) in z.iter_mut().zip(&s) {
            *zi += weight * (si - m) / sd;
        }
        texts.push((q.clone(), *weight, m, sd));
    }
    let (ts, tb) = if ev.texts.is_empty() { (0.0, -3.0) } else { (c.text_scale, c.text_bias) };
    let (w, a, b) = train(vecs, &ids, &z, &pos, &neg, n_pos, ts, tb, c);
    Some(TagModel { w, texts, a, b: b + c.shift })
}

#[cfg(test)]
mod eval {
    use super::*;

    /// Everyday things, places, looks and feelings, the same in both languages.
    const BANK_PT: &str = "homem|mulher|criança|rosto|carro|casa|rua|montanha|árvore|flor|comida|bebida|livro|cadeira|porta|janela|céu|nuvem|rio|pedra|fogo|gato|pássaro|peixe|roupa|sapato|chapéu|bolsa|telefone|computador|dinheiro|música|dança|futebol|festa|trabalho|escola|igreja|avião|barco|bicicleta|ponte|deserto|neve|noite|manhã|verão|inverno|vermelho|azul|amarelo|verde|alegria|tristeza|medo|raiva|calma|desenho|pintura|escultura|fotografia antiga|pessoa sentada à mesa|cidade vista de cima|mulher olhando para a câmera";
    const BANK_EN: &str = "man|woman|child|face|car|house|street|mountain|tree|flower|food|drink|book|chair|door|window|sky|cloud|river|stone|fire|cat|bird|fish|clothes|shoe|hat|bag|phone|computer|money|music|dance|football|party|work|school|church|airplane|boat|bicycle|bridge|desert|snow|night|morning|summer|winter|red|blue|yellow|green|joy|sadness|fear|anger|calm|drawing|painting|sculpture|old photograph|person sitting at a table|city seen from above|woman looking at the camera";

    /// Makes lang_means.bin again (only needed with another model): MODELDIR=<model folder>.
    #[test]
    #[ignore]
    fn make_language_means() {
        let m = Model::load(Path::new(&std::env::var("MODELDIR").unwrap())).unwrap();
        let mut out = vec![];
        for bank in [BANK_PT, BANK_EN] {
            let vs: Vec<Vec<f32>> = bank.split('|').flat_map(|w| search_phrases(w).map(|p| m.embed_text(&p).unwrap())).collect();
            out.extend(to_blob(&mean(&vs)));
        }
        std::fs::write(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lang_means.bin"), out).unwrap();
    }

    /// Search by meaning on a real catalog, by hand only: MODELDIR=<model folder> AIDB=<ai sqlite>
    /// Q="query|query…" [OUT=<file for the results>].
    #[test]
    #[ignore]
    fn search_rounds() {
        let t0 = std::time::Instant::now();
        let m = Model::load(Path::new(&std::env::var("MODELDIR").unwrap())).unwrap();
        println!("load {:.1}s", t0.elapsed().as_secs_f32());
        let store = Store::open(Path::new(&std::env::var("AIDB").unwrap())).unwrap();
        let ids: Vec<&str> = store.vecs.keys().map(|s| s.as_str()).collect();
        let mut out = String::new();
        for q in std::env::var("Q").unwrap().split('|') {
            let t0 = std::time::Instant::now();
            // "+query": as typed only, as it would be without `search_vector`.
            let e = match q.strip_prefix('+') {
                Some(q) => m.embed_text(q).unwrap(),
                None => search_vector(q, |t| m.embed_text(t)).unwrap(),
            };
            let r = search(&store.vecs, &ids, &e);
            let at = |i: usize| r.get(i).map(|x| x.1).unwrap_or(0.0);
            println!("{q:36} {:4} ms  {:4} results  z #1 {:.1}  #10 {:.1}  #40 {:.1}", t0.elapsed().as_millis(), r.len(), at(0), at(9), at(39));
            out += &format!("{q}\t{}\n", r.iter().map(|x| format!("{}:{:.2}", x.0, x.1)).collect::<Vec<_>>().join(","));
        }
        if let Ok(p) = std::env::var("OUT") {
            std::fs::write(p, out).unwrap();
        }
    }

    #[derive(Clone, Copy)]
    enum How {
        Knn(Weights),
        Clf(Clf),
    }

    /// Simulates the Tagging view on a real catalog, by hand only:
    /// TAGS=<json {item: [tag names]}> AIDB=<ai sqlite> [DESC=<json {tag: description}>].
    /// For each tag, its items are hidden; then rounds of "look at the top 50, accept the right
    /// ones, turn down the rest". Also: how the shown chance compares with what was right.
    #[test]
    #[ignore]
    fn tagging_rounds() {
        let local = std::env::var("LOCALAPPDATA").unwrap();
        // MODELDIR: another model's folder, to compare (its pictures must be in AIDB).
        let dir = std::env::var("MODELDIR").map(PathBuf::from).unwrap_or_else(|_| Path::new(&local).join("com.davipmelo.collector").join("models").join(MODEL_DIR));
        let m = Model::load(&dir).unwrap();
        let store = Store::open(Path::new(&std::env::var("AIDB").unwrap())).unwrap();
        let tags: HashMap<String, Vec<String>> =
            serde_json::from_str(&std::fs::read_to_string(std::env::var("TAGS").unwrap()).unwrap()).unwrap();
        let ids: Vec<&str> = tags.keys().map(|s| s.as_str()).filter(|id| store.vecs.contains_key(*id)).collect();
        let mut count: HashMap<&str, usize> = HashMap::new();
        for id in &ids {
            for t in &tags[*id] {
                *count.entry(t.as_str()).or_default() += 1;
            }
        }
        let mut names: Vec<(&str, usize)> = count.into_iter().filter(|(t, n)| *n >= 20 && *t != "Vibes").collect();
        names.sort_by(|a, b| b.1.cmp(&a.1));
        let descs: HashMap<String, String> = std::env::var("DESC")
            .ok()
            .map(|p| serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap())
            .unwrap_or_default();
        if !descs.is_empty() {
            names.retain(|(t, _)| descs.contains_key(*t));
        }
        let variants: Vec<(&str, How)> = vec![("knn", How::Knn(WEIGHTS)), ("clf", How::Clf(CLF))];
        let mut totals = vec![(0f32, 0f32, 0f32); variants.len()];
        // Calibration: (sum of shown chances, hits, count) in the top 50, first round and later.
        let mut calib = vec![[(0f32, 0f32, 0f32); 2]; variants.len()];
        // The words alone: (z, has the tag) of every picture, to fit the scale.
        let mut zs: Vec<(f32, f32)> = vec![];
        let mut secs = vec![0f64; variants.len()];
        for (tag, n) in &names {
            let truth: HashSet<&str> = ids.iter().copied().filter(|id| tags[*id].iter().any(|t| t == tag)).collect();
            let text = descs.get(*tag).cloned().unwrap_or_else(|| tag.to_string());
            let texts = vec![(m.embed_text(&text).unwrap(), 1.0)];
            {
                let mut s: Vec<f32> = ids.iter().map(|id| dot(&store.vecs[*id], &texts[0].0)).collect();
                standardize(&mut s);
                for (i, id) in ids.iter().enumerate() {
                    if i % 3 == 0 {
                        zs.push((s[i], if truth.contains(id) { 1.0 } else { 0.0 }));
                    }
                }
            }
            let mut line = format!("{tag:22} {n:4} |");
            for (vi, (_, how)) in variants.iter().enumerate() {
                let (mut pos, mut neg): (Vec<&str>, Vec<&str>) = (vec![], vec![]);
                let mut hits = vec![];
                for round in 0..4 {
                    let done: HashSet<&str> = pos.iter().chain(neg.iter()).copied().collect();
                    let cands: Vec<&str> = ids.iter().copied().filter(|id| !done.contains(id)).collect();
                    let ev = TagEvidence { texts: texts.clone(), positives: pos.clone(), negatives: neg.clone() };
                    let t0 = std::time::Instant::now();
                    let r = match how {
                        How::Knn(w) => rank_tag(&store.vecs, &cands, &ev, *w),
                        How::Clf(c) => {
                            let cs: HashSet<&str> = cands.iter().copied().collect();
                            classify_tag(&store.vecs, &ids, &cs, &ev, *c)
                        }
                    };
                    secs[vi] += t0.elapsed().as_secs_f64();
                    let top: Vec<(&str, f32)> = r.iter().take(50).map(|(id, p)| (ids.iter().copied().find(|x| *x == id).unwrap(), *p)).collect();
                    let h = top.iter().filter(|(id, _)| truth.contains(*id)).count();
                    hits.push(h);
                    let c = &mut calib[vi][(round > 0) as usize];
                    for (id, p) in &top {
                        c.0 += p;
                        c.1 += truth.contains(id) as u8 as f32;
                        c.2 += 1.0;
                    }
                    for (id, _) in top {
                        if truth.contains(id) { pos.push(id) } else { neg.push(id) }
                    }
                }
                let found = pos.len() as f32 / truth.len() as f32;
                totals[vi].0 += hits[0] as f32 / 50.0;
                totals[vi].1 += hits[1..].iter().sum::<usize>() as f32 / 150.0;
                totals[vi].2 += found;
                line += &format!(" {:>2}/{:>2}/{:>2}/{:>2} {:3.0}% |", hits[0], hits[1], hits[2], hits[3], found * 100.0);
            }
            println!("{line}");
        }
        let k = names.len() as f32;
        for (vi, (name, how)) in variants.iter().enumerate() {
            let c = calib[vi];
            let shown = |x: (f32, f32, f32)| if matches!(how, How::Clf(_)) { format!("shown {:.0}% right {:.0}%", x.0 / x.2 * 100.0, x.1 / x.2 * 100.0) } else { String::new() };
            println!(
                "{name:10} first50 {:.2}  next150 {:.2}  found {:.0}%  {:.1}s | round 1: {} | later: {}",
                totals[vi].0 / k, totals[vi].1 / k, totals[vi].2 / k * 100.0, secs[vi], shown(c[0]), shown(c[1])
            );
        }
        // Fit chance = sigmoid(a·z + b) for the words alone (logistic regression in one variable).
        let (mut a, mut b) = (1.0f32, -4.0f32);
        for _ in 0..3000 {
            let (mut ga, mut gb) = (0f32, 0f32);
            for (z, y) in &zs {
                let g = sigmoid(a * z + b) - y;
                ga += g * z;
                gb += g;
            }
            a -= 0.5 * ga / zs.len() as f32;
            b -= 0.5 * gb / zs.len() as f32;
        }
        println!("words alone: chance = sigmoid({a:.2}·z {b:+.2})  (z=2: {:.0}%, z=3: {:.0}%, z=4: {:.0}%)", sigmoid(a * 2.0 + b) * 100.0, sigmoid(a * 3.0 + b) * 100.0, sigmoid(a * 4.0 + b) * 100.0);
    }
}

#[cfg(test)]
mod model_tests {
    use super::*;

    /// A kept classifier judges a picture exactly as the Tagging ranking does, and survives saving.
    #[test]
    fn search_puts_the_closest_first() {
        let mut vecs: HashMap<String, Vec<f32>> = HashMap::new();
        for i in 0..200 {
            let a = i as f32 / 200.0;
            vecs.insert(format!("{i:03}"), vec![a, (1.0 - a * a).sqrt()]);
        }
        let ids: Vec<&str> = vecs.keys().map(|s| s.as_str()).chain(["not-analyzed"]).collect();
        let r = search(&vecs, &ids, &[1.0, 0.0]);
        assert_eq!(r.len(), SEARCH_MIN);
        assert_eq!(r[0].0, "199");
        assert!(r.windows(2).all(|w| w[0].1 >= w[1].1));
        assert!(search(&HashMap::new(), &["x"], &[1.0]).is_empty());
    }

    #[test]
    fn kept_model_matches_ranking() {
        let dim = 16;
        let mut seed = 7u32;
        let mut rnd = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            (seed >> 8) as f32 / (1u32 << 24) as f32 - 0.5
        };
        let mut vecs = HashMap::new();
        for i in 0..60 {
            let mut v: Vec<f32> = (0..dim).map(|_| rnd()).collect();
            if i < 10 {
                v[0] += 1.5;
            }
            let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
            vecs.insert(format!("i{i}"), v.into_iter().map(|x| x / n).collect::<Vec<f32>>());
        }
        let ids: Vec<String> = (0..60).map(|i| format!("i{i}")).collect();
        let all: Vec<&str> = ids.iter().map(|s| s.as_str()).collect();
        let mut q = vec![0f32; dim];
        q[0] = 1.0;
        let ev = TagEvidence { texts: vec![(q, 1.0)], positives: all[..6].to_vec(), negatives: vec![all[50]] };
        let cands: HashSet<&str> = all[6..].iter().copied().collect();
        let ranked = classify_tag(&vecs, &all, &cands, &ev, CLF);
        let m = TagModel::from_blob(&fit_tag(&vecs, &all, &ev, CLF).unwrap().to_blob()).unwrap();
        for (id, p) in &ranked {
            assert!((m.chance(&vecs[id]) - p).abs() < 1e-4, "{id}: {} vs {p}", m.chance(&vecs[id]));
        }
    }
}
