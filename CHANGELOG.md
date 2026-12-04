# Changelog

Versions follow `MAJOR.MINOR.PATCH`. While the app is in early development it stays on `0.0.x`.

## 0.1.2 — 2026-12-04

### New
- **Zoom the mosaic from the mouse**: ⌘ + scroll on macOS, Alt + scroll on Windows. Scroll up for bigger thumbnails, down for smaller. The spot under the mouse stays in place.
- **Folders can include their subfolders**: Settings → Folders with subfolders → "Include subfolders". A folder then also shows everything in its subfolders, at any depth, each item once. The counts in the sidebar still count each folder on its own.
- **Edit the folder cover**: hover the cover and click **Edit**. Drag to move it and scroll (or use the slider) to zoom, then **Save** or **Cancel**. Enter saves, Esc cancels. Reset centers it again.
- **Hold Space and drag** to look around a zoomed image in the single view.
- Space plays and pauses a video in the single view.
- Release notes: every release on GitHub (and the update prompt in the app) now lists everything that was added, changed, removed and fixed.

### Changed
- **Single view zoom**: ⌘ + scroll on macOS, Alt + scroll on Windows. The scroll wheel alone no longer zooms. The image always stays centered and can only be moved where it is larger than the window, so it never drifts off.
- **Dragging items out** shows a small picture (at most 140 px) instead of the full thumbnail that covered the window. Several items show as a stack with the number of items.
- The **filter bar is always visible** in the mosaic (it hides in Focus mode, F).
- **Import and Export** swapped places in the top bar: Import first, then Export.
- **Thin** space between items is 6 px instead of 3 px.
- Videos and GIFs in the mosaic **loop on their own by default** (Settings → Video & GIF playback). Only the ones actually on screen play, and they pause while the window is hidden, to keep the app light.
- **Space no longer opens or closes the single view, and neither does Enter**. Use **E** (single item) and **G** (mosaic), as in Lightroom. Double-click and Esc still work.

### Removed
- The **Filters** button in the top bar (the filter bar no longer hides).

### Fixed
- **The app closed unexpectedly on macOS**, above all around videos. When a video stopped loading (scrolling past it, switching items, using the player), macOS raised an error that the app was built to survive but could not, because of how the app was compiled. The app now survives it on every system. Any other unexpected error is written to a log file instead of closing the app.
- Two other cases that could close the app: copying images from a web page whose HTML has certain accented capital letters, and dropping files with such letters in their name.
- **Videos in the single view were too big** in some windows, hiding the player controls at the bottom. They now always fit, controls included.
- **Videos in the mosaic froze** now and then even with looping on. A frozen video is detected and restarted on its own.
- With both side panels hidden (Tab), the macOS window buttons (red, yellow, green) covered the top bar. The top bar now leaves room for them, and Focus mode keeps a strip free at the top.

## 0.1.1 — 2026-12-04

### New
- **Possible Duplicates, rebuilt.** In the mosaic view every group is a row showing which items belong together, with size, resolution, format and date, and a "Best quality" mark. In the single view you compare one group at a time, large, with arrows to move between groups.
  - **Keep this one**: the others go to Trash, and the item you keep takes over their tags, folders, highest rating, notes, source link, flag and color label.
  - **Not duplicates**: the group leaves the list and is never suggested again (synced to your other computers).
- **Identical files are imported** instead of skipped. Collector tells you, and they show up in Possible Duplicates for you to decide.
- **Gallery background**: right-click an empty part of the gallery → Background, and pick the theme default, white, three grays or black. It applies to the mosaic and the single view.
- **Settings → Mosaic**: rounded corners (None, Small, Medium, Large) and space between items (None, Thin, Normal, Wide).
- **Folder cover zoom**: scroll on the cover to zoom in, then drag it to frame it. Double-click resets it.
- Click the arrow next to the sort name to reverse the order. The sort menu says what each order means ("Newest first", "A to Z"…).

### Fixed
- Dragging the folder cover did nothing when the image already fit the frame.
- The Location list in the folder panel is now drawn by the app, so it follows the dark theme.
- The ascending and descending sort icons were swapped.
- Deleting in the single view left an empty screen. It now shows the next item (or the previous one at the end).
- Possible Duplicates no longer chains unrelated images into one big group.
- A view with no items and no filters said "Try removing some filters".

## 0.1.0 — 2026-12-04

### New
- **New icon**: a yellow archive box, the box where your visual references live.
- **Reframe a folder cover**: drag the cover in the folder panel to choose which part shows. Double-click centers it again.
- **Amount** slider in the Exact color filter: find images where the color covers a little, some, half or most of the picture, not just images that contain it.
- **New color picker** for Exact color, in the app's own style: color square, hue bar, hex field and your last used colors.
- A vertical line joins each folder to its subfolders in the sidebar.

### Changed
- The mosaic size slider now moves in 7 steps, marked on the track, and the smallest size is smaller than before.
- The folder cover fills the whole width at the top of the right panel, without the colored border.
- Import now has the down-arrow icon and Export an up-arrow icon.
- The tag count sits next to "Tags" in the sidebar: "Tags (12)".

### Fixed
- Automatic updates: the 0.0.3 installers were never published because the release build failed, so there was nothing to update to. Fixed in the release setup.
- Transparent SVG, AVIF and HEIC images showed a dark box behind them in the mosaic. Their previews are redone once with transparency.
- The Location list in the folder panel opened with light colors in the dark theme.
- "Export folder as ZIP" in the folder panel had uneven space above and below.

## 0.0.3 — 2026-12-03

### New
- **Automatic updates.** Collector checks for a new version when it opens and every hour, and offers "Update and restart". Settings → Updates has a "Check now" button. Your library is never touched by an update.
- **Export** button next to Import: saves the originals of the selected items, unchanged, into a ZIP file. Also in the right-click menu, for a whole folder, and in the right panel.
- **Capture frame** in the single view of a video (button or `C`): saves the current frame at the video's full resolution as a new image, in the same folders and with the same tags and source link.
- **Drag images from the browser** into the window. The original is downloaded from its link (like pasting), and the source link is kept. Dropping on a folder in the sidebar files it there.
- **Folder panel**: click a folder (with nothing selected) to see and edit its name, color, notes and location, plus item and subfolder counts, total size and cover. "Set as Folder Cover" in the right-click menu.
- **Folder colors** (the 7 Effector colors). Subfolders without their own color use a lighter shade of their parent's.
- **"+" next to Tags** in the sidebar: create a tag before using it.
- **Creation date** in the right panel's top line. It comes from the camera (EXIF) when there is one, from the website for downloads, or from the file.
- **Focus mode**: `F` hides every panel so only the gallery or the image is shown. `F` or `Esc` brings them back.
- **Zoom bar** in the single view: Fit, 100%, −, +, and a percentage you can type. `Z` switches between Fit and 100%, `+`/`−` zoom.
- Right click on an empty part of the gallery: Paste, Import, New folder.

### Changed
- `Delete` now depends on where you are: in a folder it takes the item out of that folder, in a tag it removes that tag, elsewhere it moves to Trash. `Ctrl/Cmd+Delete` always moves to Trash.
- "Empty Trash" moved: right-click Trash in the sidebar, or use the button at the top of the Trash.
- Import is a single button that opens its menu (files, a folder, paste).
- Flat look, like Effector: solid yellow (#FFBB00) instead of gradients, plain black notifications, a flat app icon. Background grays unchanged.
- New icons (Phosphor, the same set as Effector).
- Leaving the single view returns the mosaic to exactly where it was. The "Mosaic" button in the single view was removed (use the toolbar, `G` or `Esc`).
- Tauri updated to 2.12.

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

(0.0.3 adds `F` focus mode, `Z` fit/100%, `C` capture frame, `Ctrl/Cmd+Delete` Trash from anywhere.)
