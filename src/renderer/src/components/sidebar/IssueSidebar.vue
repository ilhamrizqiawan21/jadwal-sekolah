<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  AlertCircle,
  AlertTriangle,
  Info,
  CheckCircle2,
  ExternalLink,
  Search,
  Eye,
  PlusCircle,
  ChevronRight,
  BookOpen,
  PanelRightClose
} from 'lucide-vue-next'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore, SidebarTab } from '../../stores/uiStore'
import { Masalah, Penugasan } from '@core/types'
import { parseCellJP } from '@core/cell-parser'
import { canApplyCodeToCell } from '@core/ui-validation'
import { getSlotOperatorLabel } from '@core/session-config'

const store = useScheduleStore()
const uiStore = useUiStore()

const searchQuery = ref<string>('')

// Masalah terkelompokkan berdasarkan tingkat resmi
const errorIssues = computed(() => {
  return store.hasilPemeriksaan.masalah.filter((m) => m.tingkat === 'error')
})

const warningIssues = computed(() => {
  return store.hasilPemeriksaan.masalah.filter((m) => m.tingkat === 'warn' || m.tingkat === 'info')
})

// Daftar penugasan dengan filter pencarian
const filteredPenugasan = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  const list = store.proyek.master.penugasan
  if (!q) return list

  return list.filter((p) => {
    const mapelMatch = p.mapel.toLowerCase().includes(q)
    const kodeMatch = p.kode.toLowerCase().includes(q)
    const guru = store.proyek.master.guru.find((g) => g.id === p.guru_id)
    const guruMatch = guru ? guru.nama.toLowerCase().includes(q) : false
    return mapelMatch || kodeMatch || guruMatch
  })
})

function getGuruName(guruId: string | null | undefined): string {
  if (!guruId) return 'Belum ditentukan'
  const g = store.proyek.master.guru.find((guru) => guru.id === guruId)
  return g ? g.nama : guruId
}

function getTotalBeban(p: Penugasan): number {
  return Object.values(p.beban).reduce((sum, b) => sum + (b || 0), 0)
}

function getTerpasangCount(p: Penugasan): number {
  let count = 0
  const kodeUpper = p.kode.toUpperCase()
  for (const k of store.proyek.master.kelas) {
    count += store.terpasang[`${kodeUpper}:${k.id}`] || 0
  }
  return count
}

function getSlotOperatorName(hari: string, slotId: string): string {
  const hariData = store.proyek.struktur_waktu.hari[hari]
  const slotIndex = hariData?.slots.findIndex((slot) => slot.id === slotId) ?? -1
  const slot = slotIndex >= 0 ? hariData?.slots[slotIndex] : undefined
  if (!slot) return slotId
  const ordinal = hariData?.slots.slice(0, slotIndex + 1).filter((item) => item.tipe === 'kbm').length || 0
  return getSlotOperatorLabel(slot, ordinal)
}

// Lompat ke sel terkait masalah
function jumpToIssue(issue: Masalah): void {
  if (!issue.sel || issue.sel.length === 0) return
  const target = issue.sel[0]

  // Pastikan hari sel masalah tampil di kisi jika sedang ada filter hari aktif
  if (
    uiStore.selectedHariFilter !== 'all' &&
    uiStore.selectedHariFilter.toLowerCase() !== target[0].toLowerCase()
  ) {
    uiStore.setSelectedHariFilter(target[0])
  }

  uiStore.setSelectedCell({
    hari: target[0],
    slotId: target[1],
    kelasId: target[2]
  })

  // Pastikan tab aktif adalah jadwal
  uiStore.setActiveTab('jadwal')

  // Scroll sel ke tengah layar
  setTimeout(() => {
    const el = document.getElementById(
      `cell-${target[0]}-${target[1]}-${target[2]}`
    )
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
    }
  }, 100)
}

// Toggle sorot guru di jadwal
function toggleHighlightGuru(guruId: string): void {
  if (uiStore.highlightedGuruId === guruId) {
    uiStore.setHighlightedGuru(null)
  } else {
    uiStore.setHighlightedGuru(guruId)
  }
}

// Pasang kode ke sel yang sedang aktif di kisi jadwal
function applyCodeToSelectedCell(kode: string): void {
  const cur = uiStore.selectedCell
  if (!cur || !canApplyCodeToCell(cur)) return

  const knownCodes = new Set(store.proyek.master.penugasan.map((p) => p.kode.toUpperCase()))
  const parsed = parseCellJP(kode, knownCodes)
  store.setCell(cur.hari, cur.slotId, cur.kelasId, parsed)
}
</script>

<template>
  <div class="flex h-full w-72 shrink-0 flex-col border-l border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 xl:w-80">
    <!-- Tab Navigasi Sidebar -->
    <div class="flex border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 px-2 pt-2">
      <button
        type="button"
        @click="uiStore.setSidebarTab('issues')"
        :class="[
          'relative flex flex-1 items-center justify-center space-x-1.5 py-2.5 text-xs font-semibold transition-colors',
          uiStore.sidebarTab === 'issues'
            ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
        ]"
        role="tab"
        :aria-controls="'issue-panel-content'"
        :aria-selected="uiStore.sidebarTab === 'issues'"
      >
        <span>Pemeriksaan</span>
        <span
          v-if="errorIssues.length > 0"
          class="rounded-full bg-rose-100 dark:bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-bold text-rose-600 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40"
        >
          {{ errorIssues.length }}
        </span>
        <span
          v-else
          class="rounded-full bg-emerald-100 dark:bg-emerald-500/10 px-1.5 py-0.2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/20"
        >
          ✓
        </span>
      </button>

      <button
        type="button"
        @click="uiStore.setSidebarTab('codes')"
        :class="[
          'flex flex-1 items-center justify-center space-x-1.5 py-2.5 text-xs font-semibold transition-colors',
          uiStore.sidebarTab === 'codes'
            ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
        ]"
        role="tab"
        :aria-controls="'code-panel-content'"
        :aria-selected="uiStore.sidebarTab === 'codes'"
      >
        <span>Daftar Kode</span>
        <span class="rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.2 text-[10px] font-mono text-slate-700 dark:text-slate-400">
          {{ store.proyek.master.penugasan.length }}
        </span>
      </button>

      <!-- Tombol Tutup Panel (Fokus ke Jadwal Penuh) -->
      <button
        type="button"
        @click="uiStore.toggleRightSidebar"
        class="flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors ml-1 self-center"
        title="Tutup Panel Masalah & Kode (Ctrl+I)"
        aria-label="Tutup panel masalah dan kode"
      >
        <PanelRightClose class="h-4 w-4" />
      </button>
    </div>

    <!-- TAB 1: Masalah Jadwal (Realtime) -->
    <div
      v-if="uiStore.sidebarTab === 'issues'"
      id="issue-panel-content"
      role="tabpanel"
      class="flex-1 overflow-y-auto p-3 space-y-4"
    >
      <!-- Ringkasan Status Jadwal -->
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        :class="[
          'flex items-center space-x-3 rounded-xl border p-3.5',
          errorIssues.length === 0
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
            : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300'
        ]"
      >
        <CheckCircle2 v-if="errorIssues.length === 0" class="h-6 w-6 text-emerald-500 dark:text-emerald-400 shrink-0" />
        <AlertCircle v-else class="h-6 w-6 text-rose-500 dark:text-rose-400 shrink-0" />
        <div>
          <div class="text-xs font-bold uppercase tracking-wider">
            {{ errorIssues.length ? 'Periksa Jadwal' : 'Tidak Ada Bentrok' }}
          </div>
          <div class="text-[11px] opacity-80">
            {{ errorIssues.length ? `${errorIssues.length} masalah perlu diperbaiki.` : warningIssues.length ? `Masih ada ${warningIssues.length} catatan di bawah.` : 'Belum ada masalah yang terdeteksi.' }}
          </div>
        </div>
      </div>

      <!-- Kategori: Harus Diperbaiki (Errors) -->
      <div v-if="errorIssues.length > 0" class="space-y-2">
        <div class="flex items-center space-x-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle class="h-3.5 w-3.5" />
          <span>Harus Diperbaiki ({{ errorIssues.length }})</span>
        </div>

        <div class="space-y-1.5">
          <div
            v-for="(issue, idx) in errorIssues"
            :key="idx"
            class="group rounded-lg border border-rose-200 bg-rose-50/60 p-2.5 text-xs text-rose-900 transition-all hover:border-rose-400 dark:border-rose-500/30 dark:bg-slate-900/90 dark:text-rose-200 dark:hover:border-rose-500/60"
          >
            <div class="flex items-start justify-between gap-1">
              <span class="text-[11px] leading-relaxed">{{ issue.pesan }}</span>
              <button
                v-if="issue.sel && issue.sel.length > 0"
                @click="jumpToIssue(issue)"
                class="shrink-0 rounded bg-rose-200 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 hover:bg-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:hover:bg-rose-500/30 transition-colors"
                title="Tunjukkan sel di jadwal"
              >
                Lompat
              </button>
            </div>
            <div
              v-if="issue.sel && issue.sel.length > 0"
              class="mt-1 flex flex-wrap gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono"
            >
              <span
                v-for="(s, sIdx) in issue.sel"
                :key="sIdx"
                class="rounded bg-white dark:bg-slate-950 px-1 py-0.2 border border-slate-200 dark:border-transparent"
              >
                {{ s[0] }} {{ getSlotOperatorName(s[0], s[1]) }} ({{ s[2].replace('kelas:', '') }})
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Kategori: Peringatan & Sisa Beban Belum Diplot -->
      <div v-if="warningIssues.length > 0" class="space-y-2">
        <div class="flex items-center space-x-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <AlertTriangle class="h-3.5 w-3.5" />
          <span>Catatan Jadwal ({{ warningIssues.length }})</span>
        </div>

        <div class="space-y-1.5 max-h-72 overflow-y-auto">
          <div
            v-for="(issue, idx) in warningIssues"
            :key="idx"
            class="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-slate-900/80 dark:text-amber-200"
          >
            <div>{{ issue.pesan }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 2: Daftar Kode & Guru (Pencarian Cepat) -->
    <div v-else id="code-panel-content" role="tabpanel" class="flex flex-1 flex-col overflow-hidden p-3">
      <!-- Search Input -->
      <div class="relative mb-3">
        <Search class="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
        <label for="issue-code-search" class="sr-only">Cari kode atau guru</label>
        <input
          id="issue-code-search"
          v-model="searchQuery"
          type="text"
          placeholder="Cari mapel, kode, guru..."
          class="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-500"
        />
      </div>

      <!-- List Kode Penugasan -->
      <div class="flex-1 overflow-y-auto space-y-2 pr-1">
        <div
          v-if="filteredPenugasan.length === 0"
          class="p-6 text-center text-xs text-slate-400 dark:text-slate-500"
        >
          {{ store.proyek.master.penugasan.length ? 'Tidak ada hasil. Coba kode atau nama guru lain.' : 'Tambahkan penugasan di menu Beban Mengajar agar kode muncul di sini.' }}
        </div>

        <div
          v-for="p in filteredPenugasan"
          :key="p.id"
          :class="[
            'group rounded-xl border p-3 transition-all',
            uiStore.highlightedGuruId === p.guru_id
              ? 'border-amber-400 bg-amber-50 dark:border-amber-400/60 dark:bg-amber-500/10'
              : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700'
          ]"
        >
          <div class="flex items-center justify-between mb-1.5">
            <span class="rounded bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/30 px-2 py-0.5 font-mono text-xs font-bold">
              Kode: {{ p.kode }}
            </span>
            <span class="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {{ getTerpasangCount(p) }} / {{ getTotalBeban(p) }} JP
            </span>
          </div>

          <div class="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            {{ p.mapel }}
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate mb-2">
            {{ getGuruName(p.guru_id) }}
          </div>

          <!-- Aksi Cepat Kode -->
          <div class="flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 pt-2 text-[10px]">
            <button
              @click="toggleHighlightGuru(p.guru_id)"
              :class="[
                'flex items-center space-x-1 rounded px-2 py-1 transition-colors',
                uiStore.highlightedGuruId === p.guru_id
                  ? 'bg-amber-200 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 font-semibold'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              ]"
            >
              <Eye class="h-3 w-3" />
              <span>{{ uiStore.highlightedGuruId === p.guru_id ? 'Lepas Sorot' : 'Sorot Guru' }}</span>
            </button>

            <button
              @click="applyCodeToSelectedCell(p.kode)"
              :disabled="!canApplyCodeToCell(uiStore.selectedCell)"
              class="flex items-center space-x-1 rounded bg-emerald-600 px-2 py-1 text-white hover:bg-emerald-500 transition-colors shadow-sm disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-500"
              :title="canApplyCodeToCell(uiStore.selectedCell) ? 'Isi kode ini ke sel yang sedang aktif di kisi jadwal' : 'Pilih sel jadwal terlebih dahulu'"
            >
              <PlusCircle class="h-3 w-3" />
              <span>{{ canApplyCodeToCell(uiStore.selectedCell) ? 'Isi ke Sel' : 'Pilih Sel Dulu' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
