<script setup lang="ts">
import { computed, watch } from 'vue'
import { UserCheck, Calendar, Ban, ArrowUpRight, Users } from 'lucide-vue-next'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore } from '../../stores/uiStore'
import { getGuruCode } from '@core/guru-codes'
import { getContrastTextColor, getTeacherWeeklySchedule } from '@core/schedule-insights'
import { getSlotOperatorLabel } from '@core/session-config'

const store = useScheduleStore()
const uiStore = useUiStore()

const guruList = computed(() => store.proyek.master.guru)

// Pastikan selalu ada guru terpilih jika daftar guru tidak kosong
watch(
  guruList,
  (list) => {
    if (list.length === 0) {
      uiStore.selectedTeacherViewId = null
      return
    }
    const exists = list.some((g) => g.id === uiStore.selectedTeacherViewId)
    if (!exists) {
      uiStore.selectedTeacherViewId = list[0].id
    }
  },
  { immediate: true }
)

const activeHariList = computed(() =>
  Object.entries(store.proyek.struktur_waktu.hari)
    .filter(([, h]) => h.aktif)
    .map(([nama, h]) => ({ nama, judul: h.judul || nama, slots: h.slots }))
)

// Kumpulan baris slot KBM unik terurut berdasarkan struktur hari aktif
const kbmRowHeaders = computed(() => {
  const seen = new Map<string, { id: string; label: string; waktu: string }>()
  for (const hari of activeHariList.value) {
    let ordinal = 0
    for (const slot of hari.slots) {
      if (slot.tipe !== 'kbm') continue
      ordinal++
      if (!seen.has(slot.id)) {
        seen.set(slot.id, {
          id: slot.id,
          label: getSlotOperatorLabel(slot, ordinal),
          waktu: slot.waktu[0] || ''
        })
      }
    }
  }
  return Array.from(seen.values())
})

const weeklySummary = computed(() => {
  if (!uiStore.selectedTeacherViewId) return null
  return getTeacherWeeklySchedule(store.proyek, uiStore.selectedTeacherViewId)
})

function hasSlotInDay(hariNama: string, slotId: string): boolean {
  const hari = store.proyek.struktur_waktu.hari[hariNama]
  return Boolean(hari?.slots.some((s) => s.id === slotId && s.tipe === 'kbm'))
}

function isUnavailable(hariNama: string, slotId: string): boolean {
  return Boolean(weeklySummary.value?.unavailableSlots[hariNama]?.includes(slotId))
}

function jumpToMatrixCell(hari: string, slotId: string, kelasId: string): void {
  uiStore.setGridViewMode('matrix')
  uiStore.setSelectedHariFilter('all')
  uiStore.setGridDensity('compact')
  uiStore.setSelectedCell({ hari, slotId, kelasId })
  if (uiStore.selectedTeacherViewId) {
    uiStore.setHighlightedGuru(uiStore.selectedTeacherViewId)
  }
  setTimeout(() => {
    const el = document.getElementById(`cell-${hari}-${slotId}-${kelasId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
  }, 80)
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden bg-slate-50 dark:bg-slate-900">
    <!-- Empty State jika belum ada guru -->
    <div
      v-if="guruList.length === 0"
      class="flex flex-1 items-center justify-center p-8"
    >
      <div class="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
        <Users class="mx-auto mb-3 h-9 w-9 text-slate-400 dark:text-slate-500" aria-hidden="true" />
        <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Belum Ada Data Guru</h3>
        <p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Tambahkan daftar guru terlebih dahulu untuk melihat jadwal mingguan per guru.
        </p>
        <button
          type="button"
          @click="uiStore.setActiveTab('guru')"
          class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors"
        >
          <span>Buka Menu Guru & Izin</span>
        </button>
      </div>
    </div>

    <!-- Konten Jadwal Per Guru -->
    <template v-else-if="weeklySummary && weeklySummary.guru">
      <!-- Bar Pemilih Guru & Ringkasan Beban -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950/80">
        <div class="flex flex-wrap items-center gap-3">
          <div
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold shadow-xs"
            :style="{
              backgroundColor: weeklySummary.guru.warna_badge || '#047857',
              color: getContrastTextColor(weeklySummary.guru.warna_badge || '#047857')
            }"
          >
            {{ getGuruCode(weeklySummary.guru).slice(0, 3) }}
          </div>
          <div>
            <label for="teacher-view-select" class="sr-only">Pilih guru untuk dilihat jadwalnya</label>
            <select
              id="teacher-view-select"
              v-model="uiStore.selectedTeacherViewId"
              class="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option v-for="g in guruList" :key="g.id" :value="g.id">
                [{{ getGuruCode(g) }}] {{ g.nama }}
              </option>
            </select>
            <p class="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {{ weeklySummary.guru.jabatan || 'Guru Pengampu' }}
              <span v-if="weeklySummary.assignments.length > 0">
                · Mapel: {{ weeklySummary.assignments.map((a) => `${a.mapel} (${a.kode})`).join(', ') }}
              </span>
            </p>
          </div>
        </div>

        <!-- Ringkasan JP Mingguan -->
        <div class="flex items-center gap-2 text-xs tabular-nums">
          <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900">
            <span class="text-slate-600 dark:text-slate-400">Terjadwal: </span>
            <span
              :class="[
                'font-mono font-bold',
                weeklySummary.totalScheduledJp > weeklySummary.totalTargetJp
                  ? 'text-rose-700 dark:text-rose-400'
                  : weeklySummary.totalScheduledJp < weeklySummary.totalTargetJp
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              ]"
            >
              {{ weeklySummary.totalScheduledJp }} / {{ weeklySummary.totalTargetJp }} JP
            </span>
          </div>
          <button
            type="button"
            @click="
              uiStore.setHighlightedGuru(weeklySummary.guru.id);
              uiStore.setGridViewMode('matrix')
            "
            class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition-colors"
          >
            <UserCheck class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sorot di Matriks</span>
          </button>
        </div>
      </div>

      <!-- Tabel Jadwal Mingguan Guru (Sesi x Hari) -->
      <div class="flex-1 overflow-auto p-4">
        <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950/60">
          <table class="w-full min-w-[680px] border-separate border-spacing-0 text-xs">
            <thead>
              <tr class="bg-slate-100 dark:bg-slate-950">
                <th class="w-28 border-b border-r border-slate-200 px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  Sesi / Jam
                </th>
                <th
                  v-for="hari in activeHariList"
                  :key="hari.nama"
                  class="border-b border-r last:border-r-0 border-slate-200 px-3 py-2.5 text-center text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:border-slate-800 dark:text-emerald-400"
                >
                  {{ hari.nama }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in kbmRowHeaders" :key="row.id">
                <td class="border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/70">
                  <div class="font-bold text-slate-800 dark:text-slate-200">{{ row.label }}</div>
                  <div class="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                    {{ row.waktu.split('-')[0] || '' }}
                  </div>
                </td>

                <td
                  v-for="hari in activeHariList"
                  :key="`${hari.nama}-${row.id}`"
                  class="border-b border-r last:border-r-0 border-slate-200 p-1.5 align-top dark:border-slate-800"
                >
                  <!-- Slot tidak ada pada hari ini (misal Jumat lebih pendek) -->
                  <div
                    v-if="!hasSlotInDay(hari.nama, row.id)"
                    class="flex h-14 items-center justify-center rounded-lg bg-slate-100/70 text-[11px] text-slate-500 dark:bg-slate-900/60 dark:text-slate-500"
                  >
                    —
                  </div>

                  <!-- Slot bentrok atau berisi jadwal mengajar -->
                  <div
                    v-else-if="weeklySummary.slots[hari.nama]?.[row.id]?.length"
                    class="space-y-1"
                  >
                    <button
                      v-for="(entry, eIdx) in weeklySummary.slots[hari.nama][row.id]"
                      :key="`${entry.kelasId}-${entry.kode}-${eIdx}`"
                      type="button"
                      @click="jumpToMatrixCell(hari.nama, row.id, entry.kelasId)"
                      :class="[
                        'group flex w-full flex-col rounded-lg border p-2 text-left transition-colors',
                        weeklySummary.slots[hari.nama][row.id].length > 1 || isUnavailable(hari.nama, row.id)
                          ? 'border-rose-400 bg-rose-50 text-rose-900 hover:bg-rose-100 dark:border-rose-500/60 dark:bg-rose-950/50 dark:text-rose-200'
                          : 'border-emerald-200 bg-emerald-50/70 text-slate-900 hover:bg-emerald-100/80 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-slate-100 dark:hover:bg-emerald-900/50'
                      ]"
                      :style="
                        entry.warna && weeklySummary.slots[hari.nama][row.id].length === 1 && !isUnavailable(hari.nama, row.id)
                          ? { borderLeftWidth: '3px', borderLeftColor: entry.warna }
                          : undefined
                      "
                      :title="`Buka sel ${entry.kelasNama} (${hari.nama} ${row.label}) di Matriks Kelas`"
                    >
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-bold text-xs">{{ entry.kelasNama }}</span>
                        <span class="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold opacity-80">
                          {{ entry.kode }}
                          <ArrowUpRight class="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                        </span>
                      </div>
                      <span class="truncate text-[11px] text-slate-700 dark:text-slate-300">
                        {{ entry.mapel }}
                      </span>
                    </button>
                  </div>

                  <!-- Slot berhalangan (izin) -->
                  <div
                    v-else-if="isUnavailable(hari.nama, row.id)"
                    class="flex h-14 items-center justify-center gap-1 rounded-lg border border-dashed border-rose-300 bg-rose-50/60 text-[11px] font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-300"
                  >
                    <Ban class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Berhalangan</span>
                  </div>

                  <!-- Slot kosong (tersedia) -->
                  <div
                    v-else
                    class="flex h-14 items-center justify-center rounded-lg border border-dashed border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400"
                  >
                    Kosong
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
          <Calendar class="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span>Klik kartu kelas mana saja untuk langsung melompat ke sel terkait pada Matriks Kelas.</span>
        </p>
      </div>
    </template>
  </div>
</template>
