export interface RemoteFile {
  name: string;
  path: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  mtime: number;
  mode: number;
}

export interface Listing {
  path: string;
  parent: string | null;
  files: RemoteFile[];
}

export interface Session {
  sessionId: string;
  host: string;
  port: number;
  username: string;
  home: string;
}

export interface Credentials {
  host: string;
  port: number;
  username: string;
  password: string;
}

export interface TextContent {
  path: string;
  content: string;
  truncated: boolean;
  size: number;
  binary: boolean;
}

export type FileApp = 'editor' | 'image' | 'download';

export type ViewMode = 'list' | 'grid';

/** Operations we can reverse. Deleting shells out to `rm -rf`, so it is absent here. */
export type UndoEntry =
  | { type: 'rename'; from: string; to: string }
  | { type: 'move'; moves: { from: string; to: string }[] }
  | { type: 'copy'; created: string[] }
  | { type: 'mkdir'; path: string };

export type ClipboardMode = 'copy' | 'cut';

export interface Clipboard {
  mode: ClipboardMode;
  files: RemoteFile[];
}

export interface Toast {
  id: number;
  kind: 'ok' | 'error';
  message: string;
}
