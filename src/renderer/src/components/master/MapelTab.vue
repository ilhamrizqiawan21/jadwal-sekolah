<script setup lang="ts">
import { computed, ref } from 'vue'
import { BookOpen, Check, Edit2, Plus, Search, Trash2, X } from 'lucide-vue-next'
import { Mapel } from '@core/types'
import { penugasanMapel } from '@core/mapel'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore } from '../../stores/uiStore'

const store = useScheduleStore()
const uiStore = useUiStore()

const isFormOpen = ref(false)
const isNew = ref(true)
const formError = ref<string | null>(null)
const searchQuery = ref('')
const form = ref<{ id: string; kode: string; nama: string; jp: number | '' }>({ id: '', kode: '', nama: '', jp: '' })

const rows = computed(() => {
  const namaGuru = new Map(store.proyek.master.guru.map((guru) => [guru.id, guru.nama]))
  const q = searchQuery.value.trim().toLowerCase()
  return (store.proyek.master.mapel ?? [])
    .map((mapel) => {
      const penugasan = penugasanMapel(store.proyek.master.penugasan, mapel.nama)
      const guruIds = penugasan.flatMap((item) => (item.guru_ids?.length ? item.guru_ids : [item.guru_id]))
      return {
        mapel,
        guru: Array.from(new Set(guruIds), (id) => namaGuru.get(id) || id).join(', '),
        kode: Array.from(new Set(penugasan.map((item) => item.kode))).join(', ')
      }
    })
    .filter(({ mapel, guru, kode }) => {
      if (!q) return true
      return (
        mapel.nama.toLowerCase().includes(q) ||
        mapel.kode.toLowerCase().includes(q) ||
        guru.toLowerCase().includes(q) ||
        kode.toLowerCase().includes(q)
      )
    })
})

function openForm(mapel?: Mapel): void {
  isNew.value = !mapel
  formError.value = null
  form.value = {
    id: mapel?.id ?? `mapel:${Date.now()}`,
    kode: mapel?.kode ?? '',
    nama: mapel?.nama ?? '',
    jp: mapel?.jp_per_minggu ?? ''
  }
  isFormOpen.value = true
}

function save(): void {
  const { id, kode, nama, jp } = form.value
  formError.value = store.saveMapel({ id, kode, nama, jp_per_minggu: jp === '' ? undefined : jp })
  if (!formError.value) isFormOpen.value = false
}

async function remove(mapel: Mapel): Promise<void> {
  const confirmed = await uiStore.showConfirm(`Hapus ${mapel.nama} dari daftar mata pelajaran?`, {
    title: 'Hapus Mata Pelajaran',
    confirmLabel: 'Ya, Hapus',
    variant: 'danger'
  })
  if (!confirmed) return
  const error = store.deleteMapel(mapel.id)
  if (error) await uiStore.showAlert(error, 'Mata Pelajaran Masih Dipakai', 'warning')
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden p-4">
    <div class="mb-4 flex items-center justify-between rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/60">
      <div>
        <h2 class="text-base font-semibold text-slate-800 dark:text-slate-100">Mata Pelajaran</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Daftar ini menjadi pilihan mapel di Beban Mengajar. Perubahan kode ikut diterapkan ke jadwal.
        </p>
      </div>
      <button
        type="button"
        @click="openForm()"
        class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 shadow-sm"
      >
        <Plus class="h-4 w-4" aria-hidden="true" />
        <span>Tambah Mapel</span>
      </button>
    </div>

    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="relative w-full sm:w-72">
        <Search class="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <label for="mapel-search" class="sr-only">Cari mata pelajaran</label>
        <input
          id="mapel-search"
          v-model="searchQuery"
          type="search"
          placeholder="Cari kode, mapel, atau guru..."
          class="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-500 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
        />
      </div>
      <span class="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
        {{ rows.length }} mata pelajaran
      </span>
    </div>

    <div
      v-if="isFormOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mapel-dialog-title"
      @keydown.esc="isFormOpen = false"
    >
      <form
        class="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        novalidate
        @submit.prevent="save"
      >
        <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <h3 id="mapel-dialog-title" class="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {{ isNew ? 'Tambah Mata Pelajaran' : 'Edit Mata Pelajaran' }}
          </h3>
          <button
            type="button"
            @click="isFormOpen = false"
            class="rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup form mata pelajaran"
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div class="space-y-4 p-6">
          <p v-if="formError" role="alert" class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
            {{ formError }}
          </p>
          <div>
            <label for="mapel-name" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Mata Pelajaran *</label>
            <input id="mapel-name" v-model="form.nama" type="text" autofocus placeholder="Contoh: Matematika" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="mapel-code" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Kode Mapel *</label>
              <input id="mapel-code" v-model="form.kode" type="text" placeholder="Contoh: MAT" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:normal-case focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            </div>
            <div>
              <label for="mapel-jp" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">JP per Minggu</label>
              <input id="mapel-jp" v-model.number="form.jp" type="number" min="0" step="1" placeholder="Opsional" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            </div>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            JP per minggu menjadi isian awal tiap kelas di Beban Mengajar dan dapat diubah per guru.
          </p>
        </div>

        <div class="flex items-center justify-end space-x-2 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <button type="button" @click="isFormOpen = false" class="rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">Batal</button>
          <button type="submit" class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600">
            <Check class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Simpan Mapel</span>
          </button>
        </div>
      </form>
    </div>

    <div class="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950/60">
      <table class="w-full text-left text-xs text-slate-800 dark:text-slate-200">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-950/90 dark:text-slate-400">
          <tr>
            <th class="w-24 px-4 py-3.5 text-center">Kode</th>
            <th class="px-4 py-3.5">Mata Pelajaran</th>
            <th class="px-4 py-3.5 text-center">JP per Minggu</th>
            <th class="px-4 py-3.5">Guru Pengampu</th>
            <th class="px-4 py-3.5">Kode di Jadwal</th>
            <th class="w-24 px-4 py-3.5 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200 dark:divide-slate-800/60">
          <tr v-if="rows.length === 0">
            <td colspan="6" class="p-8 text-center text-slate-500 dark:text-slate-400">
              Belum ada mata pelajaran. Pilih Tambah Mapel untuk memasukkan yang pertama.
            </td>
          </tr>
          <tr v-for="{ mapel, guru, kode } in rows" :key="mapel.id" class="transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/40">
            <td class="px-4 py-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">{{ mapel.kode }}</td>
            <td class="px-4 py-3 font-semibold">
              <span class="flex items-center space-x-1.5">
                <BookOpen class="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{{ mapel.nama }}</span>
              </span>
            </td>
            <td class="px-4 py-3 text-center font-mono">{{ mapel.jp_per_minggu ? `${mapel.jp_per_minggu} JP` : '-' }}</td>
            <td class="px-4 py-3 text-slate-600 dark:text-slate-300">{{ guru || 'Belum ada guru' }}</td>
            <td class="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{{ kode || '-' }}</td>
            <td class="px-4 py-3">
              <div class="flex items-center justify-end space-x-1">
                <button type="button" @click="openForm(mapel)" :aria-label="`Edit ${mapel.nama}`" title="Edit mapel" class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
                  <Edit2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button type="button" @click="remove(mapel)" :aria-label="`Hapus ${mapel.nama}`" title="Hapus mapel" class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-400">
                  <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
