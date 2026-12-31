<script setup lang="ts">
import { computed } from 'vue'
import {
  Home,
  ChevronRight,
  BookOpen,
  Calendar,
  Layers,
  Users,
  GraduationCap,
  Clock,
  Settings,
  Save,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Info,
  X,
  RefreshCw,
  FolderOpen,
  FilePlus2,
  Search
} from 'lucide-vue-next'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore, ActiveTab } from '../../stores/uiStore'

const props = defineProps<{
  notificationMessage?: string | null
}>()

const emit = defineEmits<{
  (e: 'save'): void
  (e: 'refresh'): void
  (e: 'open-file'): void
  (e: 'new-project'): void
  (e: 'clear-notification'): void
}>()

const store = useScheduleStore()
const uiStore = useUiStore()

interface BreadcrumbConfig {
  kategori: string
  label: string
  icon: any
}

const tabConfigs: Record<ActiveTab, BreadcrumbConfig> = {
  jadwal: {
    kategori: 'Jadwal Utama',
    label: 'Kisi Jadwal Pelajaran',
    icon: Calendar
  },
  mapel: {
    kategori: 'Data Sekolah',
    label: 'Mata Pelajaran',
    icon: BookOpen
  },
  beban: {
    kategori: 'Data Sekolah',
    label: 'Beban Mengajar',
    icon: Layers
  },
  guru: {
    kategori: 'Data Sekolah',
    label: 'Guru & Izin',
    icon: Users
  },
  kelas: {
    kategori: 'Data Sekolah',
    label: 'Data Kelas',
    icon: GraduationCap
  },
  sesi: {
    kategori: 'Jadwal',
    label: 'Sesi KBM',
    icon: Clock
  },
  pengaturan: {
    kategori: 'Pengaturan',
    label: 'Berkas & Kop Surat',
    icon: Settings
  }
}

const currentConfig = computed(() => {
  return tabConfigs[uiStore.activeTab] || tabConfigs.jadwal
})

const errorCount = computed(() => {
  return store.hasilPemeriksaan.masalah.filter((m) => m.tingkat === 'error').length
})

const fileName = computed(() => {
  if (!store.filePath) return 'Belum disimpan'
  return store.filePath.split(/[\\/]/).pop() || store.filePath
})

function openIssues(): void {
  uiStore.setActiveTab('jadwal')
  uiStore.setSidebarTab('issues')
  uiStore.setRightSidebarOpen(true)
}
</script>

<template>
  <header
    class="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-white/95 px-4 text-xs backdrop-blur-sm transition-colors dark:border-slate-800 dark:bg-slate-950/90 z-10"
  >
    <!-- Sisi Kiri: Breadcrumb Navigasi Hierarkis -->
    <nav class="flex min-w-0 items-center space-x-1.5 overflow-hidden text-slate-600 dark:text-slate-400" aria-label="Breadcrumb">
      <!-- Root: Nama Aplikasi / Lembaga -->
      <button
        type="button"
        @click="uiStore.setActiveTab('jadwal')"
        class="flex min-w-0 shrink items-center space-x-1.5 rounded-md px-1.5 py-1 font-medium hover:bg-slate-100 hover:text-slate-900 transition-colors dark:hover:bg-slate-900 dark:hover:text-slate-200"
        title="Kembali ke Kisi Jadwal"
      >
        <Home class="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span class="font-semibold text-slate-800 dark:text-slate-200 max-w-[110px] sm:max-w-[170px] truncate">
          {{ store.proyek.meta.nama_sekolah || 'Jadwal Pendidikan' }}
        </span>
      </button>

      <ChevronRight class="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />

      <!-- Kategori Menu -->
      <span class="text-slate-600 dark:text-slate-400 hidden md:inline shrink-0 text-[11px] font-medium">
        {{ currentConfig.kategori }}
      </span>

      <ChevronRight class="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0 hidden md:inline" aria-hidden="true" />

      <!-- Halaman Menu Aktif -->
      <Transition name="breadcrumb-shift" mode="out-in">
        <div
          :key="uiStore.activeTab"
          class="flex min-w-0 shrink-0 items-center space-x-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-slate-900 font-semibold dark:bg-slate-800/90 dark:text-emerald-300"
        >
          <component :is="currentConfig.icon" class="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span class="truncate">{{ currentConfig.label }}</span>
        </div>
      </Transition>
    </nav>

    <!-- Sisi Kanan: Breadcrumb Notifikasi & Status Indikator Terintegrasi -->
    <div class="flex items-center space-x-1.5 shrink-0 ml-2">
      <!-- 1. Notifikasi Pesan Aksi Sementara (Flash Toast Notification) -->
      <Transition name="notif-pop">
        <div
          v-if="notificationMessage"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class="flex items-center space-x-1.5 rounded-lg border border-emerald-500/30 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300"
        >
          <Info class="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span class="max-w-[220px] truncate">{{ notificationMessage }}</span>
          <button
            type="button"
            @click="emit('clear-notification')"
            class="ml-1 rounded p-0.5 text-emerald-700 hover:bg-emerald-200/60 dark:text-emerald-400 dark:hover:bg-emerald-900"
            title="Tutup Notifikasi"
            aria-label="Tutup notifikasi"
          >
            <X class="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </Transition>

      <!-- 1b. Pencarian Cepat (Ctrl+K) -->
      <button
        type="button"
        @click="uiStore.setCommandPaletteOpen(true)"
        class="flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        title="Cari cepat guru, hari, atau menu (Ctrl+K)"
        aria-label="Buka pencarian cepat (Ctrl+K)"
      >
        <Search class="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span class="hidden lg:inline">Cari</span>
        <kbd class="hidden lg:inline rounded bg-slate-200/80 px-1 py-0.2 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">Ctrl+K</kbd>
      </button>

      <!-- 2. Aksi Proyek Utama -->
      <button
        type="button"
        @click="emit('open-file')"
        class="flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        title="Buka berkas .jadwal"
        aria-label="Buka berkas proyek"
      >
        <FolderOpen class="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span class="hidden xl:inline">Buka</span>
      </button>
      <button
        type="button"
        @click="emit('new-project')"
        class="flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        title="Buat proyek jadwal baru"
        aria-label="Buat proyek jadwal baru"
      >
        <FilePlus2 class="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span class="hidden xl:inline">Baru</span>
      </button>

      <!-- 3. Muat Ulang Tampilan Aplikasi -->
      <button
        type="button"
        @click="emit('refresh')"
        class="flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        title="Muat ulang tampilan aplikasi tanpa menutup jendela (Ctrl+R)"
        aria-label="Muat ulang tampilan aplikasi"
      >
        <RefreshCw class="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span class="hidden xl:inline">Muat Ulang</span>
      </button>

      <!-- 4. Status Bentrok Jadwal -->
      <button
        type="button"
        @click="openIssues"
        :class="[
          'flex items-center space-x-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors tabular-nums',
          errorCount > 0
            ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/50'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
        ]"
        :title="errorCount > 0 ? `Lihat ${errorCount} masalah jadwal` : 'Lihat hasil pemeriksaan jadwal'"
        :aria-label="errorCount > 0 ? `Lihat ${errorCount} masalah jadwal` : 'Lihat hasil pemeriksaan jadwal'"
      >
        <AlertTriangle v-if="errorCount > 0" class="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
        <CheckCircle2 v-else class="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span class="hidden md:inline font-mono">
          {{ errorCount > 0 ? `${errorCount} Masalah` : 'Tanpa Bentrok' }}
        </span>
      </button>

      <!-- 5. Status Penyimpanan Berkas (Dirty Flag & Quick Save) -->
      <button
        type="button"
        @click="emit('save')"
        :class="[
          'flex items-center space-x-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors shadow-xs',
          store.dirty
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60 font-semibold'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
        ]"
        title="Simpan jadwal (Ctrl+S)"
        aria-label="Simpan jadwal"
      >
        <span
          v-if="store.dirty"
          class="h-2 w-2 rounded-full bg-amber-500"
        />
        <Save class="h-3.5 w-3.5" :class="store.dirty ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'" aria-hidden="true" />
        <span class="hidden sm:inline">
          {{ store.dirty || !store.filePath ? 'Simpan' : 'Tersimpan' }}
        </span>
      </button>

      <!-- 6. Nama Berkas Jadwal (Compact Pill) -->
      <div
        class="hidden 2xl:flex items-center space-x-1.5 rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 max-w-[160px] truncate"
        :title="store.filePath || 'Belum disimpan'"
      >
        <FileText class="h-3 w-3 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        <span class="truncate font-mono">{{ fileName }}</span>
      </div>
    </div>
  </header>
</template>

<style scoped>
/* Motion Transisi Breadcrumb Halus */
.breadcrumb-shift-enter-active,
.breadcrumb-shift-leave-active {
  transition: opacity 0.18s cubic-bezier(0.16, 1, 0.3, 1), transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}
.breadcrumb-shift-enter-from {
  opacity: 0;
  transform: translateX(-4px);
}
.breadcrumb-shift-leave-to {
  opacity: 0;
  transform: translateX(4px);
}

/* Motion Transisi Pop-in Notifikasi */
.notif-pop-enter-active,
.notif-pop-leave-active {
  transition: opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1), transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.notif-pop-enter-from,
.notif-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.95);
}
</style>

