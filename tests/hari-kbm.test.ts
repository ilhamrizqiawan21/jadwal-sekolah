import { describe, expect, it } from 'vitest'
import { lengkapiHari, salinSesiKeHari, ubahStatusHari, HariSesi } from '../src/core/hari-kbm'
import { HARI_7 } from '../src/core/default-presets'

const hari = (aktif: boolean, ...ids: string[]): HariSesi<{ id: string }> => ({
  aktif,
  judul: 'X',
  slots: ids.map((id) => ({ id }))
})

describe('Hari belajar dan hari libur', () => {
  it('menampilkan tujuh hari berurutan dan menandai hari yang belum ada sebagai libur', () => {
    const result = lengkapiHari({ Sabtu: hari(true, 'B1'), Senin: hari(true, 'B1') })
    expect(Object.keys(result)).toEqual(HARI_7)
    expect(result.Minggu).toEqual({ aktif: false, judul: 'MINGGU', slots: [] })
    expect(result.Sabtu.aktif).toBe(true)
  })

  it('mempertahankan hari dengan nama khusus dari berkas lama', () => {
    expect(Object.keys(lengkapiHari({ Ahad: hari(true, 'B1') }))).toEqual([...HARI_7, 'Ahad'])
  })

  it('mendukung libur Senin dan masuk Minggu dengan susunan sesi dari hari belajar lain', () => {
    const awal = lengkapiHari({ Senin: hari(true, 'UP', 'B1'), Selasa: hari(true, 'B1', 'B2') })
    const result = ubahStatusHari(ubahStatusHari(awal, 'Senin', false), 'Minggu', true)
    expect(result.Senin).toEqual({ ...awal.Senin, aktif: false })
    expect(result.Minggu.aktif).toBe(true)
    expect(result.Minggu.slots).toEqual(awal.Selasa.slots)
    expect(awal.Minggu.slots).toEqual([])
  })

  it('tidak meliburkan satu-satunya hari belajar', () => {
    const awal = lengkapiHari({ Jumat: hari(true, 'B1') })
    expect(ubahStatusHari(awal, 'Jumat', false)).toBe(awal)
  })

  it('menyalin sesi hanya ke hari yang dipilih tanpa mengubah status dan judulnya', () => {
    const awal = { Senin: hari(true, 'B1', 'B2'), Selasa: hari(true, 'B9'), Rabu: hari(false, 'B8') }
    const result = salinSesiKeHari(awal, 'Senin', ['Rabu', 'Senin', 'TidakAda'])
    expect(result.Rabu).toEqual({ aktif: false, judul: 'X', slots: [{ id: 'B1' }, { id: 'B2' }] })
    expect(result.Selasa).toBe(awal.Selasa)
    expect(result.Rabu.slots[0]).not.toBe(awal.Senin.slots[0])
    expect(Object.keys(result)).toEqual(['Senin', 'Selasa', 'Rabu'])
  })
})
