<script setup lang="ts">
import { ref } from 'vue';
import type { Credentials } from '../types';

defineProps<{ connecting: boolean; error: string }>();
const emit = defineEmits<{ connect: [Credentials] }>();

const host = ref('');
const port = ref(22);
const username = ref('root');
const password = ref('');

function submit() {
  emit('connect', {
    host: host.value.trim(),
    port: Number(port.value) || 22,
    username: username.value.trim(),
    password: password.value,
  });
}
</script>

<template>
  <div class="flex min-h-full items-center justify-center p-6">
    <div class="w-full max-w-md">
      <div class="mb-8 text-center">
        <div
          class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-500/30"
        >
          <v-icon name="fa-server" scale="1.4" class="text-emerald-400" />
        </div>
        <h1 class="text-2xl font-semibold text-white">SSH File Browser</h1>
        <p class="mt-1 text-sm text-slate-400">Connect to a server to browse its files.</p>
      </div>

      <form
        class="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl"
        @submit.prevent="submit"
      >
        <div class="grid grid-cols-3 gap-3">
          <div class="col-span-2">
            <label class="mb-1.5 block text-xs font-medium text-slate-400">IP address / host</label>
            <div class="relative">
              <v-icon
                name="fa-network-wired"
                scale="0.8"
                class="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
              />
              <input
                v-model="host"
                required
                placeholder="192.168.1.10"
                autocomplete="off"
                class="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label class="mb-1.5 block text-xs font-medium text-slate-400">Port</label>
            <input
              v-model.number="port"
              type="number"
              min="1"
              max="65535"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label class="mb-1.5 block text-xs font-medium text-slate-400">Username</label>
          <div class="relative">
            <v-icon
              name="fa-user"
              scale="0.8"
              class="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
            />
            <input
              v-model="username"
              required
              autocomplete="username"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3 pl-9 text-sm text-slate-100 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label class="mb-1.5 block text-xs font-medium text-slate-400">Password</label>
          <div class="relative">
            <v-icon
              name="fa-lock"
              scale="0.8"
              class="absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
            />
            <input
              v-model="password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="••••••••"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <p
          v-if="error"
          class="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/50 px-3 py-2 text-sm text-red-300"
        >
          <v-icon name="fa-exclamation-triangle" scale="0.8" class="mt-0.5 shrink-0" />
          <span>{{ error }}</span>
        </p>

        <button
          type="submit"
          :disabled="connecting"
          class="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <v-icon v-if="connecting" name="fa-spinner" class="animate-spin" scale="0.9" />
          {{ connecting ? 'Connecting…' : 'Connect' }}
        </button>
      </form>

      <p class="mt-4 text-center text-xs text-slate-600">
        Credentials are used only to open the SSH session and are never stored.
      </p>
    </div>
  </div>
</template>
