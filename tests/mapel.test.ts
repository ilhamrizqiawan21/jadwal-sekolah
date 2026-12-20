import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { saranKode, validateKode, withMapelMaster } from '../src/core/mapel'
import { assertProjectData } from '../src/main/storage'
import { createDummyProject } from '../src/core/dummy-data'
import { useScheduleStore } from '../src/renderer/src/stores/scheduleStore'

let store: ReturnType<typeof useScheduleStore>
const mat = { id: 'mat', kode: 'MAT', nama: 'Matematika', jp_per_minggu: 4 }

beforeEach(() => {
  setActivePinia(createPinia())
  store = useScheduleStore()
  store.addKelas({ id: 'A', nama: '7A' })
  for (const id of ['1', '2']) store.addGuru({ id, nama: id, tidak_bisa: {} })
})

describe('Kode mapel', () => {
  it('menyarankan kode yang belum dipakai', () => {
    expect(saranKode('MAT', [])).toBe('MAT')
    expect(saranKode('MAT', ['mat', 'MAT-2'])).toBe('MAT-3')
  })

  it('menolak kode kosong dan karakter pemisah yang dipakai kisi jadwal', () => {
    expect(validateKode(' ')).toContain('wajib')
    expect(validateKode('A|B')).toContain('|')
    expect(validateKode('A,B')).not.toBeNull()
    expect(validateKode('MAT 1')).not.toBeNull()
    expect(validateKode('15/A')).toBeNull()
    expect(validateKode('MAT-1')).toBeNull()
  })
})

describe('Daftar mapel', () => {
  it('membentuk daftar dari penugasan berkas lama tanpa duplikat', () => {
    const data = createDummyProject()
    const result = withMapelMaster(data)
    const names = new Set(data.master.penugasan.map((p) => p.mapel.trim().toLowerCase()))
    expect(result.master.mapel).toHaveLength(names.size)
    expect(data.master.mapel).toBeUndefined()
    expect(withMapelMaster(result)).toBe(result)
    expect(() => assertProjectData(result)).not.toThrow()
  })

  it('menolak daftar mapel yang rusak saat membuka berkas', () => {
    const data = withMapelMaster(createDummyProject())
    const rusak = { ...data, master: { ...data.master, mapel: [{ id: 'x', nama: 'X' }] } }
    expect(() => assertProjectData(rusak)).toThrow()
  })

  it('satu guru dapat memegang dua mapel dengan JP masing-masing', () => {
    store.saveMapel(mat)
    store.saveMapel({ id: 'ipa', kode: 'IPA', nama: 'IPA' })
    store.addPenugasan({ id: 'a', guru_id: '1', kode: 'MAT', mapel: 'Matematika', beban: { A: 4 } })
    store.addPenugasan({ id: 'b', guru_id: '1', kode: 'IPA', mapel: 'IPA', beban: { A: 2 } })
    store.setCell('Senin', 'B1', 'A', [['MAT'], ['IPA']])
    expect(store.terpasang).toMatchObject({ 'MAT:A': 1, 'IPA:A': 1 })
    expect(store.proyek.master.mapel).toHaveLength(2)
  })

  it('mengubah kode dan nama ikut memperbarui penugasan dan isi jadwal, lalu dapat diurungkan', () => {
    store.saveMapel(mat)
    store.addPenugasan({ id: 'a', guru_id: '1', kode: 'MAT', mapel: 'Matematika', beban: { A: 4 } })
    store.addPenugasan({ id: 'b', guru_id: '2', kode: 'MAT-2', mapel: 'matematika', beban: { A: 4 } })
    store.addPenugasan({ id: 'c', guru_id: '2', kode: 'ALJ', mapel: 'Matematika', beban: { A: 1 } })
    store.setCell('Senin', 'B1', 'A', [['MAT'], ['MAT-2', 'ALJ']])
    expect(store.saveMapel({ ...mat, kode: 'mtk', nama: 'Matematika Wajib' })).toBeNull()
    expect(store.proyek.master.penugasan.map((p) => [p.kode, p.mapel])).toEqual([
      ['MTK', 'Matematika Wajib'], ['MTK-2', 'Matematika Wajib'], ['ALJ', 'Matematika Wajib']
    ])
    expect(store.getCell('Senin', 'B1', 'A')).toEqual([['MTK'], ['MTK-2', 'ALJ']])
    store.undo()
    expect(store.getCell('Senin', 'B1', 'A')).toEqual([['MAT'], ['MAT-2', 'ALJ']])
    expect(store.proyek.master.mapel?.[0].kode).toBe('MAT')
  })

  it('menolak nama, kode, atau hasil kode penugasan yang sudah dipakai tanpa mengubah data', () => {
    store.saveMapel(mat)
    store.addPenugasan({ id: 'a', guru_id: '1', kode: 'MAT', mapel: 'Matematika', beban: { A: 4 } })
    store.addPenugasan({ id: 'b', guru_id: '2', kode: 'X', mapel: 'IPA', beban: { A: 4 } })
    store.saveMapel({ ...store.proyek.master.mapel!.find((m) => m.nama === 'IPA')!, kode: 'X' })
    const before = JSON.stringify(store.proyek)
    const history = store.undoStack.length
    expect(store.saveMapel({ id: 'n', kode: 'N', nama: ' matematika ' })).toContain('sudah ada')
    expect(store.saveMapel({ id: 'n', kode: 'mat', nama: 'Baru' })).toContain('sudah dipakai')
    expect(store.saveMapel({ ...mat, kode: 'X' })).toContain('sudah dipakai')
    expect(store.saveMapel({ ...mat, jp_per_minggu: -1 })).toContain('JP')
    expect(JSON.stringify(store.proyek)).toBe(before)
    expect(store.undoStack).toHaveLength(history)
  })

  it('hanya menghapus mapel yang tidak memiliki penugasan', () => {
    store.saveMapel(mat)
    store.addPenugasan({ id: 'a', guru_id: '1', kode: 'MAT', mapel: 'Matematika', beban: { A: 4 } })
    expect(store.deleteMapel('mat')).toContain('1 penugasan')
    store.deletePenugasan('a')
    expect(store.deleteMapel('mat')).toBeNull()
    expect(store.proyek.master.mapel).toEqual([])
  })
})

it('penugasan dengan mapel baru di tengah penyimpanan tidak membatalkan pencatatan lokasi berkas', async () => {
  const pending = store.saveSnapshot(async () => 'uji.jadwal')
  store.addPenugasan({ id: 'a', guru_id: '1', kode: 'MAT', mapel: 'Matematika', beban: { A: 4 } })
  expect(await pending).toBe('uji.jadwal')
  expect(store.filePath).toBe('uji.jadwal')
  expect(store.dirty).toBe(true)
})
