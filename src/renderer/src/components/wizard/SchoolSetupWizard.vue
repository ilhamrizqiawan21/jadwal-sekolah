<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import {
  School,
  Calendar,
  Clock,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  Upload,
  FileText
} from 'lucide-vue-next'
import { TingkatTingkat, SemesterTipe } from '@core/types'
import { HARI_5, HARI_6, HARI_7, PresetWaktuOptions } from '@core/default-presets'
import {
  WizardProfileData,
  validateProfileStep,
  buildProjectFromWizard
} from '@core/wizard-builder'
import { shouldConfirmProjectReplacement } from '@core/project-safety'
import { useScheduleStore } from '../../stores/scheduleStore'
import { useUiStore } from '../../stores/uiStore'

const props = defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'completed'): void
}>()

const scheduleStore = useScheduleStore()
const uiStore = useUiStore()

const currentStep = ref<number>(1)
const validationErrors = ref<string[]>([])

function createDefaultProfile(): WizardProfileData {
  return {
    nama_sekolah: '',
    jenjang: 'SMP',
    semester: 'GANJIL',
    tahun_pelajaran: '2026/2027',
    kota_tanggal: '',
    kepala_sekolah_nama: '',
    kepala_sekolah_nip: '',
    jabatan_pimpinan: 'Pimpinan Lembaga',
    jenis_lembaga: 'Lembaga Pendidikan',
    jenjang_custom: '',
    kop_base64: '',
    ttd_base64: ''
  }
}

// Form State
const profile = ref<WizardProfileData>(createDefaultProfile())

const polaMode = ref<'5' | '6' | 'custom'>('5')
const selectedHariAktif = ref<string[]>([...HARI_5])
const polaHari = computed(() => selectedHariAktif.value.length)
const presetJenjang = ref<TingkatTingkat>('SMP')

function resetWizardState(): void {
  currentStep.value = 1
  validationErrors.value = []
  profile.value = createDefaultProfile()
  polaMode.value = '5'
  selectedHariAktif.value = [...HARI_5]
  presetJenjang.value = 'SMP'
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) resetWizardState()
  }
)

function selectPolaMode(mode: '5' | '6' | 'custom'): void {
  polaMode.value = mode
  if (mode === '5') selectedHariAktif.value = [...HARI_5]
  else if (mode === '6') selectedHariAktif.value = [...HARI_6]
}

function applyHariPreset(days: string[]): void {
  polaMode.value = 'custom'
  selectedHariAktif.value = HARI_7.filter((h) => days.includes(h))
}

function toggleHariAktif(hari: string): void {
  polaMode.value = 'custom'
  const exists = selectedHariAktif.value.includes(hari)
  if (exists && selectedHariAktif.value.length <= 1) return
  const next = exists
    ? selectedHariAktif.value.filter((item) => item !== hari)
    : [...selectedHariAktif.value, hari]
  selectedHariAktif.value = HARI_7.filter((item) => next.includes(item))
}
const customWaktu = ref({
  durasiJP: 40,
  blokPerHari: 4,
  jamMulai: '07:00',
  jedaSetelahBlok: '2',
  tambahkanTutupJumat: false
})

function getCustomWaktuOptions(): PresetWaktuOptions {
  const [jam, menit] = customWaktu.value.jamMulai.split(':').map(Number)
  const jedaSetelahBlok = customWaktu.value.jedaSetelahBlok
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isInteger(item) && item > 0)

  return {
    durasiJP: customWaktu.value.durasiJP,
    blokPerHari: customWaktu.value.blokPerHari,
    jamMulaiMenit: (Number.isFinite(jam) ? jam : 7) * 60 + (Number.isFinite(menit) ? menit : 0),
    jedaSetelahBlok,
    tambahkanTutupJumat: customWaktu.value.tambahkanTutupJumat
  }
}

// Sinkronkan presetJenjang saat jenjang di step 1 berubah
function onJenjangChange(): void {
  presetJenjang.value = profile.value.jenjang
}

function handleImageUpload(field: 'kop_base64' | 'ttd_base64', event: Event): void {
  const target = event.target as HTMLInputElement
  if (target.files && target.files[0]) {
    const file = target.files[0]
    const reader = new FileReader()
    reader.onload = (e) => {
      if (typeof e.target?.result === 'string') {
        profile.value[field] = e.target.result
      }
    }
    reader.readAsDataURL(file)
  }
}

function nextStep(): void {
  validationErrors.value = []

  if (currentStep.value === 1) {
    const errors = validateProfileStep(profile.value)
    if (errors.length > 0) {
      validationErrors.value = errors
      return
    }
  }

  if (currentStep.value === 3 && presetJenjang.value === 'LAINNYA') {
    if (customWaktu.value.durasiJP < 1 || customWaktu.value.durasiJP > 180) {
      validationErrors.value.push('Isi durasi satu JP antara 1 dan 180 menit.')
    }
    if (customWaktu.value.blokPerHari < 1 || customWaktu.value.blokPerHari > 12) {
      validationErrors.value.push('Isi jumlah sesi antara 1 dan 12 per hari.')
    }
    if (validationErrors.value.length > 0) return
  }

  if (currentStep.value < 4) {
    currentStep.value++
  }
}

function prevStep(): void {
  validationErrors.value = []
  if (currentStep.value > 1) {
    currentStep.value--
  }
}

async function finishWizard(): Promise<void> {
  if (
    shouldConfirmProjectReplacement(scheduleStore.proyek, scheduleStore.filePath, scheduleStore.dirty) &&
    !(await uiStore.showConfirm(
      'Buat jadwal kosong? Perubahan pada jadwal saat ini yang belum disimpan akan hilang.',
      {
        title: 'Buat Proyek Baru',
        confirmLabel: 'Buat Jadwal'
      }
    ))
  ) {
    return
  }

  const baseOptions: PresetWaktuOptions =
    presetJenjang.value === 'LAINNYA' ? getCustomWaktuOptions() : {}
  const waktuOptions: PresetWaktuOptions =
    polaMode.value === 'custom'
      ? { ...baseOptions, hariAktif: selectedHariAktif.value }
      : baseOptions

  const newProject = buildProjectFromWizard(
    profile.value,
    polaHari.value,
    presetJenjang.value,
    waktuOptions
  )
  scheduleStore.loadProjectData(newProject, null)
  emit('completed')
  emit('update:modelValue', false)
}

function closeModal(): void {
  emit('update:modelValue', false)
}

async function loadDemoProject(): Promise<void> {
  if (
    shouldConfirmProjectReplacement(scheduleStore.proyek, scheduleStore.filePath, scheduleStore.dirty) &&
    !(await uiStore.showConfirm('Buka contoh jadwal? Perubahan yang belum disimpan akan hilang.', {
      title: 'Contoh Jadwal',
      confirmLabel: 'Buka Contoh'
    }))
  ) {
    return
  }
  scheduleStore.loadDummyProject()
  emit('completed')
  emit('update:modelValue', false)
}

const steps = [
  { id: 1, title: 'Profil Lembaga', icon: School },
  { id: 2, title: 'Pola Hari', icon: Calendar },
  { id: 3, title: 'Struktur Jam', icon: Clock },
  { id: 4, title: 'Konfirmasi', icon: CheckCircle2 }
]
</script>

<template>
  <div
    v-if="modelValue"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200"
    role="dialog"
    aria-modal="true"
    aria-labelledby="setup-wizard-title"
    tabindex="-1"
    @keydown.esc="closeModal"
  >
    <div
      class="flex max-h-[90vh] h-[620px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
    >
      <!-- Header panduan penyiapan -->
      <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/80">
        <div class="flex items-center space-x-3">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
          >
            <Calendar class="h-5 w-5" />
          </div>
          <div>
            <h2 id="setup-wizard-title" class="text-base font-semibold text-slate-900 dark:text-slate-100">Buat Jadwal Baru</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">Atur profil lembaga, pola hari, dan waktu belajar</p>
          </div>
        </div>
        <button
          type="button"
          @click="closeModal"
          class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          aria-label="Tutup panduan penyiapan"
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      <!-- Step Indicator Bar -->
      <div class="border-b border-slate-200/80 bg-slate-50/50 px-6 py-3 dark:border-slate-800/80 dark:bg-slate-950/40">
        <div class="flex items-center justify-between">
          <template v-for="(step, idx) in steps" :key="step.id">
            <div class="flex items-center space-x-2.5">
              <div
                :class="[
                  'flex h-7 w-7 items-center justify-center rounded-lg text-xs font-semibold transition-all',
                  currentStep === step.id
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 dark:bg-emerald-500 dark:text-slate-950 dark:shadow-emerald-500/30'
                    : currentStep > step.id
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/30'
                    : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                ]"
              >
                <component :is="step.icon" class="h-3.5 w-3.5" />
              </div>
              <span
                :class="[
                  'text-xs font-medium',
                  currentStep === step.id
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : currentStep > step.id
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'text-slate-400 dark:text-slate-500'
                ]"
              >
                {{ step.title }}
              </span>
            </div>
            <div
              v-if="idx < steps.length - 1"
              class="h-px flex-1 mx-3 bg-slate-200 dark:bg-slate-800"
            />
          </template>
        </div>
      </div>

      <!-- Step Content Area -->
      <div class="flex-1 overflow-y-auto p-6 text-slate-800 dark:text-slate-200">
        <!-- Error Banner -->
        <div
          v-if="validationErrors.length > 0"
          class="mb-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <div class="font-semibold mb-1">Periksa isian berikut:</div>
          <ul class="list-disc pl-4 space-y-0.5">
            <li v-for="err in validationErrors" :key="err">{{ err }}</li>
          </ul>
        </div>

        <!-- Step 1: Profil Lembaga -->
        <div v-if="currentStep === 1" class="space-y-4">
          <div class="grid grid-cols-2 gap-4">
            <div class="col-span-2">
              <label for="wizard-nama-sekolah" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nama Lembaga *</label>
              <input
                id="wizard-nama-sekolah"
                v-model="profile.nama_sekolah"
                type="text"
                placeholder="Nama sekolah atau lembaga"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-500 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <div>
              <label for="wizard-jenjang" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Jenjang Pendidikan *</label>
              <select
                id="wizard-jenjang"
                v-model="profile.jenjang"
                @change="onJenjangChange"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="PAUD">PAUD</option>
                <option value="TK">TK / RA</option>
                <option value="SD">SD</option>
                <option value="MI">MI</option>
                <option value="SMP">SMP</option>
                <option value="MTs">MTs</option>
                <option value="SMA">SMA</option>
                <option value="MA">MA</option>
                <option value="SMK">SMK (Sekolah Menengah Kejuruan)</option>
                <option value="PKBM">PKBM / Pendidikan Kesetaraan</option>
                <option value="PESANTREN">Pesantren / Asrama</option>
                <option value="LAINNYA">Lainnya</option>
              </select>
            </div>

            <div v-if="profile.jenjang === 'LAINNYA'">
              <label for="wizard-jenjang-custom" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nama Jenjang / Program</label>
              <input
                id="wizard-jenjang-custom"
                v-model="profile.jenjang_custom"
                type="text"
                placeholder="Contoh: Kursus, Akademi, atau Program Internal"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-500 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <div>
              <label for="wizard-tahun" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tahun Pelajaran *</label>
              <input
                id="wizard-tahun"
                v-model="profile.tahun_pelajaran"
                type="text"
                placeholder="2026/2027"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-500 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <div>
              <span class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Semester *</span>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  @click="profile.semester = 'GANJIL'"
                  :aria-pressed="profile.semester === 'GANJIL'"
                  :class="[
                    'rounded-lg border px-3 py-2 text-xs font-semibold transition-colors text-center',
                    profile.semester === 'GANJIL'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-300 bg-slate-50 text-slate-700 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-slate-100'
                  ]"
                >
                  Ganjil
                </button>
                <button
                  type="button"
                  @click="profile.semester = 'GENAP'"
                  :aria-pressed="profile.semester === 'GENAP'"
                  :class="[
                    'rounded-lg border px-3 py-2 text-xs font-semibold transition-colors text-center',
                    profile.semester === 'GENAP'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-300 bg-slate-50 text-slate-700 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-slate-100'
                  ]"
                >
                  Genap
                </button>
              </div>
            </div>

            <div>
              <label for="wizard-kota" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Kota dan Tanggal</label>
              <input
                id="wizard-kota"
                v-model="profile.kota_tanggal"
                type="text"
                placeholder="Contoh: Jakarta, 13 Juli 2026"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label for="wizard-pimpinan-nama" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nama Penanggung Jawab / Pimpinan</label>
              <input
                id="wizard-pimpinan-nama"
                v-model="profile.kepala_sekolah_nama"
                type="text"
                placeholder="Nama lengkap beserta gelar"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label for="wizard-pimpinan-nip" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nomor Identitas Pimpinan</label>
              <input
                id="wizard-pimpinan-nip"
                v-model="profile.kepala_sekolah_nip"
                type="text"
                placeholder="Jika ada"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label for="wizard-pimpinan-jabatan" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Jabatan Penanggung Jawab</label>
              <input
                id="wizard-pimpinan-jabatan"
                v-model="profile.jabatan_pimpinan"
                type="text"
                placeholder="Misalnya: Kepala Lembaga, Direktur, atau Pengasuh"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-500 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
              />
            </div>

            <!-- Upload Logo/Kop & TTD Opsional -->
            <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <label for="wizard-kop" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Kop / Logo Lembaga (Opsional)</label>
              <input
                id="wizard-kop"
                type="file"
                accept="image/*"
                @change="(e) => handleImageUpload('kop_base64', e)"
                class="text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:text-slate-800 hover:file:bg-slate-300 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200 dark:hover:file:bg-slate-700"
              />
              <span v-if="profile.kop_base64" class="block text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1">Gambar dipilih</span>
            </div>

            <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <label for="wizard-ttd" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Gambar Tanda Tangan (Opsional)</label>
              <input
                id="wizard-ttd"
                type="file"
                accept="image/*"
                @change="(e) => handleImageUpload('ttd_base64', e)"
                class="text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:text-slate-800 hover:file:bg-slate-300 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200 dark:hover:file:bg-slate-700"
              />
              <span v-if="profile.ttd_base64" class="block text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1">Tanda tangan dipilih</span>
            </div>
          </div>
        </div>

        <!-- Step 2: Pola Hari Belajar -->
        <div v-if="currentStep === 2" class="space-y-4">
          <div class="text-sm text-slate-700 dark:text-slate-300 mb-2">
            Hari apa saja kegiatan belajar berlangsung?
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <!-- Pilihan 5 Hari -->
            <button
              type="button"
              @click="selectPolaMode('5')"
              :aria-pressed="polaMode === '5'"
              :class="[
                'text-left rounded-2xl border p-4 transition-colors',
                polaMode === '5'
                  ? 'border-emerald-600 bg-emerald-50/80 shadow-sm dark:bg-emerald-500/15'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700'
              ]"
            >
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-semibold text-slate-900 dark:text-slate-100">5 Hari (Sen–Jum)</span>
                <span
                  :class="[
                    'h-5 w-5 rounded-full border flex items-center justify-center text-xs',
                    polaMode === '5'
                      ? 'border-emerald-600 bg-emerald-600 text-white font-bold'
                      : 'border-slate-300 dark:border-slate-700'
                  ]"
                >
                  <span v-if="polaMode === '5'">✓</span>
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Senin sampai Jumat, libur Sabtu & Minggu.
              </p>
            </button>

            <!-- Pilihan 6 Hari -->
            <button
              type="button"
              @click="selectPolaMode('6')"
              :aria-pressed="polaMode === '6'"
              :class="[
                'text-left rounded-2xl border p-4 transition-colors',
                polaMode === '6'
                  ? 'border-emerald-600 bg-emerald-50/80 shadow-sm dark:bg-emerald-500/15'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700'
              ]"
            >
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-semibold text-slate-900 dark:text-slate-100">6 Hari (Sen–Sab)</span>
                <span
                  :class="[
                    'h-5 w-5 rounded-full border flex items-center justify-center text-xs',
                    polaMode === '6'
                      ? 'border-emerald-600 bg-emerald-600 text-white font-bold'
                      : 'border-slate-300 dark:border-slate-700'
                  ]"
                >
                  <span v-if="polaMode === '6'">✓</span>
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Senin sampai Sabtu, libur hari Minggu.
              </p>
            </button>

            <!-- Pilihan Fleksibel / Kustom -->
            <button
              type="button"
              @click="selectPolaMode('custom')"
              :aria-pressed="polaMode === 'custom'"
              :class="[
                'text-left rounded-2xl border p-4 transition-colors',
                polaMode === 'custom'
                  ? 'border-emerald-600 bg-emerald-50/80 shadow-sm dark:bg-emerald-500/15'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700'
              ]"
            >
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-semibold text-slate-900 dark:text-slate-100">Pilih Hari Sendiri</span>
                <span
                  :class="[
                    'h-5 w-5 rounded-full border flex items-center justify-center text-xs',
                    polaMode === 'custom'
                      ? 'border-emerald-600 bg-emerald-600 text-white font-bold'
                      : 'border-slate-300 dark:border-slate-700'
                  ]"
                >
                  <span v-if="polaMode === 'custom'">✓</span>
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Pilih hari belajar satu per satu, termasuk Minggu.
              </p>
            </button>
          </div>

          <!-- Pemilih Hari Aktif & Libur -->
          <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {{ selectedHariAktif.length }} hari belajar, {{ 7 - selectedHariAktif.length }} hari libur
              </span>
              <div class="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  @click="applyHariPreset(['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis'])"
                  class="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Libur Jum–Sab (Minggu–Kam)
                </button>
                <button
                  type="button"
                  @click="applyHariPreset(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Sabtu', 'Minggu'])"
                  class="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Libur Jumat (6 Hari)
                </button>
                <button
                  type="button"
                  @click="applyHariPreset(HARI_7)"
                  class="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  7 Hari Penuh
                </button>
              </div>
            </div>

            <div class="grid grid-cols-7 gap-2">
              <button
                v-for="hari in HARI_7"
                :key="hari"
                type="button"
                @click="toggleHariAktif(hari)"
                :class="[
                  'flex flex-col items-center justify-center rounded-xl border py-2.5 px-1 text-xs font-semibold transition-all',
                  selectedHariAktif.includes(hari)
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500'
                ]"
              >
                <span>{{ hari }}</span>
                <span class="mt-0.5 text-[10px] font-normal">
                  {{ selectedHariAktif.includes(hari) ? 'Aktif' : 'Libur' }}
                </span>
              </button>
            </div>
          </div>
        </div>

        <!-- Step 3: Struktur Jam & Preset Alokasi -->
        <div v-if="currentStep === 3" class="space-y-4">
          <div class="text-sm text-slate-600 dark:text-slate-300 mb-2">
            Pilih durasi satu jam pelajaran (JP) dan jumlah sesi per hari.
          </div>

          <div class="grid grid-cols-2 gap-3.5">
            <button
              v-for="item in [
                { id: 'SD', title: 'SD / MI', durasi: '35 menit per JP', jam: '3 sesi (6 JP)', desc: 'Jumat 2 sesi (4 JP)' },
                { id: 'SMP', title: 'SMP / MTs', durasi: '40 menit per JP', jam: '4 sesi (8 JP)', desc: 'Jumat 3 sesi (6 JP)' },
                { id: 'SMA', title: 'SMA / MA', durasi: '45 menit per JP', jam: '5 sesi (10 JP)', desc: 'Jumat 4 sesi (8 JP)' },
                { id: 'SMK', title: 'SMK', durasi: '45 menit per JP', jam: '5 sesi (10 JP)', desc: 'Jumat 4 sesi (8 JP)' },
                { id: 'LAINNYA', title: 'Atur Sendiri', durasi: 'Durasi pilihan', jam: 'Tentukan jumlah sesi', desc: 'Atur jam mulai dan waktu istirahat.' }
              ]"
              :key="item.id"
              type="button"
              @click="presetJenjang = item.id as TingkatTingkat"
              :aria-pressed="presetJenjang === item.id"
              :class="[
                'text-left rounded-xl border p-4 transition-colors',
                presetJenjang === item.id
                  ? 'border-emerald-600 bg-emerald-50/80 shadow-sm dark:bg-emerald-500/15'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700'
              ]"
            >
              <div class="flex items-center justify-between mb-1.5">
                <span class="font-semibold text-slate-900 dark:text-slate-100 text-sm">{{ item.title }}</span>
                <span class="rounded-full bg-emerald-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:text-emerald-400">
                  {{ item.durasi }}
                </span>
              </div>
              <div class="text-[11px] font-mono text-slate-700 dark:text-slate-300 mb-1.5">{{ item.jam }}</div>
              <p class="text-xs text-slate-600 dark:text-slate-400">{{ item.desc }}</p>
            </button>
          </div>
          <div v-if="presetJenjang === 'LAINNYA'" class="grid grid-cols-2 gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50/50 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/5">
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Durasi 1 JP (menit)</label>
              <input v-model.number="customWaktu.durasiJP" type="number" min="1" max="180" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Sesi KBM per hari (2 JP per sesi)</label>
              <input v-model.number="customWaktu.blokPerHari" type="number" min="1" max="12" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Jam mulai</label>
              <input v-model="customWaktu.jamMulai" type="time" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Istirahat setelah sesi keberapa?</label>
              <input v-model="customWaktu.jedaSetelahBlok" type="text" placeholder="2,4" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <label class="col-span-2 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input v-model="customWaktu.tambahkanTutupJumat" type="checkbox" class="rounded border-slate-300 text-emerald-600" />
              Tambahkan waktu salat Jumat jika tidak bertabrakan dengan jam belajar
            </label>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 italic mt-2">
            Setelah jadwal dibuat, ubah jam mulai, durasi, atau nama sesi di menu Sesi KBM.
          </p>
        </div>

        <!-- Step 4: Konfirmasi -->
        <div v-if="currentStep === 4" class="space-y-4">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3 dark:border-slate-800 dark:bg-slate-950/70">
            <h3 class="text-sm font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider mb-2">
              Periksa Jadwal Baru
            </h3>

            <div class="grid grid-cols-2 gap-y-2 text-xs">
              <div class="text-slate-500 dark:text-slate-400">Nama Lembaga:</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">{{ profile.nama_sekolah }}</div>

              <div class="text-slate-500 dark:text-slate-400">Jenjang dan jam belajar</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">{{ profile.jenjang }} ({{ presetJenjang === 'LAINNYA' ? 'jam pilihan sendiri' : 'jam belajar ' + presetJenjang }})</div>

              <div class="text-slate-500 dark:text-slate-400">Tahun Pelajaran:</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">{{ profile.tahun_pelajaran }}, semester {{ profile.semester }}</div>

              <div class="text-slate-500 dark:text-slate-400">Pola Hari:</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">{{ polaHari }} hari belajar</div>

              <div class="text-slate-500 dark:text-slate-400">Penanggung Jawab:</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">
                {{ profile.kepala_sekolah_nama || 'Belum diisi' }}
                <span v-if="profile.kepala_sekolah_nip" class="text-slate-500 dark:text-slate-400"> (NIP: {{ profile.kepala_sekolah_nip }})</span>
              </div>

              <div class="text-slate-500 dark:text-slate-400">Kota dan tanggal</div>
              <div class="font-medium text-slate-900 dark:text-slate-100">{{ profile.kota_tanggal || '-' }}</div>
            </div>
          </div>

          <div class="rounded-xl border border-emerald-500/30 bg-emerald-50 p-4 text-xs text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/5 dark:text-emerald-300">
            <p>
              Jadwal baru masih kosong. Tambahkan guru dan kelas, lalu isi Beban Mengajar.
            </p>
          </div>
        </div>
      </div>

      <!-- Footer Buttons -->
      <div class="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/80">
        <div class="flex items-center space-x-2">
          <button
            v-if="currentStep > 1"
            type="button"
            @click="prevStep"
            class="flex items-center space-x-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <ChevronLeft class="h-4 w-4" />
            <span>Sebelumnya</span>
          </button>

          <button
            type="button"
            @click="loadDemoProject"
            class="flex items-center space-x-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20 transition-colors"
            title="Buka contoh jadwal yang sudah diisi"
          >
            <FileText class="h-3.5 w-3.5" />
            <span>Buka Contoh Jadwal</span>
          </button>
        </div>

        <div class="flex items-center space-x-2.5">
          <button
            type="button"
            @click="closeModal"
            class="rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
          >
            Batal
          </button>

          <button
            v-if="currentStep < 4"
            type="button"
            @click="nextStep"
            class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors shadow-sm"
          >
            <span>Lanjut</span>
            <ChevronRight class="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            v-else
            type="button"
            @click="finishWizard"
            class="flex items-center space-x-1.5 rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors shadow-sm"
          >
            <CheckCircle2 class="h-4 w-4" aria-hidden="true" />
            <span>Buat Jadwal</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
