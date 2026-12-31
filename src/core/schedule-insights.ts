import { CellContent, Guru, Kelas, Penugasan, ProyekData } from './types'
import { getGuruCode, getGuruCodes } from './guru-codes'
import { periksa } from './checker'

export interface BusyTeacherEntry {
  guru: Guru
  kelasId: string
  kelasNama: string
  kode: string
  mapel: string
}

export interface SlotTeacherAvailability {
  available: Guru[]
  busy: BusyTeacherEntry[]
  unavailable: Guru[]
}

export interface TeacherSlotEntry {
  kelasId: string
  kelasNama: string
  kode: string
  mapel: string
  warna?: string
  jpCount: number
}

export interface TeacherWeeklySchedule {
  guru: Guru | null
  assignments: Penugasan[]
  totalTargetJp: number
  totalScheduledJp: number
  slots: Record<string, Record<string, TeacherSlotEntry[]>>
  unavailableSlots: Record<string, string[]>
}

export function getPenugasanGuruIds(penugasan: Pick<Penugasan, 'guru_id' | 'guru_ids'>): string[] {
  if (penugasan.guru_ids && penugasan.guru_ids.length > 0) {
    return penugasan.guru_ids.filter(Boolean)
  }
  return penugasan.guru_id ? [penugasan.guru_id] : []
}

export function matchesPenugasanSearch(
  penugasan: Penugasan,
  guruList: Guru[],
  query: string
): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true

  if (penugasan.kode.toLowerCase().includes(q)) return true
  if (penugasan.mapel.toLowerCase().includes(q)) return true

  const guruIds = getPenugasanGuruIds(penugasan)
  for (const gid of guruIds) {
    const guru = guruList.find((g) => g.id === gid)
    if (!guru) continue
    if (guru.nama.toLowerCase().includes(q)) return true
    if (getGuruCode(guru).toLowerCase().includes(q)) return true
  }
  return false
}

export function computeSlotEndTime(
  mulai: string,
  jumlahJp: number,
  durasiJpMenit: number
): string {
  const match = mulai.trim().match(/^(\d{1,2})[.:](\d{2})$/)
  if (!match) return mulai
  const jam = Number(match[1])
  const menit = Number(match[2])
  if (jam > 23 || menit > 59 || durasiJpMenit <= 0 || jumlahJp <= 0) return mulai

  const total = jam * 60 + menit + jumlahJp * durasiJpMenit
  const endJam = Math.floor(total / 60) % 24
  const endMenit = total % 60
  return `${String(endJam).padStart(2, '0')}.${String(endMenit).padStart(2, '0')}`
}

function linearizeChannel(channel255: number): number {
  const c = channel255 / 255
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function getContrastTextColor(hexColor?: string): '#ffffff' | '#0f172a' {
  if (!hexColor) return '#0f172a'
  const clean = hexColor.trim().replace(/^#/, '')
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean

  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return '#0f172a'

  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  const luminance =
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)

  const contrastWithWhite = (1.0 + 0.05) / (luminance + 0.05)
  const contrastWithDark = (luminance + 0.05) / (0.015 + 0.05)
  return contrastWithWhite >= contrastWithDark ? '#ffffff' : '#0f172a'
}

export function findAvailableTeachersAtSlot(
  proyek: ProyekData,
  hari: string,
  slotId: string
): SlotTeacherAvailability {
  const kelasNameMap = new Map(proyek.master.kelas.map((k) => [k.id, k.nama]))
  const guruMap = new Map(proyek.master.guru.map((g) => [g.id, g]))
  const penugasanByCode = new Map<string, Penugasan[]>()

  for (const p of proyek.master.penugasan) {
    const key = p.kode.toUpperCase()
    const list = penugasanByCode.get(key) || []
    list.push(p)
    penugasanByCode.set(key, list)
  }

  const busyMap = new Map<string, BusyTeacherEntry>()
  const slotRow = proyek.jadwal[hari]?.[slotId] || {}

  for (const [kelasId, cell] of Object.entries(slotRow)) {
    const codes = Array.from(new Set([...(cell[0] || []), ...(cell[1] || [])]))
    for (const rawCode of codes) {
      const assignments = penugasanByCode.get(rawCode.toUpperCase()) || []
      for (const assignment of assignments) {
        const gIds = getPenugasanGuruIds(assignment)
        for (const gid of gIds) {
          const guru = guruMap.get(gid)
          if (guru && !busyMap.has(gid)) {
            busyMap.set(gid, {
              guru,
              kelasId,
              kelasNama: kelasNameMap.get(kelasId) || kelasId,
              kode: assignment.kode,
              mapel: assignment.mapel
            })
          }
        }
      }
    }
  }

  const available: Guru[] = []
  const unavailable: Guru[] = []
  const busy: BusyTeacherEntry[] = []

  for (const guru of proyek.master.guru) {
    const busyEntry = busyMap.get(guru.id)
    if (busyEntry) {
      busy.push(busyEntry)
      continue
    }
    if (guru.tidak_bisa?.[hari]?.includes(slotId)) {
      unavailable.push(guru)
      continue
    }
    available.push(guru)
  }

  return { available, busy, unavailable }
}

export function getTeacherWeeklySchedule(
  proyek: ProyekData,
  guruId: string
): TeacherWeeklySchedule {
  const guru = proyek.master.guru.find((g) => g.id === guruId) || null
  const kelasNameMap = new Map(proyek.master.kelas.map((k) => [k.id, k.nama]))

  const assignments = proyek.master.penugasan.filter((p) =>
    getPenugasanGuruIds(p).includes(guruId)
  )
  const assignmentByCode = new Map(
    assignments.map((p) => [p.kode.toUpperCase(), p])
  )

  const totalTargetJp = assignments.reduce(
    (acc, p) =>
      acc + Object.values(p.beban).reduce((sum, jp) => sum + (jp || 0), 0),
    0
  )

  const slots: Record<string, Record<string, TeacherSlotEntry[]>> = {}
  let totalScheduledJp = 0

  for (const [hari, hariData] of Object.entries(proyek.struktur_waktu.hari)) {
    if (!hariData.aktif) continue
    slots[hari] = {}

    for (const slot of hariData.slots) {
      if (slot.tipe !== 'kbm') continue
      const row = proyek.jadwal[hari]?.[slot.id] || {}
      const entries: TeacherSlotEntry[] = []

      for (const kelas of proyek.master.kelas) {
        const cell = row[kelas.id]
        if (!cell) continue

        const jp1Codes = (cell[0] || []).map((c) => c.toUpperCase())
        const jp2Codes = slot.jp.length > 1 ? (cell[1] || []).map((c) => c.toUpperCase()) : []

        const matchedCodes = new Set<string>()
        for (const c of [...jp1Codes, ...jp2Codes]) {
          if (assignmentByCode.has(c)) matchedCodes.add(c)
        }

        for (const code of matchedCodes) {
          const assignment = assignmentByCode.get(code)!
          const jpCount =
            (jp1Codes.includes(code) ? 1 : 0) + (jp2Codes.includes(code) ? 1 : 0)
          totalScheduledJp += jpCount
          entries.push({
            kelasId: kelas.id,
            kelasNama: kelasNameMap.get(kelas.id) || kelas.id,
            kode: assignment.kode,
            mapel: assignment.mapel,
            warna: assignment.warna_sel || assignment.warna,
            jpCount
          })
        }
      }

      if (entries.length > 0) {
        slots[hari][slot.id] = entries
      }
    }
  }

  return {
    guru,
    assignments,
    totalTargetJp,
    totalScheduledJp,
    slots,
    unavailableSlots: guru?.tidak_bisa ? { ...guru.tidak_bisa } : {}
  }
}

export interface ClassSlotDisplay {
  isSplit: boolean
  primaryCode: string
  primaryMapel: string
  primaryGuru: string
  primaryGuruCodes: string
  primaryWarna?: string
  secondaryCode?: string
  secondaryMapel?: string
  secondaryGuru?: string
  secondaryGuruCodes?: string
}

export interface ClassWeeklySchedule {
  kelas: Kelas | null
  waliNama: string
  totalScheduledJp: number
  slots: Record<string, Record<string, ClassSlotDisplay>>
}

export interface CellCoord {
  hari: string
  slotId: string
  kelasId: string
}

export interface SwapEvaluation {
  safe: boolean
  reasons: string[]
}

function resolvePartDisplay(
  codes: string[],
  assignmentByCode: Map<string, Penugasan>,
  guruList: Guru[]
): { code: string; mapel: string; guru: string; guruCodes: string; warna?: string } {
  const unique = Array.from(new Set(codes.map((c) => c.trim().toUpperCase()).filter(Boolean)))
  if (unique.length === 0) {
    return { code: '', mapel: '', guru: '', guruCodes: '' }
  }
  const mapels: string[] = []
  const guruIds: string[] = []
  let warna: string | undefined

  for (const c of unique) {
    const p = assignmentByCode.get(c)
    if (!p) continue
    if (p.mapel && !mapels.includes(p.mapel)) mapels.push(p.mapel)
    if (!warna) warna = p.warna_sel || p.warna
    for (const gid of getPenugasanGuruIds(p)) {
      if (!guruIds.includes(gid)) guruIds.push(gid)
    }
  }

  const guruNames = guruIds
    .map((id) => guruList.find((g) => g.id === id)?.nama || id)
    .join(' & ')

  return {
    code: unique.join('/'),
    mapel: mapels.join(' / '),
    guru: guruNames,
    guruCodes: getGuruCodes(guruList, guruIds),
    warna
  }
}

export function getClassWeeklySchedule(
  proyek: ProyekData,
  kelasId: string
): ClassWeeklySchedule {
  const kelas = proyek.master.kelas.find((k) => k.id === kelasId) || null
  const wali = kelas?.wali_guru_id
    ? proyek.master.guru.find((g) => g.id === kelas.wali_guru_id)
    : undefined
  const assignmentByCode = new Map(
    proyek.master.penugasan.map((p) => [p.kode.toUpperCase(), p])
  )

  const slots: Record<string, Record<string, ClassSlotDisplay>> = {}
  let totalScheduledJp = 0

  for (const [hari, hariData] of Object.entries(proyek.struktur_waktu.hari)) {
    if (!hariData.aktif) continue
    slots[hari] = {}

    for (const slot of hariData.slots) {
      if (slot.tipe !== 'kbm') continue
      const cell = proyek.jadwal[hari]?.[slot.id]?.[kelasId]
      if (!cell) continue

      const partA = resolvePartDisplay(cell[0] || [], assignmentByCode, proyek.master.guru)
      const hasSecondJp = slot.jp.length !== 1 && cell.length > 1
      const partB = hasSecondJp
        ? resolvePartDisplay(cell[1] || [], assignmentByCode, proyek.master.guru)
        : partA

      if (partA.code) totalScheduledJp += 1
      if (hasSecondJp && partB.code) totalScheduledJp += 1

      if (!partA.code && !partB.code) continue
      const isSplit = hasSecondJp && partA.code !== partB.code

      slots[hari][slot.id] = {
        isSplit,
        primaryCode: isSplit ? partA.code : partA.code || partB.code,
        primaryMapel: isSplit ? partA.mapel : partA.mapel || partB.mapel,
        primaryGuru: isSplit ? partA.guru : partA.guru || partB.guru,
        primaryGuruCodes: isSplit ? partA.guruCodes : partA.guruCodes || partB.guruCodes,
        primaryWarna: partA.warna || partB.warna,
        secondaryCode: isSplit ? partB.code : undefined,
        secondaryMapel: isSplit ? partB.mapel : undefined,
        secondaryGuru: isSplit ? partB.guru : undefined,
        secondaryGuruCodes: isSplit ? partB.guruCodes : undefined
      }
    }
  }

  return {
    kelas,
    waliNama: wali?.nama || 'Belum ditentukan',
    totalScheduledJp,
    slots
  }
}

export function evaluateCellSwap(
  proyek: ProyekData,
  source: CellCoord,
  target: CellCoord
): SwapEvaluation {
  if (
    source.hari === target.hari &&
    source.slotId === target.slotId &&
    source.kelasId === target.kelasId
  ) {
    return { safe: true, reasons: [] }
  }

  const sourceCell: CellContent = proyek.jadwal[source.hari]?.[source.slotId]?.[source.kelasId] || [[], []]
  const targetCell: CellContent = proyek.jadwal[target.hari]?.[target.slotId]?.[target.kelasId] || [[], []]

  // Buat salinan dangkal jadwal pada hari & slot terdampak saja (immutability + cepat)
  const nextJadwal: ProyekData['jadwal'] = { ...proyek.jadwal }
  const setVirtualCell = (coord: CellCoord, content: CellContent): void => {
    const dayObj = { ...(nextJadwal[coord.hari] || {}) }
    const slotObj = { ...(dayObj[coord.slotId] || {}) }
    const slotDef = proyek.struktur_waktu.hari[coord.hari]?.slots.find((s) => s.id === coord.slotId)
    const normalized: CellContent = slotDef?.jp.length === 1 ? [content[0] || [], []] : content
    if (normalized.some((jp) => jp.length > 0)) {
      slotObj[coord.kelasId] = normalized
    } else {
      delete slotObj[coord.kelasId]
    }
    dayObj[coord.slotId] = slotObj
    nextJadwal[coord.hari] = dayObj
  }

  setVirtualCell(source, targetCell)
  setVirtualCell(target, sourceCell)

  const checkResult = periksa({ ...proyek, jadwal: nextJadwal })
  const targetKey = `${target.hari}:${target.slotId}:${target.kelasId}`
  const sourceKey = `${source.hari}:${source.slotId}:${source.kelasId}`

  const relevantErrors = [
    ...(checkResult.per_sel[targetKey] || []),
    ...(checkResult.per_sel[sourceKey] || [])
  ].filter((m) => m.tingkat === 'error' && (m.jenis === 'bentrok' || m.jenis === 'tidak_bisa' || m.jenis === 'kode_asing'))

  const uniqueReasons = Array.from(new Set(relevantErrors.map((m) => m.pesan)))
  return {
    safe: uniqueReasons.length === 0,
    reasons: uniqueReasons
  }
}
