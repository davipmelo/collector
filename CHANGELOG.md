# Changelog

Versions follow `MAJOR.MINOR.PATCH`. While the app is in early development it stays on `0.0.x`.

## 0.0.2 — 2026-12-03

- Light theme, plus a "Match system" option (Settings → Appearance). Dark stays the default.
- Fixed the installer build: JavaScript and Rust Tauri packages are now on matching versions.

## 0.0.1 — 2026-12-03

First version.

### Library and sync
- The library is a folder (`Name.library`) that can live inside Google Drive.
- Originals are stored byte for byte, never resized or recompressed.
- Every change goes into a log written only by the computer that made it, so two computers never edit the same file. Both can be open at the same time.
- The local search index lives outside the library and is rebuilt from the logs if it is lost.
- Daily snapshots of all metadata (last 30 days kept per computer).

### Adding things
- Paste with Ctrl/Cmd+V: copied files, images copied in a browser (downloads the original from its link when possible, upgrading Pinterest and X/Twitter links to full size), or an image link.
- Import files or whole folders, or drop files on the window (onto a folder in the sidebar to file them there).
- Identical files are detected and skipped.
- Formats: JPG, PNG, GIF, WebP, BMP, TIFF, AVIF, HEIC, SVG, ICO, MP4, MOV, M4V, WebM, MKV, AVI.

### Browsing
- Mosaic view with adjustable size, and single-item view with zoom (scroll wheel, double click) and pan.
- Videos and GIFs play on hover, or always loop muted (Settings).
- Left panel: All items, Recently added, Uncategorized, Untagged, Possible duplicates, Trash, folders and subfolders, tags.
- Right panel: name, stars, pick/reject, color label, color palette, tags, folders, notes, source link, dimensions, EXIF.
- Filter bar: text, rating, flag, label, type, shape (portrait, landscape, square, panorama), dominant color, tone (B&W, colorful, warm, cool, light, dark), exact color with tolerance, tags, minimum size, source website.
- Sort by date added, date created, rating, name, size, or shuffle.

### Getting things out
- Right click → Copy Image (full resolution) to paste into Canva, Docs, Figma…
- Copy File, and drag items out of the app to any app or folder.
- Show in Explorer/Finder, open source link.

### Shortcuts
- `0`–`5` stars, `P` pick, `X` reject, `U` unflag, `6`–`9` color labels
- `Enter`/`Space` open or close an item, `G` mosaic, `E` single view, arrows to move
- `Ctrl/Cmd+V` paste, `Ctrl/Cmd+C` copy, `Ctrl/Cmd+A` select all, `Ctrl/Cmd+I` import, `Ctrl/Cmd+F` search
- `Delete` move to Trash, `Tab` hide/show side panels
