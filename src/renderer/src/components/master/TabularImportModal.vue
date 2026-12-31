<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Upload, Download, Check, X, AlertTriangle, FileSpreadsheet } from 'lucide-vue-next'
import {
  buildGuruCsvTemplate,
  buildKelasCsvTemplate,
  parseGuruImport,
  parseKelasImport
} from '@core/tabular-import'
import { useScheduleStore } from '../../stores/scheduleStore'

const props = defineProps<{
  modelValue: boolean
  mode: 'guru' | 'kelas'
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'imported', count: number): void
}>()

const store = useScheduleStore()
const rawText = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)

watch(
  () => props.modelValue,
  (open) => {
    if (open) rawText.value = ''
  }
)

const guruResult = computed(() =>
  props.mode === 'guru' ? parseGuruImport(rawText.value, store.proyek.master.guru) : null
)

const kelasResult = computed(() =>
  props.mode === 'kelas'
    ? parseKelasImport(rawText.value, store.proyek.master.kelas, store.proyek.master.guru)
    : null
)

const validCount = computed(() =>
  props.mode === 'guru' ? guruResult.value?.valid.length || 0 : kelasResult.value?.valid.length || 0
)
const duplicates = computed(() =>
  props.mode === 'guru' ? guruResult.value?.duplicates || [] : kelasResult.value?.duplicates || []
)
const errors = computed(() =>
  props.mode === 'guru' ? guruResult.value?.errors || [] : kelasResult.value?.errors || []
)

function close(): void {
  emit('update:modelValue', false)
}

function triggerFile(): void {
  fileInputRef.value?.click()
}

function handleFileUpload(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = (e) => {
    if (typeof e.target?.result === 'string') {
      rawText.value = e.target.result
    }
  }
  reader.readAsText(file, 'utf-8')
  input.value = ''
}

function downloadTemplate(): void {
  const content = props.mode === 'guru' ? buildGuruCsvTemplate() : buildKelasCsvTemplate()
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = props.mode === 'guru' ? 'template-impor-guru.csv' : 'template-impor-kelas.csv'
  link.click()
  URL.revokeObjectURL(url)
}

function commitImport(): void {
  if (props.mode === 'guru' && guruResult.value && guruResult.value.valid.length > 0) {
    const count = guruResult.value.valid.length
    store.importGuruBatch(guruResult.value.valid)
    emit('imported', count)
    close()
  } else if (props.mode === 'kelas' && kelasResult.value && kelasResult.value.valid.length > 0) {
    const count = kelasResult.value.valid.length
    store.importKelasBatch(kelasResult.value.valid)
    emit('imported', count)
    close()
  }
}

function getGuruName(guruId: string | null | undefined): string {
  if (!guruId) return '-'
  return store.proyek.master.guru.find((g) => g.id === guruId)?.nama || '-'
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      tabindex="-1"
      @keydown.esc="close"
    >
      <div class="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <!-- Header -->
        <div class="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-400">
              <FileSpreadsheet class="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="import-modal-title" class="text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ mode === 'guru' ? 'Impor Data Guru (CSV / Tempel Excel)' : 'Impor Data Kelas (CSV / Tempel Excel)' }}
              </h3>
              <p class="text-xs text-slate-600 dark:text-slate-400">
                Salin langsung baris dari Excel/Dapodik lalu tempel di bawah, atau unggah berkas CSV.
              </p>
            </div>
          </div>
          <button
            type="button"
            @click="close"
            class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup dialog impor"
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs text-slate-700 dark:text-slate-300">
              <span class="font-semibold">Urutan kolom:</span>
              <span v-if="mode === 'guru'" class="font-mono text-[11px]"> Nama Guru · NIP/NUPTK · Kode (opsional) · Jabatan (opsional)</span>
              <span v-else class="font-mono text-[11px]"> Nama Kelas · Tingkat (opsional) · Wali Kelas (nama/kode, opsional)</span>
            </div>
            <div class="flex items-center gap-2">
              <input
                ref="fileInputRef"
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                class="hidden"
                @change="handleFileUpload"
              />
              <button
                type="button"
                @click="downloadTemplate"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <Download class="h-3.5 w-3.5" aria-hidden="true" />
                <span>Unduh Template CSV</span>
              </button>
              <button
                type="button"
                @click="triggerFile"
                class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition-colors"
              >
                <Upload class="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pilih Berkas CSV</span>
              </button>
            </div>
          </div>

          <div>
            <label for="tabular-import-textarea" class="sr-only">Tempel data dari Excel atau CSV</label>
            <textarea
              id="tabular-import-textarea"
              v-model="rawText"
              rows="5"
              :placeholder="
                mode === 'guru'
                  ? 'Tempel baris dari Excel di sini (Ctrl+V)...\nContoh:\nDrs. Budi Santoso, M.Pd.;198001012005011001;BS;Guru Matematika\nSiti Aminah, S.Pd.;198505122010012002;;Guru Bahasa'
                  : 'Tempel baris dari Excel di sini (Ctrl+V)...\nContoh:\nVII C;7;BS\nVII D;7;'
              "
              class="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 placeholder-slate-500 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-400"
            />
          </div>

          <!-- Ringkasan Hasil Parsing -->
          <div v-if="rawText.trim()" class="space-y-3">
            <div class="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span class="rounded-md bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                Siap diimpor: {{ validCount }}
              </span>
              <span
                v-if="duplicates.length > 0"
                class="rounded-md bg-amber-100 px-2.5 py-1 font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                Duplikat dilewati: {{ duplicates.length }}
              </span>
              <span
                v-if="errors.length > 0"
                class="rounded-md bg-rose-100 px-2.5 py-1 font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
              >
                Bermasalah: {{ errors.length }}
              </span>
            </div>

            <div
              v-if="errors.length > 0 || duplicates.length > 0"
              class="max-h-24 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200 space-y-0.5"
            >
              <div v-for="(msg, i) in [...errors, ...duplicates].slice(0, 8)" :key="i" class="flex items-center gap-1.5">
                <AlertTriangle class="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{{ msg }}</span>
              </div>
            </div>

            <!-- Tabel Pratinjau Data Valid -->
            <div
              v-if="validCount > 0"
              class="max-h-52 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800"
            >
              <table v-if="mode === 'guru' && guruResult" class="w-full text-left text-xs">
                <thead class="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th class="px-3 py-2">Kode</th>
                    <th class="px-3 py-2">Nama Guru</th>
                    <th class="px-3 py-2">NIP / NUPTK</th>
                    <th class="px-3 py-2">Jabatan</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr v-for="g in guruResult.valid" :key="g.id" class="bg-white dark:bg-slate-900">
                    <td class="px-3 py-1.5 font-mono font-bold text-emerald-700 dark:text-emerald-400">{{ g.kode_prefiks }}</td>
                    <td class="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-100">{{ g.nama }}</td>
                    <td class="px-3 py-1.5 font-mono text-slate-600 dark:text-slate-400">{{ g.nip_nuptk || '-' }}</td>
                    <td class="px-3 py-1.5 text-slate-600 dark:text-slate-400">{{ g.jabatan || '-' }}</td>
                  </tr>
                </tbody>
              </table>

              <table v-else-if="mode === 'kelas' && kelasResult" class="w-full text-left text-xs">
                <thead class="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th class="px-3 py-2">Nama Rombel</th>
                    <th class="px-3 py-2">Tingkat</th>
                    <th class="px-3 py-2">Wali Kelas</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr v-for="k in kelasResult.valid" :key="k.id" class="bg-white dark:bg-slate-900">
                    <td class="px-3 py-1.5 font-semibold text-slate-900 dark:text-slate-100">{{ k.nama }}</td>
                    <td class="px-3 py-1.5 font-mono text-slate-700 dark:text-slate-300">Kelas {{ k.tingkat }}</td>
                    <td class="px-3 py-1.5 text-slate-600 dark:text-slate-400">{{ getGuruName(k.wali_guru_id) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            @click="close"
            class="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Batal
          </button>
          <button
            type="button"
            :disabled="validCount === 0"
            @click="commitImport"
            class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
          >
            <Check class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Impor {{ validCount }} {{ mode === 'guru' ? 'Guru' : 'Kelas' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
