// Material Symbols для поиска и карты. Имена совпадают с прежними значками,
// поэтому размер по-прежнему задаётся классами w-* / h-*.
import type { CSSProperties } from 'react';
import warning from '@material-symbols/svg-400/rounded/warning.svg?raw';
import arrowBack from '@material-symbols/svg-400/rounded/arrow_back.svg?raw';
import openInNew from '@material-symbols/svg-400/rounded/open_in_new.svg?raw';
import check from '@material-symbols/svg-400/rounded/check.svg?raw';
import left from '@material-symbols/svg-400/rounded/chevron_left.svg?raw';
import right from '@material-symbols/svg-400/rounded/chevron_right.svg?raw';
import compare from '@material-symbols/svg-400/rounded/compare.svg?raw';
import memory from '@material-symbols/svg-400/rounded/memory.svg?raw';
import eye from '@material-symbols/svg-400/rounded/visibility.svg?raw';
import eyeOff from '@material-symbols/svg-400/rounded/visibility_off.svg?raw';
import flag from '@material-symbols/svg-400/rounded/flag.svg?raw';
import merge from '@material-symbols/svg-400/rounded/call_merge.svg?raw';
import imageSearch from '@material-symbols/svg-400/rounded/image_search.svg?raw';
import layers from '@material-symbols/svg-400/rounded/layers.svg?raw';
import link from '@material-symbols/svg-400/rounded/link.svg?raw';
import progress from '@material-symbols/svg-400/rounded/progress_activity.svg?raw';
import pets from '@material-symbols/svg-400/rounded/pets.svg?raw';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import refresh from '@material-symbols/svg-400/rounded/refresh.svg?raw';
import cropFree from '@material-symbols/svg-400/rounded/crop_free.svg?raw';
import cut from '@material-symbols/svg-400/rounded/content_cut.svg?raw';
import search from '@material-symbols/svg-400/rounded/search.svg?raw';
import tune from '@material-symbols/svg-400/rounded/tune.svg?raw';
import wand from '@material-symbols/svg-400/rounded/wand_stars.svg?raw';
import star from '@material-symbols/svg-400/rounded/star.svg?raw';
import starFill from '@material-symbols/svg-400/rounded/star-fill.svg?raw';
import sell from '@material-symbols/svg-400/rounded/sell.svg?raw';
import trash from '@material-symbols/svg-400/rounded/delete.svg?raw';
import upload from '@material-symbols/svg-400/rounded/upload.svg?raw';
import group from '@material-symbols/svg-400/rounded/group.svg?raw';
import close from '@material-symbols/svg-400/rounded/close.svg?raw';
import lock from '@material-symbols/svg-400/rounded/lock.svg?raw';
import pin from '@material-symbols/svg-400/rounded/location_on.svg?raw';
import plus from '@material-symbols/svg-400/rounded/add.svg?raw';
import minus from '@material-symbols/svg-400/rounded/remove.svg?raw';

interface IconProps {
  className?: string;
  style?: CSSProperties;
  fill?: string;
}

function make(svg: string, filled = svg) {
  return function SearchIcon({ className = 'w-6 h-6', style, fill }: IconProps) {
    return (
      <span
        aria-hidden="true"
        className={`m3-icon ${className}`}
        style={style}
        dangerouslySetInnerHTML={{ __html: fill === 'currentColor' ? filled : svg }}
      />
    );
  };
}

export const AlertTriangle = make(warning);
export const ArrowLeft = make(arrowBack);
export const ArrowUpRight = make(openInNew);
export const Check = make(check);
export const ChevronLeft = make(left);
export const ChevronRight = make(right);
export const Columns2 = make(compare);
export const Cpu = make(memory);
export const Eye = make(eye);
export const EyeOff = make(eyeOff);
export const Flag = make(flag);
export const GitMerge = make(merge);
export const ImagePlus = make(imageSearch);
export const Layers = make(layers);
export const Link2 = make(link);
export const Loader2 = make(progress);
export const PawPrint = make(pets);
export const Pencil = make(edit);
export const RefreshCw = make(refresh);
export const Scan = make(cropFree);
export const Scissors = make(cut);
export const Search = make(search);
export const SlidersHorizontal = make(tune);
export const Sparkles = make(wand);
export const Star = make(star, starFill);
export const Tag = make(sell);
export const Trash2 = make(trash);
export const Upload = make(upload);
export const Users = make(group);
export const X = make(close);
export const Lock = make(lock);
export const MapPin = make(pin);
export const Plus = make(plus);
export const Minus = make(minus);
