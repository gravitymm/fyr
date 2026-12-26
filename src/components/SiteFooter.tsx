import { Icon } from './m3/Icon';

export function SiteFooter() {
  return (
    <footer className="mx-3 md:mx-6 mt-8">
      <div
        className="max-w-[1280px] mx-auto border-t min-h-16 flex items-center justify-between gap-3"
        style={{ borderColor: 'var(--md-outline-variant)' }}
      >
        <span className="hidden md:inline text-sm" style={{ color: 'var(--text-2)' }}>
          Фыр Фыр, фотоархив
        </span>
        <a
          href="https://portfolio.murkas.net"
          target="_blank"
          rel="noopener noreferrer"
          className="group h-10 px-4 max-md:mx-auto inline-flex items-center gap-1 rounded-full text-sm font-medium hover:bg-[var(--accent-soft)]"
          style={{ color: 'var(--md-primary)' }}
        >
          Design by RS
          <span className="fx-arrow -mr-1">
            <Icon name="right" size={20} />
          </span>
        </a>
      </div>
    </footer>
  );
}
