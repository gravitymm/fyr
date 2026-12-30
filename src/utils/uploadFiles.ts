const ARCHIVE_EXT_RE = /\.(zip|7z|rar|tar|tgz|tar\.gz|gz)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif|heic|heif)$/i;

export function isArchiveFile(file: File): boolean {
  return ARCHIVE_EXT_RE.test(file.name);
}

export function isUploadableImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
}

export function isExternalOsFileDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types || []);
  if (!types.includes('Files')) return false;
  if (types.includes('text/uri-list') || types.includes('text/html')) return false;
  return true;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitFileSystemEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readEntryFiles(entry: WebkitFileSystemEntry): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise<File[]>((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const out: File[] = [];
    while (true) {
      const batch = await new Promise<WebkitFileSystemEntry[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });
      if (batch.length === 0) break;
      for (const child of batch) {
        const nested = await readEntryFiles(child);
        for (const f of nested) out.push(f);
      }
    }
    return out;
  }
  return [];
}

export async function extractDroppedFiles(dataTransfer: DataTransfer | null): Promise<File[]> {
  if (!dataTransfer) return [];
  const fallbackFiles = Array.from(dataTransfer.files || []);
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries: WebkitFileSystemEntry[] = [];
  for (const item of items) {
    const withEntry = item as DataTransferItem & { webkitGetAsEntry?: () => WebkitFileSystemEntry | null };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }
  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const collected: File[] = [];
    for (const entry of entries) {
      const list = await readEntryFiles(entry);
      for (const f of list) collected.push(f);
    }
    if (collected.length > 0) return collected;
  }
  return fallbackFiles;
}

export interface UploadStartPayload {
  files: File[];
  albumId: string | null;
  place: string;
  title: string;
  isPrivate: boolean;
  isFavorite: boolean;
  lat: number | null;
  lng: number | null;
  concurrency: number;
}

export const CONCURRENCY_STORAGE_KEY = 'fyr_upload_concurrency';

export function readSavedConcurrency(): number {
  try {
    const raw = Number(window.localStorage.getItem(CONCURRENCY_STORAGE_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= 8) return raw;
  } catch {
    // ignore
  }
  return 4;
}
