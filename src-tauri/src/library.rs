//! The library on disk and its local index.
//!
//! Layout of a library folder (`Name.library`):
//!
//! ```text
//! library.json                  identity and format version
//! items/<id>/original.<ext>     original file, written once, never modified
//! items/<id>/thumb.jpg|png      thumbnail (regenerable)
//! meta/<device>/ops-NNNNN.jsonl append-only change log, written ONLY by <device>
//! snapshots/<device>/DATE.json  daily state dumps (extra safety net)
//! ```
//!
//! Every change is an operation appended to the log of the device that made
//! it. No file is ever written by two computers, so a sync service such as
//! Google Drive never sees conflicting edits. Each computer reads every log
//! and folds the operations into a local SQLite index (kept outside the
//! library) using last-writer-wins per field, so all computers converge on the
//! same state no matter in which order the logs arrive.

use anyhow::{Context, Result, anyhow, bail};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

pub const FORMAT_VERSION: i64 = 1;
const SCHEMA_VERSION: &str = "8";
const LOG_ROTATE_BYTES: u64 = 8 * 1024 * 1024;
const SNAPSHOTS_KEPT: usize = 30;

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Write a file so that it is either fully old or fully new, never half written.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().and_then(|e| e.to_str()).unwrap_or("")
    ));
    {
        let mut f = File::create(&tmp).with_context(|| format!("creating {}", tmp.display()))?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path).with_context(|| format!("renaming to {}", path.display()))?;
    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Op {
    /// Wall clock time in ms.
    pub t: i64,
    /// Device that made the change.
    pub d: String,
    /// Per-device sequence number.
    pub s: u64,
    /// Kind: "add" | "set" | "purge".
    pub k: String,
    /// Entity type: "item" | "folder" | "tag" (a tag's id is its name) | "pair" | "bin" (a smart
    /// bin) | "device" (a computer that syncs the catalog; its id is the device id).
    pub x: String,
    /// Entity id.
    pub e: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub f: Option<String>,
    #[serde(default, skip_serializing_if = "Value::is_null")]
    pub v: Value,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LibInfo {
    pub path: String,
    pub id: String,
    pub name: String,
    pub device: String,
    pub items_dir: String,
    pub sep: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub kind: String,
    pub size: i64,
    pub width: i64,
    pub height: i64,
    pub duration: Option<f64>,
    pub source_url: Option<String>,
    pub imported_at: i64,
    pub created_at: Option<i64>,
    pub created_from: Option<String>,
    pub rating: i64,
    pub flag: i64,
    pub label: Option<String>,
    pub note: Option<String>,
    /// What a text item says (kind "text"); null for everything else.
    pub text: Option<String>,
    pub deleted_at: Option<i64>,
    pub has_media: bool,
    pub media: Value,
    pub tags: Vec<String>,
    pub folders: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderDto {
    pub id: String,
    pub name: String,
    pub parent: Option<String>,
    pub color: Option<String>,
    pub note: Option<String>,
    pub cover: Option<String>,
    /// Where the cover image is anchored when cropped, as a CSS object-position ("50% 30%").
    pub cover_pos: Option<String>,
    pub created_at: Option<i64>,
}

/// A smart bin: a saved set of rules; its items are whatever matches them.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BinDto {
    pub id: String,
    pub name: String,
    /// The rules as the app stores them (JSON).
    pub rules: Value,
    /// Shown like a folder's: color key, note, cover item and its framing.
    pub color: Option<String>,
    pub note: Option<String>,
    pub cover: Option<String>,
    pub cover_pos: Option<String>,
    pub created_at: Option<i64>,
}

pub struct Library {
    pub root: PathBuf,
    pub id: String,
    pub device: String,
    db: Connection,
    seq: u64,
    last_t: i64,
}

/// Find the library root from a path the user picked (the folder itself,
/// something inside it, or its library.json).
pub fn resolve_root(path: &Path) -> Result<PathBuf> {
    let mut p = Some(path);
    for _ in 0..4 {
        let Some(cur) = p else { break };
        if cur.join("library.json").is_file() {
            return Ok(cur.to_path_buf());
        }
        p = cur.parent();
    }
    bail!("This folder is not a Collector catalog")
}

pub fn create(parent: &Path, name: &str) -> Result<PathBuf> {
    let clean: String = name
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'))
        .collect();
    let clean = clean.trim();
    if clean.is_empty() {
        bail!("Please choose a name for the catalog");
    }
    let root = parent.join(format!("{clean}.library"));
    if root.exists() {
        bail!("A folder named {} already exists there", root.display());
    }
    fs::create_dir_all(root.join("items"))?;
    fs::create_dir_all(root.join("meta"))?;
    fs::create_dir_all(root.join("snapshots"))?;
    let info = json!({
        "app": "collector",
        "format": FORMAT_VERSION,
        "id": uuid::Uuid::new_v4().simple().to_string(),
        "createdAt": now_ms(),
    });
    write_atomic(&root.join("library.json"), serde_json::to_string_pretty(&info)?.as_bytes())?;
    Ok(root)
}

impl Library {
    pub fn open(root: &Path, index_dir: &Path, device: &str) -> Result<Library> {
        let info: Value = serde_json::from_slice(
            &fs::read(root.join("library.json")).context("reading library.json")?,
        )
        .context("library.json is not valid")?;
        let format = info["format"].as_i64().unwrap_or(0);
        if format > FORMAT_VERSION {
            bail!("This catalog was made by a newer version of Collector. Please update the app.");
        }
        let id = info["id"]
            .as_str()
            .ok_or_else(|| anyhow!("library.json has no id"))?
            .to_string();

        fs::create_dir_all(root.join("items"))?;
        fs::create_dir_all(root.join("meta").join(device))?;
        fs::create_dir_all(root.join("snapshots").join(device))?;
        fs::create_dir_all(index_dir)?;

        let db_path = index_dir.join(format!("{id}.sqlite"));
        let mut db = Connection::open(&db_path)?;
        let schema: Option<String> = db
            .query_row("SELECT v FROM kv WHERE k='schema'", [], |r| r.get(0))
            .optional()
            .unwrap_or(None);
        if schema.as_deref() != Some(SCHEMA_VERSION) {
            // The index is only a cache: rebuild it from the logs.
            drop(db);
            for suffix in ["", "-wal", "-shm"] {
                let _ = fs::remove_file(format!("{}{}", db_path.display(), suffix));
            }
            db = Connection::open(&db_path)?;
            // The file may not have gone away (still open somewhere, an antivirus scanning it):
            // then empty it from the inside, or the old tables would stay under the new version.
            let old: Vec<String> = db
                .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")?
                .query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            for t in old {
                db.execute_batch(&format!("DROP TABLE IF EXISTS \"{t}\";"))?;
            }
        }
        db.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
             CREATE TABLE IF NOT EXISTS items(
                id TEXT PRIMARY KEY, name TEXT, ext TEXT, kind TEXT, hash TEXT, size INTEGER,
                imported_at INTEGER, created_at INTEGER, created_from TEXT, source_url TEXT,
                width INTEGER, height INTEGER, duration REAL, phash TEXT, media TEXT,
                rating INTEGER NOT NULL DEFAULT 0, flag INTEGER NOT NULL DEFAULT 0,
                label TEXT, note TEXT, deleted_at INTEGER, has_media INTEGER NOT NULL DEFAULT 0, text TEXT);
             CREATE INDEX IF NOT EXISTS items_hash ON items(hash);
             CREATE TABLE IF NOT EXISTS item_tags(item_id TEXT, tag TEXT, PRIMARY KEY(item_id, tag));
             CREATE TABLE IF NOT EXISTS item_folders(item_id TEXT, folder_id TEXT, PRIMARY KEY(item_id, folder_id));
             CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, name TEXT, parent TEXT,
                deleted INTEGER NOT NULL DEFAULT 0, color TEXT, note TEXT, cover TEXT, cover_pos TEXT, created_at INTEGER);
             CREATE TABLE IF NOT EXISTS tags(name TEXT PRIMARY KEY, live INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS bins(id TEXT PRIMARY KEY, name TEXT, rules TEXT,
                deleted INTEGER NOT NULL DEFAULT 0, color TEXT, note TEXT, cover TEXT, cover_pos TEXT, created_at INTEGER);
             CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, name TEXT);
             CREATE TABLE IF NOT EXISTS not_dup(pair TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS clocks(x TEXT, e TEXT, f TEXT, t INTEGER, d TEXT, s INTEGER,
                PRIMARY KEY(x, e, f));
             CREATE TABLE IF NOT EXISTS purged(id TEXT PRIMARY KEY);
             CREATE TABLE IF NOT EXISTS logpos(path TEXT PRIMARY KEY, size INTEGER, offset INTEGER);
             CREATE TABLE IF NOT EXISTS dup_prints(id TEXT PRIMARY KEY, key TEXT, w INTEGER, h INTEGER, px BLOB);",
        )?;
        db.execute(
            "INSERT OR REPLACE INTO kv(k, v) VALUES('schema', ?1)",
            [SCHEMA_VERSION],
        )?;
        let seq: u64 = db
            .query_row("SELECT v FROM kv WHERE k='seq'", [], |r| r.get::<_, String>(0))
            .optional()?
            .and_then(|s| s.parse().ok())
            .unwrap_or(0);

        let mut lib = Library {
            root: root.to_path_buf(),
            id,
            device: device.to_string(),
            db,
            seq,
            last_t: 0,
        };
        lib.ingest()?;
        if let Err(e) = lib.snapshot_if_needed() {
            eprintln!("snapshot failed: {e:#}");
        }
        Ok(lib)
    }

    pub fn info(&self) -> LibInfo {
        LibInfo {
            path: self.root.to_string_lossy().to_string(),
            id: self.id.clone(),
            name: self
                .root
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default(),
            device: self.device.clone(),
            items_dir: self.root.join("items").to_string_lossy().to_string(),
            sep: std::path::MAIN_SEPARATOR.to_string(),
        }
    }

    pub fn item_dir(&self, id: &str) -> PathBuf {
        self.root.join("items").join(id)
    }

    pub fn original_path(&self, id: &str) -> Result<PathBuf> {
        let ext: Option<String> = self
            .db
            .query_row("SELECT ext FROM items WHERE id=?1", [id], |r| r.get(0))
            .optional()?
            .flatten();
        let ext = ext.ok_or_else(|| anyhow!("Item not found"))?;
        Ok(self.item_dir(id).join(format!("original.{ext}")))
    }

    // ----- writing ---------------------------------------------------------

    pub fn op(&mut self, k: &str, x: &str, e: &str, f: Option<&str>, v: Value) -> Op {
        self.seq += 1;
        let mut t = now_ms();
        if t <= self.last_t {
            t = self.last_t + 1;
        }
        self.last_t = t;
        Op {
            t,
            d: self.device.clone(),
            s: self.seq,
            k: k.into(),
            x: x.into(),
            e: e.into(),
            f: f.map(Into::into),
            v,
        }
    }

    fn current_log(&self) -> Result<PathBuf> {
        let dir = self.root.join("meta").join(&self.device);
        fs::create_dir_all(&dir)?;
        let mut logs: Vec<PathBuf> = fs::read_dir(&dir)?
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("ops-") && n.ends_with(".jsonl"))
                    .unwrap_or(false)
            })
            .collect();
        logs.sort();
        let next_index = |last: Option<&PathBuf>| -> u32 {
            last.and_then(|p| p.file_stem())
                .and_then(|s| s.to_str())
                .and_then(|s| s.trim_start_matches("ops-").parse::<u32>().ok())
                .map(|n| n + 1)
                .unwrap_or(1)
        };
        match logs.last() {
            Some(p) if fs::metadata(p).map(|m| m.len()).unwrap_or(0) < LOG_ROTATE_BYTES => Ok(p.clone()),
            last => Ok(dir.join(format!("ops-{:05}.jsonl", next_index(last)))),
        }
    }

    /// Append operations to this device's log, then apply them to the index.
    pub fn commit(&mut self, ops: Vec<Op>) -> Result<()> {
        if ops.is_empty() {
            return Ok(());
        }
        let path = self.current_log()?;
        let mut buf = String::new();
        for op in &ops {
            buf.push_str(&serde_json::to_string(op)?);
            buf.push('\n');
        }
        let size = {
            let mut f = OpenOptions::new().create(true).append(true).open(&path)?;
            f.write_all(buf.as_bytes())?;
            f.sync_data()?;
            f.metadata()?.len()
        };
        let key = format!(
            "{}/{}",
            self.device,
            path.file_name().unwrap().to_string_lossy()
        );
        let seq = self.seq;
        let tx = self.db.transaction()?;
        for op in &ops {
            apply(&tx, op)?;
        }
        tx.execute(
            "INSERT INTO logpos(path, size, offset) VALUES(?1, ?2, ?2)
             ON CONFLICT(path) DO UPDATE SET size=?2, offset=?2",
            params![key, size as i64],
        )?;
        tx.execute(
            "INSERT OR REPLACE INTO kv(k, v) VALUES('seq', ?1)",
            [seq.to_string()],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Convenience: commit a list of (entity type, entity id, field, value) sets.
    pub fn set_many(&mut self, changes: Vec<(String, String, String, Value)>) -> Result<()> {
        let ops = changes
            .into_iter()
            .map(|(x, e, f, v)| self.op("set", &x, &e, Some(&f), v))
            .collect();
        self.commit(ops)
    }

    // ----- reading other devices' changes ----------------------------------

    /// Read new operations from every device log. Returns true if anything changed.
    pub fn ingest(&mut self) -> Result<bool> {
        let meta = self.root.join("meta");
        let Ok(devices) = fs::read_dir(&meta) else {
            return Ok(false);
        };
        let mut changed = false;
        for dev in devices.flatten() {
            let dev_path = dev.path();
            if !dev_path.is_dir() {
                continue;
            }
            let dev_name = dev.file_name().to_string_lossy().to_string();
            let Ok(entries) = fs::read_dir(&dev_path) else { continue };
            let mut files: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().map(|e| e == "jsonl").unwrap_or(false))
                .collect();
            files.sort();
            for file in files {
                let key = format!("{}/{}", dev_name, file.file_name().unwrap().to_string_lossy());
                let Ok(meta) = fs::metadata(&file) else { continue };
                let size = meta.len();
                let (done_size, offset): (i64, i64) = self
                    .db
                    .query_row(
                        "SELECT size, offset FROM logpos WHERE path=?1",
                        [&key],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .optional()?
                    .unwrap_or((-1, 0));
                if size as i64 == done_size {
                    continue;
                }
                let mut start = offset.max(0) as u64;
                if size < start {
                    // File was replaced by a shorter one: read it again (ops are idempotent).
                    start = 0;
                }
                let mut data = Vec::new();
                {
                    let Ok(mut fh) = File::open(&file) else { continue };
                    fh.seek(SeekFrom::Start(start))?;
                    fh.read_to_end(&mut data)?;
                }
                // Only complete lines: a line still being synced is read next time.
                let end = data.iter().rposition(|b| *b == b'\n').map(|i| i + 1).unwrap_or(0);
                let consumed = start + end as u64;
                let tx = self.db.transaction()?;
                let mut applied = 0;
                for line in data[..end].split(|b| *b == b'\n') {
                    if line.is_empty() {
                        continue;
                    }
                    match serde_json::from_slice::<Op>(line) {
                        Ok(op) => {
                            if op.d == self.device && op.s > self.seq {
                                self.seq = op.s;
                            }
                            if op.d == self.device && op.t > self.last_t {
                                self.last_t = op.t;
                            }
                            apply(&tx, &op)?;
                            applied += 1;
                        }
                        Err(e) => eprintln!("skipping bad line in {key}: {e}"),
                    }
                }
                tx.execute(
                    "INSERT INTO logpos(path, size, offset) VALUES(?1, ?2, ?2)
                     ON CONFLICT(path) DO UPDATE SET size=?2, offset=?2",
                    params![key, consumed as i64],
                )?;
                tx.execute(
                    "INSERT OR REPLACE INTO kv(k, v) VALUES('seq', ?1)",
                    [self.seq.to_string()],
                )?;
                tx.commit()?;
                if applied > 0 {
                    changed = true;
                }
            }
        }
        Ok(changed)
    }

    // ----- queries ---------------------------------------------------------

    pub fn items(&self) -> Result<Vec<ItemDto>> {
        let mut tags: HashMap<String, Vec<String>> = HashMap::new();
        {
            let mut st = self.db.prepare("SELECT item_id, tag FROM item_tags ORDER BY tag")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            for row in rows {
                let (id, tag) = row?;
                tags.entry(id).or_default().push(tag);
            }
        }
        let mut folders: HashMap<String, Vec<String>> = HashMap::new();
        {
            let mut st = self.db.prepare(
                "SELECT f.item_id, f.folder_id FROM item_folders f
                 JOIN folders d ON d.id = f.folder_id WHERE d.deleted = 0",
            )?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            for row in rows {
                let (id, folder) = row?;
                folders.entry(id).or_default().push(folder);
            }
        }
        let mut st = self.db.prepare(
            "SELECT id, name, ext, kind, size, width, height, duration, source_url, imported_at,
                    created_at, rating, flag, label, note, deleted_at, has_media, media, created_from, text
             FROM items WHERE ext IS NOT NULL",
        )?;
        let rows = st.query_map([], |r| {
            let id: String = r.get(0)?;
            let media: Option<String> = r.get(17)?;
            Ok(ItemDto {
                name: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                ext: r.get(2)?,
                kind: r.get::<_, Option<String>>(3)?.unwrap_or_else(|| "image".into()),
                size: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                width: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                height: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                duration: r.get(7)?,
                source_url: r.get(8)?,
                imported_at: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
                created_at: r.get(10)?,
                created_from: r.get(18)?,
                rating: r.get(11)?,
                flag: r.get(12)?,
                label: r.get(13)?,
                note: r.get(14)?,
                text: r.get(19)?,
                deleted_at: r.get(15)?,
                has_media: r.get::<_, i64>(16)? != 0,
                media: media
                    .and_then(|m| serde_json::from_str(&m).ok())
                    .unwrap_or(Value::Null),
                tags: Vec::new(),
                folders: Vec::new(),
                id,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            let mut item = row?;
            item.tags = tags.remove(&item.id).unwrap_or_default();
            item.folders = folders.remove(&item.id).unwrap_or_default();
            out.push(item);
        }
        Ok(out)
    }

    pub fn folders(&self) -> Result<Vec<FolderDto>> {
        let mut st = self.db.prepare(
            "SELECT id, name, parent, color, note, cover, cover_pos, created_at FROM folders
             WHERE deleted = 0 AND name IS NOT NULL ORDER BY name COLLATE NOCASE",
        )?;
        let rows = st.query_map([], |r| {
            Ok(FolderDto {
                id: r.get(0)?,
                name: r.get(1)?,
                parent: r.get(2)?,
                color: r.get(3)?,
                note: r.get(4)?,
                cover: r.get(5)?,
                cover_pos: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// (original path, file name) of each item, for exporting.
    pub fn export_list(&self, ids: &[String]) -> Result<Vec<(PathBuf, String)>> {
        let mut out = Vec::new();
        for id in ids {
            let row: Option<(Option<String>, Option<String>, Option<String>, Option<String>)> = self
                .db
                .query_row("SELECT name, ext, kind, text FROM items WHERE id=?1", [id], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
                })
                .optional()?;
            let Some((name, Some(ext), kind, text)) = row else { continue };
            let name = name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| id.clone());
            // A text item's original is what it said when it was saved; it may have been edited
            // since. What goes out is what it says now, written to a temporary file.
            if kind.as_deref() == Some("text") {
                let dir = std::env::temp_dir().join("collector-text");
                fs::create_dir_all(&dir)?;
                let path = dir.join(format!("{id}.txt"));
                fs::write(&path, text.unwrap_or_default())?;
                out.push((path, format!("{name}.txt")));
                continue;
            }
            out.push((self.item_dir(id).join(format!("original.{ext}")), format!("{name}.{ext}")));
        }
        Ok(out)
    }

    pub fn bins(&self) -> Result<Vec<BinDto>> {
        let mut st = self.db.prepare(
            "SELECT id, name, rules, created_at, color, note, cover, cover_pos FROM bins
             WHERE deleted = 0 AND name IS NOT NULL ORDER BY name COLLATE NOCASE",
        )?;
        let rows = st.query_map([], |r| {
            let rules: Option<String> = r.get(2)?;
            Ok(BinDto {
                id: r.get(0)?,
                name: r.get(1)?,
                rules: rules.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null),
                created_at: r.get(3)?,
                color: r.get(4)?,
                note: r.get(5)?,
                cover: r.get(6)?,
                cover_pos: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Names given to the computers that sync this catalog, by device id.
    pub fn device_names(&self) -> Result<HashMap<String, String>> {
        let mut st = self.db.prepare("SELECT id, name FROM devices WHERE name IS NOT NULL AND name != ''")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<HashMap<_, _>>>()?)
    }

    /// Tags created on their own (they exist even with no items).
    pub fn tags(&self) -> Result<Vec<String>> {
        let mut st = self
            .db
            .prepare("SELECT name FROM tags WHERE live = 1 ORDER BY name COLLATE NOCASE")?;
        let rows = st.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Pairs ("idA|idB") the user marked as not duplicates.
    pub fn not_dup_pairs(&self) -> Result<std::collections::HashSet<String>> {
        let mut st = self.db.prepare("SELECT pair FROM not_dup WHERE on_ = 1")?;
        let rows = st.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Existing item with the same content: (id, is in trash).
    pub fn find_by_hash(&self, hash: &str) -> Result<Option<(String, bool)>> {
        Ok(self
            .db
            .query_row(
                "SELECT id, deleted_at FROM items WHERE hash=?1 LIMIT 1",
                [hash],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?.is_some())),
            )
            .optional()?)
    }

    pub fn pending_media(&self) -> Result<Vec<(String, String)>> {
        let mut st = self
            .db
            // Also redo still images whose webview preview predates transparent previews
            // (made before 0.1.0 on a solid background; those lack "pv"), and videos whose
            // preview is the first frame (before 0.1.4; often black), which lack "vf".
            .prepare(
                "SELECT id, ext FROM items WHERE ext IS NOT NULL AND kind IS NOT 'text' AND (has_media = 0 OR (
                    ext IN ('svg', 'avif', 'heic', 'heif') AND deleted_at IS NULL
                    AND json_extract(media, '$.thumb') = 'jpg' AND json_extract(media, '$.pv') IS NULL)
                  OR (kind = 'video' AND deleted_at IS NULL AND json_extract(media, '$.thumb') IS NOT NULL
                    AND json_extract(media, '$.vf') IS NULL))",
            )?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

/// Items whose colors were analyzed by an older version (see `color::COLOR_VERSION`) and that
    /// have a thumbnail to analyze again: (id, media), at most `limit`.
    pub fn stale_colors(&self, limit: usize) -> Result<Vec<(String, Value)>> {
        let mut st = self.db.prepare(
            "SELECT id, media FROM items WHERE ext IS NOT NULL AND has_media = 1
               AND json_extract(media, '$.thumb') IS NOT NULL
               AND IFNULL(json_extract(media, '$.cv'), 0) < ?1 LIMIT ?2",
        )?;
        let rows = st.query_map(params![crate::color::COLOR_VERSION, limit as i64], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (id, m) = row?;
            if let Ok(v) = serde_json::from_str(&m) {
                out.push((id, v));
            }
        }
        Ok(out)
    }

    /// An item's media record as it is now.
    pub fn media_of(&self, id: &str) -> Result<Option<Value>> {
        let m: Option<Option<String>> =
            self.db.query_row("SELECT media FROM items WHERE id=?1", [id], |r| r.get(0)).optional()?;
        Ok(m.flatten().and_then(|s| serde_json::from_str(&s).ok()))
    }

    pub fn trashed_ids(&self) -> Result<Vec<String>> {
        let mut st = self
            .db
            .prepare("SELECT id FROM items WHERE ext IS NOT NULL AND deleted_at IS NOT NULL")?;
        let rows = st.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Prints the duplicate finder made earlier (see `dups`), by item id: (key, print).
    pub fn dup_prints(&self) -> Result<HashMap<String, (String, crate::dups::Print)>> {
        let mut st = self.db.prepare("SELECT id, key, w, h, px FROM dup_prints")?;
        let rows = st.query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, u32>(2)?, r.get::<_, u32>(3)?, r.get::<_, Vec<u8>>(4)?))
        })?;
        let mut out = HashMap::new();
        for row in rows {
            let (id, key, w, h, px) = row?;
            if px.len() == (w * h) as usize {
                out.insert(id, (key, crate::dups::Print { w, h, px }));
            }
        }
        Ok(out)
    }

    /// Keeps new prints (only in this computer's index: they are quick to make again).
    pub fn save_dup_prints(&mut self, prints: &[(String, String, &crate::dups::Print)]) -> Result<()> {
        let tx = self.db.transaction()?;
        {
            let mut st = tx.prepare("INSERT OR REPLACE INTO dup_prints(id, key, w, h, px) VALUES(?1, ?2, ?3, ?4, ?5)")?;
            for (id, key, p) in prints {
                st.execute(params![id, key, p.w, p.h, p.px])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// What the duplicate finder compares: hash, proportions, kind and thumbnail of each item.
    pub fn dup_candidates(&self) -> Result<Vec<crate::dups::Candidate>> {
        let mut st = self.db.prepare(
            "SELECT id, phash, width, height, kind, media FROM items
             WHERE phash IS NOT NULL AND deleted_at IS NULL AND ext IS NOT NULL",
        )?;
        let rows = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<i64>>(2)?,
                r.get::<_, Option<i64>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (id, h, w, hh, kind, media) = row?;
            let Ok(hash) = u64::from_str_radix(&h, 16) else { continue };
            let m: Value = media.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null);
            let w = w.or_else(|| m["w"].as_i64()).unwrap_or(0) as f64;
            let hh = hh.or_else(|| m["h"].as_i64()).unwrap_or(0) as f64;
            let thumb = m["thumb"].as_str().map(|e| self.item_dir(&id).join(format!("thumb.{e}")));
            out.push(crate::dups::Candidate {
                hash,
                aspect: if w > 0.0 && hh > 0.0 { Some(w / hh) } else { None },
                video: kind.as_deref() == Some("video"),
                key: format!("{h}.{}", m["thumb"].as_str().unwrap_or("")),
                thumb,
                id,
            });
        }
        Ok(out)
    }

    /// Permanently delete items: record it in the log, then remove their files.
    pub fn purge(&mut self, ids: &[String]) -> Result<()> {
        let ops = ids
            .iter()
            .map(|id| self.op("purge", "item", id, None, Value::Null))
            .collect();
        self.commit(ops)?;
        for id in ids {
            let dir = self.item_dir(id);
            if dir.exists() {
                if let Err(e) = fs::remove_dir_all(&dir) {
                    eprintln!("could not remove {}: {e}", dir.display());
                }
            }
        }
        Ok(())
    }

    // ----- snapshots -------------------------------------------------------

    fn snapshot_if_needed(&self) -> Result<()> {
        let dir = self.root.join("snapshots").join(&self.device);
        fs::create_dir_all(&dir)?;
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let path = dir.join(format!("{today}.json"));
        if path.exists() {
            return Ok(());
        }
        let dump = json!({
            "app": "collector",
            "libraryId": self.id,
            "device": self.device,
            "createdAt": now_ms(),
            "items": self.items()?,
            "folders": self.folders()?,
        });
        write_atomic(&path, serde_json::to_string(&dump)?.as_bytes())?;
        let mut snaps: Vec<PathBuf> = fs::read_dir(&dir)?
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().map(|e| e == "json").unwrap_or(false))
            .collect();
        snaps.sort();
        while snaps.len() > SNAPSHOTS_KEPT {
            let _ = fs::remove_file(snaps.remove(0));
        }
        Ok(())
    }
}

// ----- applying operations ---------------------------------------------------

fn is_purged(tx: &Transaction, id: &str) -> Result<bool> {
    Ok(tx
        .query_row("SELECT 1 FROM purged WHERE id=?1", [id], |_| Ok(()))
        .optional()?
        .is_some())
}

/// Last-writer-wins check. Returns true (and records the clock) if `op` is
/// newer than whatever last wrote this field.
fn lww(tx: &Transaction, x: &str, e: &str, f: &str, op: &Op) -> Result<bool> {
    let cur: Option<(i64, String, i64)> = tx
        .query_row(
            "SELECT t, d, s FROM clocks WHERE x=?1 AND e=?2 AND f=?3",
            params![x, e, f],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((t, d, s)) = cur {
        if (op.t, op.d.as_str(), op.s as i64) <= (t, d.as_str(), s) {
            return Ok(false);
        }
    }
    tx.execute(
        "INSERT INTO clocks(x, e, f, t, d, s) VALUES(?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(x, e, f) DO UPDATE SET t=?4, d=?5, s=?6",
        params![x, e, f, op.t, op.d, op.s as i64],
    )?;
    Ok(true)
}

fn apply(tx: &Transaction, op: &Op) -> Result<()> {
    match (op.k.as_str(), op.x.as_str()) {
        ("purge", "item") => {
            tx.execute("INSERT OR IGNORE INTO purged(id) VALUES(?1)", [&op.e])?;
            tx.execute("DELETE FROM items WHERE id=?1", [&op.e])?;
            tx.execute("DELETE FROM item_tags WHERE item_id=?1", [&op.e])?;
            tx.execute("DELETE FROM item_folders WHERE item_id=?1", [&op.e])?;
            tx.execute("DELETE FROM clocks WHERE x='item' AND e=?1", [&op.e])?;
        }
        ("add", "item") => {
            if is_purged(tx, &op.e)? {
                return Ok(());
            }
            tx.execute("INSERT OR IGNORE INTO items(id) VALUES(?1)", [&op.e])?;
            let v = &op.v;
            tx.execute(
                "UPDATE items SET ext=?2, kind=?3, hash=?4, size=?5, imported_at=?6 WHERE id=?1",
                params![
                    op.e,
                    v["ext"].as_str(),
                    v["kind"].as_str(),
                    v["hash"].as_str(),
                    v["size"].as_i64(),
                    v["importedAt"].as_i64()
                ],
            )?;
        }
        ("set", "item") => {
            if is_purged(tx, &op.e)? {
                return Ok(());
            }
            let Some(f) = op.f.as_deref() else { return Ok(()) };
            tx.execute("INSERT OR IGNORE INTO items(id) VALUES(?1)", [&op.e])?;
            if !lww(tx, "item", &op.e, f, op)? {
                return Ok(());
            }
            set_item_field(tx, &op.e, f, &op.v)?;
        }
        ("add", "folder") => {
            tx.execute("INSERT OR IGNORE INTO folders(id) VALUES(?1)", [&op.e])?;
            tx.execute(
                "UPDATE folders SET created_at=?2 WHERE id=?1",
                params![op.e, op.t],
            )?;
        }
        ("set", "folder") => {
            let Some(f) = op.f.as_deref() else { return Ok(()) };
            tx.execute("INSERT OR IGNORE INTO folders(id) VALUES(?1)", [&op.e])?;
            if !lww(tx, "folder", &op.e, f, op)? {
                return Ok(());
            }
            let v = &op.v;
            match f {
                "name" => tx.execute("UPDATE folders SET name=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "parent" => tx.execute("UPDATE folders SET parent=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "color" => tx.execute("UPDATE folders SET color=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "note" => tx.execute("UPDATE folders SET note=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "cover" => tx.execute("UPDATE folders SET cover=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "coverPos" => tx.execute("UPDATE folders SET cover_pos=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "deleted" => tx.execute(
                    "UPDATE folders SET deleted=?2 WHERE id=?1",
                    params![op.e, v.as_bool().unwrap_or(false) as i64],
                )?,
                _ => 0,
            };
        }
        ("set", "bin") => {
            let Some(f) = op.f.as_deref() else { return Ok(()) };
            tx.execute(
                "INSERT OR IGNORE INTO bins(id, created_at) VALUES(?1, ?2)",
                params![op.e, op.t],
            )?;
            if !lww(tx, "bin", &op.e, f, op)? {
                return Ok(());
            }
            let v = &op.v;
            match f {
                "name" => tx.execute("UPDATE bins SET name=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "rules" => tx.execute(
                    "UPDATE bins SET rules=?2 WHERE id=?1",
                    params![op.e, if v.is_null() { None } else { Some(v.to_string()) }],
                )?,
                "deleted" => tx.execute(
                    "UPDATE bins SET deleted=?2 WHERE id=?1",
                    params![op.e, v.as_bool().unwrap_or(false) as i64],
                )?,
                "color" => tx.execute("UPDATE bins SET color=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "note" => tx.execute("UPDATE bins SET note=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "cover" => tx.execute("UPDATE bins SET cover=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "coverPos" => tx.execute("UPDATE bins SET cover_pos=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                _ => 0,
            };
        }
        ("set", "device") => {
            if op.f.as_deref() != Some("name") || !lww(tx, "device", &op.e, "name", op)? {
                return Ok(());
            }
            tx.execute(
                "INSERT INTO devices(id, name) VALUES(?1, ?2) ON CONFLICT(id) DO UPDATE SET name=?2",
                params![op.e, op.v.as_str()],
            )?;
        }
        // Two items the user said are not duplicates; e is "idA|idB" with idA < idB.
        ("set", "pair") => {
            if op.f.as_deref() != Some("notDup") || !lww(tx, "pair", &op.e, "notDup", op)? {
                return Ok(());
            }
            tx.execute(
                "INSERT INTO not_dup(pair, on_) VALUES(?1, ?2) ON CONFLICT(pair) DO UPDATE SET on_=?2",
                params![op.e, op.v.as_bool().unwrap_or(false) as i64],
            )?;
        }
        ("set", "tag") => {
            if op.f.as_deref() != Some("live") || !lww(tx, "tag", &op.e, "live", op)? {
                return Ok(());
            }
            tx.execute(
                "INSERT INTO tags(name, live) VALUES(?1, ?2) ON CONFLICT(name) DO UPDATE SET live=?2",
                params![op.e, op.v.as_bool().unwrap_or(false) as i64],
            )?;
        }
        _ => {}
    }
    Ok(())
}

pub const ITEM_FIELDS: &[&str] = &[
    "name", "rating", "flag", "label", "note", "sourceUrl", "deletedAt", "createdAt", "createdFrom",
    "media", "text", "importedAt",
];

pub const FOLDER_FIELDS: &[&str] = &["name", "parent", "color", "note", "cover", "coverPos", "deleted"];

pub const BIN_FIELDS: &[&str] = &["name", "rules", "deleted", "color", "note", "cover", "coverPos"];

fn set_item_field(tx: &Transaction, id: &str, f: &str, v: &Value) -> Result<()> {
    if let Some(tag) = f.strip_prefix("tag:") {
        if v.as_bool().unwrap_or(false) {
            tx.execute("INSERT OR IGNORE INTO item_tags(item_id, tag) VALUES(?1, ?2)", params![id, tag])?;
        } else {
            tx.execute("DELETE FROM item_tags WHERE item_id=?1 AND tag=?2", params![id, tag])?;
        }
        return Ok(());
    }
    if let Some(folder) = f.strip_prefix("folder:") {
        if v.as_bool().unwrap_or(false) {
            tx.execute(
                "INSERT OR IGNORE INTO item_folders(item_id, folder_id) VALUES(?1, ?2)",
                params![id, folder],
            )?;
        } else {
            tx.execute(
                "DELETE FROM item_folders WHERE item_id=?1 AND folder_id=?2",
                params![id, folder],
            )?;
        }
        return Ok(());
    }
    match f {
        "name" => tx.execute("UPDATE items SET name=?2 WHERE id=?1", params![id, v.as_str()])?,
        "rating" => tx.execute(
            "UPDATE items SET rating=?2 WHERE id=?1",
            params![id, v.as_i64().unwrap_or(0).clamp(0, 5)],
        )?,
        "flag" => tx.execute(
            "UPDATE items SET flag=?2 WHERE id=?1",
            params![id, v.as_i64().unwrap_or(0).clamp(-1, 1)],
        )?,
        "label" => tx.execute("UPDATE items SET label=?2 WHERE id=?1", params![id, v.as_str()])?,
        "note" => tx.execute("UPDATE items SET note=?2 WHERE id=?1", params![id, v.as_str()])?,
        "text" => tx.execute("UPDATE items SET text=?2 WHERE id=?1", params![id, v.as_str()])?,
        // Only changed when a larger version takes an item's place (it keeps the old date added).
        "importedAt" => match v.as_i64() {
            Some(t) => tx.execute("UPDATE items SET imported_at=?2 WHERE id=?1", params![id, t])?,
            None => 0,
        },
        "sourceUrl" => tx.execute("UPDATE items SET source_url=?2 WHERE id=?1", params![id, v.as_str()])?,
        "deletedAt" => tx.execute("UPDATE items SET deleted_at=?2 WHERE id=?1", params![id, v.as_i64()])?,
        "createdAt" => tx.execute("UPDATE items SET created_at=?2 WHERE id=?1", params![id, v.as_i64()])?,
        "createdFrom" => tx.execute("UPDATE items SET created_from=?2 WHERE id=?1", params![id, v.as_str()])?,
        "media" => tx.execute(
            "UPDATE items SET width=?2, height=?3, duration=?4, phash=?5, media=?6, has_media=1 WHERE id=?1",
            params![
                id,
                v["w"].as_i64(),
                v["h"].as_i64(),
                v["dur"].as_f64(),
                v["phash"].as_str(),
                v.to_string()
            ],
        )?,
        _ => 0,
    };
    Ok(())
}
