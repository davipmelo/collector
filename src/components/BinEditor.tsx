// The smart bin editor: a name, "all" or "any", and a list of rules, with a live preview of the
// items that match while the rules are being changed.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { thumbUrl } from "../api";
import { useUi } from "../actions";
import { useStore } from "../store";
import { listedTagIds, sortTagIds, tagByName, tagCounts, tagName } from "../tags";
import {
  binMatcher,
  createBin,
  defaultValue,
  deleteBin,
  emptyRules,
  fieldDef,
  FIELDS,
  folderTree,
  newRule,
  parseRules,
  ruleReady,
  updateBin,
  type FieldKey,
  type Rule,
  type Rules,
} from "../bins";
import { thumbSrc } from "../thumbCache";
import { ChevronDown, Plus, SmartBin, Trash2, X } from "../icons";
import { t, tn } from "../i18n";

export function BinEditor() {
  const target = useUi((s) => s.binEditor);
  if (!target) return null;
  return <Editor key={target.id ?? "new"} id={target.id} />;
}

function Editor({ id }: { id: string | null }) {
  const close = () => useUi.getState().openBinEditor(null);
  const bins = useStore((s) => s.bins);
  const items = useStore((s) => s.items);
  const folders = useStore((s) => s.folders);
  const lib = useStore((s) => s.lib)!;
  const bin = id ? bins.find((b) => b.id === id) : undefined;
  const [name, setName] = useState(bin?.name ?? "");
  const [rules, setRules] = useState<Rules>(() => (bin ? parseRules(bin.rules) : emptyRules()));
  const [saving, setSaving] = useState(false);

  const tree = useMemo(() => folderTree(folders), [folders]);
  const matched = useMemo(() => {
    const test = binMatcher(rules, tree);
    return items.filter(test);
  }, [rules, tree, items]);
  const ready = rules.rules.filter(ruleReady).length;

  const setRule = (i: number, r: Rule) => setRules((s) => ({ ...s, rules: s.rules.map((x, j) => (j === i ? r : x)) }));
  const removeRule = (i: number) => setRules((s) => ({ ...s, rules: s.rules.filter((_, j) => j !== i) }));
  const addRule = () => setRules((s) => ({ ...s, rules: [...s.rules, newRule(s.rules[s.rules.length - 1]?.field === "tags" ? "rating" : "tags")] }));

  const finalName = name.trim() || t("Untitled Smart Bin");
  const save = async () => {
    setSaving(true);
    try {
      if (bin) await updateBin(bin, finalName, rules);
      else {
        const newId = await createBin(finalName, rules);
        useStore.getState().toggleExpanded("smart-bins", true);
        useStore.getState().setSource({ kind: "bin", id: newId });
      }
      close();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-back" onMouseDown={close}>
      <div
        className="modal bin-editor"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.stopPropagation(), close());
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
        }}
      >
        <div className="bin-head">
          <span className="bin-badge">
            <SmartBin size={20} />
          </span>
          <div className="bin-title">
            <span className="bin-kicker">{bin ? t("Edit smart bin") : t("New smart bin")}</span>
            <input
              className="bin-name"
              autoFocus
              placeholder={t("Name this smart bin")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
            <X size={16} />
          </button>
        </div>

        <div className="bin-match">
          <span>{t("Show items that match")}</span>
          <div className="seg">
            <button className={rules.match === "all" ? "on" : ""} onClick={() => setRules((s) => ({ ...s, match: "all" }))}>
              {t("all")}
            </button>
            <button className={rules.match === "any" ? "on" : ""} onClick={() => setRules((s) => ({ ...s, match: "any" }))}>
              {t("any")}
            </button>
          </div>
          <span>{t("of these rules:")}</span>
        </div>

        <div className="bin-rules">
          {rules.rules.map((r, i) => (
            <RuleRow key={i} rule={r} index={i} match={rules.match} onChange={(nr) => setRule(i, nr)} onRemove={() => removeRule(i)} />
          ))}
          {!rules.rules.length && <div className="bin-empty">{t("No rules yet: add one to choose what goes in this bin.")}</div>}
          <button className="bin-add" onClick={addRule}>
            <Plus size={14} /> {t("Add rule")}
          </button>
        </div>

        <div className="bin-preview">
          <div className="bin-preview-head">
            <b>{ready ? tn(matched.length, "{n} item", "{n} items") : t("No items yet")}</b>
            <span className="muted small">{ready ? t("match right now, and new ones join by themselves") : t("finish a rule to see what it finds")}</span>
          </div>
          <div className="bin-thumbs">
            {matched.slice(0, 14).map((it) => {
              const th = thumbUrl(lib, it, it.media?.phash ?? 0);
              return <div key={it.id} className="bin-thumb">{th && <img src={thumbSrc(th)} alt="" draggable={false} />}</div>;
            })}
            {matched.length > 14 && <div className="bin-thumb more">+{(matched.length - 14).toLocaleString()}</div>}
          </div>
        </div>

        <div className="modal-actions">
          {bin && (
            <button
              className="ghost-btn danger bin-delete"
              onClick={() => {
                close();
                deleteBin(bin);
              }}
            >
              <Trash2 size={14} /> {t("Delete")}
            </button>
          )}
          <button className="ghost-btn" onClick={close}>
            {t("Cancel")}
          </button>
          <button className="primary-btn" onClick={save} disabled={saving}>
            {bin ? t("Save") : t("Create Smart Bin")}
          </button>
        </div>
      </div>
    </div>
  );
}

function RuleRow({
  rule,
  index,
  match,
  onChange,
  onRemove,
}: {
  rule: Rule;
  index: number;
  match: "all" | "any";
  onChange: (r: Rule) => void;
  onRemove: () => void;
}) {
  const f = fieldDef(rule.field);
  const op = f.ops.find((o) => o.key === rule.op) ?? f.ops[0];
  const groups = [...new Set(FIELDS.map((x) => x.group))];

  const setField = (key: FieldKey) => onChange(newRule(key));
  const setOp = (key: string) => {
    const next = f.ops.find((o) => o.key === key)!;
    // Keep the value when the new operation takes the same kind of value.
    onChange({ ...rule, op: key, value: next.value === op.value ? rule.value : defaultValue(next.value) });
  };

  return (
    <div className={`bin-rule ${ruleReady(rule) ? "" : "incomplete"}`}>
      <span className="bin-rule-join">{index === 0 ? t("Where") : match === "all" ? t("and") : t("or")}</span>
      <Dropdown
        value={rule.field}
        onChange={(v) => setField(v as FieldKey)}
        options={groups.flatMap((g) => FIELDS.filter((x) => x.group === g).map((x) => ({ value: x.key, label: x.label, group: g })))}
      />
      <Dropdown value={op.key} onChange={setOp} options={f.ops.map((o) => ({ value: o.key, label: o.label }))} />
      <button className="bin-rule-remove" onClick={onRemove} title={t("Remove this rule")}>
        <X size={13} />
      </button>
      {op.value !== "none" && (
        <div className="bin-rule-value">
          <ValueEditor rule={rule} kind={op.value} onChange={(value) => onChange({ ...rule, value })} />
        </div>
      )}
    </div>
  );
}

interface Option {
  value: string;
  label: string;
  group?: string;
}

/** A select drawn in the app's theme (the system's own list ignores it on Windows). */
function Dropdown({ value, options, onChange }: { value: string; options: Option[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  const show = () => {
    if (!btn.current) return;
    setRect(btn.current.getBoundingClientRect());
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (v: string) => {
    setOpen(false);
    if (v !== value) onChange(v);
    btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const close = () => setOpen(false);
    // The list is fixed in place, so it closes when what's under it scrolls away.
    const scroll = (e: Event) => !pop.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", down, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", scroll, true);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) pop.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }, [open, hi]);

  // Below the button, or above when there isn't room.
  let style: React.CSSProperties | undefined;
  if (rect) {
    const below = window.innerHeight - rect.bottom - 12;
    const up = below < 200 && rect.top > below;
    style = {
      left: rect.left,
      minWidth: rect.width,
      maxHeight: Math.min(320, (up ? rect.top : below) - 8),
      ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    };
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`bin-select ${open ? "open" : ""}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              show();
            }
            return;
          }
          if (e.key === "ArrowDown") setHi((h) => Math.min(options.length - 1, h + 1));
          else if (e.key === "ArrowUp") setHi((h) => Math.max(0, h - 1));
          else if (e.key === "Enter" || e.key === " ") pick(options[hi].value);
          else if (e.key === "Escape" || e.key === "Tab") {
            if (e.key === "Escape") e.stopPropagation();
            setOpen(false);
            return;
          } else return;
          e.preventDefault();
        }}
      >
        <span>{current?.label ?? "—"}</span>
        <ChevronDown size={12} />
      </button>
      {open && style && (
        <div ref={pop} className="token-pop dd-pop" style={style}>
          {options.map((o, i) => (
            <div key={o.value} style={{ display: "contents" }}>
              {o.group && o.group !== options[i - 1]?.group && <div className="dd-group">{o.group}</div>}
              <button
                type="button"
                className={`dd-row ${i === hi ? "on" : ""} ${o.value === value ? "picked" : ""}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o.value)}
              >
                <span className="dd-check">{o.value === value ? "✓" : ""}</span>
                {o.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function ValueEditor({ rule, kind, onChange }: { rule: Rule; kind: string; onChange: (v: unknown) => void }) {
  const f = fieldDef(rule.field);
  const items = useStore((s) => s.items);
  const tags = useStore((s) => s.tags);
  const tagSort = useStore((s) => s.prefs.tagSort);
  const favFirst = useStore((s) => s.prefs.tagFavFirst);
  const folders = useStore((s) => s.folders);
  const list = Array.isArray(rule.value) ? (rule.value as string[]) : [];

  if (kind === "tags") {
    const counts = tagCounts(items);
    const ids = sortTagIds(listedTagIds(tags, counts), (id) => counts.get(id) ?? 0, tagSort, favFirst);
    // Rules from before 0.4.0 keep tag names: show them by the tag that has that name now.
    const options = ids.map((id) => ({ key: id, label: tagName(id), hint: String(counts.get(id) ?? 0) }));
    for (const v of list) if (!options.some((o) => o.key === v)) options.push({ key: v, label: tagByName(v)?.name ?? v, hint: "" });
    return <TokenPicker value={list} options={options} placeholder={t("Type a tag…")} onChange={onChange} />;
  }
  if (kind === "folders") {
    const byId = new Map(folders.map((x) => [x.id, x]));
    const path = (id: string) => {
      const parts: string[] = [];
      let cur = byId.get(id);
      for (let guard = 0; cur && guard < 20; guard++) {
        parts.unshift(cur.name);
        cur = cur.parent ? byId.get(cur.parent) : undefined;
      }
      return parts.join(" / ");
    };
    const options = folders.map((x) => ({ key: x.id, label: path(x.id), hint: "" })).sort((a, b) => a.label.localeCompare(b.label));
    return (
      <div className="bin-col">
        <TokenPicker value={list} options={options} placeholder={t("Type a folder…")} onChange={onChange} />
        <span className="muted small">{t("Subfolders count too.")}</span>
      </div>
    );
  }
  if (kind === "choices") {
    return (
      <div className="bin-pills">
        {(f.choices ?? []).map((c) => {
          const on = list.includes(c.key);
          return (
            <button
              key={c.key}
              className={`bin-pill ${on ? "on" : ""}`}
              onClick={() => onChange(on ? list.filter((x) => x !== c.key) : [...list, c.key])}
            >
              {c.color && <span className="bin-swatch" style={{ background: c.color }} />}
              {c.label}
            </button>
          );
        })}
      </div>
    );
  }
  if (kind === "number" || kind === "days") {
    const isRating = rule.field === "rating";
    if (isRating) {
      const n = Number(rule.value) || 0;
      return (
        <div className="bin-pills">
          {[0, 1, 2, 3, 4, 5].map((v) => (
            <button key={v} className={`bin-pill ${n === v ? "on" : ""}`} onClick={() => onChange(v)}>
              {v === 0 ? t("No stars") : "★".repeat(v)}
            </button>
          ))}
        </div>
      );
    }
    return (
      <div className="bin-number">
        <input
          className="field"
          type="number"
          min={0}
          step={rule.field === "size" ? 0.1 : 1}
          value={String(rule.value ?? "")}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        />
        <span className="muted">{kind === "days" ? (Number(rule.value) === 1 ? t("day") : t("days")) : f.unit}</span>
      </div>
    );
  }
  if (kind === "date") {
    return <input className="field bin-date" type="date" value={String(rule.value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <input
      className="field"
      placeholder={rule.field === "ext" ? "jpg, png, mp4" : t("Text")}
      value={String(rule.value ?? "")}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Chips for the chosen values and a field that searches the options while typing. */
function TokenPicker({
  value,
  options,
  placeholder,
  onChange,
}: {
  value: string[];
  options: { key: string; label: string; hint: string }[];
  placeholder: string;
  onChange: (v: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const label = new Map(options.map((o) => [o.key, o.label]));

  const query = q.trim().toLowerCase();
  const shown = useMemo(() => {
    const pool = options.filter((o) => !value.includes(o.key));
    if (!query) return pool.slice(0, 40);
    const starts = pool.filter((o) => o.label.toLowerCase().startsWith(query));
    const contains = pool.filter((o) => !o.label.toLowerCase().startsWith(query) && o.label.toLowerCase().includes(query));
    return [...starts, ...contains].slice(0, 40);
  }, [options, value, query]);
  useEffect(() => setHi(0), [query]);

  // The list floats over the dialog (it would be cut off at the dialog's edge otherwise).
  useLayoutEffect(() => {
    if (open && wrap.current) setRect(wrap.current.getBoundingClientRect());
  }, [open, value.length, q]);

  const add = (key: string) => {
    onChange([...value, key]);
    setQ("");
  };

  const below = rect ? window.innerHeight - rect.bottom > 220 : true;
  return (
    <div className="token-picker" ref={wrap} onClick={() => wrap.current?.querySelector("input")?.focus()}>
      {value.map((k) => (
        <span key={k} className="tag-chip item-tag">
          <span>{label.get(k) ?? k}</span>
          <button onClick={(e) => (e.stopPropagation(), onChange(value.filter((x) => x !== k)))}>
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        value={q}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => Math.min(shown.length - 1, h + 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => Math.max(0, h - 1)));
          else if (e.key === "Enter" && shown[hi]) (e.preventDefault(), add(shown[hi].key));
          else if (e.key === "Backspace" && !q && value.length) onChange(value.slice(0, -1));
        }}
      />
      {open && rect && (
        <div
          className="token-pop"
          style={{
            left: rect.left,
            width: rect.width,
            ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }),
          }}
        >
          {shown.map((o, i) => (
            <button
              key={o.key}
              className={`tag-suggest-row ${i === hi ? "on" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => add(o.key)}
            >
              <span>{o.label}</span>
              {o.hint && <span className="muted small">{o.hint}</span>}
            </button>
          ))}
          {!shown.length && <div className="muted small tag-suggest-empty">{options.length ? t("Nothing matches") : t("Nothing to choose yet")}</div>}
        </div>
      )}
    </div>
  );
}
