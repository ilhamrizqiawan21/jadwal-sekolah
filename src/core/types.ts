/**
 * Model data & types untuk Jadwal Pendidikan (v2)
 * Pure TypeScript — 0 UI dependency
 */

export type TingkatTingkat =
  | 'PAUD'
  | 'TK'
  | 'SD'
  | 'MI'
  | 'SMP'
  | 'MTs'
  | 'SMA'
  | 'MA'
  | 'SMK'
  | 'PKBM'
  | 'PESANTREN'
  | 'LAINNYA'
export type SemesterTipe = 'GANJIL' | 'GENAP'
export type SlotTipe = 'kbm' | 'jeda' | 'upacara' | 'ibadah' | 'tutup'
export type MasalahTingkat = 'error' | 'warn' | 'info'
export type MasalahJenis =
  | 'bentrok'
  | 'tidak_bisa'
  | 'kode_asing'
  | 'beban_lebih'
  | 'beban_kurang'
  | 'kode_ganda'

export interface PejabatTtd {
  jabatan: string
  nama: string
  nip: string
}

export interface Metadata {
  nama_sekolah: string
  jenjang: TingkatTingkat
  semester: SemesterTipe
  tahun_pelajaran: string
  kota_tanggal: string
  pejabat_ttd: PejabatTtd
  jenis_lembaga?: string
  jenjang_custom?: string
  kop_base64?: string
  logo_base64?: string
  alamat_sekolah?: string
  notaris?: string
  ttd_base64?: string
}

export interface SlotJam {
  id: string // e.g. "B1", "UP", "JD1"
  tipe: SlotTipe
  label: string
  waktu: string[] // e.g. ["07.00-07.45", "07.45-08.30"]
  jp: number[] // e.g. [1, 2]
  warna?: string
}

export interface HariKBM {
  aktif: boolean
  judul: string // e.g. "SENIN"
  slots: SlotJam[]
}

export interface StrukturWaktu {
  pola_hari: number
  durasi_jp_menit: number
  /** Jumlah Jam Pelajaran dalam satu sesi/blok KBM. Berkas lama diasumsikan 2 JP. */
  jp_per_sesi?: 1 | 2
  hari: Record<string, HariKBM>
}

export interface Guru {
  id: string
  nama: string
  nip_nuptk?: string
  nip?: string
  kode_prefiks?: string
  jabatan?: string
  warna_badge?: string
  warna?: string
  // permintaan jam: { hari: [slot_id, ...] }
  tidak_bisa: Record<string, string[]>
}

export interface Kelas {
  id: string
  nama: string
  tingkat?: number
  wali_guru_id?: string | null
  urutan?: number
}

export interface Penugasan {
  id: string
  guru_id: string
  guru_ids?: string[]
  kode: string
  mapel: string
  kelompok?: string
  kategori?: string
  warna_sel?: string
  warna?: string
  bbt_jam?: number
  merah?: boolean
  keterangan?: string
  // beban: { [kelas_id]: target_jp }
  beban: Record<string, number>
}

export interface Mapel {
  id: string
  kode: string
  nama: string
  /** JP bawaan saat mapel dipilih di Beban Mengajar. */
  jp_per_minggu?: number
}

export interface ProyekMaster {
  /** Opsional karena berkas lama hanya menyimpan nama mapel di penugasan. */
  mapel?: Mapel[]
  kelas: Kelas[]
  guru: Guru[]
  penugasan: Penugasan[]
}

// jadwal[hari][slot_id][kelas_id] = [ [jp1_kodes], [jp2_kodes] ]
export type CellContent = string[][]
export type JadwalGrid = Record<string, Record<string, Record<string, CellContent>>>

export interface ProyekData {
  format_version: number
  app_version: string
  created_at: string
  updated_at: string
  meta: Metadata
  struktur_waktu: StrukturWaktu
  master: ProyekMaster
  jadwal: JadwalGrid
  seq?: number
}

// ------------------------------------------------------------- Validasi / Masalah
export type SelKoordinat = [string, string, string] // [hari, slot_id, kelas_id]

export interface Masalah {
  jenis: MasalahJenis
  tingkat: MasalahTingkat
  pesan: string
  ringkas: string
  sel: SelKoordinat[]
  guru_id?: string
  kode?: string
}

export interface HasilPemeriksaan {
  masalah: Masalah[]
  per_sel: Record<string, Masalah[]> // key: "hari:slot_id:kelas_id"
  terpasang: Record<string, number> // key: "KODE:kelas_id" -> jumlah JP
  jumlah: (tingkat: MasalahTingkat) => number
  adaError: () => boolean
}
