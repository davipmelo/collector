import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { resolveMotion, type Motion } from "../motion";
import { ChevronRight, CloudWarning, Compass, Download, FolderOpen, Plus, X } from "../icons";
import { useUi } from "../actions";
import { dismissOfflineWarning, useStore, type Playback, type Theme } from "../store";
import { tagName } from "../tags";
import { api, type RecentLib } from "../api";
import { newCatalog, openCatalog, openRecent } from "../catalog";
import { useDrop } from "./dropState";
import { BrandMark, Select, StepSlider } from "./common";
import { THEMES } from "../themes";
import { lang, t, useLang, type LangPref } from "../i18n";
import { Markdown, notesFor } from "./Markdown";
import { useGuide } from "./Guide";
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
  return t(steps.reduce((a, b) => (Math.abs(b.v - value) < Math.abs(a.v - value) ? b : a)).label);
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
      y: Math.max(8, menu.above ? menu.y - r.height : Math.min(menu.y, window.innerHeight - r.height - 8)),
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
            className={`pop-row ${e.danger ? "danger" : ""} ${e.check !== undefined ? "checkable" : ""}`}
            disabled={e.disabled}
            title={e.title}
            onClick={() => {
              close();
              e.onClick?.();
            }}
          >
            {e.check !== undefined && <span className="menu-check">{e.check ? "✓" : ""}</span>}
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
          <h2>{ids.length > 1 ? t("Add tags to {n} items", { n: ids.length }) : t("Add tags")}</h2>
          <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
            <X size={15} />
          </button>
        </div>
        <TagEditor items={items} inline autoFocus limit={30} onEscape={close} />
        <div className="modal-actions">
          <span className="muted small tag-dialog-hint">{t("↑↓ to pick · Enter to add · Esc to close")}</span>
          <button className="primary-btn" onClick={close}>
            {t("Done")}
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
    // Above other windows: it is often opened from one (Rename… in Manage Tags).
    <div className="modal-back prompt-back" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{prompt.title}</h2>
        <input
          autoFocus
          className="field big"
          value={value}
          placeholder={names.length ? t("Type to search your tags (comma for several)") : undefined}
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
                  {m.toLowerCase() === last.toLowerCase() && <span className="muted small">{t("existing tag")}</span>}
                </button>
              ))
            ) : (
              <div className="muted small suggest-empty">{last ? t("“{tag}” will be a new tag", { tag: last }) : t("No tags yet")}</div>
            )}
          </div>
        )}
        <div className="modal-actions">
          <button className="ghost-btn" onClick={close}>
            {t("Cancel")}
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
          <span>{progress.total ? t("{what} {done} of {total}…", { what: t(progress.label ?? "Adding"), done: progress.done, total: progress.total }) : t("Working…")}</span>
          <div className="bar">
            <i style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : "30%" }} className={progress.total ? "" : "indeterminate"} />
          </div>
        </div>
      )}
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone} ${toast.leaving ? "leaving" : ""}`}>
          {toast.text}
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
    ? t("Add to “{name}”", { name: folder.name })
    : target?.startsWith("tag:")
      ? t("Add with the tag “{tag}”", { tag: tagName(target.slice(4)) })
      : target === "favorites"
        ? t("Add to Favorites")
        : t("Drop to add to Collector");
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
  const langPref = useLang((s) => s.pref);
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
    { key: "general", label: t("General") },
    { key: "gallery", label: t("Gallery") },
    { key: "video", label: t("Video & GIF") },
    { key: "catalog", label: t("Catalog") },
    { key: "about", label: t("Updates & About") },
  ];

  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal settings" onMouseDown={(e) => e.stopPropagation()}>
        <nav className="set-nav">
          <div className="set-nav-title">{t("Settings")}</div>
          {tabs.map((x) => (
            <button key={x.key} className={`set-nav-item ${tab === x.key ? "on" : ""}`} onClick={() => setTab(x.key)}>
              {x.label}
            </button>
          ))}
        </nav>
        <div className="set-body">
          <div className="set-body-head">
            <h2>{tabs.find((x) => x.key === tab)?.label}</h2>
            <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
              <X size={16} />
            </button>
          </div>

          {tab === "general" && (
            <>
              <Row label={t("Language")}>
                <div className="set-select">
                  <Select<LangPref>
                    value={langPref}
                    options={[
                      { value: "system", label: t("Match system") },
                      { value: "en", label: "English" },
                      { value: "pt", label: "Português (Brasil)" },
                    ]}
                    onChange={(p) => useLang.getState().setPref(p)}
                  />
                </div>
              </Row>
              <Row label={t("Theme")} hint={t("Special themes change the colors and, some of them, the typeface.")}>
                <div className="set-select">
                  <Select<Theme>
                    className="tall"
                    value={THEMES.some((x) => x.id === prefs.theme) ? prefs.theme : "dark"}
                    options={THEMES.map((x) => ({
                      value: x.id,
                      label: x.group === "standard" ? t(x.label) : x.label,
                      group: x.group === "standard" ? t("Standard") : t("Special"),
                      swatch: x.swatch,
                    }))}
                    onChange={(theme) => setPrefs({ theme })}
                  />
                </div>
              </Row>
              <Row
                label={t("Animations")}
                hint={t("Fast: quick and light, for any computer. Fancy: smoother and more playful, a little heavier. Off: nothing moves.")}
              >
                <Seg<Motion>
                  value={resolveMotion(prefs.motion)}
                  options={[
                    { v: "off", label: t("Off") },
                    { v: "fast", label: t("Fast") },
                    { v: "fancy", label: t("Fancy") },
                  ]}
                  onChange={(motion) => setPrefs({ motion })}
                />
              </Row>
              <Row label={t("Welcome guide")} hint={t("What Collector is and how it works, Google Drive sync included.")}>
                <button className="ghost-btn" onClick={() => (close(), useGuide.getState().show())}>
                  <Compass size={14} /> {t("Open the guide")}
                </button>
              </Row>
              <Row label={t("Folders with subfolders")} hint={t("What a folder shows when it has subfolders.")}>
                <Seg<boolean>
                  value={prefs.includeSubfolders}
                  options={[
                    { v: false, label: t("Only its own items") },
                    { v: true, label: t("Include subfolders") },
                  ]}
                  onChange={(includeSubfolders) => setPrefs({ includeSubfolders })}
                />
              </Row>
            </>
          )}

          {tab === "gallery" && (
            <>
              <Row label={t("Rounded corners")}>
                <div className="set-slider">
                  <StepSlider steps={RADIUS_STEPS.map((s) => s.v)} value={prefs.tileRadius} onChange={(tileRadius) => setPrefs({ tileRadius })} />
                  <span className="muted">{nearestLabel(RADIUS_STEPS, prefs.tileRadius)}</span>
                </div>
              </Row>
              <Row label={t("Space between items")}>
                <div className="set-slider">
                  <StepSlider steps={GAP_STEPS.map((s) => s.v)} value={prefs.tileGap} onChange={(tileGap) => setPrefs({ tileGap })} />
                  <span className="muted">{nearestLabel(GAP_STEPS, prefs.tileGap)}</span>
                </div>
              </Row>
              <Row label={t("Background")} hint={t("Mosaic and single view. Also in the right-click menu.")}>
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
              <Row label={t("Play in the mosaic")} hint={t("Always muted. Only what is on screen plays.")}>
                <Seg<Playback>
                  value={prefs.playback}
                  options={[
                    { v: "always", label: t("Always") },
                    { v: "hover", label: t("On hover") },
                  ]}
                  onChange={(playback) => setPrefs({ playback })}
                />
              </Row>
              <Row label={t("Videos in the single view start")} hint={t("The volume level is remembered either way.")}>
                <Seg<boolean>
                  value={prefs.videoSound}
                  options={[
                    { v: true, label: t("With sound") },
                    { v: false, label: t("Muted") },
                  ]}
                  onChange={(videoSound) => setPrefs({ videoSound })}
                />
              </Row>
            </>
          )}

          {tab === "catalog" && (
            <>
              <Row label={t("Open catalog")}>
                <div className="set-catalog">
                  <b>{lib?.name}</b>
                  <small className="break">{lib?.path}</small>
                </div>
              </Row>
              <Row label="">
                <div className="row-gap">
                  <LibraryButtons onDone={close} />
                  <button className="ghost-btn" onClick={() => api.revealLibrary().catch(() => {})}>
                    {mac ? t("Show in Finder") : t("Show in Explorer")}
                  </button>
                </div>
              </Row>
            </>
          )}

          {tab === "about" && (
            <>
              <Row label={t("Updates")}>
                <UpdateRow version={app?.version ?? ""} />
              </Row>
              <Row label={t("Version")}>
                <span className="muted">Collector {app?.version}</span>
              </Row>
              <Row label={t("This computer's ID")} hint={t("Each computer writes its own change log in the catalog.")}>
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
        <Plus size={15} /> {t("New catalog…")}
      </button>
      <button className={big ? "ghost-btn big" : "ghost-btn"} onClick={() => openCatalog(onDone)}>
        <FolderOpen size={15} /> {t("Open catalog…")}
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
      <div className="set-title">{t("Recent catalogs")}</div>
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
          {t("Welcome to")} <span className="grad-text">Collector</span>
        </h1>
        <p>{t("Your home for visual references: photos, videos, GIFs and anything creative, always at full resolution.")}</p>
        <div className="welcome-actions">
          <LibraryButtons big />
        </div>
        <RecentCatalogs />
        <p className="muted small">
          {t("Tip: create the catalog inside your Google Drive folder to use it on all your computers. Keep that folder available offline.")}{" "}
          <button className="link-btn" onClick={() => useGuide.getState().show()}>
            {t("How it works")}
          </button>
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
    if (r === "none") setResult(t("You have the latest version ({v}).", { v: version }));
    if (r === "error") setResult(t("Could not check: {e}", { e: useUpdate.getState().error ?? "" }));
  };
  return (
    <div className="update-row">
      <div className="muted small">
        {result ?? t("Collector checks for new versions when it starts and every hour, and asks before installing.")}
      </div>
      <button className="ghost-btn small" disabled={u.phase === "checking"} onClick={run}>
        {u.phase === "checking" ? t("Checking…") : t("Check now")}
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
        <b>{t("Make this catalog available offline")}</b>
      </div>
      <div className="muted small">
        {t("{n} of its files are only in Google Drive's cloud on this computer, so Collector has to wait for Drive to download them: browsing is slower and videos can stall.", { n: offline.cloudOnly })}
      </div>
      <div className="small offline-how">
        {mac ? (
          <>
            {t("In Finder, right-click the folder")} <b>{lib.name}.library</b> {t("and choose")} <b>{t("Available offline")}</b>.
          </>
        ) : (
          <>
            {t("In File Explorer, right-click the folder")} <b>{lib.name}.library</b> {t("and choose")}{" "}
            <b>{t("Offline access › Available offline")}</b>.
          </>
        )}
      </div>
      <div className="row-gap">
        <button className="primary-btn" onClick={() => api.revealLibrary().catch(() => {})}>
          {mac ? t("Show in Finder") : t("Show in Explorer")}
        </button>
        <button className="ghost-btn" onClick={() => dismissOfflineWarning(false)}>
          {t("Later")}
        </button>
        <button className="ghost-btn" onClick={() => dismissOfflineWarning(true)}>
          {t("Don't warn again")}
        </button>
      </div>
    </div>
  );
}

/** Esc runs `fn` while `on` (in the capture phase, before the app's own shortcuts). */
function useEscape(on: boolean, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      ref.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [on]);
}

/**
 * A new version is available: a window over the app with what changed in it. Also shown when
 * the last update didn't install.
 */
export function UpdatePrompt() {
  const u = useUpdate();
  const version = useStore((s) => s.app?.version);
  const stuck = !!u.stuck && u.phase === "idle";
  const open = stuck || (!!u.update && u.dismissed !== u.update.version);
  const busy = u.phase === "downloading" || u.phase === "installing";
  useEscape(open && !busy, () => (stuck ? u.dismissStuck() : u.later()));
  if (!open) return null;

  if (stuck) {
    return (
      <div className="modal-back update-back">
        <div className="modal update-modal" onMouseDown={(e) => e.stopPropagation()}>
          <div className="update-hero">
            <div className="update-icon warn">
              <Download size={22} />
            </div>
            <div>
              <h2>{t("Collector {v} didn't finish installing", { v: u.stuck! })}</h2>
              <div className="muted small">{t("You still have {v}.", { v: version ?? "?" })}</div>
            </div>
          </div>
          <p className="update-text">
            {t(
              "Something stopped the installer (it can be an antivirus or Windows asking for permission). Download the installer and run it yourself; your catalogs are not touched.",
            )}
          </p>
          <div className="modal-actions">
            <button className="ghost-btn" onClick={() => u.dismissStuck()}>
              {t("Dismiss")}
            </button>
            {u.update && (
              <button className="ghost-btn" onClick={() => (u.dismissStuck(), u.install())}>
                {t("Try again")}
              </button>
            )}
            <button
              className="primary-btn"
              onClick={() => {
                api.openUrl(RELEASES_URL).catch(() => {});
                u.dismissStuck();
              }}
            >
              {t("Download installer")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const up = u.update!;
  const pct = u.total ? Math.round((u.downloaded / u.total) * 100) : null;
  const notes = up.body ? notesFor(up.body, lang()) : "";
  return (
    <div className="modal-back update-back">
      <div className="modal update-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="update-hero">
          <div className="update-icon">
            <BrandMark />
          </div>
          <div>
            <div className="update-kicker">{t("New version")}</div>
            <h2>Collector {up.version}</h2>
            <div className="muted small">{t("You have {v}. Your catalogs are not touched by the update.", { v: version ?? "?" })}</div>
          </div>
        </div>
        <div className="update-notes">
          <div className="pop-title">{t("What's new")}</div>
          {notes ? <Markdown text={notes} /> : <p className="muted">{t("See the full list of changes on GitHub.")}</p>}
        </div>
        {busy && (
          <div className="update-progress">
            <span className="small muted">
              {u.phase === "installing" ? t("Installing… Collector will restart by itself.") : `${t("Downloading")}${pct !== null ? ` ${pct}%` : "…"}`}
            </span>
            <div className="bar">
              <i style={{ width: pct !== null ? `${pct}%` : "30%" }} className={pct === null ? "indeterminate" : ""} />
            </div>
          </div>
        )}
        {u.phase === "error" && <div className="update-error small">{t("The update failed: {e}", { e: u.error ?? "" })}</div>}
        {!busy && (
          <div className="modal-actions">
            <button className="ghost-btn" onClick={() => u.later()}>
              {t("Later")}
            </button>
            <button className="primary-btn" autoFocus onClick={() => u.install()}>
              {u.phase === "error" ? t("Try again") : t("Update and restart")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
