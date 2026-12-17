import { useEffect, useMemo, useRef, useState } from "react";
import { motionLevel } from "../motion";
import { ArrowsOut, ChevronDown, CaretUp, Copy, ExternalLink, ImagePlus, Pencil, RotateCw, Warning, SlidersHorizontal, FolderOpen, FolderPlus, RotateCcw, Trash2, Upload, X } from "../icons";
import { thumbSrc } from "../thumbCache";
import { api, thumbUrl, type CatalogStats, type Folder, type Item, type Kind, type Provider } from "../api";
import { useStore } from "../store";
import { lookFor, aspectLabel, brightnessOf, colorContrastOf, contrastOf, dims, formatBytes, formatDuration, hostOf, saturationOf } from "../filter";
import { SEARCH_ENGINES, copyImage, copyLink, copyFiles, openInApp, exportZip, openSource, replaceWithLarger, restore, reveal, searchByImage, trash } from "../actions";
import { FOLDER_COLORS, folderColor } from "../folderColor";
import { binMatcher, changeBin, describeRules, folderTree, parseRules } from "../bins";
import { useUi } from "../actions";
import { TagChip, TagEditor } from "./TagEditor";
import { relatedTags, sortGroups, tagById, tagByName, tagHex } from "../tags";
import { changeTag, changeTags, deleteTags, mergeTags, newTagGroup, promptMerge } from "../tagActions";
import { ask } from "@tauri-apps/plugin-dialog";
import { Star as StarOutline, ArrowsMerge } from "../icons";
import { FavoriteToggle, LabelPicker, Popover, Select, StarIcon, Stars } from "./common";
import { locale, t, tn } from "../i18n";
import { changeLinkPicture, refreshLinkItem } from "./LinkView";

export function Inspector() {
  const selection = useStore((s) => s.selection);
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const selected = useMemo(() => {
    const set = new Set(selection);
    return items.filter((i) => set.has(i.id));
  }, [selection, items]);

  // Fancy: the panel's content eases in when it changes to another item (Fast: it just changes,
  // since picking items is too frequent to animate every time).
  const scroll = useRef<HTMLDivElement>(null);
  const showing = selected.length === 1 ? selected[0].id : selected.length > 1 ? "many" : JSON.stringify(source);
  const firstShow = useRef(true);
  useEffect(() => {
    if (firstShow.current) return void (firstShow.current = false);
    if (motionLevel() !== "fancy") return;
    scroll.current?.animate(
      [
        { opacity: 0.4, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 200, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
    );
  }, [showing]);

  return (
    <aside className="sidebar right">
      <div className="side-scroll" ref={scroll}>
        {selected.length === 0 &&
          (source.kind === "multi" && source.tags.length > 1 ? (
            <TagsPanel ids={source.tags} />
          ) : source.kind === "folder" ? (
            <FolderPanel id={source.id} />
          ) : source.kind === "bin" ? (
            <BinPanel id={source.id} />
          ) : source.kind === "tag" ? (
            <TagPanel id={source.tag} />
          ) : (
            <LibrarySummary />
          ))}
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

const PROVIDER_NAME: Record<Provider, string> = {
  drive: "Google Drive",
  icloud: "iCloud Drive",
  dropbox: "Dropbox",
  onedrive: "OneDrive",
  get local() {
    return t("This computer");
  },
};

function relTime(ms: number | null | undefined) {
  if (!ms) return t("never");
  const d = Date.now() - ms;
  const min = Math.round(d / 60000);
  if (min < 1) return t("just now");
  if (min < 60) return t("{n} min ago", { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t("{n} h ago", { n: h });
  const days = Math.round(h / 24);
  if (days < 30) return tn(days, "{n} day ago", "{n} days ago");
  return new Date(ms).toLocaleDateString();
}

/** What the right panel shows when nothing is selected: an overview of the open catalog. */
function LibrarySummary() {
  const items = useStore((s) => s.items);
  const folders = useStore((s) => s.folders);
  const lib = useStore((s) => s.lib)!;
  const offline = useStore((s) => s.offline);
  const [meta, setMeta] = useState<CatalogStats | null>(null);
  const [metaRev, setMetaRev] = useState(0);
  useEffect(() => {
    api.catalogStats().then(setMeta).catch(() => setMeta(null));
  }, [lib.path, items.length, metaRev]);
  const computers = useMemo(() => groupComputers(meta?.devices ?? []), [meta]);

  const st = useMemo(() => {
    const now = Date.now();
    const out = {
      n: 0,
      size: 0,
      kinds: {
        image: { n: 0, size: 0 },
        gif: { n: 0, size: 0 },
        video: { n: 0, size: 0 },
        youtube: { n: 0, size: 0 },
        text: { n: 0, size: 0 },
        pdf: { n: 0, size: 0 },
        link: { n: 0, size: 0 },
      } as Record<Kind, { n: number; size: number }>,
      fav: 0,
      rated: 0,
      stars: [0, 0, 0, 0, 0, 0],
      uncategorized: 0,
      untagged: 0,
      week: 0,
      month: 0,
      trash: 0,
      trashSize: 0,
      tags: new Set<string>(),
      lastAdded: 0,
    };
    for (const it of items) {
      if (it.deletedAt !== null) {
        out.trash++;
        out.trashSize += it.size;
        continue;
      }
      out.n++;
      out.size += it.size;
      const k = out.kinds[it.kind] ?? out.kinds.image;
      k.n++;
      k.size += it.size;
      if (it.flag === 1) out.fav++;
      out.stars[Math.max(0, Math.min(5, it.rating))]++;
      if (it.rating > 0) out.rated++;
      if (!it.folders.length) out.uncategorized++;
      if (!it.tags.length) out.untagged++;
      for (const t of it.tags) out.tags.add(t);
      const age = now - it.importedAt;
      if (age < 7 * 86400000) out.week++;
      if (age < 30 * 86400000) out.month++;
      out.lastAdded = Math.max(out.lastAdded, it.importedAt);
    }
    return out;
  }, [items]);

  const kinds = [
    { key: "image", label: t("Images"), cls: "k-image", ...st.kinds.image },
    { key: "gif", label: t("GIFs"), cls: "k-gif", ...st.kinds.gif },
    { key: "video", label: t("Videos"), cls: "k-video", ...st.kinds.video },
    { key: "youtube", label: "YouTube", cls: "k-youtube", ...st.kinds.youtube },
    { key: "text", label: t("Texts"), cls: "k-text", ...st.kinds.text },
    { key: "pdf", label: "PDFs", cls: "k-pdf", ...st.kinds.pdf },
    { key: "link", label: t("Links"), cls: "k-link", ...st.kinds.link },
  ].filter((k) => k.n > 0 || k.key === "image");
  const maxStars = Math.max(1, ...st.stars.slice(1));
  const provider = meta?.provider ?? offline?.provider ?? "local";
  const go = (source: Parameters<ReturnType<typeof useStore.getState>["setSource"]>[0]) => useStore.getState().setSource(source);

  return (
    <div className="cat">
      <div className="cat-hero">
        <div className="cat-name" title={lib.name}>
          {lib.name}
        </div>
        <button className="cat-where" title={`${lib.path}\n${t("Click to show it")}`} onClick={() => api.revealLibrary().catch(() => {})}>
          <span className={`cat-provider p-${provider}`}>{PROVIDER_NAME[provider]}</span>
          <span className="cat-path">{lib.path}</span>
        </button>
        {provider !== "local" && offline && offline.checked > 0 && (
          <div className={`cat-offline ${offline.cloudOnly ? "warn" : "ok"}`}>
            {offline.cloudOnly
              ? t("{n} of {total} files are only in the cloud", { n: offline.cloudOnly, total: offline.checked })
              : t("All files are on this computer")}
          </div>
        )}
      </div>

      <div className="cat-tiles">
        <div className="cat-tile">
          <b>{st.n.toLocaleString()}</b>
          <span>{t("Items")}</span>
        </div>
        <div className="cat-tile">
          <b>{formatBytes(st.size)}</b>
          <span>{t("On disk")}</span>
        </div>
        <div className="cat-tile">
          <b>{folders.length.toLocaleString()}</b>
          <span>{t("Folders")}</span>
        </div>
        <div className="cat-tile">
          <b>{st.tags.size.toLocaleString()}</b>
          <span>{t("Tags")}</span>
        </div>
      </div>

      <Section title={t("Content")}>
        <div className="cat-bar">
          {kinds.map((k) =>
            k.n ? <i key={k.key} className={k.cls} style={{ flexGrow: k.n }} title={`${k.label}: ${k.n.toLocaleString()}`} /> : null,
          )}
          {!st.n && <i className="cat-bar-empty" style={{ flexGrow: 1 }} />}
        </div>
        <div className="cat-legend">
          {kinds.map((k) => (
            <div key={k.key} className="cat-legend-row">
              <i className={k.cls} />
              <span className="lbl">{k.label}</span>
              <span className="num">{k.n.toLocaleString()}</span>
              <span className="sub">{formatBytes(k.size)}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title={t("Organization")}>
        <div className="cat-rows">
          <button className="cat-row" onClick={() => go({ kind: "favorites" })}>
            <span>{t("Favorites")}</span>
            <b>{st.fav.toLocaleString()}</b>
          </button>
          <button className="cat-row" onClick={() => go({ kind: "uncategorized" })}>
            <span>{t("Not in a folder")}</span>
            <b>{st.uncategorized.toLocaleString()}</b>
          </button>
          <button className="cat-row" onClick={() => go({ kind: "untagged" })}>
            <span>{t("Without tags")}</span>
            <b>{st.untagged.toLocaleString()}</b>
          </button>
          <button className="cat-row" onClick={() => go({ kind: "trash" })}>
            <span>{t("In Trash")}</span>
            <b>
              {st.trash.toLocaleString()}
              {st.trash > 0 && <em>{formatBytes(st.trashSize)}</em>}
            </b>
          </button>
        </div>
      </Section>

      <Section title={t("Ratings · {n} rated", { n: st.rated })}>
        <div className="cat-stars">
          {[5, 4, 3, 2, 1].map((r) => (
            <div key={r} className="cat-star-row">
              <span className="cat-star-lbl">
                {r}
                <StarIcon filled size={10} />
              </span>
              <span className="cat-star-track">
                <i style={{ width: `${(st.stars[r] / maxStars) * 100}%` }} />
              </span>
              <span className="cat-star-num">{st.stars[r].toLocaleString()}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title={t("Activity")}>
        <div className="cat-rows">
          <button className="cat-row" onClick={() => go({ kind: "recent" })}>
            <span>{t("Added this week")}</span>
            <b>{st.week.toLocaleString()}</b>
          </button>
          <div className="cat-row">
            <span>{t("Added this month")}</span>
            <b>{st.month.toLocaleString()}</b>
          </div>
          <div className="cat-row">
            <span>{t("Last added")}</span>
            <b>{st.lastAdded ? relTime(st.lastAdded) : "—"}</b>
          </div>
          {meta?.createdAt && (
            <div className="cat-row">
              <span>{t("Created")}</span>
              <b>{new Date(meta.createdAt).toLocaleDateString()}</b>
            </div>
          )}
        </div>
      </Section>

      {computers.length > 0 && (
        <Section title={computers.length > 1 ? t("Synced on {n} computers", { n: computers.length }) : t("Computers")}>
          <div className="cat-devices">
            {computers.map((d) => (
              <DeviceRow key={d.id} device={d} onRenamed={() => setMetaRev((n) => n + 1)} />
            ))}
          </div>
        </Section>
      )}

      <div className="insp-hint">
        {t("Select an item to see its details. Paste anything with")} <b>{navigator.userAgent.includes("Mac") ? "⌘V" : "Ctrl+V"}</b> {t("or drop files here.")}
      </div>
    </div>
  );
}

type Device = CatalogStats["devices"][number];
type Computer = Device & { ids: string[] };

/**
 * The computers to list: ids with the same name are one computer. A computer gets a new id when
 * Collector starts over without its settings (reinstalled, settings deleted), and the old id stays
 * in the catalog; showing both made the same computer appear twice. The row takes the most recent
 * change of the group, and is "this computer" if any of its ids is. Unnamed ids stay apart.
 */
function groupComputers(devices: Device[]): Computer[] {
  const groups = new Map<string, Device[]>();
  for (const d of devices) {
    const key = d.name?.trim() ? `n:${d.name.trim().toLowerCase()}` : `i:${d.id}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const out = [...groups.values()].map((g): Computer => {
    const main = g.find((d) => d.this) ?? g.reduce((a, b) => ((b.lastChange ?? 0) > (a.lastChange ?? 0) ? b : a));
    const last = Math.max(...g.map((d) => d.lastChange ?? 0));
    return { ...main, lastChange: last || null, ids: g.map((d) => d.id) };
  });
  return out.sort((a, b) => Number(b.this) - Number(a.this) || (b.lastChange ?? 0) - (a.lastChange ?? 0));
}

/** A computer that syncs the catalog. Its name can be changed (double-click or the pencil);
 *  the name is saved in the catalog, so every computer shows the same one. */
function DeviceRow({ device: d, onRenamed }: { device: Computer; onRenamed: () => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState("");
  const fallback = d.this ? t("This computer") : t("Computer {id}", { id: d.id.slice(0, 6) });
  const name = d.name?.trim() || fallback;
  const start = () => {
    setV(d.name ?? "");
    setEditing(true);
  };
  const commit = async () => {
    setEditing(false);
    const next = v.trim();
    if (next === (d.name ?? "")) return;
    try {
      // Every id of this computer, so an old one doesn't show up again under the old name.
      await api.applyChanges(d.ids.map((id) => ({ x: "device", e: id, f: "name", v: next || null })));
      onRenamed();
    } catch (e) {
      useStore.getState().toast(String(e), "error");
    }
  };
  return (
    <div className={`cat-device ${d.this ? "this" : ""}`} title={`ID ${d.ids.join(", ")}`}>
      <span className="dot" />
      {editing ? (
        <input
          className="field small"
          autoFocus
          value={v}
          placeholder={fallback}
          onChange={(e) => setV(e.target.value)}
          onBlur={commit}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLElement).blur();
            if (e.key === "Escape") (e.stopPropagation(), setEditing(false));
          }}
        />
      ) : (
        <span className="lbl" onDoubleClick={start}>
          {name}
          <button className="cat-device-edit" title={t("Rename this computer")} onClick={start}>
            <Pencil size={11} />
          </button>
        </span>
      )}
      <span className="sub">
        {d.this && d.name && <span className="this-note">{t("This computer")} · </span>}
        {d.lastChange ? relTime(d.lastChange) : t("no changes yet")}
      </span>
    </div>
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
          <FolderPlus size={13} /> {folders.length ? t("Add to folder") : t("No folders yet")}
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
            {!options.length && <div className="muted pad">{t("Already in every folder.")}</div>}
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
    <Section title={t("Marks")}>
      <div className="marks">
        <Stars value={(same("rating") as number) ?? 0} onChange={(v) => change(ids, "rating", v)} size={19} />
        <FavoriteToggle value={items.every((i) => i.flag === 1)} onChange={(v) => change(ids, "flag", v ? 1 : 0)} />
        <LabelPicker value={one ? one.label : (same("label") as string | null)} onChange={(v) => change(ids, "label", v)} />
      </div>
    </Section>
  );
}

/**
 * Under Source: search the web for the same picture (to find it larger), and put a larger
 * version in the item's place.
 */
function FindLarger({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const canReplace = item.kind !== "youtube" && item.deletedAt === null;
  return (
    <div className="find-larger">
      <div className="find-label muted small">{t("Search by image")}</div>
      <div className="find-engines">
        {SEARCH_ENGINES.map((e) => (
          <button key={e.key} className="ghost-btn small" onClick={() => searchByImage(item, e.key)} title={t("Look for this picture on {site}", { site: e.label })}>
            {e.label}
          </button>
        ))}
      </div>
      {canReplace && (
        <div className="pop-anchor">
          <button className="ghost-btn small find-replace" onClick={() => setOpen((o) => !o)} title={t("Keeps the name, tags, folders, stars, notes and everything else; the old file goes to the Trash")}>
            <ArrowsOut size={13} /> {t("Replace with larger version")}
          </button>
          <Popover open={open} onClose={() => setOpen(false)} className="menu-pop">
            <button
              className="pop-row"
              onClick={() => {
                setOpen(false);
                replaceWithLarger(item, "file");
              }}
            >
              {t("Choose a file…")}
            </button>
            <button
              className="pop-row"
              onClick={() => {
                setOpen(false);
                replaceWithLarger(item, "clipboard");
              }}
            >
              {t("Paste from the clipboard")}
            </button>
          </Popover>
        </div>
      )}
    </div>
  );
}

/** A page size in points, in millimeters (and inches), with its paper name when it has one. */
function pageSize(w: number, h: number) {
  const mm = (pt: number) => Math.round((pt * 25.4) / 72);
  const papers: [string, number, number][] = [
    ["A3", 842, 1191],
    ["A4", 595, 842],
    ["A5", 420, 595],
    ["Letter", 612, 792],
    ["Legal", 612, 1008],
    ["Tabloid", 792, 1224],
  ];
  const [a, b] = w < h ? [w, h] : [h, w];
  const paper = papers.find(([, pw, ph]) => Math.abs(pw - a) <= 3 && Math.abs(ph - b) <= 3)?.[0];
  const inch = (pt: number) => (pt / 72).toFixed(1).replace(/\.0$/, "");
  return `${mm(w)} × ${mm(h)} mm (${inch(w)} × ${inch(h)} in)${paper ? ` · ${paper}${w > h ? ` ${t("landscape")}` : ""}` : ""}`;
}

function typeName(item: Item) {
  switch (item.kind) {
    case "video":
      return t("Video");
    case "gif":
      return "GIF";
    case "youtube":
      return "YouTube";
    case "text":
      return t("Text");
    case "pdf":
      return t("PDF document");
    case "link":
      return t("Web link");
    default:
      return t("Image");
  }
}

function Single({ item }: { item: Item }) {
  const change = useStore((s) => s.change);
  const setFilters = useStore((s) => s.setFilters);
  const isDoc = item.kind === "pdf" || item.kind === "link";
  const [w, h] = isDoc ? [0, 0] : dims(item);
  const m = item.media;
  const exif = item.media?.exif;
  const inTrash = item.deletedAt !== null;

  return (
    <>
      <Preview items={[item]} />
      <div className="insp-title">
        <TextField value={item.name} placeholder={t("Name")} onCommit={(v) => v.trim() && change([item.id], "name", v.trim())} />
        <div className="muted small">
          {item.kind === "youtube"
            ? "YouTube"
            : item.kind === "link"
              ? m?.site || hostOf(item.sourceUrl ?? "")
              : `${item.ext.toUpperCase()} · ${formatBytes(item.size)}`}
          {w ? ` · ${w} × ${h}` : ""}
          {item.kind === "pdf" && m?.pages ? ` · ${tn(m.pages, "1 page", "{n} pages")}` : ""}
          {item.createdAt ? (
            <span title={t("Created {when}", { when: new Date(item.createdAt).toLocaleString() }) + fromText(item.createdFrom)}>
              {" · "}
              {formatDay(item.createdAt)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="insp-actions">
        {item.kind === "link" ? (
          <>
            <button className="ghost-btn small" disabled={!item.sourceUrl} onClick={() => openSource(item.sourceUrl!)} title={t("Open in Browser")}>
              <ExternalLink size={13} /> {t("Open")}
            </button>
            <button className="ghost-btn small" disabled={!item.sourceUrl} onClick={() => copyLink(item.sourceUrl!)} title={t("Copy Link")}>
              <Copy size={13} /> {t("Copy")}
            </button>
          </>
        ) : item.kind === "pdf" ? (
          <>
            <button className="ghost-btn small" onClick={() => openInApp(item.id)} title={t("Open in Default App")}>
              <ExternalLink size={13} /> {t("Open")}
            </button>
            <button className="ghost-btn small" onClick={() => copyImage(item)} title={t("Copy the PDF file")}>
              <Copy size={13} /> {t("Copy")}
            </button>
          </>
        ) : (
          item.kind !== "video" && (
            <button className="ghost-btn small" onClick={() => copyImage(item)} title={t("Copy image to clipboard")}>
              <Copy size={13} /> {t("Copy")}
            </button>
          )
        )}
        <button className="ghost-btn small" onClick={() => reveal(item.id)} title={t("Show the original file")}>
          <FolderOpen size={13} /> {t("Show file")}
        </button>
        {inTrash ? (
          <button className="ghost-btn small" onClick={() => restore([item.id])}>
            <RotateCcw size={13} /> {t("Restore")}
          </button>
        ) : (
          <button className="ghost-btn small danger" onClick={() => trash([item.id])} title={t("Move to Trash")}>
            <Trash2 size={13} />
          </button>
        )}
      </div>

      <Marks items={[item]} />

      {!!item.media?.palette?.length && (
        <Section title={t("Colors")}>
          <div className="palette">
            {item.media.palette.map(([hex, share]) => (
              <button
                key={hex}
                style={{ background: hex, flexGrow: Math.max(share, 0.04) }}
                title={t("{hex} · {p}% — click to find similar colors", { hex, p: (share * 100).toFixed(0) })}
                onClick={() => {
                  setFilters(lookFor(hex));
                  // The results are in the mosaic: leave the single view to show them.
                  useStore.getState().setView("mosaic");
                }}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title={t("Tags")}>
        <TagEditor items={[item]} />
      </Section>

      <Section title={t("Folders")}>
        <FolderEditor items={[item]} />
      </Section>

      <Section title={t("Notes")}>
        <TextField value={item.note ?? ""} placeholder={t("Write a note…")} multiline onCommit={(v) => change([item.id], "note", v || null)} />
      </Section>

      {item.kind === "link" && (
        <Section title={t("Page")}>
          {m?.linkError ? (
            <div className="link-error">
              <Warning size={13} />
              <span>
                {t("The page could not be read:")} <span className="muted">{m.linkError}</span>
              </span>
            </div>
          ) : m?.desc ? (
            <p className="insp-desc">{m.desc}</p>
          ) : (
            <p className="muted small">{t("The page has no description.")}</p>
          )}
          <div className="insp-row-buttons">
            <button className="ghost-btn small" onClick={() => refreshLinkItem(item.id)} title={t("Read the page again: title, description, picture")}>
              <RotateCw size={13} /> {m?.linkError ? t("Try Again") : t("Refresh")}
            </button>
            <button className="ghost-btn small" onClick={() => changeLinkPicture(item.id)}>
              <ImagePlus size={13} /> {m?.thumb ? t("Change Picture…") : t("Add Picture…")}
            </button>
            {m?.thumb && (
              <button className="ghost-btn small" title={t("Remove Picture")} onClick={() => changeLinkPicture(item.id, true)}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </Section>
      )}

      <Section
        title={item.kind === "link" ? t("Address") : t("Source")}
        action={
          item.sourceUrl ? (
            <button className="icon-btn tiny" title={t("Open link")} onClick={() => openSource(item.sourceUrl!)}>
              <ExternalLink size={12} />
            </button>
          ) : null
        }
      >
        <TextField
          value={item.sourceUrl ?? ""}
          placeholder={t("https://…")}
          onCommit={(v) => change([item.id], "sourceUrl", v.trim() || null)}
        />
        {item.sourceUrl && <div className="muted small">{hostOf(item.sourceUrl)}</div>}
        {item.kind !== "text" && !isDoc && <FindLarger item={item} />}
      </Section>

      <Section title={t("Information")}>
        <dl className="info">
          {item.kind === "pdf" && (
            <>
              <dt>{t("Pages")}</dt>
              <dd>{m?.pages ?? (m?.locked ? t("Protected by a password") : m?.broken ? t("Unreadable") : "—")}</dd>
              {m?.pageW && m?.pageH ? (
                <>
                  <dt>{t("Page size")}</dt>
                  <dd>{pageSize(m.pageW, m.pageH)}</dd>
                </>
              ) : null}
              {m?.docTitle && (
                <>
                  <dt>{t("Title")}</dt>
                  <dd>{m.docTitle}</dd>
                </>
              )}
              {m?.author && (
                <>
                  <dt>{t("Author")}</dt>
                  <dd>{m.author}</dd>
                </>
              )}
              {m?.coverPage ? (
                <>
                  <dt>{t("Cover")}</dt>
                  <dd>{t("Page {n}", { n: m.coverPage })}</dd>
                </>
              ) : null}
              {item.docText !== undefined && item.docText !== null && (
                <>
                  <dt>{t("Text")}</dt>
                  <dd>{item.docText ? t("{n} words, found by search", { n: item.docText.split(/\s+/).filter(Boolean).length.toLocaleString() }) : t("None (a scan or pictures only)")}</dd>
                </>
              )}
            </>
          )}
          {item.kind === "link" && m?.fetchedAt ? (
            <>
              <dt>{t("Page read")}</dt>
              <dd>{new Date(m.fetchedAt).toLocaleString()}</dd>
            </>
          ) : null}
          {item.kind !== "text" && !isDoc && (
            <>
              <dt>{t("Dimensions")}</dt>
              <dd>{w ? `${w} × ${h}` : "—"}</dd>
              <dt>{t("Aspect")}</dt>
              <dd>{aspectLabel(w, h)}</dd>
            </>
          )}
          {item.kind === "video" && (
            <>
              <dt>{t("Duration")}</dt>
              <dd>{formatDuration(item.duration ?? item.media?.dur) || "—"}</dd>
            </>
          )}
          <dt>{t("Type")}</dt>
          <dd>
            {typeName(item)}
            {item.kind !== "link" && ` (${item.ext.toUpperCase()})`}
          </dd>
          {item.kind !== "link" && (
            <>
              <dt>{t("File size")}</dt>
              <dd>{formatBytes(item.size)}</dd>
            </>
          )}
          {brightnessOf(item) !== null && (
            <>
              <dt>{t("Look")}</dt>
              <dd title={t("The values the Look filter uses, from 0 to 100")}>
                {t("Brightness {b} · Saturation {s}", { b: brightnessOf(item)!, s: saturationOf(item) ?? "—" })}
                <br />
                {t("Contrast: light {c} · color {cc}", { c: contrastOf(item) ?? "—", cc: colorContrastOf(item) ?? "—" })}
              </dd>
            </>
          )}
          <dt>{t("Added")}</dt>
          <dd>{new Date(item.importedAt).toLocaleString()}</dd>
          {item.createdAt && (
            <>
              <dt>{t("Created")}</dt>
              <dd>
                {new Date(item.createdAt).toLocaleString()}
                {item.createdFrom && <span className="muted">{fromText(item.createdFrom)}</span>}
              </dd>
            </>
          )}
          {exif?.make && (
            <>
              <dt>{t("Camera")}</dt>
              <dd>{[exif.make, exif.model].filter(Boolean).join(" ")}</dd>
            </>
          )}
          {exif?.lens && (
            <>
              <dt>{t("Lens")}</dt>
              <dd>{exif.lens}</dd>
            </>
          )}
          {(exif?.focal || exif?.aperture || exif?.shutter || exif?.iso) && (
            <>
              <dt>{t("Exposure")}</dt>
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
      <Preview items={items} />
      <div className="insp-title">
        <div className="multi-title">{t("{n} items selected", { n: items.length })}</div>
        <div className="muted small">{t("{size} total", { size: formatBytes(totalSize) })}</div>
      </div>
      <div className="insp-actions">
        <button className="ghost-btn small" onClick={() => copyFiles(ids)}>
          <Copy size={13} /> {t("Copy files")}
        </button>
        <button className="ghost-btn small" onClick={() => exportZip(ids)} title={t("Save the originals into a ZIP file")}>
          <Upload size={13} /> ZIP
        </button>
        {inTrash ? (
          <button className="ghost-btn small" onClick={() => restore(ids)}>
            <RotateCcw size={13} /> {t("Restore")}
          </button>
        ) : (
          <button className="ghost-btn small danger" onClick={() => trash(ids)}>
            <Trash2 size={13} /> {t("Trash")}
          </button>
        )}
      </div>
      <Marks items={items} />
      <Section title={t("Tags in common")}>
        <TagEditor items={items} />
      </Section>
      <Section title={t("Folders in common")}>
        <FolderEditor items={items} />
      </Section>
      <div className="insp-hint">{t("Changes here apply to all selected items.")}</div>
    </>
  );
}

/**
 * The picture being edited, at the top of the panel: whole (never cropped), as large as the panel
 * allows. It folds away (the button on it, kept on this computer) to bring the fields up.
 */
function Preview({ items }: { items: Item[] }) {
  const open = useStore((s) => s.prefs.inspPreview);
  const toggle = () => useStore.getState().setPrefs({ inspPreview: !open });
  if (!open)
    return (
      <button className="insp-preview-show" onClick={toggle} title={t("Show the preview")}>
        <ChevronDown size={11} /> {t("Preview")}
      </button>
    );
  return (
    <div className="insp-preview-wrap">
      <PreviewPicture items={items} />
      <button className="insp-preview-hide" onClick={toggle} title={t("Hide the preview")}>
        <CaretUp size={12} />
      </button>
    </div>
  );
}

/** Several items show as a fanned stack of the first few. A click opens the item large. */
export function PreviewPicture({ items }: { items: Item[] }) {
  const lib = useStore((s) => s.lib)!;
  const shown = items.slice(0, 4);
  const srcs = shown.map((it) => {
    const u = thumbUrl(lib, it, it.media?.phash ?? 0);
    return u ? thumbSrc(u) : null;
  });
  if (items.length === 1) {
    const it = items[0];
    if (it.kind === "text") {
      return (
        <div className="insp-preview text" onClick={() => openLarge(it.id)} title={t("Open large (E)")}>
          <p>{(it.text ?? "").slice(0, 400) || t("Empty text")}</p>
        </div>
      );
    }
    // No picture (yet): the space stays, so the fields don't jump.
    if (!srcs[0]) return <div className="insp-preview empty" />;
    return (
      <div className="insp-preview" onClick={() => openLarge(it.id)} title={t("Open large (E)")}>
        <img src={srcs[0]} alt="" draggable={false} />
      </div>
    );
  }
  const pics = srcs.filter((x): x is string => !!x);
  if (!pics.length) return <div className="insp-preview empty" />;
  // Back to front, so the first item is on top.
  return (
    <div className="insp-preview stack">
      {pics
        .map((src, i) => (
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            style={{ transform: `translateX(${(i - (pics.length - 1) / 2) * 22}px) rotate(${(i - (pics.length - 1) / 2) * 5}deg)`, zIndex: pics.length - i }}
          />
        ))
        .reverse()}
      <span className="insp-preview-count">{items.length}</span>
    </div>
  );
}

function openLarge(id: string) {
  const s = useStore.getState();
  s.select([id], id, id);
  s.setView("single");
}

function formatDay(t: number) {
  return new Date(t).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}

/** Where a creation date came from, in words. */
function fromText(from: string | null) {
  switch (from) {
    case "camera":
      return ` ${t("(from camera)")}`;
    case "web":
      return ` ${t("(from the website)")}`;
    case "file":
      return ` ${t("(file date)")}`;
    case "frame":
      return ` ${t("(frame captured)")}`;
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
        <TextField value={folder.name} placeholder={t("Folder name")} onCommit={(v) => v.trim() && changeFolder(id, "name", v.trim())} />
        <div className="muted small">
          {tn(info.direct, "{n} item", "{n} items")}
          {info.subfolders ? ` · ${tn(info.subfolders, "{n} subfolder", "{n} subfolders")}` : ""} · {formatBytes(info.size)}
        </div>
      </div>

      <Section title={t("Color")}>
        <div className="folder-colors">
          <button
            className={`fc none ${!folder.color ? "on" : ""}`}
            title={color?.inherited ? t("Same as the parent folder") : t("No color")}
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
          {folder.color ? t("Subfolders without their own color use a lighter shade of this one.") : color?.inherited ? t("Using a lighter shade of the parent folder's color.") : t("No color.")}
        </div>
      </Section>

      <Section title={t("Notes")}>
        <TextField value={folder.note ?? ""} placeholder={t("Write a note about this folder…")} multiline onCommit={(v) => changeFolder(id, "note", v || null)} />
      </Section>

      <Section title={t("Location")}>
        <Select
          value={folder.parent ?? ""}
          options={[{ value: "", label: t("Top level") }, ...parents.map((p) => ({ value: p.id, label: p.path }))]}
          onChange={(v) => changeFolder(id, "parent", v || null)}
        />
      </Section>

      <Section
        title={t("Cover")}
        action={
          folder.cover ? (
            <button
              className="icon-btn tiny"
              title={t("Use the first item again")}
              onClick={() => changeFolder(id, "cover", null).then(() => changeFolder(id, "coverPos", null))}
            >
              <X size={12} />
            </button>
          ) : null
        }
      >
        <div className="muted small">
          {folder.cover ? t("Chosen by you.") : t("The first item is used.")} {t("Right-click an item in this folder and choose “Set as Folder Cover” to change it. Hover the cover and click Edit to move and zoom it.")}
        </div>
      </Section>

      <Section title={t("Information")}>
        <dl className="info">
          <dt>{t("Items")}</dt>
          <dd>{info.direct.toLocaleString()}</dd>
          {info.subfolders > 0 && (
            <>
              <dt>{t("With subfolders")}</dt>
              <dd>{info.total.toLocaleString()}</dd>
              <dt>{t("Subfolders")}</dt>
              <dd>{info.subfolders}</dd>
            </>
          )}
          <dt>{t("Total size")}</dt>
          <dd>{formatBytes(info.size)}</dd>
          {folder.createdAt && (
            <>
              <dt>{t("Created")}</dt>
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
          <Upload size={13} /> {t("Export folder as ZIP")}
        </button>
      </div>
    </>
  );
}

/** Properties of the tag being viewed, when nothing is selected. */
function TagPanel({ id }: { id: string }) {
  const tags = useStore((s) => s.tags);
  const tagGroups = useStore((s) => s.tagGroups);
  const items = useStore((s) => s.items);
  const lib = useStore((s) => s.lib)!;
  const thumbVersion = useStore((s) => s.thumbVersion);
  const tag = useMemo(() => tags.find((x) => x.id === id) ?? tagById(id), [tags, id]);

  const info = useMemo(() => {
    let n = 0,
      size = 0;
    let first: Item | null = null;
    for (const it of items) {
      if (it.deletedAt !== null || !it.tags.includes(id)) continue;
      n++;
      size += it.size;
      if (!first && it.media?.thumb) first = it;
    }
    return { n, size, first, related: relatedTags(id, items, 12) };
  }, [items, id]);

  if (!tag) return null;
  const hex = tagHex(id);
  const coverItem = (tag.cover && items.find((i) => i.id === tag.cover && i.deletedAt === null)) || info.first;
  const cover = coverItem ? thumbUrl(lib, coverItem, thumbVersion) : null;
  const custom = tag.color && tag.color.startsWith("#") ? tag.color : null;
  const groups = sortGroups(tagGroups);

  return (
    <>
      <FolderCover src={cover} pos={tag.coverPos} onChange={(p) => changeTag(id, "coverPos", p)} />
      <div className="insp-title">
        <TextField value={tag.name} placeholder={t("Tag name")} onCommit={(v) => v.trim() && renameTo(id, v.trim())} />
        <div className="muted small">
          {tn(info.n, "{n} item", "{n} items")} · {formatBytes(info.size)}
        </div>
      </div>

      <div className="insp-row-buttons">
        <button className={`fav-toggle ${tag.fav ? "on" : ""}`} onClick={() => changeTag(id, "fav", !tag.fav)} title={t("Favorite tags can be listed first in every tag list")}>
          <StarOutline size={16} weight={tag.fav ? "fill" : "regular"} />
          {tag.fav ? t("Favorite tag") : t("Add to favorite tags")}
        </button>
      </div>

      <Section title={t("Color")}>
        <div className="folder-colors">
          <button className={`fc none ${!tag.color ? "on" : ""}`} title={t("No color")} onClick={() => changeTag(id, "color", null)}>
            <X size={11} />
          </button>
          {FOLDER_COLORS.map((c) => (
            <button
              key={c.key}
              className={`fc ${tag.color === c.key ? "on" : ""}`}
              style={{ background: c.hex }}
              title={c.name}
              onClick={() => changeTag(id, "color", c.key)}
            />
          ))}
          <label className={`fc custom ${custom ? "on" : ""}`} title={t("Any color")} style={custom ? { background: custom } : undefined}>
            <input
              type="color"
              value={custom ?? hex ?? "#888888"}
              onChange={(e) => {
                const v = e.target.value;
                clearTimeout(colorTimer);
                colorTimer = window.setTimeout(() => changeTag(id, "color", v), 250);
              }}
            />
          </label>
        </div>
        <div className="muted small">{t("Shown on the tag in the left panel, on chips and in the list.")}</div>
      </Section>

      <Section title={t("Group")}>
        <Select
          value={tag.group ?? ""}
          options={[
            { value: "", label: t("No group") },
            ...groups.map((g) => ({ value: g.id, label: g.name })),
            { value: "__new", label: t("New group…") },
          ]}
          onChange={(v) => (v === "__new" ? newTagGroup([id]) : changeTag(id, "group", v || null))}
        />
      </Section>

      <Section title={t("Description")}>
        <TextField
          value={tag.note ?? ""}
          placeholder={t("What this tag means, in your words. Tagging's AI reads it to find the pictures that fit.")}
          multiline
          onCommit={(v) => changeTag(id, "note", v.trim() || null)}
        />
      </Section>

      {info.related.length > 0 && (
        <Section title={t("Often together")}>
          <div className="tag-list related">
            {info.related.map(([rid, n]) => (
              <span key={rid} className="related-tag" title={tn(n, "1 item has both", "{n} items have both")}>
                <TagChip id={rid} onClick={() => useStore.getState().setSource({ kind: "tag", tag: rid })} />
                <span className="muted small">{n}</span>
              </span>
            ))}
          </div>
        </Section>
      )}

      <Section
        title={t("Cover")}
        action={
          tag.cover ? (
            <button className="icon-btn tiny" title={t("Use the first item again")} onClick={() => changeTag(id, "cover", null).then(() => changeTag(id, "coverPos", null))}>
              <X size={12} />
            </button>
          ) : null
        }
      >
        <div className="muted small">
          {tag.cover ? t("Chosen by you.") : t("The first item is used.")} {t("Right-click an item with this tag and choose “Set as Tag Cover” to change it.")}
        </div>
      </Section>

      <Section title={t("Information")}>
        <dl className="info">
          <dt>{t("Items")}</dt>
          <dd>{info.n.toLocaleString()}</dd>
          <dt>{t("Total size")}</dt>
          <dd>{formatBytes(info.size)}</dd>
          {tag.lastUsed && (
            <>
              <dt>{t("Last used")}</dt>
              <dd>{new Date(tag.lastUsed).toLocaleString()}</dd>
            </>
          )}
          {tag.createdAt && (
            <>
              <dt>{t("Created")}</dt>
              <dd>{new Date(tag.createdAt).toLocaleString()}</dd>
            </>
          )}
        </dl>
      </Section>
      <div className="insp-actions">
        <button className="ghost-btn small" onClick={() => exportZip(items.filter((i) => i.deletedAt === null && i.tags.includes(id)).map((i) => i.id))}>
          <Upload size={13} /> {t("Export tag as ZIP")}
        </button>
        <button className="ghost-btn small" onClick={() => promptMerge([id])}>
          <ArrowsMerge size={13} /> {t("Merge with…")}
        </button>
        <button className="ghost-btn small danger" onClick={() => deleteTags([id])}>
          <Trash2 size={13} /> {t("Delete tag")}
        </button>
      </div>
    </>
  );
}

let colorTimer: number | undefined;

/** Several tags picked in the left panel (Ctrl/⌘ or Shift+click): change them all at once. */
function TagsPanel({ ids }: { ids: string[] }) {
  const tags = useStore((s) => s.tags);
  const tagGroups = useStore((s) => s.tagGroups);
  const items = useStore((s) => s.items);
  const list = useMemo(() => ids.map((id) => tags.find((x) => x.id === id) ?? tagById(id)).filter((x): x is NonNullable<typeof x> => !!x), [ids, tags]);
  const n = useMemo(() => items.filter((it) => it.deletedAt === null && ids.some((id) => it.tags.includes(id))).length, [items, ids]);
  if (!list.length) return null;
  const allFav = list.every((x) => x.fav);
  const same = <T,>(f: (x: (typeof list)[number]) => T): T | undefined => (list.every((x) => f(x) === f(list[0])) ? f(list[0]) : undefined);
  const color = same((x) => x.color ?? null);
  const group = same((x) => x.group ?? null);
  const groups = sortGroups(tagGroups);
  const custom = color && color.startsWith("#") ? color : null;
  return (
    <>
      <div className="insp-title">
        <div className="multi-title">{tn(list.length, "1 tag selected", "{n} tags selected")}</div>
        <div className="muted small">
          {list.map((x) => x.name).join(", ")} · {tn(n, "{n} item", "{n} items")}
        </div>
      </div>

      <div className="insp-row-buttons">
        <button className={`fav-toggle ${allFav ? "on" : ""}`} onClick={() => changeTags(ids, "fav", !allFav)}>
          <StarOutline size={16} weight={allFav ? "fill" : "regular"} />
          {allFav ? t("All favorite tags") : t("Add all to favorite tags")}
        </button>
      </div>

      <Section title={t("Color")}>
        <div className="folder-colors">
          <button className={`fc none ${color === null ? "on" : ""}`} title={t("No color")} onClick={() => changeTags(ids, "color", null)}>
            <X size={11} />
          </button>
          {FOLDER_COLORS.map((c) => (
            <button key={c.key} className={`fc ${color === c.key ? "on" : ""}`} style={{ background: c.hex }} title={c.name} onClick={() => changeTags(ids, "color", c.key)} />
          ))}
          <label className={`fc custom ${custom ? "on" : ""}`} title={t("Any color")} style={custom ? { background: custom } : undefined}>
            <input
              type="color"
              value={custom ?? "#888888"}
              onChange={(e) => {
                const v = e.target.value;
                clearTimeout(colorTimer);
                colorTimer = window.setTimeout(() => changeTags(ids, "color", v), 250);
              }}
            />
          </label>
        </div>
        {color === undefined && <div className="muted small">{t("These tags have different colors.")}</div>}
      </Section>

      <Section title={t("Group")}>
        <Select
          value={group === undefined ? "__mixed" : (group ?? "")}
          options={[
            ...(group === undefined ? [{ value: "__mixed", label: t("Different groups") }] : []),
            { value: "", label: t("No group") },
            ...groups.map((g) => ({ value: g.id, label: g.name })),
            { value: "__new", label: t("New group…") },
          ]}
          onChange={(v) => (v === "__mixed" ? undefined : v === "__new" ? newTagGroup(ids) : changeTags(ids, "group", v || null))}
        />
      </Section>

      <div className="insp-actions">
        <button className="ghost-btn small" onClick={() => promptMerge(ids)}>
          <ArrowsMerge size={13} /> {t("Merge…")}
        </button>
        <button className="ghost-btn small danger" onClick={() => deleteTags(ids)}>
          <Trash2 size={13} /> {t("Delete tags")}
        </button>
      </div>
      <div className="insp-hint">{t("Changes here apply to all selected tags. The gallery shows the items with all of them (or any: see the top bar).")}</div>
    </>
  );
}

/** Rename from the panel: a name another tag has asks to merge (see renameTag). */
async function renameTo(id: string, name: string) {
  const other = tagByName(name);
  if (other && other.id !== id) {
    const ok = await ask(t("There is already a tag “{name}”. Merge “{from}” into it?", { name: other.name, from: tagById(id)?.name ?? id }), {
      title: t("Merge tags"),
      kind: "info",
      okLabel: t("Merge"),
      cancelLabel: t("Cancel"),
    });
    if (ok) await mergeTags([id], other.id);
    return;
  }
  await changeTag(id, "name", name);
}

/** A smart bin selected in the sidebar: shown like a folder, with its rules instead of a location. */
function BinPanel({ id }: { id: string }) {
  const bins = useStore((s) => s.bins);
  const folders = useStore((s) => s.folders);
  const items = useStore((s) => s.items);
  const lib = useStore((s) => s.lib)!;
  const thumbVersion = useStore((s) => s.thumbVersion);
  const bin = bins.find((b) => b.id === id);

  const rules = useMemo(() => parseRules(bin?.rules), [bin?.rules]);
  const matching = useMemo(() => {
    if (!bin) return [];
    const match = binMatcher(rules, folderTree(folders));
    return items.filter((it) => it.deletedAt === null && match(it));
  }, [bin, rules, folders, items]);
  const lines = useMemo(() => {
    const names = new Map(folders.map((f) => [f.id, f.name]));
    return describeRules(rules, (fid) => names.get(fid) ?? t("a deleted folder"));
  }, [rules, folders]);

  if (!bin) return null;
  const size = matching.reduce((n, it) => n + it.size, 0);
  const coverItem = (bin.cover && items.find((i) => i.id === bin.cover && i.deletedAt === null)) || matching.find((i) => i.media?.thumb);
  const cover = coverItem ? thumbUrl(lib, coverItem, thumbVersion) : null;
  const editRules = () => useUi.getState().openBinEditor({ id: bin.id });

  return (
    <>
      <FolderCover src={cover} pos={bin.coverPos} onChange={(p) => changeBin(bin, "coverPos", p)} />
      <div className="insp-title">
        <TextField value={bin.name} placeholder={t("Smart bin name")} onCommit={(v) => v.trim() && changeBin(bin, "name", v.trim())} />
        <div className="muted small">
          {tn(matching.length, "{n} item", "{n} items")} · {formatBytes(size)}
        </div>
      </div>

      <Section title={t("Color")}>
        <div className="folder-colors">
          <button className={`fc none ${!bin.color ? "on" : ""}`} title={t("No color")} onClick={() => changeBin(bin, "color", null)}>
            <X size={11} />
          </button>
          {FOLDER_COLORS.map((c) => (
            <button
              key={c.key}
              className={`fc ${bin.color === c.key ? "on" : ""}`}
              style={{ background: c.hex }}
              title={c.name}
              onClick={() => changeBin(bin, "color", c.key)}
            />
          ))}
        </div>
      </Section>

      <Section title={t("Notes")}>
        <TextField value={bin.note ?? ""} placeholder={t("Write a note about this smart bin…")} multiline onCommit={(v) => changeBin(bin, "note", v || null)} />
      </Section>

      <Section
        title={t("Rules")}
        action={
          <button className="icon-btn tiny" title={t("Edit rules")} onClick={editRules}>
            <Pencil size={12} />
          </button>
        }
      >
        {lines.length ? (
          <ul className="bin-rules-text">
            {lines.map((l, i) => (
              <li key={i}>
                {i > 0 && <span className="muted">{rules.match === "all" ? `${t("and")} ` : `${t("or")} `}</span>}
                {l}
              </li>
            ))}
          </ul>
        ) : (
          <div className="muted small">{t("No rules yet, so it shows nothing.")}</div>
        )}
        <button className="ghost-btn small" onClick={editRules}>
          <SlidersHorizontal size={13} /> {t("Edit rules…")}
        </button>
      </Section>

      <Section
        title={t("Cover")}
        action={
          bin.cover ? (
            <button
              className="icon-btn tiny"
              title={t("Use the first item again")}
              onClick={() => changeBin(bin, "cover", null).then(() => changeBin(bin, "coverPos", null))}
            >
              <X size={12} />
            </button>
          ) : null
        }
      >
        <div className="muted small">
          {bin.cover ? t("Chosen by you.") : t("The first item is used.")} {t("Right-click an item in this smart bin and choose “Set as Smart Bin Cover” to change it. Hover the cover and click Edit to move and zoom it.")}
        </div>
      </Section>

      <Section title={t("Information")}>
        <dl className="info">
          <dt>{t("Items")}</dt>
          <dd>{matching.length.toLocaleString()}</dd>
          <dt>{t("Total size")}</dt>
          <dd>{formatBytes(size)}</dd>
          {bin.createdAt && (
            <>
              <dt>{t("Created")}</dt>
              <dd>{new Date(bin.createdAt).toLocaleString()}</dd>
            </>
          )}
        </dl>
      </Section>
      <div className="insp-actions">
        <button className="ghost-btn small" disabled={!matching.length} onClick={() => exportZip(matching.map((i) => i.id))}>
          <Upload size={13} /> {t("Export smart bin as ZIP")}
        </button>
      </div>
    </>
  );
}

/** Cover framing: focal point in % and zoom (1 = just fills the frame). */
type Frame = { x: number; y: number; z: number };

/** Parses "x% y%" or "x% y% zoom"; anything else means centered, no zoom. */
function parseFrame(pos: string | null): Frame {
  const m = pos?.match(/^(-?[\d.]+)% (-?[\d.]+)%(?: ([\d.]+))?$/);
  return m ? { x: Number(m[1]), y: Number(m[2]), z: m[3] ? Number(m[3]) : 1 } : { x: 50, y: 50, z: 1 };
}

const MAX_COVER_ZOOM = 4;
const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Full-width folder cover. Hovering shows "Edit"; in edit mode the image can be dragged and
 * zoomed (wheel or slider) inside the frame, then saved as the folder's coverPos or cancelled.
 */
function FolderCover({ src, pos, onChange }: { src: string | null; pos: string | null; onChange: (pos: string | null) => unknown }) {
  const saved = parseFrame(pos);
  const [draft, setDraft] = useState<Frame | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = draft !== null;
  const frame = draft ?? saved;
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // How far the zoomed image sticks out of the frame on each axis, in screen pixels.
  const overflow = (z: number) => {
    const box = boxRef.current,
      img = imgRef.current;
    if (!box || !img?.naturalWidth) return { x: 0, y: 0 };
    const w = box.clientWidth,
      h = box.clientHeight;
    const fit = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    return { x: img.naturalWidth * fit * z - w, y: img.naturalHeight * fit * z - h };
  };

  // Wheel zoom while editing; a non-passive listener so the panel does not scroll instead.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !editing) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const cur = draftRef.current;
      if (!cur) return;
      const z = round1(clamp(cur.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 1, MAX_COVER_ZOOM));
      if (z !== cur.z) setDraft({ ...cur, z });
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, [editing]);

  // Esc cancels, Enter saves.
  useEffect(() => {
    if (!editing) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.preventDefault(), e.stopImmediatePropagation(), setDraft(null));
      else if (e.key === "Enter") (e.preventDefault(), e.stopImmediatePropagation(), commit());
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!src) {
    return (
      <div className="folder-cover empty">
        <FolderOpen size={34} />
      </div>
    );
  }

  const commit = async () => {
    const f = draftRef.current;
    if (!f) return;
    const centered = f.x === 50 && f.y === 50 && f.z === 1;
    setBusy(true);
    try {
      await onChange(centered ? null : `${f.x}% ${f.y}%${f.z !== 1 ? ` ${f.z}` : ""}`);
      setDraft(null);
    } finally {
      setBusy(false);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft || e.button !== 0 || (e.target as HTMLElement).closest(".cover-edit-bar")) return;
    const el = e.currentTarget;
    const start = { px: e.clientX, py: e.clientY, ...draft };
    const over = overflow(start.z);
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) =>
      setDraft({
        z: start.z,
        x: over.x >= 1 ? round1(clamp(start.x - ((ev.clientX - start.px) / over.x) * 100, 0, 100)) : start.x,
        y: over.y >= 1 ? round1(clamp(start.y - ((ev.clientY - start.py) / over.y) * 100, 0, 100)) : start.y,
      });
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  return (
    <div ref={boxRef} className={`folder-cover ${editing ? "editing" : ""}`} onPointerDown={onPointerDown}>
      <img
        ref={imgRef}
        src={src}
        alt=""
        draggable={false}
        style={{
          objectPosition: `${frame.x}% ${frame.y}%`,
          transformOrigin: `${frame.x}% ${frame.y}%`,
          transform: frame.z !== 1 ? `scale(${frame.z})` : undefined,
        }}
      />
      {editing ? (
        <>
          <div className="cover-edit-hint">{t("Drag to move · scroll to zoom")}</div>
          <div className="cover-edit-bar" onPointerDown={(e) => e.stopPropagation()}>
            <input
              type="range"
              min={1}
              max={MAX_COVER_ZOOM}
              step={0.1}
              value={frame.z}
              onChange={(e) => setDraft({ ...frame, z: round1(Number(e.target.value)) })}
              title={t("Zoom")}
            />
            <button className="ghost-btn small icon-only" onClick={() => setDraft({ x: 50, y: 50, z: 1 })} title={t("Reset: centered, no zoom")}>
              <RotateCcw size={12} />
            </button>
            <span className="grow" />
            <button className="ghost-btn small" onClick={() => setDraft(null)} disabled={busy}>
              {t("Cancel")}
            </button>
            <button className="primary-btn small" onClick={commit} disabled={busy}>
              {t("Save")}
            </button>
          </div>
        </>
      ) : (
        <button className="cover-edit-btn" onClick={() => setDraft(saved)} title={t("Reframe the cover")}>
          <Pencil size={13} /> {t("Edit")}
        </button>
      )}
    </div>
  );
}
