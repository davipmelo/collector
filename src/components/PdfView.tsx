// A PDF in the single view: its pages one under the other (drawn as they come into view), with
// selectable text, search, zoom, rotation, a strip of page thumbnails and a bar of controls.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, originalUrl, type Item } from "../api";
import { useStore } from "../store";
import { useUi } from "../actions";
import { cancelDraw, drawPage, freeCanvas, isCancelled, isLocked, openPdf, pdfjs, type PdfDoc, type PdfPage } from "../pdf";
import { setPdfCover } from "../clientMedia";
import { isZoomWheel } from "../platform";
import {
  ChevronDown,
  ExternalLink,
  FitPage,
  FitWidth,
  ImageSquare,
  Lock,
  Minus,
  Plus,
  RotateCw,
  Search,
  Sidebar,
  Warning,
  X,
  CaretUp,
  CoverAlone,
  PageDouble,
  PageSingle,
} from "../icons";
import { t } from "../i18n";

/** CSS pixels per PDF point at 100% (PDF points are 1/72 inch, CSS pixels 1/96). */
const PX = 96 / 72;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;
const GAP = 14;
/** Between the two pages of a spread: close, like a book. */
const SPREAD_GAP = 4;
const PAD = 24;
/** A canvas larger than this (in pixels) is drawn at a lower resolution: WebKit can't hold more. */
const MAX_CANVAS = 8_000_000;

type Zoom = "width" | "page" | number;
interface Size {
  w: number;
  h: number;
}
interface Match {
  page: number;
  start: number;
  end: number;
}

function isTyping(el: EventTarget | null) {
  const e = el as HTMLElement | null;
  return !!e && (e.tagName === "INPUT" || e.tagName === "TEXTAREA" || e.isContentEditable);
}

export function PdfView({ item }: { item: Item }) {
  const lib = useStore((s) => s.lib)!;
  const url = originalUrl(lib, item);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [state, setState] = useState<"loading" | "locked" | "broken" | "ready">("loading");
  const [password, setPassword] = useState("");
  const [wrongPassword, setWrongPassword] = useState(false);

  const open = useCallback(
    async (pw?: string) => {
      try {
        const d = await openPdf(url, pw);
        setDoc(d);
        setState("ready");
      } catch (e) {
        if (isLocked(e)) {
          setWrongPassword(!!pw);
          setState("locked");
        } else setState("broken");
      }
    },
    [url],
  );

  useEffect(() => {
    setDoc(null);
    setState("loading");
    open();
  }, [open]);
  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);

  if (state === "loading") return <div className="viewer-note">{t("Opening…")}</div>;
  if (state === "locked" || state === "broken") {
    return (
      <div className="pdf-card">
        {state === "locked" ? <Lock size={34} /> : <Warning size={34} />}
        <h3>{state === "locked" ? t("This PDF is protected by a password") : t("This PDF can't be read")}</h3>
        {state === "locked" ? (
          <form
            className="pdf-card-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) open(password);
            }}
          >
            <input
              className="field"
              type="password"
              autoFocus
              placeholder={t("Password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <button className="primary-btn small" disabled={!password}>
              {t("Open")}
            </button>
          </form>
        ) : (
          <p className="muted">{t("The file may be damaged or not really a PDF.")}</p>
        )}
        {wrongPassword && <p className="pdf-card-error">{t("Wrong password.")}</p>}
        {state === "locked" && <p className="muted small">{t("The password is used only to show it now; it isn't kept.")}</p>}
        <button className="ghost-btn small" onClick={() => api.openItem(item.id).catch((e) => useStore.getState().toast(String(e), "error"))}>
          <ExternalLink size={13} /> {t("Open in Default App")}
        </button>
      </div>
    );
  }
  return <PdfReader key={item.id} doc={doc!} item={item} />;
}

export function PdfReader({ doc, item }: { doc: PdfDoc; item: Item }) {
  const n = doc.numPages;
  const scroller = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Size>({ w: 800, h: 600 });
  const [sizes, setSizes] = useState<Size[]>(() => {
    const m = item.media;
    const s = { w: m?.pageW || 612, h: m?.pageH || 792 };
    return Array.from({ length: n }, () => s);
  });
  const [zoom, setZoom] = useState<Zoom>("width");
  const [rotation, setRotation] = useState(0);
  const [current, setCurrent] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [thumbs, setThumbs] = useState(() => localStorage.getItem("collector.pdfThumbs") === "1");
  // One page per row, or two side by side (the cover alone or in a pair); the same for every PDF.
  const [double, setDouble] = useState(() => localStorage.getItem("collector.pdfDouble") === "1");
  const [coverAlone, setCoverAlone] = useState(() => localStorage.getItem("collector.pdfCoverAlone") !== "0");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [matchAt, setMatchAt] = useState(0);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const texts = useRef(new Map<number, Promise<string[]>>());
  const pages = useRef(new Map<number, Promise<PdfPage>>());

  // Pages and texts belong to one opened document: a new one (the file opened again) starts afresh,
  // or a page asked of the old, closed one would fail ("Transport destroyed") every time after.
  const cacheOf = useRef<PdfDoc | null>(null);
  if (cacheOf.current !== doc) {
    cacheOf.current = doc;
    pages.current = new Map();
    texts.current = new Map();
  }
  const getPage = useCallback(
    (no: number) => {
      let p = pages.current.get(no);
      if (!p) {
        p = doc.getPage(no);
        pages.current.set(no, p);
        // A failed page is asked for again next time, not remembered as failed.
        const asked = p;
        p.catch(() => pages.current.get(no) === asked && pages.current.delete(no));
      }
      return p;
    },
    [doc],
  );
  /** A page's text pieces, in the order of its text layer's spans. */
  const pageText = useCallback(
    (no: number) => {
      let p = texts.current.get(no);
      if (!p) {
        p = getPage(no)
          .then((pg) => pg.getTextContent())
          .then((tc) => tc.items.filter((it) => "str" in it).map((it) => (it as { str: string }).str))
          .catch(() => []);
        texts.current.set(no, p);
      }
      return p;
    },
    [getPage],
  );

  // The real size of every page (they can differ), read in the background.
  useEffect(() => {
    let stop = false;
    (async () => {
      const out: Size[] = [];
      for (let i = 1; i <= n && !stop; i++) {
        try {
          const pg = await getPage(i);
          const v = pg.getViewport({ scale: 1 });
          out.push({ w: v.width, h: v.height });
        } catch {
          out.push(out[out.length - 1] ?? { w: 612, h: 792 });
        }
        // Show the first ones soon, then the rest at once.
        if (i === Math.min(n, 8) || i === n) {
          const done = [...out];
          setSizes((s) => s.map((x, j) => done[j] ?? x));
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [getPage, n]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [thumbs]);

  const turned = rotation % 180 !== 0;
  const shown = (s: Size): Size => (turned ? { w: s.h, h: s.w } : s);

  /** The rows on screen, each one or two page numbers. */
  const rows = useMemo(() => {
    const out: number[][] = [];
    if (!double) for (let p = 1; p <= n; p++) out.push([p]);
    else {
      let p = 1;
      if (coverAlone) out.push([p++]);
      for (; p <= n; p += 2) out.push(p + 1 <= n ? [p, p + 1] : [p]);
    }
    return out;
  }, [n, double, coverAlone]);
  const rowOf = useMemo(() => {
    const m = new Array<number>(n + 1).fill(0);
    rows.forEach((r, i) => r.forEach((p) => (m[p] = i)));
    return m;
  }, [rows, n]);
  /** A row's size in points (without the gap between its pages). */
  const rowSize = (r: number[]): Size => {
    let w = 0,
      h = 0;
    for (const p of r) {
      const d = shown(sizes[p - 1] ?? sizes[0]);
      w += d.w;
      h = Math.max(h, d.h);
    }
    return { w, h };
  };
  const rowSizes = useMemo(() => rows.map(rowSize), [rows, sizes, rotation]); // eslint-disable-line react-hooks/exhaustive-deps
  const gapOf = (r: number[]) => SPREAD_GAP * (r.length - 1);

  /** CSS pixels per point. */
  const scale = useMemo(() => {
    const availW = Math.max(100, box.w - PAD * 2);
    const availH = Math.max(100, box.h - PAD * 2);
    if (zoom === "width") return Math.min(...rows.map((r, i) => (availW - gapOf(r)) / rowSizes[i].w), ZOOM_MAX * PX);
    if (zoom === "page") {
      const i = rowOf[current] ?? 0;
      const r = rows[i] ?? [1];
      const sz = rowSizes[i] ?? rowSizes[0];
      return Math.min((availW - gapOf(r)) / sz.w, availH / sz.h);
    }
    return zoom * PX;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, box, rows, rowSizes, rowOf, current]);
  const percent = Math.round((scale / PX) * 100);

  // Where each row starts, to find the page on screen and to scroll to one.
  const tops = useMemo(() => {
    const out: number[] = [];
    let y = PAD;
    for (const sz of rowSizes) {
      out.push(y);
      y += Math.floor(sz.h * scale) + GAP;
    }
    return out;
  }, [rowSizes, scale]);

  const goTo = useCallback(
    (no: number, smooth = false) => {
      const el = scroller.current;
      const p = Math.min(n, Math.max(1, no));
      if (el) el.scrollTo({ top: tops[rowOf[p]] - 8, behavior: smooth ? "smooth" : "auto" });
      setCurrent(p);
      setPageInput(String(p));
    },
    [n, tops, rowOf],
  );
  const curRow = rowOf[current] ?? 0;
  const prevPage = curRow > 0 ? rows[curRow - 1][0] : null;
  const nextPage = curRow < rows.length - 1 ? rows[curRow + 1][0] : null;

  // Keep the same place in the document when the zoom, rotation or layout changes.
  const anchor = useRef<{ page: number; frac: number } | null>(null);
  const prevTops = useRef(tops);
  useLayoutEffect(() => {
    const el = scroller.current;
    const a = anchor.current;
    if (el && a && prevTops.current !== tops) {
      const r = rowOf[a.page] ?? 0;
      const h = (tops[r + 1] ?? 0) - (tops[r] ?? 0) || 1;
      el.scrollTop = (tops[r] ?? 0) + a.frac * h;
    }
    prevTops.current = tops;
  }, [tops, rowOf]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.scrollTop + el.clientHeight * 0.3;
    let lo = 0,
      hi = tops.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (tops[m] <= mid) lo = m;
      else hi = m - 1;
    }
    const p = rows[lo]?.[0] ?? 1;
    if (p !== current) {
      setCurrent(p);
      if (document.activeElement?.className !== "pdf-page-input") setPageInput(String(p));
    }
    const h = (tops[lo + 1] ?? tops[lo] + 1000) - tops[lo];
    anchor.current = { page: p, frac: (el.scrollTop - tops[lo]) / h };
  };

  const zoomBy = (f: number) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((scale / PX) * f * 100) / 100)));

  // ⌘/Ctrl + wheel (or a pinch) zooms.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || isZoomWheel(e))) return;
      e.preventDefault();
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (scale / PX) * f)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [scale]);

  // ----- search ---------------------------------------------------------------------------
  const runSearch = useCallback(
    async (q: string) => {
      const needle = q.trim().toLowerCase();
      if (!needle) {
        setMatches([]);
        return;
      }
      setSearchBusy(true);
      const found: Match[] = [];
      for (let p = 1; p <= n; p++) {
        const s = (await pageText(p)).join("").toLowerCase();
        let i = s.indexOf(needle);
        while (i >= 0) {
          found.push({ page: p, start: i, end: i + needle.length });
          i = s.indexOf(needle, i + needle.length);
        }
      }
      setSearchBusy(false);
      setMatches(found);
      // The first match on or after the page being read.
      const at = Math.max(0, found.findIndex((m) => m.page >= current));
      setMatchAt(at);
      if (found[at]) goTo(found[at].page);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [n, pageText, goTo],
  );
  useEffect(() => {
    const tm = setTimeout(() => runSearch(query), 250);
    return () => clearTimeout(tm);
  }, [query, runSearch]);
  const step = (d: number) => {
    if (!matches.length) return;
    const i = (matchAt + d + matches.length) % matches.length;
    setMatchAt(i);
    goTo(matches[i].page);
  };
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
    setMatches([]);
  };

  // ----- keys -----------------------------------------------------------------------------
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      if (ui.prompt || ui.menu || ui.tagDialog || ui.tagManager || ui.shortcuts || useStore.getState().settingsOpen) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      // ⌘F searches the PDF (not the library) while one is open.
      if (mod && k === "f") {
        e.preventDefault();
        e.stopPropagation();
        setSearching(true);
        setTimeout(() => searchInput.current?.select());
        return;
      }
      // ⌘C with text picked copies the text, not the item.
      if (mod && k === "c") {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && scroller.current?.contains(sel.anchorNode)) e.stopPropagation();
        return;
      }
      if (mod && (e.key === "=" || e.key === "+")) return e.preventDefault(), e.stopPropagation(), zoomBy(1.25);
      if (mod && e.key === "-") return e.preventDefault(), e.stopPropagation(), zoomBy(0.8);
      if (mod && e.key === "0") return e.preventDefault(), e.stopPropagation(), setZoom("width");
      if (mod || e.altKey || isTyping(e.target)) return;
      const el = scroller.current;
      if (!el) return;
      const handled = () => (e.preventDefault(), e.stopPropagation());
      if (e.key === "PageDown" || (e.key === " " && !e.shiftKey)) return handled(), el.scrollBy({ top: el.clientHeight * 0.9 });
      if (e.key === "PageUp" || (e.key === " " && e.shiftKey)) return handled(), el.scrollBy({ top: -el.clientHeight * 0.9 });
      if (e.key === "ArrowDown" || k === "s") return handled(), el.scrollBy({ top: 80 });
      if (e.key === "ArrowUp" || k === "w") return handled(), el.scrollBy({ top: -80 });
      if (e.key === "Home") return handled(), goTo(1);
      if (e.key === "End") return handled(), goTo(n);
      if (e.key === "+" || e.key === "=") return handled(), zoomBy(1.25);
      if (e.key === "-") return handled(), zoomBy(0.8);
      if (k === "r") return handled(), setRotation((r) => (r + (e.shiftKey ? 270 : 90)) % 360);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  // ----- render -----------------------------------------------------------------------------
  const lib = useStore((s) => s.lib)!;
  const cover = item.media?.coverPage ?? 1;
  const match = matches[matchAt];

  return (
    <div className="pdf-view" onDoubleClick={(e) => e.stopPropagation()}>
      {thumbs && <ThumbStrip doc={doc} n={n} current={current} rotation={rotation} getPage={getPage} onPick={(p) => goTo(p)} />}
      <div className="pdf-main">
        <div className="pdf-scroll" ref={scroller} onScroll={onScroll}>
          <div className="pdf-pages" style={{ paddingTop: PAD, paddingBottom: PAD + 56 }}>
            {rows.map((r, ri) => (
              <div key={`${double ? "d" : "s"}${ri}`} className="pdf-row" style={{ gap: SPREAD_GAP }}>
                {r.map((no) => {
                  const d = shown(sizes[no - 1] ?? sizes[0]);
                  return (
                    <PdfPageView
                      key={no}
                      no={no}
                      getPage={getPage}
                      scale={scale}
                      rotation={rotation}
                      w={Math.floor(d.w * scale)}
                      h={Math.floor(d.h * scale)}
                      root={scroller}
                      matches={matches.filter((m) => m.page === no)}
                      selected={match?.page === no ? match : null}
                      pageText={pageText}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        {searching && (
          <div className="pdf-search">
            <Search size={13} className="muted" />
            <input
              ref={searchInput}
              autoFocus
              placeholder={t("Find in PDF")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
                else if (e.key === "Escape") closeSearch();
              }}
            />
            <span className="pdf-search-count">
              {searchBusy ? "…" : query.trim() ? (matches.length ? `${matchAt + 1} / ${matches.length}` : t("None")) : ""}
            </span>
            <button className="vbar-btn" title={t("Previous (Shift+Enter)")} disabled={!matches.length} onClick={() => step(-1)}>
              <CaretUp size={13} />
            </button>
            <button className="vbar-btn" title={t("Next (Enter)")} disabled={!matches.length} onClick={() => step(1)}>
              <ChevronDown size={13} />
            </button>
            <button className="vbar-btn" title={t("Close (Esc)")} onClick={closeSearch}>
              <X size={13} />
            </button>
          </div>
        )}
        <div className="vbar pdf-bar">
          <button
            className={`vbar-btn ${thumbs ? "on" : ""}`}
            title={t("Page thumbnails")}
            onClick={() => {
              localStorage.setItem("collector.pdfThumbs", thumbs ? "0" : "1");
              setThumbs(!thumbs);
            }}
          >
            <Sidebar size={15} />
          </button>
          <span className="pdf-bar-sep" />
          <button className="vbar-btn" title={t("Previous page (Page Up)")} disabled={prevPage === null} onClick={() => prevPage && goTo(prevPage)}>
            <CaretUp size={14} />
          </button>
          <input
            className="pdf-page-input"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
            onFocus={(e) => e.target.select()}
            onBlur={() => setPageInput(String(current))}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") {
                const p = parseInt(pageInput, 10);
                if (p) goTo(p);
                (e.target as HTMLInputElement).blur();
              } else if (e.key === "Escape") (e.target as HTMLInputElement).blur();
            }}
            title={t("Go to page")}
          />
          <span className="vbar-time">/ {n}</span>
          <button className="vbar-btn" title={t("Next page (Page Down)")} disabled={nextPage === null} onClick={() => nextPage && goTo(nextPage)}>
            <ChevronDown size={14} />
          </button>
          <span className="pdf-bar-sep" />
          <button className="vbar-btn" title={t("Zoom out (−)")} onClick={() => zoomBy(0.8)}>
            <Minus size={14} />
          </button>
          <button className="pdf-zoom" title={t("Actual size (100%)")} onClick={() => setZoom(1)}>
            {percent}%
          </button>
          <button className="vbar-btn" title={t("Zoom in (+)")} onClick={() => zoomBy(1.25)}>
            <Plus size={14} />
          </button>
          <button className={`vbar-btn ${zoom === "width" ? "on" : ""}`} title={t("Fit width")} onClick={() => setZoom("width")}>
            <FitWidth size={15} />
          </button>
          <button className={`vbar-btn ${zoom === "page" ? "on" : ""}`} title={t("Fit page")} onClick={() => setZoom("page")}>
            <FitPage size={15} />
          </button>
          <span className="pdf-bar-sep" />
          <button
            className={`vbar-btn ${double ? "" : "on"}`}
            title={t("One page at a time")}
            onClick={() => {
              localStorage.setItem("collector.pdfDouble", "0");
              setDouble(false);
            }}
          >
            <PageSingle size={15} />
          </button>
          <button
            className={`vbar-btn ${double ? "on" : ""}`}
            title={t("Two pages side by side")}
            onClick={() => {
              localStorage.setItem("collector.pdfDouble", "1");
              setDouble(true);
            }}
          >
            <PageDouble size={15} />
          </button>
          {double && (
            <button
              className={`vbar-btn ${coverAlone ? "on" : ""}`}
              title={coverAlone ? t("Cover on its own (click to pair it with page 2)") : t("Cover paired with page 2 (click to show it on its own)")}
              onClick={() => {
                localStorage.setItem("collector.pdfCoverAlone", coverAlone ? "0" : "1");
                setCoverAlone(!coverAlone);
              }}
            >
              <CoverAlone size={15} />
            </button>
          )}
          <button className="vbar-btn" title={t("Rotate (R)")} onClick={() => setRotation((r) => (r + 90) % 360)}>
            <RotateCw size={15} />
          </button>
          <span className="pdf-bar-sep" />
          <button
            className={`vbar-btn ${searching ? "on" : ""}`}
            title={t("Find in PDF ({key})", { key: navigator.userAgent.includes("Mac") ? "⌘F" : "Ctrl+F" })}
            onClick={() => (searching ? closeSearch() : (setSearching(true), setTimeout(() => searchInput.current?.focus())))}
          >
            <Search size={15} />
          </button>
          <button
            className="vbar-btn"
            title={current === cover ? t("This page is the cover") : t("Use this page as the cover")}
            disabled={current === cover}
            onClick={async () => {
              await setPdfCover(lib, item, current);
              useStore.getState().toast(t("Cover: page {n}", { n: current }), "info");
            }}
          >
            <ImageSquare size={15} />
          </button>
          <button
            className="vbar-btn"
            title={t("Open in Default App")}
            onClick={() => api.openItem(item.id).catch((e) => useStore.getState().toast(String(e), "error"))}
          >
            <ExternalLink size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** One page: a box of the page's size, drawn (picture and text) only while near the screen. */
function PdfPageView(props: {
  no: number;
  getPage: (n: number) => Promise<PdfPage>;
  scale: number;
  rotation: number;
  w: number;
  h: number;
  root: React.RefObject<HTMLDivElement | null>;
  matches: Match[];
  selected: Match | null;
  pageText: (n: number) => Promise<string[]>;
}) {
  const { no, getPage, scale, rotation, w, h, root, matches, selected } = props;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textBox = useRef<HTMLDivElement>(null);
  /** On screen or about to be: draw it. */
  const [near, setNear] = useState(false);
  /** Not far: keep it drawn (so scrolling back shows it at once); farther, its memory is freed. */
  const [keep, setKeep] = useState(false);
  const [drawn, setDrawn] = useState<{ scale: number; rotation: number } | null>(null);
  const [textReady, setTextReady] = useState(0);
  /** Tries after a failed drawing: two more on their own, then a button. */
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "50% 0px" });
    const io2 = new IntersectionObserver(([e]) => setKeep(e.isIntersecting), { root: root.current, rootMargin: "150% 0px" });
    io.observe(el);
    io2.observe(el);
    return () => (io.disconnect(), io2.disconnect());
  }, [root]);

  // Leaving the PDF (or another item): give the canvas memory back now, not when WebKit gets to it.
  useEffect(() => {
    const c = canvas.current;
    return () => {
      if (c) freeCanvas(c);
    };
  }, []);
  const drawnRef = useRef(drawn);
  drawnRef.current = drawn;
  // Draw the page (after the zoom settles), and its text layer.
  useEffect(() => {
    if (!near) return;
    // Already drawn like this (scrolled away a little and back): nothing to do.
    if (drawnRef.current && drawnRef.current.scale === scale && drawnRef.current.rotation === rotation) return;
    let stop = false;
    let layer: { cancel(): void } | null = null;
    let retry = 0;
    const c = canvas.current!;
    const tm = setTimeout(
      async () => {
        try {
          const page = await getPage(no);
          if (stop) return;
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const base = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
          let s = scale * dpr;
          if (base.width * s * base.height * s > MAX_CANVAS) s = Math.sqrt(MAX_CANVAS / (base.width * base.height));
          await drawPage(page, c, s, rotation);
          if (stop) return;
          setDrawn({ scale, rotation });
          // The text, invisible over the picture, so it can be selected and found.
          const tb = textBox.current!;
          tb.replaceChildren();
          tb.style.setProperty("--total-scale-factor", String(scale));
          const m = await pdfjs();
          const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360, dontFlip: true });
          const tl = new m.TextLayer({ textContentSource: page.streamTextContent(), container: tb, viewport });
          layer = tl;
          await tl.render();
          if (!stop) setTextReady((x) => x + 1);
          if (!stop) setFailed(false);
        } catch (e) {
          if (stop || isCancelled(e)) return;
          console.warn("pdf page", no, e);
          if (attempt < 2) retry = window.setTimeout(() => setAttempt((a) => a + 1), 400 * (attempt + 1));
          else setFailed(true);
        }
      },
      // A page only scrolled past is not drawn; after a zoom, wait for it to settle.
      drawn ? 160 : 90,
    );
    return () => {
      stop = true;
      clearTimeout(tm);
      clearTimeout(retry);
      cancelDraw(c);
      layer?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, scale, rotation, no, getPage, attempt]);

  // Free the memory of pages far away.
  useEffect(() => {
    if (keep || !drawn) return;
    const tm = setTimeout(() => {
      const c = canvas.current;
      if (c) freeCanvas(c);
      textBox.current?.replaceChildren();
      setDrawn(null);
    }, 300);
    return () => clearTimeout(tm);
  }, [keep, drawn]);

  // Matches of the search, marked in the text layer.
  useEffect(() => {
    const tb = textBox.current;
    if (!tb || !textReady) return;
    const spans = [...tb.querySelectorAll<HTMLSpanElement>("span:not(.markedContent):not(.highlight)")].filter((s) => !s.classList.contains("endOfContent"));
    // Put back the plain text first.
    for (const s of spans) if (s.querySelector(".highlight")) s.textContent = s.textContent;
    if (!matches.length) return;
    let off = 0;
    let selectedEl: HTMLElement | null = null;
    for (const s of spans) {
      const text = s.textContent ?? "";
      const start = off,
        end = off + text.length;
      off = end;
      const here = matches.filter((m) => m.start < end && m.end > start);
      if (!here.length) continue;
      const frag = document.createDocumentFragment();
      let at = 0;
      for (const m of here) {
        const a = Math.max(0, m.start - start),
          b = Math.min(text.length, m.end - start);
        if (a > at) frag.append(text.slice(at, a));
        const mark = document.createElement("span");
        const isSel = !!selected && m.start === selected.start && m.page === selected.page;
        mark.className = `highlight${isSel ? " selected" : ""}`;
        mark.textContent = text.slice(a, b);
        frag.append(mark);
        if (isSel && !selectedEl) selectedEl = mark;
        at = b;
      }
      if (at < text.length) frag.append(text.slice(at));
      s.replaceChildren(frag);
    }
    (selectedEl as HTMLElement | null)?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [matches, selected, textReady]);

  const stretch = drawn && (drawn.scale !== scale || drawn.rotation !== rotation);
  return (
    <div className="pdf-page" ref={box} style={{ width: w, height: h }} data-page={no}>
      <canvas ref={canvas} style={{ width: w, height: h, opacity: drawn ? 1 : 0 }} />
      <div className="textLayer" ref={textBox} style={{ visibility: stretch ? "hidden" : undefined }} />
      {!drawn && !failed && <span className="pdf-page-no">{no}</span>}
      {failed && (
        <div className="pdf-page-failed">
          <Warning size={20} />
          <span>{t("This page could not be drawn.")}</span>
          <button
            className="ghost-btn small"
            onClick={() => {
              setFailed(false);
              setAttempt((a) => a + 1);
            }}
          >
            {t("Try Again")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Small pictures of the pages, down the left side; a click goes to the page. */
function ThumbStrip(props: { doc: PdfDoc; n: number; current: number; rotation: number; getPage: (n: number) => Promise<PdfPage>; onPick: (p: number) => void }) {
  const { n, current, rotation, getPage, onPick } = props;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <div className="pdf-thumbs" ref={strip}>
      {Array.from({ length: n }, (_, i) => (
        <Thumb key={i} no={i + 1} on={current === i + 1} rotation={rotation} getPage={getPage} root={strip} onPick={onPick} />
      ))}
    </div>
  );
}

const THUMB_W = 96;

function Thumb(props: { no: number; on: boolean; rotation: number; getPage: (n: number) => Promise<PdfPage>; root: React.RefObject<HTMLDivElement | null>; onPick: (p: number) => void }) {
  const { no, on, rotation, getPage, root, onPick } = props;
  const el = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(1.3);
  useEffect(() => {
    const b = el.current;
    if (!b) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "200% 0px" });
    io.observe(b);
    return () => io.disconnect();
  }, [root]);
  const done = useRef<number | null>(null);
  useEffect(() => {
    if (!near || done.current === rotation) return;
    let stop = false;
    const c = canvas.current!;
    (async () => {
      try {
        const page = await getPage(no);
        if (stop) return;
        const v = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        setRatio(v.height / v.width);
        await drawPage(page, c, (THUMB_W * Math.min(2, window.devicePixelRatio || 1)) / v.width, rotation);
        if (!stop) done.current = rotation;
      } catch {
        /* cancelled or unreadable */
      }
    })();
    return () => {
      stop = true;
      cancelDraw(c);
    };
  }, [near, no, rotation, getPage]);
  return (
    <button ref={el} className={`pdf-thumb ${on ? "on" : ""}`} data-thumb={no} onClick={() => onPick(no)}>
      <canvas ref={canvas} style={{ width: THUMB_W, height: Math.round(THUMB_W * ratio) }} />
      <span>{no}</span>
    </button>
  );
}
