//! Bringing files into the library. Originals are copied byte for byte.

use crate::{AppState, media};
use anyhow::{Context, Result, anyhow};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

pub enum Source {
    Path(PathBuf),
    Bytes { data: Vec<u8>, name: String },
}

pub struct Incoming {
    pub source: Source,
    pub source_url: Option<String>,
    /// Name to use instead of the file's own.
    pub name: Option<String>,
    /// Creation time known from outside the file, and where it came from
    /// ("web" for a download's Last-Modified, "file", "frame"…).
    pub created: Option<(i64, String)>,
    /// Extra folders to put the item in.
    pub folders: Vec<String>,
    /// The source is a temporary file that should be deleted afterwards.
    pub temp: bool,
    /// Not a media file: "text" (a note saved from the clipboard; the bytes are its text) or
    /// "youtube" (a video link; the bytes are the video's thumbnail).
    pub kind: Option<&'static str>,
    /// A text item's text.
    pub text: Option<String>,
    /// A link's picture (the page's og:image), made into the item's thumbnail.
    pub thumb: Option<Vec<u8>>,
    /// Fields added to the item's media record (a link's site, description, icon…).
    pub extra: Option<Value>,
}

impl Incoming {
    pub fn path(p: PathBuf) -> Self {
        Incoming {
            source: Source::Path(p),
            source_url: None,
            name: None,
            created: None,
            folders: Vec::new(),
            temp: false,
            kind: None,
            text: None,
            thumb: None,
            extra: None,
        }
    }
    pub fn bytes(data: Vec<u8>, name: String) -> Self {
        Incoming {
            source: Source::Bytes { data, name },
            source_url: None,
            name: None,
            created: None,
            folders: Vec::new(),
            temp: false,
            kind: None,
            text: None,
            thumb: None,
            extra: None,
        }
    }
    /// A web page saved as a link item. Its original is an Internet shortcut (a tiny text file
    /// any system opens in the browser); the same address always gives the same file, so a link
    /// saved twice is found like any other duplicate.
    pub fn link(url: &str, title: String, thumb: Option<Vec<u8>>, extra: Value) -> Self {
        let mut inc = Incoming::bytes(shortcut(url).into_bytes(), title).url(Some(url.to_string()));
        inc.kind = Some("link");
        inc.thumb = thumb;
        inc.extra = Some(extra);
        inc
    }
    /// A text saved as an item of its own.
    pub fn text(text: String, name: String) -> Self {
        let mut inc = Incoming::bytes(text.clone().into_bytes(), name);
        inc.kind = Some("text");
        inc.text = Some(text);
        inc
    }
    pub fn url(mut self, url: Option<String>) -> Self {
        self.source_url = url;
        self
    }
    pub fn created(mut self, t: Option<i64>, from: &str) -> Self {
        self.created = t.map(|t| (t, from.to_string()));
        self
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dup {
    pub name: String,
    pub existing_id: String,
    pub in_trash: bool,
}

#[derive(Serialize)]
pub struct Failed {
    pub name: String,
    pub error: String,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub imported: Vec<String>,
    /// Files identical to an item already in the library. They are imported anyway
    /// (the user decides in Possible Duplicates); this only lets the app say so.
    pub duplicates: Vec<Dup>,
    pub failed: Vec<Failed>,
    pub needs_client: Vec<String>,
    pub unsupported: usize,
}

/// The contents of a Windows Internet shortcut (.url) for a link.
pub fn shortcut(url: &str) -> String {
    format!("[InternetShortcut]\r\nURL={url}\r\n")
}

fn ext_of(p: &Path) -> String {
    p.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase()
}

/// Expand folders into the supported files they contain.
pub fn expand_paths(paths: &[PathBuf], report: &mut ImportReport) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for p in paths {
        if p.is_dir() {
            for entry in walkdir::WalkDir::new(p).into_iter().flatten() {
                let ep = entry.path();
                let hidden = ep
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with('.'))
                    .unwrap_or(false);
                if entry.file_type().is_file() && !hidden {
                    if media::is_supported(&ext_of(ep)) {
                        out.push(ep.to_path_buf());
                    } else {
                        report.unsupported += 1;
                    }
                }
            }
        } else if media::is_supported(&ext_of(p)) {
            out.push(p.clone());
        } else {
            report.unsupported += 1;
        }
    }
    out
}

fn hash_file(p: &Path) -> Result<(String, u64)> {
    let mut f = File::open(p)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    let mut size = 0u64;
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        size += n as u64;
        h.update(&buf[..n]);
    }
    Ok((hex::encode(h.finalize()), size))
}

#[derive(Serialize, Clone)]
struct Progress {
    done: usize,
    total: usize,
}

pub fn import_all(app: &AppHandle, incoming: Vec<Incoming>, folder: Option<String>, mut report: ImportReport) -> ImportReport {
    let total = incoming.len();
    // Everything brought in by this one import shares a batch id (see "Import Batches" in the left panel).
    let batch = uuid::Uuid::now_v7().simple().to_string();
    for (i, inc) in incoming.into_iter().enumerate() {
        let name = match (&inc.name, &inc.source) {
            (Some(n), _) => n.clone(),
            (None, Source::Path(p)) => p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
            (None, Source::Bytes { name, .. }) => name.clone(),
        };
        let temp = match (&inc.source, inc.temp) {
            (Source::Path(p), true) => Some(p.clone()),
            _ => None,
        };
        if let Err(e) = import_one(app, inc, folder.as_deref(), &batch, &mut report) {
            report.failed.push(Failed { name, error: format!("{e:#}") });
        }
        if let Some(t) = temp {
            let _ = fs::remove_file(t);
        }
        let _ = app.emit("import-progress", Progress { done: i + 1, total });
    }
    report
}

fn import_one(app: &AppHandle, inc: Incoming, folder: Option<&str>, batch: &str, report: &mut ImportReport) -> Result<()> {
    let state = app.state::<AppState>();

    let (ext, name, size, hash, mtime) = match &inc.source {
        Source::Path(p) => {
            let mut ext = ext_of(p);
            if !media::is_supported(&ext) {
                let mut head = vec![0u8; 64];
                let n = File::open(p).and_then(|mut f| f.read(&mut head)).unwrap_or(0);
                head.truncate(n);
                ext = media::sniff(&head).ok_or_else(|| anyhow!("Unknown file type"))?.to_string();
            }
            if ext == "jpeg" || ext == "jfif" {
                ext = "jpg".into();
            }
            let name = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "Untitled".into());
            let (hash, size) = hash_file(p).with_context(|| format!("reading {}", p.display()))?;
            let mtime = fs::metadata(p)
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64);
            (ext, name, size, hash, mtime)
        }
        Source::Bytes { data, name } => {
            let ext = if inc.kind == Some("text") {
                "txt".to_string()
            } else if inc.kind == Some("link") {
                "url".to_string()
            } else {
                media::sniff(data).ok_or_else(|| anyhow!("Unknown file type"))?.to_string()
            };
            (ext, name.clone(), data.len() as u64, hex::encode(Sha256::digest(data)), None)
        }
    };

    let root = {
        let guard = state.lib.lock().unwrap_or_else(|e| e.into_inner());
        let lib = guard.as_ref().ok_or_else(|| anyhow!("No catalog is open"))?;
        // (New empty texts are all alike; that doesn't make them duplicates.)
        let empty_text = inc.text.as_deref().is_some_and(|t| t.is_empty());
        if let Some((existing_id, in_trash)) = lib.find_by_hash(&hash)?.filter(|_| !empty_text) {
            report.duplicates.push(Dup { name: name.clone(), existing_id, in_trash });
        }
        lib.root.clone()
    };

    // Copy the original, byte for byte.
    let id = uuid::Uuid::now_v7().simple().to_string();
    let dir = root.join("items").join(&id);
    fs::create_dir_all(&dir)?;
    let orig = dir.join(format!("original.{ext}"));
    let part = dir.join(format!("original.{ext}.part"));
    let copied = (|| -> Result<()> {
        match &inc.source {
            Source::Path(p) => {
                fs::copy(p, &part).with_context(|| format!("copying {}", p.display()))?;
            }
            Source::Bytes { data, .. } => fs::write(&part, data)?,
        }
        fs::OpenOptions::new().write(true).open(&part)?.sync_all()?;
        fs::rename(&part, &orig)?;
        Ok(())
    })();
    if let Err(e) = copied {
        let _ = fs::remove_dir_all(&dir);
        return Err(e);
    }

    let media = if inc.kind == Some("link") {
        // The page's picture, if it has one Collector can read; else the item is a card.
        let pic = inc.thumb.as_deref().and_then(|b| match media::analyze_bytes(b, &dir) {
            Ok(m) => Some(m),
            Err(e) => {
                eprintln!("link picture failed for {id}: {e:#}");
                None
            }
        });
        let mut m = pic.unwrap_or_else(|| json!({ "w": 0, "h": 0, "thumb": null }));
        if let Some(extra) = inc.extra.clone() {
            media::merge_fields(&mut m, extra);
        }
        Some(m)
    } else if inc.kind != Some("text") && media::is_decodable(&ext) {
        let exif = if matches!(ext.as_str(), "jpg" | "tif" | "tiff" | "png" | "webp") {
            media::read_exif(&orig)
        } else {
            Value::Null
        };
        match media::decode_file(&orig).and_then(|img| media::analyze(&img, &dir, exif)) {
            Ok(m) => Some(m),
            Err(e) => {
                eprintln!("preview failed for {id}: {e:#}");
                None
            }
        }
    } else {
        None
    };
    let name = inc.name.clone().filter(|n| !n.trim().is_empty()).unwrap_or(name);
    // Real creation date: camera (EXIF) first, then what the source told us, then the file date.
    let created: Option<(i64, String)> = media
        .as_ref()
        .and_then(|m| media::exif_time_ms(&m["exif"]))
        .map(|t| (t, "camera".to_string()))
        .or(inc.created.clone())
        .or(mtime.map(|t| (t, "file".to_string())));

    let mut guard = state.lib.lock().unwrap_or_else(|e| e.into_inner());
    let lib = guard.as_mut().ok_or_else(|| anyhow!("No catalog is open"))?;
    let mut ops = vec![lib.op(
        "add",
        "item",
        &id,
        None,
        json!({
            "ext": ext, "kind": inc.kind.unwrap_or(media::kind_of(&ext)), "hash": hash,
            "size": size, "importedAt": crate::library::now_ms(), "batch": batch,
        }),
    )];
    ops.push(lib.op("set", "item", &id, Some("name"), json!(name)));
    if let Some(text) = &inc.text {
        ops.push(lib.op("set", "item", &id, Some("text"), json!(text)));
    }
    if let Some(url) = &inc.source_url {
        ops.push(lib.op("set", "item", &id, Some("sourceUrl"), json!(url)));
    }
    if let Some((t, from)) = created {
        ops.push(lib.op("set", "item", &id, Some("createdAt"), json!(t)));
        ops.push(lib.op("set", "item", &id, Some("createdFrom"), json!(from)));
    }
    let mut folders: Vec<&str> = inc.folders.iter().map(|s| s.as_str()).collect();
    if let Some(f) = folder {
        folders.push(f);
    }
    folders.sort();
    folders.dedup();
    for f in folders {
        ops.push(lib.op("set", "item", &id, Some(&format!("folder:{f}")), json!(true)));
    }
    let has_media = media.is_some();
    if let Some(m) = media {
        ops.push(lib.op("set", "item", &id, Some("media"), m));
    }
    lib.commit(ops)?;
    report.imported.push(id.clone());
    if !has_media && inc.kind.is_none() {
        report.needs_client.push(id);
    }
    Ok(())
}
