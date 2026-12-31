import { describe, it, expect } from 'vitest'
import {
  buildGuruCsvTemplate,
  buildKelasCsvTemplate,
  parseDelimitedRows,
  parseGuruImport,
  parseKelasImport
} from '../src/core/tabular-import'
import { Guru, Kelas } from '../src/core/types'

describe('tabular-import (CSV & Tempel Excel)', () => {
  it('mem-parsing pemisah koma, titik koma (Excel ID), dan tab (copy-paste Excel) termasuk BOM & tanda kutip', () => {
    expect(parseDelimitedRows('\uFEFFNama;NIP;Kode\n"Budi, S.Pd.";1980;BS')).toEqual([
      ['Nama', 'NIP', 'Kode'],
      ['Budi, S.Pd.', '1980', 'BS']
    ])
    expect(parseDelimitedRows('Nama\tNIP\tKode\nSiti Rahma\t1981\tSR')).toEqual([
      ['Nama', 'NIP', 'Kode'],
      ['Siti Rahma', '1981', 'SR']
    ])
    expect(parseDelimitedRows('Nama,Tingkat\nVII A,7\nVII B,7')).toEqual([
      ['Nama', 'Tingkat'],
      ['VII A', '7'],
      ['VII B', '7']
    ])
  })

  it('mengimpor daftar guru, mendeteksi duplikat, dan otomatis membuat kode prefiks', () => {
    const existing: Guru[] = [
      { id: 'g1', nama: 'Drs. Ahmad Fauzi, M.Pd.', nip_nuptk: '19750412', kode_prefiks: 'AF', tidak_bisa: {} }
    ]
    const raw = [
      'Nama Guru;NIP/NUPTK;Kode;Jabatan',
      'Drs. Ahmad Fauzi, M.Pd.;19750412;AF;Waka',
      'Rina Kusuma, S.Pd.;19900101;;Guru Bahasa',
      'Dedi Kurniawan, M.Pd.;;DK;Guru Matematika',
      ';12345;;Tanpa Nama'
    ].join('\n')

    const result = parseGuruImport(raw, existing)
    expect(result.valid).toHaveLength(2)
    expect(result.valid[0].nama).toBe('Rina Kusuma, S.Pd.')
    expect(result.valid[0].kode_prefiks).toBe('RK')
    expect(result.valid[0].warna_badge).toMatch(/^#[0-9A-Fa-f]{6}$/)
    expect(result.valid[1].kode_prefiks).toBe('DK')
    expect(result.duplicates).toHaveLength(1)
    expect(result.errors).toHaveLength(1)
  })

  it('mengimpor daftar kelas, menyimpulkan tingkat dari angka Romawi/Arab, dan mencocokkan wali kelas', () => {
    const existingKelas: Kelas[] = [{ id: 'c1', nama: 'VII A', tingkat: 7, urutan: 1 }]
    const existingGurus: Guru[] = [
      { id: 'g1', nama: 'Siti Rahmawati, S.Pd.', kode_prefiks: 'SR', tidak_bisa: {} }
    ]
    const raw = [
      'Nama Kelas\tTingkat\tWali Kelas',
      'VII A\t7\tSR',
      'VII B\t\tSiti Rahmawati',
      'X IPA 1\t\t',
      'XII RPL 2\t12\t'
    ].join('\n')

    const result = parseKelasImport(raw, existingKelas, existingGurus)
    expect(result.valid).toHaveLength(3)
    expect(result.valid[0]).toMatchObject({ nama: 'VII B', tingkat: 7, wali_guru_id: 'g1', urutan: 2 })
    expect(result.valid[1]).toMatchObject({ nama: 'X IPA 1', tingkat: 10, wali_guru_id: null, urutan: 3 })
    expect(result.valid[2]).toMatchObject({ nama: 'XII RPL 2', tingkat: 12, urutan: 4 })
    expect(result.duplicates).toHaveLength(1)
  })

  it('menyediakan template CSV siap pakai untuk guru dan kelas', () => {
    expect(buildGuruCsvTemplate()).toContain('Nama Lengkap & Gelar')
    expect(buildKelasCsvTemplate()).toContain('Nama Rombel')
  })
})
