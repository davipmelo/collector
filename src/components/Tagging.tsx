// Tagging, in the left panel: pick a tag, and the gallery shows every item that doesn't have it
// yet, most likely to fit first (the local AI's ranking, see ai.ts). The bar on top shows the
// tag, its description (what the AI reads to know what the tag means) and what to do with the
// marked items: add the tag, or mark them as not fitting.

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../store";
import { useAi, acceptForTag, rejectForTag } from "../ai";
import { changeTag, newTag } from "../tagActions";
import { listedTagIds, tagById, tagCounts, tagHex, tagName } from "../tags";
import { Check, Plus, Sparkle, Tag, X } from "../icons";
import { t, tn } from "../i18n";
import { DescCell } from "./TagManager";

const mb = (b: number) => Math.round(b / 1e6).toLocaleString();
/** A download size the way people say it: "1.6 GB", "410 MB". */
const size = (b: number) =>
  b >= 1e9 ? `${(b / 1e9).toLocaleString(undefined, { maximumFractionDigits: 1 })} GB` : `${mb(b)} MB`;
const MODEL_SIZE = 1_601_434_076;

/** Downloading the model, or the button that starts it. */
function Install() {
  const status = useAi((s) => s.status);
  const dl = status?.download;
  return (
    <div className="tagging-install">
      <div className="empty-art">
        <Sparkle size={28} />
      </div>
      <h2>{t("Tag with the local AI")}</h2>
      <p>
        {t(
          "Pick a tag and the AI shows the pictures that look like they fit it, most likely first. You mark the right ones and add the tag to all of them at once.",
        )}
      </p>
      <p className="muted small">
        {t("The AI runs on this computer (on the graphics card, if there is one): nothing is sent anywhere, and it costs nothing. It is a one-time download of {size}.", {
          size: size(status?.size ?? MODEL_SIZE),
        })}
      </p>
      {dl ? (
        <div className="tagging-dl">
          <div className="tagging-meter">
            <div style={{ width: `${Math.min(100, (dl.done / Math.max(1, dl.total)) * 100)}%` }} />
          </div>
          <span className="muted small">
            {mb(dl.done)} / {mb(dl.total)} MB
          </span>
          <button className="ghost-btn small" onClick={() => useAi.getState().cancelInstall()}>
            {t("Cancel")}
          </button>
        </div>
      ) : (
        <button className="primary-btn" onClick={() => useAi.getState().install()}>
          <Sparkle size={15} /> {t("Download the AI ({size})", { size: size(status?.size ?? MODEL_SIZE) })}
        </button>
      )}
    </div>
  );
}

/** How far the AI is in analyzing the catalog's pictures. */
function Progress() {
  const indexing = useAi((s) => s.indexing);
  const gpu = useAi((s) => s.status?.gpu);
  if (!indexing || indexing.done >= indexing.total) return null;
  return (
    <span className="tagging-progress muted small" title={t("Pictures not analyzed yet don't show up here; they join as they are done.")}>
      <span className="spinner tiny" />
      {t("Analyzing pictures {done} of {total}", { done: indexing.done.toLocaleString(), total: indexing.total.toLocaleString() })}
      {gpu != null && <> · {gpu ? t("on the graphics card") : t("on the processor")}</>}
    </span>
  );
}

/** The list of tags to pick from. */
function Picker() {
  const tags = useStore((s) => s.tags);
  const items = useStore((s) => s.items);
  const [q, setQ] = useState("");
  const counts = useMemo(() => tagCounts(items), [items]);
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    let ids = listedTagIds(tags, counts);
    if (query) ids = ids.filter((id) => tagName(id).toLowerCase().includes(query));
    return ids.sort((a, b) => tagName(a).localeCompare(tagName(b)));
  }, [tags, counts, q]);
  const pick = (id: string) => useStore.getState().setSource({ kind: "tagging", tag: id });
  return (
    <div className="tagging-picker">
      <div className="tagging-picker-head">
        <h2>{t("Which tag do you want to put on pictures?")}</h2>
        <p className="muted">
          {t("The AI goes by the tag's description (or its name, when it has none) and by the pictures that already have it. The better the description, the better the first suggestions.")}
        </p>
        <div className="tagging-picker-tools">
          <input
            className="field"
            placeholder={t("Find tag…")}
            value={q}
            autoFocus
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && rows.length) pick(rows[0]);
            }}
          />
          <button className="ghost-btn small" onClick={() => newTag(false, pick)}>
            <Plus size={13} /> {t("New tag")}
          </button>
          <Progress />
        </div>
      </div>
      <div className="tagging-list">
        {rows.map((id) => {
          const hex = tagHex(id);
          return (
            <div key={id} className="tagging-row" role="button" title={t("Look for pictures for this tag")} onClick={() => pick(id)}>
              <Tag size={14} weight={tagById(id)?.fav ? "fill" : "regular"} style={hex ? { color: hex } : undefined} />
              <span className="tagging-row-name">{tagName(id)}</span>
              <DescCell id={id} value={tagById(id)?.note ?? ""} placeholder={t("No description")} />
              <span className="tagging-row-count muted">{(counts.get(id) ?? 0).toLocaleString()}</span>
            </div>
          );
        })}
        {!rows.length && <div className="muted pad">{q ? t("Nothing matches") : t("No tags yet.")}</div>}
      </div>
    </div>
  );
}

/** Shown in the gallery when Tagging has no tag picked yet (or the AI isn't here). */
export function TaggingHome() {
  const status = useAi((s) => s.status);
  useEffect(() => {
    if (!status) useAi.getState().refresh();
  }, [status]);
  if (!status) return <div className="empty"><div className="spinner" /></div>;
  if (!status.available)
    return (
      <div className="empty">
        <h2>{t("The local AI doesn't run on this computer")}</h2>
        <p>{t("It needs a Mac with Apple Silicon (M1 or newer) or Windows.")}</p>
      </div>
    );
  if (!status.installed) return <Install />;
  return <Picker />;
}

/** Shown in the gallery when the open tag has nothing to suggest (yet). */
export function TaggingEmpty() {
  const ranking = useAi((s) => s.ranking);
  const rank = useAi((s) => s.rank);
  const indexing = useAi((s) => s.indexing);
  if (ranking || !rank) return <div className="empty"><div className="spinner" /></div>;
  return (
    <div className="empty">
      <h2>{t("Nothing left to suggest")}</h2>
      <p>{indexing ? t("Pictures are still being analyzed; more may show up in a moment.") : t("Every picture either has this tag or was marked as not fitting it.")}</p>
    </div>
  );
}

/** The bar above the gallery while a tag is open in Tagging. */
export function TaggingBar({ count, total }: { count: number; total: number }) {
  const source = useStore((s) => s.source);
  const selection = useStore((s) => s.selection);
  const selectMode = useStore((s) => s.selectMode);
  useStore((s) => s.tags); // the name, color and description shown here
  const ranking = useAi((s) => s.ranking);
  const showAll = useAi((s) => s.showAll);
  const status = useAi((s) => s.status);
  const tag = source.kind === "tagging" ? source.tag : null;
  const note = tag ? (tagById(tag)?.note ?? "") : "";
  const [desc, setDesc] = useState(note);
  useEffect(() => setDesc(note), [note, tag]);
  if (!tag || !status?.installed) return null;
  const hex = tagHex(tag);
  const n = selection.length;
  const commit = () => {
    const v = desc.trim();
    if (v !== note.trim()) changeTag(tag, "note", v || null);
  };
  return (
    <div className="tagging-bar">
      <div className="tagging-bar-top">
        <button
          className="tagging-chip"
          title={t("Pick another tag")}
          onClick={() => useStore.getState().setSource({ kind: "tagging", tag: null })}
        >
          <Tag size={14} style={hex ? { color: hex } : undefined} />
          {tagName(tag)}
          <X size={12} className="muted" />
        </button>
        <span className="muted small">
          {ranking ? (
            <span className="tagging-progress">
              <span className="spinner tiny" /> {t("Looking for pictures…")}
            </span>
          ) : count < total ? (
            <>
              {tn(count, "1 likely picture (of {total} without this tag), most likely first", "{n} likely pictures (of {total} without this tag), most likely first", { total })}{" "}
              <button className="link-btn" onClick={() => useAi.setState({ showAll: true })} title={t("Show the pictures the AI gives little chance of fitting too")}>
                {t("Show all")}
              </button>
            </>
          ) : (
            <>
              {tn(count, "1 picture without this tag, most likely to fit first", "{n} pictures without this tag, most likely to fit first")}
              {showAll && (
                <>
                  {" "}
                  <button className="link-btn" onClick={() => useAi.setState({ showAll: false })} title={t("Show only the pictures with a fair chance of fitting")}>
                    {t("Only the likely ones")}
                  </button>
                </>
              )}
            </>
          )}
        </span>
        <Progress />
        <span className="ml-auto" />
        {!selectMode && n > 0 && (
          <>
            <button className="ghost-btn small" onClick={() => rejectForTag(selection)} title={t("These pictures don't fit this tag: they leave the list and are not suggested for it again")}>
              <X size={13} /> {t("Doesn't fit ({n})", { n })}
            </button>
            <button className="primary-btn small" onClick={() => acceptForTag(selection)}>
              <Check size={14} /> {t("Add “{tag}” ({n})", { tag: tagName(tag), n })}
            </button>
          </>
        )}
        {!selectMode && n === 0 && <span className="muted small">{t("Press X to select pictures")}</span>}
      </div>
      <input
        className="field tagging-desc"
        value={desc}
        placeholder={t("Describe this tag in your words (what it shows, the mood, the style). The AI reads this to find the pictures.")}
        onChange={(e) => setDesc(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLElement).blur();
          if (e.key === "Escape") {
            setDesc(note);
            setTimeout(() => (e.target as HTMLElement).blur());
          }
        }}
      />
    </div>
  );
}
