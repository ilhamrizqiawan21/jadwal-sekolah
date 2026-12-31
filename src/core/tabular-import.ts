import { Guru, Kelas } from './types'
import { getGuruCode } from './guru-codes'

export interface ImportResult<T> {
  valid: T[]
  duplicates: string[]
  errors: string[]
}

const BADGE_PALETTE = [
  '#2563EB',
  '#047857',
  '#7C3AED',
  '#0891B2',
  '#EA580C',
  '#DC2626',
  '#CA8A04',
  '#DB2777',
  '#4F46E5',
  '#0F766E',
  '#9333EA',
  '#4D7C0F'
]

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 5).join('\n')
  const tabCount = (sample.match(/\t/g) || []).length
  if (tabCount > 0) return '\t'
  const semiCount = (sample.match(/;/g) || []).length
  const commaCount = (sample.match(/,/g) || []).length
  return semiCount >= commaCount && semiCount > 0 ? ';' : ','
}

function parseLine(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

export function parseDelimitedRows(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = clean
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length === 0) return []

  const delimiter = detectDelimiter(lines)
  return lines.map((line) => parseLine(line, delimiter))
}

function generateInitials(nama: string, usedCodes: Set<string>): string {
  const cleanName = nama
    .replace(/\b(drs?|hj?|ir|prof|kh|ust|ny)\.?/gi, '')
    .split(',')[0]
    .trim()
  const words = cleanName
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean)

  let base = ''
  if (words.length >= 2) {
    base = `${words[0][0]}${words[1][0]}`.toUpperCase()
  } else if (words.length === 1) {
    base = words[0].slice(0, 2).toUpperCase()
  } else {
    base = 'GR'
  }

  let candidate = base
  let seq = 2
  while (usedCodes.has(candidate.toUpperCase())) {
    candidate = `${base}${seq++}`
  }
  usedCodes.add(candidate.toUpperCase())
  return candidate
}

function looksLikeGuruHeader(row: string[]): boolean {
  const joined = row.join(' ').toLowerCase()
  return (
    joined.includes('nama') &&
    (joined.includes('nip') || joined.includes('nuptk') || joined.includes('kode') || joined.includes('jabatan') || joined.includes('guru'))
  )
}

export function parseGuruImport(rawText: string, existingGurus: Guru[]): ImportResult<Guru> {
  const rows = parseDelimitedRows(rawText)
  if (rows.length === 0) return { valid: [], duplicates: [], errors: [] }

  const startIdx = looksLikeGuruHeader(rows[0]) ? 1 : 0
  const existingNames = new Set(existingGurus.map((g) => g.nama.trim().toLowerCase()))
  const existingNips = new Set(
    existingGurus.map((g) => (g.nip_nuptk || g.nip || '').trim()).filter(Boolean)
  )
  const usedCodes = new Set(existingGurus.map((g) => getGuruCode(g).toUpperCase()))

  const valid: Guru[] = []
  const duplicates: string[] = []
  const errors: string[] = []
  const baseStamp = Date.now()

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i]
    const rowNum = i + 1
    const nama = (row[0] || '').trim()
    const nip = (row[1] || '').trim()
    const rawKode = (row[2] || '').trim().toUpperCase()
    const jabatan = (row[3] || '').trim()

    if (!nama) {
      errors.push(`Baris ${rowNum}: nama guru kosong.`)
      continue
    }

    const nameKey = nama.toLowerCase()
    if (existingNames.has(nameKey) || (nip && existingNips.has(nip))) {
      duplicates.push(`Baris ${rowNum}: ${nama} sudah terdaftar.`)
      continue
    }

    const kode = rawKode || generateInitials(nama, usedCodes)
    usedCodes.add(kode.toUpperCase())
    existingNames.add(nameKey)
    if (nip) existingNips.add(nip)

    const colorIdx = (existingGurus.length + valid.length) % BADGE_PALETTE.length
    valid.push({
      id: `guru:${baseStamp}-${i}`,
      nama,
      nip_nuptk: nip || undefined,
      kode_prefiks: kode,
      jabatan: jabatan || 'Guru Mata Pelajaran',
      warna_badge: BADGE_PALETTE[colorIdx],
      tidak_bisa: {}
    })
  }

  return { valid, duplicates, errors }
}

function inferTingkatFromName(nama: string): number {
  const upper = nama.toUpperCase().trim()
  const romanMap: Array<[RegExp, number]> = [
    [/^XII\b/, 12],
    [/^XI\b/, 11],
    [/^X\b/, 10],
    [/^IX\b/, 9],
    [/^VIII\b/, 8],
    [/^VII\b/, 7],
    [/^VI\b/, 6],
    [/^V\b/, 5],
    [/^IV\b/, 4],
    [/^III\b/, 3],
    [/^II\b/, 2],
    [/^I\b/, 1]
  ]
  for (const [pattern, grade] of romanMap) {
    if (pattern.test(upper)) return grade
  }
  const numMatch = upper.match(/^(\d{1,2})/)
  if (numMatch) {
    const num = Number(numMatch[1])
    if (num >= 1 && num <= 13) return num
  }
  return 7
}

function looksLikeKelasHeader(row: string[]): boolean {
  const joined = row.join(' ').toLowerCase()
  return (
    (joined.includes('nama') || joined.includes('rombel') || joined.includes('kelas')) &&
    (joined.includes('tingkat') || joined.includes('grade') || joined.includes('wali') || row.length === 1)
  )
}

function matchGuruId(rawWali: string, gurus: Guru[]): string | null {
  const q = rawWali.trim().toLowerCase()
  if (!q) return null
  const exactCode = gurus.find((g) => getGuruCode(g).toLowerCase() === q)
  if (exactCode) return exactCode.id
  const exactName = gurus.find((g) => g.nama.toLowerCase() === q)
  if (exactName) return exactName.id
  const partialName = gurus.find((g) => g.nama.toLowerCase().includes(q))
  return partialName ? partialName.id : null
}

export function parseKelasImport(
  rawText: string,
  existingKelas: Kelas[],
  existingGurus: Guru[]
): ImportResult<Kelas> {
  const rows = parseDelimitedRows(rawText)
  if (rows.length === 0) return { valid: [], duplicates: [], errors: [] }

  const startIdx = looksLikeKelasHeader(rows[0]) ? 1 : 0
  const existingNames = new Set(existingKelas.map((k) => k.nama.trim().toLowerCase()))

  const valid: Kelas[] = []
  const duplicates: string[] = []
  const errors: string[] = []
  const baseStamp = Date.now()

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i]
    const rowNum = i + 1
    const nama = (row[0] || '').trim()
    const rawTingkat = (row[1] || '').trim()
    const rawWali = (row[2] || '').trim()

    if (!nama) {
      errors.push(`Baris ${rowNum}: nama kelas kosong.`)
      continue
    }

    const nameKey = nama.toLowerCase()
    if (existingNames.has(nameKey)) {
      duplicates.push(`Baris ${rowNum}: kelas ${nama} sudah terdaftar.`)
      continue
    }

    const parsedNum = Number(rawTingkat)
    const tingkat =
      Number.isInteger(parsedNum) && parsedNum >= 1 && parsedNum <= 13
        ? parsedNum
        : inferTingkatFromName(nama)

    existingNames.add(nameKey)
    valid.push({
      id: `kelas:${baseStamp}-${i}`,
      nama,
      tingkat,
      urutan: existingKelas.length + valid.length + 1,
      wali_guru_id: matchGuruId(rawWali, existingGurus)
    })
  }

  return { valid, duplicates, errors }
}

export function buildGuruCsvTemplate(): string {
  return [
    'Nama Lengkap & Gelar;NIP/NUPTK;Kode Guru;Jabatan',
    'Drs. Budi Santoso, M.Pd.;198001012005011001;BS;Guru Matematika',
    'Siti Aminah, S.Pd.;198505122010012002;SA;Wali Kelas VII A'
  ].join('\n')
}

export function buildKelasCsvTemplate(): string {
  return [
    'Nama Rombel;Tingkat;Wali Kelas (Nama atau Kode)',
    'VII A;7;SA',
    'VII B;7;BS'
  ].join('\n')
}
