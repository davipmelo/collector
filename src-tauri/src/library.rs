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
const SCHEMA_VERSION: &str = "12";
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
    /// Entity type: "item" | "folder" | "tag" | "tgroup" (a group of tags) | "pair" | "bin" (a
    /// smart bin) | "device" (a computer that syncs the catalog; its id is the device id).
    /// A tag made before 0.4.0 has its name as its id (items said "tag:<name>"); newer tags get a
    /// random id and keep their name in the field "name", so renaming one is a single change.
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
    /// The text inside a PDF, for searching (read by the webview, kept on this computer).
    pub doc_text: Option<String>,
    pub deleted_at: Option<i64>,
    pub has_media: bool,
    pub media: Value,
    pub tags: Vec<String>,
    pub folders: Vec<String>,
    /// The import it came in with (one id per import: a drop, a paste, a folder…); null before 0.4.1.
    pub batch: Option<String>,
    /// Where it is pinned to the top: place ("all", a folder id, "bin:<id>"…) → when it was pinned.
    pub pins: HashMap<String, i64>,
    /// Tags the user said this item doesn't fit (Tagging): never suggested for it again.
    pub not_tags: Vec<String>,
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

/// A tag. `keep`: it has a record of its own and stays even when no item has it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagDto {
    pub id: String,
    pub name: String,
    pub keep: bool,
    pub color: Option<String>,
    pub fav: bool,
    pub note: Option<String>,
    pub group: Option<String>,
    pub cover: Option<String>,
    pub cover_pos: Option<String>,
    pub created_at: Option<i64>,
    /// When it was last put on an item that still has it.
    pub last_used: Option<i64>,
    /// The AI never suggests it in the right panel (a tag too broad to guess, like a batch's).
    pub no_suggest: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagGroupDto {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
    pub order: f64,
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
                label TEXT, note TEXT, deleted_at INTEGER, has_media INTEGER NOT NULL DEFAULT 0, text TEXT, batch TEXT);
             CREATE INDEX IF NOT EXISTS items_hash ON items(hash);
             CREATE TABLE IF NOT EXISTS item_tags(item_id TEXT, tag TEXT, PRIMARY KEY(item_id, tag));
             CREATE TABLE IF NOT EXISTS item_folders(item_id TEXT, folder_id TEXT, PRIMARY KEY(item_id, folder_id));
             CREATE TABLE IF NOT EXISTS item_pins(item_id TEXT, place TEXT, at INTEGER, PRIMARY KEY(item_id, place));
             CREATE TABLE IF NOT EXISTS item_not_tags(item_id TEXT, tag TEXT, PRIMARY KEY(item_id, tag));
             CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, name TEXT, parent TEXT,
                deleted INTEGER NOT NULL DEFAULT 0, color TEXT, note TEXT, cover TEXT, cover_pos TEXT, created_at INTEGER);
             CREATE TABLE IF NOT EXISTS tags(id TEXT PRIMARY KEY, name TEXT, live INTEGER NOT NULL DEFAULT 0,
                deleted INTEGER NOT NULL DEFAULT 0, color TEXT, fav INTEGER NOT NULL DEFAULT 0, note TEXT,
                grp TEXT, cover TEXT, cover_pos TEXT, created_at INTEGER, nosug INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS tgroups(id TEXT PRIMARY KEY, name TEXT, color TEXT, ord REAL,
                deleted INTEGER NOT NULL DEFAULT 0, created_at INTEGER);
             CREATE TABLE IF NOT EXISTS bins(id TEXT PRIMARY KEY, name TEXT, rules TEXT,
                deleted INTEGER NOT NULL DEFAULT 0, color TEXT, note TEXT, cover TEXT, cover_pos TEXT, created_at INTEGER);
             CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, name TEXT);
             CREATE TABLE IF NOT EXISTS not_dup(pair TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS clocks(x TEXT, e TEXT, f TEXT, t INTEGER, d TEXT, s INTEGER,
                PRIMARY KEY(x, e, f));
             CREATE TABLE IF NOT EXISTS purged(id TEXT PRIMARY KEY);
             CREATE TABLE IF NOT EXISTS logpos(path TEXT PRIMARY KEY, size INTEGER, offset INTEGER);
             CREATE TABLE IF NOT EXISTS dup_prints(id TEXT PRIMARY KEY, key TEXT, w INTEGER, h INTEGER, px BLOB);
             CREATE TABLE IF NOT EXISTS doc_text(id TEXT PRIMARY KEY, text TEXT);",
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

    /// Items that can have a picture embedding (local AI): (id, thumbnail path).
    pub fn ai_candidates(&self) -> Result<Vec<(String, PathBuf)>> {
        let mut st = self.db.prepare(
            "SELECT id, json_extract(media, '$.thumb') FROM items
             WHERE deleted_at IS NULL AND ext IS NOT NULL AND kind IS NOT 'text' AND has_media = 1
               AND json_extract(media, '$.thumb') IS NOT NULL",
        )?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out = Vec::new();
        for row in rows {
            let (id, ext) = row?;
            out.push((id.clone(), self.item_dir(&id).join(format!("thumb.{ext}"))));
        }
        Ok(out)
    }

    /// For Tagging: the live items that have `tag`, and the ones the user said don't fit it.
    pub fn tag_evidence(&self, tag: &str) -> Result<(Vec<String>, Vec<String>)> {
        let ids = |sql: &str| -> Result<Vec<String>> {
            let mut st = self.db.prepare(sql)?;
            let rows = st.query_map([tag], |r| r.get::<_, String>(0))?;
            Ok(rows.collect::<rusqlite::Result<_>>()?)
        };
        let has = ids(
            "SELECT t.item_id FROM item_tags t JOIN items i ON i.id = t.item_id
             WHERE t.tag = ?1 AND i.deleted_at IS NULL",
        )?;
        let not = ids(
            "SELECT n.item_id FROM item_not_tags n JOIN items i ON i.id = n.item_id
             WHERE n.tag = ?1 AND i.deleted_at IS NULL",
        )?;
        Ok((has, not))
    }

    /// Every tag's evidence at once (see `tag_evidence`), for training many tags in a row.
    pub fn all_tag_evidence(&self) -> Result<HashMap<String, (Vec<String>, Vec<String>)>> {
        let mut out: HashMap<String, (Vec<String>, Vec<String>)> = HashMap::new();
        for (sql, not) in [
            ("SELECT t.tag, t.item_id FROM item_tags t JOIN items i ON i.id = t.item_id WHERE i.deleted_at IS NULL", false),
            ("SELECT n.tag, n.item_id FROM item_not_tags n JOIN items i ON i.id = n.item_id WHERE i.deleted_at IS NULL", true),
        ] {
            let mut st = self.db.prepare(sql)?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            for row in rows {
                let (tag, id) = row?;
                let e = out.entry(tag).or_default();
                if not { e.1.push(id) } else { e.0.push(id) }
            }
        }
        Ok(out)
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
            // Tags that were deleted are gone from every item, whatever an older version still says.
            let mut st = self.db.prepare(
                "SELECT it.item_id, it.tag FROM item_tags it LEFT JOIN tags t ON t.id = it.tag
                 WHERE IFNULL(t.deleted, 0) = 0",
            )?;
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
        let mut pins: HashMap<String, HashMap<String, i64>> = HashMap::new();
        {
            let mut st = self.db.prepare("SELECT item_id, place, at FROM item_pins")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?;
            for row in rows {
                let (id, place, at) = row?;
                pins.entry(id).or_default().insert(place, at);
            }
        }
        let mut not_tags: HashMap<String, Vec<String>> = HashMap::new();
        {
            let mut st = self.db.prepare("SELECT item_id, tag FROM item_not_tags")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            for row in rows {
                let (id, tag) = row?;
                not_tags.entry(id).or_default().push(tag);
            }
        }
        let mut st = self.db.prepare(
            "SELECT id, name, ext, kind, size, width, height, duration, source_url, imported_at,
                    created_at, rating, flag, label, note, deleted_at, has_media, media, created_from, text,
                    (SELECT d.text FROM doc_text d WHERE d.id = items.id), batch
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
                doc_text: r.get(20)?,
                deleted_at: r.get(15)?,
                has_media: r.get::<_, i64>(16)? != 0,
                media: media
                    .and_then(|m| serde_json::from_str(&m).ok())
                    .unwrap_or(Value::Null),
                tags: Vec::new(),
                folders: Vec::new(),
                batch: r.get(21)?,
                pins: HashMap::new(),
                not_tags: Vec::new(),
                id,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            let mut item = row?;
            item.tags = tags.remove(&item.id).unwrap_or_default();
            item.folders = folders.remove(&item.id).unwrap_or_default();
            item.pins = pins.remove(&item.id).unwrap_or_default();
            item.not_tags = not_tags.remove(&item.id).unwrap_or_default();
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
            type Row = (Option<String>, Option<String>, Option<String>, Option<String>, Option<String>);
            let row: Option<Row> = self
                .db
                .query_row("SELECT name, ext, kind, text, source_url FROM items WHERE id=?1", [id], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })
                .optional()?;
            let Some((name, Some(ext), kind, text, url)) = row else { continue };
            let name = name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| id.clone());
            // A link goes out as the system's own kind of link file: .webloc on a Mac, .url elsewhere.
            if kind.as_deref() == Some("link") {
                let url = url.unwrap_or_default();
                let dir = std::env::temp_dir().join("collector-link");
                fs::create_dir_all(&dir)?;
                if cfg!(target_os = "macos") {
                    let path = dir.join(format!("{id}.webloc"));
                    fs::write(&path, webloc(&url))?;
                    out.push((path, format!("{name}.webloc")));
                } else {
                    let path = dir.join(format!("{id}.url"));
                    fs::write(&path, crate::importer::shortcut(&url))?;
                    out.push((path, format!("{name}.url")));
                }
                continue;
            }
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

    /// Every tag: the ones with a record of their own (created, renamed, colored…) and the ones
    /// that only appear on items (made before 0.4.0, named by their id). Deleted tags are left out.
    pub fn tags(&self) -> Result<Vec<TagDto>> {
        // When each tag was last put on an item (that still has it).
        let mut last: HashMap<String, i64> = HashMap::new();
        {
            let mut st = self.db.prepare(
                "SELECT it.tag, MAX(c.t) FROM item_tags it
                 JOIN clocks c ON c.x = 'item' AND c.e = it.item_id AND c.f = 'tag:' || it.tag
                 GROUP BY it.tag",
            )?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?)))?;
            for row in rows {
                let (id, t) = row?;
                if let Some(t) = t {
                    last.insert(id, t);
                }
            }
        }
        let mut out = Vec::new();
        {
            let mut st = self.db.prepare(
                "SELECT id, name, live, color, fav, note, grp, cover, cover_pos, created_at, nosug FROM tags WHERE deleted = 0",
            )?;
            let rows = st.query_map([], |r| {
                let id: String = r.get(0)?;
                let name: Option<String> = r.get(1)?;
                let live: i64 = r.get(2)?;
                let color: Option<String> = r.get(3)?;
                let fav: i64 = r.get(4)?;
                let note: Option<String> = r.get(5)?;
                let group: Option<String> = r.get(6)?;
                // A tag with anything of its own stays even when no item has it.
                let no_suggest = r.get::<_, i64>(10)? != 0;
                let keep = live != 0 || name.is_some() || color.is_some() || fav != 0 || note.is_some() || group.is_some() || no_suggest;
                Ok(TagDto {
                    name: name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| id.clone()),
                    keep,
                    color,
                    fav: fav != 0,
                    note,
                    group,
                    cover: r.get(7)?,
                    cover_pos: r.get(8)?,
                    created_at: r.get(9)?,
                    last_used: None,
                    no_suggest,
                    id,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        let known: std::collections::HashSet<String> = out.iter().map(|t| t.id.clone()).collect();
        let deleted: std::collections::HashSet<String> = {
            let mut st = self.db.prepare("SELECT id FROM tags WHERE deleted = 1")?;
            let rows = st.query_map([], |r| r.get::<_, String>(0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        {
            let mut st = self.db.prepare("SELECT DISTINCT tag FROM item_tags")?;
            let rows = st.query_map([], |r| r.get::<_, String>(0))?;
            for row in rows {
                let id = row?;
                if known.contains(&id) || deleted.contains(&id) {
                    continue;
                }
                out.push(TagDto {
                    name: id.clone(),
                    keep: false,
                    color: None,
                    fav: false,
                    note: None,
                    group: None,
                    cover: None,
                    cover_pos: None,
                    created_at: None,
                    last_used: None,
                    no_suggest: false,
                    id,
                });
            }
        }
        for t in &mut out {
            t.last_used = last.get(&t.id).copied();
        }
        out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(out)
    }

    /// Groups of tags, in their order.
    pub fn tag_groups(&self) -> Result<Vec<TagGroupDto>> {
        let mut st = self.db.prepare(
            "SELECT id, name, color, ord, created_at FROM tgroups WHERE deleted = 0 AND name IS NOT NULL
             ORDER BY IFNULL(ord, 0), name COLLATE NOCASE",
        )?;
        let rows = st.query_map([], |r| {
            Ok(TagGroupDto { id: r.get(0)?, name: r.get(1)?, color: r.get(2)?, order: r.get::<_, Option<f64>>(3)?.unwrap_or(0.0), created_at: r.get(4)? })
        })?;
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

    /// PDFs whose text this computer doesn't have yet: (id, ext). Text another computer already
    /// read (kept next to the item, see `set_doc_text`) is taken from there instead.
    pub fn pending_doc_text(&mut self) -> Result<Vec<(String, String)>> {
        let ids: Vec<String> = {
            let mut st = self.db.prepare(
                "SELECT id FROM items WHERE kind = 'pdf' AND deleted_at IS NULL AND has_media = 1
                   AND id NOT IN (SELECT id FROM doc_text)",
            )?;
            let rows = st.query_map([], |r| r.get(0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut out = Vec::new();
        for id in ids {
            match fs::read_to_string(self.item_dir(&id).join("text.txt")) {
                Ok(text) => {
                    self.db.execute("INSERT OR REPLACE INTO doc_text(id, text) VALUES(?1, ?2)", params![id, text])?;
                }
                Err(_) => out.push((id, "pdf".to_string())),
            }
        }
        Ok(out)
    }

    /// The text read from a PDF: kept next to the item (so other computers don't read it again)
    /// and in this computer's index (so search finds it).
    pub fn set_doc_text(&mut self, id: &str, text: &str) -> Result<()> {
        let dir = self.item_dir(id);
        if dir.exists() {
            write_atomic(&dir.join("text.txt"), text.as_bytes())?;
        }
        self.db.execute("INSERT OR REPLACE INTO doc_text(id, text) VALUES(?1, ?2)", params![id, text])?;
        Ok(())
    }

    /// An item's name, link and media record, for refreshing a link.
    pub fn link_of(&self, id: &str) -> Result<Option<(String, Option<String>, Value)>> {
        let row: Option<(Option<String>, Option<String>, Option<String>)> = self
            .db
            .query_row("SELECT name, source_url, media FROM items WHERE id=?1 AND kind='link'", [id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        Ok(row.map(|(n, u, m)| {
            (n.unwrap_or_default(), u, m.and_then(|m| serde_json::from_str(&m).ok()).unwrap_or(Value::Null))
        }))
    }

    pub fn pending_media(&self) -> Result<Vec<(String, String)>> {
        let mut st = self
            .db
            // Also redo still images whose webview preview predates transparent previews
            // (made before 0.1.0 on a solid background; those lack "pv"), and videos whose
            // preview is the first frame (before 0.1.4; often black), which lack "vf".
            .prepare(
                "SELECT id, ext FROM items WHERE ext IS NOT NULL AND kind IS NOT 'text' AND kind IS NOT 'link' AND (has_media = 0 OR (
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
            "tags": self.tags()?,
            "tagGroups": self.tag_groups()?,
            "bins": self.bins()?,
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

/// A macOS link file (.webloc) for a web address.
fn webloc(url: &str) -> String {
    let esc = url.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n\t<key>URL</key>\n\t<string>{esc}</string>\n</dict>\n</plist>\n"
    )
}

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
            tx.execute("DELETE FROM item_pins WHERE item_id=?1", [&op.e])?;
            tx.execute("DELETE FROM item_not_tags WHERE item_id=?1", [&op.e])?;
            tx.execute("DELETE FROM clocks WHERE x='item' AND e=?1", [&op.e])?;
        }
        ("add", "item") => {
            if is_purged(tx, &op.e)? {
                return Ok(());
            }
            tx.execute("INSERT OR IGNORE INTO items(id) VALUES(?1)", [&op.e])?;
            let v = &op.v;
            tx.execute(
                "UPDATE items SET ext=?2, kind=?3, hash=?4, size=?5, imported_at=?6, batch=?7 WHERE id=?1",
                params![
                    op.e,
                    v["ext"].as_str(),
                    v["kind"].as_str(),
                    v["hash"].as_str(),
                    v["size"].as_i64(),
                    v["importedAt"].as_i64(),
                    v["batch"].as_str()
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
            let Some(f) = op.f.as_deref() else { return Ok(()) };
            tx.execute(
                "INSERT OR IGNORE INTO tags(id, created_at) VALUES(?1, ?2)",
                params![op.e, op.t],
            )?;
            if !lww(tx, "tag", &op.e, f, op)? {
                return Ok(());
            }
            let v = &op.v;
            let flag = |v: &Value| v.as_bool().unwrap_or(false) as i64;
            match f {
                "live" => tx.execute("UPDATE tags SET live=?2 WHERE id=?1", params![op.e, flag(v)])?,
                "name" => tx.execute("UPDATE tags SET name=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "color" => tx.execute("UPDATE tags SET color=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "fav" => tx.execute("UPDATE tags SET fav=?2 WHERE id=?1", params![op.e, flag(v)])?,
                "noSuggest" => tx.execute("UPDATE tags SET nosug=?2 WHERE id=?1", params![op.e, flag(v)])?,
                "note" => tx.execute("UPDATE tags SET note=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "group" => tx.execute("UPDATE tags SET grp=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "cover" => tx.execute("UPDATE tags SET cover=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "coverPos" => tx.execute("UPDATE tags SET cover_pos=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "deleted" => tx.execute("UPDATE tags SET deleted=?2 WHERE id=?1", params![op.e, flag(v)])?,
                _ => 0,
            };
        }
        ("set", "tgroup") => {
            let Some(f) = op.f.as_deref() else { return Ok(()) };
            tx.execute(
                "INSERT OR IGNORE INTO tgroups(id, created_at) VALUES(?1, ?2)",
                params![op.e, op.t],
            )?;
            if !lww(tx, "tgroup", &op.e, f, op)? {
                return Ok(());
            }
            let v = &op.v;
            match f {
                "name" => tx.execute("UPDATE tgroups SET name=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "color" => tx.execute("UPDATE tgroups SET color=?2 WHERE id=?1", params![op.e, v.as_str()])?,
                "order" => tx.execute("UPDATE tgroups SET ord=?2 WHERE id=?1", params![op.e, v.as_f64()])?,
                "deleted" => tx.execute(
                    "UPDATE tgroups SET deleted=?2 WHERE id=?1",
                    params![op.e, v.as_bool().unwrap_or(false) as i64],
                )?,
                _ => 0,
            };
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

pub const TAG_FIELDS: &[&str] = &["live", "name", "color", "fav", "note", "group", "cover", "coverPos", "deleted", "noSuggest"];

pub const TAG_GROUP_FIELDS: &[&str] = &["name", "color", "order", "deleted"];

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
    // A tag the user said this item doesn't fit (Tagging): true, or false when taken back.
    if let Some(tag) = f.strip_prefix("notTag:") {
        if v.as_bool().unwrap_or(false) {
            tx.execute("INSERT OR IGNORE INTO item_not_tags(item_id, tag) VALUES(?1, ?2)", params![id, tag])?;
        } else {
            tx.execute("DELETE FROM item_not_tags WHERE item_id=?1 AND tag=?2", params![id, tag])?;
        }
        return Ok(());
    }
    // Pinned to the top of a place: the value is when it was pinned, null when unpinned.
    if let Some(place) = f.strip_prefix("pin:") {
        match v.as_i64() {
            Some(at) => tx.execute(
                "INSERT INTO item_pins(item_id, place, at) VALUES(?1, ?2, ?3)
                 ON CONFLICT(item_id, place) DO UPDATE SET at=?3",
                params![id, place, at],
            )?,
            None => tx.execute("DELETE FROM item_pins WHERE item_id=?1 AND place=?2", params![id, place])?,
        };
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
