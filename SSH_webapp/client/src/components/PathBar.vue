<script setup lang="ts">
import { computed } from 'vue';
import { cdCommand } from '../files';

const props = defineProps<{ path: string }>();
const emit = defineEmits<{ navigate: [string]; copyCd: [] }>();

/** "/var/log" -> [{label:'/', path:'/'}, {label:'var', path:'/var'}, …] */
const crumbs = computed(() => {
  const parts = props.path.split('/').filter(Boolean);
  const items = [{ label: '/', path: '/' }];
  let current = '';
  for (const part of parts) {
    current += `/${part}`;
    items.push({ label: part, path: current });
  }
  return items;
});

const command = computed(() => cdCommand(props.path));
</script>

<template>
  <div class="flex items-center gap-2 border-b border-slate-800 bg-slate-900/50 px-3 py-2">
    <div class="flex min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap">
      <template v-for="(crumb, index) in crumbs" :key="crumb.path">
        <v-icon
          v-if="index > 0"
          name="fa-chevron-right"
          scale="0.5"
          class="mx-0.5 shrink-0 text-slate-600"
        />
        <button
          class="shrink-0 rounded px-1.5 py-1 text-sm transition hover:bg-slate-800"
          :class="
            index === crumbs.length - 1 ? 'font-medium text-emerald-400' : 'text-slate-400'
          "
          @click="emit('navigate', crumb.path)"
        >
          <v-icon v-if="index === 0" name="fa-folder-open" scale="0.8" />
          <span v-else>{{ crumb.label }}</span>
        </button>
      </template>
    </div>

    <button
      :title="`Copy “${command}” to clipboard`"
      class="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-emerald-600 hover:text-emerald-400"
      @click="emit('copyCd')"
    >
      <v-icon name="fa-clipboard" scale="0.8" />
      <span class="hidden sm:inline">Copy cd</span>
    </button>
  </div>
</template>
