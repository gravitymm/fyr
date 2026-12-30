import { useEffect } from 'react';
import { Icon } from './m3/Icon';
import { AccessDialog, CloseButton } from './owner/AccessUi';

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
      if (e.key === '?' || e.code === 'F1') {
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
        { keys: ['1', '–', '6'], label: 'Главная, Избранное, Альбомы, Карта, Персонажи, Фыр' },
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
      title: 'Просмотр фото',
      items: [
        { keys: ['←', '→', 'A', 'D'], label: 'Предыдущее / следующее фото (при увеличении двигает кадр)' },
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
        { keys: ['M'], label: 'Ивенты: лента / карта' },
      ],
    },
  ];

  return (
    <AccessDialog label="Горячие клавиши" onClose={onClose} className="md:max-w-[880px]" style={{ background: 'var(--md-surface-container-high)' }}>
      <div className="p-5 md:p-6">
        <div className="flex items-center gap-3 mb-5">
          <span
            className="w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center"
            style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
          >
            <Icon name="keyboard" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="font-brand text-[20px] md:text-[23px]">Горячие клавиши</h2>
            <p className="text-sm" style={{ color: 'var(--text-2)' }}>
              Работают в русской и английской раскладке
            </p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="grid md:grid-cols-2 gap-4 items-start">
          {groups.map((group) => (
            <section key={group.title}>
              <h3 className="font-brand text-[16px] mb-2 px-1">{group.title}</h3>
              <div className="rounded-[20px] overflow-hidden flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 min-h-12 px-4 py-2 rounded-[4px] text-sm"
                    style={{ background: 'var(--surface)' }}
                  >
                    <span className="leading-5">{item.label}</span>
                    <span className="flex items-center gap-1 shrink-0 max-w-[45%] flex-wrap justify-end">
                      {item.keys.map((k) =>
                        k === '–' ? (
                          <span key={k}>–</span>
                        ) : (
                          <kbd
                            key={k}
                            className="min-w-7 h-7 px-2 rounded-lg inline-flex items-center justify-center font-sans text-xs font-medium"
                            style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                          >
                            {k}
                          </kbd>
                        )
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </AccessDialog>
  );
}
