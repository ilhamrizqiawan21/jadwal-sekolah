<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import {
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Copy,
  Scissors,
  RotateCcw,
  RotateCw,
  Search,
  PanelLeftOpen,
  PanelRightOpen,
  PanelRightClose,
  Maximize2,
  Minimize2,
  Palette,
  Users,
  GraduationCap,
  FileText,
  UserCheck,
  Table2,
  X,
  ArrowLeftRight
} from 'lucide-vue-next'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore, SelectedCell } from '../../stores/uiStore'
import { parseCellJP, cellTextJP, ambilTokenAktif } from '@core/cell-parser'
import { SlotJam, Penugasan } from '@core/types'
import { getGuruCode, getGuruCodes } from '@core/guru-codes'
import { getSlotOperatorLabel } from '@core/session-config'
import { evaluateCellSwap, findAvailableTeachersAtSlot, getPenugasanGuruIds } from '@core/schedule-insights'
import TeacherScheduleView from './TeacherScheduleView.vue'

const store = useScheduleStore()
const uiStore = useUiStore()

// State lokal editing sel
const editingCell = ref<SelectedCell | null>(null)
const editingText = ref<string>('')
const inputRef = ref<HTMLInputElement | HTMLInputElement[] | null>(null)
const clipboardText = ref<string>('')

function getInputEl(): HTMLInputElement | null {
  if (!inputRef.value) return null
  if (Array.isArray(inputRef.value)) {
    return (inputRef.value[0] as HTMLInputElement) || null
  }
  return inputRef.value as HTMLInputElement
}

// State lokal autocomplete saran kode inline (ADR-0008)
interface SaranKode {
  kode: string
  guruNama: string
  mapel: string
  sisaJp: number
  targetKelasJp: number
}
const showSuggestions = ref(false)
const suggestionList = ref<SaranKode[]>([])
const activeSuggestionIndex = ref(-1)
const suggestionPos = ref<{ top: number; left: number } | null>(null)
const showAvailableTeachersPopover = ref(false)

// State Tukar Sel (Swap Mode) & Drag-and-Drop Cerdas
const swapSourceCell = ref<SelectedCell | null>(null)
const dragSourceCell = ref<SelectedCell | null>(null)
const hoveredDropTarget = ref<SelectedCell | null>(null)

const activeTransferSource = computed<SelectedCell | null>(
  () => dragSourceCell.value || swapSourceCell.value
)

const hoveredDropEvaluation = computed(() => {
  if (!activeTransferSource.value || !hoveredDropTarget.value) return null
  return evaluateCellSwap(store.proyek, activeTransferSource.value, hoveredDropTarget.value)
})

function isSameCell(a: SelectedCell | null, hari: string, slotId: string, kelasId: string): boolean {
  return Boolean(a && a.hari === hari && a.slotId === slotId && a.kelasId === kelasId)
}

function toggleSwapMode(): void {
  if (swapSourceCell.value) {
    swapSourceCell.value = null
    hoveredDropTarget.value = null
    return
  }
  if (!uiStore.selectedCell) return
  swapSourceCell.value = { ...uiStore.selectedCell }
}

function cancelSwapMode(): void {
  swapSourceCell.value = null
  dragSourceCell.value = null
  hoveredDropTarget.value = null
}

function executeTransfer(source: SelectedCell, target: SelectedCell): void {
  if (isSameCell(source, target.hari, target.slotId, target.kelasId)) {
    cancelSwapMode()
    return
  }
  const evalBefore = evaluateCellSwap(store.proyek, source, target)
  store.swapCells(source, target)
  uiStore.setSelectedCell({ ...target })
  cancelSwapMode()
  if (!evalBefore.safe && evalBefore.reasons.length > 0) {
    showToast(evalBefore.reasons[0])
  }
}

function onCellDragStart(event: DragEvent, hari: string, slotId: string, kelasId: string): void {
  if (editingCell.value || !getCellRaw(hari, slotId, kelasId)) {
    event.preventDefault()
    return
  }
  dragSourceCell.value = { hari, slotId, kelasId }
  swapSourceCell.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', getCellRaw(hari, slotId, kelasId))
  }
}

function onCellDragOver(event: DragEvent, hari: string, slotId: string, kelasId: string): void {
  if (!dragSourceCell.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  if (!isSameCell(hoveredDropTarget.value, hari, slotId, kelasId)) {
    hoveredDropTarget.value = { hari, slotId, kelasId }
  }
}

function onCellDrop(event: DragEvent, hari: string, slotId: string, kelasId: string): void {
  if (!dragSourceCell.value) return
  event.preventDefault()
  executeTransfer(dragSourceCell.value, { hari, slotId, kelasId })
}

function onCellDragEnd(): void {
  dragSourceCell.value = null
  hoveredDropTarget.value = null
}

// Toast bentrok
const toastMessage = ref<string | null>(null)
let toastTimer: any = null

function showToast(msg: string): void {
  toastMessage.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = null
  }, 3500)
}

// Daftar kelas terurut
const kelasList = computed(() => store.proyek.master.kelas)

// Hari-hari aktif KBM
const activeHariList = computed(() => {
  return Object.entries(store.proyek.struktur_waktu.hari)
    .filter(([_, d]) => d.aktif)
    .map(([hari, d]) => ({
      nama: hari,
      judul: d.judul || hari.toUpperCase(),
      slots: d.slots
    }))
})

// Set kumpulan kode yang dikenal
const knownCodes = computed(() => {
  return new Set(store.proyek.master.penugasan.map((p) => p.kode.toUpperCase()))
})

// Indeks peta masalah per sel untuk lookup instan O(1)
const issuesByCellKey = computed(() => {
  const map: Record<string, string[]> = {}
  for (const issue of store.hasilPemeriksaan.masalah) {
    if (issue.sel && issue.sel.length > 0) {
      for (const s of issue.sel) {
        const key = `${s[0]}#${s[1]}#${s[2]}`
        if (!map[key]) map[key] = []
        map[key].push(issue.pesan)
      }
    }
  }
  return map
})

// Peta penugasan berdasarkan kode untuk warna sel
const penugasanByCode = computed(() => {
  const map: Record<string, { warna?: string; guru_id?: string; guru_ids?: string[] }> = {}
  for (const p of store.proyek.master.penugasan) {
    map[p.kode.toUpperCase()] = {
      warna: p.warna_sel || p.warna,
      guru_id: p.guru_id,
      guru_ids: p.guru_ids
    }
  }
  return map
})

function getPrimaryCellColor(hari: string, slotId: string, kelasId: string): string | null {
  if (!uiStore.showCellColors) return null
  const cell = store.getCell(hari, slotId, kelasId)
  const firstCode = cell[0]?.[0] || cell[1]?.[0]
  if (!firstCode) return null
  return penugasanByCode.value[firstCode.toUpperCase()]?.warna || null
}

function getCellAccentStyle(hari: string, slotId: string, kelasId: string): Record<string, string> | undefined {
  if (hasClash(hari, slotId, kelasId) || isHighlighted(hari, slotId, kelasId)) return undefined
  const color = getPrimaryCellColor(hari, slotId, kelasId)
  if (!color) return undefined
  return {
    boxShadow: `inset 3px 0 0 0 ${color}`
  }
}

function getCellStateClasses(hari: string, slotId: string, kelasId: string): string {
  const isSelected =
    uiStore.selectedCell?.hari === hari &&
    uiStore.selectedCell?.slotId === slotId &&
    uiStore.selectedCell?.kelasId === kelasId

  // Status Drag-and-Drop / Mode Tukar Sel (sorot asal & target valid/bentrok)
  if (isSameCell(activeTransferSource.value, hari, slotId, kelasId)) {
    return 'bg-indigo-100 text-indigo-950 dark:bg-indigo-500/25 dark:text-indigo-100 ring-2 ring-indigo-600 dark:ring-indigo-400 ring-inset z-10'
  }
  if (
    activeTransferSource.value &&
    isSameCell(hoveredDropTarget.value, hari, slotId, kelasId) &&
    hoveredDropEvaluation.value
  ) {
    return hoveredDropEvaluation.value.safe
      ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100 ring-2 ring-emerald-600 dark:ring-emerald-400 ring-inset z-10'
      : 'bg-rose-100 text-rose-950 dark:bg-rose-500/30 dark:text-rose-100 ring-2 ring-rose-600 dark:ring-rose-400 ring-inset z-10'
  }

  if (hasClash(hari, slotId, kelasId)) {
    return isSelected
      ? 'bg-rose-100 text-rose-900 dark:bg-rose-500/25 dark:text-rose-200 ring-2 ring-rose-600 ring-inset font-bold z-10'
      : 'bg-rose-50 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300 ring-2 ring-rose-500/90 ring-inset font-bold'
  }
  if (isHighlighted(hari, slotId, kelasId)) {
    return isSelected
      ? 'bg-amber-100 text-amber-950 dark:bg-amber-400/30 dark:text-amber-100 ring-2 ring-amber-600 dark:ring-amber-400 ring-inset z-10'
      : 'bg-amber-50 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200 ring-2 ring-amber-500/80 dark:ring-amber-400/80 ring-inset'
  }
  if (isSelected) {
    return 'bg-emerald-50 text-emerald-950 dark:bg-emerald-500/20 dark:text-white ring-2 ring-emerald-600 dark:ring-emerald-400 ring-inset z-10'
  }
  return 'bg-white hover:bg-slate-50 dark:bg-slate-900/60 dark:hover:bg-slate-800/70'
}

// Ringkasan sel aktif untuk Status Bar bawah
const selectedCellSummary = computed(() => {
  const cur = uiStore.selectedCell
  if (!cur) return null
  const kelas = kelasList.value.find((k) => k.id === cur.kelasId)
  const hariData = store.proyek.struktur_waktu.hari[cur.hari]
  const slotIdx = hariData?.slots.findIndex((s) => s.id === cur.slotId) ?? -1
  const slot = slotIdx >= 0 ? hariData?.slots[slotIdx] : undefined
  const slotLabel = slot && hariData ? getSlotOperatorLabel(slot, getKbmOrdinal(hariData.slots, slotIdx)) : cur.slotId
  const waktu = slot?.waktu?.length
    ? slot.waktu.length > 1
      ? `${slot.waktu[0].split('-')[0]}-${slot.waktu[slot.waktu.length - 1].split('-')[1] || ''}`
      : slot.waktu[0]
    : ''
  const raw = getCellRaw(cur.hari, cur.slotId, cur.kelasId)
  const details = getCellTokenDetails(raw)
  const availability = findAvailableTeachersAtSlot(store.proyek, cur.hari, cur.slotId)
  return {
    hari: cur.hari,
    slotId: cur.slotId,
    slotLabel,
    waktu,
    kelasNama: kelas?.nama || cur.kelasId,
    raw,
    details,
    availability
  }
})

function formatShortDay(hari: string): string {
  const map: Record<string, string> = {
    senin: 'Sen',
    selasa: 'Sel',
    rabu: 'Rab',
    kamis: 'Kam',
    jumat: 'Jum',
    sabtu: 'Sab',
    minggu: 'Min'
  }
  return map[hari.toLowerCase()] || hari.slice(0, 3)
}

// Peta nama guru untuk tampilan saran autocomplete
const namaGuruMap = computed(() => {
  const map = new Map<string, string>()
  for (const g of store.proyek.master.guru) map.set(g.id, g.nama)
  return map
})

const guruById = computed(() => store.proyek.master.guru)

// Jumlah error & total masalah untuk badge toolbar
const errorCount = computed(() => {
  return store.hasilPemeriksaan.masalah.filter((m) => m.tingkat === 'error').length
})
const totalIssueCount = computed(() => {
  return store.hasilPemeriksaan.masalah.length
})

// Daftar hari yang ditampilkan (filter per hari untuk tampilan fokus & besar)
const displayedHariList = computed(() => {
  if (!uiStore.selectedHariFilter || uiStore.selectedHariFilter === 'all') {
    return activeHariList.value
  }
  return activeHariList.value.filter(
    (h) => h.nama.toLowerCase() === uiStore.selectedHariFilter.toLowerCase()
  )
})

function getKbmOrdinal(slots: SlotJam[], slotIndex: number): number {
  return slots.slice(0, slotIndex + 1).filter((slot) => slot.tipe === 'kbm').length
}

// Cek apakah mode tampilan besar & fokus aktif
const isLargeView = computed(() => uiStore.gridDensity === 'large')

// Peta detail penugasan untuk tampilan sel mode besar (kode -> mapel, guru, warna)
const penugasanDetailsByCode = computed(() => {
  const map = new Map<string, { mapel: string; guru: string; guruKode: string; warna?: string }>()
  for (const p of store.proyek.master.penugasan) {
    const gids = p.guru_ids && p.guru_ids.length > 0 ? p.guru_ids : (p.guru_id ? [p.guru_id] : [])
    const guru = gids.map((id) => namaGuruMap.value.get(id) || '').filter(Boolean).join(' & ')
    const guruKode = getGuruCodes(guruById.value, gids)
    map.set(p.kode.toUpperCase(), {
      mapel: p.mapel,
      guru,
      guruKode,
      warna: p.warna_sel
    })
  }
  return map
})

// Ambil detail token kode untuk ditampilkan di sel mode besar
function getCellTokenDetails(raw: string): Array<{ kode: string; mapel: string; guru: string; guruKode: string }> {
  if (!raw) return []
  const tokens = raw.split(/[\s/|]+/).map((t) => t.trim().toUpperCase()).filter(Boolean)
  return tokens.map((token) => {
    const detail = penugasanDetailsByCode.value.get(token)
    return {
      kode: token,
      mapel: detail?.mapel || '',
      guru: detail?.guru || '',
      guruKode: detail?.guruKode || ''
    }
  })
}

function getCellGuruCodes(raw: string): string {
  return Array.from(new Set(getCellTokenDetails(raw).map((detail) => detail.guruKode).filter(Boolean))).join(' / ')
}

// Fungsi ganti filter hari & otomatis sesuaikan sel aktif serta densitas
function selectHariFilter(hari: string): void {
  uiStore.setSelectedHariFilter(hari)
  if (hari !== 'all') {
    // Mode harian otomatis membesarkan sel agar fokus dan nyaman
    uiStore.setGridDensity('large')
    const targetHari = activeHariList.value.find((h) => h.nama.toLowerCase() === hari.toLowerCase())
    if (targetHari) {
      const firstKbm = targetHari.slots.find((s) => s.tipe === 'kbm')
      const firstKelas = kelasList.value[0]
      if (firstKbm && firstKelas) {
        if (uiStore.selectedCell?.hari.toLowerCase() !== hari.toLowerCase()) {
          selectCell(targetHari.nama, firstKbm.id, firstKelas.id)
        }
      }
    }
  } else {
    uiStore.setGridDensity('compact')
  }
}

function getSisaJpKelas(p: Penugasan, kelasId?: string): number {
  if (!kelasId) {
    const totalBeban = Object.values(p.beban).reduce((sum, b) => sum + (b || 0), 0)
    let terpasangTotal = 0
    for (const k of store.proyek.master.kelas) {
      terpasangTotal += store.terpasang[`${p.kode.toUpperCase()}:${k.id}`] || 0
    }
    return totalBeban - terpasangTotal
  }
  const target = p.beban[kelasId] || 0
  const terpasang = store.terpasang[`${p.kode.toUpperCase()}:${kelasId}`] || 0
  return target - terpasang
}

// Filter kandidat saran dari penugasan: prefix match kode, atau substring match nama guru/mapel
function computeSuggestions(token: string): SaranKode[] {
  const q = token.trim().toUpperCase()
  if (!q) return []

  const activeKelasId = editingCell.value?.kelasId
  const matched: Array<{ p: Penugasan; guruNama: string; prefixMatch: boolean }> = []

  for (const p of store.proyek.master.penugasan) {
    const kodeUpper = p.kode.toUpperCase()
    const gids = p.guru_ids && p.guru_ids.length > 0 ? p.guru_ids : (p.guru_id ? [p.guru_id] : [])
    const guruNama = gids.map((id) => namaGuruMap.value.get(id) || '?').join(' & ')

    const prefixMatch = kodeUpper.startsWith(q)
    const guruMatch = guruNama.toUpperCase().includes(q)
    const mapelMatch = p.mapel.toUpperCase().includes(q)

    if (prefixMatch || guruMatch || mapelMatch) {
      matched.push({ p, guruNama, prefixMatch })
    }
  }

  matched.sort((a, b) => {
    if (a.prefixMatch !== b.prefixMatch) return a.prefixMatch ? -1 : 1
    return a.p.kode.localeCompare(b.p.kode)
  })

  // Hitung sisa JP hanya untuk 8 kandidat terpilih (optimasi beban & spesifik kelas aktif)
  return matched.slice(0, 8).map((m) => ({
    kode: m.p.kode,
    guruNama: m.guruNama,
    mapel: m.p.mapel,
    sisaJp: getSisaJpKelas(m.p, activeKelasId),
    targetKelasJp: activeKelasId ? (m.p.beban[activeKelasId] || 0) : 0
  }))
}

function closeSuggestions(): void {
  showSuggestions.value = false
  suggestionList.value = []
  activeSuggestionIndex.value = -1
  suggestionPos.value = null
}

function updateSuggestionPosition(): void {
  const el = getInputEl()
  if (!el) {
    suggestionPos.value = null
    return
  }
  const rect = el.getBoundingClientRect()
  const DROPDOWN_HEIGHT = 240
  const DROPDOWN_WIDTH = 256
  let top = rect.bottom + 2
  let left = rect.left

  // Jika meluap ke bawah viewport, render di atas input sel
  if (top + DROPDOWN_HEIGHT > window.innerHeight && rect.top > DROPDOWN_HEIGHT) {
    top = Math.max(8, rect.top - DROPDOWN_HEIGHT - 2)
  }
  // Jika meluap ke kanan viewport, geser ke kiri
  if (left + DROPDOWN_WIDTH > window.innerWidth) {
    left = Math.max(8, window.innerWidth - DROPDOWN_WIDTH - 8)
  }

  suggestionPos.value = { top, left }
}

// Dipanggil setiap keystroke di input sel (lihat ADR-0008) — hanya filter
// atas computed yang sudah ter-cache, menjaga Tier 1 NFR < 5ms (ADR-0007).
function onCellInput(): void {
  const el = getInputEl()
  const caret = el ? el.selectionStart ?? editingText.value.length : editingText.value.length
  const { token } = ambilTokenAktif(editingText.value, caret)
  const sugg = computeSuggestions(token)
  const exactSingle = sugg.length === 1 && sugg[0].kode.toUpperCase() === token.trim().toUpperCase()

  if (!token.trim() || sugg.length === 0 || exactSingle) {
    closeSuggestions()
    return
  }

  suggestionList.value = sugg
  activeSuggestionIndex.value = -1
  updateSuggestionPosition()
  showSuggestions.value = true
}

// Menerapkan saran terpilih: ganti hanya token yang sedang diketik, sisa isi sel tetap
function applySuggestion(item: SaranKode | undefined): void {
  const el = getInputEl()
  if (!item || !el) {
    closeSuggestions()
    return
  }
  const caret = el.selectionStart ?? editingText.value.length
  const { start, end } = ambilTokenAktif(editingText.value, caret)
  const before = editingText.value.slice(0, start)
  const after = editingText.value.slice(end)
  editingText.value = `${before}${item.kode}${after}`
  closeSuggestions()

  nextTick(() => {
    const input = getInputEl()
    const newCaret = before.length + item.kode.length
    input?.setSelectionRange(newCaret, newCaret)
    input?.focus()
  })
}

function getCellRaw(hari: string, slotId: string, kelasId: string): string {
  const cell = store.getCell(hari, slotId, kelasId)
  const slot = store.proyek.struktur_waktu.hari[hari]?.slots.find(s => s.id === slotId)
  return cellTextJP(slot?.jp.length === 1 ? cell.slice(0, 1) : cell)
}

function hasClash(hari: string, slotId: string, kelasId: string): boolean {
  const key = `${hari}#${slotId}#${kelasId}`
  return Boolean(issuesByCellKey.value[key] && issuesByCellKey.value[key].length > 0)
}

function getClashTooltip(hari: string, slotId: string, kelasId: string): string {
  const key = `${hari}#${slotId}#${kelasId}`
  return issuesByCellKey.value[key]?.join('\n') || ''
}

function getCellTooltip(hari: string, slotId: string, kelasId: string): string {
  const raw = getCellRaw(hari, slotId, kelasId)
  const guruCodes = getCellGuruCodes(raw)
  const clash = getClashTooltip(hari, slotId, kelasId)
  const lines: string[] = []
  if (guruCodes) lines.push(`Kode guru: ${guruCodes}`)
  if (clash) lines.push(clash)
  return lines.join('\n')
}

function isHighlighted(hari: string, slotId: string, kelasId: string): boolean {
  if (!uiStore.highlightedGuruId) return false
  const cell = store.getCell(hari, slotId, kelasId)
  const allCodes = [...(cell[0] || []), ...(cell[1] || [])]
  for (const c of allCodes) {
    const p = penugasanByCode.value[c.toUpperCase()]
    if (p) {
      if (p.guru_id === uiStore.highlightedGuruId) return true
      if (p.guru_ids && p.guru_ids.includes(uiStore.highlightedGuruId)) return true
    }
  }
  return false
}

// ------------------------------------------------------------- Seleksi & Navigasi
function selectCell(hari: string, slotId: string, kelasId: string): void {
  if (editingCell.value) {
    commitEdit()
  }
  if (swapSourceCell.value) {
    executeTransfer(swapSourceCell.value, { hari, slotId, kelasId })
    return
  }
  uiStore.setSelectedCell({ hari, slotId, kelasId })
}

function startEditing(hari: string, slotId: string, kelasId: string, initialChar?: string): void {
  uiStore.setSelectedCell({ hari, slotId, kelasId })
  editingCell.value = { hari, slotId, kelasId }
  const current = getCellRaw(hari, slotId, kelasId)
  editingText.value = initialChar !== undefined ? initialChar : current
  closeSuggestions()

  nextTick(() => {
    const input = getInputEl()
    if (!input) return
    input.focus()
    if (initialChar !== undefined) {
      // Letakkan kursor di akhir karakter pertama agar ketikan berikutnya tidak menimpa huruf pertama
      const len = editingText.value.length
      input.setSelectionRange(len, len)
      onCellInput()
    } else {
      input.select()
    }
  })
}

function commitPendingEdit(): void {
  const cell = editingCell.value
  if (cell && editingText.value !== getCellRaw(cell.hari, cell.slotId, cell.kelasId)) {
    commitEdit()
  }
}

defineExpose({ commitPendingEdit })

function commitEdit(): void {
  if (!editingCell.value) return
  const { hari, slotId, kelasId } = editingCell.value
  const prevClashCount = store.hasilPemeriksaan.masalah.length

  const parsed = parseCellJP(editingText.value, knownCodes.value)
  store.setCell(hari, slotId, kelasId, parsed)

  // Cek apakah ada bentrok baru tercipta
  const newClashCount = store.hasilPemeriksaan.masalah.length
  if (newClashCount > prevClashCount) {
    const key = `${hari}#${slotId}#${kelasId}`
    const cellIssues = issuesByCellKey.value[key]
    if (cellIssues && cellIssues.length > 0) {
      showToast(cellIssues[0])
    }
  }

  editingCell.value = null
  closeSuggestions()
}

function cancelEdit(): void {
  editingCell.value = null
  closeSuggestions()
}

// Navigasi Keyboard
function handleKeyDown(event: KeyboardEvent): void {
  // Jika fokus sedang di input teks, textarea, select, atau modal wizard terbuka, jangan bajak input
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return
  }
  if (uiStore.isWizardOpen || uiStore.isCommandPaletteOpen) return
  if (uiStore.gridViewMode !== 'matrix') return

  // Jika sedang edit teks di input sel, biarkan Enter / Tab / Escape dihandle di input
  if (editingCell.value) return

  // Pintasan ganti filter hari (dapat dipanggil kapan saja tanpa harus ada sel aktif)
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    if (event.key === '1') {
      event.preventDefault()
      selectHariFilter('all')
      return
    }
    const dayIdx = parseInt(event.key, 10) - 2
    if (dayIdx >= 0 && dayIdx < activeHariList.value.length) {
      event.preventDefault()
      selectHariFilter(activeHariList.value[dayIdx].nama)
      return
    }
  }

  const cur = uiStore.selectedCell
  if (!cur) return

  // Mode Tukar Sel via Keyboard (Ctrl+Shift+X, Escape batal, Enter eksekusi)
  if (event.key === 'Escape' && swapSourceCell.value) {
    event.preventDefault()
    cancelSwapMode()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'x') {
    event.preventDefault()
    toggleSwapMode()
    return
  }
  if (event.key === 'Enter' && swapSourceCell.value) {
    event.preventDefault()
    executeTransfer(swapSourceCell.value, cur)
    return
  }

  // Pintasan Undo/Redo/Copy/Paste
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    store.undo()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    store.redo()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
    event.preventDefault()
    clipboardText.value = getCellRaw(cur.hari, cur.slotId, cur.kelasId)
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
    event.preventDefault()
    store.pasteCell(cur.hari, cur.slotId, cur.kelasId, clipboardText.value)
    return
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    store.clearCell(cur.hari, cur.slotId, cur.kelasId)
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    startEditing(cur.hari, cur.slotId, cur.kelasId)
    return
  }

  // Tombol Tab dan Shift+Tab
  if (event.key === 'Tab') {
    event.preventDefault()
    moveSelection(event.shiftKey ? 'ShiftTab' : 'Tab')
    return
  }

  // Tombol panah
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault()
    moveSelection(event.key)
    return
  }

  // Karakter alfanumerik biasa: langsung buka edit dengan karakter tersebut
  if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault()
    startEditing(cur.hari, cur.slotId, cur.kelasId, event.key)
  }
}

function moveSelection(direction: string): void {
  const cur = uiStore.selectedCell
  if (!cur) return

  // Flat list semua sel KBM pada hari yang sedang ditampilkan
  const allKbmSlots: Array<{ hari: string; slotId: string }> = []
  for (const h of displayedHariList.value) {
    for (const s of h.slots) {
      if (s.tipe === 'kbm') {
        allKbmSlots.push({ hari: h.nama, slotId: s.id })
      }
    }
  }

  const slotIdx = allKbmSlots.findIndex(
    (s) => s.hari === cur.hari && s.slotId === cur.slotId
  )
  const kelasIdx = kelasList.value.findIndex((k) => k.id === cur.kelasId)

  if (slotIdx === -1 || kelasIdx === -1) return

  let nextSlotIdx = slotIdx
  let nextKelasIdx = kelasIdx

  if (direction === 'ArrowUp' && slotIdx > 0) {
    nextSlotIdx--
  } else if (direction === 'ArrowDown' && slotIdx < allKbmSlots.length - 1) {
    nextSlotIdx++
  } else if (direction === 'ArrowLeft' && kelasIdx > 0) {
    nextKelasIdx--
  } else if (direction === 'ArrowRight' && kelasIdx < kelasList.value.length - 1) {
    nextKelasIdx++
  } else if (direction === 'Tab') {
    if (nextKelasIdx < kelasList.value.length - 1) {
      nextKelasIdx++
    } else if (nextSlotIdx < allKbmSlots.length - 1) {
      nextKelasIdx = 0
      nextSlotIdx++
    }
  } else if (direction === 'ShiftTab') {
    if (nextKelasIdx > 0) {
      nextKelasIdx--
    } else if (nextSlotIdx > 0) {
      nextKelasIdx = kelasList.value.length - 1
      nextSlotIdx--
    }
  }

  const targetSlot = allKbmSlots[nextSlotIdx]
  const targetKelas = kelasList.value[nextKelasIdx]
  if (targetSlot && targetKelas) {
    if (swapSourceCell.value) {
      uiStore.setSelectedCell({ hari: targetSlot.hari, slotId: targetSlot.slotId, kelasId: targetKelas.id })
      hoveredDropTarget.value = { hari: targetSlot.hari, slotId: targetSlot.slotId, kelasId: targetKelas.id }
    } else {
      selectCell(targetSlot.hari, targetSlot.slotId, targetKelas.id)
    }
    // Scroll view ke sel terpilih jika di luar viewport
    const el = document.getElementById(
      `cell-${targetSlot.hari}-${targetSlot.slotId}-${targetKelas.id}`
    )
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

// Tangani event keyboard input saat edit sel (termasuk navigasi dropdown saran, ADR-0008)
function onInputKeyDown(event: KeyboardEvent): void {
  if (showSuggestions.value && suggestionList.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (activeSuggestionIndex.value === -1) {
        activeSuggestionIndex.value = 0
      } else {
        activeSuggestionIndex.value = (activeSuggestionIndex.value + 1) % suggestionList.value.length
      }
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (activeSuggestionIndex.value <= 0) {
        activeSuggestionIndex.value = -1
      } else {
        activeSuggestionIndex.value--
      }
      return
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      if (activeSuggestionIndex.value >= 0 && activeSuggestionIndex.value < suggestionList.value.length) {
        applySuggestion(suggestionList.value[activeSuggestionIndex.value])
      }
      commitEdit()
      moveSelection(event.key === 'Enter' ? 'ArrowDown' : 'Tab')
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSuggestions()
      return
    }
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    commitEdit()
    moveSelection('ArrowDown')
  } else if (event.key === 'Tab') {
    event.preventDefault()
    commitEdit()
    moveSelection('Tab')
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelEdit()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div class="relative flex h-full w-full flex-col overflow-hidden bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100 select-none">
    <!-- Toolbar Kisi Jadwal Satu Baris Bersih -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/90 px-3 py-1.5 text-xs shrink-0">
      <!-- Kolom Kiri: Switcher Mode (Matriks vs Per Guru) & Filter Hari -->
      <div class="flex flex-wrap items-center gap-2">
        <!-- Switcher Matriks Kelas vs Jadwal Per Guru -->
        <div class="flex items-center rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="uiStore.setGridViewMode('matrix')"
            :class="[
              'flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
              uiStore.gridViewMode === 'matrix'
                ? 'bg-white text-emerald-800 shadow-xs dark:bg-emerald-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            ]"
            :aria-pressed="uiStore.gridViewMode === 'matrix'"
          >
            <Table2 class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Matriks</span>
          </button>
          <button
            type="button"
            @click="uiStore.setGridViewMode('teacher')"
            :class="[
              'flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
              uiStore.gridViewMode === 'teacher'
                ? 'bg-white text-emerald-800 shadow-xs dark:bg-emerald-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            ]"
            :aria-pressed="uiStore.gridViewMode === 'teacher'"
          >
            <UserCheck class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Per Guru</span>
          </button>
        </div>

        <!-- Segmented Tab Pemilih Hari (hanya di mode Matriks) -->
        <div
          v-if="uiStore.gridViewMode === 'matrix'"
          class="flex items-center gap-0.5 rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        >
          <button
            type="button"
            @click="selectHariFilter('all')"
            :class="[
              'rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors',
              uiStore.selectedHariFilter === 'all'
                ? 'bg-white text-emerald-800 shadow-xs dark:bg-emerald-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            ]"
            title="Tampilkan semua hari pembelajaran (Alt+1)"
            :aria-pressed="uiStore.selectedHariFilter === 'all'"
          >
            Semua
          </button>
          <button
            type="button"
            v-for="(hari, idx) in activeHariList"
            :key="hari.nama"
            @click="selectHariFilter(hari.nama)"
            :class="[
              'rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors capitalize',
              uiStore.selectedHariFilter.toLowerCase() === hari.nama.toLowerCase()
                ? 'bg-white text-emerald-800 shadow-xs dark:bg-emerald-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            ]"
            :title="`Fokus ke jadwal hari ${hari.nama} (Alt+${idx + 2})`"
            :aria-pressed="uiStore.selectedHariFilter.toLowerCase() === hari.nama.toLowerCase()"
          >
            <span class="hidden 2xl:inline">{{ hari.nama }}</span>
            <span class="2xl:hidden">{{ formatShortDay(hari.nama) }}</span>
          </button>
        </div>
      </div>

      <!-- Kolom Kanan: Ukuran Sel, Warna, Undo/Redo, & Panel Samping -->
      <div class="flex items-center space-x-1 text-slate-600 dark:text-slate-400 ml-auto">
        <template v-if="uiStore.gridViewMode === 'matrix'">
          <!-- Toggle Ukuran Tampilan Sel: Kompak vs Rincian -->
          <div class="flex items-center rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              @click="uiStore.setGridDensity('compact')"
              :class="[
                'flex items-center space-x-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                !isLargeView
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              ]"
              title="Tampilan kompak: lebih banyak sesi sekaligus"
              aria-label="Tampilan kompak"
              :aria-pressed="!isLargeView"
            >
              <Minimize2 class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="hidden 2xl:inline">Kompak</span>
            </button>
            <button
              type="button"
              @click="uiStore.setGridDensity('large')"
              :class="[
                'flex items-center space-x-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                isLargeView
                  ? 'bg-white text-emerald-800 shadow-xs dark:bg-emerald-700 dark:text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              ]"
              title="Tampilan rincian: perbesar sel untuk melihat nama mapel"
              aria-label="Tampilan rincian"
              :aria-pressed="isLargeView"
            >
              <Maximize2 class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="hidden 2xl:inline">Rincian</span>
            </button>
          </div>

          <!-- Toggle Aksen Warna Mapel -->
          <button
            type="button"
            @click="uiStore.toggleCellColors"
            :aria-pressed="uiStore.showCellColors"
            :class="[
              'flex items-center space-x-1 rounded-lg border px-1.5 py-1 text-[11px] font-medium transition-colors',
              uiStore.showCellColors
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
            ]"
            title="Tampilkan atau sembunyikan penanda warna mapel di tiap sel"
            aria-label="Toggle warna mapel di sel"
          >
            <Palette class="h-3.5 w-3.5" aria-hidden="true" />
            <span class="hidden 2xl:inline">Warna</span>
          </button>

          <div class="h-4 w-px bg-slate-300 dark:bg-slate-700 hidden sm:block" />

          <!-- Undo & Redo -->
          <button
            type="button"
            :disabled="!store.canUndo"
            @click="store.undo()"
            class="flex items-center space-x-1 rounded-lg p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 disabled:opacity-35 transition-colors"
            title="Urungkan perubahan (Ctrl+Z)"
            aria-label="Batalkan perubahan terakhir"
          >
            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            :disabled="!store.canRedo"
            @click="store.redo()"
            class="flex items-center space-x-1 rounded-lg p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 disabled:opacity-35 transition-colors"
            title="Ulangi perubahan (Ctrl+Y)"
            aria-label="Ulangi perubahan terakhir"
          >
            <RotateCw class="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div class="h-4 w-px bg-slate-300 dark:bg-slate-700" />
        </template>

        <!-- Toggle Panel Masalah & Kode (Sidebar Kanan) -->
        <button
          type="button"
          @click="uiStore.toggleRightSidebar"
          :aria-expanded="uiStore.isRightSidebarOpen"
          :class="[
            'flex items-center space-x-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors',
            uiStore.isRightSidebarOpen
              ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
              : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          ]"
          :title="uiStore.isRightSidebarOpen ? 'Tutup Panel Pemeriksaan & Kode (Ctrl+I)' : 'Buka Panel Pemeriksaan & Kode (Ctrl+I)'"
          :aria-label="uiStore.isRightSidebarOpen ? 'Tutup panel pemeriksaan dan kode' : 'Buka panel pemeriksaan dan kode'"
        >
          <PanelRightOpen v-if="!uiStore.isRightSidebarOpen" class="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <PanelRightClose v-else class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span class="hidden md:inline">Panel</span>
          <span
            v-if="errorCount > 0 || !uiStore.isRightSidebarOpen"
            :class="[
              'rounded-full px-1.5 py-0.2 text-[10px] font-bold font-mono tabular-nums',
              errorCount > 0
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
            ]"
          >
            {{ errorCount > 0 ? errorCount : '✓' }}
          </span>
        </button>
      </div>
    </div>

    <!-- Mode Tampilan 2: Jadwal Per Guru -->
    <TeacherScheduleView v-if="uiStore.gridViewMode === 'teacher'" class="flex-1 overflow-hidden" />

    <!-- Empty State Proyek Baru (Belum Ada Kelas) -->
    <div
      v-else-if="kelasList.length === 0"
      class="flex flex-1 items-center justify-center bg-slate-50 p-8 dark:bg-slate-900"
    >
      <div class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
        <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-400">
          <GraduationCap class="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">
          Jadwal Belum Memiliki Kolom Kelas
        </h2>
        <p class="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Untuk mulai menyusun jadwal, lengkapi data kelas, guru, dan beban mengajar terlebih dahulu, atau buka contoh jadwal siap pakai untuk mencoba alur aplikasi.
        </p>

        <div class="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            @click="uiStore.setActiveTab('kelas')"
            class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors shadow-xs"
          >
            <GraduationCap class="h-4 w-4" aria-hidden="true" />
            <span>Tambah Data Kelas</span>
          </button>
          <button
            type="button"
            @click="uiStore.setActiveTab('guru')"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <Users class="h-4 w-4" aria-hidden="true" />
            <span>Tambah Data Guru</span>
          </button>
          <button
            type="button"
            @click="store.loadDummyProject()"
            class="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50 transition-colors"
          >
            <FileText class="h-4 w-4" aria-hidden="true" />
            <span>Buka Contoh Jadwal</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Area Tabel Jadwal dengan Sticky Headers -->
    <div v-else @scroll="closeSuggestions" class="flex-1 overflow-auto bg-slate-50 dark:bg-slate-900">
      <table class="border-separate border-spacing-0 text-center text-xs table-fixed">
        <!-- Kolom Lebar Tetap untuk Menjamin Sticky Alignment Sempurna -->
        <colgroup>
          <col class="w-[88px] min-w-[88px] max-w-[88px]" />
          <col class="w-[110px] min-w-[110px] max-w-[110px]" />
          <col
            v-for="kelas in kelasList"
            :key="kelas.id"
            :class="isLargeView ? 'w-[130px] min-w-[130px]' : 'w-[90px] min-w-[90px]'"
          />
        </colgroup>

        <!-- Header Kelas (Sticky Top) -->
        <thead class="sticky top-0 z-20 bg-slate-100 dark:bg-slate-950">
          <tr>
            <th
              class="sticky left-0 top-0 z-30 w-[88px] min-w-[88px] max-w-[88px] border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-2 py-3 text-center text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider"
            >
              Hari / Jam
            </th>
            <th
              class="sticky left-[88px] top-0 z-30 w-[110px] min-w-[110px] max-w-[110px] border-b border-r-2 border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 px-2 py-3 text-center text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)]"
            >
              Waktu KBM
            </th>
            <th
              v-for="kelas in kelasList"
              :key="kelas.id"
              :class="[
                'border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/95 px-3 py-2.5 font-bold text-emerald-700 dark:text-emerald-400 text-center',
                isLargeView ? 'w-[136px] min-w-[136px] text-sm' : 'w-[96px] min-w-[96px] text-xs'
              ]"
            >
              {{ kelas.nama }}
            </th>
          </tr>
        </thead>

        <tbody>
          <template v-for="hari in displayedHariList" :key="hari.nama">
            <template v-for="(slot, slotIdx) in hari.slots" :key="slot.id">
              <!-- Baris Slot Khusus: Upacara / Istirahat (Colspan penuh) -->
              <tr
                v-if="slot.tipe !== 'kbm'"
                class="bg-amber-500/10 text-amber-800 dark:bg-slate-950/40 dark:text-slate-400"
              >
                <!-- Label Hari (Sticky Left, hanya di slot pertama hari itu) -->
                <td
                  v-if="slotIdx === 0"
                  :rowspan="hari.slots.length"
                  class="sticky left-0 z-20 w-[88px] min-w-[88px] max-w-[88px] border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-2 py-2 font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-center align-middle"
                >
                  {{ hari.nama }}
                </td>

                <td
                  class="sticky left-[88px] z-20 w-[110px] min-w-[110px] max-w-[110px] border-b border-r-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 font-mono text-[10px] text-slate-600 dark:text-slate-400 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)]"
                >
                  {{ slot.waktu[0] || '-' }}
                </td>

                <td
                  :colspan="kelasList.length"
                  class="border-b border-r border-slate-200 dark:border-slate-800/80 bg-amber-50 dark:bg-amber-500/5 px-3 py-1.5 text-center text-[11px] font-medium text-amber-700 dark:text-amber-300/80 tracking-wide"
                >
                  {{ slot.label || (slot.tipe === 'jeda' ? 'Istirahat' : 'Upacara') }}
                </td>
              </tr>

              <!-- Baris Slot KBM Reguler -->
              <tr v-else class="hover:bg-slate-100/60 dark:hover:bg-slate-900/40">
                <!-- Label Hari (Sticky Left, jika slotIdx === 0) -->
                <td
                  v-if="slotIdx === 0"
                  :rowspan="hari.slots.length"
                  class="sticky left-0 z-20 w-[88px] min-w-[88px] max-w-[88px] border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-2 py-2 font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-center align-middle"
                >
                  {{ hari.nama }}
                </td>

                <!-- Label Jam & Waktu KBM (Sticky Split Pane) -->
                <td
                  class="sticky left-[88px] z-20 w-[110px] min-w-[110px] max-w-[110px] border-b border-r-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-center shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)]"
                  :class="isLargeView ? 'py-3' : 'py-2'"
                >
                  <div :class="['font-bold text-slate-800 dark:text-slate-300', isLargeView ? 'text-sm' : 'text-xs']">
                    {{ getSlotOperatorLabel(slot, getKbmOrdinal(hari.slots, slotIdx)) }}
                  </div>
                  <div :class="['font-mono tabular-nums text-slate-600 dark:text-slate-400 leading-tight mt-0.5', isLargeView ? 'text-[11px]' : 'text-[10px]']">
                    {{ slot.waktu[0] ? slot.waktu[0].split('-')[0] : '' }}
                  </div>
                </td>

                <!-- Sel Interaktif per Kelas -->
                <td
                  v-for="kelas in kelasList"
                  :key="kelas.id"
                  :id="`cell-${hari.nama}-${slot.id}-${kelas.id}`"
                  :draggable="Boolean(getCellRaw(hari.nama, slot.id, kelas.id)) && !editingCell"
                  @dragstart="onCellDragStart($event, hari.nama, slot.id, kelas.id)"
                  @dragover="onCellDragOver($event, hari.nama, slot.id, kelas.id)"
                  @drop="onCellDrop($event, hari.nama, slot.id, kelas.id)"
                  @dragend="onCellDragEnd"
                  @mouseenter="swapSourceCell ? (hoveredDropTarget = { hari: hari.nama, slotId: slot.id, kelasId: kelas.id }) : null"
                  @click="selectCell(hari.nama, slot.id, kelas.id)"
                  @dblclick="startEditing(hari.nama, slot.id, kelas.id)"
                  :style="getCellAccentStyle(hari.nama, slot.id, kelas.id)"
                  :class="[
                    'relative border-b border-r border-slate-200 dark:border-slate-800/70 p-0 text-center font-mono cursor-pointer transition-colors',
                    isLargeView ? 'h-16 min-h-[64px]' : 'h-10 text-xs font-semibold',
                    getCellStateClasses(hari.nama, slot.id, kelas.id)
                  ]"
                  :title="getCellTooltip(hari.nama, slot.id, kelas.id)"
                >
                  <!-- Mode Edit Langsung dalam Sel -->
                  <div
                    v-if="
                      editingCell?.hari === hari.nama &&
                      editingCell?.slotId === slot.id &&
                      editingCell?.kelasId === kelas.id
                    "
                    class="h-full w-full p-1"
                  >
                    <input
                      :ref="(el) => { inputRef = (el as any) || null }"
                      v-model="editingText"
                      @keydown="onInputKeyDown"
                      @input="onCellInput"
                      @blur="commitEdit"
                      type="text"
                      :class="[
                        'h-full w-full rounded border border-emerald-500 dark:border-emerald-400 bg-white dark:bg-slate-950 px-1 text-center font-mono font-bold text-slate-900 dark:text-white focus:outline-none shadow-xs',
                        isLargeView ? 'text-sm' : 'text-xs'
                      ]"
                    />
                  </div>

                  <!-- Mode Tampilan Normal -->
                  <div
                    v-else
                    class="flex h-full w-full flex-col items-center justify-center p-1"
                  >
                    <template v-if="getCellRaw(hari.nama, slot.id, kelas.id)">
                      <!-- Tampilan Sel Mode Besar & Fokus: Kode BOLD + Rincian Mapel / Guru -->
                      <div v-if="isLargeView" class="flex flex-col items-center justify-center w-full leading-tight">
                        <span
                          :class="[
                            'font-mono font-extrabold text-sm',
                            hasClash(hari.nama, slot.id, kelas.id)
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-slate-900 dark:text-white'
                          ]"
                        >
                          {{ getCellRaw(hari.nama, slot.id, kelas.id) }}
                        </span>
                        <div
                          v-for="(detail, dIdx) in getCellTokenDetails(getCellRaw(hari.nama, slot.id, kelas.id)).slice(0, 2)"
                          :key="`${detail.kode}-${dIdx}`"
                          class="flex w-full max-w-[128px] items-center justify-center gap-1 px-1 mt-0.5 text-[10px] font-sans font-medium text-slate-600 dark:text-slate-300"
                          :title="`${detail.mapel}${detail.guruKode ? ' · ' + detail.guruKode : ''}${detail.guru ? ' (' + detail.guru + ')' : ''}`"
                        >
                          <span class="truncate">{{ detail.mapel || detail.guru || '' }}</span>
                          <span v-if="detail.guruKode" class="shrink-0 font-mono text-[9px] font-semibold text-slate-700 dark:text-slate-200">
                            · {{ detail.guruKode }}
                          </span>
                        </div>
                      </div>

                      <!-- Tampilan Sel Mode Kompak: Kode Biasa -->
                      <span
                        v-else
                        :class="[
                          'rounded px-1.5 py-0.5',
                          hasClash(hari.nama, slot.id, kelas.id)
                            ? 'text-rose-800 dark:text-rose-200 font-bold'
                            : 'text-slate-900 dark:text-slate-100 font-semibold'
                        ]"
                      >
                        {{ getCellRaw(hari.nama, slot.id, kelas.id) }}
                      </span>
                      <span
                        v-if="!isLargeView && getCellGuruCodes(getCellRaw(hari.nama, slot.id, kelas.id))"
                        class="text-[9px] font-sans font-medium text-slate-600 dark:text-slate-400"
                      >
                        {{ getCellGuruCodes(getCellRaw(hari.nama, slot.id, kelas.id)) }}
                      </span>
                    </template>

                    <!-- Penanda Bentrok Statis (tanpa loop animasi tak berhenti, R-19) -->
                    <span
                      v-if="hasClash(hari.nama, slot.id, kelas.id)"
                      class="absolute right-1 top-1 flex h-2 w-2 rounded-full bg-rose-600 dark:bg-rose-400"
                      aria-hidden="true"
                    />
                  </div>
                </td>
              </tr>
            </template>
          </template>
        </tbody>
      </table>
    </div>

    <!-- Status Bar Bawah Sel Aktif & Cek Guru Kosong (Mode Matriks) -->
    <div
      v-if="uiStore.gridViewMode === 'matrix' && kelasList.length > 0"
      class="relative flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 shrink-0"
    >
      <div v-if="selectedCellSummary" class="flex min-w-0 items-center gap-2">
        <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-100 tabular-nums">
          {{ selectedCellSummary.hari }} · {{ selectedCellSummary.slotLabel }} · {{ selectedCellSummary.kelasNama }}
        </span>
        <span v-if="selectedCellSummary.waktu" class="hidden md:inline shrink-0 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          ({{ selectedCellSummary.waktu }})
        </span>
        <span v-if="selectedCellSummary.details.length > 0" class="truncate text-slate-800 dark:text-slate-200">
          {{
            selectedCellSummary.details
              .map((d) => `${d.kode}${d.mapel ? ` · ${d.mapel}` : ''}${d.guru ? ` (${d.guru})` : ''}`)
              .join(' | ')
          }}
        </span>
        <span v-else class="truncate text-slate-500 dark:text-slate-400">
          Sel kosong. Ketik kode langsung atau tekan Enter.
        </span>
      </div>
      <div v-else class="truncate text-slate-600 dark:text-slate-400">
        Pilih sel untuk mengedit cepat · Enter edit · Delete hapus · Ctrl+K cari cepat
      </div>

      <!-- Tombol Tukar Sel & Cek Guru Kosong di Slot Aktif -->
      <div class="flex shrink-0 items-center gap-1.5">
        <span
          v-if="activeTransferSource"
          class="hidden lg:inline rounded-md px-2 py-0.5 text-[11px] font-semibold"
          :class="
            hoveredDropEvaluation && !hoveredDropEvaluation.safe
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
              : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
          "
        >
          {{
            hoveredDropEvaluation
              ? hoveredDropEvaluation.safe
                ? 'Target aman untuk ditukar/dipindah'
                : 'Target memicu bentrok / izin guru'
              : 'Klik sel tujuan untuk menukar · Esc batal'
          }}
        </span>
        <span v-else class="hidden xl:inline text-[10px] text-slate-500 dark:text-slate-400">
          Seret sel untuk pindah/tukar · Enter edit · Ctrl+Z undo
        </span>
        <button
          v-if="selectedCellSummary"
          type="button"
          @click="toggleSwapMode"
          :aria-pressed="Boolean(swapSourceCell)"
          :class="[
            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors',
            swapSourceCell
              ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500'
              : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
          ]"
          title="Tukar atau pindahkan isi sel aktif dengan sel lain (Ctrl+Shift+X), atau seret langsung"
        >
          <ArrowLeftRight class="h-3 w-3" aria-hidden="true" />
          <span>{{ swapSourceCell ? 'Batal Tukar' : 'Tukar Sel' }}</span>
        </button>
        <button
          v-if="selectedCellSummary"
          type="button"
          @click="showAvailableTeachersPopover = !showAvailableTeachersPopover"
          :aria-expanded="showAvailableTeachersPopover"
          class="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition-colors tabular-nums"
          title="Lihat daftar guru yang sedang kosong (tidak mengajar & tidak berhalangan) pada jam ini"
        >
          <Users class="h-3 w-3" aria-hidden="true" />
          <span>Guru Kosong ({{ selectedCellSummary.availability.available.length }})</span>
        </button>
      </div>

      <!-- Popover Daftar Guru Kosong di Slot Aktif -->
      <div
        v-if="showAvailableTeachersPopover && selectedCellSummary"
        class="absolute bottom-full right-3 z-40 mb-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        role="dialog"
        aria-label="Daftar guru kosong pada sesi terpilih"
      >
        <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <div class="text-xs font-bold text-slate-900 dark:text-slate-100">
              Guru Tersedia · {{ selectedCellSummary.hari }} {{ selectedCellSummary.slotLabel }}
            </div>
            <div class="text-[10px] text-slate-600 dark:text-slate-400 tabular-nums">
              {{ selectedCellSummary.availability.available.length }} kosong ·
              {{ selectedCellSummary.availability.busy.length }} mengajar ·
              {{ selectedCellSummary.availability.unavailable.length }} izin
            </div>
          </div>
          <button
            type="button"
            @click="showAvailableTeachersPopover = false"
            class="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup daftar guru kosong"
          >
            <X class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div class="max-h-56 overflow-y-auto p-2 space-y-1">
          <div
            v-if="selectedCellSummary.availability.available.length === 0"
            class="p-4 text-center text-xs text-slate-600 dark:text-slate-400"
          >
            Semua guru sedang mengajar atau berhalangan pada sesi ini.
          </div>
          <button
            v-for="guru in selectedCellSummary.availability.available"
            :key="guru.id"
            type="button"
            @click="
              uiStore.openTeacherSchedule(guru.id);
              showAvailableTeachersPopover = false
            "
            class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Klik untuk melihat jadwal mingguan guru ini"
          >
            <div class="min-w-0 truncate">
              <span class="mr-1.5 rounded bg-emerald-100 px-1 py-0.2 font-mono text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                {{ getGuruCode(guru) }}
              </span>
              <span class="font-medium text-slate-800 dark:text-slate-200">{{ guru.nama }}</span>
            </div>
            <span class="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">Jadwal →</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Toast Peringatan Bentrok Non-Blocking (Serasi Tema Terang & Gelap) -->
    <div
      v-if="toastMessage"
      role="status"
      aria-live="assertive"
      class="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 flex max-w-xl items-center space-x-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900 shadow-xl dark:border-rose-500/40 dark:bg-slate-950/95 dark:text-rose-200"
    >
      <AlertTriangle class="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
      <span>{{ toastMessage }}</span>
    </div>

    <!-- Dropdown Saran Kode Inline (ADR-0008) — di-teleport ke body agar tidak terpotong scroll container grid -->
    <Teleport to="body">
      <div
        v-if="showSuggestions && suggestionList.length > 0 && suggestionPos"
        :style="{ position: 'fixed', top: `${suggestionPos.top}px`, left: `${suggestionPos.left}px` }"
        class="z-50 w-72 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div
          v-for="(sugg, idx) in suggestionList"
          :key="sugg.kode"
          @mousedown.prevent="applySuggestion(sugg)"
          :class="[
            'flex items-center gap-2 px-3 py-2 text-left text-[11px] cursor-pointer transition-colors',
            idx === activeSuggestionIndex
              ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-950 dark:text-emerald-200'
              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          ]"
        >
          <span class="shrink-0 font-mono font-bold text-emerald-800 dark:text-emerald-300">{{ sugg.kode }}</span>
          <span class="flex-1 truncate text-slate-600 dark:text-slate-300">{{ sugg.guruNama }} · {{ sugg.mapel }}</span>
          <span
            :class="[
              'shrink-0 rounded px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums',
              sugg.targetKelasJp === 0
                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                : sugg.sisaJp > 0
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                : sugg.sisaJp < 0
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            ]"
          >
            {{
              sugg.targetKelasJp === 0
                ? 'Non-kelas'
                : sugg.sisaJp > 0
                ? `Sisa ${sugg.sisaJp}`
                : sugg.sisaJp < 0
                ? `Lebih ${Math.abs(sugg.sisaJp)}`
                : 'Penuh'
            }}
          </span>
        </div>
      </div>
    </Teleport>
  </div>
</template>
