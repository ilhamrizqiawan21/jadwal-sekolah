import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useScheduleStore } from '../src/renderer/src/stores/scheduleStore'
import { parseCellJP } from '../src/core/cell-parser'
import { periksa } from '../src/core/checker'
import { createAutoSaveController } from '../src/renderer/src/utils/auto-save'

let store: ReturnType<typeof useScheduleStore>
const cell = ['Senin', 'B1', 'A'] as const
const assignment = { id: 'm', guru_id: '1', kode: 'M', mapel: 'Mat', beban: { A: 1 } }

beforeEach(() => {
  setActivePinia(createPinia())
  store = useScheduleStore()
  for (const id of ['A', 'B', 'C', 'D']) store.addKelas({ id, nama: id })
  for (const id of ['1', '2', '3']) store.addGuru({ id, nama: id, tidak_bisa: {} })
  store.addPenugasan(assignment)
})

it('01 mempertahankan perubahan selama simpan dan menulisnya pada interval berikutnya', async () => {
  store.filePath = 'test.jadwal'
  const states: string[] = []
  const write = vi.fn(async () => 'test.jadwal')
  const controller = createAutoSaveController({
    shouldSave: () => store.dirty,
    save: async () => {
      await store.saveSnapshot(write)
      return !store.dirty
    },
    onStateChange: state => states.push(state)
  })
  const pending = controller.trigger()
  store.updateMetadata({ nama_sekolah: 'Baru' })
  await pending
  expect(states).toEqual(['saving', 'dirty'])
  expect(store.dirty).toBe(true)
  await controller.trigger()
  expect(write).toHaveBeenCalledTimes(2)
  expect(store.dirty).toBe(false)
})

it('01 tidak mengubah proyek pengganti atau memulai dua penulisan bersamaan', async () => {
  const write = vi.fn(async () => 'lama.jadwal')
  const pending = store.saveSnapshot(write)
  const duplicate = store.saveSnapshot(write)
  store.resetToEmptyProject()
  store.updateMetadata({ nama_sekolah: 'Baru' })
  await Promise.all([pending, duplicate])
  expect(write).toHaveBeenCalledTimes(1)
  expect(store.filePath).toBeNull()
  expect(store.dirty).toBe(true)
})

it('01 batal dan gagal simpan tetap bisa dicoba kembali', async () => {
  await store.saveSnapshot(async () => null)
  expect(store.dirty).toBe(true)
  await expect(store.saveSnapshot(async () => { throw Error('disk') })).rejects.toThrow('disk')
  await store.saveSnapshot(async () => 'baru.jadwal')
  expect(store.filePath).toBe('baru.jadwal')
  expect(store.dirty).toBe(false)
})

it('02 menghitung satu JP dari input biasa dan data lama yang menggandakan kode', () => {
  store.updateJumlahJpPerSesi(1)
  const input = parseCellJP('M', new Set(['M']))
  store.setCell(...cell, input)
  expect(store.getCell(...cell)).toEqual([['M'], []])
  store.proyek.jadwal.Senin.B1.A = input
  expect(periksa(store.proyek).terpasang['M:A']).toBe(1)
  expect(store.previewInput('Senin', 'B1', 'B', [[], ['M']])).toEqual([])
})

it('03 memeriksa kapasitas gabungan tim pada JP yang sama, termasuk preview', () => {
  for (const [kode, guru_ids] of [['X', ['1', '2']], ['Y', ['2', '3']]] as const) {
    store.addPenugasan({ ...assignment, id: kode, kode, guru_id: guru_ids[0], guru_ids: [...guru_ids] })
  }
  const clashes = () => store.hasilPemeriksaan.masalah.filter(m => m.jenis === 'bentrok')
  for (const id of ['A', 'B', 'C']) store.setCell('Senin', 'B1', id, [[id === 'C' ? 'Y' : 'X'], []])
  expect(clashes()).toHaveLength(0)
  store.setCell('Senin', 'B1', 'D', [[], ['Y']])
  expect(clashes()).toHaveLength(0)
  store.setCell('Senin', 'B1', 'D', [['Y'], []])
  expect(clashes()[0]?.sel).toHaveLength(4)
  expect(store.previewInput(...cell, [['X'], []]).join()).toContain('BENTROK')
})

it('04 proyek baru dari wizard belum tersimpan hingga mendapat jalur berkas', () => {
  const data = JSON.parse(JSON.stringify(store.proyek))
  store.loadProjectData(data, null)
  expect(store.dirty).toBe(true)
  store.loadProjectData(data, 'test.jadwal')
  expect(store.dirty).toBe(false)
})

it('05 mengganti token tepat di kedua JP dan dapat diurungkan sekaligus', () => {
  store.setCell(...cell, [['m', 'MM'], ['M']])
  store.updatePenugasan({ ...assignment, kode: 'MTK' })
  expect(store.getCell(...cell)).toEqual([['MTK', 'MM'], ['MTK']])
  store.undo()
  expect(store.getCell(...cell)).toEqual([['m', 'MM'], ['M']])
  expect(store.proyek.master.penugasan[0].kode).toBe('M')
})

it('05 mempertahankan kode lama jika masih digunakan guru lain', () => {
  store.addPenugasan({ ...assignment, id: 'dua', guru_id: '2' })
  store.setCell(...cell, [['M'], []])
  store.updatePenugasan({ ...assignment, kode: 'MTK' })
  expect(store.getCell(...cell)).toEqual([['M'], []])
})

it('06 paste sebelum copy tidak mengubah sel atau riwayat', () => {
  store.setCell(...cell, [['M'], []])
  const size = store.undoStack.length
  store.pasteCell(...cell, '')
  expect(store.undoStack).toHaveLength(size)
  expect(store.getCell(...cell)).toEqual([['M'], []])
  store.pasteCell(...cell, 'M')
  expect(store.getCell(...cell)).toEqual([['M'], ['M']])
})
