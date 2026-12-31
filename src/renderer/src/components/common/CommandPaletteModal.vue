<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import {
  Search,
  Calendar,
  BookOpen,
  Layers,
  Users,
  GraduationCap,
  Clock,
  Settings,
  Printer,
  Eye,
  UserCheck,
  Sun,
  Moon,
  X
} from 'lucide-vue-next'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore, ActiveTab } from '../../stores/uiStore'
import { getGuruCode } from '@core/guru-codes'

const emit = defineEmits<{
  (e: 'open-export'): void
}>()

const store = useScheduleStore()
const uiStore = useUiStore()

const query = ref('')
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

interface PaletteAction {
  id: string
  group: string
  label: string
  hint?: string
  icon: any
  run: () => void
}

const allActions = computed<PaletteAction[]>(() => {
  const actions: PaletteAction[] = []

  const navs: Array<{ id: ActiveTab; label: string; hint: string; icon: any }> = [
    { id: 'jadwal', label: 'Jadwal KBM (Matriks Kelas)', hint: 'Menu Utama', icon: Calendar },
    { id: 'mapel', label: 'Mata Pelajaran', hint: 'Data Sekolah', icon: BookOpen },
    { id: 'beban', label: 'Beban Mengajar', hint: 'Data Sekolah', icon: Layers },
    { id: 'guru', label: 'Guru & Izin', hint: 'Data Sekolah', icon: Users },
    { id: 'kelas', label: 'Data Kelas', hint: 'Data Sekolah', icon: GraduationCap },
    { id: 'sesi', label: 'Sesi KBM & Waktu Belajar', hint: 'Jadwal', icon: Clock },
    { id: 'pengaturan', label: 'Pengaturan Lembaga & Kop', hint: 'Pengaturan', icon: Settings }
  ]

  for (const nav of navs) {
    actions.push({
      id: `nav:${nav.id}`,
      group: 'Navigasi',
      label: nav.label,
      hint: nav.hint,
      icon: nav.icon,
      run: () => {
        if (nav.id === 'jadwal') uiStore.setGridViewMode('matrix')
        uiStore.setActiveTab(nav.id)
      }
    })
  }

  actions.push({
    id: 'action:teacher-view',
    group: 'Tampilan',
    label: 'Buka Jadwal Per Guru',
    hint: 'Lihat jadwal mingguan 1 guru',
    icon: UserCheck,
    run: () => {
      const firstId = uiStore.selectedTeacherViewId || store.proyek.master.guru[0]?.id || null
      if (firstId) uiStore.openTeacherSchedule(firstId)
      else {
        uiStore.setGridViewMode('teacher')
        uiStore.setActiveTab('jadwal')
      }
    }
  })

  actions.push({
    id: 'action:export',
    group: 'Tampilan',
    label: 'Pratinjau Cetak & Ekspor (PDF / Excel)',
    hint: 'Dokumen A4',
    icon: Printer,
    run: () => emit('open-export')
  })

  actions.push({
    id: 'action:theme',
    group: 'Tampilan',
    label: uiStore.theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap',
    hint: 'Tema',
    icon: uiStore.theme === 'dark' ? Sun : Moon,
    run: () => uiStore.toggleTheme()
  })

  // Filter hari cepat
  const activeDays = Object.entries(store.proyek.struktur_waktu.hari)
    .filter(([, h]) => h.aktif)
    .map(([nama]) => nama)

  for (const hari of activeDays) {
    actions.push({
      id: `hari:${hari}`,
      group: 'Filter Hari',
      label: `Fokus Hari ${hari}`,
      hint: 'Mode Rincian',
      icon: Calendar,
      run: () => {
        uiStore.setGridViewMode('matrix')
        uiStore.setActiveTab('jadwal')
        uiStore.setSelectedHariFilter(hari)
        uiStore.setGridDensity('large')
      }
    })
  }

  // Lompat ke jadwal per guru atau sorot guru
  for (const guru of store.proyek.master.guru) {
    const code = getGuruCode(guru)
    actions.push({
      id: `guru-view:${guru.id}`,
      group: 'Jadwal Per Guru',
      label: `${guru.nama}`,
      hint: `Kode ${code} · Lihat jadwal mingguan`,
      icon: UserCheck,
      run: () => uiStore.openTeacherSchedule(guru.id)
    })
    actions.push({
      id: `guru-hl:${guru.id}`,
      group: 'Sorot Guru di Matriks',
      label: `Sorot ${guru.nama}`,
      hint: `Kode ${code}`,
      icon: Eye,
      run: () => {
        uiStore.setGridViewMode('matrix')
        uiStore.setActiveTab('jadwal')
        uiStore.setHighlightedGuru(uiStore.highlightedGuruId === guru.id ? null : guru.id)
      }
    })
  }

  return actions
})

const filteredActions = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return allActions.value.slice(0, 12)
  return allActions.value
    .filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.hint && a.hint.toLowerCase().includes(q)) ||
        a.group.toLowerCase().includes(q)
    )
    .slice(0, 12)
})

watch(
  () => uiStore.isCommandPaletteOpen,
  async (open) => {
    if (open) {
      query.value = ''
      activeIndex.value = 0
      await nextTick()
      inputRef.value?.focus()
    }
  }
)

watch(filteredActions, (list) => {
  if (activeIndex.value >= list.length) {
    activeIndex.value = Math.max(0, list.length - 1)
  }
})

function close(): void {
  uiStore.setCommandPaletteOpen(false)
}

function execute(action: PaletteAction | undefined): void {
  if (!action) return
  close()
  action.run()
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (filteredActions.value.length > 0) {
      activeIndex.value = (activeIndex.value + 1) % filteredActions.value.length
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (filteredActions.value.length > 0) {
      activeIndex.value =
        (activeIndex.value - 1 + filteredActions.value.length) % filteredActions.value.length
    }
  } else if (e.key === 'Enter') {
    e.preventDefault()
    execute(filteredActions.value[activeIndex.value])
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="uiStore.isCommandPaletteOpen"
      class="fixed inset-0 z-[65] flex items-start justify-center bg-slate-950/60 p-4 pt-[12vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat dan pintasan"
      @mousedown.self="close"
      @keydown="onKeyDown"
    >
      <div class="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <!-- Input Pencarian -->
        <div class="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search class="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <label for="command-palette-input" class="sr-only">Cari menu, guru, atau hari</label>
          <input
            id="command-palette-input"
            ref="inputRef"
            v-model="query"
            type="text"
            placeholder="Ketik nama guru, hari, menu, atau aksi..."
            class="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-500 focus:outline-none dark:text-slate-100 dark:placeholder-slate-400"
          />
          <kbd class="hidden rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            @click="close"
            class="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup pencarian cepat"
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <!-- Daftar Hasil -->
        <div class="max-h-80 overflow-y-auto p-2">
          <div
            v-if="filteredActions.length === 0"
            class="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400"
          >
            Tidak ada aksi atau guru yang cocok dengan "{{ query }}".
          </div>

          <button
            v-for="(item, idx) in filteredActions"
            :key="item.id"
            type="button"
            @click="execute(item)"
            @mouseenter="activeIndex = idx"
            :class="[
              'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors',
              idx === activeIndex
                ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
            ]"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <component
                :is="item.icon"
                class="h-4 w-4 shrink-0"
                :class="idx === activeIndex ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'"
                aria-hidden="true"
              />
              <div class="min-w-0">
                <div class="truncate font-semibold">{{ item.label }}</div>
                <div v-if="item.hint" class="truncate text-[11px] text-slate-600 dark:text-slate-400">
                  {{ item.hint }}
                </div>
              </div>
            </div>
            <span class="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {{ item.group }}
            </span>
          </button>
        </div>

        <!-- Footer Pintasan Keyboard -->
        <div class="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
          <span>Panah ↑↓ pilih · Enter jalankan</span>
          <span class="font-mono">Ctrl+K</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>
