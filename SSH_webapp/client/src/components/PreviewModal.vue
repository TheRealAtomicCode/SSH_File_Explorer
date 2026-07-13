<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import * as api from '../api';
import { formatSize, isImage } from '../files';
import type { RemoteFile } from '../types';

const props = defineProps<{ file: RemoteFile }>();
const emit = defineEmits<{ close: []; download: [RemoteFile] }>();

const loading = ref(true);
const error = ref('');
const text = ref('');
const truncated = ref(false);
const image = isImage(props.file);
const src = api.fileUrl(props.file.path, true);

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  if (image) return; // <img> loads it directly
  try {
    const result = await api.readText(props.file.path);
    text.value = result.content;
    truncated.value = result.truncated;
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    loading.value = false;
  }
});

onUnmounted(() => window.removeEventListener('keydown', onKey));

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close');
}
</script>

<template>
  <div
    class="fixed inset-0 z-40 flex flex-col bg-slate-950/90 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <header
      class="flex shrink-0 items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5"
    >
      <v-icon
        :name="image ? 'fa-file-image' : 'fa-file-alt'"
        :class="image ? 'text-purple-400' : 'text-emerald-400'"
      />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium text-white">{{ file.name }}</p>
        <p class="truncate font-mono text-xs text-slate-500">{{ file.path }}</p>
      </div>
      <span class="hidden text-xs text-slate-500 sm:block">{{ formatSize(file.size) }}</span>
      <button
        class="flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-emerald-600 hover:text-emerald-400"
        @click="emit('download', file)"
      >
        <v-icon name="fa-download" scale="0.8" /> Download
      </button>
      <button
        class="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        title="Close (Esc)"
        @click="emit('close')"
      >
        <v-icon name="fa-times" scale="0.9" />
      </button>
    </header>

    <div class="flex flex-1 overflow-auto p-4" @click.self="emit('close')">
      <div v-if="loading && !image" class="m-auto">
        <v-icon name="fa-spinner" class="animate-spin text-emerald-400" scale="1.6" />
      </div>

      <p
        v-else-if="error"
        class="m-auto rounded-lg border border-red-900/50 bg-red-950/50 px-4 py-3 text-sm text-red-300"
      >
        {{ error }}
      </p>

      <img
        v-else-if="image"
        :src="src"
        :alt="file.name"
        class="m-auto max-h-full max-w-full rounded-lg object-contain shadow-2xl"
        @error="error = 'Could not load this image.'"
      />

      <div v-else class="w-full">
        <p
          v-if="truncated"
          class="mb-2 rounded border border-amber-900/50 bg-amber-950/40 px-3 py-1.5 text-xs text-amber-300"
        >
          Showing the first 2 MB of this file.
        </p>
        <pre
          class="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-4 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-slate-300"
          >{{ text }}</pre
        >
      </div>
    </div>
  </div>
</template>
