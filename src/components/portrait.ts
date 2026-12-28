/**
 * Вырезка персонажа 256px → крупный портрет по той же рамке.
 * m — 512px, для кружков примерно 85–200px; l — 1080px, для крупных.
 * Мелкие значки оставляем на вырезке. Другие адреса не трогаем.
 */
export function portraitUrl(url: string, size: 'm' | 'l' = 'm'): string {
  if (!url.startsWith('/api/media/crops/')) return url;
  const [path] = url.split('?');
  return `${path.replace('/crops/', '/portraits/')}?size=${size}`;
}
