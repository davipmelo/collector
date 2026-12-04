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

// Phosphor's glyph names read the other way round from what the bars show,
// so each is mapped by its drawing: big-to-small bars for descending.
export const SortDesc = wrap(P.SortAscending);
export const SortAsc = wrap(P.SortDescending);
export const Camera = wrap(P.Camera);
export const ChevronDown = wrap(P.CaretDown);
export const ChevronLeft = wrap(P.CaretLeft);
export const ChevronRight = wrap(P.CaretRight);
export const ClipboardPaste = wrap(P.ClipboardText);
export const Clock = wrap(P.Clock);
export const CloudWarning = wrap(P.CloudWarning);
export const Copy = wrap(P.Copy);
export const Pencil = wrap(P.PencilSimple);
export const Download = wrap(P.DownloadSimple);
export const Export = wrap(P.Export);
export const ExternalLink = wrap(P.ArrowSquareOut);
export const Film = wrap(P.FilmStrip);
export const Heart = wrap(P.Heart);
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
export const Search = wrap(P.MagnifyingGlass);
export const SearchX = wrap(P.MagnifyingGlass);
export const Settings = wrap(P.GearSix);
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
