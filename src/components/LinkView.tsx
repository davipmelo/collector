// A web link in the single view: its picture, title, description and site, and what can be done
// with it (open it, copy it, read the page again, change its title or picture).

import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, errorText, hostOf, thumbUrl, type Item } from "../api";
import { useStore } from "../store";
import { copyLink, openSource } from "../actions";
import { undoGroup } from "../history";
import { thumbSrc } from "../thumbCache";
import { Copy, ExternalLink, Globe, ImagePlus, Pencil, RotateCw, Trash2, Warning } from "../icons";
import { t } from "../i18n";

/** Read the page of a link again (title, description, picture, icon). */
export async function refreshLinkItem(id: string) {
  const st = useStore.getState();
  try {
    await api.refreshLink(id);
    st.toast(t("Link updated"), "ok");
  } catch (e) {
    st.toast(errorText(e), "error");
  } finally {
    await st.reload();
  }
}

/** Choose a picture for a link (from a file), or take its picture away (path null). */
export async function changeLinkPicture(id: string, remove = false) {
  const st = useStore.getState();
  let path: string | null = null;
  if (!remove) {
    const picked = await open({
      multiple: false,
      title: t("Choose a picture"),
      filters: [{ name: t("Images"), extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"] }],
    });
    if (typeof picked !== "string") return;
    path = picked;
  }
  try {
    await api.setLinkPicture(id, path, null);
    await st.reload();
  } catch (e) {
    st.toast(errorText(e), "error");
  }
}

export function LinkView({ item }: { item: Item }) {
  const lib = useStore((s) => s.lib)!;
  const m = item.media;
  const url = item.sourceUrl ?? "";
  const thumb = thumbUrl(lib, item, m?.phash ?? m?.fetchedAt ?? 0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(item.name), [item.name]);

  const saveName = () => {
    setEditing(false);
    const v = name.trim();
    if (!v || v === item.name) return setName(item.name);
    undoGroup(t("rename"), () => useStore.getState().change([item.id], "name", v));
  };
  const refresh = async () => {
    setBusy(true);
    await refreshLinkItem(item.id);
    setBusy(false);
  };

  return (
    <div className="link-view">
      <div className="link-card">
        {thumb ? (
          <img className="link-pic" src={thumbSrc(thumb)} alt="" draggable={false} />
        ) : (
          <div className="link-pic link-pic-none">
            {m?.icon ? <img src={m.icon} alt="" /> : <Globe size={40} />}
          </div>
        )}
        <div className="link-body">
          <div className="link-site">
            {m?.icon ? <img src={m.icon} alt="" /> : <Globe size={13} />}
            <span>{m?.site || hostOf(url)}</span>
          </div>
          {editing ? (
            <input
              className="field link-title-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") saveName();
                else if (e.key === "Escape") (setName(item.name), setEditing(false));
              }}
            />
          ) : (
            <h2 className="link-title" title={t("Double-click to rename")} onDoubleClick={() => setEditing(true)}>
              {item.name}
              <button className="icon-btn tiny" title={t("Rename")} onClick={() => setEditing(true)}>
                <Pencil size={12} />
              </button>
            </h2>
          )}
          {m?.title && m.title !== item.name && <p className="link-page-title muted small">{t("Page title: {title}", { title: m.title })}</p>}
          {m?.desc && <p className="link-desc">{m.desc}</p>}
          <a
            className="link-url"
            href={url}
            onClick={(e) => {
              e.preventDefault();
              if (url) openSource(url);
            }}
            title={url}
          >
            {url}
          </a>
          {m?.linkError && (
            <div className="link-error">
              <Warning size={13} />
              <span>
                {t("The page could not be read:")} <span className="muted">{m.linkError}</span>
              </span>
            </div>
          )}
          <div className="link-actions">
            <button className="primary-btn small" disabled={!url} onClick={() => openSource(url)}>
              <ExternalLink size={13} /> {t("Open in Browser")}
            </button>
            <button className="ghost-btn small" disabled={!url} onClick={() => copyLink(url)}>
              <Copy size={13} /> {t("Copy Link")}
            </button>
            <button className="ghost-btn small" disabled={busy || !url} onClick={refresh} title={t("Read the page again: title, description, picture")}>
              <RotateCw size={13} className={busy ? "spin" : ""} /> {m?.linkError ? t("Try Again") : t("Refresh")}
            </button>
            <button className="ghost-btn small" onClick={() => changeLinkPicture(item.id)}>
              <ImagePlus size={13} /> {thumb ? t("Change Picture…") : t("Add Picture…")}
            </button>
            {thumb && (
              <button className="ghost-btn small" onClick={() => changeLinkPicture(item.id, true)}>
                <Trash2 size={13} /> {t("Remove Picture")}
              </button>
            )}
          </div>
          {m?.fetchedAt ? <p className="muted small">{t("Read on {date}", { date: new Date(m.fetchedAt).toLocaleString() })}</p> : null}
        </div>
      </div>
    </div>
  );
}
