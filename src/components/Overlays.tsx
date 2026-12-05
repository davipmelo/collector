import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, CloudWarning, Download, FolderOpen, Plus, X } from "../icons";
import { useUi } from "../actions";
import { dismissOfflineWarning, useStore, type Playback, type Theme } from "../store";
import { api, type RecentLib } from "../api";
import { newCatalog, openCatalog, openRecent } from "../catalog";
import { useDrop } from "./dropState";
import { BrandMark, StepSlider } from "./common";
import { GALLERY_BGS } from "./menus";

const RADIUS_STEPS = [
  { v: 0, label: "None" },
  { v: 4, label: "Small" },
  { v: 10, label: "Medium" },
  { v: 18, label: "Large" },
];
const GAP_STEPS = [
  { v: 0, label: "None" },
  { v: 6, label: "Thin" },
  { v: 10, label: "Normal" },
  { v: 20, label: "Wide" },
];
function nearestLabel(steps: { v: number; label: string }[], value: number) {
  return steps.reduce((a, b) => (Math.abs(b.v - value) < Math.abs(a.v - value) ? b : a)).label;
}
import { RELEASES_URL, useUpdate } from "../updater";
import { TagEditor } from "./TagEditor";

export function ContextMenu() {
  const menu = useUi((s) => s.menu);
  const close = useUi((s) => s.closeMenu);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      x: Math.min(menu.x, window.innerWidth - r.width - 8),
      y: Math.min(menu.y, window.innerHeight - r.height - 8),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
    };
  }, [menu, close]);

  if (!menu) return null;
  return (
    <div ref={ref} className={`context-menu ${pos.x > window.innerWidth - 460 ? "flip" : ""}`} style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {menu.entries.map((e, i) =>
        e.divider ? (
          <div key={i} className="pop-divider" />
        ) : (
          e.submenu ? (
            <div key={i} className="pop-row has-flyout">
              <span>{e.label}</span>
              <ChevronRight size={12} />
              <div className="menu-flyout list">
                {e.submenu.map((s, j) =>
                  s.divider ? (
                    <div key={j} className="pop-divider" />
                  ) : (
                    <button
                      key={j}
                      className={`pop-row ${s.danger ? "danger" : ""} ${s.check !== undefined ? "checkable" : ""}`}
                      disabled={s.disabled}
                      title={s.title}
                      style={s.indent ? { paddingLeft: 10 + s.indent * 14 } : undefined}
                      onClick={() => {
                        close();
                        s.onClick?.();
                      }}
                    >
                      {s.check !== undefined && <span className="menu-check">{s.check ? "✓" : ""}</span>}
                      <span>{s.label}</span>
                      {s.hint && <span className="kbd">{s.hint}</span>}
                    </button>
                  ),
                )}
              </div>
            </div>
          ) : e.swatches ? (
            <div key={i} className="pop-row has-flyout">
              <span>{e.label}</span>
              <ChevronRight size={12} />
              <div className="menu-flyout">
                {e.swatches.map((sw) => (
                  <button
                    key={sw.label}
                    className={`bg-swatch ${sw.color ? "" : "auto"} ${sw.on ? "on" : ""}`}
                    style={sw.color ? { background: sw.color } : undefined}
                    title={sw.label}
                    onClick={() => {
                      close();
                      sw.onClick();
                    }}
                  />
                ))}
              </div>
            </div>
          ) : (
          <button
            key={i}
            className={`pop-row ${e.danger ? "danger" : ""}`}
            disabled={e.disabled}
            onClick={() => {
              close();
              e.onClick?.();
            }}
          >
            <span>{e.label}</span>
            {e.hint && <span className="kbd">{e.hint}</span>}
          </button>
          )
        ),
      )}
    </div>
  );
}

/** The comma-separated entry being typed (the last one) and the ones before it. */
function splitLast(v: string) {
  const i = v.lastIndexOf(",");
  return { before: i < 0 ? [] : v.slice(0, i).split(",").map((t) => t.trim()).filter(Boolean), last: v.slice(i + 1).trim() };
}

/** Add Tag…: the right panel's tag box, for the items the menu was opened on. */
export function TagDialog() {
  const ids = useUi((s) => s.tagDialog);
  const close = () => useUi.getState().openTagDialog(null);
  const all = useStore((s) => s.items);
  const items = useMemo(() => {
    if (!ids) return [];
    const set = new Set(ids);
    return all.filter((i) => set.has(i.id));
  }, [ids, all]);
  if (!ids) return null;
  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal small tag-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{ids.length > 1 ? `Add tags to ${ids.length} items` : "Add tags"}</h2>
          <button className="icon-btn" onClick={close} title="Close (Esc)">
            <X size={15} />
          </button>
        </div>
        <TagEditor items={items} inline autoFocus limit={30} onEscape={close} />
        <div className="modal-actions">
          <span className="muted small tag-dialog-hint">↑↓ to pick · Enter to add · Esc to close</span>
          <button className="primary-btn" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export function Prompt() {
  const prompt = useUi((s) => s.prompt);
  const close = useUi((s) => s.closePrompt);
  const [value, setValue] = useState("");
  const [hi, setHi] = useState(-1); // highlighted suggestion; -1: none, Enter adds what is typed
  const names = useMemo(() => prompt?.suggest?.() ?? [], [prompt]);
  useEffect(() => setValue(prompt?.value ?? ""), [prompt]);

  // Names matching what is being typed: starting with it first, then containing it.
  const { before, last } = splitLast(value);
  const matches = useMemo(() => {
    if (!names.length) return [];
    const q = last.toLowerCase();
    const taken = new Set(before.map((t) => t.toLowerCase()));
    const pool = names.filter((n) => !taken.has(n.toLowerCase()));
    if (!q) return pool.slice(0, 8);
    const starts = pool.filter((n) => n.toLowerCase().startsWith(q));
    const contains = pool.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q));
    return [...starts, ...contains].slice(0, 8);
  }, [names, before.join(","), last]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setHi(-1), [last]);

  if (!prompt) return null;
  const submit = () => {
    const v = value.trim().replace(/,\s*$/, "");
    if (!v) return;
    close();
    prompt.onSubmit(v);
  };
  /** Put a suggestion in place of the entry being typed. */
  const pick = (name: string) => setValue([...before, name].join(", ") + ", ");
  const showList = names.length > 0 && matches.length > 0;

  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{prompt.title}</h2>
        <input
          autoFocus
          className="field big"
          value={value}
          placeholder={names.length ? "Type to search your tags (comma for several)" : undefined}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (showList && e.key === "ArrowDown") (e.preventDefault(), setHi((h) => (h + 1) % matches.length));
            else if (showList && e.key === "ArrowUp") (e.preventDefault(), setHi((h) => (h <= 0 ? matches.length - 1 : h - 1)));
            else if (showList && e.key === "Tab" && last) (e.preventDefault(), pick(matches[Math.max(0, hi)]));
            else if (e.key === "Enter") {
              // Enter on a suggestion chosen with the arrows takes it; otherwise it adds what is typed.
              if (showList && hi >= 0) (e.preventDefault(), pick(matches[hi]));
              else submit();
            } else if (e.key === "Escape") close();
          }}
          onFocus={(e) => e.target.select()}
        />
        {names.length > 0 && (
          <div className="suggest">
            {showList ? (
              matches.map((m, i) => (
                <button
                  key={m}
                  className={`suggest-row ${i === hi ? "on" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(m)}
                >
                  <span className="tag-chip item-tag">{m}</span>
                  {m.toLowerCase() === last.toLowerCase() && <span className="muted small">existing tag</span>}
                </button>
              ))
            ) : (
              <div className="muted small suggest-empty">{last ? `“${last}” will be a new tag` : "No tags yet"}</div>
            )}
          </div>
        )}
        <div className="modal-actions">
          <button className="ghost-btn" onClick={close}>
            Cancel
          </button>
          <button className="primary-btn" onClick={submit} disabled={!value.trim()}>
            {prompt.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const progress = useStore((s) => s.progress);
  return (
    <div className="toasts">
      {progress && (
        <div className="toast progress">
          <Download size={14} />
          <span>{progress.total ? `${progress.label ?? "Adding"} ${progress.done} of ${progress.total}…` : "Working…"}</span>
          <div className="bar">
            <i style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : "30%" }} className={progress.total ? "" : "indeterminate"} />
          </div>
        </div>
      )}
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function DropOverlay() {
  const external = useDrop((s) => s.external);
  const target = useDrop((s) => s.target);
  const folders = useStore((s) => s.folders);
  if (!external) return null;
  const folder = target?.startsWith("folder:") ? folders.find((f) => f.id === target.slice(7)) : null;
  const text = folder
    ? `Add to “${folder.name}”`
    : target?.startsWith("tag:")
      ? `Add with the tag “${target.slice(4)}”`
      : target === "favorites"
        ? "Add to Favorites"
        : "Drop to add to Collector";
  return (
    <div className="drop-overlay">
      <div className="drop-card">
        <Plus size={26} />
        <div>{text}</div>
      </div>
    </div>
  );
}

type SettingsTab = "general" | "gallery" | "video" | "catalog" | "about";

/** One line of the settings: name (and a short hint) on the left, the control on the right. */
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-row-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="set-row-control">{children}</div>
    </div>
  );
}

function Seg<T extends string | boolean>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg small">
      {options.map((o) => (
        <button key={String(o.v)} className={value === o.v ? "on" : ""} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Settings() {
  const openState = useStore((s) => s.settingsOpen);
  const prefs = useStore((s) => s.prefs);
  const app = useStore((s) => s.app);
  const lib = useStore((s) => s.lib);
  const setPrefs = useStore((s) => s.setPrefs);
  const [tab, setTab] = useState<SettingsTab>("general");
  const close = () => useStore.getState().setSettings(false);
  useEffect(() => {
    if (!openState) return;
    // Esc closes the settings (in the capture phase, before the app's own shortcuts).
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useUi.getState().prompt) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [openState]);
  if (!openState) return null;
  const mac = navigator.userAgent.includes("Mac");

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: "general", label: "General" },
    { key: "gallery", label: "Gallery" },
    { key: "video", label: "Video & GIF" },
    { key: "catalog", label: "Catalog" },
    { key: "about", label: "Updates & About" },
  ];

  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal settings" onMouseDown={(e) => e.stopPropagation()}>
        <nav className="set-nav">
          <div className="set-nav-title">Settings</div>
          {tabs.map((t) => (
            <button key={t.key} className={`set-nav-item ${tab === t.key ? "on" : ""}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="set-body">
          <div className="set-body-head">
            <h2>{tabs.find((t) => t.key === tab)?.label}</h2>
            <button className="icon-btn" onClick={close} title="Close (Esc)">
              <X size={16} />
            </button>
          </div>

          {tab === "general" && (
            <>
              <Row label="Theme">
                <Seg<Theme>
                  value={prefs.theme}
                  options={[
                    { v: "dark", label: "Dark" },
                    { v: "light", label: "Light" },
                    { v: "system", label: "Match system" },
                  ]}
                  onChange={(theme) => setPrefs({ theme })}
                />
              </Row>
              <Row label="Special themes" hint="Picking one replaces the theme above; pick Dark, Light or Match system to go back.">
                <Seg<Theme>
                  value={prefs.theme}
                  options={[
                    { v: "hacker", label: "Hacker" },
                    { v: "amber", label: "Amber" },
                    { v: "darkroom", label: "Darkroom" },
                    { v: "synthwave", label: "Synthwave" },
                  ]}
                  onChange={(theme) => setPrefs({ theme })}
                />
              </Row>
              <Row label="Folders with subfolders" hint="What a folder shows when it has subfolders.">
                <Seg<boolean>
                  value={prefs.includeSubfolders}
                  options={[
                    { v: false, label: "Only its own items" },
                    { v: true, label: "Include subfolders" },
                  ]}
                  onChange={(includeSubfolders) => setPrefs({ includeSubfolders })}
                />
              </Row>
            </>
          )}

          {tab === "gallery" && (
            <>
              <Row label="Rounded corners">
                <div className="set-slider">
                  <StepSlider steps={RADIUS_STEPS.map((s) => s.v)} value={prefs.tileRadius} onChange={(tileRadius) => setPrefs({ tileRadius })} />
                  <span className="muted">{nearestLabel(RADIUS_STEPS, prefs.tileRadius)}</span>
                </div>
              </Row>
              <Row label="Space between items">
                <div className="set-slider">
                  <StepSlider steps={GAP_STEPS.map((s) => s.v)} value={prefs.tileGap} onChange={(tileGap) => setPrefs({ tileGap })} />
                  <span className="muted">{nearestLabel(GAP_STEPS, prefs.tileGap)}</span>
                </div>
              </Row>
              <Row label="Background" hint="Mosaic and single view. Also in the right-click menu.">
                <div className="set-swatches">
                  {GALLERY_BGS.map((b) => (
                    <button
                      key={b.label}
                      className={`bg-swatch ${b.color ? "" : "auto"} ${prefs.galleryBg === b.color ? "on" : ""}`}
                      style={b.color ? { background: b.color } : undefined}
                      title={b.label}
                      onClick={() => setPrefs({ galleryBg: b.color })}
                    />
                  ))}
                </div>
              </Row>
            </>
          )}

          {tab === "video" && (
            <>
              <Row label="Play in the mosaic" hint="Always muted. Only what is on screen plays.">
                <Seg<Playback>
                  value={prefs.playback}
                  options={[
                    { v: "always", label: "Always" },
                    { v: "hover", label: "On hover" },
                  ]}
                  onChange={(playback) => setPrefs({ playback })}
                />
              </Row>
              <Row label="Videos in the single view start" hint="The volume level is remembered either way.">
                <Seg<boolean>
                  value={prefs.videoSound}
                  options={[
                    { v: true, label: "With sound" },
                    { v: false, label: "Muted" },
                  ]}
                  onChange={(videoSound) => setPrefs({ videoSound })}
                />
              </Row>
            </>
          )}

          {tab === "catalog" && (
            <>
              <Row label="Open catalog">
                <div className="set-catalog">
                  <b>{lib?.name}</b>
                  <small className="break">{lib?.path}</small>
                </div>
              </Row>
              <Row label="">
                <div className="row-gap">
                  <LibraryButtons onDone={close} />
                  <button className="ghost-btn" onClick={() => api.revealLibrary().catch(() => {})}>
                    {mac ? "Show in Finder" : "Show in Explorer"}
                  </button>
                </div>
              </Row>
            </>
          )}

          {tab === "about" && (
            <>
              <Row label="Updates">
                <UpdateRow version={app?.version ?? ""} />
              </Row>
              <Row label="Version">
                <span className="muted">Collector {app?.version}</span>
              </Row>
              <Row label="This computer's ID" hint="Each computer writes its own change log in the catalog.">
                <span className="muted">{app?.device}</span>
              </Row>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function LibraryButtons({ onDone, big }: { onDone?: () => void; big?: boolean }) {
  return (
    <>
      <button className={big ? "primary-btn big" : "ghost-btn"} onClick={() => newCatalog(onDone)}>
        <Plus size={15} /> New catalog…
      </button>
      <button className={big ? "ghost-btn big" : "ghost-btn"} onClick={() => openCatalog(onDone)}>
        <FolderOpen size={15} /> Open catalog…
      </button>
    </>
  );
}

/** Catalogs opened before on this computer, for the welcome screen. */
function RecentCatalogs() {
  const [recent, setRecent] = useState<RecentLib[]>([]);
  useEffect(() => {
    api.recentLibraries().then(setRecent).catch(() => {});
  }, []);
  const list = recent.filter((r) => r.exists);
  if (!list.length) return null;
  return (
    <div className="welcome-recent">
      <div className="set-title">Recent catalogs</div>
      {list.map((r) => (
        <button key={r.path} className="pop-row" title={r.path} onClick={() => openRecent(r.path)}>
          <FolderOpen size={15} />
          <span>{r.name}</span>
        </button>
      ))}
    </div>
  );
}

export function Welcome() {
  return (
    <div className="welcome" data-tauri-drag-region>
      <div className="welcome-card">
        <BrandMark big />
        <h1>
          Welcome to <span className="grad-text">Collector</span>
        </h1>
        <p>Your home for visual references: photos, videos, GIFs and anything creative, always at full resolution.</p>
        <div className="welcome-actions">
          <LibraryButtons big />
        </div>
        <RecentCatalogs />
        <p className="muted small">
          Tip: create the catalog inside your Google Drive folder to use it on all your computers. Keep that folder
          available offline.
        </p>
      </div>
    </div>
  );
}

function UpdateRow({ version }: { version: string }) {
  const u = useUpdate();
  const [result, setResult] = useState<string | null>(null);
  const run = async () => {
    setResult(null);
    const r = await u.checkNow(true);
    if (r === "none") setResult(`You have the latest version (${version}).`);
    if (r === "error") setResult(`Could not check: ${useUpdate.getState().error}`);
  };
  return (
    <div className="update-row">
      <div className="muted small">
        {result ?? "Collector checks for new versions when it starts and every hour, and asks before installing."}
      </div>
      <button className="ghost-btn small" disabled={u.phase === "checking"} onClick={run}>
        {u.phase === "checking" ? "Checking…" : "Check now"}
      </button>
    </div>
  );
}

/** Shown when a catalog in Google Drive has files that are only in the cloud on this computer. */
export function OfflineNotice() {
  const show = useStore((s) => s.offlineWarning);
  const offline = useStore((s) => s.offline);
  const lib = useStore((s) => s.lib);
  if (!show || !offline || !lib) return null;
  const mac = navigator.userAgent.includes("Mac");
  return (
    <div className="update-card offline-card">
      <div className="update-head">
        <CloudWarning size={16} />
        <b>Make this catalog available offline</b>
      </div>
      <div className="muted small">
        {offline.cloudOnly.toLocaleString()} of its files are only in Google Drive's cloud on this computer, so Collector
        has to wait for Drive to download them: browsing is slower and videos can stall.
      </div>
      <div className="small offline-how">
        {mac ? (
          <>
            In Finder, right-click the folder <b>{lib.name}.library</b> and choose <b>Available offline</b>.
          </>
        ) : (
          <>
            In File Explorer, right-click the folder <b>{lib.name}.library</b> and choose{" "}
            <b>Offline access › Available offline</b>.
          </>
        )}
      </div>
      <div className="row-gap">
        <button className="primary-btn" onClick={() => api.revealLibrary().catch(() => {})}>
          {mac ? "Show in Finder" : "Show in Explorer"}
        </button>
        <button className="ghost-btn" onClick={() => dismissOfflineWarning(false)}>
          Later
        </button>
        <button className="ghost-btn" onClick={() => dismissOfflineWarning(true)}>
          Don't warn again
        </button>
      </div>
    </div>
  );
}

/** Shown when a new version is available, or when the last update didn't install. */
export function UpdatePrompt() {
  const u = useUpdate();
  if (u.stuck && u.phase === "idle") {
    return (
      <div className="update-card">
        <div className="update-head">
          <Download size={16} />
          <b>Collector {u.stuck} didn't finish installing</b>
        </div>
        <div className="muted small">
          You still have {useStore.getState().app?.version ?? "an older version"}. Something stopped the installer (it
          can be an antivirus or Windows asking for permission). Download the installer and run it yourself; your
          catalogs are not touched.
        </div>
        <div className="row-gap">
          <button
            className="primary-btn"
            onClick={() => {
              api.openUrl(RELEASES_URL).catch(() => {});
              u.dismissStuck();
            }}
          >
            Download installer
          </button>
          {u.update && (
            <button className="ghost-btn" onClick={() => (u.dismissStuck(), u.install())}>
              Try again
            </button>
          )}
          <button className="ghost-btn" onClick={() => u.dismissStuck()}>
            Dismiss
          </button>
        </div>
      </div>
    );
  }
  if (!u.update || u.dismissed === u.update.version) return null;
  const busy = u.phase === "downloading" || u.phase === "installing";
  const pct = u.total ? Math.round((u.downloaded / u.total) * 100) : null;
  return (
    <div className="update-card">
      <div className="update-head">
        <Download size={16} />
        <b>Collector {u.update.version} is available</b>
      </div>
      <div className="muted small">
        {busy
          ? u.phase === "installing"
            ? "Installing… Collector will restart by itself."
            : `Downloading${pct !== null ? ` ${pct}%` : "…"}`
          : u.phase === "error"
            ? `The update failed: ${u.error}`
            : `You have ${useStore.getState().app?.version}. Your catalogs are not touched by the update.`}
      </div>
      {busy && (
        <div className="bar">
          <i style={{ width: pct !== null ? `${pct}%` : "30%" }} className={pct === null ? "indeterminate" : ""} />
        </div>
      )}
      {!busy && (
        <div className="row-gap">
          <button className="primary-btn" onClick={() => u.install()}>
            {u.phase === "error" ? "Try again" : "Update and restart"}
          </button>
          <button className="ghost-btn" onClick={() => u.later()}>
            Later
          </button>
        </div>
      )}
    </div>
  );
}
