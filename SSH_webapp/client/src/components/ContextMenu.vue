<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { RemoteFile } from '../types';

const props = defineProps<{
  x: number;
  y: number;
  file: RemoteFile | null;
  canPaste: boolean;
}>();

const emit = defineEmits<{
  close: [];
  open: [RemoteFile];
  copy: [RemoteFile];
  cut: [RemoteFile];
  paste: [];
  rename: [RemoteFile];
  download: [RemoteFile];
  copyPath: [RemoteFile];
  remove: [RemoteFile];
  newFolder: [];
  upload: [];
}>();

const menu = ref<HTMLElement | null>(null);
const size = ref({ w: 208, h: 320 });

onMounted(() => {
  if (menu.value) {
    size.value = { w: menu.value.offsetWidth, h: menu.value.offsetHeight };
  }
  // Capture, so that a right-click elsewhere closes this menu *before* the row
  // handler opens the next one — otherwise the two would race and cancel out.
  window.addEventListener('click', onOutside, true);
  window.addEventListener('contextmenu', onOutside, true);
  window.addEventListener('keydown', onKey);
});

onUnmounted(() => {
  window.removeEventListener('click', onOutside, true);
  window.removeEventListener('contextmenu', onOutside, true);
  window.removeEventListener('keydown', onKey);
});

function close() {
  emit('close');
}

/** Clicks inside the menu are handled by the items themselves, which close it. */
function onOutside(event: MouseEvent) {
  if (menu.value?.contains(event.target as Node)) return;
  close();
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') close();
}

// Keep the menu inside the viewport when opened near an edge.
const position = computed(() => ({
  left: `${Math.min(props.x, window.innerWidth - size.value.w - 8)}px`,
  top: `${Math.min(props.y, window.innerHeight - size.value.h - 8)}px`,
}));

const isFile = computed(() => props.file && !props.file.isDirectory);
</script>

<template>
  <div
    ref="menu"
    class="fixed z-50 w-52 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 py-1 text-sm shadow-2xl"
    :style="position"
    @click.stop
    @contextmenu.prevent.stop
  >
    <template v-if="file">
      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('open', file); close()"
      >
        <v-icon :name="file.isDirectory ? 'fa-folder-open' : 'fa-file-alt'" scale="0.8" />
        {{ file.isDirectory ? 'Open' : 'View' }}
      </button>

      <div class="my-1 border-t border-slate-800" />

      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('copy', file); close()"
      >
        <v-icon name="fa-copy" scale="0.8" /> Copy
      </button>
      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('cut', file); close()"
      >
        <v-icon name="fa-cut" scale="0.8" /> Cut
      </button>
      <button
        :disabled="!canPaste"
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        @click="emit('paste'); close()"
      >
        <v-icon name="fa-paste" scale="0.8" /> Paste
      </button>

      <div class="my-1 border-t border-slate-800" />

      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('rename', file); close()"
      >
        <v-icon name="fa-edit" scale="0.8" /> Rename
      </button>
      <button
        v-if="isFile"
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('download', file); close()"
      >
        <v-icon name="fa-download" scale="0.8" /> Download
      </button>
      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('copyPath', file); close()"
      >
        <v-icon name="fa-clipboard" scale="0.8" /> Copy path
      </button>

      <div class="my-1 border-t border-slate-800" />

      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-red-400 hover:bg-red-950/50"
        @click="emit('remove', file); close()"
      >
        <v-icon name="fa-trash-alt" scale="0.8" /> Delete
      </button>
    </template>

    <template v-else>
      <button
        :disabled="!canPaste"
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        @click="emit('paste'); close()"
      >
        <v-icon name="fa-paste" scale="0.8" /> Paste
      </button>
      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('newFolder'); close()"
      >
        <v-icon name="fa-plus" scale="0.8" /> New folder
      </button>
      <button
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        @click="emit('upload'); close()"
      >
        <v-icon name="fa-upload" scale="0.8" /> Upload files
      </button>
    </template>
  </div>
</template>
