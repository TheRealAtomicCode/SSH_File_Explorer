<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import * as api from './api';
import type { UploadItem } from './api';
import ConnectPanel from './components/ConnectPanel.vue';
import ContextMenu from './components/ContextMenu.vue';
import FileList from './components/FileList.vue';
import ImageViewer from './components/ImageViewer.vue';
import PathBar from './components/PathBar.vue';
import PromptDialog from './components/PromptDialog.vue';
import ShortcutHelp from './components/ShortcutHelp.vue';
import TextEditor from './components/TextEditor.vue';
import UploadPanel from './components/UploadPanel.vue';
import { itemsFromDrop } from './dnd';
import { appFor, cdCommand, copyToClipboard, normalizePathInput, typeKey, typeLabel } from './files';
import * as prefs from './prefs';
import type {
  Clipboard,
  Credentials,
  FileApp,
  Listing,
  RemoteFile,
  Session,
  Toast,
  UndoEntry,
  ViewMode,
} from './types';

const session = ref<Session | null>(null);
const connecting = ref(false);
const connectError = ref('');

const cwd = ref('/');
const parent = ref<string | null>(null);
const files = ref<RemoteFile[]>([]);
const loading = ref(false);

const selectedPaths = ref<Set<string>>(new Set());
const anchor = ref(-1);

const clipboard = ref<Clipboard | null>(null);
const undoStack = ref<UndoEntry[]>([]);

const editorFile = ref<RemoteFile | null>(null);
const imageFile = ref<RemoteFile | null>(null);
const menu = ref<{ x: number; y: number; file: RemoteFile | null } | null>(null);
const helpOpen = ref(false);
const prompt = ref<{
  title: string;
  label: string;
  initial: string;
  confirmText: string;
  action: (value: string) => Promise<void>;
} | null>(null);

const uploadOpen = ref(false);
const uploadDest = ref('/');
const uploading = ref(false);
const progress = ref(0);
const dragging = ref(false);

const pathBar = ref<{ startEdit: () => void } | null>(null);
const view = ref<ViewMode>(prefs.viewMode());
const isFullscreen = ref(false);
const toasts = ref<Toast[]>([]);
let toastId = 0;
let dragDepth = 0;

const join = (dir: string, name: string) => `${dir === '/' ? '' : dir}/${name}`;
const dirname = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';
const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const selectedFiles = computed(() => files.value.filter((f) => selectedPaths.value.has(f.path)));
const onlySelected = computed(() =>
  selectedFiles.value.length === 1 ? selectedFiles.value[0] : null,
);
const cutPaths = computed(() =>
  clipboard.value?.mode === 'cut' ? clipboard.value.files.map((f) => f.path) : [],
);
/** While any of these are up, the browser's own keys take over. */
const modalOpen = computed(() =>
  Boolean(editorFile.value || imageFile.value || prompt.value || uploadOpen.value || helpOpen.value),
);

function notify(message: string, kind: Toast['kind'] = 'ok') {
  const toast = { id: toastId++, kind, message };
  toasts.value.push(toast);
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== toast.id);
  }, 4000);
}

function fail(err: unknown) {
  const message = (err as Error).message;
  notify(message, 'error');
  if (message.includes('Not connected')) session.value = null;
}

/** Every remote call funnels through here so failures surface as one toast. */
async function run(action: () => Promise<void>, success?: string) {
  try {
    await action();
    if (success) notify(success);
  } catch (err) {
    fail(err);
  }
}

function applyListing(listing: Listing) {
  cwd.value = listing.path;
  parent.value = listing.parent;
  files.value = listing.files;
  selectedPaths.value = new Set();
  anchor.value = -1;
}

async function load(path: string) {
  loading.value = true;
  try {
    applyListing(await api.list(path));
  } catch (err) {
    fail(err);
  } finally {
    loading.value = false;
  }
}

/** The path box. Accepts a pasted `cd '…'` line or a `~` path, and if the path
 *  turns out to be a file, opens the folder holding it with the file selected. */
async function goToPath(raw: string) {
  const home = session.value?.home ?? '/';
  const target = normalizePathInput(raw, home);
  if (target === cwd.value) return;

  loading.value = true;
  try {
    applyListing(await api.list(target));
  } catch (err) {
    const dir = dirname(target);
    const name = basename(target);
    const listing = dir === target ? null : await api.list(dir).catch(() => null);
    const hit = listing?.files.find((f) => f.name === name);

    // Only move if the file is really there — a typo must not silently land the
    // user in the parent directory of a path that does not exist.
    if (listing && hit) {
      applyListing(listing);
      selectedPaths.value = new Set([hit.path]);
      anchor.value = files.value.indexOf(hit);
      notify(`Selected ${hit.name}`);
    } else {
      fail(err);
    }
  } finally {
    loading.value = false;
  }
}

// Uploads follow you around, defaulting to an `uploads` folder in the current
// directory. `immediate` matters: when the home directory is `/`, cwd never
// changes from its initial value and the destination would otherwise stay unset.
watch(
  cwd,
  (path) => {
    uploadDest.value = join(path, 'uploads');
  },
  { immediate: true },
);

// ---------------------------------------------------------------- selection

function onSelect(file: RemoteFile, event: MouseEvent) {
  const index = files.value.indexOf(file);
  const next = new Set(selectedPaths.value);

  if (event.ctrlKey || event.metaKey) {
    if (next.has(file.path)) next.delete(file.path);
    else next.add(file.path);
    anchor.value = index;
  } else if (event.shiftKey && anchor.value >= 0) {
    const [from, to] = [anchor.value, index].sort((a, b) => a - b);
    next.clear();
    for (const item of files.value.slice(from, to + 1)) next.add(item.path);
  } else {
    next.clear();
    next.add(file.path);
    anchor.value = index;
  }
  selectedPaths.value = next;
}

function selectAll() {
  selectedPaths.value = new Set(files.value.map((f) => f.path));
}

/** Arrow keys walk the listing, optionally extending the selection. */
function step(delta: number, extend: boolean) {
  if (!files.value.length) return;
  const current = onlySelected.value ? files.value.indexOf(onlySelected.value) : anchor.value;
  const index = Math.min(files.value.length - 1, Math.max(0, current + delta));
  const file = files.value[index];
  if (!file) return;

  if (extend) {
    const next = new Set(selectedPaths.value);
    next.add(file.path);
    selectedPaths.value = next;
  } else {
    selectedPaths.value = new Set([file.path]);
    anchor.value = index;
  }
}

// ------------------------------------------------------------------- undo

function pushUndo(entry: UndoEntry) {
  undoStack.value = [...undoStack.value.slice(-19), entry];
}

function undoLabel(entry: UndoEntry): string {
  switch (entry.type) {
    case 'rename':
      return `Renamed back to ${basename(entry.from)}`;
    case 'move':
      return `Moved ${entry.moves.length} item(s) back`;
    case 'copy':
      return `Removed ${entry.created.length} copied item(s)`;
    case 'mkdir':
      return `Removed folder ${basename(entry.path)}`;
  }
}

async function undo() {
  const entry = undoStack.value.at(-1);
  if (!entry) {
    notify('Nothing to undo');
    return;
  }

  try {
    if (entry.type === 'rename') {
      await api.rename(entry.to, basename(entry.from));
    } else if (entry.type === 'copy') {
      // `created` holds only paths the paste brought into being, never one it
      // overwrote, so undoing a copy can't destroy a pre-existing file.
      if (entry.created.length) await api.remove(entry.created);
    } else if (entry.type === 'mkdir') {
      await api.remove([entry.path], false);
    } else {
      const groups = new Map<string, string[]>();
      for (const move of entry.moves) {
        const dir = dirname(move.from);
        groups.set(dir, [...(groups.get(dir) ?? []), move.to]);
      }
      for (const [dir, paths] of groups) await api.paste(paths, dir, 'cut');
    }

    undoStack.value = undoStack.value.slice(0, -1); // only on success
    notify(undoLabel(entry));
    await load(cwd.value);
  } catch (err) {
    fail(err);
  }
}

// ------------------------------------------------------------ file actions

async function onConnect(credentials: Credentials) {
  connecting.value = true;
  connectError.value = '';
  try {
    session.value = await api.connect(credentials);
    await load(session.value.home);
  } catch (err) {
    connectError.value = (err as Error).message;
  } finally {
    connecting.value = false;
  }
}

async function onDisconnect() {
  await api.disconnect();
  session.value = null;
  files.value = [];
  clipboard.value = null;
  undoStack.value = [];
}

function open(file: RemoteFile) {
  if (file.isDirectory) {
    load(file.path);
    return;
  }
  openWith(file, appFor(file));
}

/** `remember` persists the choice for this file type in localStorage. */
function openWith(file: RemoteFile, app: FileApp, remember = false) {
  if (remember) {
    prefs.rememberOpenWith(typeKey(file), app);
    notify(`${typeLabel(file)} files now open in ${APP_NAMES[app]}`);
  }
  imageFile.value = null;
  editorFile.value = null;

  if (app === 'image') imageFile.value = file;
  else if (app === 'editor') editorFile.value = file;
  else download(file);
}

const APP_NAMES: Record<FileApp, string> = {
  editor: 'the text editor',
  image: 'the image viewer',
  download: 'downloads',
};

function download(file: RemoteFile) {
  const link = document.createElement('a');
  link.href = api.fileUrl(file.path);
  link.download = file.name;
  link.click();
}

function askRename(file: RemoteFile) {
  prompt.value = {
    title: 'Rename',
    label: 'New name',
    initial: file.name,
    confirmText: 'Rename',
    action: (name) =>
      run(async () => {
        const to = join(dirname(file.path), name);
        await api.rename(file.path, name);
        pushUndo({ type: 'rename', from: file.path, to });
        await load(cwd.value);
      }, `Renamed to ${name}`),
  };
}

function askNewFolder() {
  prompt.value = {
    title: 'New folder',
    label: 'Folder name',
    initial: 'new-folder',
    confirmText: 'Create',
    action: (name) =>
      run(async () => {
        const path = join(cwd.value, name);
        await api.mkdir(path);
        pushUndo({ type: 'mkdir', path });
        await load(cwd.value);
      }, `Created ${name}`),
  };
}

async function onPromptSubmit(value: string) {
  const action = prompt.value?.action;
  prompt.value = null;
  await action?.(value);
}

function removeSelection() {
  const targets = selectedFiles.value;
  if (!targets.length) return;

  const what = targets.length === 1 ? `“${targets[0].name}”` : `${targets.length} items`;
  if (!confirm(`Delete ${what}?\n\nThis runs rm -rf on the server and cannot be undone.`)) return;

  run(async () => {
    await api.remove(targets.map((f) => f.path));
    await load(cwd.value);
  }, `Deleted ${what}`);
}

function copySelection(mode: 'copy' | 'cut') {
  const targets = selectedFiles.value;
  if (!targets.length) return;
  clipboard.value = { mode, files: [...targets] };
  notify(`${mode === 'cut' ? 'Cut' : 'Copied'} ${targets.length} item(s)`);
}

async function paste() {
  const board = clipboard.value;
  if (!board?.files.length) return;
  const dest = cwd.value;

  await run(async () => {
    // Note which names already exist, so undoing a copy only removes what the
    // paste actually created rather than anything it overwrote.
    const before = await api.list(dest);
    const existing = new Set(before.files.map((f) => f.name));

    await api.paste(
      board.files.map((f) => f.path),
      dest,
      board.mode,
    );

    if (board.mode === 'cut') {
      pushUndo({
        type: 'move',
        moves: board.files.map((f) => ({ from: f.path, to: join(dest, f.name) })),
      });
      clipboard.value = null;
    } else {
      const created = board.files
        .filter((f) => !existing.has(f.name))
        .map((f) => join(dest, f.name));
      pushUndo({ type: 'copy', created });
    }
    await load(dest);
  }, board.mode === 'cut' ? 'Moved' : 'Copied');
}

async function copyCd() {
  await copyToClipboard(cdCommand(cwd.value));
  notify(`Copied “${cdCommand(cwd.value)}”`);
}

async function copyPath(file: RemoteFile) {
  await copyToClipboard(file.path);
  notify('Path copied');
}

/** The path-bar button: the selected paths if there are any, else the folder itself. */
async function copyCurrentPath() {
  const targets = selectedFiles.value;
  if (!targets.length) {
    await copyToClipboard(cwd.value);
    notify(`Copied “${cwd.value}”`);
    return;
  }
  await copyToClipboard(targets.map((f) => f.path).join('\n'));
  notify(
    targets.length === 1 ? `Copied “${targets[0].path}”` : `Copied ${targets.length} paths`,
  );
}

function setView(mode: ViewMode) {
  view.value = mode;
  prefs.setViewMode(mode);
}

// ----------------------------------------------------------------- uploads

async function doUpload(items: UploadItem[]) {
  if (!items.length) return;
  uploading.value = true;
  progress.value = 0;
  const dest = uploadDest.value;
  await run(async () => {
    await api.upload(items, dest, (percent) => (progress.value = percent));
    if (cwd.value === dest || dest.startsWith(cwd.value)) await load(cwd.value);
  }, `Uploaded ${items.length} file${items.length === 1 ? '' : 's'} to ${dest}`);
  uploading.value = false;
  uploadOpen.value = false;
}

// Drag counting: dragleave fires for every child element, so a naive
// boolean flickers the overlay away as the cursor crosses rows.
function onDragEnter(event: DragEvent) {
  if (!session.value || !event.dataTransfer?.types.includes('Files')) return;
  dragDepth++;
  dragging.value = true;
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dragging.value = false;
}

async function onDrop(event: DragEvent) {
  dragDepth = 0;
  dragging.value = false;
  if (!session.value || !event.dataTransfer) return;
  await doUpload(await itemsFromDrop(event.dataTransfer));
}

// -------------------------------------------------------------- fullscreen

async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement);
}

// --------------------------------------------------------------- shortcuts

function onKeydown(event: KeyboardEvent) {
  if (!session.value || modalOpen.value) return;

  // Never steal keys from a field the user is typing into.
  const target = event.target as HTMLElement | null;
  if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) {
    return;
  }

  const ctrl = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (ctrl && key === 'l') {
    event.preventDefault();
    pathBar.value?.startEdit();
  } else if (ctrl && key === 'a') {
    event.preventDefault();
    selectAll();
  } else if (ctrl && key === 'c') {
    event.preventDefault();
    copySelection('copy');
  } else if (ctrl && key === 'x') {
    event.preventDefault();
    copySelection('cut');
  } else if (ctrl && key === 'v') {
    event.preventDefault();
    paste();
  } else if (ctrl && key === 'z') {
    event.preventDefault();
    undo();
  } else if (event.key === 'Delete') {
    event.preventDefault();
    removeSelection();
  } else if (event.key === 'F2') {
    event.preventDefault();
    if (onlySelected.value) askRename(onlySelected.value);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (onlySelected.value) open(onlySelected.value);
  } else if (event.key === 'Escape') {
    if (menu.value) menu.value = null;
    else selectedPaths.value = new Set();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    step(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey);
  } else if (event.key === '?') {
    helpOpen.value = true;
  }
}

onMounted(async () => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  window.addEventListener('keydown', onKeydown);
  const restored = await api.restore();
  if (restored) {
    session.value = restored;
    await load(restored.home);
  }
});

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div
    class="flex h-full flex-col bg-slate-950"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <ConnectPanel
      v-if="!session"
      :connecting="connecting"
      :error="connectError"
      @connect="onConnect"
    />

    <template v-else>
      <header
        class="flex shrink-0 items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5"
      >
        <v-icon name="fa-server" class="text-emerald-400" />
        <div class="min-w-0">
          <p class="truncate text-sm font-medium text-white">
            {{ session.username }}@{{ session.host }}
          </p>
          <p class="text-xs text-slate-500">Port {{ session.port }}</p>
        </div>

        <span class="ml-2 flex items-center gap-1.5 text-xs text-emerald-400">
          <span class="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Connected
        </span>

        <div class="flex-1" />

        <div class="mr-1 flex items-center rounded-md border border-slate-700 p-0.5">
          <button
            title="List view"
            class="rounded p-1.5 transition"
            :class="view === 'list' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'"
            @click="setView('list')"
          >
            <v-icon name="fa-list-ul" scale="0.8" />
          </button>
          <button
            title="Grid view"
            class="rounded p-1.5 transition"
            :class="view === 'grid' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'"
            @click="setView('grid')"
          >
            <v-icon name="fa-th" scale="0.8" />
          </button>
        </div>

        <button
          class="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-500"
          @click="uploadOpen = true"
        >
          <v-icon name="fa-upload" scale="0.8" /> Upload
        </button>
        <button
          title="New folder"
          class="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          @click="askNewFolder"
        >
          <v-icon name="fa-plus" scale="0.9" />
        </button>
        <button
          title="Refresh"
          class="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          @click="load(cwd)"
        >
          <v-icon name="fa-sync-alt" scale="0.9" />
        </button>
        <button
          title="Keyboard shortcuts (?)"
          class="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          @click="helpOpen = true"
        >
          <v-icon name="fa-keyboard" scale="0.9" />
        </button>
        <button
          :title="isFullscreen ? 'Exit full screen' : 'Full screen'"
          class="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          @click="toggleFullscreen"
        >
          <v-icon :name="isFullscreen ? 'fa-compress' : 'fa-expand'" scale="0.9" />
        </button>
        <button
          title="Disconnect"
          class="rounded-md p-2 text-slate-400 transition hover:bg-red-950 hover:text-red-400"
          @click="onDisconnect"
        >
          <v-icon name="fa-sign-out-alt" scale="0.9" />
        </button>
      </header>

      <div
        class="flex shrink-0 items-center gap-1 border-b border-slate-800 bg-slate-900/50 px-2 py-1.5"
      >
        <button
          :disabled="!parent"
          title="Up one level"
          class="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          @click="parent && load(parent)"
        >
          <v-icon name="fa-level-up-alt" scale="0.85" />
        </button>
        <button
          title="Home"
          class="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          @click="load(session.home)"
        >
          <v-icon name="fa-home" scale="0.85" />
        </button>
        <button
          :disabled="!undoStack.length"
          title="Undo (Ctrl+Z)"
          class="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          @click="undo"
        >
          <v-icon name="fa-undo" scale="0.85" />
        </button>

        <button
          v-if="clipboard"
          class="ml-1 flex items-center gap-1.5 rounded-md border border-emerald-700/50 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-400 transition hover:bg-emerald-500/20"
          @click="paste"
        >
          <v-icon name="fa-paste" scale="0.75" />
          Paste {{ clipboard.files.length }} item{{ clipboard.files.length === 1 ? '' : 's' }}
          ({{ clipboard.mode }})
        </button>

        <span v-if="selectedPaths.size" class="ml-2 text-xs text-emerald-400">
          {{ selectedPaths.size }} selected
        </span>

        <span class="ml-auto pr-2 text-xs text-slate-600">
          {{ files.length }} item{{ files.length === 1 ? '' : 's' }}
        </span>
      </div>

      <PathBar
        ref="pathBar"
        :path="cwd"
        :selection-count="selectedPaths.size"
        @navigate="load"
        @go="goToPath"
        @copy-cd="copyCd"
        @copy-path="copyCurrentPath"
      />

      <div
        class="flex min-h-0 flex-1 flex-col"
        @contextmenu.prevent="menu = { x: $event.clientX, y: $event.clientY, file: null }"
      >
        <FileList
          :files="files"
          :loading="loading"
          :selected="selectedPaths"
          :cut-paths="cutPaths"
          :view="view"
          @select="onSelect"
          @open="open"
          @menu="
            (event, file) => {
              if (!selectedPaths.has(file.path)) {
                selectedPaths = new Set([file.path]);
                anchor = files.indexOf(file);
              }
              menu = { x: event.clientX, y: event.clientY, file };
            }
          "
        />
      </div>
    </template>

    <ContextMenu
      v-if="menu"
      :x="menu.x"
      :y="menu.y"
      :file="menu.file"
      :count="selectedPaths.size"
      :can-paste="Boolean(clipboard)"
      @close="menu = null"
      @open="open"
      @open-with="(file, app) => openWith(file, app, true)"
      @copy="copySelection('copy')"
      @cut="copySelection('cut')"
      @paste="paste"
      @rename="askRename"
      @download="download"
      @copy-path="copyPath"
      @remove="removeSelection"
      @new-folder="askNewFolder"
      @upload="uploadOpen = true"
    />

    <TextEditor
      v-if="editorFile"
      :file="editorFile"
      @close="editorFile = null"
      @saved="
        notify(`Saved ${editorFile?.name}`);
        load(cwd);
      "
      @download="download"
    />

    <ImageViewer
      v-if="imageFile"
      :file="imageFile"
      @close="imageFile = null"
      @download="download"
      @open-as-text="(file) => openWith(file, 'editor')"
    />

    <PromptDialog
      v-if="prompt"
      :title="prompt.title"
      :label="prompt.label"
      :initial="prompt.initial"
      :confirm-text="prompt.confirmText"
      @submit="onPromptSubmit"
      @close="prompt = null"
    />

    <UploadPanel
      v-if="uploadOpen"
      v-model:dest="uploadDest"
      :busy="uploading"
      :progress="progress"
      @close="uploadOpen = false"
      @upload="doUpload"
    />

    <ShortcutHelp v-if="helpOpen" @close="helpOpen = false" />

    <!-- Drop anywhere, not just inside the upload dialog. -->
    <div
      v-if="dragging"
      class="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-emerald-500/10 backdrop-blur-sm"
    >
      <div
        class="rounded-2xl border-2 border-dashed border-emerald-400 bg-slate-900/90 px-10 py-8 text-center"
      >
        <v-icon name="fa-cloud-upload-alt" scale="2.5" class="text-emerald-400" />
        <p class="mt-3 text-base font-semibold text-white">Drop to upload</p>
        <p class="mt-1 font-mono text-xs text-slate-400">{{ uploadDest }}</p>
      </div>
    </div>

    <div
      v-if="uploading && !uploadOpen"
      class="fixed bottom-4 left-1/2 z-40 w-80 -translate-x-1/2 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl"
    >
      <div class="mb-1.5 flex justify-between text-xs text-slate-400">
        <span>Uploading…</span>
        <span class="tabular-nums">{{ progress }}%</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all duration-200"
          :style="{ width: `${progress}%` }"
        />
      </div>
    </div>

    <!-- Bottom-right: the header's buttons live in the top-right corner. -->
    <div class="pointer-events-none fixed right-4 bottom-4 z-50 space-y-2">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="flex max-w-sm items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm shadow-xl"
        :class="
          toast.kind === 'ok'
            ? 'border-emerald-800 bg-emerald-950 text-emerald-200'
            : 'border-red-900 bg-red-950 text-red-200'
        "
      >
        <v-icon
          :name="toast.kind === 'ok' ? 'fa-check' : 'fa-exclamation-triangle'"
          scale="0.8"
          class="mt-0.5 shrink-0"
        />
        <span>{{ toast.message }}</span>
      </div>
    </div>
  </div>
</template>
