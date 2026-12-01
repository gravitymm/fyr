import sharp from 'sharp';
import { createAlbum, listAlbums, listPhotos } from './db.js';
import { processAndSavePhoto } from './media.js';

interface SeedItem {
  title: string;
  description: string;
  album: string;
  place: string;
  isFavorite: boolean;
  isPrivate: boolean;
  width: number;
  height: number;
  camera: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutterSpeed: string;
  iso: number;
  takenAt: string;
  lat: number | null;
  lng: number | null;
  svg: string;
}

function makeSceneSvg(w: number, h: number, variant: string): string {
  const scenes: Record<string, string> = {
    neonRain: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#090d1f"/>
          <stop offset="50%" stop-color="#1e1233"/>
          <stop offset="100%" stop-color="#0a202d"/>
        </linearGradient>
        <radialGradient id="g1" cx="72%" cy="32%" r="42%">
          <stop offset="0%" stop-color="#e11d74" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#e11d74" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="g2" cx="26%" cy="58%" r="44%">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.62"/>
          <stop offset="100%" stop-color="#22d3ee" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <rect width="${w}" height="${h}" fill="url(#g1)"/>
      <rect width="${w}" height="${h}" fill="url(#g2)"/>
      <path d="M0 ${h * 0.72} L${w * 0.22} ${h * 0.58} L${w * 0.45} ${h * 0.68} L${w * 0.7} ${h * 0.48} L${w} ${h * 0.62} L${w} ${h} L0 ${h} Z" fill="#070912" opacity="0.9"/>
      <rect x="${w * 0.61}" y="${h * 0.24}" width="${w * 0.12}" height="${h * 0.34}" rx="6" fill="#101324" stroke="#f43f5e" stroke-width="3" opacity="0.9"/>
      <circle cx="${w * 0.27}" cy="${h * 0.48}" r="${w * 0.032}" fill="#67e8f9" opacity="0.82"/>
      <circle cx="${w * 0.79}" cy="${h * 0.4}" r="${w * 0.022}" fill="#fda4af" opacity="0.82"/>
      <path d="M0 ${h * 0.85} Q${w * 0.5} ${h * 0.79} ${w} ${h * 0.88}" stroke="#38bdf8" stroke-width="3" opacity="0.38" fill="none"/>
    `,
    alpineDawn: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#172033"/>
          <stop offset="48%" stop-color="#5d4054"/>
          <stop offset="82%" stop-color="#d98c5f"/>
          <stop offset="100%" stop-color="#241c24"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <circle cx="${w * 0.7}" cy="${h * 0.34}" r="${w * 0.075}" fill="#fde6c4" opacity="0.88"/>
      <path d="M0 ${h * 0.68} L${w * 0.22} ${h * 0.42} L${w * 0.41} ${h * 0.58} L${w * 0.62} ${h * 0.35} L${w * 0.84} ${h * 0.56} L${w} ${h * 0.46} L${w} ${h} L0 ${h} Z" fill="#1f2233"/>
      <path d="M0 ${h * 0.78} L${w * 0.3} ${h * 0.55} L${w * 0.54} ${h * 0.72} L${w * 0.78} ${h * 0.52} L${w} ${h * 0.74} L${w} ${h} L0 ${h} Z" fill="#10121b"/>
    `,
    mistForest: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#132420"/>
          <stop offset="56%" stop-color="#2a473b"/>
          <stop offset="100%" stop-color="#0b1411"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <ellipse cx="${w * 0.5}" cy="${h * 0.48}" rx="${w * 0.46}" ry="${h * 0.16}" fill="#a7f3d0" opacity="0.14"/>
      <path d="M${w * 0.08} ${h} L${w * 0.16} ${h * 0.35} L${w * 0.24} ${h} Z M${w * 0.28} ${h} L${w * 0.4} ${h * 0.24} L${w * 0.52} ${h} Z M${w * 0.56} ${h} L${w * 0.67} ${h * 0.32} L${w * 0.78} ${h} Z M${w * 0.76} ${h} L${w * 0.88} ${h * 0.4} L${w * 0.99} ${h} Z" fill="#0b1713" opacity="0.88"/>
    `,
    goldenStreet: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#211815"/>
          <stop offset="55%" stop-color="#583724"/>
          <stop offset="100%" stop-color="#120f10"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <circle cx="${w * 0.28}" cy="${h * 0.31}" r="${w * 0.1}" fill="#fb923c" opacity="0.48"/>
      <circle cx="${w * 0.75}" cy="${h * 0.56}" r="${w * 0.055}" fill="#fed7aa" opacity="0.34"/>
      <line x1="0" y1="${h * 0.74}" x2="${w}" y2="${h * 0.52}" stroke="#fdba74" stroke-width="3" opacity="0.46"/>
      <rect x="${w * 0.42}" y="${h * 0.38}" width="${w * 0.075}" height="${h * 0.36}" rx="28" fill="#120e0f"/>
      <rect x="${w * 0.58}" y="${h * 0.46}" width="${w * 0.055}" height="${h * 0.28}" rx="20" fill="#181213" opacity="0.85"/>
    `,
    nordicSea: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0e1c2e"/>
          <stop offset="52%" stop-color="#1e425c"/>
          <stop offset="100%" stop-color="#09131e"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <circle cx="${w * 0.5}" cy="${h * 0.44}" r="${w * 0.085}" fill="#bae6fd" opacity="0.58"/>
      <rect y="${h * 0.54}" width="${w}" height="${h * 0.46}" fill="#0a1c2d" opacity="0.88"/>
      <path d="M0 ${h * 0.64} Q${w * 0.25} ${h * 0.6} ${w * 0.5} ${h * 0.64} T${w} ${h * 0.64}" stroke="#7dd3fc" stroke-width="2.5" opacity="0.42" fill="none"/>
      <path d="M0 ${h * 0.76} Q${w * 0.25} ${h * 0.72} ${w * 0.5} ${h * 0.76} T${w} ${h * 0.76}" stroke="#7dd3fc" stroke-width="2" opacity="0.28" fill="none"/>
    `,
    subwayLight: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#111318"/>
          <stop offset="50%" stop-color="#222733"/>
          <stop offset="100%" stop-color="#0c0e13"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <rect x="${w * 0.12}" y="${h * 0.16}" width="${w * 0.76}" height="${h * 0.68}" rx="18" fill="none" stroke="#64748b" stroke-width="2" opacity="0.35"/>
      <line x1="${w * 0.16}" y1="${h * 0.26}" x2="${w * 0.84}" y2="${h * 0.26}" stroke="#e2e8f0" stroke-width="6" opacity="0.72"/>
      <line x1="${w * 0.2}" y1="${h * 0.76}" x2="${w * 0.8}" y2="${h * 0.76}" stroke="#38bdf8" stroke-width="3" opacity="0.45"/>
      <circle cx="${w * 0.5}" cy="${h * 0.52}" r="${w * 0.12}" fill="#38bdf8" opacity="0.14"/>
    `,
    cozyPrivate: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#231620"/>
          <stop offset="55%" stop-color="#3f2233"/>
          <stop offset="100%" stop-color="#130e14"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <rect x="${w * 0.56}" y="${h * 0.16}" width="${w * 0.28}" height="${h * 0.5}" rx="12" fill="#fed7aa" opacity="0.16" stroke="#fbcfe8" stroke-opacity="0.35" stroke-width="2"/>
      <circle cx="${w * 0.3}" cy="${h * 0.58}" r="${w * 0.11}" fill="#f9a8d4" opacity="0.15"/>
      <rect x="${w * 0.14}" y="${h * 0.68}" width="${w * 0.72}" height="${h * 0.18}" rx="14" fill="#120c10" opacity="0.75"/>
    `,
    monoArch: `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#18181b"/>
          <stop offset="55%" stop-color="#3f3f46"/>
          <stop offset="100%" stop-color="#09090b"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bg)"/>
      <polygon points="0,${h} ${w * 0.38},${h * 0.14} ${w * 0.62},${h * 0.14} ${w * 0.44},${h}" fill="#e4e4e7" opacity="0.14"/>
      <polygon points="${w * 0.52},${h} ${w * 0.72},${h * 0.22} ${w},${h * 0.48} ${w},${h}" fill="#09090b" opacity="0.82"/>
      <line x1="${w * 0.38}" y1="${h * 0.14}" x2="${w * 0.44}" y2="${h}" stroke="#f4f4f5" stroke-width="2" opacity="0.45"/>
    `,
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${scenes[variant] || scenes.neonRain}</svg>`;
}

const seedItems: SeedItem[] = [
  {
    title: 'Дождь на Невском',
    description: 'Отражения витрин в мокром асфальте после полуночи.',
    album: 'Ночь',
    place: 'Санкт-Петербург',
    isFavorite: true,
    isPrivate: false,
    width: 1400,
    height: 933,
    camera: 'Sony A7 IV',
    lens: 'FE 35mm F1.8',
    focalLength: '35mm',
    aperture: 'f/1.8',
    shutterSpeed: '1/125s',
    iso: 800,
    takenAt: '2026-10-18T22:14:00.000Z',
    lat: 59.93428,
    lng: 30.335099,
    svg: makeSceneSvg(1400, 933, 'neonRain'),
  },
  {
    title: 'Рассвет на перевале',
    description: 'Первые тёплые лучи над хребтом, пока в долине ещё тень.',
    album: 'Горы',
    place: 'Красная Поляна',
    isFavorite: true,
    isPrivate: false,
    width: 1400,
    height: 933,
    camera: 'Fujifilm X-T5',
    lens: 'XF 56mm F1.2',
    focalLength: '56mm',
    aperture: 'f/4',
    shutterSpeed: '1/640s',
    iso: 160,
    takenAt: '2026-09-07T05:42:00.000Z',
    lat: 43.6795,
    lng: 40.2054,
    svg: makeSceneSvg(1400, 933, 'alpineDawn'),
  },
  {
    title: 'Туман в соснах',
    description: 'Тихое утро у озера, влажный воздух и мягкий рассеянный свет.',
    album: 'Природа',
    place: 'Карелия',
    isFavorite: false,
    isPrivate: false,
    width: 1000,
    height: 1250,
    camera: 'Sony A7 IV',
    lens: 'FE 28mm F2',
    focalLength: '28mm',
    aperture: 'f/2.8',
    shutterSpeed: '1/320s',
    iso: 200,
    takenAt: '2026-08-21T06:15:00.000Z',
    lat: 61.78502,
    lng: 34.34688,
    svg: makeSceneSvg(1000, 1250, 'mistForest'),
  },
  {
    title: 'Тёплый вечер в переулке',
    description: 'Контровой закатный свет и длинные тени прохожих.',
    album: 'Улица',
    place: 'Москва',
    isFavorite: true,
    isPrivate: false,
    width: 1000,
    height: 1250,
    camera: 'Sony A7 IV',
    lens: 'FE 50mm F1.8',
    focalLength: '50mm',
    aperture: 'f/2',
    shutterSpeed: '1/500s',
    iso: 250,
    takenAt: '2026-09-24T17:38:00.000Z',
    lat: 55.755826,
    lng: 37.6173,
    svg: makeSceneSvg(1000, 1250, 'goldenStreet'),
  },
  {
    title: 'Северный причал',
    description: 'Синий час над заливом, штиль и холодное свечение горизонта.',
    album: 'Природа',
    place: 'Териберка',
    isFavorite: false,
    isPrivate: false,
    width: 1600,
    height: 900,
    camera: 'Fujifilm X-T5',
    lens: 'XF 23mm F2',
    focalLength: '23mm',
    aperture: 'f/5.6',
    shutterSpeed: '1/60s',
    iso: 400,
    takenAt: '2026-07-12T23:05:00.000Z',
    lat: 69.1641,
    lng: 35.1407,
    svg: makeSceneSvg(1600, 900, 'nordicSea'),
  },
  {
    title: 'Последний поезд',
    description: 'Пустая станция и холодный линейный свет ламп.',
    album: 'Ночь',
    place: 'Москва',
    isFavorite: false,
    isPrivate: false,
    width: 1400,
    height: 933,
    camera: 'Sony A7 IV',
    lens: 'FE 35mm F1.8',
    focalLength: '35mm',
    aperture: 'f/2',
    shutterSpeed: '1/160s',
    iso: 1250,
    takenAt: '2026-10-03T23:48:00.000Z',
    lat: 55.7642,
    lng: 37.6388,
    svg: makeSceneSvg(1400, 933, 'subwayLight'),
  },
  {
    title: 'Бетон и свет',
    description: 'Геометрия фасадов в монохроме.',
    album: 'Улица',
    place: 'Казань',
    isFavorite: true,
    isPrivate: false,
    width: 1000,
    height: 1250,
    camera: 'Fujifilm X-T5',
    lens: 'XF 35mm F1.4',
    focalLength: '35mm',
    aperture: 'f/4',
    shutterSpeed: '1/1000s',
    iso: 125,
    takenAt: '2026-06-14T13:20:00.000Z',
    lat: 55.796127,
    lng: 49.106414,
    svg: makeSceneSvg(1000, 1250, 'monoArch'),
  },
  {
    title: 'Кухня после прогулки',
    description: 'Личный кадр для закрытого архива.',
    album: 'Личное',
    place: 'Дом',
    isFavorite: true,
    isPrivate: true,
    width: 1400,
    height: 933,
    camera: 'Sony A7 IV',
    lens: 'FE 35mm F1.8',
    focalLength: '35mm',
    aperture: 'f/1.8',
    shutterSpeed: '1/80s',
    iso: 1600,
    takenAt: '2026-10-25T20:10:00.000Z',
    lat: 59.9311,
    lng: 30.3609,
    svg: makeSceneSvg(1400, 933, 'cozyPrivate'),
  },
  {
    title: 'Черновики ночной съёмки',
    description: 'Тестовый приватный дубль — гости не должны его видеть.',
    album: 'Личное',
    place: 'Санкт-Петербург',
    isFavorite: false,
    isPrivate: true,
    width: 1000,
    height: 1250,
    camera: 'Sony A7 IV',
    lens: 'FE 85mm F1.8',
    focalLength: '85mm',
    aperture: 'f/2',
    shutterSpeed: '1/200s',
    iso: 640,
    takenAt: '2026-10-29T21:55:00.000Z',
    lat: 59.942,
    lng: 30.314,
    svg: makeSceneSvg(1000, 1250, 'neonRain'),
  },
];

async function runSeed() {
  const existingPhotos = listPhotos({ isOwner: true, includePrivate: true });
  if (existingPhotos.length > 0) {
    console.log(`[seed] Already have ${existingPhotos.length} photos in database. Skipping.`);
    return;
  }

  console.log('[seed] Creating albums and generating sample JPEG photographs with EXIF & GPS...');
  const albumMap = new Map<string, string>();
  const existingAlbums = listAlbums(true, true);
  for (const a of existingAlbums) {
    albumMap.set(a.name, a.id);
  }

  const albumDefs = [
    { name: 'Ночь', description: 'Город после заката, неон и мокрый асфальт', isPrivate: false },
    { name: 'Горы', description: 'Высота, рассветы и чистый воздух', isPrivate: false },
    { name: 'Природа', description: 'Лес, вода, туман и северные пейзажи', isPrivate: false },
    { name: 'Улица', description: 'Люди, геометрия и случайные моменты', isPrivate: false },
    { name: 'Личное', description: 'Закрытый архив — видно только владельцу', isPrivate: true },
  ];

  for (const def of albumDefs) {
    if (!albumMap.has(def.name)) {
      const created = createAlbum(def);
      albumMap.set(def.name, created.id);
    }
  }

  for (const item of seedItems) {
    const jpegBuffer = await sharp(Buffer.from(item.svg))
      .jpeg({ quality: 90 })
      .withExif({
        IFD0: {
          Make: item.camera.split(' ')[0],
          Model: item.camera,
        },
        IFD2: {
          LensModel: item.lens,
          ISOSpeedRatings: String(item.iso),
        },
      })
      .toBuffer();

    await processAndSavePhoto(jpegBuffer, `${item.title}.jpg`, 'image/jpeg', {
      title: item.title,
      description: item.description,
      albumId: albumMap.get(item.album) || null,
      place: item.place,
      isFavorite: item.isFavorite,
      isPrivate: item.isPrivate,
      overrideExif: {
        camera: item.camera,
        lens: item.lens,
        focalLength: item.focalLength,
        aperture: item.aperture,
        shutterSpeed: item.shutterSpeed,
        iso: item.iso,
        takenAt: item.takenAt,
        lat: item.lat,
        lng: item.lng,
      },
    });
  }

  console.log(`[seed] Done! Created ${albumDefs.length} albums and ${seedItems.length} photos.`);
}

runSeed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
