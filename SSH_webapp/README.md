# SSH Web File Browser

A web UI for browsing a remote server over SSH: connect with an IP + password, browse
files with icons, preview images and text, rename/copy/move/delete, and drag-and-drop
files or whole folders into an upload directory.

- **Backend** — Node + Express + TypeScript, using `ssh2` for SSH/SFTP (`server/`).
- **Frontend** — Vue 3 + TypeScript + Tailwind CSS v4 + oh-vue-icons (`client/`).

## Running

Install once, at the repo root and in `client/`:

```bash
npm install
npm install --prefix client
```

Then run both halves together:

```bash
npm run dev:all      # API on :3001, web UI on :5173
```

Or in two terminals:

```bash
npm run dev          # backend  -> http://localhost:3001
npm run dev:client   # frontend -> http://localhost:5173
```

Open <http://localhost:5173>. Vite proxies `/api` to the backend, so there is nothing
else to configure.

## Using it

| Action | How |
| --- | --- |
| Connect | Enter IP/host, port, username, password |
| Open a folder | Double-click |
| Edit a text file / view an image | Double-click |
| Copy / cut / paste / rename / download / delete | Right-click, or the shortcuts below |
| Copy the `cd` command for the current folder | **Copy cd** button in the path bar |
| Upload | **Upload** button, or drag files/folders anywhere onto the window |
| Switch list / grid view | Toggle in the header (remembered) |
| Full screen | Expand button in the header |

Uploads default to an `uploads` directory inside the folder you are viewing; the
destination is editable in the upload dialog, and dropped folders keep their structure.

## Keyboard shortcuts

Press `?` in the app for this list.

| Key | Action |
| --- | --- |
| `Click` / `Ctrl+Click` / `Shift+Click` | Select one / toggle one / select a range |
| `Ctrl+A` | Select everything |
| `↑` `↓`, `Shift+↑` `↓` | Move the selection / extend it |
| `Ctrl+C`, `Ctrl+X`, `Ctrl+V` | Copy, cut, paste (whole selection) |
| `Ctrl+Z` | Undo the last change |
| `F2` | Rename |
| `Delete` | Delete the selection |
| `Enter` | Open |
| `Ctrl+S` | Save, in the editor |

**What undo covers.** Rename, move, copy and new-folder are reversible. Delete is not:
it runs `rm -rf` on the server, so it is gone. Undoing a copy only removes entries the
paste actually created, never one it overwrote.

## The text editor

Text files open in a built-in editor (`Ctrl+S` to save). The **Highlight** toggle greys
out comments and colours strings, numbers and keywords; it picks the comment style from
the file (`#` for shell/YAML/Dockerfile, `//` for C-like, `--` for SQL, `<!-- -->` for
markup) and remembers whether you left it on.

Two cases are deliberately read-only, because saving would destroy data:

- **Binary files** — detected by a NUL byte, so a stray `Open with → Text editor` on a
  binary cannot corrupt it.
- **Files over 2 MB** — only the first 2 MB is read, so saving would truncate the rest.

## Open with

Each file type opens in a default app: images in the image viewer, and text, code and the
usual Linux config files (`Dockerfile`, `.bashrc`, `sshd_config`, `fstab`, anything without
an extension — the sort of thing you would reach for `nano` to edit) in the text editor.
Everything else downloads.

Right-click → **Open with** overrides that, and your choice is remembered per file type in
`localStorage`. So you can send `.svg` to the text editor to look at the markup, and it
will keep opening that way.

## Notes

- Credentials are used only to open the SSH session and are never written to disk. The
  browser holds an opaque session id (in `sessionStorage`); the SSH connection lives in
  the backend and is dropped after 30 minutes idle.
- The backend runs shell commands (`cp`, `mv`, `rm`, `mkdir`, `rmdir`) on the remote host
  for copy/move/delete, so it expects a POSIX server.
- Downloads are served with an explicit `Content-Type`, `X-Content-Type-Options: nosniff`
  and a sandboxing CSP. That matters for SVG: it has to be typed `image/svg+xml` to render
  in the viewer, and the sandbox stops a hostile SVG from the remote host running script on
  the app's origin.

## Production build

```bash
npm run build                 # compiles the backend to dist/
npm run build --prefix client # typechecks and bundles the UI to client/dist/
npm start                     # serves the API from dist/
```
