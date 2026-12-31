<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  Plus,
  Trash2,
  Edit2,
  Check,
  AlertTriangle,
  BookOpen,
  Users,
  Search,
  X
} from 'lucide-vue-next'
import { Penugasan } from '@core/types'
import { getGuruCode } from '@core/guru-codes'
import { getTerpasangTotal as countTerpasangTotal } from '@core/load-calculator'
import { samaNamaMapel, saranKode, validateKode } from '@core/mapel'
import { validateRequiredField, validateTeamTeaching } from '@core/ui-validation'
import { matchesPenugasanSearch } from '@core/schedule-insights'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore } from '../../stores/uiStore'

const store = useScheduleStore()
const uiStore = useUiStore()

const isEditing = ref<boolean>(false)
const searchQuery = ref<string>('')
const statusFilter = ref<'all' | 'under' | 'done' | 'over'>('all')
const formPenugasan = ref<{
  id: string
  guru_id: string
  guru_ids: string[]
  is_team_teaching: boolean
  kode: string
  mapel: string
  kategori: string
  warna: string
  beban: Record<string, number>
}>({
  id: '',
  guru_id: '',
  guru_ids: [],
  is_team_teaching: false,
  kode: '',
  mapel: '',
  kategori: 'Wajib',
  warna: '#3b82f6',
  beban: {}
})

const kelasList = computed(() => store.proyek.master.kelas)
const guruList = computed(() => store.proyek.master.guru)
const mapelList = computed(() => store.proyek.master.mapel ?? [])
const selectedMapel = computed(() => mapelList.value.find((m) => samaNamaMapel(m.nama, formPenugasan.value.mapel)))
const jpBawaan = computed(() => selectedMapel.value?.jp_per_minggu ?? 0)
const isNewPenugasan = computed(() => !store.proyek.master.penugasan.some((p) => p.id === formPenugasan.value.id))

// Validasi kode ganda yang bentrok (dipakai guru lain tanpa team teaching)
const kodeClashes = computed(() => {
  const map: Record<string, string[]> = {}
  for (const a of store.proyek.master.penugasan) {
    if (!map[a.kode]) map[a.kode] = []
    const gIds = a.guru_ids || [a.guru_id]
    for (const gid of gIds) {
      if (!map[a.kode].includes(gid)) map[a.kode].push(gid)
    }
  }

  const clashes: Record<string, boolean> = {}
  for (const kode in map) {
    if (map[kode].length > 1) {
      clashes[kode] = true
    }
  }
  return clashes
})

function getTotalBeban(penugasan: Penugasan): number {
  return Object.values(penugasan.beban).reduce((sum, b) => sum + (b || 0), 0)
}

function getTerpasangTotal(penugasan: Penugasan): number {
  return countTerpasangTotal(
    store.terpasang,
    penugasan.kode,
    kelasList.value.map((kelas) => kelas.id)
  )
}

const filteredPenugasan = computed(() => {
  return store.proyek.master.penugasan.filter((a) => {
    if (!matchesPenugasanSearch(a, guruList.value, searchQuery.value)) return false
    if (statusFilter.value === 'all') return true
    const target = getTotalBeban(a)
    const placed = getTerpasangTotal(a)
    if (statusFilter.value === 'done') return placed === target
    if (statusFilter.value === 'under') return placed < target
    return placed > target
  })
})

function openAddModal(): void {
  const initialBeban: Record<string, number> = {}
  kelasList.value.forEach((k) => {
    initialBeban[k.id] = 0
  })

  formPenugasan.value = {
    id: `penugasan:${Date.now()}`,
    guru_id: guruList.value[0]?.id || '',
    guru_ids: [],
    is_team_teaching: false,
    kode: '',
    mapel: '',
    kategori: 'Wajib',
    warna: '#3b82f6',
    beban: initialBeban
  }
  isEditing.value = true
}

/** Kode penugasan baru mengikuti kode mapel. Kode yang sudah ada tidak diubah saat mengedit. */
function onMapelChange(): void {
  if (!isNewPenugasan.value || !selectedMapel.value) return
  formPenugasan.value.kode = saranKode(
    selectedMapel.value.kode,
    store.proyek.master.penugasan.map((p) => p.kode)
  )
}

function toggleKelas(kelasId: string): void {
  const beban = formPenugasan.value.beban
  formPenugasan.value.beban = { ...beban, [kelasId]: beban[kelasId] > 0 ? 0 : jpBawaan.value }
}

function editPenugasan(a: Penugasan): void {
  const isTeam = Array.isArray(a.guru_ids) && a.guru_ids.length > 1
  const initialBeban: Record<string, number> = {}
  kelasList.value.forEach((k) => {
    initialBeban[k.id] = a.beban[k.id] || 0
  })

  formPenugasan.value = {
    id: a.id,
    guru_id: a.guru_id,
    guru_ids: a.guru_ids || (a.guru_id ? [a.guru_id] : []),
    is_team_teaching: isTeam,
    kode: a.kode,
    mapel: a.mapel,
    kategori: a.kategori || 'Wajib',
    warna: a.warna_sel || a.warna || '#2563eb',
    beban: initialBeban
  }
  isEditing.value = true
}

async function savePenugasan(tambahLagi = false): Promise<void> {
  const kodeError = validateKode(formPenugasan.value.kode)
  if (kodeError) {
    await uiStore.showAlert(kodeError, 'Periksa Kode', 'warning')
    return
  }
  const mapelError = validateRequiredField(formPenugasan.value.mapel, 'Mata pelajaran')
  if (mapelError) {
    await uiStore.showAlert(mapelError, 'Periksa Mata Pelajaran', 'warning')
    return
  }

  // Validasi pemilihan guru pengampu
  if (formPenugasan.value.is_team_teaching) {
    const teamError = validateTeamTeaching(formPenugasan.value.guru_ids || [])
    if (teamError) {
      await uiStore.showAlert(teamError, 'Periksa Tim Pengajar', 'warning')
      return
    }
  } else {
    if (!formPenugasan.value.guru_id) {
      await uiStore.showAlert('Pilih guru yang mengajar mata pelajaran ini.', 'Guru Belum Dipilih', 'warning')
      return
    }
  }

  // Bersihkan nilai beban 0
  const cleanBeban: Record<string, number> = {}
  for (const kId in formPenugasan.value.beban) {
    const val = Number(formPenugasan.value.beban[kId])
    if (val > 0) cleanBeban[kId] = val
  }

  const payload: Penugasan = {
    id: formPenugasan.value.id,
    guru_id: formPenugasan.value.is_team_teaching
      ? formPenugasan.value.guru_ids[0] || ''
      : formPenugasan.value.guru_id,
    guru_ids: formPenugasan.value.is_team_teaching
      ? formPenugasan.value.guru_ids
      : undefined,
    kode: formPenugasan.value.kode.trim(),
    mapel: formPenugasan.value.mapel.trim(),
    kategori: formPenugasan.value.kategori,
    warna: formPenugasan.value.warna,
    warna_sel: formPenugasan.value.warna,
    beban: cleanBeban
  }

  const lama = store.proyek.master.penugasan.find((p) => p.id === payload.id)
  const kodeBerubah = lama?.kode.toUpperCase() !== payload.kode.toUpperCase()
  const pemakai = store.proyek.master.penugasan.find(
    (p) => p.id !== payload.id && p.kode.toUpperCase() === payload.kode.toUpperCase()
  )
  if (kodeBerubah && pemakai) {
    const lanjut = await uiStore.showConfirm(
      `Kode ${payload.kode} sudah dipakai ${getGuruDisplay(pemakai)} untuk ${pemakai.mapel}. Jadwal tidak dapat membedakan keduanya. Tetap gunakan kode ini?`,
      { title: 'Kode Sudah Dipakai', confirmLabel: 'Tetap Gunakan', cancelLabel: 'Ganti Kode' }
    )
    if (!lanjut) return
  }

  if (lama) {
    store.updatePenugasan(payload)
  } else {
    store.addPenugasan(payload)
  }
  isEditing.value = false

  if (tambahLagi) {
    openAddModal()
    formPenugasan.value.guru_id = payload.guru_id
    formPenugasan.value.guru_ids = [...(payload.guru_ids ?? [])]
    formPenugasan.value.is_team_teaching = Boolean(payload.guru_ids)
  }
}

async function removePenugasan(penugasanId: string): Promise<void> {
  const confirmed = await uiStore.showConfirm('Hapus penugasan ini? Jika tidak ada guru lain yang memakai kodenya, kode juga akan dihapus dari jadwal.', {
    title: 'Hapus Penugasan',
    confirmLabel: 'Ya, Hapus',
    variant: 'danger'
  })
  if (confirmed) {
    store.deletePenugasan(penugasanId)
  }
}

function getGuruDisplay(a: Penugasan): string {
  if (a.guru_ids && a.guru_ids.length > 1) {
    const gurus = a.guru_ids.map((gid: string) => guruList.value.find((g) => g.id === gid))
    const codes = gurus.map((guru) => guru ? getGuruCode(guru) : '').filter(Boolean).join(' & ')
    const names = gurus.map((guru, index) => guru?.nama || a.guru_ids?.[index] || '').filter(Boolean).join(' & ')
    return `[${codes}] Tim pengajar: ${names}`
  }
  const single = guruList.value.find((g) => g.id === a.guru_id)
  return single ? `[${getGuruCode(single)}] ${single.nama}` : 'Belum ditentukan'
}
</script>

<template>
  <div class="flex h-full w-full flex-col p-4 overflow-hidden">
    <!-- Header -->
    <div class="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/60 dark:shadow-lg mb-4">
      <div>
        <h2 class="text-base font-semibold text-slate-800 dark:text-slate-100">Beban Mengajar & Penugasan Guru</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Pilih guru atau tim pengajar, lalu tentukan jumlah jam pelajaran (JP) tiap kelas per minggu.
        </p>
      </div>

      <button
        type="button"
        @click="openAddModal"
        class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors shadow-sm"
      >
        <Plus class="h-4 w-4" aria-hidden="true" />
        <span>Tambah Penugasan</span>
      </button>
    </div>

    <!-- Bar Pencarian & Filter Status -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
      <div class="relative w-full sm:w-72">
        <Search class="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <label for="beban-search" class="sr-only">Cari penugasan</label>
        <input
          id="beban-search"
          v-model="searchQuery"
          type="search"
          placeholder="Cari kode, mapel, atau guru..."
          class="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-500 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
        />
      </div>

      <div class="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-slate-800 dark:bg-slate-950">
        <button
          v-for="tab in [
            { id: 'all', label: 'Semua' },
            { id: 'under', label: 'Belum Tuntas' },
            { id: 'done', label: 'Tuntas' },
            { id: 'over', label: 'Kelebihan' }
          ]"
          :key="tab.id"
          type="button"
          @click="statusFilter = tab.id as any"
          :class="[
            'rounded-md px-2.5 py-1 font-semibold transition-colors',
            statusFilter === tab.id
              ? 'bg-emerald-700 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          ]"
          :aria-pressed="statusFilter === tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <!-- Modal Form Edit/Tambah Penugasan -->
    <div
      v-if="isEditing"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="penugasan-dialog-title"
      tabindex="-1"
      @keydown.esc="isEditing = false"
    >
      <div class="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div class="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <h3 id="penugasan-dialog-title" class="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {{ isNewPenugasan ? 'Tambah Penugasan Guru' : 'Edit Penugasan Guru' }}
            </h3>
            <p class="text-xs text-slate-600 dark:text-slate-400">Isi jumlah JP untuk kelas yang diajar.</p>
          </div>
          <button
            type="button"
            @click="isEditing = false"
            class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup form penugasan"
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-6 space-y-4">
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="penugasan-subject" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mata Pelajaran *</label>
              <select
                id="penugasan-subject"
                v-model="formPenugasan.mapel"
                @change="onMapelChange"
                class="w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="" disabled>Pilih mata pelajaran</option>
                <option v-if="formPenugasan.mapel && !mapelList.some((m) => m.nama === formPenugasan.mapel)" :value="formPenugasan.mapel">{{ formPenugasan.mapel }}</option>
                <option v-for="m in mapelList" :key="m.id" :value="m.nama">{{ m.nama }} ({{ m.kode }})</option>
              </select>
              <p class="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Mapel belum ada?
                <button type="button" @click="uiStore.setActiveTab('mapel')" class="font-semibold text-emerald-700 underline dark:text-emerald-400">Buka menu Mata Pelajaran</button>
              </p>
            </div>

            <div>
              <label for="penugasan-code" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Kode di Jadwal *</label>
              <div class="flex items-center gap-2">
                <input
                  id="penugasan-code"
                  v-model="formPenugasan.kode"
                  type="text"
                  placeholder="Contoh: 1, 2A, MAT-1, PJOK"
                  class="flex-1 rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  id="penugasan-color"
                  v-model="formPenugasan.warna"
                  type="color"
                  aria-label="Warna penanda sel mapel"
                  title="Warna aksen di kisi jadwal"
                  class="h-9 w-10 shrink-0 rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <p class="mt-1 text-[11px] text-slate-600 dark:text-slate-400">Gunakan kode ini saat mengisi jadwal. Jika diubah, isi jadwal ikut berubah.</p>
            </div>
          </div>

          <!-- Opsi Team Teaching -->
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center space-x-2">
                <Users class="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">Tim Pengajar</span>
              </div>
              <label for="team-teaching-toggle" class="relative inline-flex items-center cursor-pointer">
                <input
                  id="team-teaching-toggle"
                  type="checkbox"
                  v-model="formPenugasan.is_team_teaching"
                  class="sr-only peer"
                />
                <div class="w-9 h-5 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <!-- Single Guru -->
            <div v-if="!formPenugasan.is_team_teaching">
              <label for="penugasan-teacher" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Guru Pengampu</label>
              <select
                id="penugasan-teacher"
                v-model="formPenugasan.guru_id"
                class="w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option v-for="g in guruList" :key="g.id" :value="g.id">
                  {{ g.nama }} {{ (g.nip_nuptk || g.nip) ? `(${g.nip_nuptk || g.nip})` : '' }}
                </option>
              </select>
            </div>

            <!-- Multi Guru (Team Teaching) -->
            <div v-else class="space-y-2">
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-400">Pilih minimal dua guru</label>
              <div class="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1">
                <label
                  v-for="g in guruList"
                  :key="g.id"
                  class="flex items-center space-x-2 rounded-lg border border-slate-200 bg-white p-2 text-xs cursor-pointer hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    :value="g.id"
                    v-model="formPenugasan.guru_ids"
                    class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-700 dark:text-emerald-500"
                  />
                  <span class="truncate text-slate-800 dark:text-slate-200">{{ g.nama }}</span>
                </label>
              </div>
            </div>
          </div>

          <!-- Matriks Distribusi JP Per Kelas -->
          <div>
              <span class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              JP per Minggu untuk Tiap Kelas
              </span>
              <p v-if="jpBawaan > 0" class="mb-2 text-[11px] text-slate-500 dark:text-slate-400">Klik nama kelas untuk mengisi {{ jpBawaan }} JP, atau ketik jumlahnya sendiri.</p>
            <div
              v-if="kelasList.length === 0"
              class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400"
            >
              Belum ada data kelas. Tambahkan kelas di menu Data Kelas agar alokasi JP per kelas muncul di sini.
            </div>
            <div v-else class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div
                v-for="k in kelasList"
                :key="k.id"
                class="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-800/80 dark:bg-slate-900"
              >
                <button
                  v-if="jpBawaan > 0"
                  type="button"
                  @click="toggleKelas(k.id)"
                  :aria-pressed="formPenugasan.beban[k.id] > 0"
                  :title="formPenugasan.beban[k.id] > 0 ? `Kosongkan ${k.nama}` : `Isi ${k.nama} dengan ${jpBawaan} JP`"
                  class="truncate rounded px-1 font-medium text-slate-800 underline decoration-dotted underline-offset-2 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                >
                  {{ k.nama }}
                </button>
                <span v-else class="font-medium text-slate-800 dark:text-slate-300">{{ k.nama }}</span>
                <div class="flex items-center space-x-1">
                  <input
                    :id="`penugasan-load-${k.id}`"
                    type="number"
                    min="0"
                    max="40"
                    v-model.number="formPenugasan.beban[k.id]"
                    class="h-7 w-12 rounded border border-slate-300 bg-white text-center font-mono tabular-nums text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    :aria-label="`Alokasi JP ${k.nama}`"
                  />
                  <span class="text-[10px] text-slate-600 dark:text-slate-400">JP</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end space-x-2 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            @click="isEditing = false"
            class="rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Batal
          </button>
          <button
            v-if="isNewPenugasan"
            type="button"
            @click="savePenugasan(true)"
            class="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
          >
            Simpan & Tambah Mapel Lain
          </button>
          <button
            type="button"
            @click="savePenugasan()"
            class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors shadow-sm"
          >
            <Check class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Simpan Penugasan</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Table Penugasan -->
    <div class="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950/60 dark:shadow-lg">
      <table class="w-full text-left text-xs text-slate-800 dark:text-slate-200">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider dark:border-slate-800 dark:bg-slate-950/90 dark:text-slate-400">
          <tr>
            <th class="w-16 px-4 py-3.5 text-center">Kode</th>
            <th class="px-4 py-3.5">Mata Pelajaran</th>
            <th class="px-4 py-3.5">Guru Pengampu</th>
            <th class="px-4 py-3.5 text-center">Target JP</th>
            <th class="px-4 py-3.5 text-center">Dialokasikan</th>
            <th class="px-4 py-3.5">Status Alokasi</th>
            <th class="w-24 px-4 py-3.5 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200 dark:divide-slate-800/60">
          <tr
            v-if="filteredPenugasan.length === 0"
            class="text-center"
          >
            <td colspan="7" class="p-8 text-xs text-slate-600 dark:text-slate-400">
              {{ store.proyek.master.penugasan.length === 0 ? 'Belum ada penugasan. Pilih Tambah Penugasan untuk memasukkan mata pelajaran pertama.' : 'Tidak ada penugasan yang sesuai dengan filter atau pencarian.' }}
            </td>
          </tr>

          <tr
            v-for="a in filteredPenugasan"
            :key="a.id"
            class="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
          >
            <!-- Kode & Indikator Bentrok Kode -->
            <td class="px-4 py-3 text-center">
              <span
                :class="[
                  'inline-flex items-center rounded px-2 py-0.5 font-mono text-xs font-bold',
                  kodeClashes[a.kode]
                    ? 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                ]"
                :title="kodeClashes[a.kode] ? 'Beberapa guru memakai kode ini' : 'Kode mata pelajaran'"
              >
                {{ a.kode }}
              </span>
            </td>

            <td class="px-4 py-3 font-semibold text-slate-800 dark:text-slate-100">
              <div class="flex items-center space-x-1.5">
                <BookOpen class="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                <span>{{ a.mapel }}</span>
              </div>
            </td>

            <td class="px-4 py-3 text-slate-600 dark:text-slate-300">
              {{ getGuruDisplay(a) }}
            </td>

            <td class="px-4 py-3 text-center font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
              {{ getTotalBeban(a) }} JP
            </td>

            <td class="px-4 py-3 text-center font-mono tabular-nums font-medium whitespace-nowrap">
              <span
                :class="[
                  getTerpasangTotal(a) === getTotalBeban(a)
                    ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                    : getTerpasangTotal(a) > getTotalBeban(a)
                    ? 'text-rose-700 dark:text-rose-400 font-bold'
                    : 'text-amber-700 dark:text-amber-400 font-bold'
                ]"
              >
                {{ getTerpasangTotal(a) }} JP
              </span>
            </td>

            <td class="px-4 py-3 whitespace-nowrap">
              <span
                v-if="getTerpasangTotal(a) === getTotalBeban(a)"
                class="inline-flex items-center whitespace-nowrap rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold"
              >
                Tuntas
              </span>
              <span
                v-else-if="getTerpasangTotal(a) < getTotalBeban(a)"
                class="inline-flex items-center whitespace-nowrap rounded-md bg-indigo-100 text-indigo-800 border border-indigo-300 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 px-2 py-0.5 text-[11px] font-semibold tabular-nums"
              >
                Sisa {{ getTotalBeban(a) - getTerpasangTotal(a) }} JP
              </span>
              <span
                v-else
                class="inline-flex items-center whitespace-nowrap rounded-md bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 px-2 py-0.5 text-[11px] font-semibold tabular-nums"
              >
                Lebih {{ getTerpasangTotal(a) - getTotalBeban(a) }} JP
              </span>
            </td>

            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end space-x-1">
                <button
                  type="button"
                  @click="editPenugasan(a)"
                  class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                  :aria-label="`Edit penugasan ${a.mapel}`"
                  title="Edit penugasan"
                >
                  <Edit2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  @click="removePenugasan(a.id)"
                  class="rounded-lg p-1.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-400 transition-colors"
                  :aria-label="`Hapus penugasan ${a.mapel}`"
                  title="Hapus penugasan"
                >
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
