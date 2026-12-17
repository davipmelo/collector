mod ai;
mod clip;
mod dups;
mod export;
mod color;
mod importer;
mod library;
mod media;
mod search;
mod storage;

use base64::Engine;
use importer::{ImportReport, Incoming};
use library::{BinDto, FolderDto, ItemDto, LibInfo, Library};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub device_id: String,
    pub library_path: Option<String>,
    /// Catalogs opened on this computer, most recent first.
    #[serde(default)]
    pub recent_libraries: Vec<String>,
}

const MAX_RECENT: usize = 10;

pub struct AppState {
    pub lib: Mutex<Option<Library>>,
    pub config: Mutex<AppConfig>,
    pub config_path: PathBuf,
    pub index_dir: PathBuf,
    pub uploads_dir: PathBuf,
    /// Where the local AI's model is kept (downloaded on request, see ai.rs).
    pub models_dir: PathBuf,
    pub ai_model: Mutex<Option<std::sync::Arc<ai::Model>>>,
    /// The picture embeddings of the open catalog: (catalog id, store).
    pub ai_store: Mutex<Option<(String, ai::Store)>>,
    pub ai_download: Mutex<Option<(u64, u64)>>,
    pub ai_cancel: std::sync::atomic::AtomicBool,
    pub ai_indexing: std::sync::atomic::AtomicBool,
    /// The tags whose classifiers are to be kept up to date next (see `ai_train_tags`).
    pub ai_train_pending: Mutex<Option<Vec<TagText>>>,
    pub ai_training: std::sync::atomic::AtomicBool,
}

type Res<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    format!("{e:#}")
}

fn anyerr(e: anyhow::Error) -> String {
    format!("{e:#}")
}

/// Reads the settings. A computer's id must never change: a new one makes it show up twice in
/// the catalog. So when the file is there but can't be read right now (another Collector replacing
/// it, an antivirus holding it) it tries again, and when it can't be parsed it still keeps the id.
fn load_config(path: &Path) -> AppConfig {
    for attempt in 0..5 {
        match std::fs::read(path) {
            Ok(bytes) => {
                if let Ok(cfg) = serde_json::from_slice::<AppConfig>(&bytes) {
                    return cfg;
                }
                let text = String::from_utf8_lossy(&bytes);
                let id = text
                    .split("\"deviceId\"")
                    .nth(1)
                    .and_then(|rest| rest.split('"').nth(1))
                    .filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()))
                    .unwrap_or_default();
                return AppConfig { device_id: id.to_string(), ..Default::default() };
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && attempt > 0 => break,
            Err(_) => std::thread::sleep(Duration::from_millis(150)),
        }
    }
    AppConfig::default()
}

impl AppState {
    fn save_config(&self) {
        let cfg = self.config.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let Some(dir) = self.config_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(s) = serde_json::to_string_pretty(&cfg) {
            let _ = library::write_atomic(&self.config_path, s.as_bytes());
        }
    }

    fn with_lib<T>(&self, f: impl FnOnce(&mut Library) -> anyhow::Result<T>) -> Res<T> {
        let mut g = self.lib.lock().unwrap_or_else(|e| e.into_inner());
        let lib = g.as_mut().ok_or("No catalog is open")?;
        f(lib).map_err(anyerr)
    }
}

fn open_at(app: &AppHandle, state: &AppState, path: &Path) -> Res<LibInfo> {
    let root = library::resolve_root(path).map_err(anyerr)?;
    let device = state.config.lock().unwrap_or_else(|e| e.into_inner()).device_id.clone();
    let mut lib = Library::open(&root, &state.index_dir, &device).map_err(anyerr)?;
    // Give this computer a readable name in the catalog the first time it opens it.
    if !lib.device_names().map(|n| n.contains_key(&device)).unwrap_or(true) {
        if let Some(name) = computer_name() {
            let _ = lib.set_many(vec![("device".into(), device.clone(), "name".into(), json!(name))]);
        }
    }
    let info = lib.info();
    app.asset_protocol_scope()
        .allow_directory(&root, true)
        .map_err(err)?;
    *state.lib.lock().unwrap_or_else(|e| e.into_inner()) = Some(lib);
    {
        let mut cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
        let path = root.to_string_lossy().to_string();
        cfg.recent_libraries.retain(|p| p != &path);
        cfg.recent_libraries.insert(0, path.clone());
        cfg.recent_libraries.truncate(MAX_RECENT);
        cfg.library_path = Some(path);
    }
    state.save_config();
    Ok(info)
}

/// The name the system gives this computer ("MacBook Pro de Davi", "DAVI-PC").
fn computer_name() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = std::process::Command::new("scutil").args(["--get", "ComputerName"]).output() {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if out.status.success() && !name.is_empty() {
                return Some(name);
            }
        }
    }
    ["COMPUTERNAME", "HOSTNAME"]
        .iter()
        .filter_map(|k| std::env::var(k).ok())
        .map(|n| n.trim().to_string())
        .find(|n| !n.is_empty())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecentLib {
    path: String,
    name: String,
    exists: bool,
}

#[tauri::command]
fn recent_libraries(state: State<AppState>) -> Vec<RecentLib> {
    let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
    cfg.recent_libraries
        .iter()
        .map(|p| {
            let path = Path::new(p);
            RecentLib {
                path: p.clone(),
                name: path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(),
                exists: path.join("library.json").exists(),
            }
        })
        .collect()
}

/// Forget one recent catalog, or all of them when `path` is None.
#[tauri::command]
fn forget_recent(state: State<AppState>, path: Option<String>) {
    {
        let mut cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
        match path {
            Some(p) => cfg.recent_libraries.retain(|x| x != &p),
            None => {
                let current = cfg.library_path.clone();
                cfg.recent_libraries.retain(|x| Some(x) == current.as_ref());
            }
        }
    }
    state.save_config();
}

#[tauri::command]
fn close_library(state: State<AppState>) {
    *state.lib.lock().unwrap_or_else(|e| e.into_inner()) = None;
    state.config.lock().unwrap_or_else(|e| e.into_inner()).library_path = None;
    state.save_config();
}

fn current_root(state: &AppState) -> Res<PathBuf> {
    state.with_lib(|l| Ok(PathBuf::from(l.info().path)))
}

#[tauri::command]
fn reveal_library(app: AppHandle, state: State<AppState>) -> Res<()> {
    let root = current_root(&state)?;
    app.opener().reveal_item_in_dir(root).map_err(err)
}

/// Renames the catalog's folder (keeping the .library ending) and opens it again.
#[tauri::command]
fn rename_library(app: AppHandle, state: State<AppState>, name: String) -> Res<LibInfo> {
    let root = current_root(&state)?;
    let clean: String = name
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
        .collect();
    let clean = clean.trim();
    if clean.is_empty() {
        return Err("Please choose a name for the catalog".into());
    }
    let parent = root.parent().ok_or("The catalog has no parent folder")?;
    let target = parent.join(format!("{clean}.library"));
    if target == root {
        return state.with_lib(|l| Ok(l.info()));
    }
    if target.exists() {
        return Err(format!("A folder named {} already exists there", target.display()));
    }
    // Release the index and logs before moving the folder.
    *state.lib.lock().unwrap_or_else(|e| e.into_inner()) = None;
    if let Err(e) = std::fs::rename(&root, &target) {
        let _ = open_at(&app, &state, &root);
        return Err(format!("Could not rename the folder: {e}"));
    }
    let old = root.to_string_lossy().to_string();
    state.config.lock().unwrap_or_else(|e| e.into_inner()).recent_libraries.retain(|p| p != &old);
    open_at(&app, &state, &target)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DeviceInfo {
    id: String,
    /// The name given to the computer, if any.
    name: Option<String>,
    /// Last change this computer wrote, ms since epoch.
    last_change: Option<i64>,
    this: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CatalogStats {
    created_at: Option<i64>,
    provider: storage::Provider,
    devices: Vec<DeviceInfo>,
}

fn mtime_ms(m: &std::fs::Metadata) -> Option<i64> {
    m.modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as i64)
}

#[tauri::command]
fn catalog_stats(state: State<AppState>) -> Res<CatalogStats> {
    let root = current_root(&state)?;
    let me = state.config.lock().unwrap_or_else(|e| e.into_inner()).device_id.clone();
    let names = state.with_lib(|l| l.device_names()).unwrap_or_default();
    let created_at = std::fs::read(root.join("library.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v["createdAt"].as_i64());
    let mut devices = Vec::new();
    if let Ok(dirs) = std::fs::read_dir(root.join("meta")) {
        for d in dirs.flatten() {
            if !d.path().is_dir() {
                continue;
            }
            let id = d.file_name().to_string_lossy().to_string();
            let last_change = std::fs::read_dir(d.path())
                .ok()
                .into_iter()
                .flatten()
                .flatten()
                .filter_map(|f| f.metadata().ok().and_then(|m| mtime_ms(&m)))
                .max();
            devices.push(DeviceInfo { this: id == me, name: names.get(&id).cloned(), id, last_change });
        }
    }
    devices.sort_by(|a, b| b.this.cmp(&a.this).then(b.last_change.cmp(&a.last_change)));
    Ok(CatalogStats { created_at, provider: storage::provider(&root), devices })
}

#[tauri::command]
async fn check_offline(state: State<'_, AppState>) -> Res<storage::Offline> {
    let root = current_root(&state)?;
    tauri::async_runtime::spawn_blocking(move || storage::check_offline(&root, 20_000))
        .await
        .map_err(err)
}

// ----- commands --------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    device: String,
    library: Option<LibInfo>,
    platform: String,
}

#[tauri::command]
fn get_state(app: AppHandle, state: State<AppState>) -> AppInfo {
    let library = state.lib.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|l| l.info());
    AppInfo {
        version: app.package_info().version.to_string(),
        device: state.config.lock().unwrap_or_else(|e| e.into_inner()).device_id.clone(),
        library,
        platform: std::env::consts::OS.into(),
    }
}

#[tauri::command]
fn create_library(app: AppHandle, state: State<AppState>, parent: String, name: String) -> Res<LibInfo> {
    let root = library::create(Path::new(&parent), &name).map_err(anyerr)?;
    open_at(&app, &state, &root)
}

#[tauri::command]
fn open_library(app: AppHandle, state: State<AppState>, path: String) -> Res<LibInfo> {
    open_at(&app, &state, Path::new(&path))
}

#[tauri::command]
fn get_items(state: State<AppState>) -> Res<Vec<ItemDto>> {
    state.with_lib(|l| l.items())
}

#[tauri::command]
fn get_folders(state: State<AppState>) -> Res<Vec<FolderDto>> {
    state.with_lib(|l| l.folders())
}

#[tauri::command]
fn get_bins(state: State<AppState>) -> Res<Vec<BinDto>> {
    state.with_lib(|l| l.bins())
}

#[tauri::command]
fn get_tags(state: State<AppState>) -> Res<Vec<library::TagDto>> {
    state.with_lib(|l| l.tags())
}

#[tauri::command]
fn get_tag_groups(state: State<AppState>) -> Res<Vec<library::TagGroupDto>> {
    state.with_lib(|l| l.tag_groups())
}

// ----- local AI (see ai.rs) ------------------------------------------------------

impl AppState {
    fn model_dir(&self) -> PathBuf {
        self.models_dir.join(ai::MODEL_DIR)
    }

    /// The model, loaded the first time it is needed.
    fn ai_model(&self) -> Res<std::sync::Arc<ai::Model>> {
        let mut g = self.ai_model.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(m) = g.as_ref() {
            return Ok(m.clone());
        }
        if !ai::installed(&self.model_dir()) {
            return Err("The AI is not installed".into());
        }
        let m = std::sync::Arc::new(ai::Model::load(&self.model_dir()).map_err(anyerr)?);
        *g = Some(m.clone());
        Ok(m)
    }

    /// Runs `f` on the embeddings of the open catalog (opened the first time).
    fn with_ai_store<T>(&self, f: impl FnOnce(&mut ai::Store) -> anyhow::Result<T>) -> Res<T> {
        let lib_id = self.with_lib(|l| Ok(l.id.clone()))?;
        let mut g = self.ai_store.lock().unwrap_or_else(|e| e.into_inner());
        if g.as_ref().map(|(id, _)| id != &lib_id).unwrap_or(true) {
            let store = ai::Store::open(&ai::store_path(&self.index_dir, &lib_id)).map_err(anyerr)?;
            *g = Some((lib_id, store));
        }
        f(&mut g.as_mut().unwrap().1).map_err(anyerr)
    }

    /// A text's embedding (kept, so a tag's name and description are only read once).
    fn ai_text(&self, text: &str) -> Res<Vec<f32>> {
        let key = text.trim().to_lowercase();
        if let Some(v) = self.with_ai_store(|s| Ok(s.text_cache.get(&key).cloned()))? {
            return Ok(v);
        }
        let v = self.ai_model()?.embed_text(&key).map_err(anyerr)?;
        self.with_ai_store(|s| {
            s.text_cache.insert(key, v.clone());
            Ok(())
        })?;
        Ok(v)
    }
}

#[derive(Serialize)]
struct AiStatus {
    /// The model can run on this computer (not on Intel Macs, see ai.rs).
    available: bool,
    installed: bool,
    download: Option<Progress>,
    indexed: usize,
    total: usize,
    size: u64,
    /// Pictures run on the graphics card (None until the model is loaded).
    gpu: Option<bool>,
}

#[derive(Serialize, Clone)]
struct Progress {
    done: u64,
    total: u64,
}

#[tauri::command]
fn ai_status(state: State<AppState>) -> Res<AiStatus> {
    // An earlier model's files are of no use any more.
    for old in ai::OLD_MODEL_DIRS {
        let dir = state.models_dir.join(old);
        if dir.is_dir() {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
    let installed = ai::installed(&state.model_dir());
    let download = state.ai_download.lock().unwrap_or_else(|e| e.into_inner()).map(|(done, total)| Progress { done, total });
    let size = ai::FILES.iter().map(|f| f.2).sum();
    let cands = state.with_lib(|l| l.ai_candidates()).unwrap_or_default();
    let indexed = if installed {
        state.with_ai_store(|s| Ok(cands.iter().filter(|(id, _)| s.vecs.contains_key(id)).count())).unwrap_or(0)
    } else {
        0
    };
    let gpu = state.ai_model.lock().unwrap_or_else(|e| e.into_inner()).as_ref().and_then(|m| m.on_gpu());
    Ok(AiStatus { available: ai::AVAILABLE, installed, download, indexed, total: cands.len(), size, gpu })
}

/// Downloads the model (once), reporting "ai-download" progress.
#[tauri::command]
async fn ai_install(app: AppHandle) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        if !ai::AVAILABLE {
            return Err("The local AI is not available on this computer".into());
        }
        let state = app.state::<AppState>();
        {
            let mut d = state.ai_download.lock().unwrap_or_else(|e| e.into_inner());
            if d.is_some() {
                return Err("Already downloading".into());
            }
            *d = Some((0, ai::FILES.iter().map(|f| f.2).sum()));
        }
        state.ai_cancel.store(false, std::sync::atomic::Ordering::SeqCst);
        let dir = state.model_dir();
        let r = ai::download(
            &dir,
            |done, total| {
                *state.ai_download.lock().unwrap_or_else(|e| e.into_inner()) = Some((done, total));
                let _ = app.emit("ai-download", Progress { done, total });
            },
            &|| state.ai_cancel.load(std::sync::atomic::Ordering::SeqCst),
        );
        *state.ai_download.lock().unwrap_or_else(|e| e.into_inner()) = None;
        r.map_err(anyerr)?;
        // Check it loads now, so a broken download shows up here and not later.
        if let Err(e) = state.ai_model() {
            let _ = std::fs::remove_dir_all(&dir);
            return Err(e);
        }
        Ok(())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn ai_cancel_install(state: State<AppState>) {
    state.ai_cancel.store(true, std::sync::atomic::Ordering::SeqCst);
}

/// Analyzes the pictures of the open catalog that have no embedding yet, reporting "ai-progress".
/// Returns how many were done.
#[tauri::command]
async fn ai_index(app: AppHandle) -> Res<usize> {
    tauri::async_runtime::spawn_blocking(move || -> Res<usize> {
        use std::sync::atomic::Ordering;
        let state = app.state::<AppState>();
        if state.ai_indexing.swap(true, Ordering::SeqCst) {
            return Ok(0);
        }
        let run = || -> Res<usize> {
            let model = state.ai_model()?;
            let lib_id = state.with_lib(|l| Ok(l.id.clone()))?;
            let cands = state.with_lib(|l| l.ai_candidates())?;
            let todo: Vec<(String, PathBuf)> = state.with_ai_store(|s| {
                Ok(cands.iter().filter(|(id, _)| !s.vecs.contains_key(id) && !s.failed.contains(id)).cloned().collect())
            })?;
            let total = cands.len() as u64;
            let mut done = total - todo.len() as u64;
            let mut made = 0;
            for chunk in todo.chunks(ai::BATCH) {
                // Another catalog was opened meanwhile: stop.
                if state.with_lib(|l| Ok(l.id != lib_id)).unwrap_or(true) {
                    break;
                }
                let paths: Vec<&Path> = chunk.iter().map(|(_, p)| p.as_path()).collect();
                let mut batch = Vec::new();
                let mut failed = Vec::new();
                for ((id, _), r) in chunk.iter().zip(model.embed_images(&paths).map_err(anyerr)?) {
                    match r {
                        Ok(v) => batch.push((id.clone(), v)),
                        Err(_) => failed.push(id.clone()),
                    }
                }
                made += batch.len();
                done += chunk.len() as u64;
                state.with_ai_store(|s| {
                    s.failed.extend(failed);
                    s.save(batch)
                })?;
                let _ = app.emit("ai-progress", Progress { done, total });
            }
            Ok(made)
        };
        let r = run();
        state.ai_indexing.store(false, Ordering::SeqCst);
        r
    })
    .await
    .map_err(err)?
}

/// Tagging: the live items that don't have `tag` (and weren't turned down for it), with their
/// chance (0–1) of fitting it, most likely first: see `ai::classify_tag`.
#[tauri::command]
async fn ai_rank_tag(app: AppHandle, tag: String, name: String, description: Option<String>) -> Res<Vec<(String, f32)>> {
    tauri::async_runtime::spawn_blocking(move || -> Res<Vec<(String, f32)>> {
        let state = app.state::<AppState>();
        let description = description.filter(|d| !d.trim().is_empty());
        let (wn, wd) = ai::text_weights(description.is_some());
        let mut texts = Vec::new();
        if wn > 0.0 && !name.trim().is_empty() {
            texts.push((state.ai_text(&name)?, wn));
        }
        if let Some(d) = description {
            texts.push((state.ai_text(&d)?, wd));
        }
        let (has, not) = state.with_lib(|l| l.tag_evidence(&tag))?;
        let all = state.with_lib(|l| l.ai_candidates())?;
        let all: Vec<&str> = all.iter().map(|(id, _)| id.as_str()).collect();
        let skip: std::collections::HashSet<&str> = has.iter().chain(not.iter()).map(|s| s.as_str()).collect();
        let cands: std::collections::HashSet<&str> = all.iter().copied().filter(|id| !skip.contains(id)).collect();
        let ev = ai::TagEvidence {
            texts,
            positives: has.iter().map(|s| s.as_str()).collect(),
            negatives: not.iter().map(|s| s.as_str()).collect(),
        };
        state.with_ai_store(|s| Ok(ai::classify_tag(&s.vecs, &all, &cands, &ev, ai::CLF)))
    })
    .await
    .map_err(err)?
}

/// Search by meaning: the pictures closest to what `text` says, closest first (see `ai::search`).
#[tauri::command]
async fn ai_search(app: AppHandle, text: String) -> Res<Vec<(String, f32)>> {
    tauri::async_runtime::spawn_blocking(move || -> Res<Vec<(String, f32)>> {
        let state = app.state::<AppState>();
        if text.trim().is_empty() {
            return Ok(vec![]);
        }
        let q = ai::search_vector(&text, |t| state.ai_text(t))?;
        let all = state.with_lib(|l| l.ai_candidates())?;
        let all: Vec<&str> = all.iter().map(|(id, _)| id.as_str()).collect();
        state.with_ai_store(|s| Ok(ai::search(&s.vecs, &all, &q)))
    })
    .await
    .map_err(err)?
}

/// A tag, with the words it is judged by.
#[derive(Deserialize, Clone)]
pub struct TagText {
    id: String,
    name: String,
    description: Option<String>,
}

/// Keeps the classifier of every listed tag up to date, for the right panel's suggestions: each
/// is trained again only when what it learns from changed (its words, its examples, the pictures
/// turned down for it), reporting "ai-tag-models" after each. Tags not listed lose theirs.
/// Called while a run is going, the run takes the new list up when it is done with the current one.
#[tauri::command]
async fn ai_train_tags(app: AppHandle, tags: Vec<TagText>) -> Res<()> {
    use std::sync::atomic::Ordering;
    let state = app.state::<AppState>();
    *state.ai_train_pending.lock().unwrap_or_else(|e| e.into_inner()) = Some(tags);
    if state.ai_training.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let take = || state.ai_train_pending.lock().unwrap_or_else(|e| e.into_inner()).take();
        loop {
            while let Some(tags) = take() {
                if let Err(e) = train_tags(&state, &app, &tags) {
                    eprintln!("training tags: {e}");
                }
            }
            state.ai_training.store(false, Ordering::SeqCst);
            // A list that came in just now, after the last look: go on (unless another run took it).
            let more = state.ai_train_pending.lock().unwrap_or_else(|e| e.into_inner()).is_some();
            if !more || state.ai_training.swap(true, Ordering::SeqCst) {
                break;
            }
        }
    })
    .await
    .map_err(err)
}

/// Training runs on half the processor at most, so the window (thumbnails, scrolling) never
/// waits for it.
fn train_pool() -> &'static rayon::ThreadPool {
    static POOL: std::sync::OnceLock<rayon::ThreadPool> = std::sync::OnceLock::new();
    POOL.get_or_init(|| {
        let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);
        rayon::ThreadPoolBuilder::new()
            .num_threads((n / 2).max(1))
            .thread_name(|i| format!("ai-train-{i}"))
            .build()
            .expect("training threads")
    })
}

fn train_tags(state: &AppState, app: &AppHandle, tags: &[TagText]) -> Res<()> {
    let r = train_pool().install(|| train_tags_in_pool(state, tags, app));
    // The right panel asks again once a round is done (not after every tag: its suggestions
    // would keep changing under the pointer).
    let _ = app.emit("ai-tag-models", ());
    r
}

fn train_tags_in_pool(state: &AppState, tags: &[TagText], app: &AppHandle) -> Res<()> {
    use std::hash::{Hash, Hasher};
    let mut trained = 0usize;
    let lib_id = state.with_lib(|l| Ok(l.id.clone()))?;
    let evidence = state.with_lib(|l| l.all_tag_evidence())?;
    let all = state.with_lib(|l| l.ai_candidates())?;
    let all: Vec<&str> = all.iter().map(|(id, _)| id.as_str()).collect();
    let listed: std::collections::HashSet<&str> = tags.iter().map(|t| t.id.as_str()).collect();
    state.with_ai_store(|s| {
        let gone: Vec<String> = s.models.keys().filter(|t| !listed.contains(t.as_str())).cloned().collect();
        for t in gone {
            s.save_model(&t, "", None)?;
        }
        Ok(())
    })?;
    let mut vecs: Option<std::collections::HashMap<String, Vec<f32>>> = None;
    for t in tags {
        // Another catalog was opened meanwhile: stop.
        if state.with_lib(|l| Ok(l.id != lib_id)).unwrap_or(true) {
            break;
        }
        let description = t.description.as_deref().map(str::trim).filter(|d| !d.is_empty());
        let (mut has, mut not) = evidence.get(&t.id).cloned().unwrap_or_default();
        has.sort();
        not.sort();
        // What the classifier learns from: when it is the same, the kept one is still right.
        let analyzed = state.with_ai_store(|s| Ok(has.iter().filter(|id| s.vecs.contains_key(*id)).count()))?;
        let mut h = std::collections::hash_map::DefaultHasher::new();
        (ai::MODEL_KEY, description.map(str::to_lowercase), t.name.trim().to_lowercase(), &has, &not, analyzed).hash(&mut h);
        let key = format!("{:016x}", h.finish());
        if state.with_ai_store(|s| Ok(s.models.get(&t.id).is_some_and(|(k, _)| *k == key)))? {
            continue;
        }
        let (wn, wd) = ai::text_weights(description.is_some());
        let mut texts = Vec::new();
        if wn > 0.0 && !t.name.trim().is_empty() {
            texts.push((state.ai_text(&t.name)?, wn));
        }
        if let Some(d) = description {
            texts.push((state.ai_text(d)?, wd));
        }
        if vecs.is_none() {
            vecs = Some(state.with_ai_store(|s| Ok(s.vecs.clone()))?);
        }
        let ev = ai::TagEvidence {
            texts,
            positives: has.iter().map(|s| s.as_str()).collect(),
            negatives: not.iter().map(|s| s.as_str()).collect(),
        };
        let m = ai::fit_tag(vecs.as_ref().unwrap(), &all, &ev, ai::CLF);
        state.with_ai_store(|s| s.save_model(&t.id, &key, m))?;
        // A long first round: show what is ready now and then.
        trained += 1;
        if trained % 25 == 0 {
            let _ = app.emit("ai-tag-models", ());
        }
    }
    Ok(())
}

#[derive(Serialize)]
struct TagSuggestions {
    /// How many of the items were analyzed by the AI (0: nothing to suggest from yet).
    analyzed: usize,
    /// (tag, average chance over the analyzed items, how many of them it fits), most likely first.
    tags: Vec<(String, f32, usize)>,
}

/// The right panel: how likely each of `tags` (those with a kept classifier) fits `items`.
#[tauri::command]
async fn ai_suggest_tags(app: AppHandle, items: Vec<String>, tags: Vec<String>) -> Res<TagSuggestions> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        state.with_ai_store(|s| {
            let xs: Vec<&Vec<f32>> = items.iter().filter_map(|id| s.vecs.get(id)).collect();
            let mut out = Vec::new();
            if !xs.is_empty() {
                for t in &tags {
                    let Some((_, m)) = s.models.get(t) else { continue };
                    let cs: Vec<f32> = xs.iter().map(|x| m.chance(x)).collect();
                    let mean = cs.iter().sum::<f32>() / cs.len() as f32;
                    out.push((t.clone(), mean, cs.iter().filter(|c| **c >= 0.5).count()));
                }
                out.sort_by(|a, b| b.1.total_cmp(&a.1));
            }
            Ok(TagSuggestions { analyzed: xs.len(), tags: out })
        })
    })
    .await
    .map_err(err)?
}

#[derive(Deserialize)]
struct Change {
    x: String,
    e: String,
    f: String,
    v: Value,
}

#[tauri::command]
fn apply_changes(state: State<AppState>, changes: Vec<Change>) -> Res<()> {
    for c in &changes {
        let ok = match c.x.as_str() {
            "item" => {
                library::ITEM_FIELDS.contains(&c.f.as_str())
                    || c.f.starts_with("tag:")
                    || c.f.starts_with("folder:")
                    || c.f.starts_with("pin:")
                    || c.f.starts_with("notTag:")
            }
            "folder" => library::FOLDER_FIELDS.contains(&c.f.as_str()),
            "tag" => library::TAG_FIELDS.contains(&c.f.as_str()) && !c.e.trim().is_empty(),
            "tgroup" => library::TAG_GROUP_FIELDS.contains(&c.f.as_str()) && !c.e.trim().is_empty(),
            "pair" => c.f == "notDup" && c.e.split('|').filter(|s| !s.is_empty()).count() == 2,
            "bin" => library::BIN_FIELDS.contains(&c.f.as_str()) && !c.e.trim().is_empty(),
            "device" => c.f == "name" && !c.e.trim().is_empty(),
            _ => false,
        };
        if !ok {
            return Err(format!("Unknown field {}.{}", c.x, c.f));
        }
    }
    state.with_lib(|l| l.set_many(changes.into_iter().map(|c| (c.x, c.e, c.f, c.v)).collect()))
}

#[tauri::command]
fn create_folder(state: State<AppState>, name: String, parent: Option<String>) -> Res<FolderDto> {
    state.with_lib(|l| {
        let id = uuid::Uuid::now_v7().simple().to_string();
        let ops = vec![
            l.op("add", "folder", &id, None, Value::Null),
            l.op("set", "folder", &id, Some("name"), json!(name)),
            l.op("set", "folder", &id, Some("parent"), json!(parent)),
        ];
        l.commit(ops)?;
        Ok(FolderDto { id, name, parent, color: None, note: None, cover: None, cover_pos: None, created_at: Some(library::now_ms()) })
    })
}

async fn run_import(app: AppHandle, incoming: Vec<Incoming>, folder: Option<String>, report: ImportReport) -> Res<ImportReport> {
    tauri::async_runtime::spawn_blocking(move || importer::import_all(&app, incoming, folder, report))
        .await
        .map_err(err)
}

#[tauri::command]
async fn import_paths(app: AppHandle, paths: Vec<String>, folder_id: Option<String>) -> Res<ImportReport> {
    let mut report = ImportReport::default();
    let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    let files = importer::expand_paths(&paths, &mut report);
    let incoming = files
        .into_iter()
        .map(Incoming::path)
        .collect();
    run_import(app, incoming, folder_id, report).await
}

/// Paste: files copied in Explorer/Finder, an image copied in a browser
/// (downloading the original from its link when possible), or a link.
#[tauri::command]
async fn paste_clipboard(app: AppHandle, folder_id: Option<String>) -> Res<ImportReport> {
    let gathered = tauri::async_runtime::spawn_blocking(move || -> anyhow::Result<(Vec<Incoming>, ImportReport)> {
        let clip = clip::read()?;
        let mut report = ImportReport::default();
        if !clip.files.is_empty() {
            let files = importer::expand_paths(&clip.files, &mut report);
            let inc = files.into_iter().map(Incoming::path).collect();
            return Ok((inc, report));
        }
        for url in &clip.image_urls {
            if url.starts_with("data:") {
                if let Some(data) = clip::decode_data_url(url) {
                    if media::sniff(&data).is_some() {
                        return Ok((vec![Incoming::bytes(data, "Pasted image".into())], report));
                    }
                }
                continue;
            }
            for cand in clip::candidates(url) {
                if let Ok((data, name, modified)) = clip::download(&cand) {
                    return Ok((vec![Incoming::bytes(data, name).url(Some(cand)).created(modified, "web")], report));
                }
            }
        }
        if let Some(png) = clip.png {
            let source_url = clip.image_urls.iter().find(|u| u.starts_with("http")).cloned();
            let name = format!("Pasted {}", chrono::Local::now().format("%Y-%m-%d %H-%M-%S"));
            return Ok((vec![Incoming::bytes(png, name).url(source_url)], report));
        }
        if let Some(text) = clip.text {
            let one_link = (text.starts_with("http://") || text.starts_with("https://")) && !text.contains(char::is_whitespace);
            if let Some(id) = one_link.then(|| clip::youtube_id(&text)).flatten() {
                return Ok((vec![youtube_incoming(&id)?], report));
            }
            if !one_link {
                // Any other text: saved as a text item.
                return Ok((vec![Incoming::text(text.clone(), text_name(&text))], report));
            }
            // A link: the file it leads to (picture, video, PDF), or the page saved as a link.
            return Ok((vec![link_incoming(&text)?], report));
        }
        anyhow::bail!("Nothing to paste. Copy an image, a file or an image link first.")
    })
    .await
    .map_err(err)?
    .map_err(anyerr)?;
    run_import(app, gathered.0, folder_id, gathered.1).await
}

/// A YouTube video as an item: its thumbnail is the picture, the link is its source.
fn youtube_incoming(id: &str) -> anyhow::Result<Incoming> {
    let yt = clip::youtube(id)?;
    let name = yt.title.unwrap_or_else(|| format!("YouTube {}", yt.id));
    let mut inc = Incoming::bytes(yt.thumb, name).url(Some(format!("https://www.youtube.com/watch?v={}", yt.id)));
    inc.kind = Some("youtube");
    Ok(inc)
}

/// What a web link becomes: a YouTube video; the file it leads to (a picture, video or PDF,
/// kept as it is); or the page itself, saved as a link item with its title, description and
/// picture. A page that can't be reached is still saved (the user can try again later).
fn link_incoming(url: &str) -> anyhow::Result<Incoming> {
    let url = url.trim();
    let parsed = url::Url::parse(url).map_err(|_| anyhow::anyhow!("That is not a web link"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        anyhow::bail!("Only web links (http or https) can be saved");
    }
    if let Some(id) = clip::youtube_id(url) {
        return youtube_incoming(&id);
    }
    // Better versions of known image links first (Pinterest originals, Twitter "orig").
    let cands = clip::candidates(url);
    for cand in &cands[..cands.len() - 1] {
        if let Ok((data, name, modified)) = clip::download(cand) {
            return Ok(Incoming::bytes(data, name).url(Some(cand.clone())).created(modified, "web"));
        }
    }
    let host = host_of(url);
    match clip::fetch(url) {
        Ok(clip::Fetched::File { data, name, modified }) => {
            Ok(Incoming::bytes(data, name).url(Some(url.to_string())).created(modified, "web"))
        }
        Ok(clip::Fetched::Page { html, url: final_url }) => {
            let (title, pic, extra) = page_details(&html, &final_url, &host);
            Ok(Incoming::link(url, title, pic, extra))
        }
        Err(e) => {
            eprintln!("link {url}: {e:#}");
            let extra = json!({ "site": host, "linkError": format!("{e:#}"), "fetchedAt": library::now_ms() });
            Ok(Incoming::link(url, host.clone(), None, extra))
        }
    }
}

/// "www.example.com" → "example.com".
fn host_of(url: &str) -> String {
    url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .unwrap_or_else(|| url.to_string())
}

/// A page's title, its picture (bytes, when it has one Collector can read) and the fields a link
/// keeps in its media record: site, description, icon (a small PNG), title, when it was read.
fn page_details(html: &str, page_url: &str, host: &str) -> (String, Option<Vec<u8>>, Value) {
    let info = clip::page_info(html, page_url);
    let pic = info.image.as_deref().and_then(|u| clip::download(u).ok()).map(|(b, _, _)| b).filter(|b| {
        media::sniff(b).is_some_and(media::is_decodable)
    });
    let icon = info.icon.as_deref().and_then(clip::icon_data_url);
    let title = info.title.clone().unwrap_or_else(|| host.to_string());
    let extra = json!({
        "site": info.site.unwrap_or_else(|| host.to_string()),
        "desc": info.description,
        "icon": icon,
        "title": title,
        "linkError": null,
        "fetchedAt": library::now_ms(),
    });
    (title, pic, extra)
}

/// Fields of a link's media record that belong to the page, not to its picture.
const LINK_FIELDS: &[&str] = &["site", "desc", "icon", "title", "linkError", "fetchedAt", "customPic"];

/// A link's media record with a new picture (or none): the page's fields are kept.
fn link_media(dir: &Path, pic: Option<&[u8]>, old: &Value) -> anyhow::Result<Value> {
    let mut m = match pic {
        Some(b) => media::analyze_bytes(b, dir)?,
        None => {
            for n in ["thumb.jpg", "thumb.png"] {
                let _ = std::fs::remove_file(dir.join(n));
            }
            json!({ "w": 0, "h": 0, "thumb": null })
        }
    };
    for k in LINK_FIELDS {
        if let Some(v) = old.get(*k) {
            m[*k] = v.clone();
        }
    }
    Ok(m)
}

/// A web link saved as an item (typed in "Add Link…", pasted, or dropped).
#[tauri::command]
async fn add_link(app: AppHandle, url: String, folder_id: Option<String>) -> Res<ImportReport> {
    let inc = tauri::async_runtime::spawn_blocking(move || link_incoming(&url))
        .await
        .map_err(err)?
        .map_err(anyerr)?;
    run_import(app, vec![inc], folder_id, ImportReport::default()).await
}

/// Read a link's page again: title, description, picture, icon. A name the user gave the item is
/// kept; one that was the page's old title follows the page. A picture the user chose is kept.
#[tauri::command]
async fn refresh_link(app: AppHandle, id: String) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        let state = app.state::<AppState>();
        let (name, url, old, dir) = state.with_lib(|l| {
            let (n, u, m) = l.link_of(&id)?.ok_or_else(|| anyhow::anyhow!("That item is not a link"))?;
            Ok((n, u, m, l.item_dir(&id)))
        })?;
        let url = url.ok_or("This link has no address")?;
        let host = host_of(&url);
        let fetched = clip::fetch(&url);
        let (media, new_name) = match fetched {
            Ok(clip::Fetched::Page { html, url: final_url }) => {
                let (title, pic, extra) = page_details(&html, &final_url, &host);
                let custom = old["customPic"].as_bool().unwrap_or(false);
                let mut m = if custom {
                    old.clone()
                } else {
                    link_media(&dir, pic.as_deref(), &Value::Null).map_err(anyerr)?
                };
                media::merge_fields(&mut m, extra);
                if custom {
                    m["customPic"] = json!(true);
                }
                let follows = old["title"].as_str().map_or(name == host, |t| t == name) || name.trim().is_empty();
                (m, follows.then_some(title))
            }
            Ok(clip::Fetched::File { .. }) => {
                return Err("This link now leads to a file, not a page. Add it again to keep the file.".into());
            }
            Err(e) => {
                let mut m = old.clone();
                if !m.is_object() {
                    m = json!({ "w": 0, "h": 0, "thumb": null });
                }
                m["linkError"] = json!(format!("{e:#}"));
                m["fetchedAt"] = json!(library::now_ms());
                state.with_lib(|l| {
                    let op = l.op("set", "item", &id, Some("media"), m);
                    l.commit(vec![op])
                })?;
                return Err(format!("Could not reach the page: {e:#}"));
            }
        };
        state.with_lib(|l| {
            let mut ops = vec![l.op("set", "item", &id, Some("media"), media)];
            if let Some(n) = new_name {
                ops.push(l.op("set", "item", &id, Some("name"), json!(n)));
            }
            l.commit(ops)
        })
    })
    .await
    .map_err(err)?
}

/// Give a link another picture: a file chosen by the user, a picture as base64 (pasted), or
/// none (the link becomes a card).
#[tauri::command]
async fn set_link_picture(app: AppHandle, id: String, path: Option<String>, data: Option<String>) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        let state = app.state::<AppState>();
        let (old, dir) = state.with_lib(|l| {
            let (_, _, m) = l.link_of(&id)?.ok_or_else(|| anyhow::anyhow!("That item is not a link"))?;
            Ok((m, l.item_dir(&id)))
        })?;
        let bytes = match (path, data) {
            (Some(p), _) => Some(std::fs::read(&p).map_err(err)?),
            (None, Some(b64)) => Some(base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?),
            (None, None) => None,
        };
        if let Some(b) = &bytes {
            if !media::sniff(b).is_some_and(media::is_decodable) {
                return Err("Collector can't read that picture. Use a JPEG, PNG, GIF, WebP, BMP or TIFF.".into());
            }
        }
        let mut m = link_media(&dir, bytes.as_deref(), &old).map_err(anyerr)?;
        m["customPic"] = json!(bytes.is_some());
        state.with_lib(|l| {
            let op = l.op("set", "item", &id, Some("media"), m);
            l.commit(vec![op])
        })
    })
    .await
    .map_err(err)?
}

/// PDFs whose text this computer still has to read (the webview reads it with pdf.js).
#[tauri::command]
fn pending_doc_text(state: State<AppState>) -> Res<Vec<(String, String)>> {
    state.with_lib(|l| l.pending_doc_text())
}

#[tauri::command]
fn set_doc_text(state: State<AppState>, id: String, text: String) -> Res<()> {
    state.with_lib(|l| l.set_doc_text(&id, &text))
}

/// Open an item's file in the app the system uses for it (a PDF in the PDF reader…).
#[tauri::command]
fn open_item(app: AppHandle, state: State<AppState>, id: String) -> Res<()> {
    let path = state.with_lib(|l| l.original_path(&id))?;
    app.opener().open_path(path.to_string_lossy().to_string(), None::<&str>).map_err(err)
}

/// A text item's name: its first line, shortened.
fn text_name(text: &str) -> String {
    let first = text.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("Text");
    let mut name: String = first.chars().take(60).collect();
    if first.chars().count() > 60 {
        name = format!("{}…", name.trim_end());
    }
    name
}

/// A text typed or dropped in the app, saved as an item.
#[tauri::command]
async fn add_text(app: AppHandle, text: String, folder_id: Option<String>) -> Res<ImportReport> {
    let text = text.trim().to_string();
    // An empty one is a new text, written in the single view.
    let name = text_name(&text);
    run_import(app, vec![Incoming::text(text, name)], folder_id, ImportReport::default()).await
}

/// A YouTube link (dropped, or typed) saved as an item.
#[tauri::command]
async fn add_youtube(app: AppHandle, url: String, folder_id: Option<String>) -> Res<ImportReport> {
    let id = clip::youtube_id(&url).ok_or("That is not a YouTube video link")?;
    let inc = tauri::async_runtime::spawn_blocking(move || youtube_incoming(&id))
        .await
        .map_err(err)?
        .map_err(anyerr)?;
    run_import(app, vec![inc], folder_id, ImportReport::default()).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchResult {
    /// The search could not be sent: the picture was copied and the site opened, to paste it there.
    pasted: bool,
}

/// Search by image: opens the results for the item's picture in the browser.
#[tauri::command]
async fn search_image(app: AppHandle, id: String, engine: String) -> Res<SearchResult> {
    let (orig, dir) = app.state::<AppState>().with_lib(|l| Ok((l.original_path(&id)?, l.item_dir(&id))))?;
    let engine2 = engine.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || -> anyhow::Result<(Option<String>, Vec<u8>)> {
        // Videos, and pictures Rust cannot read: their preview.
        let ext = orig.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        let path = if media::is_decodable(&ext) {
            orig
        } else {
            ["thumb.jpg", "thumb.png"].iter().map(|n| dir.join(n)).find(|p| p.exists()).ok_or_else(|| anyhow::anyhow!("This item has no picture to search with"))?
        };
        let jpeg = search::search_jpeg(&path)?;
        if engine2 == "google" {
            // Google: the browser uploads it (see browser_upload_page).
            let page = search::browser_upload_page(&jpeg)?;
            return Ok((Some(page.to_string_lossy().to_string()), jpeg));
        }
        match search::upload(&engine2, &jpeg) {
            Ok(url) => Ok((Some(url), jpeg)),
            Err(e) => {
                eprintln!("search by image ({engine2}) failed: {e:#}");
                Ok((None, jpeg))
            }
        }
    })
    .await
    .map_err(err)?
    .map_err(anyerr)?;
    match outcome {
        (Some(url), _) if url.starts_with("https://") => {
            app.opener().open_url(url, None::<&str>).map_err(err)?;
            Ok(SearchResult { pasted: false })
        }
        (Some(page), _) => {
            app.opener().open_path(page, None::<&str>).map_err(err)?;
            Ok(SearchResult { pasted: false })
        }
        (None, jpeg) => {
            let png = {
                let img = image::load_from_memory(&jpeg).map_err(err)?;
                let mut out = Vec::new();
                img.write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).map_err(err)?;
                out
            };
            clip::copy_image_png(&png).map_err(anyerr)?;
            app.opener().open_url(search::engine_home(&engine), None::<&str>).map_err(err)?;
            Ok(SearchResult { pasted: true })
        }
    }
}

/// Download an image or video from a link (an image dragged in from a browser).
/// `urls` are tried in order; the first one that gives an image or video wins.
#[tauri::command]
async fn import_urls(app: AppHandle, urls: Vec<String>, page_url: Option<String>, folder_id: Option<String>) -> Res<ImportReport> {
    let inc = tauri::async_runtime::spawn_blocking(move || -> anyhow::Result<Incoming> {
        let mut last = anyhow::anyhow!("No image link found");
        for url in &urls {
            if url.starts_with("data:") {
                if let Some(data) = clip::decode_data_url(url) {
                    if media::sniff(&data).is_some() {
                        return Ok(Incoming::bytes(data, "Dropped image".into()).url(page_url.clone()));
                    }
                }
                continue;
            }
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                continue;
            }
            for cand in clip::candidates(url) {
                match clip::download(&cand) {
                    Ok((data, name, modified)) => {
                        return Ok(Incoming::bytes(data, name).url(Some(cand)).created(modified, "web"));
                    }
                    Err(e) => last = e,
                }
            }
        }
        Err(last)
    })
    .await
    .map_err(err)?
    .map_err(anyerr)?;
    run_import(app, vec![inc], folder_id, ImportReport::default()).await
}

fn upload_path(state: &AppState, token: &str) -> Res<PathBuf> {
    if token.len() != 32 || !token.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Bad upload".into());
    }
    std::fs::create_dir_all(&state.uploads_dir).map_err(err)?;
    Ok(state.uploads_dir.join(format!("{token}.upload")))
}

/// Files dropped from other apps arrive as bytes, in chunks, into a temporary
/// file; `upload_finish` then imports it like any other file.
#[tauri::command]
fn upload_begin(state: State<AppState>) -> Res<String> {
    let token = uuid::Uuid::new_v4().simple().to_string();
    std::fs::write(upload_path(&state, &token)?, b"").map_err(err)?;
    Ok(token)
}

#[tauri::command]
fn upload_chunk(state: State<AppState>, request: tauri::ipc::Request<'_>) -> Res<()> {
    use std::io::Write;
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Expected raw bytes".into());
    };
    let token = request
        .headers()
        .get("x-token")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing upload token")?;
    let path = upload_path(&state, token)?;
    let mut f = std::fs::OpenOptions::new().append(true).open(&path).map_err(err)?;
    f.write_all(data).map_err(err)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadMeta {
    token: String,
    name: String,
    modified: Option<i64>,
    created_from: Option<String>,
    source_url: Option<String>,
    folders: Option<Vec<String>>,
}

#[tauri::command]
async fn upload_finish(app: AppHandle, files: Vec<UploadMeta>, folder_id: Option<String>) -> Res<ImportReport> {
    let state = app.state::<AppState>();
    let mut report = ImportReport::default();
    let mut incoming = Vec::new();
    for f in files {
        let temp = upload_path(&state, &f.token)?;
        let lower = f.name.to_ascii_lowercase(); // ASCII only: byte offsets must match `f.name`
        let (stem, ext) = lower
            .rsplit_once('.')
            .map(|(_, e)| (f.name[..f.name.len() - e.len() - 1].to_string(), e.to_string()))
            .unwrap_or((f.name.clone(), String::new()));
        let ext = if media::is_supported(&ext) { ext } else { "bin".into() };
        let path = state.uploads_dir.join(format!("{}.{ext}", f.token));
        std::fs::rename(&temp, &path).map_err(err)?;
        if ext == "bin" {
            let mut head = [0u8; 64];
            let n = std::io::Read::read(&mut std::fs::File::open(&path).map_err(err)?, &mut head).unwrap_or(0);
            if media::sniff(&head[..n]).is_none() {
                let _ = std::fs::remove_file(&path);
                report.unsupported += 1;
                continue;
            }
        }
        let from = f.created_from.unwrap_or_else(|| "file".into());
        let mut inc = Incoming::path(path).url(f.source_url).created(f.modified, &from);
        inc.name = Some(stem);
        inc.temp = true;
        inc.folders = f.folders.unwrap_or_default();
        incoming.push(inc);
    }
    run_import(app.clone(), incoming, folder_id, report).await
}

#[tauri::command]
async fn export_zip(app: AppHandle, ids: Vec<String>, dest: String) -> Res<usize> {
    let files = app.state::<AppState>().with_lib(|l| l.export_list(&ids))?;
    tauri::async_runtime::spawn_blocking(move || export::write_zip(&app, files, Path::new(&dest)))
        .await
        .map_err(err)?
        .map_err(anyerr)
}

#[tauri::command]
fn pending_media(state: State<AppState>) -> Res<Vec<(String, String)>> {
    state.with_lib(|l| l.pending_media())
}

/// Preview made by the webview for formats Rust cannot decode (video, AVIF, HEIC, SVG).
#[tauri::command]
async fn set_client_media(
    app: AppHandle,
    id: String,
    thumb: Option<String>,
    colors: Option<String>,
    width: u32,
    height: u32,
    duration: Option<f64>,
    extra: Option<Value>,
) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        let state = app.state::<AppState>();
        let dir = state.with_lib(|l| Ok(l.item_dir(&id)))?;
        let media = match thumb {
            Some(b64) => {
                let b64d = base64::engine::general_purpose::STANDARD;
                let bytes = b64d.decode(b64).map_err(err)?;
                let strip = colors.and_then(|c| b64d.decode(c).ok());
                media::analyze_client_thumb(&bytes, strip.as_deref(), width, height, duration, &dir).map_err(anyerr)?
            }
            None => json!({ "w": width, "h": height, "dur": duration, "thumb": null, "error": true }),
        };
        // Facts only the webview can read, such as a PDF's pages, title and author.
        let mut media = media;
        if let Some(x) = extra.filter(|x| x.is_object()) {
            media::merge_fields(&mut media, x);
        }
        state.with_lib(|l| {
            let op = l.op("set", "item", &id, Some("media"), media);
            l.commit(vec![op])
        })
    })
    .await
    .map_err(err)?
}

/// Analyze again, from their thumbnails, the colors of items analyzed by an older version, a
/// batch at a time: the catalog is locked only to list a batch and to save it, never while
/// images are read. The new values go into the log, so other computers get them without
/// redoing the work. Returns how many items were updated.
#[tauri::command]
async fn refresh_colors(app: AppHandle) -> Res<usize> {
    tauri::async_runtime::spawn_blocking(move || -> Res<usize> {
        let state = app.state::<AppState>();
        let lib_id = state.with_lib(|l| Ok(l.id.clone()))?;
        let mut done = 0;
        // Items whose thumbnail could not be read: skipped until the next start.
        let mut failed: std::collections::HashSet<String> = Default::default();
        loop {
            let batch = state.with_lib(|l| {
                if l.id != lib_id {
                    return Ok(None);
                }
                Ok(Some(l.stale_colors(failed.len() + 40)?))
            })?;
            let Some(batch) = batch else { break };
            let batch: Vec<_> = batch.into_iter().filter(|(id, _)| !failed.contains(id)).collect();
            if batch.is_empty() {
                break;
            }
            let failed_before = failed.len();
            let mut fresh = Vec::new();
            for (id, m) in batch {
                let dir = state.with_lib(|l| Ok(l.item_dir(&id)))?;
                let thumb = dir.join(format!("thumb.{}", m["thumb"].as_str().unwrap_or("jpg")));
                match media::reanalyze_colors(&thumb, &m) {
                    Ok(v) => fresh.push((id, m, v)),
                    Err(_) => {
                        failed.insert(id);
                    }
                }
            }
            let n = state.with_lib(|l| {
                if l.id != lib_id {
                    return Ok(0);
                }
                let mut ops = Vec::new();
                for (id, before, after) in fresh {
                    // Changed meanwhile (replaced with a larger file, say): leave it to the next round.
                    if l.media_of(&id)?.as_ref() != Some(&before) {
                        continue;
                    }
                    ops.push(l.op("set", "item", &id, Some("media"), after));
                }
                let n = ops.len();
                l.commit(ops)?;
                Ok(n)
            })?;
            done += n;
            if n == 0 && failed.len() == failed_before {
                // Nothing could be saved (all changed meanwhile, or another catalog is open):
                // the rest waits for the next start.
                break;
            }
            let _ = app.emit("colors-progress", done);
        }
        Ok(done)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
async fn copy_image(app: AppHandle, id: String) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        let path = app.state::<AppState>().with_lib(|l| l.original_path(&id))?;
        let img = media::decode_file(&path).map_err(anyerr)?;
        let mut png = Vec::new();
        img.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).map_err(err)?;
        clip::copy_image_png(&png).map_err(anyerr)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn copy_png(png_b64: String) -> Res<()> {
    let png = base64::engine::general_purpose::STANDARD.decode(png_b64).map_err(err)?;
    clip::copy_image_png(&png).map_err(anyerr)
}

/// Writes the small picture shown under the cursor while dragging items out of the app.
/// The plugin wants a file path; a fresh name each time, so macOS never reuses an old picture.
/// Marks a PNG as drawn at `scale`× (a pHYs chunk of 72 × scale dpi), so macOS shows it at its
/// size in points instead of one point per pixel (twice too big on a Retina screen).
fn png_with_scale(png: Vec<u8>, scale: u32) -> Vec<u8> {
    // Signature (8) + IHDR chunk (4 length + 4 type + 13 data + 4 crc).
    const AFTER_IHDR: usize = 33;
    if png.len() < AFTER_IHDR || &png[12..16] != b"IHDR" {
        return png;
    }
    fn crc32(bytes: &[u8]) -> u32 {
        let mut c = 0xFFFF_FFFFu32;
        for &b in bytes {
            c ^= b as u32;
            for _ in 0..8 {
                c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
            }
        }
        !c
    }
    // Pixels per metre: 72 dpi ≈ 2835.
    let ppm = (2835 * scale).to_be_bytes();
    let mut body = Vec::with_capacity(13);
    body.extend_from_slice(b"pHYs");
    body.extend_from_slice(&ppm);
    body.extend_from_slice(&ppm);
    body.push(1); // unit: metre
    let mut out = Vec::with_capacity(png.len() + 21);
    out.extend_from_slice(&png[..AFTER_IHDR]);
    out.extend_from_slice(&9u32.to_be_bytes());
    out.extend_from_slice(&body);
    out.extend_from_slice(&crc32(&body).to_be_bytes());
    out.extend_from_slice(&png[AFTER_IHDR..]);
    out
}

#[tauri::command]
fn save_drag_icon(state: State<AppState>, png_b64: String, scale: Option<u32>) -> Res<String> {
    let mut png = base64::engine::general_purpose::STANDARD.decode(png_b64).map_err(err)?;
    if let Some(s) = scale.filter(|s| *s > 1) {
        png = png_with_scale(png, s);
    }
    let dir = state.uploads_dir.with_file_name("drag-icons");
    if let Ok(old) = std::fs::read_dir(&dir) {
        for f in old.flatten() {
            let _ = std::fs::remove_file(f.path());
        }
    }
    std::fs::create_dir_all(&dir).map_err(err)?;
    let path = dir.join(format!("{}.png", uuid::Uuid::new_v4().simple()));
    std::fs::write(&path, png).map_err(err)?;
    Ok(path.to_string_lossy().to_string())
}

/// Copies of the items' files under their own names ("Sunset.jpg", not "original.jpg"), for
/// dragging them out of the app or copying them to the clipboard. Each copy is in a folder of its
/// own, so two items with the same name don't overwrite each other. They are real copies (not
/// links), so editing a dragged-out file can never change the original in the catalog; on macOS
/// the copy is a clone, which takes no time or space.
fn named_copies(state: &AppState, ids: &[String]) -> Res<Vec<String>> {
    let list = state.with_lib(|l| l.export_list(ids))?;
    let base = state.uploads_dir.with_file_name("named-files");
    // Copies from earlier drags: keep the last hour's (a drop may still be copying from them).
    if let Ok(old) = std::fs::read_dir(&base) {
        let hour = Duration::from_secs(3600);
        for d in old.flatten() {
            let stale = d.metadata().and_then(|m| m.modified()).map(|t| t.elapsed().unwrap_or_default() > hour).unwrap_or(true);
            if stale {
                let _ = std::fs::remove_dir_all(d.path());
            }
        }
    }
    let batch = base.join(uuid::Uuid::new_v4().simple().to_string());
    let mut out = Vec::new();
    for (i, (src, name)) in list.into_iter().enumerate() {
        let clean: String = name
            .chars()
            .map(|c| if ['<', '>', ':', '"', '/', '\\', '|', '?', '*'].contains(&c) || c.is_control() { '_' } else { c })
            .collect();
        let clean = clean.trim().trim_end_matches('.').to_string();
        let dir = batch.join(i.to_string());
        std::fs::create_dir_all(&dir).map_err(err)?;
        let dest = dir.join(if clean.is_empty() { format!("item-{i}") } else { clean });
        std::fs::copy(&src, &dest).map_err(|e| format!("Could not prepare {}: {e}", src.display()))?;
        out.push(dest.to_string_lossy().to_string());
    }
    Ok(out)
}

#[tauri::command]
async fn drag_paths(app: AppHandle, ids: Vec<String>) -> Res<Vec<String>> {
    // Copying many big originals takes a while: off the main thread, so the window keeps
    // drawing meanwhile (a plain command would freeze it until every copy is done).
    tauri::async_runtime::spawn_blocking(move || named_copies(&app.state::<AppState>(), &ids))
        .await
        .map_err(err)?
}

#[tauri::command]
fn copy_files(state: State<AppState>, ids: Vec<String>) -> Res<()> {
    let paths = named_copies(&state, &ids)?;
    clip::copy_files(paths).map_err(anyerr)
}

#[tauri::command]
fn reveal_item(app: AppHandle, state: State<AppState>, id: String) -> Res<()> {
    let path = state.with_lib(|l| l.original_path(&id))?;
    app.opener().reveal_item_in_dir(path).map_err(err)
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Res<()> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Only web links can be opened".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(err)
}

#[tauri::command]
fn empty_trash(state: State<AppState>) -> Res<usize> {
    state.with_lib(|l| {
        let ids = l.trashed_ids()?;
        l.purge(&ids)?;
        Ok(ids.len())
    })
}

#[tauri::command]
fn purge_items(state: State<AppState>, ids: Vec<String>) -> Res<()> {
    state.with_lib(|l| l.purge(&ids))
}

/// Groups of items that are probably the same picture (see `dups`), at a sensitivity of
/// "strict", "normal" or "loose". Pairs the user marked as not duplicates are never grouped.
/// The first search on a computer reads every thumbnail once to make the items' prints; they
/// are kept in the local index, so later searches only read new items'.
#[tauri::command]
async fn find_similar(app: AppHandle, level: Option<String>) -> Res<Vec<Vec<String>>> {
    tauri::async_runtime::spawn_blocking(move || -> Res<Vec<Vec<String>>> {
        let state = app.state::<AppState>();
        let (lib_id, items, not_dup, mut known) =
            state.with_lib(|l| Ok((l.id.clone(), l.dup_candidates()?, l.not_dup_pairs()?, l.dup_prints()?)))?;
        let not_dup: std::collections::HashSet<String> = not_dup.into_iter().collect();
        let mut prints = std::collections::HashMap::new();
        let mut fresh: Vec<(String, String, dups::Print)> = Vec::new();
        // New prints are saved every 100, so a first search over a large catalog keeps its work
        // if the app closes halfway (the catalog is locked only for each save).
        let save = |fresh: &mut Vec<(String, String, dups::Print)>, prints: &mut std::collections::HashMap<String, dups::Print>| -> Res<()> {
            let rows: Vec<_> = fresh.iter().map(|(id, key, p)| (id.clone(), key.clone(), p)).collect();
            state.with_lib(|l| if l.id == lib_id { l.save_dup_prints(&rows) } else { Ok(()) })?;
            for (id, _, p) in fresh.drain(..) {
                prints.insert(id, p);
            }
            Ok(())
        };
        for c in &items {
            match known.remove(&c.id) {
                Some((key, p)) if key == c.key => {
                    prints.insert(c.id.clone(), p);
                }
                _ => {
                    if let Some(p) = c.thumb.as_ref().and_then(dups::make_print) {
                        fresh.push((c.id.clone(), c.key.clone(), p));
                        if fresh.len() >= 100 {
                            save(&mut fresh, &mut prints)?;
                        }
                    }
                }
            }
        }
        if !fresh.is_empty() {
            save(&mut fresh, &mut prints)?;
        }
        // With the local AI installed, its embeddings find copies the prints miss (zoomed,
        // cropped top and bottom, regraded). Pictures it hasn't analyzed yet are just left to the prints.
        let level = dups::Level::named(level.as_deref().unwrap_or("normal"));
        let vecs = if ai::installed(&state.model_dir()) { state.with_ai_store(|s| Ok(s.vecs.clone())).ok() } else { None };
        Ok(dups::find(items, &prints, &not_dup, vecs.as_ref(), level))
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn sync_now(state: State<AppState>) -> Res<bool> {
    state.with_lib(|l| l.ingest())
}

// ----- app -------------------------------------------------------------------

/// Appends every panic (message, place in the code, thread) to a log file, so a crash
/// on a user's machine can be traced. The default hook still prints to stderr.
fn install_panic_log(path: PathBuf) {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        use std::io::Write;
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
            let thread = std::thread::current();
            let _ = writeln!(
                f,
                "{} v{} [{}] {info}",
                chrono::Local::now().format("%Y-%m-%d %H:%M:%S"),
                env!("CARGO_PKG_VERSION"),
                thread.name().unwrap_or("?"),
            );
        }
        default(info);
    }));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            if let Ok(dir) = app.path().app_log_dir() {
                install_panic_log(dir.join("panics.log"));
            }
            let config_path = app.path().app_config_dir()?.join("config.json");
            let index_dir = app.path().app_data_dir()?.join("index");
            let uploads_dir = app.path().app_cache_dir()?.join("uploads");
            // Leftovers from an interrupted drop.
            let _ = std::fs::remove_dir_all(&uploads_dir);
            let mut config = load_config(&config_path);
            if config.device_id.is_empty() {
                config.device_id = uuid::Uuid::new_v4().simple().to_string()[..12].to_string();
            }
            let last = config.library_path.clone();
            let state = AppState {
                lib: Mutex::new(None),
                config: Mutex::new(config),
                config_path,
                index_dir,
                uploads_dir,
                models_dir: app.path().app_local_data_dir()?.join("models"),
                ai_model: Mutex::new(None),
                ai_store: Mutex::new(None),
                ai_download: Mutex::new(None),
                ai_cancel: std::sync::atomic::AtomicBool::new(false),
                ai_indexing: std::sync::atomic::AtomicBool::new(false),
                ai_train_pending: Mutex::new(None),
                ai_training: std::sync::atomic::AtomicBool::new(false),
            };
            state.save_config();
            app.manage(state);

            let handle = app.handle().clone();
            if let Some(p) = last {
                let st = handle.state::<AppState>();
                if Path::new(&p).exists() {
                    if let Err(e) = open_at(&handle, &st, Path::new(&p)) {
                        eprintln!("could not reopen library: {e}");
                    }
                }
            }

            // Pick up changes synced from other computers.
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(4));
                let st = handle.state::<AppState>();
                // A panic here must not end the loop: sync would silently stop for the session.
                let changed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    let mut g = st.lib.lock().unwrap_or_else(|e| e.into_inner());
                    match g.as_mut() {
                        Some(l) => l.ingest().unwrap_or_else(|e| {
                            eprintln!("sync error: {e:#}");
                            false
                        }),
                        None => false,
                    }
                }))
                .unwrap_or(false);
                if changed {
                    let _ = handle.emit("library-changed", ());
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            create_library,
            open_library,
            recent_libraries,
            forget_recent,
            close_library,
            reveal_library,
            rename_library,
            catalog_stats,
            check_offline,
            get_items,
            get_folders,
            get_tags,
            get_tag_groups,
            get_bins,
            drag_paths,
            apply_changes,
            create_folder,
            import_paths,
            paste_clipboard,
            add_text,
            add_youtube,
            add_link,
            refresh_link,
            set_link_picture,
            pending_doc_text,
            set_doc_text,
            open_item,
            search_image,
            import_urls,
            upload_begin,
            upload_chunk,
            upload_finish,
            export_zip,
            pending_media,
            set_client_media,
            refresh_colors,
            copy_image,
            copy_png,
            save_drag_icon,
            copy_files,
            reveal_item,
            open_url,
            empty_trash,
            purge_items,
            find_similar,
            sync_now,
            ai_status,
            ai_install,
            ai_cancel_install,
            ai_index,
            ai_rank_tag,
            ai_search,
            ai_train_tags,
            ai_suggest_tags,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Collector");
}
