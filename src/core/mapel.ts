import { Mapel, Penugasan, ProyekData, ProyekMaster } from './types'

// parseCell menghapus spasi dan memecah sel pada karakter ini. Garis miring tetap boleh untuk kode gabungan.
const KARAKTER_TERLARANG = /[\s,+;|]/

export function samaNamaMapel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function samaKode(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase()
}

export function validateKode(kode: string): string | null {
  const bersih = kode.trim()
  if (!bersih) return 'Kode mapel wajib diisi.'
  if (KARAKTER_TERLARANG.test(bersih)) return 'Kode tidak boleh berisi spasi atau tanda , + ; |'
  return null
}

/** Kode dasar dipakai apa adanya jika bebas; jika tidak, diberi akhiran -2, -3, dan seterusnya. */
export function saranKode(dasar: string, terpakai: string[]): string {
  const used = new Set(terpakai.map((kode) => kode.trim().toUpperCase()))
  if (!used.has(dasar.toUpperCase())) return dasar
  let nomor = 2
  while (used.has(`${dasar}-${nomor}`.toUpperCase())) nomor += 1
  return `${dasar}-${nomor}`
}

export function penugasanMapel(penugasan: Penugasan[], nama: string): Penugasan[] {
  return penugasan.filter((item) => samaNamaMapel(item.mapel, nama))
}

/** Berkas lama belum memiliki daftar mapel, jadi daftar dilengkapi dari nama mapel di penugasan. */
export function withMapelMaster(data: ProyekData): ProyekData {
  const mapel = [...(data.master.mapel ?? [])]
  const jumlahAwal = mapel.length
  for (const item of data.master.penugasan) {
    const nama = item.mapel.trim()
    if (!nama || mapel.some((m) => samaNamaMapel(m.nama, nama))) continue
    const dasar = item.kode.trim() || nama.replace(/[\s,+;|]/g, '').slice(0, 3).toUpperCase() || 'MAPEL'
    mapel.push({
      id: `mapel:${item.id}`,
      kode: saranKode(dasar, mapel.map((m) => m.kode)),
      nama
    })
  }
  if (mapel.length === jumlahAwal) return data
  return { ...data, master: { ...data.master, mapel } }
}

export type HasilSimpanMapel =
  | { error: string }
  | { error: null; master: ProyekMaster; kodeBaru: Map<string, string> }

function validateMapel(mapel: Mapel, lainnya: Mapel[]): string | null {
  if (!mapel.nama) return 'Nama mata pelajaran wajib diisi.'
  const kodeError = validateKode(mapel.kode)
  if (kodeError) return kodeError
  const jp = mapel.jp_per_minggu
  if (jp !== undefined && (!Number.isInteger(jp) || jp < 0)) return 'JP per minggu harus berupa bilangan bulat, minimal 0.'
  if (lainnya.some((item) => samaNamaMapel(item.nama, mapel.nama))) return `Mata pelajaran "${mapel.nama}" sudah ada.`
  const pemilik = lainnya.find((item) => samaKode(item.kode, mapel.kode))
  return pemilik ? `Kode ${mapel.kode} sudah dipakai oleh ${pemilik.nama}.` : null
}

/** MAT menjadi MTK juga mengubah MAT-2 menjadi MTK-2; kode lain yang tidak berpola sama dibiarkan. */
function gantiKodeDasar(kode: string, lama: string, baru: string): string {
  const bersih = kode.trim().toUpperCase()
  const dasar = lama.trim().toUpperCase()
  if (bersih === dasar) return baru
  const akhiran = bersih.startsWith(`${dasar}-`) ? bersih.slice(dasar.length) : ''
  return /^-\d+$/.test(akhiran) ? baru + akhiran : kode
}

/** Menambah atau mengubah mapel, termasuk nama dan kode pada seluruh penugasannya. */
export function simpanMapel(master: ProyekMaster, input: Mapel): HasilSimpanMapel {
  const daftar = master.mapel ?? []
  const mapel: Mapel = { ...input, kode: input.kode.trim().toUpperCase(), nama: input.nama.trim() }
  const error = validateMapel(mapel, daftar.filter((item) => item.id !== mapel.id))
  if (error) return { error }

  const lama = daftar.find((item) => item.id === mapel.id)
  if (!lama) return { error: null, master: { ...master, mapel: [...daftar, mapel] }, kodeBaru: new Map() }

  const kodeBaru = new Map<string, string>()
  const penugasan = master.penugasan.map((item) => {
    if (!samaNamaMapel(item.mapel, lama.nama)) return item
    const kode = samaKode(lama.kode, mapel.kode) ? item.kode : gantiKodeDasar(item.kode, lama.kode, mapel.kode)
    if (!samaKode(kode, item.kode)) kodeBaru.set(item.kode.trim().toUpperCase(), kode)
    return { ...item, kode, mapel: mapel.nama }
  })

  const tujuan = new Set(kodeBaru.values())
  const bentrok = master.penugasan.find(
    (item, index) => samaKode(item.kode, penugasan[index].kode) && tujuan.has(item.kode.trim().toUpperCase())
  )
  if (bentrok) return { error: `Kode ${bentrok.kode} sudah dipakai pada penugasan ${bentrok.mapel}.` }

  return {
    error: null,
    master: { ...master, penugasan, mapel: daftar.map((item) => (item.id === mapel.id ? mapel : item)) },
    kodeBaru
  }
}
