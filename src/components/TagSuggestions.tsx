// The AI's suggested tags, under the tags of the selected items in the right panel: a few dim
// chips with a "+", the tags most likely to fit them. A click puts the tag on (on every selected
// item); the × says it doesn't fit (never suggested for those items again, and the AI learns
// from it, as with "Doesn't fit" in Tagging). Nothing is tagged without a click.
//
// Only tags with enough examples are suggested (see SUGGEST_MIN_EXAMPLES), and not those turned
// off with "Suggest with the AI" in the tag's menu (a tag too broad to guess, like a batch's).
// With many items selected, a tag's chance is its average over them, and the tooltip says how
// many of them it fits.

import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Item } from "../api";
import { useStore } from "../store";
import { SUGGEST_MAX, SUGGEST_MIN_CHANCE, suggestableTags, useAi } from "../ai";
import { undoGroup } from "../history";
import { noteRecentTag, tagHex, tagName } from "../tags";
import { tagMenu } from "./menus";
import { Plus, X } from "../icons";
import { t } from "../i18n";

const NO_CHANCES = new Map<string, number>();
/**
 * The AI's chance, 0–1, that each tag fits the items (their average), most likely first; empty
 * while it isn't known. Tags with few examples or left out of suggestions have none.
 * While other items' chances are on their way the last ones stay (`stale`), so lists don't jump twice.
 */
export function useTagChances(items: Item[], on: boolean): { chances: Map<string, number>; stale: boolean } {
  const installed = useAi((s) => !!s.status?.installed);
  const models = useAi((s) => s.models);
  const indexed = useAi((s) => s.status?.indexed);
  const [res, setRes] = useState<{ key: string; map: Map<string, number> } | null>(null);
  const key = items.map((i) => i.id).join(",");
  useEffect(() => {
    if (!on || !installed || !key) return;
    let live = true;
    // Going through pictures with the arrows: ask only once the selection rests.
    const timer = window.setTimeout(() => {
      api
        .aiSuggestTags(key.split(","), suggestableTags())
        .then((r) => live && setRes({ key, map: new Map(r.tags.map(([id, c]) => [id, c])) }))
        .catch((e) => {
          console.warn("ai suggest", e);
          if (live) setRes({ key, map: NO_CHANCES });
        });
    }, 90);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [on, installed, models, key, indexed]);
  if (!on || !installed || !key || !res) return { chances: NO_CHANCES, stale: false };
  return { chances: res.map, stale: res.key !== key };
}

type Sug = { id: string; chance: number; fits: number };

export function TagSuggestions({ items }: { items: Item[] }) {
  const status = useAi((s) => s.status);
  const models = useAi((s) => s.models);
  const indexing = useAi((s) => s.indexing);
  const tags = useStore((s) => s.tags);
  const change = useStore((s) => s.change);
  const [result, setResult] = useState<{ key: string; analyzed: number; tags: [string, number, number][] } | null>(null);

  const ids = items.map((i) => i.id);
  // What the suggestions depend on: the items, their tags and turned-down tags.
  const key = JSON.stringify(items.map((i) => [i.id, i.tags.length, i.notTags?.length ?? 0]));
  const on = !!status?.installed;

  useEffect(() => {
    if (!on || !ids.length) return;
    let live = true;
    // Moving through the gallery with the arrows: ask only once the selection rests.
    const timer = window.setTimeout(() => {
      api
        .aiSuggestTags(ids, suggestableTags())
        .then((r) => live && setResult({ key, ...r }))
        .catch((e) => console.warn("ai suggest", e));
    }, 90);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key, models, tags, status?.indexed]);

  // While the next item's suggestions are on their way (a fraction of a second), the last ones
  // stay, dimmed, so the panel doesn't shrink and grow back under the pointer.
  const last = useRef<{ analyzed: number; tags: [string, number, number][] } | null>(null);
  const fresh = !!result && result.key === key;
  if (fresh) last.current = result;
  const src = fresh ? result : last.current;
  const stale = !fresh && !!src;

  const list: Sug[] = useMemo(() => {
    if (!src) return [];
    const out: Sug[] = [];
    for (const [id, chance, fits] of src.tags) {
      if (chance < SUGGEST_MIN_CHANCE) break;
      // Not one every item already has, nor one turned down for all of them.
      if (items.every((i) => i.tags.includes(id))) continue;
      if (items.every((i) => i.notTags?.includes(id) || i.tags.includes(id))) continue;
      out.push({ id, chance, fits });
      if (out.length >= SUGGEST_MAX) break;
    }
    return out;
  }, [src, items]);

  if (!on) return null;
  const analyzed = fresh ? result.analyzed : null;
  const waiting = analyzed === 0 && !!indexing && items.some((i) => i.kind !== "text" && i.kind !== "link");
  if (waiting)
    return (
      <div className="ai-sug-wait muted small">
        <span className="ai-sug-spinner" /> {t("Analyzing the picture…")}
      </div>
    );
  if (!list.length) return null;

  const n = analyzed ?? items.length;
  const add = (id: string) =>
    undoGroup("add tag", async () => {
      noteRecentTag(id);
      await change(ids, `tag:${id}`, true);
    });
  const reject = (id: string) => change(ids.filter((x) => !items.find((i) => i.id === x)?.tags.includes(id)), `notTag:${id}`, true);

  return (
    <div className={`ai-sug ${stale ? "stale" : ""}`} aria-label={t("Suggested tags")}>
      {list.map((s, i) => {
        const hex = tagHex(s.id);
        const pct = Math.round(s.chance * 100);
        const tip =
          n > 1
            ? t("Fits {k} of {n} · {p}% on average — click to add to all", { k: s.fits, n, p: pct })
            : t("{p}% chance — click to add", { p: pct });
        return (
          <span
            key={s.id}
            className={`tag-chip ai-sug-chip ${hex ? "colored" : ""}`}
            style={{ ...(hex ? { "--tag-color": hex } : {}), "--i": i } as React.CSSProperties}
            onContextMenu={(e) => {
              e.preventDefault();
              tagMenu(e.clientX, e.clientY, s.id);
            }}
          >
            <button className="ai-sug-add" title={tip} onClick={() => add(s.id)}>
              <Plus size={10} />
              <span>{tagName(s.id)}</span>
              {n > 1 && (
                <span className="ai-sug-count">
                  {s.fits}/{n}
                </span>
              )}
            </button>
            <button className="ai-sug-no" title={t("Doesn't fit (not suggested again)")} onClick={() => reject(s.id)}>
              <X size={10} />
            </button>
          </span>
        );
      })}
    </div>
  );
}
