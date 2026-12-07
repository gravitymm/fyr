import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  isOwner: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

export function ShortcutsModal({ open, isOwner, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' || e.key === '?' || e.code === 'F1') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const groups: ShortcutGroup[] = [
    {
      title: 'Навигация',
      items: [
        { keys: ['1', '–', '6'], label: 'Фото, Избранное, Альбомы, Карта, Поиск, О себе' },
        ...(isOwner ? [{ keys: ['7', '–', '9'], label: 'Скрытое, Ссылки, Корзина' }] : []),
        { keys: ['/', 'Ctrl+K'], label: 'Открыть поиск' },
        { keys: ['Esc', 'Backspace'], label: 'Вернуться назад / сбросить режим' },
        { keys: ['E'], label: 'Показать / скрыть EXIF на плитках' },
        { keys: ['T'], label: 'Тёмная / светлая тема' },
        ...(isOwner
          ? [
              { keys: ['U'], label: 'Загрузить фото' },
              { keys: ['P'], label: 'Показать / скрыть приватные' },
            ]
          : []),
        { keys: ['?'], label: 'Открыть эту подсказку' },
      ],
    },
    {
      title: 'Сетка фото',
      items: [
        { keys: ['←', '→', '↑', '↓'], label: 'Выбор фото курсором' },
        { keys: ['Enter'], label: 'Открыть выбранное фото' },
        { keys: ['Space'], label: 'Выделить / снять выделение с фото' },
        ...(isOwner
          ? [
              { keys: ['F'], label: 'В избранное / убрать из избранного' },
              { keys: ['Ctrl+A'], label: 'Выделить все фото на странице' },
              { keys: ['Delete'], label: 'Отправить выделенные в корзину' },
            ]
          : [{ keys: ['Ctrl+A'], label: 'Выделить все фото на странице' }]),
      ],
    },
    {
      title: 'Просмотр фото (Lightbox)',
      items: [
        { keys: ['←', '→', 'A', 'D'], label: 'Предыдущее / следующее фото (при зуме — сдвиг)' },
        { keys: ['Home', 'End'], label: 'Первое / последнее фото' },
        { keys: ['Space', 'Z'], label: 'Увеличить / сбросить масштаб' },
        { keys: ['+', '-', '0'], label: 'Приблизить / отдалить / 100%' },
        { keys: ['I'], label: 'Панель информации и рамок' },
        { keys: ['C', 'S'], label: 'Копировать фото / Поделиться ссылкой' },
        ...(isOwner
          ? [
              { keys: ['F', 'B'], label: 'Избранное / Скрыть-открыть' },
              { keys: ['E', 'Delete'], label: 'Редактировать / В корзину' },
            ]
          : []),
        { keys: ['Esc'], label: 'Закрыть просмотр' },
      ],
    },
    {
      title: 'Поиск, люди и карта',
      items: [
        ...(isOwner
          ? [
              { keys: ['C'], label: 'Поиск: режим категорий (1 — животные, 2 — другое, 3 — люди)' },
              { keys: ['M', 'X'], label: 'Поиск: объединение групп / удаление рамок' },
              { keys: ['R', 'N'], label: 'Страница человека: Фото-Рамки / Переименовать' },
              { keys: ['D'], label: 'Страница человека: режим открепления фото' },
              { keys: ['[', ']'], label: 'Страница человека: предыдущая / следующая группа' },
            ]
          : [
              { keys: ['N'], label: 'Страница человека: предложить имя или ссылку' },
              { keys: ['[', ']'], label: 'Страница человека: предыдущая / следующая группа' },
            ]),
        { keys: ['←', '→', 'Enter'], label: 'Карта: листать фото в точке / открыть' },
        { keys: ['+', '-'], label: 'Карта: приблизить / отдалить' },
        { keys: ['M'], label: 'Мероприятия: Таймлайн / Карта' },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Управление с клавиатуры"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Управление с клавиатуры
            </h2>
            <span className="text-[11px] font-mono" style={{ color: 'var(--muted)' }}>
              RU / EN
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          {groups.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 py-1 border-b last:border-b-0 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <span className="leading-snug" style={{ color: 'var(--text-2)' }}>
                      {item.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                      {item.keys.map((k, ki) =>
                        k === '–' ? (
                          <span key={ki} className="text-[11px]" style={{ color: 'var(--muted)' }}>
                            –
                          </span>
                        ) : (
                          <kbd
                            key={ki}
                            className="px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-medium"
                            style={{
                              backgroundColor: 'var(--surface-2)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text)',
                            }}
                          >
                            {k}
                          </kbd>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
