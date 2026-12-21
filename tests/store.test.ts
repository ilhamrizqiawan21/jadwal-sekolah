import { salinSesiKeHari } from '../src/core/hari-kbm'
import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useScheduleStore } from '../src/renderer/src/stores/scheduleStore'
import { useUiStore } from '../src/renderer/src/stores/uiStore'
import { getPresetStrukturWaktu } from '../src/core/default-presets'

describe('Pinia Stores (scheduleStore & uiStore)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('uiStore mengelola tema, tab aktif, dan sel yang dipilih', () => {
    const ui = useUiStore()
    expect(ui.theme).toBe('dark')

    ui.toggleTheme()
    expect(ui.theme).toBe('light')

    ui.setActiveTab('beban')
    expect(ui.activeTab).toBe('beban')

    ui.setSelectedCell({ hari: 'Senin', slotId: 'B1', kelasId: 'c1' })
    expect(ui.selectedCell).toEqual({ hari: 'Senin', slotId: 'B1', kelasId: 'c1' })

    // Pengujian state responsivitas sidebar & filter harian
    expect(ui.isRightSidebarOpen).toBe(true)
    ui.toggleRightSidebar()
    expect(ui.isRightSidebarOpen).toBe(false)
    ui.setRightSidebarOpen(true)
    expect(ui.isRightSidebarOpen).toBe(true)

    expect(ui.selectedHariFilter).toBe('all')
    ui.setSelectedHariFilter('Senin')
    expect(ui.selectedHariFilter).toBe('Senin')

    expect(ui.gridDensity).toBe('compact')
    ui.toggleGridDensity()
    expect(ui.gridDensity).toBe('large')
    ui.setGridDensity('compact')
    expect(ui.gridDensity).toBe('compact')
  })

  it('scheduleStore terinisialisasi dengan preset dan menghitung validasi awal', () => {
    const store = useScheduleStore()
    expect(store.proyek).toBeDefined()
    expect(store.proyek.format_version).toBe(2)
    expect(store.proyek.meta.nama_sekolah).toBe('Lembaga Pendidikan Baru')
    expect(store.proyek.master.kelas).toHaveLength(0)
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(false)
    expect(store.dirty).toBe(false)
  })

  it('mengubah sel jadwal mencatat riwayat undo dan memperbarui hasil pemeriksaan', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)

    // Tambah master data guru & kelas & penugasan
    store.addKelas({ id: 'c1', nama: '7A', urutan: 1 })
    store.addGuru({ id: 'g1', nama: 'Guru Matematika', tidak_bisa: {} })
    store.addPenugasan({
      id: 'a1',
      guru_id: 'g1',
      kode: '1',
      mapel: 'Matematika',
      beban: { c1: 2 }
    })

    expect(store.canUndo).toBe(true)

    // Pasang kode 1 di Senin B1
    store.setCell('Senin', 'B1', 'c1', [['1'], ['1']])
    expect(store.proyek.jadwal.Senin.B1.c1).toEqual([['1'], ['1']])
    expect(store.dirty).toBe(true)
    expect(store.terpasang['1:c1']).toBe(2)

    // Verifikasi kuota terpenuhi (beban_kurang hilang)
    const bebanKurang = store.hasilPemeriksaan.masalah.filter((m) => m.jenis === 'beban_kurang')
    expect(bebanKurang.length).toBe(0)
  })

  it('menerapkan Command Pattern Undo/Redo dengan snapshot identik', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: '7A', urutan: 1 })
    store.addGuru({ id: 'g1', nama: 'Guru IPA', tidak_bisa: {} })
    store.addPenugasan({
      id: 'a1',
      guru_id: 'g1',
      kode: 'IPA-1',
      mapel: 'IPA',
      beban: { c1: 2 }
    })

    // Snapshot awal sebelum ubah sel
    const initialJadwalState = JSON.stringify(store.proyek.jadwal)

    // Lakukan mutasi sel
    store.setCell('Senin', 'B1', 'c1', [['IPA-1'], ['IPA-1']])
    const mutatedJadwalState = JSON.stringify(store.proyek.jadwal)
    expect(mutatedJadwalState).not.toBe(initialJadwalState)

    // 1. Undo
    expect(store.canUndo).toBe(true)
    store.undo()
    expect(JSON.stringify(store.proyek.jadwal)).toBe(initialJadwalState)

    // 2. Redo
    expect(store.canRedo).toBe(true)
    store.redo()
    expect(JSON.stringify(store.proyek.jadwal)).toBe(mutatedJadwalState)

    // 3. Undo kembali
    store.undo()
    expect(JSON.stringify(store.proyek.jadwal)).toBe(initialJadwalState)
  })

  it('membatasi riwayat undo maksimal 50 langkah', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: '7A', urutan: 1 })

    // Lakukan 60 mutasi
    for (let i = 1; i <= 60; i++) {
      store.setCell('Senin', 'B1', 'c1', [[`K${i}`], [`K${i}`]])
    }

    // Stack undo maksimal 50
    expect(store.undoStack.length).toBe(50)
  })

  it('dapat mengubah urutan kelas (reorderKelas) dan mencatat undo', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: '7A', urutan: 1 })
    store.addKelas({ id: 'c2', nama: '7B', urutan: 2 })
    store.addKelas({ id: 'c3', nama: '7C', urutan: 3 })

    // Pindahkan 7C (index 2) ke posisi pertama (index 0)
    store.reorderKelas(2, 0)
    expect(store.proyek.master.kelas.map((k) => k.nama)).toEqual(['7C', '7A', '7B'])
    expect(store.proyek.master.kelas[0].urutan).toBe(1)
    expect(store.proyek.master.kelas[1].urutan).toBe(2)
    expect(store.proyek.master.kelas[2].urutan).toBe(3)

    // Undo mengembalikan urutan semula
    store.undo()
    expect(store.proyek.master.kelas.map((k) => k.nama)).toEqual(['7A', '7B', '7C'])
  })

  it('membersihkan referensi penugasan dan sel jadwal saat guru dihapus', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: '7A', urutan: 1 })
    store.addGuru({ id: 'g1', nama: 'Guru IPA', tidak_bisa: {} })
    store.addPenugasan({
      id: 'a1',
      guru_id: 'g1',
      kode: 'IPA-1',
      mapel: 'IPA',
      beban: { c1: 2 }
    })
    store.setCell('Senin', 'B1', 'c1', [['IPA-1'], ['IPA-1']])

    store.deleteGuru('g1')

    expect(store.proyek.master.penugasan).toHaveLength(0)
    expect(store.proyek.jadwal.Senin.B1.c1).toBeUndefined()
  })

  it('mengatur jumlah JP dalam satu sesi KBM dan menyesuaikan sel jadwal', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: 'VII A', urutan: 1 })
    store.addGuru({ id: 'g1', nama: 'Guru Matematika', tidak_bisa: {} })
    store.addPenugasan({
      id: 'a1',
      guru_id: 'g1',
      kode: 'MAT-1',
      mapel: 'Matematika',
      beban: { c1: 2 }
    })
    store.setCell('Senin', 'B1', 'c1', [['MAT-1'], ['MAT-1']])

    const result = store.updateJumlahJpPerSesi(1)
    expect(result.droppedJp).toBe(1)
    expect(store.proyek.struktur_waktu.jp_per_sesi).toBe(1)
    expect(store.proyek.struktur_waktu.hari.Senin.slots.find((slot) => slot.id === 'B1')?.jp).toEqual([1])
    expect(store.getCell('Senin', 'B1', 'c1')).toEqual([['MAT-1'], []])

    store.updateJumlahJpPerSesi(2)
    expect(store.proyek.struktur_waktu.jp_per_sesi).toBe(2)
    expect(store.proyek.struktur_waktu.hari.Senin.slots.find((slot) => slot.id === 'B1')?.jp).toEqual([1, 2])
  })

  it('membersihkan isi jadwal saat sesi dihapus atau diubah menjadi non-KBM', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: 'VII A', urutan: 1 })
    store.addGuru({ id: 'g1', nama: 'Guru Matematika', tidak_bisa: {} })
    store.addPenugasan({
      id: 'a1',
      guru_id: 'g1',
      kode: 'MAT-1',
      mapel: 'Matematika',
      beban: { c1: 2 }
    })
    store.setCell('Senin', 'B1', 'c1', [['MAT-1'], ['MAT-1']])

    const struktur = JSON.parse(JSON.stringify(store.proyek.struktur_waktu))
    struktur.hari.Senin.slots = struktur.hari.Senin.slots.map((slot: { id: string; tipe: string }) =>
      slot.id === 'B1' ? { ...slot, tipe: 'jeda', jp: [], label: 'ISTIRAHAT' } : slot
    )
    expect(store.hitungDampakStrukturWaktu(struktur)).toEqual({ Senin: 2 })
    expect(store.updateStrukturWaktu(struktur)).toBe(false)
    expect(store.getCell('Senin', 'B1', 'c1')).toEqual([['MAT-1'], ['MAT-1']])
    expect(store.updateStrukturWaktu(struktur, true)).toBe(true)

    expect(store.getCell('Senin', 'B1', 'c1')).toEqual([[], []])
  })
  it('melaporkan JP terisi yang hilang saat menyalin sesi 1 JP ke hari yang sudah berisi jadwal', () => {
    const store = useScheduleStore()
    store.initProjectFromPreset('SMP', 5)
    store.addKelas({ id: 'c1', nama: 'VII A', urutan: 1 })
    store.setCell('Selasa', 'B1', 'c1', [['MAT'], ['IPA']])
    store.setCell('Selasa', 'B2', 'c1', [['IPS'], []])
    const struktur = JSON.parse(JSON.stringify(store.proyek.struktur_waktu))
    struktur.hari.Senin.slots = [{ id: 'B1', tipe: 'kbm', jp: [1], waktu: ['07.00-07.40'] }]
    struktur.hari = salinSesiKeHari(struktur.hari, 'Senin', ['Selasa'])

    expect(store.hitungDampakStrukturWaktu(struktur)).toEqual({ Selasa: 2 })
    expect(store.updateStrukturWaktu(struktur)).toBe(false)
    expect(store.getCell('Selasa', 'B1', 'c1')).toEqual([['MAT'], ['IPA']])
    expect(store.getCell('Selasa', 'B2', 'c1')).toEqual([['IPS'], []])
    expect(store.updateStrukturWaktu(struktur, true)).toBe(true)
    expect(store.getCell('Selasa', 'B1', 'c1')).toEqual([['MAT'], []])
    expect(store.getCell('Selasa', 'B2', 'c1')).toEqual([[], []])
  })

})
