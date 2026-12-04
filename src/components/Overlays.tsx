import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { ChevronRight, Download, FolderOpen, Plus, X } from "../icons";
import { useUi } from "../actions";
import { useStore, type Playback, type Theme } from "../store";
import { api, errorText } from "../api";
import { useDrop } from "./dropState";
import { BrandMark, StepSlider } from "./common";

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
import { useUpdate } from "../updater";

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
          e.swatches ? (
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

export function Prompt() {
  const prompt = useUi((s) => s.prompt);
  const close = useUi((s) => s.closePrompt);
  const [value, setValue] = useState("");
  useEffect(() => setValue(prompt?.value ?? ""), [prompt]);
  if (!prompt) return null;
  const submit = () => {
    const v = value.trim();
    if (!v) return;
    close();
    prompt.onSubmit(v);
  };
  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal small" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{prompt.title}</h2>
        <input
          autoFocus
          className="field big"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") close();
          }}
          onFocus={(e) => e.target.select()}
        />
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
  const folderId = useDrop((s) => s.folderId);
  const folders = useStore((s) => s.folders);
  if (!external) return null;
  const folder = folders.find((f) => f.id === folderId);
  return (
    <div className="drop-overlay">
      <div className="drop-card">
        <Plus size={26} />
        <div>{folder ? `Add to “${folder.name}”` : "Drop to add to Collector"}</div>
      </div>
    </div>
  );
}

export function Settings() {
  const openState = useStore((s) => s.settingsOpen);
  const prefs = useStore((s) => s.prefs);
  const app = useStore((s) => s.app);
  const lib = useStore((s) => s.lib);
  const setPrefs = useStore((s) => s.setPrefs);
  const close = () => useStore.getState().setSettings(false);
  if (!openState) return null;

  const themes: { key: Theme; title: string }[] = [
    { key: "dark", title: "Dark" },
    { key: "light", title: "Light" },
    { key: "system", title: "Match system" },
  ];

  const playback: { key: Playback; title: string; text: string }[] = [
    { key: "hover", title: "On hover", text: "Videos and GIFs play when the mouse is over them." },
    { key: "always", title: "Always", text: "Videos and GIFs on screen loop on their own, muted." },
  ];

  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={close}>
            <X size={16} />
          </button>
        </div>

        <div className="set-group">
          <div className="set-title">Appearance</div>
          <div className="choice-grid three">
            {themes.map((t) => (
              <button key={t.key} className={`choice ${prefs.theme === t.key ? "on" : ""}`} onClick={() => setPrefs({ theme: t.key })}>
                <span className={`theme-preview ${t.key}`}>
                  <i />
                  <i />
                  <i />
                </span>
                <b>{t.title}</b>
              </button>
            ))}
          </div>
        </div>

        <div className="set-group">
          <div className="set-title">Mosaic</div>
          <div className="set-slider">
            <span>Rounded corners</span>
            <StepSlider steps={RADIUS_STEPS.map((s) => s.v)} value={prefs.tileRadius} onChange={(tileRadius) => setPrefs({ tileRadius })} />
            <span className="muted">{nearestLabel(RADIUS_STEPS, prefs.tileRadius)}</span>
          </div>
          <div className="set-slider">
            <span>Space between items</span>
            <StepSlider steps={GAP_STEPS.map((s) => s.v)} value={prefs.tileGap} onChange={(tileGap) => setPrefs({ tileGap })} />
            <span className="muted">{nearestLabel(GAP_STEPS, prefs.tileGap)}</span>
          </div>
        </div>

        <div className="set-group">
          <div className="set-title">Video & GIF playback in the mosaic</div>
          <div className="choice-grid">
            {playback.map((p) => (
              <button key={p.key} className={`choice ${prefs.playback === p.key ? "on" : ""}`} onClick={() => setPrefs({ playback: p.key })}>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="set-group">
          <div className="set-title">Folders with subfolders</div>
          <div className="choice-grid">
            {[
              { on: false, title: "Only its own items", text: "A folder shows just the items placed in it." },
              { on: true, title: "Include subfolders", text: "A folder also shows everything in its subfolders, at any depth." },
            ].map((c) => (
              <button
                key={String(c.on)}
                className={`choice ${prefs.includeSubfolders === c.on ? "on" : ""}`}
                onClick={() => setPrefs({ includeSubfolders: c.on })}
              >
                <b>{c.title}</b>
                <span>{c.text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="set-group">
          <div className="set-title">Library</div>
          <div className="lib-card">
            <div className="lib-card-name">{lib?.name}</div>
            <div className="muted small break">{lib?.path}</div>
          </div>
          <div className="row-gap">
            <LibraryButtons onDone={close} />
          </div>
        </div>

        <div className="set-group">
          <div className="set-title">Updates</div>
          <UpdateRow version={app?.version ?? ""} />
        </div>

        <div className="set-group">
          <div className="set-title">About</div>
          <div className="muted small">
            Collector {app?.version} · this computer's ID: {app?.device}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LibraryButtons({ onDone, big }: { onDone?: () => void; big?: boolean }) {
  const toast = useStore((s) => s.toast);
  const askText = useUi((s) => s.askText);

  const create = async () => {
    const parent = await open({ directory: true, title: "Where should the library live? (e.g. your Google Drive folder)" });
    if (!parent || Array.isArray(parent)) return;
    askText("Name your library", "Collector", "Create library", async (name) => {
      try {
        const lib = await api.createLibrary(parent, name);
        await useStore.getState().setLib(lib);
        onDone?.();
      } catch (e) {
        toast(errorText(e), "error");
      }
    });
  };

  const openExisting = async () => {
    const path = await open({ directory: true, title: "Choose a Collector library (a folder ending in .library)" });
    if (!path || Array.isArray(path)) return;
    try {
      const lib = await api.openLibrary(path);
      await useStore.getState().setLib(lib);
      onDone?.();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <>
      <button className={big ? "primary-btn big" : "ghost-btn"} onClick={create}>
        <Plus size={15} /> New library…
      </button>
      <button className={big ? "ghost-btn big" : "ghost-btn"} onClick={openExisting}>
        <FolderOpen size={15} /> Open library…
      </button>
    </>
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
        <p className="muted small">
          Tip: create the library inside your Google Drive folder to use it on all your computers. Keep that folder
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

/** Shown when a new version is available. */
export function UpdatePrompt() {
  const u = useUpdate();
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
            : `You have ${useStore.getState().app?.version}. Your library is not touched by the update.`}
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
