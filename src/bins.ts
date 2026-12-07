// Smart bins: saved sets of rules (like Eagle's smart folders). A bin has no items of its own:
// it shows every item (not in the Trash) that matches its rules, so it stays up to date by itself.
//
// A bin is stored in the catalog as entity "bin" with the fields name, rules and deleted, and
// syncs to the other computers like folders do. Its rules are { match, rules: Rule[] }.

import { api, errorText, type Bin, type Item } from "./api";
import { dims, FAMILIES, hostOf, LABELS, orientationOf } from "./filter";
import { FOLDER_COLORS } from "./folderColor";
import { sortGroups, tagById, tagByName } from "./tags";
import { record } from "./history";
import { useStore } from "./store";
import { t, tn } from "./i18n";

export type FieldKey =
  | "tags"
  | "tagGroup"
  | "tagColor"
  | "tagFav"
  | "tagCount"
  | "site"
  | "folder"
  | "favorite"
  | "rating"
  | "label"
  | "color"
  | "kind"
  | "ext"
  | "orientation"
  | "width"
  | "height"
  | "size"
  | "imported"
  | "created"
  | "name";

export interface Rule {
  field: FieldKey;
  op: string;
  /** string[] for choices, number for amounts and days, "YYYY-MM-DD" for dates, string for text. */
  value: unknown;
}

export interface Rules {
  /** "all": an item must match every rule; "any": one is enough. */
  match: "all" | "any";
  rules: Rule[];
}

export type ValueKind = "none" | "tags" | "folders" | "choices" | "number" | "days" | "date" | "text";

export interface OpDef {
  key: string;
  label: string;
  value: ValueKind;
}

export interface FieldDef {
  key: FieldKey;
  label: string;
  group: string;
  ops: OpDef[];
  /** For "choices": the options. */
  choices?: { key: string; label: string; color?: string }[];
  /** Unit shown after a number. */
  unit?: string;
}

const NUM_OPS: OpDef[] = [
  { key: ">=", get label() { return t("is at least"); }, value: "number" },
  { key: "<=", get label() { return t("is at most"); }, value: "number" },
  { key: "=", get label() { return t("is exactly"); }, value: "number" },
];
const DATE_OPS: OpDef[] = [
  { key: "last", get label() { return t("is in the last"); }, value: "days" },
  { key: "notlast", get label() { return t("is not in the last"); }, value: "days" },
  { key: "after", get label() { return t("is after"); }, value: "date" },
  { key: "before", get label() { return t("is before"); }, value: "date" },
];

export const FIELDS: FieldDef[] = [
  {
    key: "tags",
    get label() { return t("Tags"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "any", get label() { return t("include any of"); }, value: "tags" },
      { key: "all", get label() { return t("include all of"); }, value: "tags" },
      { key: "none", get label() { return t("include none of"); }, value: "tags" },
      { key: "empty", get label() { return t("are empty"); }, value: "none" },
      { key: "some", get label() { return t("are not empty"); }, value: "none" },
    ],
  },
  {
    key: "tagGroup",
    get label() { return t("Tag group"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "any", get label() { return t("has a tag in"); }, value: "choices" },
      { key: "none", get label() { return t("has no tag in"); }, value: "choices" },
    ],
    get choices() {
      return sortGroups(useStore.getState().tagGroups).map((g) => ({ key: g.id, label: g.name }));
    },
  },
  {
    key: "tagColor",
    get label() { return t("Tag color"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "any", get label() { return t("has a tag colored"); }, value: "choices" },
      { key: "none", get label() { return t("has no tag colored"); }, value: "choices" },
    ],
    choices: FOLDER_COLORS.map((c) => ({ key: c.key, get label() { return c.name; }, color: c.hex })),
  },
  {
    key: "tagFav",
    get label() { return t("Favorite tags"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "yes", get label() { return t("has a favorite tag"); }, value: "none" },
      { key: "no", get label() { return t("has no favorite tag"); }, value: "none" },
    ],
  },
  { key: "tagCount", get label() { return t("Number of tags"); }, get group() { return t("Organization"); }, ops: NUM_OPS },
  {
    key: "folder",
    get label() { return t("Folder"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "in", get label() { return t("is any of"); }, value: "folders" },
      { key: "notin", get label() { return t("is none of"); }, value: "folders" },
      { key: "empty", get label() { return t("is not set (no folder)"); }, value: "none" },
      { key: "some", get label() { return t("is set (in a folder)"); }, value: "none" },
    ],
  },
  {
    key: "favorite",
    get label() { return t("Favorite"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "yes", get label() { return t("is a favorite"); }, value: "none" },
      { key: "no", get label() { return t("is not a favorite"); }, value: "none" },
    ],
  },
  { key: "rating", get label() { return t("Rating"); }, get group() { return t("Organization"); }, ops: NUM_OPS, unit: "★" },
  {
    key: "label",
    get label() { return t("Color label"); },
    get group() { return t("Organization"); },
    ops: [
      { key: "in", get label() { return t("is any of"); }, value: "choices" },
      { key: "notin", get label() { return t("is none of"); }, value: "choices" },
      { key: "empty", get label() { return t("is not set"); }, value: "none" },
    ],
    choices: LABELS.map((l) => ({ key: l.key, get label() { return l.label; }, color: l.color })),
  },
  {
    key: "color",
    get label() { return t("Colors in the image"); },
    get group() { return t("Picture"); },
    ops: [
      { key: "any", get label() { return t("include any of"); }, value: "choices" },
      { key: "all", get label() { return t("include all of"); }, value: "choices" },
      { key: "none", get label() { return t("include none of"); }, value: "choices" },
    ],
    choices: FAMILIES.map((f) => ({ key: f.key, get label() { return f.label; }, color: f.color })),
  },
  {
    key: "orientation",
    get label() { return t("Orientation"); },
    get group() { return t("Picture"); },
    ops: [
      { key: "in", get label() { return t("is any of"); }, value: "choices" },
      { key: "notin", get label() { return t("is none of"); }, value: "choices" },
    ],
    choices: [
      { key: "portrait", get label() { return t("Portrait"); } },
      { key: "landscape", get label() { return t("Landscape"); } },
      { key: "square", get label() { return t("Square"); } },
      { key: "panorama", get label() { return t("Panorama"); } },
    ],
  },
  { key: "width", get label() { return t("Width"); }, get group() { return t("Picture"); }, ops: NUM_OPS, unit: "px" },
  { key: "height", get label() { return t("Height"); }, get group() { return t("Picture"); }, ops: NUM_OPS, unit: "px" },
  {
    key: "kind",
    get label() { return t("Type"); },
    get group() { return t("File"); },
    ops: [
      { key: "in", get label() { return t("is any of"); }, value: "choices" },
      { key: "notin", get label() { return t("is none of"); }, value: "choices" },
    ],
    choices: [
      { key: "image", get label() { return t("Image"); } },
      { key: "gif", get label() { return t("GIF"); } },
      { key: "video", get label() { return t("Video"); } },
      { key: "youtube", get label() { return "YouTube"; } },
      { key: "text", get label() { return t("Text"); } },
      { key: "pdf", get label() { return "PDF"; } },
      { key: "link", get label() { return t("Link"); } },
    ],
  },
  {
    key: "ext",
    get label() { return t("Extension"); },
    get group() { return t("File"); },
    ops: [
      { key: "in", get label() { return t("is any of"); }, value: "text" },
      { key: "notin", get label() { return t("is none of"); }, value: "text" },
    ],
  },
  {
    key: "size",
    get label() { return t("File size"); },
    get group() { return t("File"); },
    ops: NUM_OPS.filter((o) => o.key !== "="),
    unit: "MB",
  },
  {
    key: "name",
    get label() { return t("Name"); },
    get group() { return t("File"); },
    ops: [
      { key: "contains", get label() { return t("contains"); }, value: "text" },
      { key: "notcontains", get label() { return t("does not contain"); }, value: "text" },
      { key: "starts", get label() { return t("starts with"); }, value: "text" },
      { key: "ends", get label() { return t("ends with"); }, value: "text" },
      { key: "is", get label() { return t("is"); }, value: "text" },
    ],
  },
  {
    key: "site",
    get label() { return t("Site"); },
    get group() { return t("File"); },
    ops: [
      { key: "contains", get label() { return t("contains"); }, value: "text" },
      { key: "notcontains", get label() { return t("does not contain"); }, value: "text" },
      { key: "is", get label() { return t("is"); }, value: "text" },
    ],
  },
  { key: "imported", get label() { return t("Date added"); }, get group() { return t("Dates"); }, ops: DATE_OPS },
  { key: "created", get label() { return t("Date created"); }, get group() { return t("Dates"); }, ops: DATE_OPS },
];

export const fieldDef = (k: FieldKey) => FIELDS.find((f) => f.key === k) ?? FIELDS[0];

/** A rule for a field with its first operation and an empty value. */
export function newRule(field: FieldKey = "tags"): Rule {
  const f = fieldDef(field);
  const op = f.ops[0];
  return { field, op: op.key, value: field === "rating" ? 3 : defaultValue(op.value) };
}

export function defaultValue(kind: ValueKind): unknown {
  switch (kind) {
    case "tags":
    case "folders":
    case "choices":
      return [];
    case "number":
      return 0;
    case "days":
      return 7;
    case "date":
      return new Date().toISOString().slice(0, 10);
    case "text":
      return "";
    default:
      return null;
  }
}

export function emptyRules(): Rules {
  return { match: "all", rules: [newRule("tags")] };
}

/** Rules read from the catalog, made safe to use whatever another version wrote. */
export function parseRules(v: unknown): Rules {
  const r = (v ?? {}) as Partial<Rules>;
  const rules = Array.isArray(r.rules)
    ? r.rules.filter((x): x is Rule => !!x && typeof x === "object" && FIELDS.some((f) => f.key === (x as Rule).field))
    : [];
  return { match: r.match === "any" ? "any" : "all", rules };
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const num = (v: unknown) => (typeof v === "number" ? v : parseFloat(String(v ?? "")) || 0);
const DAY = 86400000;

/** Whether the rule is complete enough to filter (an empty choice list matches nothing yet). */
export function ruleReady(r: Rule): boolean {
  const op = fieldDef(r.field).ops.find((o) => o.key === r.op);
  if (!op) return false;
  if (op.value === "tags" || op.value === "folders" || op.value === "choices") return arr(r.value).length > 0;
  if (op.value === "text") return String(r.value ?? "").trim().length > 0;
  return true;
}

function cmp(a: number, op: string, b: number) {
  return op === ">=" ? a >= b : op === "<=" ? a <= b : Math.abs(a - b) < 1e-9;
}

function dateRule(t: number | null, r: Rule, now: number) {
  if (t === null) return false;
  if (r.op === "last") return now - t <= num(r.value) * DAY;
  if (r.op === "notlast") return now - t > num(r.value) * DAY;
  const d = new Date(`${String(r.value)}T00:00:00`).getTime();
  if (Number.isNaN(d)) return true;
  return r.op === "after" ? t >= d + DAY : t < d;
}

/** Folder ids with all their subfolders, so "in folder X" includes X's subfolders. */
export type FolderTree = (id: string) => Set<string>;

function testRule(it: Item, r: Rule, now: number, tree: FolderTree): boolean {
  const list = arr(r.value);
  switch (r.field) {
    case "tags": {
      // A rule keeps tag ids; rules from before 0.4.0 keep names (matched in any case).
      const has = (t: string) => it.tags.includes(t) || (!tagById(t) && it.tags.includes(tagByName(t)?.id ?? "\u0000"));
      if (r.op === "any") return list.some(has);
      if (r.op === "all") return list.every(has);
      if (r.op === "none") return !list.some(has);
      if (r.op === "empty") return it.tags.length === 0;
      return it.tags.length > 0;
    }
    case "tagGroup": {
      const hit = it.tags.some((x) => {
        const g = tagById(x)?.group;
        return !!g && list.includes(g);
      });
      return r.op === "any" ? hit : !hit;
    }
    case "tagColor": {
      const hit = it.tags.some((x) => {
        const c = tagById(x)?.color;
        return !!c && list.includes(c);
      });
      return r.op === "any" ? hit : !hit;
    }
    case "tagFav": {
      const hit = it.tags.some((x) => tagById(x)?.fav);
      return r.op === "yes" ? hit : !hit;
    }
    case "tagCount":
      return cmp(it.tags.length, r.op, num(r.value));
    case "site": {
      const h = hostOf(it.sourceUrl);
      const q = String(r.value ?? "").toLowerCase().trim().replace(/^www\./, "");
      if (r.op === "contains") return h.includes(q);
      if (r.op === "notcontains") return !h.includes(q);
      return h === q;
    }
    case "folder": {
      if (r.op === "empty") return it.folders.length === 0;
      if (r.op === "some") return it.folders.length > 0;
      const inAny = list.some((id) => {
        const t = tree(id);
        return it.folders.some((f) => t.has(f));
      });
      return r.op === "in" ? inAny : !inAny;
    }
    case "favorite":
      return r.op === "yes" ? it.flag === 1 : it.flag !== 1;
    case "rating":
      return cmp(it.rating, r.op, num(r.value));
    case "label":
      if (r.op === "empty") return !it.label;
      return r.op === "in" ? list.includes(it.label ?? "") : !list.includes(it.label ?? "");
    case "color": {
      const fam = it.media?.fam;
      const present = (c: string) => (fam?.[c] ?? 0) >= 0.12;
      if (r.op === "any") return list.some(present);
      if (r.op === "all") return list.every(present);
      return !list.some(present);
    }
    case "orientation": {
      const o = orientationOf(it);
      const hit = !!o && list.some((w) => w === o || (w === "landscape" && o === "panorama"));
      return r.op === "in" ? hit : !hit;
    }
    case "width":
      return cmp(dims(it)[0], r.op, num(r.value));
    case "height":
      return cmp(dims(it)[1], r.op, num(r.value));
    case "kind":
      return r.op === "in" ? list.includes(it.kind) : !list.includes(it.kind);
    case "ext": {
      const exts = String(r.value ?? "")
        .toLowerCase()
        .split(/[\s,;]+/)
        .map((e) => e.replace(/^\./, ""))
        .filter(Boolean)
        // jpg and jpeg are the same thing.
        .flatMap((e) => (e === "jpg" || e === "jpeg" ? ["jpg", "jpeg"] : e === "tif" || e === "tiff" ? ["tif", "tiff"] : [e]));
      const hit = exts.includes(it.ext.toLowerCase());
      return r.op === "in" ? hit : !hit;
    }
    case "size":
      return cmp(it.size / (1024 * 1024), r.op, num(r.value));
    case "name": {
      const n = it.name.toLowerCase();
      const q = String(r.value ?? "").toLowerCase().trim();
      if (r.op === "contains") return n.includes(q);
      if (r.op === "notcontains") return !n.includes(q);
      if (r.op === "starts") return n.startsWith(q);
      if (r.op === "ends") return n.endsWith(q);
      return n === q;
    }
    case "imported":
      return dateRule(it.importedAt, r, now);
    case "created":
      return dateRule(it.createdAt ?? it.importedAt, r, now);
  }
}

/** A function telling whether an item belongs in a bin with these rules. */
export function binMatcher(rules: Rules, tree: FolderTree): (it: Item) => boolean {
  const ready = rules.rules.filter(ruleReady);
  const now = Date.now();
  if (!ready.length) return () => false;
  return (it) => {
    if (it.deletedAt !== null) return false;
    return rules.match === "any" ? ready.some((r) => testRule(it, r, now, tree)) : ready.every((r) => testRule(it, r, now, tree));
  };
}

/** Subfolder lookup for the folders of the open catalog. */
export function folderTree(folders: { id: string; parent: string | null }[]): FolderTree {
  const kids = new Map<string, string[]>();
  for (const f of folders) if (f.parent) kids.set(f.parent, [...(kids.get(f.parent) ?? []), f.id]);
  const cache = new Map<string, Set<string>>();
  return (root) => {
    let out = cache.get(root);
    if (out) return out;
    out = new Set<string>();
    const stack = [root];
    while (stack.length) {
      const id = stack.pop()!;
      if (out.has(id)) continue;
      out.add(id);
      stack.push(...(kids.get(id) ?? []));
    }
    cache.set(root, out);
    return out;
  };
}

// ----- saving ----------------------------------------------------------------

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

async function save(changes: { e: string; f: string; v: unknown }[], label: string, undo: { e: string; f: string; v: unknown }[]) {
  const st = useStore.getState();
  const c = changes.map((x) => ({ x: "bin" as const, ...x }));
  record(label, undo.map((x) => ({ x: "bin" as const, ...x })), c);
  try {
    await api.applyChanges(c);
    await st.reload();
  } catch (e) {
    st.toast(errorText(e), "error");
  }
}

export async function createBin(name: string, rules: Rules): Promise<string> {
  const id = newId();
  await save(
    [
      { e: id, f: "name", v: name },
      { e: id, f: "rules", v: rules },
      { e: id, f: "deleted", v: false },
    ],
    "new smart bin",
    [{ e: id, f: "deleted", v: true }],
  );
  return id;
}

export async function updateBin(bin: Bin, name: string, rules: Rules) {
  await save(
    [
      { e: bin.id, f: "name", v: name },
      { e: bin.id, f: "rules", v: rules },
    ],
    "edit smart bin",
    [
      { e: bin.id, f: "name", v: bin.name },
      { e: bin.id, f: "rules", v: bin.rules },
    ],
  );
}

/** A folder-like detail of a bin: color, note, cover or coverPos. */
export async function changeBin(bin: Bin, field: "color" | "note" | "cover" | "coverPos" | "name", value: unknown) {
  const labels = { color: "smart bin color", note: "smart bin note", cover: "smart bin cover", coverPos: "smart bin cover", name: "rename smart bin" };
  await save([{ e: bin.id, f: field, v: value }], labels[field], [{ e: bin.id, f: field, v: bin[field] ?? null }]);
}

/** The rules in words, one line each ("Tags is any of Natureza, Chuva"). */
export function describeRules(rules: Rules, folderName: (id: string) => string): string[] {
  return rules.rules.filter(ruleReady).map((r) => {
    const f = fieldDef(r.field);
    const op = f.ops.find((o) => o.key === r.op) ?? f.ops[0];
    let v = "";
    if (Array.isArray(r.value)) {
      const names = (r.value as string[]).map((x) =>
        op.value === "folders" ? folderName(x) : (f.choices?.find((c) => c.key === x)?.label ?? x),
      );
      v = names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", ");
    } else if (op.value === "days") v = tn(Number(r.value), "{n} day", "{n} days");
    else if (op.value === "number") v = `${r.value}${f.unit ? ` ${f.unit}` : ""}`;
    else if (op.value !== "none") v = String(r.value);
    return `${f.label} ${op.label.toLowerCase()}${v ? ` ${v}` : ""}`;
  });
}

export async function deleteBin(bin: Bin) {
  const st = useStore.getState();
  if (st.source.kind === "bin" && st.source.id === bin.id) st.setSource({ kind: "all" });
  await save([{ e: bin.id, f: "deleted", v: true }], "delete smart bin", [{ e: bin.id, f: "deleted", v: false }]);
}

export async function duplicateBin(bin: Bin) {
  await createBin(t("{name} copy", { name: bin.name }), parseRules(bin.rules));
}
