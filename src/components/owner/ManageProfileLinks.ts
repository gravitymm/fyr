// Страница «Обо мне» собрана из плиток, и часть текста профиля лежит в них копией.
// Здесь правки из редактора профиля переносятся в плитки, чтобы гости увидели именно их.
import type { AboutProfile, BentoLinkItem, BentoTile } from '../../../shared/types';

export interface ExtraContact {
  key: string;
  label: string;
  value: string;
  url: string;
}

const bare = (value: string) => value.trim().replace(/^@/, '');
const linkKey = (l: BentoLinkItem) => `${l.label.trim().toLowerCase()}|${l.value.trim()}|${l.url.trim()}`;

const isMain = (l: BentoLinkItem, profile: AboutProfile) => {
  const label = l.label.trim().toLowerCase();
  const value = l.value.trim();
  return (
    (label === 'telegram' && value === profile.telegramHandle.trim()) ||
    (label === 'discord' && value === profile.discordTag.trim())
  );
};

/** Контакты из плиток, кроме Telegram и Discord: у тех свои поля в профиле. */
export function extraContacts(profile: AboutProfile): ExtraContact[] {
  const found = new Map<string, ExtraContact>();
  for (const tile of profile.bentoTiles ?? []) {
    if (tile.type !== 'links' && tile.type !== 'profile') continue;
    for (const link of tile.links ?? []) {
      const key = linkKey(link);
      if (found.has(key) || isMain(link, profile) || !(link.label.trim() || link.value.trim())) continue;
      found.set(key, { key, label: link.label.trim() || 'Ссылка', value: link.value, url: link.url });
    }
  }
  return [...found.values()];
}

/** Адрес содержит сам ник: при смене ника меняется и он. */
export function urlFollows(url: string, value: string) {
  const name = bare(value);
  return name.length > 1 && url.includes(name);
}

function relink(link: BentoLinkItem, value: string): BentoLinkItem {
  const next = value.trim();
  if (next === link.value.trim()) return link;
  const url = next && urlFollows(link.url, link.value) ? link.url.replace(bare(link.value), () => bare(next)) : link.url;
  return { ...link, value: next, url };
}

export function syncTiles(
  before: AboutProfile,
  after: AboutProfile,
  extra: ReadonlyMap<string, string>
): BentoTile[] | undefined {
  const tiles = before.bentoTiles;
  if (!tiles) return tiles;
  const profileTile = tiles.find((t) => t.type === 'profile');
  const gearTile = tiles.find((t) => t.type === 'gear');
  const gearChanged = JSON.stringify(before.gear) !== JSON.stringify(after.gear);

  return tiles.map((tile) => {
    const next: BentoTile = { ...tile };
    if (tile.links) {
      next.links = tile.links.map((link) => {
        if (isMain(link, before)) {
          const value = link.label.trim().toLowerCase() === 'telegram' ? after.telegramHandle : after.discordTag;
          return value.trim() ? relink(link, value) : link;
        }
        const value = extra.get(linkKey(link));
        return value === undefined ? link : relink(link, value);
      });
    }
    if (tile === profileTile) {
      if (after.displayName !== before.displayName && after.displayName.trim()) next.displayName = after.displayName.trim();
      if (after.tagline !== before.tagline) next.tagline = after.tagline.trim();
      if (after.bio !== before.bio) next.bio = after.bio.trim();
    }
    if (tile === gearTile && gearChanged) {
      next.items = after.gear.map((g) => ({ id: g.id, label: g.name, value: g.category, sub: g.detail }));
    }
    return next;
  });
}

/** Плитка могла запомнить прежнюю аватарку: после загрузки новой она должна брать её из профиля. */
export function forgetTileAvatar(profile: AboutProfile): AboutProfile | null {
  if (!profile.bentoTiles?.some((t) => t.type === 'profile' && t.avatarDataUrl)) return null;
  return {
    ...profile,
    bentoTiles: profile.bentoTiles.map((t) => (t.type === 'profile' ? { ...t, avatarDataUrl: null } : t)),
  };
}
