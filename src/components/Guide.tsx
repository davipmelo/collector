import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";
import { ChevronLeft, ChevronRight, CloudSync, Download, FolderOpen, Keyboard, Tag, X } from "../icons";
import { BrandMark } from "./common";
import { t } from "../i18n";

// The welcome guide: a few pages on what Collector is and how it works, Google Drive sync
// included. It opens by itself once (on the first start, and once for those who already used
// Collector before it existed) and again from Settings › General.

const SEEN_KEY = "collector.guideSeen";

export const useGuide = create<{ open: boolean; show(): void; close(): void }>((set) => ({
  open: !localStorage.getItem(SEEN_KEY),
  show: () => set({ open: true }),
  close: () => {
    localStorage.setItem(SEEN_KEY, "1");
    set({ open: false });
  },
}));

const mac = navigator.userAgent.includes("Mac");
const mod = mac ? "⌘" : "Ctrl";

export function Keys({ k }: { k: string[] }) {
  return (
    <span className="guide-keys">
      {k.map((x) => (
        <span key={x} className="kbd">
          {x}
        </span>
      ))}
    </span>
  );
}

interface Page {
  icon: ReactNode;
  title: string;
  body: ReactNode;
}

function pages(): Page[] {
  return [
    {
      icon: <BrandMark big />,
      title: t("Welcome to Collector"),
      body: (
        <>
          <p className="guide-lead">{t("Your library of visual references: images, GIFs and videos, organized your way.")}</p>
          <ul className="guide-list">
            <li>{t("Everything is kept at its original resolution, never shrunk.")}</li>
            <li>{t("Your files stay on your computer, in a folder of your own: nothing is sent anywhere.")}</li>
            <li>{t("With Google Drive, the same library is on all your computers.")}</li>
          </ul>
          <p className="muted small">{t("This short guide takes a minute. You can open it again in Settings › General.")}</p>
        </>
      ),
    },
    {
      icon: <FolderOpen size={30} />,
      title: t("Catalogs"),
      body: (
        <>
          <p>{t("Everything lives in a catalog: a folder ending in .library with your files and everything you add to them (tags, folders, ratings, notes).")}</p>
          <ul className="guide-list">
            <li>{t("Create a new catalog, or open one you already have.")}</li>
            <li>{t("You can have more than one, and switch between them in the catalog menu at the top of the left panel ({mod}+O opens one).", { mod })}</li>
            <li>{t("The right panel shows an overview of the catalog when nothing is selected.")}</li>
          </ul>
        </>
      ),
    },
    {
      icon: <Download size={30} />,
      title: t("Bringing things in"),
      body: (
        <ul className="guide-list">
          <li>{t("Drag files or whole folders onto the window, also from the browser.")}</li>
          <li>
            {t("Paste an image you copied")} <Keys k={[mod, "V"]} />
          </li>
          <li>
            {t("Or use the Import button at the top")} <Keys k={[mod, "I"]} />
          </li>
          <li>{t("Drop onto a folder, a tag or Favorites in the left panel to add them there.")}</li>
          <li>{t("Identical files are noticed: Possible Duplicates shows look-alikes to review.")}</li>
        </ul>
      ),
    },
    {
      icon: <Tag size={30} />,
      title: t("Organizing and finding"),
      body: (
        <ul className="guide-list">
          <li>
            <b>{t("Tags")}</b> {t("describe what is in an item; an item can have many.")}
          </li>
          <li>
            <b>{t("Folders")}</b> {t("group items; one item can be in several folders, and folders can have subfolders.")}
          </li>
          <li>
            <b>{t("Smart Bins")}</b> {t("fill themselves from rules (tags, colors, rating, size…).")}
          </li>
          <li>
            <b>{t("Favorites, stars and color labels")}</b> {t("mark what stands out.")}
          </li>
          <li>{t("The bar above the gallery searches and filters by color, type, shape, size, tags and more.")}</li>
        </ul>
      ),
    },
    {
      icon: <CloudSync size={30} />,
      title: t("Syncing with Google Drive"),
      body: (
        <>
          <ol className="guide-list numbered">
            <li>{t("Install Google Drive for desktop on each computer.")}</li>
            <li>{t("Create the catalog (or move it) inside your Google Drive folder.")}</li>
            <li>{t("On the other computers, open that same catalog with Open catalog.")}</li>
            <li>
              {mac
                ? t("Make the catalog folder available offline: in Finder, right-click it › Available offline.")
                : t("Make the catalog folder available offline: in File Explorer, right-click it › Offline access › Available offline.")}
            </li>
          </ol>
          <p className="muted small">
            {t("Each computer writes only its own records, so two computers can be open at the same time without conflicts; changes appear on the other one as soon as Drive syncs them. Collector warns you when files are only in the cloud.")}
          </p>
        </>
      ),
    },
    {
      icon: <Keyboard size={30} />,
      title: t("Handy shortcuts"),
      body: (
        <div className="guide-keys-grid">
          <Keys k={["M", "G", "L"]} />
          <span>{t("Mosaic, grid, list")}</span>
          <Keys k={["E"]} />
          <span>{t("Single item")}</span>
          <Keys k={["←", "→"]} />
          <span>{t("Previous and next (or A, D, W, S)")}</span>
          <Keys k={["1", "–", "5"]} />
          <span>{t("Stars")}</span>
          <Keys k={["P"]} />
          <span>{t("Favorite (U removes it)")}</span>
          <Keys k={["6", "–", "9"]} />
          <span>{t("Color labels")}</span>
          <Keys k={["T"]} />
          <span>{t("Tags for the selection")}</span>
          <Keys k={["C"]} />
          <span>{t("Clear the filters")}</span>
          <Keys k={["X"]} />
          <span>{t("Selection mode")}</span>
          <Keys k={["Esc"]} />
          <span>{t("Back to where you were")}</span>
          <Keys k={["F"]} />
          <span>{t("Only the pictures (Tab hides the panels)")}</span>
          <Keys k={[mod, "F"]} />
          <span>{t("Search")}</span>
          <Keys k={[mod, "Z"]} />
          <span>{t("Undo")}</span>
          <Keys k={["?"]} />
          <span>{t("Every shortcut")}</span>
        </div>
      ),
    },
  ];
}

export function Guide() {
  const open = useGuide((s) => s.open);
  const close = useGuide((s) => s.close);
  const [i, setI] = useState(0);
  const list = pages();
  const last = list.length - 1;

  useEffect(() => {
    if (open) setI(0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") setI((x) => Math.min(last, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, last, close]);

  if (!open) return null;
  const p = list[i];
  return (
    <div className="modal-back guide-back">
      <div className="modal guide" onMouseDown={(e) => e.stopPropagation()}>
        <button className="icon-btn guide-close" onClick={close} title={t("Close (Esc)")}>
          <X size={16} />
        </button>
        <div className="guide-page" key={i}>
          <div className="guide-icon">{p.icon}</div>
          <h2 className="guide-title">{p.title}</h2>
          <div className="guide-body">{p.body}</div>
        </div>
        <div className="guide-foot">
          <div className="guide-dots">
            {list.map((_, j) => (
              <button key={j} className={j === i ? "on" : ""} onClick={() => setI(j)} aria-label={`${j + 1}`} />
            ))}
          </div>
          <div className="row-gap">
            {i > 0 ? (
              <button className="ghost-btn" onClick={() => setI(i - 1)}>
                <ChevronLeft size={14} /> {t("Back")}
              </button>
            ) : (
              <button className="ghost-btn" onClick={close}>
                {t("Skip")}
              </button>
            )}
            {i < last ? (
              <button className="primary-btn" autoFocus onClick={() => setI(i + 1)}>
                {t("Next")} <ChevronRight size={14} />
              </button>
            ) : (
              <button className="primary-btn" autoFocus onClick={close}>
                {t("Get started")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
