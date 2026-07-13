import type { Credentials, Listing, Session, TextContent } from './types';

const STORAGE_KEY = 'ssh-session-id';

let sessionId: string | null = sessionStorage.getItem(STORAGE_KEY);

export function getSessionId(): string | null {
  return sessionId;
}

function setSessionId(id: string | null): void {
  sessionId = id;
  if (id) sessionStorage.setItem(STORAGE_KEY, id);
  else sessionStorage.removeItem(STORAGE_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (sessionId) headers.set('x-session-id', sessionId);
  if (init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`/api${path}`, { ...init, headers });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) setSessionId(null);
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload as T;
}

const json = (body: unknown) => JSON.stringify(body);

export async function connect(credentials: Credentials): Promise<Session> {
  const session = await request<Session>('/connect', {
    method: 'POST',
    body: json(credentials),
  });
  setSessionId(session.sessionId);
  return session;
}

/** Revives a session id kept in sessionStorage across a page reload. */
export async function restore(): Promise<Session | null> {
  if (!sessionId) return null;
  try {
    return await request<Session>('/session');
  } catch {
    return null;
  }
}

export async function disconnect(): Promise<void> {
  try {
    await request('/disconnect', { method: 'POST' });
  } finally {
    setSessionId(null);
  }
}

export function list(path: string): Promise<Listing> {
  return request<Listing>(`/list?path=${encodeURIComponent(path)}`);
}

export function rename(path: string, newName: string): Promise<{ path: string }> {
  return request('/rename', { method: 'POST', body: json({ path, newName }) });
}

export function mkdir(path: string): Promise<void> {
  return request('/mkdir', { method: 'POST', body: json({ path }) });
}

/** `recursive: false` maps to rmdir, which refuses to delete a non-empty directory. */
export function remove(paths: string[], recursive = true): Promise<void> {
  return request('/delete', { method: 'POST', body: json({ paths, recursive }) });
}

export function saveText(path: string, content: string): Promise<{ size: number }> {
  return request('/save', { method: 'POST', body: json({ path, content }) });
}

export function paste(sources: string[], dest: string, mode: 'copy' | 'cut'): Promise<void> {
  return request('/paste', { method: 'POST', body: json({ sources, dest, mode }) });
}

export function readText(path: string): Promise<TextContent> {
  return request<TextContent>(`/text?path=${encodeURIComponent(path)}`);
}

/** Direct URL for <img> and download links, which cannot send custom headers. */
export function fileUrl(path: string, inline = false): string {
  const params = new URLSearchParams({ path, sid: sessionId ?? '' });
  if (inline) params.set('inline', '1');
  return `/api/download?${params.toString()}`;
}

export interface UploadItem {
  file: File;
  relPath: string;
}

export function upload(
  items: UploadItem[],
  dest: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  // XHR rather than fetch: it is the only way to observe upload progress.
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('dest', dest);
    form.append('relPaths', JSON.stringify(items.map((item) => item.relPath)));
    for (const item of items) form.append('files', item.file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    if (sessionId) xhr.setRequestHeader('x-session-id', sessionId);

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = `Upload failed (${xhr.status})`;
      try {
        message = JSON.parse(xhr.responseText).error || message;
      } catch {
        /* keep the default message */
      }
      reject(new Error(message));
    });
    xhr.addEventListener('error', () => reject(new Error('Upload failed')));
    xhr.send(form);
  });
}
