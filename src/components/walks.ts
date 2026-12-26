import { useMemo } from 'react';
import type { Album, Photo } from '../../shared/types';

export interface Walk {
  album: Album;
  date: number;
  photos: Photo[];
}

/** Прогулки: публичные альбомы с обложкой, от новых к старым. */
export function useWalks(albums: Album[], photos: Photo[]): Walk[] {
  return useMemo(() => {
    const byAlbum = new Map<string, Photo[]>();
    for (const p of photos) {
      if (!p.albumId) continue;
      const list = byAlbum.get(p.albumId);
      if (list) list.push(p);
      else byAlbum.set(p.albumId, [p]);
    }
    return albums
      .filter((a) => a.coverUrl && !a.isPrivate && a.photoCount > 0)
      .map((raw): Walk => {
        // Дата есть в подписи, а слово «Прогулка» в заголовке раздела: оставляем только место
        const place = raw.name.replace(/^\d{1,2}\.\d{1,2}(\.\d{2,4})?\s+/, '').replace(/^прогулка\s+/i, '');
        const album = { ...raw, name: place.charAt(0).toUpperCase() + place.slice(1) };
        const list = byAlbum.get(album.id) || [];
        const date = list.reduce((max, p) => Math.max(max, Date.parse(p.takenAt || p.createdAt) || 0), 0);
        return { album, date, photos: list };
      })
      .sort((a, b) => b.date - a.date);
  }, [albums, photos]);
}
