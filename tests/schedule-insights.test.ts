import { describe, it, expect } from 'vitest'
import { createDummyProject } from '../src/core/dummy-data'
import {
  computeSlotEndTime,
  evaluateCellSwap,
  findAvailableTeachersAtSlot,
  getClassWeeklySchedule,
  getContrastTextColor,
  getPenugasanGuruIds,
  getTeacherWeeklySchedule,
  matchesPenugasanSearch
} from '../src/core/schedule-insights'

describe('schedule-insights core helpers', () => {
  it('menghitung waktu selesai sesi KBM secara langsung dari jam mulai, jumlah JP, dan durasi', () => {
    expect(computeSlotEndTime('07.40', 2, 40)).toBe('09.00')
    expect(computeSlotEndTime('13.20', 2, 40)).toBe('14.40')
    expect(computeSlotEndTime('13:20', 1, 45)).toBe('14.05')
    expect(computeSlotEndTime('invalid', 2, 40)).toBe('invalid')
  })

  it('memilih warna teks kontras tinggi untuk warna latar heksadesimal', () => {
    expect(getContrastTextColor('#2563EB')).toBe('#ffffff')
    expect(getContrastTextColor('#7C3AED')).toBe('#ffffff')
    expect(getContrastTextColor('#DC2626')).toBe('#ffffff')
    expect(getContrastTextColor('#FDE047')).toBe('#0f172a')
    expect(getContrastTextColor('#A7F3D0')).toBe('#0f172a')
    expect(getContrastTextColor('')).toBe('#0f172a')
  })

  it('mencari penugasan termasuk guru kedua pada tim pengajar (team teaching)', () => {
    const proyek = createDummyProject()
    const ipa = proyek.master.penugasan.find((p) => p.kode === 'IPA')!
    expect(getPenugasanGuruIds(ipa)).toEqual(['g4', 'g10'])
    expect(matchesPenugasanSearch(ipa, proyek.master.guru, 'Fajar')).toBe(true)
    expect(matchesPenugasanSearch(ipa, proyek.master.guru, 'FN')).toBe(true)
    expect(matchesPenugasanSearch(ipa, proyek.master.guru, 'Dewi')).toBe(true)
    expect(matchesPenugasanSearch(ipa, proyek.master.guru, 'Ridwan')).toBe(false)
  })

  it('menemukan guru yang kosong, sibuk (termasuk team teaching), dan berhalangan pada slot tertentu', () => {
    const proyek = createDummyProject()
    // Pada Senin B1 di dummy-data:
    // VII A: MAT (g1), VII B: BIN (g2), VIII A: BIG (g3), VIII B: IPA (g4 & g10), IX A: IPS (g5), IX B: PPK (g6)
    // Guru berhalangan Senin B1: g9 (M. Ridwan), g11 (Intan Permata)
    // Guru bebas (kosong): g7 (Rizky), g8 (Ratna), g12 (Agus)
    const result = findAvailableTeachersAtSlot(proyek, 'Senin', 'B1')

    expect(result.available.map((g) => g.id).sort()).toEqual(['g12', 'g7', 'g8'])
    expect(result.unavailable.map((g) => g.id).sort()).toEqual(['g11', 'g9'])
    // g10 (Fajar) harus masuk busy karena team teaching IPA di VIII B
    const busyIds = result.busy.map((item) => item.guru.id)
    expect(busyIds).toContain('g1')
    expect(busyIds).toContain('g4')
    expect(busyIds).toContain('g10')
  })

  it('menyusun jadwal mingguan per guru lengkap dengan team teaching, izin, dan ringkasan JP', () => {
    const proyek = createDummyProject()
    // g10 (Fajar) mengajar INF (tunggal) + IPA (team teaching bersama g4)
    const summary = getTeacherWeeklySchedule(proyek, 'g10')

    expect(summary.guru?.id).toBe('g10')
    expect(summary.assignments.map((a) => a.kode).sort()).toEqual(['INF', 'IPA'])
    expect(summary.totalTargetJp).toBeGreaterThan(0)
    expect(summary.totalScheduledJp).toBe(summary.totalTargetJp)
    expect(summary.slots['Senin']?.['B1']).toEqual([
      expect.objectContaining({
        kelasId: 'c8b',
        kelasNama: 'VIII B',
        kode: 'IPA',
        mapel: 'Ilmu Pengetahuan Alam'
      })
    ])

    // g1 (Ahmad Fauzi) punya izin Sabtu B1
    const g1Summary = getTeacherWeeklySchedule(proyek, 'g1')
    expect(g1Summary.unavailableSlots['Sabtu']).toContain('B1')
  })

  it('menyusun jadwal mingguan per kelas untuk tampilan dan cetak pintu kelas', () => {
    const proyek = createDummyProject()
    const summary = getClassWeeklySchedule(proyek, 'c7a')

    expect(summary.kelas?.nama).toBe('VII A')
    expect(summary.waliNama).toBe('Drs. Ahmad Fauzi, M.Pd.')
    expect(summary.totalScheduledJp).toBe(46)
    expect(summary.slots['Senin']?.['B1']).toMatchObject({
      isSplit: false,
      primaryCode: 'MAT',
      primaryMapel: 'Matematika',
      primaryGuru: 'Drs. Ahmad Fauzi, M.Pd.'
    })
  })

  it('mengevaluasi keamanan pindah/tukar sel (safe vs conflict) dengan akurat', () => {
    const proyek = createDummyProject()
    // Pindahkan MAT (g1) dari Senin B1 c7a ke Sabtu B1 c7a (g1 tidak_bisa Sabtu B1) -> conflict
    const badMove = evaluateCellSwap(
      proyek,
      { hari: 'Senin', slotId: 'B1', kelasId: 'c7a' },
      { hari: 'Sabtu', slotId: 'B1', kelasId: 'c7a' }
    )
    expect(badMove.safe).toBe(false)
    expect(badMove.reasons.length).toBeGreaterThan(0)

    // Tukar dua sel di hari/slot sama (Senin B1 c7a <-> Senin B1 c7b) -> tetap aman (tidak ada guru ganda)
    const goodSwap = evaluateCellSwap(
      proyek,
      { hari: 'Senin', slotId: 'B1', kelasId: 'c7a' },
      { hari: 'Senin', slotId: 'B1', kelasId: 'c7b' }
    )
    expect(goodSwap.safe).toBe(true)
    expect(goodSwap.reasons).toHaveLength(0)
  })
})
