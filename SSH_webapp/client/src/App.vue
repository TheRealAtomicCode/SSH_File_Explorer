<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import * as api from './api';
import type { UploadItem } from './api';
import ConnectPanel from './components/ConnectPanel.vue';
import ContextMenu from './components/ContextMenu.vue';
import FileList from './components/FileList.vue';
import PathBar from './components/PathBar.vue';
import PreviewModal from './components/PreviewModal.vue';
import PromptDialog from './components/PromptDialog.vue';
import UploadPanel from './components/UploadPanel.vue';
import { itemsFromDrop } from './dnd';
import { cdCommand, copyToClipboard, isImage, isText } from './files';
import type { Clipboard, Credentials, RemoteFile, Session, Toast } from './types';

const session = ref<Session | null>(null);
const connecting = ref(false);
const connectError = ref('');

const cwd = ref('/');
const parent = ref<string | null>(null);
const files = ref<RemoteFile[]>([]);
const loading = ref(false);
const selected = ref<RemoteFile | null>(null);

const clipboard = ref<Clipboard | null>(null);
const preview = ref<RemoteFile | null>(null);
const menu = ref<{ x: number; y: number; file: RemoteFile | null } | null>(null);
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

const isFullscreen = ref(false);
const toasts = ref<Toast[]>([]);
let toastId = 0;
let dragDepth = 0;

const cutPaths = computed(() =>
  clipboard.value?.mode === 'cut' ? clipboard.value.files.map((f) => f.path) : [],
);

const join = (dir: string, name: string) => `${dir === '/' ? '' : dir}/${name}`;

function notify(message: string, kind: Toast['kind'] = 'ok') {
  const toast = { id: toastId++, kind, message };
  toasts.value.push(toast);
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== toast.id);
  }, 4000);
}

/** Every remote call funnels through here so failures surface as one toast. */
async function run(action: () => Promise<void>, success?: string) {
  try {
    await action();
    if (success) notify(success);
  } catch (err) {
    const message = (err as Error).message;
    notify(message, 'error');
    if (message.includes('Not connected')) session.value = null;
  }
}

async function load(path: string) {
  loading.value = true;
  try {
    const listing = await api.list(path);
    cwd.value = listing.path;
    parent.value = listing.parent;
    files.value = listing.files;
    selected.value = null;
  } catch (err) {
    const message = (err as Error).message;
    notify(message, 'error');
    if (message.includes('Not connected')) session.value = null;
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
}

function open(file: RemoteFile) {
  if (file.isDirectory) return load(file.path);
  if (isImage(file) || isText(file)) {
    preview.value = file;
    return;
  }
  download(file);
}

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
        await api.rename(file.path, name);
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
        await api.mkdir(join(cwd.value, name));
        await load(cwd.value);
      }, `Created ${name}`),
  };
}

async function onPromptSubmit(value: string) {
  const action = prompt.value?.action;
  prompt.value = null;
  await action?.(value);
}

function remove(file: RemoteFile) {
  if (!confirm(`Delete “${file.name}”? This cannot be undone.`)) return;
  run(async () => {
    await api.remove([file.path]);
    await load(cwd.value);
  }, `Deleted ${file.name}`);
}

function paste() {
  const board = clipboard.value;
  if (!board) return;
  run(async () => {
    await api.paste(
      board.files.map((f) => f.path),
      cwd.value,
      board.mode,
    );
    if (board.mode === 'cut') clipboard.value = null;
    await load(cwd.value);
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

async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement);
}

onMounted(async () => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  const restored = await api.restore();
  if (restored) {
    session.value = restored;
    await load(restored.home);
  }
});

onUnmounted(() => document.removeEventListener('fullscreenchange', onFullscreenChange));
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

      <div class="flex shrink-0 items-center gap-1 border-b border-slate-800 bg-slate-900/50 px-2 py-1.5">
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
          v-if="clipboard"
          class="ml-1 flex items-center gap-1.5 rounded-md border border-emerald-700/50 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-400 transition hover:bg-emerald-500/20"
          @click="paste"
        >
          <v-icon name="fa-paste" scale="0.75" />
          Paste {{ clipboard.files.length }} item{{ clipboard.files.length === 1 ? '' : 's' }}
          ({{ clipboard.mode }})
        </button>
        <span class="ml-auto pr-2 text-xs text-slate-600">
          {{ files.length }} item{{ files.length === 1 ? '' : 's' }}
        </span>
      </div>

      <PathBar :path="cwd" @navigate="load" @copy-cd="copyCd" />

      <div
        class="flex min-h-0 flex-1 flex-col"
        @contextmenu.prevent="menu = { x: $event.clientX, y: $event.clientY, file: null }"
      >
        <FileList
          :files="files"
          :loading="loading"
          :selected="selected"
          :cut-paths="cutPaths"
          @select="selected = $event"
          @open="open"
          @menu="
            (event, file) => {
              selected = file;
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
      :can-paste="Boolean(clipboard)"
      @close="menu = null"
      @open="open"
      @copy="clipboard = { mode: 'copy', files: [$event] }"
      @cut="clipboard = { mode: 'cut', files: [$event] }"
      @paste="paste"
      @rename="askRename"
      @download="download"
      @copy-path="copyPath"
      @remove="remove"
      @new-folder="askNewFolder"
      @upload="uploadOpen = true"
    />

    <PreviewModal
      v-if="preview"
      :file="preview"
      @close="preview = null"
      @download="download"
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
