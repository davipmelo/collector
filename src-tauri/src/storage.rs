//! Where a catalog lives (Google Drive, iCloud, Dropbox, OneDrive or a plain folder) and
//! whether its files are really on this computer or only in the cloud.
//!
//! Google Drive has no public way to ask whether a folder is marked "Available offline".
//! What can be checked is the result: on macOS a file kept only in the cloud is "dataless"
//! (the system flag SF_DATALESS), on Windows it carries the recall-on-access / offline
//! attributes. Reading those flags never downloads the file.

use serde::Serialize;
use std::path::Path;

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Drive,
    Icloud,
    Dropbox,
    Onedrive,
    Local,
}

pub fn provider(root: &Path) -> Provider {
    let p = root.to_string_lossy().to_lowercase().replace('\\', "/");
    if p.contains("/library/cloudstorage/googledrive-")
        || p.contains("/google drive/")
        || p.contains("/my drive/")
        || p.contains("/meu drive/")
        || p.contains("/mi unidad/")
    {
        Provider::Drive
    } else if p.contains("/library/mobile documents/") || p.contains("/icloud drive/") || p.contains("/icloud~") {
        Provider::Icloud
    } else if p.contains("dropbox") {
        Provider::Dropbox
    } else if p.contains("onedrive") {
        Provider::Onedrive
    } else {
        Provider::Local
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offline {
    pub provider: Provider,
    /// Files looked at (originals and thumbnails).
    pub checked: usize,
    /// Of those, how many are only in the cloud right now.
    pub cloud_only: usize,
}

#[cfg(target_os = "macos")]
fn is_cloud_only(path: &Path) -> bool {
    use std::os::macos::fs::MetadataExt;
    const SF_DATALESS: u32 = 0x4000_0000;
    std::fs::symlink_metadata(path)
        .map(|m| m.st_flags() & SF_DATALESS != 0)
        .unwrap_or(false)
}

#[cfg(windows)]
fn is_cloud_only(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    const OFFLINE: u32 = 0x1000;
    const RECALL_ON_OPEN: u32 = 0x40000;
    const RECALL_ON_DATA_ACCESS: u32 = 0x400000;
    std::fs::symlink_metadata(path)
        .map(|m| m.file_attributes() & (OFFLINE | RECALL_ON_OPEN | RECALL_ON_DATA_ACCESS) != 0)
        .unwrap_or(false)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn is_cloud_only(_path: &Path) -> bool {
    false
}

/// Looks at up to `limit` files under items/ and counts the ones not on this computer.
pub fn check_offline(root: &Path, limit: usize) -> Offline {
    let provider = provider(root);
    let mut checked = 0;
    let mut cloud_only = 0;
    if provider != Provider::Local {
        let Ok(dirs) = std::fs::read_dir(root.join("items")) else {
            return Offline { provider, checked, cloud_only };
        };
        'outer: for d in dirs.flatten() {
            let Ok(files) = std::fs::read_dir(d.path()) else { continue };
            for f in files.flatten() {
                checked += 1;
                if is_cloud_only(&f.path()) {
                    cloud_only += 1;
                }
                if checked >= limit {
                    break 'outer;
                }
            }
        }
    }
    Offline { provider, checked, cloud_only }
}
