import { HARI_7 } from './default-presets'

/** Bentuk minimum satu hari; berlaku untuk data tersimpan maupun draf di menu Sesi KBM. */
export interface HariSesi<T extends object> {
  aktif: boolean
  judul: string
  slots: T[]
}

export type DaftarHari<T extends object> = Record<string, HariSesi<T>>

function salinSlots<T extends object>(slots: T[]): T[] {
  return slots.map((slot) => ({ ...slot }))
}

/** Mengurutkan Senin–Minggu dan menambahkan hari yang belum ada sebagai hari libur. */
export function lengkapiHari<T extends object>(hari: DaftarHari<T>): DaftarHari<T> {
  const lengkap: DaftarHari<T> = {}
  for (const nama of HARI_7) {
    lengkap[nama] = hari[nama] ?? { aktif: false, judul: nama.toUpperCase(), slots: [] }
  }
  return { ...lengkap, ...hari }
}

/**
 * Mengubah satu hari menjadi hari belajar atau libur. Minimal satu hari tetap aktif.
 * Hari tanpa sesi meminjam susunan hari belajar pertama agar dapat langsung dipakai.
 */
export function ubahStatusHari<T extends object>(
  hari: DaftarHari<T>,
  nama: string,
  aktif: boolean
): DaftarHari<T> {
  const target = hari[nama]
  if (!target || target.aktif === aktif) return hari

  const hariLainAktif = Object.entries(hari).filter(([key, item]) => key !== nama && item.aktif)
  if (!aktif && hariLainAktif.length === 0) return hari

  const contoh = hariLainAktif.find(([, item]) => item.slots.length > 0)?.[1].slots ?? []
  const slots = aktif && target.slots.length === 0 ? salinSlots(contoh) : target.slots
  return { ...hari, [nama]: { ...target, aktif, slots } }
}

/** Menyalin susunan sesi ke hari terpilih. Status dan judul hari tujuan tidak berubah. */
export function salinSesiKeHari<T extends object>(
  hari: DaftarHari<T>,
  sumber: string,
  tujuan: string[]
): DaftarHari<T> {
  const asal = hari[sumber]
  if (!asal) return hari
  return Object.fromEntries(
    Object.entries(hari).map(([nama, item]) =>
      nama !== sumber && tujuan.includes(nama)
        ? [nama, { ...item, slots: salinSlots(asal.slots) }]
        : [nama, item]
    )
  )
}
