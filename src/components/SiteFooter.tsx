export function SiteFooter() {
  return (
    <footer className="mx-3 md:mx-6 mt-6 border-t py-4 flex items-center justify-between gap-3" style={{ borderColor: 'var(--md-outline-variant)' }}>
      <span className="hidden md:inline text-sm" style={{ color: 'var(--text-2)' }}>
        Фыр Фыр, фотоархив
      </span>
      <a
        href="https://portfolio.murkas.net"
        target="_blank"
        rel="noopener noreferrer"
        className="h-10 px-4 inline-flex items-center rounded-full text-sm font-medium hover:bg-[var(--accent-soft)]"
        style={{ color: 'var(--md-primary)' }}
      >
        Design by RS
      </a>
    </footer>
  );
}
