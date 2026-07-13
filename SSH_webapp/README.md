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
| View an image or text file | Double-click |
| Copy / cut / paste / rename / download / delete | Right-click a file |
| Copy the `cd` command for the current folder | **Copy cd** button in the path bar |
| Upload | **Upload** button, or drag files/folders anywhere onto the window |
| Full screen | Expand button in the header |

Uploads default to an `uploads` directory inside the folder you are viewing; the
destination is editable in the upload dialog, and dropped folders keep their structure.

## Notes

- Credentials are used only to open the SSH session and are never written to disk. The
  browser holds an opaque session id (in `sessionStorage`); the SSH connection lives in
  the backend and is dropped after 30 minutes idle.
- The backend runs shell commands (`cp`, `mv`, `rm`, `mkdir`) on the remote host for
  copy/move/delete, so it expects a POSIX server.
- Text preview is capped at the first 2 MB of a file.

## Production build

```bash
npm run build                 # compiles the backend to dist/
npm run build --prefix client # typechecks and bundles the UI to client/dist/
npm start                     # serves the API from dist/
```
