import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import type { Photo, SubjectCluster } from '../../../shared/types';
import { pill, shapeStyle, tonal, type ShapeName } from './shared';
import { portraitUrl } from '../portrait';

const FACE_SHAPES: ShapeName[] = ['cookie9', 'cookie4', 'circle', 'cookie12', 'sunny', 'cookie7', 'clover', 'cookie9'];
const VISIBLE = 8;
/** Столько снимков опрашиваем сразу; остальные только по кнопке «Показать всех» */
const SAMPLE = 24;
const PARALLEL = 6;

interface Found {
  people: SubjectCluster[];
  /** Все ли снимки альбома просмотрены */
  complete: boolean;
}

// Живут дольше страницы: повторный заход в альбом сервер не трогает
const cache = new Map<string, Found>();
const marks = new Map<string, string[]>();
let subjectsMemo: { hidePrivate: boolean; at: number; list: Promise<SubjectCluster[]> } | null = null;

/** Список персонажей большой, поэтому минуту держим его под рукой. */
function getSubjects(hidePrivate: boolean) {
  if (subjectsMemo?.hidePrivate === hidePrivate && Date.now() - subjectsMemo.at < 60_000) return subjectsMemo.list;
  const list = api.getSubjects({ hidePrivate });
  const memo = { hidePrivate, at: Date.now(), list };
  subjectsMemo = memo;
  list.catch(() => {
    if (subjectsMemo === memo) subjectsMemo = null;
  });
  return list;
}

/** Сначала снимки равномерно по всему альбому, затем остальные. */
function spreadFirst(ids: string[]) {
  if (ids.length <= SAMPLE) return ids;
  const picked = new Set(Array.from({ length: SAMPLE }, (_, i) => ids[Math.floor((i * ids.length) / SAMPLE)]));
  return [...picked, ...ids.filter((id) => !picked.has(id))];
}

/**
 * Отдельного запроса «кто в альбоме» на сервере нет, поэтому собираем ответ
 * из отметок на снимках: часть сразу, остальное когда попросят показать всех.
 */
async function loadPeople(ids: string[], hidePrivate: boolean, all: boolean, isCancelled: () => boolean): Promise<Found> {
  const subjects = await getSubjects(hidePrivate);
  const known = new Map(
    subjects.filter((s) => s.name.trim() && !s.isHidden && s.category !== 'other').map((s) => [s.id, s])
  );
  if (known.size === 0) return { people: [], complete: true };
  const queue = spreadFirst(ids);
  const seen = new Map<string, number>();
  let next = 0;
  let failed = false;
  // Если в первой порции никого нет, берём следующую
  while (next < queue.length && !failed && !isCancelled() && (all || seen.size === 0)) {
    const end = all ? queue.length : Math.min(queue.length, next + SAMPLE);
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        while (next < end && !isCancelled()) {
          const id = queue[next++];
          try {
            let found = marks.get(id);
            if (!found) {
              found = [...new Set((await api.getPhotoSubjects(id)).flatMap((d) => d.clusterId || []))];
              marks.set(id, found);
            }
            for (const c of found) if (known.has(c)) seen.set(c, (seen.get(c) || 0) + 1);
          } catch {
            failed = true;
          }
        }
      })
    );
  }
  const people = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => known.get(id)!);
  return { people, complete: !failed && next >= queue.length };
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
  // Порядок снимков в ключ не входит, иначе «Случайные» запускали бы поиск заново
  const key = useMemo(() => `${hidePrivate ? 1 : 0}|${photos.map((p) => p.id).sort().join(',')}`, [photos, hidePrivate]);
  const [loaded, setLoaded] = useState<{ key: string; found: Found } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [wantAll, setWantAll] = useState(false);
  const [near, setNear] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const found = cache.get(key) ?? (loaded?.key === key ? loaded.found : null);

  // Запросы уходят, только когда до блока почти долистали
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '160px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, photos.length]);

  useEffect(() => {
    const ids = key.slice(2).split(',').filter(Boolean);
    const before = cache.get(key);
    if (!near || ids.length === 0 || (before && (before.complete || !wantAll))) return;
    let cancelled = false;
    loadPeople(ids, hidePrivate, wantAll, () => cancelled)
      .then(({ people, complete }) => {
        if (cancelled) return;
        // Уже показанные остаются на местах, новые встают следом
        const shownIds = new Set(before?.people.map((s) => s.id));
        const merged = { people: [...(before?.people ?? []), ...people.filter((s) => !shownIds.has(s.id))], complete };
        if (complete || people.length > 0) cache.set(key, merged);
        setLoaded({ key, found: merged });
        if (wantAll) setExpanded(true);
        setWantAll(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded({ key, found: before ?? { people: [], complete: false } });
        setWantAll(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, hidePrivate, near, wantAll]);

  const people = found?.people ?? null;
  if (photos.length === 0 || people?.length === 0) return null;
  const shown = people && (expanded ? people : people.slice(0, VISIBLE));
  const cell = (i: number) => `${i < 2 ? 'col-span-3' : 'col-span-2'} lg:col-span-1`;
  const face = (i: number) => (i < 2 ? 'w-[120px] h-[120px]' : 'w-[88px] h-[88px] sm:w-[120px] sm:h-[120px]');

  return (
    <section ref={sectionRef} aria-busy={!people || wantAll}>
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
                      src={portraitUrl(s.coverCropUrl)}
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
          {found && (found.people.length > VISIBLE || !found.complete) && (
            <div className="flex justify-center mt-5">
              <button
                type="button"
                aria-expanded={expanded}
                disabled={wantAll}
                onClick={() => (found.complete || expanded ? setExpanded((v) => !v) : setWantAll(true))}
                className={`${pill} !h-10 !px-4 !text-sm`}
                style={tonal}
              >
                {wantAll
                  ? 'Ищем остальных…'
                  : expanded
                    ? 'Свернуть'
                    : found.complete
                      ? `Показать всех: ${found.people.length}`
                      : 'Показать всех'}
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
            <p className="text-base mt-1" style={{ color: 'var(--text-2)' }}>
              Экран красится от обложки альбома
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
