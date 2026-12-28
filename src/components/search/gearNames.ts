/** Короткие имена техники для карточек. В фильтры и запросы уходит исходная строка из EXIF. */
export function cameraLabel(raw: string): string {
  return raw
    .replace(/^NIKON CORPORATION\s+/i, '')
    .replace(/^NIKON\b/, 'Nikon')
    .replace(/^SONY\b/, 'Sony')
    .replace(/\bILCE-(\d)/, 'α$1')
    .trim();
}

export function lensLabel(raw: string): string {
  // Sigma не пишет себя в EXIF: её узнаём по линейке Art, Contemporary, Sports и по старому 120-400
  const sigma = /\|\s*(Art|Contemporary|Sports)\b/i.test(raw) || /^120(\.0)?-400(\.0)?\s*mm$/i.test(raw.trim());
  const name = raw
    .replace(/(\d)\.0(?=\D|$)/g, '$1')
    .replace(/\s*\|\s*(\w+)(\s+\d+)?/, ' $1')
    .replace(/^NIKKOR\b/, 'Nikkor')
    .replace(/^EF(?=\d)/, 'Canon ')
    .replace(/\s*mm\s+f\/?\s*/i, '/')
    .replace(/\s+(DG|DN|HSM|USM|STM|OS|S)\b/g, '')
    .replace(/\s*mm$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return sigma && !/^sigma\b/i.test(name) ? `Sigma ${name}` : name;
}
