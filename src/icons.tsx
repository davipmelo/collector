// Every icon the app uses comes from here, so the icon set can be swapped in
// one place. Icons are Phosphor (the set Effector uses); the names are kept
// from the previous set (Lucide) so components did not have to change.
// To go back to Lucide: `export { … } from "lucide-react"` with the same names.
import type { Icon as PhosphorIcon, IconProps } from "@phosphor-icons/react";
import * as P from "@phosphor-icons/react";

type Props = Omit<IconProps, "fill"> & { fill?: string; strokeWidth?: number };

function wrap(I: PhosphorIcon) {
  return function Icon({ fill, strokeWidth: _s, size = 16, weight, ...rest }: Props) {
    return <I size={size} weight={weight ?? (fill === "currentColor" ? "fill" : "regular")} {...rest} />;
  };
}

/** Three bars, no arrow: ascending goes from the shortest bar (top) to the longest. */
function SortBars({ size = 16, desc, ...rest }: { size?: number; desc: boolean; className?: string }) {
  const w = desc ? [168, 120, 72] : [72, 120, 168];
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={18} strokeLinecap="round" {...rest}>
      {w.map((len, i) => (
        <line key={i} x1={44} y1={72 + i * 56} x2={44 + len} y2={72 + i * 56} />
      ))}
    </svg>
  );
}
export const SortDesc = (p: { size?: number; className?: string }) => <SortBars {...p} desc />;
export const SortAsc = (p: { size?: number; className?: string }) => <SortBars {...p} desc={false} />;
/**
 * The sort icon for a sort. Dates are read as age: newest first goes from the shortest bar to the
 * longest (the youngest first), so for them the bars are the other way round.
 */
export function SortIcon({ by, desc, size = 16 }: { by: string; desc: boolean; size?: number }) {
  const age = by === "imported" || by === "created";
  return <SortBars size={size} desc={age ? !desc : desc} />;
}
export const Circle = wrap(P.Circle);
export const FilePdf = wrap(P.FilePdf);
export const FileText = wrap(P.FileText);
export const LinkIcon = wrap(P.LinkSimple);
export const Globe = wrap(P.Globe);
export const ListRows = wrap(P.ListBullets);
export const Lock = wrap(P.LockSimple);
export const Warning = wrap(P.Warning);
export const Question = wrap(P.Question);
export const ArrowUp = wrap(P.ArrowUp);
export const ArrowDown = wrap(P.ArrowDown);
export const RotateCw = wrap(P.ArrowClockwise);
export const DotsSix = wrap(P.DotsSixVertical);
export const CaretUp = wrap(P.CaretUp);
export const Stack = wrap(P.Stack);
export const ArrowsMerge = wrap(P.ArrowsMerge);
export const Columns = wrap(P.Columns);
export const Camera = wrap(P.Camera);
export const ArrowsOut = wrap(P.ArrowsOut);
export const TextT = wrap(P.TextT);
export const ChevronDown = wrap(P.CaretDown);
export const ChevronLeft = wrap(P.CaretLeft);
export const ChevronRight = wrap(P.CaretRight);
export const ClipboardPaste = wrap(P.ClipboardText);
export const Clock = wrap(P.Clock);
export const CloudWarning = wrap(P.CloudWarning);
export const CloudSync = wrap(P.CloudArrowUp);
export const Keyboard = wrap(P.Keyboard);
export const Compass = wrap(P.Compass);
export const Copy = wrap(P.Copy);
export const Pencil = wrap(P.PencilSimple);
export const Download = wrap(P.DownloadSimple);
export const Export = wrap(P.Export);
export const ExternalLink = wrap(P.ArrowSquareOut);
export const Film = wrap(P.FilmStrip);
export const Heart = wrap(P.Heart);
export const CheckCircle = wrap(P.CheckCircle);
export const SelectMode = wrap(P.CheckSquareOffset);
export const Focus = wrap(P.CornersOut);
export const Folder = wrap(P.Folder);
export const FolderInput = wrap(P.FolderOpen);
export const FolderOpen = wrap(P.FolderOpen);
export const FolderPlus = wrap(P.FolderPlus);
export const FolderX = wrap(P.FolderDashed);
export const Hash = wrap(P.Hash);
export const ImageOff = wrap(P.ImageBroken);
export const ImagePlus = wrap(P.ImageSquare);
export const Images = wrap(P.Images);
export const LayoutGrid = wrap(P.SquaresFour);
export const Minus = wrap(P.Minus);
export const PanelLeft = wrap(P.SidebarSimple);
const SidebarIcon = wrap(P.SidebarSimple);
export const PanelRight = (p: Props) => <SidebarIcon {...p} mirrored />;
export const Palette = wrap(P.Palette);
export const Play = wrap(P.Play);
export const Pause = wrap(P.Pause);
export const SpeakerHigh = wrap(P.SpeakerHigh);
export const SpeakerLow = wrap(P.SpeakerLow);
export const SpeakerX = wrap(P.SpeakerX);
export const Plus = wrap(P.Plus);
export const RotateCcw = wrap(P.ArrowCounterClockwise);
export const Rescan = wrap(P.ArrowClockwise);
export const Graph = wrap(P.Graph);
export const Broom = wrap(P.Broom);
export const FitView = wrap(P.CornersOut);
export const Search = wrap(P.MagnifyingGlass);
export const SearchX = wrap(P.MagnifyingGlass);
export const Settings = wrap(P.GearSix);
export const Sliders = wrap(P.SlidersHorizontal);
export const Info = wrap(P.Info);
export const Shapes = wrap(P.Shapes);
export const SlidersHorizontal = wrap(P.SlidersHorizontal);
export const Square = wrap(P.Square);
export const Star = wrap(P.Star);
export const Tag = wrap(P.Tag);
export const Tags = wrap(P.TagSimple);
export const Trash2 = wrap(P.Trash);
export const Upload = wrap(P.UploadSimple);
export const X = wrap(P.X);
export const ZoomIn = wrap(P.MagnifyingGlassPlus);
export const ZoomOut = wrap(P.MagnifyingGlassMinus);

// Smart bins: the group in the sidebar and each bin.
export const SmartFolder = wrap(P.Folder);
/** A smart bin: a folder with three filter lines inside, drawn like Phosphor's regular weight. */
export function SmartBin({ size = 16, ...rest }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M216,72H130.67L102.93,51.2a16.12,16.12,0,0,0-9.6-3.2H40A16,16,0,0,0,24,64V200a16,16,0,0,0,16,16H216.89A15.13,15.13,0,0,0,232,200.89V88A16,16,0,0,0,216,72Z" />
      <line x1="84" y1="116" x2="172" y2="116" />
      <line x1="100" y1="146" x2="156" y2="146" />
      <line x1="116" y1="176" x2="140" y2="176" />
    </svg>
  );
}
export const Sparkle = wrap(P.Sparkle);
/** The grid's squares: the picture fills the square (cropped), or shows whole with bars beside it. */
export const FitFill = wrap(P.CornersOut);
export const FitWhole = wrap(P.FrameCorners);
export const Check = wrap(P.Check);
export const DotsThree = wrap(P.DotsThree);

/** Mosaic: columns of pictures of different heights (the grid is LayoutGrid's even squares). */
export function Mosaic({ size = 16, ...rest }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={16} strokeLinejoin="round" {...rest}>
      <rect x="40" y="40" width="72" height="104" rx="8" />
      <rect x="40" y="160" width="72" height="56" rx="8" />
      <rect x="144" y="40" width="72" height="56" rx="8" />
      <rect x="144" y="112" width="72" height="104" rx="8" />
    </svg>
  );
}
export const FitWidth = wrap(P.ArrowsOutLineHorizontal);
export const FitPage = wrap(P.FrameCorners);
/** Actual size: the frame of FitPage, with the picture at its own size in the middle (not stretched to the corners). */
export function ActualSize({ size = 16, ...rest }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={16} strokeLinejoin="round" {...rest}>
      <rect x="32" y="48" width="192" height="160" rx="8" />
      <rect x="96" y="96" width="64" height="64" rx="8" fill="currentColor" stroke="none" />
    </svg>
  );
}
export const ImageSquare = wrap(P.ImageSquare);
export const Sidebar = wrap(P.SidebarSimple);
export const PageSingle = wrap(P.File);
export const PageDouble = wrap(P.BookOpen);
export const CoverAlone = wrap(P.Book);
export const ImageIcon = wrap(P.Image);
export const Pin = wrap(P.PushPin);
export const Imports = wrap(P.TrayArrowDown);
