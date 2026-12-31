<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import {
  BookOpen,
  Calendar,
  Users,
  Layers,
  GraduationCap,
  Settings,
  Clock,
  FileSpreadsheet,
  Printer,
  Sun,
  Moon,
  Menu,
  ChevronLeft,
  ChevronRight,
  ExternalLink
} from 'lucide-vue-next'
import { useScheduleStore } from './stores/scheduleStore'
import { useUiStore, ActiveTab } from './stores/uiStore'
import { getDefaultAppIcon, formatWindowTitle } from './utils/app-icon'
import { createAutoSaveController } from './utils/auto-save'
import { consumeRefreshSnapshot, saveRefreshSnapshot, shouldRefreshRenderer } from './utils/app-refresh'
import { getProjectSnapshot } from './utils/project-snapshot'
import { APP_NAME, DEFAULT_PROJECT_NAME, DEFAULT_FILE_NAME } from '@core/app-meta'
import { shouldConfirmProjectReplacement } from '@core/project-safety'

// Komponen
import SchoolSetupWizard from './components/wizard/SchoolSetupWizard.vue'
import ScheduleGridView from './components/grid/ScheduleGridView.vue'
import IssueSidebar from './components/sidebar/IssueSidebar.vue'
import GuruTab from './components/master/GuruTab.vue'
import KelasTab from './components/master/KelasTab.vue'
import MapelTab from './components/master/MapelTab.vue'
import BebanTab from './components/master/BebanTab.vue'
import PengaturanTab from './components/master/PengaturanTab.vue'
import SesiKbmTab from './components/master/SesiKbmTab.vue'
import ExportPreviewModal from './components/export/ExportPreviewModal.vue'
import BreadcrumbHeader from './components/common/BreadcrumbHeader.vue'
import AppDialogModal from './components/common/AppDialogModal.vue'
import CommandPaletteModal from './components/common/CommandPaletteModal.vue'

const store = useScheduleStore()
const uiStore = useUiStore()

// Gunakan khusus logo_base64 (persegi 1:1) dan bukan kop surat lebar horizontal
const schoolLogoUrl = computed(() => {
  const raw = store.proyek.meta.logo_base64?.trim() || ''
  if (!raw) return ''
  return raw.startsWith('data:image/') ? raw : `data:image/jpeg;base64,${raw}`
})

const defaultAppIcon = computed(() => getDefaultAppIcon())
const activeLogoUrl = computed(() => schoolLogoUrl.value || defaultAppIcon.value)

// 1. Sinkronisasi Ikon Jendela & Favicon saat Logo Berubah (Payload Gambar)
watch(
  activeLogoUrl,
  (newLogo) => {
    const windowTitle = formatWindowTitle(store.proyek.meta.nama_sekolah)
    if (typeof document !== 'undefined') {
      const favicon = document.getElementById('app-dynamic-favicon') as HTMLLinkElement | null
      if (favicon && newLogo) {
        favicon.href = newLogo
      }
    }
    if (window.api?.updateWindowIcon && newLogo) {
      window.api.updateWindowIcon(newLogo, windowTitle).catch(() => {})
    }
  },
  { immediate: true }
)

  // 2. Sinkronisasi judul jendela saat nama lembaga diedit
watch(
  () => store.proyek.meta.nama_sekolah,
  (newName) => {
    const windowTitle = formatWindowTitle(newName)
    if (typeof document !== 'undefined') {
      document.title = windowTitle
    }
    if (window.api?.updateWindowIcon) {
      window.api.updateWindowIcon(null, windowTitle).catch(() => {})
    }
  }
)


const grid = ref<InstanceType<typeof ScheduleGridView> | null>(null)
const isExporting = ref<boolean>(false)
const exportStatusMessage = ref<string | null>(null)
const isExportPreviewOpen = ref<boolean>(false)
const previewInitialTab = ref<'jadwal' | 'beban'>('jadwal')
async function saveCurrentFile(): Promise<string | null> {
  const path = store.filePath
  if (!path) return null
  return store.saveSnapshot(async data => {
    await window.api.saveProject(path, data)
    return path
  })
}

const autoSaveController = createAutoSaveController({
  intervalMs: 60_000,
  shouldSave: () => Boolean(store.filePath && store.dirty && window.api?.saveProject),
  save: async () => {
    await saveCurrentFile()
    return !store.dirty
  },
  onStateChange: (state) => uiStore.setAutoSaveStatus(state)
})

watch(
  () => store.dirty,
  (dirty) => {
    if (dirty && uiStore.autoSaveStatus === 'clean') uiStore.setAutoSaveStatus('dirty')
    if (!dirty && uiStore.autoSaveStatus !== 'saving') uiStore.setAutoSaveStatus('clean')
  },
  { immediate: true }
)

function openExportPreview(tab: 'jadwal' | 'beban' = 'jadwal'): void {
  previewInitialTab.value = tab
  isExportPreviewOpen.value = true
}

const navItems: { id: ActiveTab; label: string; icon: any }[] = [
  { id: 'jadwal', label: 'Jadwal KBM', icon: Calendar },
  { id: 'mapel', label: 'Mata Pelajaran', icon: BookOpen },
  { id: 'beban', label: 'Beban Mengajar', icon: Layers },
  { id: 'guru', label: 'Guru & Izin', icon: Users },
  { id: 'kelas', label: 'Data Kelas', icon: GraduationCap },
  { id: 'sesi', label: 'Sesi KBM', icon: Clock },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings }
]

const GITHUB_REPOSITORY_URL = 'https://github.com/ilhamrizqiawan21/jadwal-sekolah'

function openGithubRepository(): void {
  window.open(GITHUB_REPOSITORY_URL, '_blank', 'noopener,noreferrer')
}

function showNotification(msg: string): void {
  exportStatusMessage.value = msg
  setTimeout(() => {
    exportStatusMessage.value = null
  }, 3000)
}

// ----------------------------------------------------------------- Berkas & Penyimpanan
async function handleOpenFile(): Promise<void> {
  try {
    if (window.api?.openFileDialog) {
      const res = await window.api.openFileDialog()
      if (res && res.data) {
        if (
          shouldConfirmProjectReplacement(store.proyek, store.filePath, store.dirty) &&
          !(await uiStore.showConfirm('Buka jadwal lain? Perubahan yang belum disimpan akan hilang.', {
            title: 'Buka Berkas Proyek',
            confirmLabel: 'Buka Berkas'
          }))
        ) return
        store.loadProjectData(res.data, res.filePath)
        showNotification('Jadwal dibuka')
      }
    } else {
      showNotification('Gunakan aplikasi desktop untuk membuka berkas.')
    }
  } catch (err: any) {
    await uiStore.showAlert(`Gagal membuka berkas: ${err.message}`, 'Gagal Membuka Berkas', 'danger')
  }
}

async function handleSaveFile(): Promise<void> {
  grid.value?.commitPendingEdit()
  try {
    if (window.api) {
      const savedPath = store.filePath
        ? await saveCurrentFile()
        : await store.saveSnapshot(data => window.api.saveFileDialog(DEFAULT_FILE_NAME, data))
      if (savedPath) showNotification(store.dirty ? 'Ada perubahan baru. Simpan lagi.' : 'Jadwal tersimpan')
    } else {
      showNotification('Gunakan aplikasi desktop untuk menyimpan jadwal.')
    }
  } catch (err: any) {
    await uiStore.showAlert(`Gagal menyimpan berkas: ${err.message}`, 'Gagal Menyimpan Berkas', 'danger')
  }
}

async function handleRefresh(): Promise<void> {
  grid.value?.commitPendingEdit()
  let confirmed = true
  if (store.dirty) {
    confirmed = await uiStore.showConfirm(
      'Ada perubahan yang belum disimpan. Tetap muat ulang tampilan aplikasi?',
      { title: 'Muat Ulang Aplikasi', confirmLabel: 'Tetap Muat Ulang' }
    )
  }
  const canRefresh = shouldRefreshRenderer(store.dirty, () => confirmed)
  if (!canRefresh) return

  const saved = saveRefreshSnapshot({
    data: store.proyek,
    filePath: store.filePath,
    dirty: store.dirty
  })
  if (!saved) {
    await uiStore.showAlert(
      'Aplikasi tidak dapat menyimpan salinan sementara. Simpan jadwal sebelum mencoba lagi.',
      'Muat Ulang Dibatalkan',
      'danger'
    )
    return
  }
  window.removeEventListener('beforeunload', guardUnsavedChanges)
  window.location.reload()
}

async function handleExportExcel(): Promise<void> {
  try {
    if (window.api?.exportExcel) {
      const savePath = await window.api.saveFileDialog('jadwal-pendidikan.xlsx')
      if (savePath) {
        isExporting.value = true
        await window.api.exportExcel(savePath, getProjectSnapshot(store.proyek))
        isExporting.value = false
        showNotification('Berkas Excel tersimpan')
      }
    } else {
      showNotification('Gunakan aplikasi desktop untuk menyimpan berkas Excel.')
    }
  } catch (err: any) {
    isExporting.value = false
    await uiStore.showAlert(`Gagal ekspor Excel: ${err.message}`, 'Gagal Ekspor Excel', 'danger')
  }
}

async function handlePrintPdf(options?: {
  mode?: 'lengkap' | 'per-kelas' | 'per-guru'
  targetId?: string
}): Promise<void> {
  try {
    if (window.api?.printToPdf) {
      const defaultFile =
        options?.mode === 'per-kelas'
          ? 'jadwal-per-kelas.pdf'
          : options?.mode === 'per-guru'
          ? 'jadwal-per-guru.pdf'
          : 'jadwal-pendidikan.pdf'
      const savePath = await window.api.saveFileDialog(defaultFile)
      if (savePath) {
        isExporting.value = true
        await window.api.printToPdf(savePath, getProjectSnapshot(store.proyek), options)
        isExporting.value = false
        showNotification('Berkas PDF tersimpan')
      }
    } else {
      window.print()
    }
  } catch (err: any) {
    isExporting.value = false
    await uiStore.showAlert(`PDF tidak dapat disimpan. ${err.message}`, 'Gagal Menyimpan PDF', 'danger')
  }
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  // Ctrl+S / Cmd+S untuk simpan berkas
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    handleSaveFile()
    return
  }

  // Ctrl+B / Cmd+B untuk toggle sidebar kiri
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    uiStore.toggleLeftSidebar()
    return
  }

  // Ctrl+I / Cmd+I untuk toggle panel masalah kanan (hindari Ctrl+Shift+I yang merupakan DevTools)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'i') {
    e.preventDefault()
    uiStore.toggleRightSidebar()
    return
  }

  // Ctrl+K / Cmd+K untuk pencarian cepat (Command Palette)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    uiStore.toggleCommandPalette()
    return
  }

  // Ctrl+R / Cmd+R untuk memuat ulang renderer tanpa menutup aplikasi
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r') {
    e.preventDefault()
    handleRefresh()
  }
}

let lastWindowWidth = typeof window !== 'undefined' ? window.innerWidth : 1360

function handleWindowResize(): void {
  const currentWidth = window.innerWidth
  // Jika jendela diperkecil melintasi batas 1024px, ciutkan sidebar kiri otomatis
  if (currentWidth < 1024 && lastWindowWidth >= 1024 && !uiStore.isLeftSidebarCollapsed) {
    uiStore.setLeftSidebarCollapsed(true)
  }
  // Jika jendela diperkecil melintasi batas 1100px, ciutkan panel masalah kanan otomatis
  if (currentWidth < 1100 && lastWindowWidth >= 1100 && uiStore.isRightSidebarOpen) {
    uiStore.setRightSidebarOpen(false)
  }
  lastWindowWidth = currentWidth
}

function guardUnsavedChanges(event: BeforeUnloadEvent): void {
  grid.value?.commitPendingEdit()
  if (!store.dirty) return
  event.preventDefault()
  event.returnValue = false
}

onMounted(() => {
  window.addEventListener('beforeunload', guardUnsavedChanges)
  uiStore.initTheme()
  window.addEventListener('keydown', handleGlobalKeyDown)
  window.addEventListener('resize', handleWindowResize)
  handleWindowResize()

  const refreshSnapshot = consumeRefreshSnapshot()
  if (refreshSnapshot) {
    store.loadProjectData(refreshSnapshot.data, refreshSnapshot.filePath)
    store.dirty = refreshSnapshot.dirty
  } else if (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1'
  ) {
    store.loadDummyProject()
    uiStore.setWizardOpen(false)
  }

  autoSaveController.start()

  // Jika proyek baru pertama kali dan kelas masih kosong, tawarkan wizard
  if (store.proyek.master.kelas.length === 0 && store.proyek.meta.nama_sekolah === DEFAULT_PROJECT_NAME) {
    uiStore.setWizardOpen(true)
  }
})

onUnmounted(() => {
  autoSaveController.stop()
  window.removeEventListener('beforeunload', guardUnsavedChanges)
  window.removeEventListener('keydown', handleGlobalKeyDown)
  window.removeEventListener('resize', handleWindowResize)
})
</script>

<template>
  <div class="flex h-screen w-screen bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-100 overflow-hidden select-none">
    <!-- Left Navigation Sidebar -->
    <aside
      :class="[
        'relative flex flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 transition-[width] duration-200 ease-in-out shrink-0 z-20',
        uiStore.isLeftSidebarCollapsed ? 'w-16' : 'w-64'
      ]"
    >
      <!-- Header Sidebar: Expanded Mode (Logo Lembaga + Info + Tombol Hamburger) -->
      <div
        v-if="!uiStore.isLeftSidebarCollapsed"
        class="border-b border-slate-200 dark:border-slate-800 p-3 shrink-0 transition-all"
      >
        <div class="flex items-center justify-between gap-2 min-w-0">
          <div class="flex items-center space-x-2.5 min-w-0 flex-1">
            <!-- Logo lembaga responsif -->
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
              <img
                :src="activeLogoUrl"
                :alt="schoolLogoUrl ? 'Logo Lembaga' : 'Logo Jadwal Pendidikan'"
                class="h-full w-full object-contain p-1"
              />
            </div>

            <!-- Info nama lembaga dan periode -->
            <div class="min-w-0 flex-1 truncate">
              <div class="flex items-center space-x-1.5">
                <span class="truncate text-xs font-bold text-slate-900 dark:text-slate-100" :title="store.proyek.meta.nama_sekolah">
                  {{ store.proyek.meta.nama_sekolah || APP_NAME }}
                </span>
                <span
                  v-if="store.dirty"
                  class="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                  title="Ada perubahan belum disimpan"
                />
              </div>
              <p class="truncate text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                {{ store.proyek.meta.tahun_pelajaran || '2026/2027' }} • Sem. {{ store.proyek.meta.semester || 'GANJIL' }}
              </p>
            </div>
          </div>

          <!-- Tombol Hamburger Toggle (Expanded Mode) -->
          <button
            type="button"
            @click="uiStore.toggleLeftSidebar"
            :aria-expanded="!uiStore.isLeftSidebarCollapsed"
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 hover:bg-emerald-50 dark:bg-slate-900/80 dark:hover:bg-emerald-500/15 text-slate-600 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 border border-slate-200/80 dark:border-slate-800 transition-colors"
            title="Ciutkan menu (Ctrl+B)"
            aria-label="Ciutkan menu"
          >
            <Menu class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Header Sidebar: Collapsed Mode -->
      <div
        v-else
        class="border-b border-slate-200 dark:border-slate-800 p-2.5 flex flex-col items-center space-y-2.5 shrink-0 transition-all"
      >
        <!-- Tombol Hamburger Toggle (Collapsed Mode) -->
        <button
          type="button"
          @click="uiStore.toggleLeftSidebar"
          :aria-expanded="!uiStore.isLeftSidebarCollapsed"
          class="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 hover:bg-emerald-50 dark:bg-slate-900/80 dark:hover:bg-emerald-500/15 text-slate-600 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 border border-slate-200/80 dark:border-slate-800 transition-colors"
          title="Buka menu (Ctrl+B)"
          aria-label="Buka menu"
        >
          <Menu class="h-4 w-4" aria-hidden="true" />
        </button>

        <!-- Logo lembaga responsif -->
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs transition-all duration-200"
          :title="store.proyek.meta.nama_sekolah || APP_NAME"
        >
          <img
            :src="activeLogoUrl"
            :alt="schoolLogoUrl ? 'Logo Lembaga' : 'Logo Jadwal Pendidikan'"
            class="h-full w-full object-contain p-0.5"
          />
        </div>
      </div>


      <!-- Scrollable Sidebar Body (Navigasi & Aksi) -->
      <div class="flex-1 overflow-y-auto overflow-x-hidden p-2 space-y-4">
        <!-- Section: Menu Utama -->
        <div>
          <div
            v-if="!uiStore.isLeftSidebarCollapsed"
            class="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
          >
            Menu Utama
          </div>
          <nav class="space-y-1" aria-label="Menu utama aplikasi">
            <button
              v-for="item in navItems"
              :key="item.id"
              type="button"
              @click="uiStore.setActiveTab(item.id)"
              :aria-current="uiStore.activeTab === item.id ? 'page' : undefined"
              :aria-label="item.label"
              :class="[
                'flex items-center rounded-xl font-medium text-xs transition-colors relative',
                uiStore.isLeftSidebarCollapsed
                  ? 'h-10 w-10 mx-auto justify-center'
                  : 'w-full py-2.5 px-3 space-x-3',
                uiStore.activeTab === item.id
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 shadow-xs font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100'
              ]"
              :title="item.label"
            >
              <div
                v-if="uiStore.activeTab === item.id"
                :class="[
                  'absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-700 dark:bg-emerald-400',
                  uiStore.isLeftSidebarCollapsed ? '-left-1' : ''
                ]"
              />
              <component :is="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
              <span v-if="!uiStore.isLeftSidebarCollapsed" class="truncate">{{ item.label }}</span>
            </button>
          </nav>
        </div>

        <!-- Divider Halus Antar Seksi saat Collapsed -->
        <div v-if="uiStore.isLeftSidebarCollapsed" class="w-8 h-px bg-slate-200 dark:bg-slate-800 mx-auto" />

        <!-- Section: Cetak & Ekspor -->
        <div>
          <div
            v-if="!uiStore.isLeftSidebarCollapsed"
            class="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
          >
            Cetak & Ekspor
          </div>
          <div class="space-y-1">
            <!-- Cetak & Ekspor Tunggal (Buka Pratinjau A4 Terlebih Dahulu) -->
            <button
              type="button"
              @click="openExportPreview('jadwal')"
              :aria-label="'Cetak dan Ekspor'"
              :class="[
                'flex items-center rounded-xl font-medium text-xs text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100 transition-colors',
                uiStore.isLeftSidebarCollapsed
                  ? 'h-10 w-10 mx-auto justify-center'
                  : 'w-full py-2.5 px-3 space-x-3'
              ]"
              title="Lihat jadwal dan beban mengajar sebelum menyimpan PDF atau Excel"
            >
              <Printer class="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span v-if="!uiStore.isLeftSidebarCollapsed" class="truncate font-medium">Cetak & Ekspor</span>
            </button>
          </div>
        </div>

        <!-- Section: Pembaruan Aplikasi -->
        <div>
          <div
            v-if="!uiStore.isLeftSidebarCollapsed"
            class="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
          >
            Tentang Aplikasi
          </div>
          <button
            type="button"
            @click="openGithubRepository"
            :aria-label="'Buka GitHub'"
            class="flex items-center rounded-xl font-medium text-xs text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100 transition-colors"
            :class="uiStore.isLeftSidebarCollapsed ? 'h-10 w-10 mx-auto justify-center' : 'w-full py-2.5 px-3 space-x-3'"
            title="Buka halaman Jadwal Pendidikan di GitHub"
          >
            <ExternalLink class="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span v-if="!uiStore.isLeftSidebarCollapsed" class="truncate font-medium">Buka GitHub</span>
          </button>
        </div>
      </div>

      <!-- Footer Sidebar: Switch Tema & Info Status -->
      <div class="border-t border-slate-200 dark:border-slate-800 p-2 space-y-1.5 shrink-0">
        <!-- Tombol Switch Tema -->
        <button
          type="button"
          @click="uiStore.toggleTheme"
          :class="[
            'flex items-center rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100 transition-colors',
            uiStore.isLeftSidebarCollapsed
              ? 'h-10 w-10 mx-auto justify-center'
              : 'w-full py-2 px-3 space-x-2.5'
          ]"
          :title="uiStore.theme === 'dark' ? 'Gunakan mode terang' : 'Gunakan mode gelap'"
          :aria-label="uiStore.theme === 'dark' ? 'Gunakan mode terang' : 'Gunakan mode gelap'"
        >
          <Sun v-if="uiStore.theme === 'dark'" class="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <Moon v-else class="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <span v-if="!uiStore.isLeftSidebarCollapsed" class="truncate">
            {{ uiStore.theme === 'dark' ? 'Mode Gelap' : 'Mode Terang' }}
          </span>
        </button>

        <!-- Informasi Berkas Ringkas (Expanded Only) -->
        <div v-if="!uiStore.isLeftSidebarCollapsed" class="px-2 pt-0.5 text-[11px] text-slate-600 dark:text-slate-400 truncate flex items-center space-x-1.5">
          <span class="truncate" :title="store.filePath || 'Belum disimpan'">
            {{ store.filePath ? store.filePath.split(/[\\/]/).pop() : 'Belum disimpan' }}
          </span>
        </div>
      </div>
    </aside>

    <!-- Area Konten Utama (Right Workspace) -->
    <div class="flex flex-1 flex-col overflow-hidden">
      <!-- Breadcrumb Navigasi & Notifikasi Terpadu -->
      <BreadcrumbHeader
        :notification-message="exportStatusMessage"
        @save="handleSaveFile"
        @refresh="handleRefresh"
        @open-file="handleOpenFile"
        @new-project="uiStore.setWizardOpen(true)"
        @clear-notification="exportStatusMessage = null"
      />

      <!-- Workspace Konten Tab dengan Motion Transisi Halus -->
      <main class="flex flex-1 overflow-hidden relative">
        <Transition name="tab-motion" mode="out-in">
          <!-- Tab 1: Kisi Jadwal & Panel Masalah -->
          <div v-if="uiStore.activeTab === 'jadwal'" key="jadwal" class="flex h-full w-full overflow-hidden">
            <div class="flex-1 overflow-hidden">
              <ScheduleGridView ref="grid" />
            </div>
            <IssueSidebar v-if="uiStore.isRightSidebarOpen" />
          </div>

          <!-- Tab 2: Beban Mengajar -->
          <div v-else-if="uiStore.activeTab === 'beban'" key="beban" class="h-full w-full overflow-hidden">
            <BebanTab />
          </div>

          <!-- Mata Pelajaran -->
          <div v-else-if="uiStore.activeTab === 'mapel'" key="mapel" class="h-full w-full overflow-hidden">
            <MapelTab />
          </div>

          <!-- Tab 3: Guru & Jam Berhalangan -->
          <div v-else-if="uiStore.activeTab === 'guru'" key="guru" class="h-full w-full overflow-hidden">
            <GuruTab />
          </div>

          <!-- Tab 4: Kelas & Rombel -->
          <div v-else-if="uiStore.activeTab === 'kelas'" key="kelas" class="h-full w-full overflow-hidden">
            <KelasTab />
          </div>

          <!-- Tab 5: Sesi KBM & Waktu Belajar -->
          <div v-else-if="uiStore.activeTab === 'sesi'" key="sesi" class="h-full w-full overflow-hidden">
            <SesiKbmTab />
          </div>

          <!-- Tab 6: Pengaturan -->
          <div v-else-if="uiStore.activeTab === 'pengaturan'" key="pengaturan" class="h-full w-full overflow-hidden">
            <PengaturanTab @open-wizard="uiStore.setWizardOpen(true)" />
          </div>
        </Transition>
      </main>
    </div>

    <!-- Panduan penyiapan lembaga baru -->
    <SchoolSetupWizard
      v-model="uiStore.isWizardOpen"
      @completed="uiStore.setActiveTab('jadwal')"
    />

    <!-- Modal Pratinjau Dokumen Cetak Resmi Sebelum Simpan File -->
    <ExportPreviewModal
      v-model="isExportPreviewOpen"
      :initial-tab="previewInitialTab"
      @export-pdf="handlePrintPdf"
      @export-excel="handleExportExcel"
    />

    <!-- Dialog Konfirmasi & Peringatan Terpusat -->
    <AppDialogModal />

    <!-- Pencarian Cepat & Pintasan (Ctrl+K) -->
    <CommandPaletteModal @open-export="openExportPreview('jadwal')" />
  </div>
</template>

<style scoped>
/* Motion Transisi Halus Antar Menu Tab */
.tab-motion-enter-active,
.tab-motion-leave-active {
  transition: opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.tab-motion-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.997);
}

.tab-motion-leave-to {
  opacity: 0;
  transform: translateY(-5px) scale(0.997);
}
</style>

