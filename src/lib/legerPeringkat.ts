/**
 * Ranking Leger Rapor — SATU sumber untuk Leger.tsx dan publikasi 10 besar portal.
 *
 * ANTIREGRESI §Peringkat-Leger + §Peringkat-Rapor.Publikasi:
 * - Nilai per mapel = nilai akhir rapor (`nilaiSasMapel`), BUKAN SAS murni.
 * - Skor ranking = rata-rata mapel terisi (2 desimal), bukan total.
 * - Semua siswa nTerisi > 0 ikut diperingkat (termasuk belum lengkap).
 * - Peringkat padat: 1, 2, 2, 3 (skor sama → rank sama; berikutnya +1 tanpa lompatan).
 *
 * Portal wajib membaca snapshot yang ditulis saat publish — jangan hitung ulang di portal.
 */
import {
  getCakupanTP,
  getMapelList,
  getNilaiAsesmenKelas,
  getNilaiTPKelas,
  getTPList,
  mapelBerlakuDiTingkatan,
  tingkatanDariKelas,
  tpMasukSemester,
} from './akademik'
import { nilaiSasMapel } from './asesmenRumus'
import { labelMapelRapor } from './mapelBawaan'
import { getSiswaList } from './tahsinData'
import type { Mapel, Semester, TujuanPembelajaran } from '../types/akademik'
import type { SiswaTahsin } from '../types/tahsin'

/** Rata-rata dengan 2 digit desimal (mis. 87.25). Identik Leger.tsx. */
export function rataDuaDigit(angka: number[]): number | null {
  if (!angka.length) return null
  const sum = angka.reduce((a, b) => a + b, 0)
  return Math.round((sum / angka.length) * 100) / 100
}

/**
 * Peringkat padat dari skor (rata-rata). Nilai lebih tinggi = peringkat lebih baik.
 * Skor sama = peringkat sama; berikutnya naik 1 (1, 2, 2, 3 — tanpa lompatan).
 * Siswa tanpa nilai (null) tidak mendapat nomor peringkat.
 * Identik `hitungPeringkat` di Leger.tsx.
 */
export function hitungPeringkat(skorList: (number | null)[]): (number | null)[] {
  const indexed = skorList
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r != null && Number.isFinite(x.r as number)) as { r: number; i: number }[]
  indexed.sort((a, b) => b.r - a.r)
  const out: (number | null)[] = skorList.map(() => null)
  let rank = 0
  for (let k = 0; k < indexed.length; k++) {
    if (k === 0 || indexed[k].r < indexed[k - 1].r) {
      rank += 1
    }
    out[indexed[k].i] = rank
  }
  return out
}

export interface BarisPeringkatRapor {
  siswaId: string
  nama: string
  /** Nilai akhir rapor per mapel (urutan = labelsMapel); null = belum ada. */
  nilaiPerMapel: (number | null)[]
  total: number | null
  rata: number | null
  nTerisi: number
  peringkat: number | null
}

export interface HasilPeringkatRaporKelas {
  kelas: string
  tahunAjaran: string
  semester: Semester
  /** Label mapel yang dipakai di leger/rapor (urutan sama nilaiPerMapel). */
  labelsMapel: string[]
  /** Nama master mapel (untuk audit). */
  namaMapel: string[]
  nMapelLengkap: number
  nSiswa: number
  nSiswaBerNilai: number
  /** Seluruh siswa aktif, sudah diurut peringkat lalu nama. */
  baris: BarisPeringkatRapor[]
}

type SumberMapel = {
  mapel: Mapel
  label: string
  tpSemester: TujuanPembelajaran[]
  nilaiSlm: Awaited<ReturnType<typeof getNilaiTPKelas>>
  nilaiSts: Awaited<ReturnType<typeof getNilaiAsesmenKelas>>
  nilaiSas: Awaited<ReturnType<typeof getNilaiAsesmenKelas>>
  cakupanSas: Set<string>
}

function nilaiRaporSatu(
  siswaId: string,
  src: SumberMapel,
  semester: string,
): number | null {
  if (!src.tpSemester.length) return null
  return nilaiSasMapel(
    src.tpSemester,
    {
      slm: src.nilaiSlm,
      sts: src.nilaiSts,
      sas: src.nilaiSas,
      cakupanSas: src.cakupanSas,
    },
    siswaId,
    semester,
  )
}

/**
 * Hitung ranking kelas dari sumber yang sudah dimuat (sama alur Leger tab Rapor mode kelas).
 * Dipakai publish dan uji — jangan duplikasi rumus di UI portal.
 */
export function bangunPeringkatDariSumber(
  siswa: Pick<SiswaTahsin, 'id' | 'nama'>[],
  sumber: SumberMapel[],
  semester: string,
  meta: { kelas: string; tahunAjaran: string; semester: Semester },
): HasilPeringkatRaporKelas {
  const barisMentah = siswa.map((s) => {
    const nilaiPerMapel = sumber.map((src) => nilaiRaporSatu(s.id, src, semester))
    const terisi = nilaiPerMapel.filter((n) => n != null && Number.isFinite(n)) as number[]
    const total = terisi.length ? terisi.reduce((a, b) => a + b, 0) : null
    const rata = rataDuaDigit(terisi)
    return {
      siswaId: s.id,
      nama: s.nama,
      nilaiPerMapel,
      total,
      rata,
      nTerisi: terisi.length,
    }
  })

  const nMapelLengkap = barisMentah.reduce((m, b) => Math.max(m, b.nTerisi), 0)
  const ranks = hitungPeringkat(
    barisMentah.map((b) => (b.nTerisi > 0 && b.rata != null ? b.rata : null)),
  )

  const baris: BarisPeringkatRapor[] = barisMentah
    .map((b, i) => ({ ...b, peringkat: ranks[i] }))
    .sort((a, b) => {
      if (a.peringkat == null && b.peringkat == null) return a.nama.localeCompare(b.nama, 'id')
      if (a.peringkat == null) return 1
      if (b.peringkat == null) return -1
      if (a.peringkat !== b.peringkat) return a.peringkat - b.peringkat
      return a.nama.localeCompare(b.nama, 'id')
    })

  return {
    kelas: meta.kelas,
    tahunAjaran: meta.tahunAjaran,
    semester: meta.semester,
    labelsMapel: sumber.map((s) => s.label),
    namaMapel: sumber.map((s) => s.mapel.nama),
    nMapelLengkap,
    nSiswa: siswa.length,
    nSiswaBerNilai: baris.filter((b) => b.nTerisi > 0).length,
    baris,
  }
}

/** Ambil top N padat: semua siswa dengan peringkat ≤ N (seri di batas ikut). */
export function potongTopPeringkat(
  hasil: HasilPeringkatRaporKelas,
  maksRank = 10,
): BarisPeringkatRapor[] {
  return hasil.baris.filter((b) => b.peringkat != null && b.peringkat <= maksRank)
}

/**
 * Muat data Leger Rapor satu kelas lalu hitung ranking.
 * Mapel = mapelBerlakuDiTingkatan (KKA dll. tersembunyi seperti Leger/rapor).
 */
export async function muatPeringkatRaporKelas(opts: {
  kelas: string
  tahunAjaran: string
  semester: Semester
  role: string
}): Promise<HasilPeringkatRaporKelas> {
  const { kelas, tahunAjaran, semester, role } = opts
  const tingkatan = tingkatanDariKelas(kelas)
  const [siswaList, mapelList] = await Promise.all([
    getSiswaList(kelas, { role, kelasAmpu: [] }),
    getMapelList(),
  ])
  const aktif = siswaList.filter((s) => s.aktif !== false)
  const berlaku = mapelList
    .filter((m) => mapelBerlakuDiTingkatan(m, tingkatan))
    .sort((a, b) => (a.urutan ?? 0) - (b.urutan ?? 0) || a.nama.localeCompare(b.nama, 'id'))

  const per = { kelas, semester, tahunAjaran }
  const sumber: SumberMapel[] = await Promise.all(
    berlaku.map(async (m) => {
      const [tpList, cakupan, slm, sts, sas] = await Promise.all([
        getTPList(m.nama, kelas),
        getCakupanTP({ mapel: m.nama, ...per, jenis: 'sas' }),
        getNilaiTPKelas({ mapel: m.nama, ...per }),
        getNilaiAsesmenKelas({ jenis: 'sts', mapel: m.nama, ...per }),
        getNilaiAsesmenKelas({ jenis: 'sas', mapel: m.nama, ...per }),
      ])
      return {
        mapel: m,
        label: labelMapelRapor(m.nama),
        tpSemester: tpList.filter((tp) => tpMasukSemester(tp, semester)),
        nilaiSlm: slm,
        nilaiSts: sts,
        nilaiSas: sas,
        cakupanSas: new Set(cakupan?.tpIds ?? []),
      }
    }),
  )

  return bangunPeringkatDariSumber(aktif, sumber, semester, {
    kelas,
    tahunAjaran,
    semester,
  })
}
