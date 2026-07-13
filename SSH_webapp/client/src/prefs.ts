import type { FileApp, ViewMode } from './types';

const OPEN_WITH = 'ssh-fb.openWith';
const VIEW = 'ssh-fb.view';
const HIGHLIGHT = 'ssh-fb.highlight';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private-mode browsers can refuse to store; preferences are optional.
  }
}

/** Remembered choice of app per file type, e.g. { svg: 'editor', png: 'image' }. */
export function openWithMap(): Record<string, FileApp> {
  return read<Record<string, FileApp>>(OPEN_WITH, {});
}

export function rememberOpenWith(typeKey: string, app: FileApp): void {
  write(OPEN_WITH, { ...openWithMap(), [typeKey]: app });
}

export function forgetOpenWith(typeKey: string): void {
  const map = openWithMap();
  delete map[typeKey];
  write(OPEN_WITH, map);
}

export function viewMode(): ViewMode {
  return read<ViewMode>(VIEW, 'list');
}

export function setViewMode(mode: ViewMode): void {
  write(VIEW, mode);
}

export function highlightEnabled(): boolean {
  return read<boolean>(HIGHLIGHT, true);
}

export function setHighlightEnabled(enabled: boolean): void {
  write(HIGHLIGHT, enabled);
}
