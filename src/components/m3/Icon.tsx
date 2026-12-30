// Material Symbols (Material 3 Design Kit) — только используемые значки.
import add from '@material-symbols/svg-400/rounded/add.svg?raw';
import arrowBack from '@material-symbols/svg-400/rounded/arrow_back.svg?raw';
import arrowOutward from '@material-symbols/svg-400/rounded/arrow_outward.svg?raw';
import arrowRight from '@material-symbols/svg-400/rounded/arrow_right.svg?raw';
import up from '@material-symbols/svg-400/rounded/keyboard_arrow_up.svg?raw';
import down from '@material-symbols/svg-400/rounded/keyboard_arrow_down.svg?raw';
import left from '@material-symbols/svg-400/rounded/chevron_left.svg?raw';
import right from '@material-symbols/svg-400/rounded/chevron_right.svg?raw';
import close from '@material-symbols/svg-400/rounded/close.svg?raw';
import menu from '@material-symbols/svg-400/rounded/menu.svg?raw';
import search from '@material-symbols/svg-400/rounded/search.svg?raw';
import upload from '@material-symbols/svg-400/rounded/upload.svg?raw';
import download from '@material-symbols/svg-400/rounded/download.svg?raw';
import share from '@material-symbols/svg-400/rounded/share.svg?raw';
import more from '@material-symbols/svg-400/rounded/more_horiz.svg?raw';
import edit from '@material-symbols/svg-400/rounded/edit.svg?raw';
import copy from '@material-symbols/svg-400/rounded/content_copy.svg?raw';
import sparkle from '@material-symbols/svg-400/rounded/wand_stars.svg?raw';
import globe from '@material-symbols/svg-400/rounded/public.svg?raw';
import lock from '@material-symbols/svg-400/rounded/lock.svg?raw';
import link from '@material-symbols/svg-400/rounded/link.svg?raw';
import trash from '@material-symbols/svg-400/rounded/delete.svg?raw';
import dark from '@material-symbols/svg-400/rounded/dark_mode.svg?raw';
import light from '@material-symbols/svg-400/rounded/light_mode.svg?raw';
import keyboard from '@material-symbols/svg-400/rounded/keyboard.svg?raw';
import camera from '@material-symbols/svg-400/rounded/photo_camera.svg?raw';
import eye from '@material-symbols/svg-400/rounded/visibility.svg?raw';
import eyeOff from '@material-symbols/svg-400/rounded/visibility_off.svg?raw';
import check from '@material-symbols/svg-400/rounded/check.svg?raw';
import dropDown from '@material-symbols/svg-400/rounded/arrow_drop_down.svg?raw';
import calendar from '@material-symbols/svg-400/rounded/calendar_month.svg?raw';
import logout from '@material-symbols/svg-400/rounded/logout.svg?raw';
import like from '@material-symbols/svg-400/rounded/thumb_up.svg?raw';
import likeFill from '@material-symbols/svg-400/rounded/thumb_up-fill.svg?raw';
import heart from '@material-symbols/svg-400/rounded/favorite.svg?raw';
import heartFill from '@material-symbols/svg-400/rounded/favorite-fill.svg?raw';
import folder from '@material-symbols/svg-400/rounded/folder.svg?raw';
import folderFill from '@material-symbols/svg-400/rounded/folder-fill.svg?raw';
import home from '@material-symbols/svg-400/rounded/home.svg?raw';
import homeFill from '@material-symbols/svg-400/rounded/home-fill.svg?raw';
import image from '@material-symbols/svg-400/rounded/image.svg?raw';
import imageFill from '@material-symbols/svg-400/rounded/image-fill.svg?raw';
import pin from '@material-symbols/svg-400/rounded/location_on.svg?raw';
import pinFill from '@material-symbols/svg-400/rounded/location_on-fill.svg?raw';
import event from '@material-symbols/svg-400/rounded/calendar_today.svg?raw';
import eventFill from '@material-symbols/svg-400/rounded/calendar_today-fill.svg?raw';
import person from '@material-symbols/svg-400/rounded/person.svg?raw';
import personFill from '@material-symbols/svg-400/rounded/person-fill.svg?raw';
import groupSearch from '@material-symbols/svg-400/rounded/group_search.svg?raw';
import groupSearchFill from '@material-symbols/svg-400/rounded/group_search-fill.svg?raw';
import barChart from '@material-symbols/svg-400/rounded/bar_chart.svg?raw';

const ICONS = {
  check, dropDown, calendar,
  add, arrowBack, arrowOutward, arrowRight, up, down, left, right, close, menu, search, upload, download, share, more, edit, copy,
  sparkle, globe, lock, link, trash, dark, light, keyboard, camera, eye, eyeOff, logout, like, likeFill, heart,
  heartFill, folder, folderFill, home, homeFill, image, imageFill, pin, pinFill, event, eventFill, person, personFill,
  groupSearch, groupSearchFill, barChart,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`m3-icon ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
