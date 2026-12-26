import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import type { Photo, SubjectCluster } from '../../../shared/types';
import { pill, shapeStyle, tonal, type ShapeName } from './shared';

const FACE_SHAPES: ShapeName[] = ['cookie9', 'cookie4', 'circle', 'cookie12', 'sunny', 'cookie7', 'clover', 'cookie9'];
const VISIBLE = 8;
const PARALLEL = 6;

const cache = new Map<string, SubjectCluster[]>();

/**
 * Отдельного запроса «кто в альбоме» на сервере нет, поэтому собираем ответ
 * из отметок на каждом снимке, по нескольку запросов за раз.
 */
async function loadPeople(ids: string[], hidePrivate: boolean, isCancelled: () => boolean) {
  const subjects = await api.getSubjects({ hidePrivate });
  const known = new Map(
    subjects.filter((s) => s.name.trim() && !s.isHidden && s.category !== 'other').map((s) => [s.id, s])
  );
  const seen = new Map<string, number>();
  let next = 0;
  let complete = true;
  if (known.size > 0) {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, ids.length) }, async () => {
        while (next < ids.length && !isCancelled()) {
          const id = ids[next++];
          try {
            const found = new Set((await api.getPhotoSubjects(id)).map((d) => d.clusterId));
            for (const c of found) if (c && known.has(c)) seen.set(c, (seen.get(c) || 0) + 1);
          } catch {
            complete = false;
          }
        }
      })
    );
  }
  const people = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => known.get(id)!);
  return { people, complete };
}

export function AlbumPeople({
  photos,
  coverUrl,
  hidePrivate,
  onOpenSubject,
}: {
  photos: Photo[];
  coverUrl: string | null;
  hidePrivate: boolean;
  onOpenSubject: (id: string) => void;
}) {
  const key = useMemo(() => `${hidePrivate ? 1 : 0}|${photos.map((p) => p.id).sort().join(',')}`, [photos, hidePrivate]);
  const [loaded, setLoaded] = useState<{ key: string; people: SubjectCluster[] } | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const ids = key.slice(2).split(',').filter(Boolean);
    if (ids.length === 0 || cache.has(key)) return;
    let cancelled = false;
    loadPeople(ids, hidePrivate, () => cancelled)
      .then(({ people, complete }) => {
        if (cancelled) return;
        if (complete) cache.set(key, people);
        setLoaded({ key, people });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, people: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [key, hidePrivate]);

  const people = cache.get(key) ?? (loaded?.key === key ? loaded.people : null);
  if (photos.length === 0 || people?.length === 0) return null;
  const shown = people && (expanded ? people : people.slice(0, VISIBLE));
  const cell = (i: number) => `${i < 2 ? 'col-span-3' : 'col-span-2'} lg:col-span-1`;
  const face = (i: number) => (i < 2 ? 'w-[120px] h-[120px]' : 'w-[88px] h-[88px] sm:w-[120px] sm:h-[120px]');

  return (
    <section aria-busy={!people}>
      <h2 className="font-brand text-[23px] md:text-[26px] mb-4">Кто в альбоме</h2>
      <div className="flex flex-col lg:flex-row gap-3 md:gap-4">
        <div className="flex-1 min-w-0 rounded-[28px] p-4 md:p-6" style={{ background: 'var(--surface)' }}>
          <div className="grid grid-cols-6 lg:grid-cols-4 gap-x-3 gap-y-5">
            {shown
              ? shown.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onOpenSubject(s.id)}
                    className={`group fyr-rise flex flex-col items-center gap-2.5 min-w-0 cursor-pointer ${cell(i)}`}
                    style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                  >
                    <img
                      src={s.coverCropUrl}
                      alt=""
                      loading="lazy"
                      className={`fyr-shape object-cover ${face(i)}`}
                      style={shapeStyle(
                        FACE_SHAPES[i % FACE_SHAPES.length],
                        FACE_SHAPES[(i + 3) % FACE_SHAPES.length]
                      )}
                    />
                    <span className="text-base font-medium truncate max-w-full">{s.name}</span>
                  </button>
                ))
              : Array.from({ length: VISIBLE }, (_, i) => (
                  <div key={i} className={`flex flex-col items-center gap-2.5 animate-pulse ${cell(i)}`}>
                    <div className={`rounded-full ${face(i)}`} style={{ background: 'var(--surface-hover)' }} />
                    <div className="h-4 my-1 w-16 rounded-full" style={{ background: 'var(--surface-hover)' }} />
                  </div>
                ))}
          </div>
          {people && people.length > VISIBLE && (
            <div className="flex justify-center mt-5">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className={`${pill} !h-10 !px-4 !text-sm`}
                style={tonal}
              >
                {expanded ? 'Свернуть' : `Показать всех: ${people.length}`}
              </button>
            </div>
          )}
        </div>

        {coverUrl && (
          <div
            className="group relative h-[340px] lg:h-auto lg:min-h-[340px] lg:w-[320px] xl:w-[400px] shrink-0 rounded-[28px] p-6 flex flex-col justify-end"
            style={{ background: 'var(--surface-2)' }}
          >
            <div className="absolute left-6 right-6 top-8 h-[210px]" aria-hidden="true">
              <img
                src={coverUrl}
                alt=""
                loading="lazy"
                className="fyr-shape absolute left-0 top-0 w-[200px] h-[200px] object-cover"
                style={shapeStyle('burst', 'cookie9')}
              />
              <span
                className="fyr-shape absolute right-0 top-0 w-[76px] h-[76px]"
                style={{ ...shapeStyle('circle', 'cookie4'), background: 'var(--md-primary)' }}
              />
              <span
                className="absolute right-0 top-[92px] w-[52px] h-[68px] rounded-full rotate-45 transition-transform duration-500 group-hover:rotate-[135deg]"
                style={{ background: 'var(--md-tertiary)' }}
              />
              <span
                className="fyr-shape absolute right-12 top-[148px] w-[64px] h-[64px]"
                style={{ ...shapeStyle('sunny', 'circle'), background: 'var(--md-secondary-container)' }}
              />
            </div>
            <h3 className="font-brand text-[17px]">Цвета прогулки</h3>
          </div>
        )}
      </div>
    </section>
  );
}
