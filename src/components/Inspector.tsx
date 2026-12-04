import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, FolderOpen, FolderPlus, RotateCcw, Trash2, Upload, X } from "../icons";
import { thumbUrl, type Folder, type Item } from "../api";
import { useStore } from "../store";
import { aspectLabel, dims, formatBytes, formatDuration, hostOf } from "../filter";
import { copyImage, copyFiles, exportZip, openSource, restore, reveal, trash } from "../actions";
import { FOLDER_COLORS, folderColor } from "../folderColor";
import { FlagPicker, LabelPicker, Popover, Stars } from "./common";

export function Inspector() {
  const selection = useStore((s) => s.selection);
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const selected = useMemo(() => {
    const set = new Set(selection);
    return items.filter((i) => set.has(i.id));
  }, [selection, items]);

  return (
    <aside className="sidebar right">
      <div className="side-scroll">
        {selected.length === 0 && (source.kind === "folder" ? <FolderPanel id={source.id} /> : <LibrarySummary />)}
        {selected.length === 1 && <Single item={selected[0]} />}
        {selected.length > 1 && <Multi items={selected} />}
      </div>
    </aside>
  );
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="insp-section">
      <div className="insp-head">
        <span>{title}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

function LibrarySummary() {
  const items = useStore((s) => s.items);
  const lib = useStore((s) => s.lib)!;
  const stats = useMemo(() => {
    let n = 0,
      size = 0,
      img = 0,
      vid = 0,
      gif = 0;
    for (const it of items) {
      if (it.deletedAt !== null) continue;
      n++;
      size += it.size;
      if (it.kind === "video") vid++;
      else if (it.kind === "gif") gif++;
      else img++;
    }
    return { n, size, img, vid, gif };
  }, [items]);
  return (
    <>
      <Section title="Library">
        <div className="lib-card">
          <div className="lib-card-name">{lib.name}</div>
          <div className="muted small break">{lib.path}</div>
        </div>
        <dl className="info">
          <dt>Items</dt>
          <dd>{stats.n.toLocaleString()}</dd>
          <dt>Images</dt>
          <dd>{stats.img.toLocaleString()}</dd>
          <dt>GIFs</dt>
          <dd>{stats.gif.toLocaleString()}</dd>
          <dt>Videos</dt>
          <dd>{stats.vid.toLocaleString()}</dd>
          <dt>Size</dt>
          <dd>{formatBytes(stats.size)}</dd>
        </dl>
      </Section>
      <div className="insp-hint">
        Select an item to see its details. Paste anything with <b>{navigator.userAgent.includes("Mac") ? "⌘V" : "Ctrl+V"}</b> or drop files here.
      </div>
    </>
  );
}

function TextField({
  value,
  placeholder,
  multiline,
  onCommit,
}: {
  value: string;
  placeholder: string;
  multiline?: boolean;
  onCommit: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v);
  const props = {
    value: v,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setV(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) (e.target as HTMLElement).blur();
      if (e.key === "Escape") {
        setV(value);
        setTimeout(() => (e.target as HTMLElement).blur());
      }
    },
  };
  return multiline ? <textarea className="field" rows={3} {...props} /> : <input className="field" {...props} />;
}

function TagEditor({ items }: { items: Item[] }) {
  const all = useStore((s) => s.items);
  const change = useStore((s) => s.change);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const ids = items.map((i) => i.id);
  const common = useMemo(() => {
    if (!items.length) return [];
    return items[0].tags.filter((t) => items.every((i) => i.tags.includes(t)));
  }, [items]);
  const suggestions = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of useStore.getState().tagList) m.set(t, 0);
    for (const it of all) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
    const query = q.trim().toLowerCase();
    return [...m.entries()]
      .filter(([t]) => !common.includes(t) && (!query || t.toLowerCase().includes(query)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([t]) => t);
  }, [all, q, common]);

  const add = (t: string) => {
    const tag = t.trim();
    if (!tag) return;
    change(ids, `tag:${tag}`, true);
    setQ("");
  };

  return (
    <div className="tag-editor">
      <div className="tag-list">
        {common.map((t) => (
          <span key={t} className="tag-chip on">
            <span onClick={() => useStore.getState().setSource({ kind: "tag", tag: t })}>{t}</span>
            <button onClick={() => change(ids, `tag:${t}`, false)}>
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <div className="tag-input-wrap">
        <input
          className="field"
          placeholder="Add tag…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(q);
            }
            if (e.key === "Escape") (e.target as HTMLElement).blur();
          }}
        />
        {focus && suggestions.length > 0 && (
          <div className="suggest">
            {suggestions.map((t) => (
              <button key={t} onMouseDown={(e) => (e.preventDefault(), add(t))}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FolderEditor({ items }: { items: Item[] }) {
  const folders = useStore((s) => s.folders);
  const change = useStore((s) => s.change);
  const [open, setOpen] = useState(false);
  const ids = items.map((i) => i.id);
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const pathOf = (id: string) => {
    const parts: string[] = [];
    let cur = byId.get(id);
    let guard = 0;
    while (cur && guard++ < 20) {
      parts.unshift(cur.name);
      cur = cur.parent ? byId.get(cur.parent) : undefined;
    }
    return parts.join(" / ");
  };
  const common = items.length ? items[0].folders.filter((f) => byId.has(f) && items.every((i) => i.folders.includes(f))) : [];
  const options = folders
    .filter((f) => !common.includes(f.id))
    .map((f) => ({ id: f.id, path: pathOf(f.id) }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return (
    <div className="folder-editor">
      {common.map((f) => (
        <div key={f} className="folder-chip">
          <FolderOpen size={13} />
          <span onClick={() => useStore.getState().setSource({ kind: "folder", id: f })}>{pathOf(f)}</span>
          <button onClick={() => change(ids, `folder:${f}`, false)}>
            <X size={11} />
          </button>
        </div>
      ))}
      <div className="pop-anchor">
        <button className="ghost-btn small" onClick={() => setOpen((o) => !o)} disabled={!folders.length}>
          <FolderPlus size={13} /> {folders.length ? "Add to folder" : "No folders yet"}
        </button>
        <Popover open={open} onClose={() => setOpen(false)} className="menu-pop">
          <div className="pop-scroll">
            {options.map((o) => (
              <button
                key={o.id}
                className="pop-row"
                onClick={() => {
                  change(ids, `folder:${o.id}`, true);
                  setOpen(false);
                }}
              >
                {o.path}
              </button>
            ))}
            {!options.length && <div className="muted pad">Already in every folder.</div>}
          </div>
        </Popover>
      </div>
    </div>
  );
}

function Marks({ items }: { items: Item[] }) {
  const change = useStore((s) => s.change);
  const ids = items.map((i) => i.id);
  const one = items.length === 1 ? items[0] : null;
  const same = <K extends keyof Item>(k: K) => (items.every((i) => i[k] === items[0][k]) ? items[0][k] : null);
  return (
    <Section title="Marks">
      <div className="marks">
        <Stars value={(same("rating") as number) ?? 0} onChange={(v) => change(ids, "rating", v)} size={19} />
        <FlagPicker value={(same("flag") as number) ?? 0} onChange={(v) => change(ids, "flag", v)} />
        <LabelPicker value={one ? one.label : (same("label") as string | null)} onChange={(v) => change(ids, "label", v)} />
      </div>
    </Section>
  );
}

function Single({ item }: { item: Item }) {
  const change = useStore((s) => s.change);
  const setFilters = useStore((s) => s.setFilters);
  const [w, h] = dims(item);
  const exif = item.media?.exif;
  const inTrash = item.deletedAt !== null;

  return (
    <>
      <div className="insp-title">
        <TextField value={item.name} placeholder="Name" onCommit={(v) => v.trim() && change([item.id], "name", v.trim())} />
        <div className="muted small">
          {item.ext.toUpperCase()} · {formatBytes(item.size)}
          {w ? ` · ${w} × ${h}` : ""}
          {item.createdAt ? (
            <span title={`Created ${new Date(item.createdAt).toLocaleString()}${fromText(item.createdFrom)}`}>
              {" · "}
              {formatDay(item.createdAt)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="insp-actions">
        {item.kind !== "video" && (
          <button className="ghost-btn small" onClick={() => copyImage(item)} title="Copy image to clipboard">
            <Copy size={13} /> Copy
          </button>
        )}
        <button className="ghost-btn small" onClick={() => reveal(item.id)} title="Show the original file">
          <FolderOpen size={13} /> Show file
        </button>
        {inTrash ? (
          <button className="ghost-btn small" onClick={() => restore([item.id])}>
            <RotateCcw size={13} /> Restore
          </button>
        ) : (
          <button className="ghost-btn small danger" onClick={() => trash([item.id])} title="Move to Trash">
            <Trash2 size={13} />
          </button>
        )}
      </div>

      <Marks items={[item]} />

      {!!item.media?.palette?.length && (
        <Section title="Colors">
          <div className="palette">
            {item.media.palette.map(([hex, share]) => (
              <button
                key={hex}
                style={{ background: hex, flexGrow: Math.max(share, 0.04) }}
                title={`${hex} · ${(share * 100).toFixed(0)}% — click to find similar colors`}
                onClick={() => setFilters({ colorHex: hex })}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Tags">
        <TagEditor items={[item]} />
      </Section>

      <Section title="Folders">
        <FolderEditor items={[item]} />
      </Section>

      <Section title="Notes">
        <TextField value={item.note ?? ""} placeholder="Write a note…" multiline onCommit={(v) => change([item.id], "note", v || null)} />
      </Section>

      <Section
        title="Source"
        action={
          item.sourceUrl ? (
            <button className="icon-btn tiny" title="Open link" onClick={() => openSource(item.sourceUrl!)}>
              <ExternalLink size={12} />
            </button>
          ) : null
        }
      >
        <TextField
          value={item.sourceUrl ?? ""}
          placeholder="https://…"
          onCommit={(v) => change([item.id], "sourceUrl", v.trim() || null)}
        />
        {item.sourceUrl && <div className="muted small">{hostOf(item.sourceUrl)}</div>}
      </Section>

      <Section title="Information">
        <dl className="info">
          <dt>Dimensions</dt>
          <dd>{w ? `${w} × ${h}` : "—"}</dd>
          <dt>Aspect</dt>
          <dd>{aspectLabel(w, h)}</dd>
          {item.kind === "video" && (
            <>
              <dt>Duration</dt>
              <dd>{formatDuration(item.duration ?? item.media?.dur) || "—"}</dd>
            </>
          )}
          <dt>Type</dt>
          <dd>
            {item.kind === "video" ? "Video" : item.kind === "gif" ? "GIF" : "Image"} ({item.ext.toUpperCase()})
          </dd>
          <dt>File size</dt>
          <dd>{formatBytes(item.size)}</dd>
          <dt>Added</dt>
          <dd>{new Date(item.importedAt).toLocaleString()}</dd>
          {item.createdAt && (
            <>
              <dt>Created</dt>
              <dd>
                {new Date(item.createdAt).toLocaleString()}
                {item.createdFrom && <span className="muted">{fromText(item.createdFrom)}</span>}
              </dd>
            </>
          )}
          {exif?.make && (
            <>
              <dt>Camera</dt>
              <dd>{[exif.make, exif.model].filter(Boolean).join(" ")}</dd>
            </>
          )}
          {exif?.lens && (
            <>
              <dt>Lens</dt>
              <dd>{exif.lens}</dd>
            </>
          )}
          {(exif?.focal || exif?.aperture || exif?.shutter || exif?.iso) && (
            <>
              <dt>Exposure</dt>
              <dd>{[exif.focal, exif.aperture, exif.shutter, exif.iso ? `ISO ${exif.iso}` : ""].filter(Boolean).join(" · ")}</dd>
            </>
          )}
        </dl>
      </Section>
    </>
  );
}

function Multi({ items }: { items: Item[] }) {
  const ids = items.map((i) => i.id);
  const inTrash = items.every((i) => i.deletedAt !== null);
  const totalSize = items.reduce((a, b) => a + b.size, 0);
  return (
    <>
      <div className="insp-title">
        <div className="multi-title">{items.length} items selected</div>
        <div className="muted small">{formatBytes(totalSize)} total</div>
      </div>
      <div className="insp-actions">
        <button className="ghost-btn small" onClick={() => copyFiles(ids)}>
          <Copy size={13} /> Copy files
        </button>
        <button className="ghost-btn small" onClick={() => exportZip(ids)} title="Save the originals into a ZIP file">
          <Upload size={13} /> ZIP
        </button>
        {inTrash ? (
          <button className="ghost-btn small" onClick={() => restore(ids)}>
            <RotateCcw size={13} /> Restore
          </button>
        ) : (
          <button className="ghost-btn small danger" onClick={() => trash(ids)}>
            <Trash2 size={13} /> Trash
          </button>
        )}
      </div>
      <Marks items={items} />
      <Section title="Tags in common">
        <TagEditor items={items} />
      </Section>
      <Section title="Folders in common">
        <FolderEditor items={items} />
      </Section>
      <div className="insp-hint">Changes here apply to all selected items.</div>
    </>
  );
}

function formatDay(t: number) {
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Where a creation date came from, in words. */
function fromText(from: string | null) {
  switch (from) {
    case "camera":
      return " (from camera)";
    case "web":
      return " (from the website)";
    case "file":
      return " (file date)";
    case "frame":
      return " (frame captured)";
    default:
      return "";
  }
}

/** Properties of the folder being viewed, when nothing is selected. */
function FolderPanel({ id }: { id: string }) {
  const folders = useStore((s) => s.folders);
  const items = useStore((s) => s.items);
  const lib = useStore((s) => s.lib)!;
  const thumbVersion = useStore((s) => s.thumbVersion);
  const changeFolder = useStore((s) => s.changeFolder);
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const folder = byId.get(id);

  const info = useMemo(() => {
    const kids = (pid: string) => folders.filter((f) => f.parent === pid);
    const all = new Set<string>([id]);
    const queue = [id];
    while (queue.length) for (const k of kids(queue.shift()!)) if (!all.has(k.id)) (all.add(k.id), queue.push(k.id));
    let direct = 0,
      total = 0,
      size = 0;
    let first: Item | null = null;
    for (const it of items) {
      if (it.deletedAt !== null) continue;
      if (it.folders.includes(id)) {
        direct++;
        if (!first && it.media?.thumb) first = it;
      }
      if (it.folders.some((f) => all.has(f))) {
        total++;
        size += it.size;
      }
    }
    return { direct, total, size, subfolders: all.size - 1, descendants: all, first };
  }, [folders, items, id]);

  if (!folder) return null;
  const color = folderColor(folder, byId);
  const coverItem = (folder.cover && items.find((i) => i.id === folder.cover && i.deletedAt === null)) || info.first;
  const cover = coverItem ? thumbUrl(lib, coverItem, thumbVersion) : null;
  const pathOf = (f: Folder) => {
    const parts: string[] = [];
    let cur: Folder | undefined = f;
    for (let g = 0; cur && g < 20; g++) {
      parts.unshift(cur.name);
      cur = cur.parent ? byId.get(cur.parent) : undefined;
    }
    return parts.join(" / ");
  };
  const parents = folders
    .filter((f) => !info.descendants.has(f.id))
    .map((f) => ({ id: f.id, path: pathOf(f) }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return (
    <>
      <FolderCover src={cover} pos={folder.coverPos} onChange={(p) => changeFolder(id, "coverPos", p)} />
      <div className="insp-title">
        <TextField value={folder.name} placeholder="Folder name" onCommit={(v) => v.trim() && changeFolder(id, "name", v.trim())} />
        <div className="muted small">
          {info.direct.toLocaleString()} item{info.direct === 1 ? "" : "s"}
          {info.subfolders ? ` · ${info.subfolders} subfolder${info.subfolders === 1 ? "" : "s"}` : ""} · {formatBytes(info.size)}
        </div>
      </div>

      <Section title="Color">
        <div className="folder-colors">
          <button
            className={`fc none ${!folder.color ? "on" : ""}`}
            title={color?.inherited ? "Same as the parent folder" : "No color"}
            onClick={() => changeFolder(id, "color", null)}
            style={!folder.color && color ? { background: color.hex } : undefined}
          >
            {!color && <X size={11} />}
          </button>
          {FOLDER_COLORS.map((c) => (
            <button
              key={c.key}
              className={`fc ${folder.color === c.key ? "on" : ""}`}
              style={{ background: c.hex }}
              title={c.name}
              onClick={() => changeFolder(id, "color", c.key)}
            />
          ))}
        </div>
        <div className="muted small">
          {folder.color ? "Subfolders without their own color use a lighter shade of this one." : color?.inherited ? "Using a lighter shade of the parent folder's color." : "No color."}
        </div>
      </Section>

      <Section title="Notes">
        <TextField value={folder.note ?? ""} placeholder="Write a note about this folder…" multiline onCommit={(v) => changeFolder(id, "note", v || null)} />
      </Section>

      <Section title="Location">
        <select className="field" value={folder.parent ?? ""} onChange={(e) => changeFolder(id, "parent", e.target.value || null)}>
          <option value="">Top level</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.path}
            </option>
          ))}
        </select>
      </Section>

      <Section
        title="Cover"
        action={
          folder.cover ? (
            <button
              className="icon-btn tiny"
              title="Use the first item again"
              onClick={() => changeFolder(id, "cover", null).then(() => changeFolder(id, "coverPos", null))}
            >
              <X size={12} />
            </button>
          ) : null
        }
      >
        <div className="muted small">
          {folder.cover ? "Chosen by you." : "The first item is used."} Right-click an item in this folder and choose “Set as Folder Cover” to change it. Drag the cover to reframe it; double-click to center it again.
        </div>
      </Section>

      <Section title="Information">
        <dl className="info">
          <dt>Items</dt>
          <dd>{info.direct.toLocaleString()}</dd>
          {info.subfolders > 0 && (
            <>
              <dt>With subfolders</dt>
              <dd>{info.total.toLocaleString()}</dd>
              <dt>Subfolders</dt>
              <dd>{info.subfolders}</dd>
            </>
          )}
          <dt>Total size</dt>
          <dd>{formatBytes(info.size)}</dd>
          {folder.createdAt && (
            <>
              <dt>Created</dt>
              <dd>{new Date(folder.createdAt).toLocaleString()}</dd>
            </>
          )}
        </dl>
      </Section>
      <div className="insp-actions">
        <button
          className="ghost-btn small"
          onClick={() => exportZip(items.filter((i) => i.deletedAt === null && i.folders.includes(id)).map((i) => i.id))}
        >
          <Upload size={13} /> Export folder as ZIP
        </button>
      </div>
    </>
  );
}

/** Parses "x% y%" into numbers; anything else means centered. */
function parsePos(pos: string | null): [number, number] {
  const m = pos?.match(/^(-?[\d.]+)% (-?[\d.]+)%$/);
  return m ? [Number(m[1]), Number(m[2])] : [50, 50];
}

/**
 * Full-width folder cover. Dragging it moves which part of the image shows in the crop
 * (saved as the folder's coverPos); double-click centers it again.
 */
function FolderCover({ src, pos, onChange }: { src: string | null; pos: string | null; onChange: (pos: string | null) => void }) {
  const [live, setLive] = useState<[number, number] | null>(null);
  const [x, y] = live ?? parsePos(pos);
  if (!src) {
    return (
      <div className="folder-cover empty">
        <FolderOpen size={34} />
      </div>
    );
  }
  const onPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (e.button !== 0) return;
    const img = e.currentTarget;
    const box = img.getBoundingClientRect();
    const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    // How far the image sticks out of the frame on each axis, in screen pixels.
    const overX = img.naturalWidth * scale - box.width;
    const overY = img.naturalHeight * scale - box.height;
    if (overX < 1 && overY < 1) return;
    const start = { px: e.clientX, py: e.clientY, x, y };
    let last: [number, number] = [x, y];
    img.setPointerCapture(e.pointerId);
    const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
    const move = (ev: PointerEvent) => {
      last = [
        overX >= 1 ? clamp(start.x - ((ev.clientX - start.px) / overX) * 100) : start.x,
        overY >= 1 ? clamp(start.y - ((ev.clientY - start.py) / overY) * 100) : start.y,
      ];
      setLive(last);
    };
    const up = () => {
      img.removeEventListener("pointermove", move);
      img.removeEventListener("pointerup", up);
      img.removeEventListener("pointercancel", up);
      if (last[0] !== start.x || last[1] !== start.y) {
        Promise.resolve(onChange(`${last[0]}% ${last[1]}%`)).finally(() => setLive(null));
      } else setLive(null);
    };
    img.addEventListener("pointermove", move);
    img.addEventListener("pointerup", up);
    img.addEventListener("pointercancel", up);
  };
  return (
    <div className={`folder-cover ${live ? "dragging" : ""}`} title="Drag to reframe the cover · double-click to center">
      <img
        src={src}
        alt=""
        draggable={false}
        style={{ objectPosition: `${x}% ${y}%` }}
        onPointerDown={onPointerDown}
        onDoubleClick={() => pos && onChange(null)}
      />
    </div>
  );
}
