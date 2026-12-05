// The app's languages.
//
// Text is written in English in the code and passed through t(): the English text is also the
// key into the other languages' dictionaries (pt.ts), so a phrase missing there shows in English
// instead of breaking. Values go in braces: t("Added {n} items", { n: 3 }).
//
// Changing the language redraws the whole window (App is keyed by the language), so text built
// once at render time is enough; text built when something happens (toasts, menus) is translated
// at that moment.

import { create } from "zustand";
import { PT } from "./locales/pt";

export type Lang = "en" | "pt";
export type LangPref = "system" | Lang;

const PREF_KEY = "collector.lang";

function systemLang(): Lang {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => l?.toLowerCase().startsWith("pt")) ? "pt" : "en";
}

function loadPref(): LangPref {
  const v = localStorage.getItem(PREF_KEY);
  return v === "en" || v === "pt" ? v : "system";
}

const DICTS: Record<Lang, Record<string, string> | null> = { en: null, pt: PT };

let current: Lang = loadPref() === "system" ? systemLang() : (loadPref() as Lang);
document.documentElement.lang = current === "pt" ? "pt-BR" : "en";

export const useLang = create<{ pref: LangPref; lang: Lang; setPref(p: LangPref): void }>((set) => ({
  pref: loadPref(),
  lang: current,
  setPref(pref) {
    if (pref === "system") localStorage.removeItem(PREF_KEY);
    else localStorage.setItem(PREF_KEY, pref);
    current = pref === "system" ? systemLang() : pref;
    document.documentElement.lang = current === "pt" ? "pt-BR" : "en";
    set({ pref, lang: current });
  },
}));

export function lang(): Lang {
  return current;
}

const missing = new Set<string>();

/** Translate an English text (and fill in its {values}). */
export function t(en: string, vars?: Record<string, string | number>): string {
  const dict = DICTS[current];
  let s = dict ? dict[en] : en;
  if (s === undefined) {
    if (import.meta.env.DEV && !missing.has(en)) {
      missing.add(en);
      console.warn(`[i18n] missing ${current}: ${JSON.stringify(en)}`);
    }
    s = en;
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? fmt(vars[k]) : m));
  return s;
}

/** One form for 1, another for every other count: tn(n, "{n} item", "{n} items"). */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  return t(n === 1 ? one : other, { n, ...vars });
}

function fmt(v: string | number) {
  return typeof v === "number" ? v.toLocaleString(current === "pt" ? "pt-BR" : "en-US") : v;
}

/** Locale for dates and numbers. */
export function locale() {
  return current === "pt" ? "pt-BR" : "en-US";
}
