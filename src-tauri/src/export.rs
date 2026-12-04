//! Getting items out of the library in bulk.

use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use zip::write::SimpleFileOptions;

#[derive(Serialize, Clone)]
struct Progress {
    done: usize,
    total: usize,
}

/// Make a name safe for every file system and unique inside the archive.
fn unique_name(name: &str, used: &mut HashSet<String>) -> String {
    let clean: String = name
        .chars()
        .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control() { '_' } else { c })
        .collect();
    let clean = clean.trim().trim_matches('.').to_string();
    let (stem, ext) = clean.rsplit_once('.').map(|(a, b)| (a.to_string(), b.to_string())).unwrap_or((clean.clone(), String::new()));
    let stem = if stem.is_empty() { "Untitled".to_string() } else { stem };
    let mut n = 1;
    loop {
        let candidate = if n == 1 { format!("{stem}.{ext}") } else { format!("{stem} ({n}).{ext}") };
        if used.insert(candidate.to_lowercase()) {
            return candidate;
        }
        n += 1;
    }
}

/// Write the originals into a ZIP, unchanged. Media files are already
/// compressed, so they are stored as they are (fast, and nothing is altered).
pub fn write_zip(app: &AppHandle, files: Vec<(PathBuf, String)>, dest: &Path) -> Result<usize> {
    if files.is_empty() {
        bail!("Nothing to export");
    }
    let part = dest.with_extension("zip.part");
    let total = files.len();
    let result = (|| -> Result<()> {
        let mut zip = zip::ZipWriter::new(BufWriter::new(File::create(&part).context("creating the ZIP file")?));
        let opts = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored)
            .large_file(true);
        let mut used = HashSet::new();
        for (i, (path, name)) in files.iter().enumerate() {
            let mut src = File::open(path).with_context(|| format!("reading {name}"))?;
            zip.start_file(unique_name(name, &mut used), opts)?;
            std::io::copy(&mut src, &mut zip)?;
            let _ = app.emit("export-progress", Progress { done: i + 1, total });
        }
        let mut w = zip.finish()?;
        w.flush()?;
        w.into_inner().map_err(|e| e.into_error())?.sync_all()?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    fs::rename(&part, dest).context("saving the ZIP file")?;
    Ok(total)
}
