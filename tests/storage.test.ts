import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'
import {
  saveProject,
  loadProject,
  cleanTempFiles,
  listProjectBackups,
  loadProjectBackup,
  CURRENT_FORMAT_VERSION
} from '../src/main/storage'
import { ProyekData } from '../src/core/types'
import { getPresetStrukturWaktu } from '../src/core/default-presets'

function createSampleProyek(): ProyekData {
  return {
    format_version: CURRENT_FORMAT_VERSION,
    app_version: '2.0.0',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    meta: {
      nama_sekolah: 'SMA Test Storage',
      jenjang: 'SMA',
      semester: 'GANJIL',
      tahun_pelajaran: '2026/2027',
      kota_tanggal: 'Jakarta, 14 Juli 2026',
      pejabat_ttd: {
        jabatan: 'Kepala Sekolah',
        nama: 'Dr. H. Sulaiman',
        nip: '197203151998021002'
      }
    },
    struktur_waktu: getPresetStrukturWaktu('SMA', 5),
    master: {
      kelas: [{ id: 'c1', nama: 'X-1', urutan: 1 }],
      guru: [{ id: 'g1', nama: 'Guru Satu', tidak_bisa: {} }],
      penugasan: [
        {
          id: 'a1',
          guru_id: 'g1',
          kode: '1',
          mapel: 'Matematika',
          beban: { c1: 4 }
        }
      ]
    },
    jadwal: {
      Senin: {
        B1: {
          c1: [['1'], ['1']]
        }
      }
    }
  }
}

describe('Storage & Persistence Module (src/main/storage.ts)', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jadwal-storage-test-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('berhasil menyimpan dan memuat kembali berkas .jadwal secara identik', async () => {
    const filePath = path.join(tempDir, 'jadwal-semester-ganjil.jadwal')
    const proyek = createSampleProyek()

    await saveProject(filePath, proyek)
    expect(fs.existsSync(filePath)).toBe(true)

    const loaded = await loadProject(filePath)
    expect(loaded.format_version).toBe(CURRENT_FORMAT_VERSION)
    expect(loaded.meta.nama_sekolah).toBe('SMA Test Storage')
    expect(loaded.master.guru[0].nama).toBe('Guru Satu')
    expect(loaded.jadwal.Senin.B1.c1).toEqual([['1'], ['1']])
  })

  it('menerapkan atomic write: tidak meninggalkan file .tmp jika gagal', async () => {
    const filePath = path.join(tempDir, 'jadwal-atomic.jadwal')
    const proyek = createSampleProyek()

    // Simpan pertama kali
    await saveProject(filePath, proyek)
    expect(fs.existsSync(filePath)).toBe(true)

    // Simulasikan kegagalan saat rename dengan membuat target file read-only / mock error
    const spyRename = vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(new Error('EACCES: permission denied'))

    await expect(saveProject(filePath, { ...proyek, meta: { ...proyek.meta, nama_sekolah: 'Gagal' } })).rejects.toThrow()

    // File asli harus tetap utuh dengan isi lama
    const unchanged = await loadProject(filePath)
    expect(unchanged.meta.nama_sekolah).toBe('SMA Test Storage')

    // File sementara .tmp harus sudah dibersihkan
    const files = fs.readdirSync(tempDir)
    const tmpFiles = files.filter((f) => f.endsWith('.tmp'))
    expect(tmpFiles).toHaveLength(0)

    spyRename.mockRestore()
  })

  it('membuat pencadangan bergilir otomatis (rotating backup) maksimal 30 snapshot', async () => {
    const filePath = path.join(tempDir, 'jadwal-backup.jadwal')
    const backupDir = path.join(tempDir, 'cadangan')
    const proyek = createSampleProyek()

    // Simpan berkas awal
    await saveProject(filePath, proyek)

    // Lakukan penyimpanan berulang sebanyak 35 kali dengan interval mikro
    for (let i = 1; i <= 35; i++) {
      proyek.meta.nama_sekolah = `Versi ${i}`
      await saveProject(filePath, proyek, { maxBackups: 30, testDelayMs: 2 })
    }

    expect(fs.existsSync(backupDir)).toBe(true)
    const backupFiles = fs.readdirSync(backupDir).filter((f) => f.endsWith('.jadwal'))

    // Jumlah backup tidak boleh melebihi batas maksimal 30
    expect(backupFiles.length).toBeLessThanOrEqual(30)
  })

  it('tidak menghapus cadangan proyek lain yang namanya berawalan sama dan dapat mendaftar serta memulihkan cadangan', async () => {
    const backupDir = path.join(tempDir, 'cadangan')
    const pendek = path.join(tempDir, 'jadwal.jadwal')
    const panjang = path.join(tempDir, 'jadwal-smp.jadwal')
    const sampel = createSampleProyek()
    const jumlah = (pola: RegExp) => fs.readdirSync(backupDir).filter((f) => pola.test(f)).length
    const simpan = async (berkas: string, kali: number) => {
      for (let i = 0; i < kali; i++) {
        await saveProject(berkas, { ...sampel, meta: { ...sampel.meta, nama_sekolah: `Simpan ${i}` } }, { maxBackups: 3 })
        await new Promise((r) => setTimeout(r, 2))
      }
    }

    await simpan(panjang, 5)
    await simpan(pendek, 5)

    expect(jumlah(/^jadwal-\d/)).toBe(3)
    expect(jumlah(/^jadwal-smp-\d/)).toBe(3)

    const daftarPendek = await listProjectBackups(pendek)
    expect(daftarPendek).toHaveLength(3)
    expect(daftarPendek.every((b) => b.fileName.startsWith('jadwal-') && !b.fileName.startsWith('jadwal-smp-'))).toBe(true)

    const restored = await loadProjectBackup(pendek, daftarPendek[0].fileName)
    expect(restored.format_version).toBe(CURRENT_FORMAT_VERSION)

    await expect(loadProjectBackup(pendek, '../jadwal-smp.jadwal')).rejects.toThrow()
  })

  it('menolak berkas dengan format_version yang lebih tinggi dari aplikasi', async () => {
    const filePath = path.join(tempDir, 'jadwal-future.jadwal')
    const futureData = {
      ...createSampleProyek(),
      format_version: CURRENT_FORMAT_VERSION + 99
    }

    fs.writeFileSync(filePath, JSON.stringify(futureData), 'utf-8')

    await expect(loadProject(filePath)).rejects.toThrow(/versi aplikasi yang lebih baru/i)
  })

  it('menolak berkas v2 yang tidak memiliki struktur wajib', async () => {
    const filePath = path.join(tempDir, 'jadwal-rusak.jadwal')
    fs.writeFileSync(filePath, JSON.stringify({ format_version: CURRENT_FORMAT_VERSION }), 'utf-8')

    await expect(loadProject(filePath)).rejects.toThrow(/struktur berkas|tidak valid/i)
  })

  it('mampu memigrasikan data versi lama (format_version 1 dari jadwal-mts) ke format_version 2', async () => {
    const filePath = path.join(tempDir, 'jadwal-v1-legacy.jadwal')
    const legacyV1Data = {
      format: 1,
      meta: {
        sekolah: 'MTs Lama',
        semester: 'GANJIL',
        tahun: '2025/2026',
        beban_ttd: { jabatan: 'Kepala Madrasah', nama: 'Dra. Siti', nip: '1970' }
      },
      kelas: [{ id: 'c1', nama: '7A' }],
      guru: [{ id: 'g1', nama: 'Guru Lama', tidak_bisa: {} }],
      penugasan: [{ id: 'a1', guru: 'g1', kode: '1', mapel: 'Fikih', beban: { c1: 2 } }],
      jadwal: {
        Senin: {
          B1: { c1: [['1'], ['1']] }
        }
      }
    }

    fs.writeFileSync(filePath, JSON.stringify(legacyV1Data), 'utf-8')

    const migrated = await loadProject(filePath)
    expect(migrated.format_version).toBe(CURRENT_FORMAT_VERSION)
    expect(migrated.meta.nama_sekolah).toBe('MTs Lama')
    expect(migrated.master.guru[0].nama).toBe('Guru Lama')
    expect(migrated.master.penugasan[0].guru_id).toBe('g1')
    expect(migrated.struktur_waktu.pola_hari).toBe(5)
  })

  it('membersihkan file temporary (.tmp) basi saat startup', async () => {
    const unrelated = path.join(tempDir, 'aplikasi-lain.tmp')
    fs.writeFileSync(unrelated, 'jangan hapus')
    const staleTmp1 = path.join(tempDir, '.stale1.jadwal.123.abc.tmp')
    const staleTmp2 = path.join(tempDir, '.stale2.jadwal.123.def.tmp')
    const normalFile = path.join(tempDir, 'data.jadwal')

    fs.writeFileSync(staleTmp1, 'dummy')
    fs.writeFileSync(staleTmp2, 'dummy')
    fs.writeFileSync(normalFile, '{}')

    await cleanTempFiles(tempDir)

    const remaining = fs.readdirSync(tempDir)
    expect(remaining).toContain('data.jadwal')
    expect(fs.readFileSync(unrelated, 'utf8')).toBe('jangan hapus')
    expect(remaining).not.toContain('.stale1.jadwal.123.abc.tmp')
    expect(remaining).not.toContain('.stale2.jadwal.123.def.tmp')
  })

  it('menolak sel rusak saat memuat dan menyimpan tanpa menimpa berkas', async () => {
    const filePath = path.join(tempDir, 'invalid.jadwal')
    const data = createSampleProyek()
    await saveProject(filePath, data)
    const original = fs.readFileSync(filePath, 'utf8')
    const invalid = { ...data, jadwal: { Senin: { B1: { c1: 42 } } } }
    await expect(saveProject(filePath, invalid as unknown as ProyekData)).rejects.toThrow(/rusak/)
    expect(fs.readFileSync(filePath, 'utf8')).toBe(original)
    fs.writeFileSync(filePath, JSON.stringify(invalid))
    await expect(loadProject(filePath)).rejects.toThrow(/rusak/)
  })

  it('membatalkan overwrite ketika backup gagal', async () => {
    const filePath = path.join(tempDir, 'backup-error.jadwal')
    await saveProject(filePath, createSampleProyek())
    const original = fs.readFileSync(filePath, 'utf8')
    const mock = vi.spyOn(fs.promises, 'copyFile').mockRejectedValueOnce(new Error('disk full'))
    try {
      await expect(saveProject(filePath, createSampleProyek())).rejects.toThrow(/cadangan/)
      expect(fs.readFileSync(filePath, 'utf8')).toBe(original)
    } finally { mock.mockRestore() }
  })
})
