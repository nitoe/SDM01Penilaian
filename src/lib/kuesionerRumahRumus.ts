/**
 * Rumus murni kuesioner «Kegiatan Anak di Rumah» (tanpa Firebase, bisa diuji node).
 * Uji: node --experimental-strip-types scripts/cek-kuesioner-rumah.mjs
 *
 * Prinsip (ANTIREGRESI §Kuesioner.Rumah):
 *  - Hasil hanyalah USULAN; level baru masuk `g7kaih` setelah wali kelas mengonfirmasi.
 *  - «Tidak tahu» (kunci tidak ada) tidak dihitung, dan kebiasaan dengan < 2 butir terjawab
 *    menjadi «belum teramati» (null), TIDAK PERNAH level 1.
 *  - Butir negatif dibalik skornya. Pola jawaban seragam ditandai agar wali kelas waspada.
 */
import type { LevelDpl } from '../types/kokurikuler.ts'
import {
  BANK_KUESIONER_RUMAH,
  MIN_BUTIR_TERJAWAB,
  MIN_BUTIR_UJI_SERAGAM,
  type JawabanRumah,
  type UsulanKebiasaan,
  type UsulanSiswa,
} from '../types/kuesionerRumah.ts'

export function jawabanSah(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 3
}

/** Skor 1–4 dari indeks jawaban 0–3; butir negatif dibalik. */
export function skorButir(indeks: number, balik: boolean): number {
  return balik ? 4 - indeks : indeks + 1
}

/** Buang kunci tak dikenal dan nilai tak sah (mis. dari dokumen rusak). */
export function bersihkanJawaban(raw: unknown): JawabanRumah {
  const out: JawabanRumah = {}
  if (!raw || typeof raw !== 'object') return out
  const src = raw as Record<string, unknown>
  for (const g of BANK_KUESIONER_RUMAH) {
    for (const p of g.pertanyaan) {
      if (jawabanSah(src[p.id])) out[p.id] = src[p.id] as number
    }
  }
  return out
}

export function hitungUsulan(jawabanMentah: unknown): UsulanSiswa {
  const jawaban = bersihkanJawaban(jawabanMentah)
  const perKebiasaan: Record<string, UsulanKebiasaan> = {}
  let terjawabTotal = 0
  for (const g of BANK_KUESIONER_RUMAH) {
    let jumlah = 0
    let n = 0
    for (const p of g.pertanyaan) {
      const v = jawaban[p.id]
      if (v === undefined) continue
      jumlah += skorButir(v, p.balik)
      n++
    }
    terjawabTotal += n
    const rata = n >= MIN_BUTIR_TERJAWAB ? jumlah / n : null
    const level = rata === null ? null : (Math.min(4, Math.max(1, Math.round(rata))) as LevelDpl)
    perKebiasaan[g.kebiasaanId] = {
      kebiasaanId: g.kebiasaanId,
      rata: rata === null ? null : Math.round(rata * 100) / 100,
      level,
      terjawab: n,
      total: g.pertanyaan.length,
    }
  }
  const nilai = Object.values(jawaban)
  const seragam = nilai.length >= MIN_BUTIR_UJI_SERAGAM && nilai.every((v) => v === nilai[0])
  return { perKebiasaan, terjawab: terjawabTotal, seragam }
}

// ── ID dan path (murni) ──────────────────────────────────────────────────────

export interface PeriodeRumah {
  tahunAjaran: string
  semester: '1' | '2'
}

/** "2026/2027" → "2026-2027" (sama dengan firestore.rules dan storage.rules). */
export function slugTa(tahunAjaran: string): string {
  return tahunAjaran.replace(/\//g, '-')
}

export function idGerbangRumah(kelas: string, p: PeriodeRumah): string {
  return `${kelas}_${slugTa(p.tahunAjaran)}_${p.semester}`
}

export function idKuesionerRumah(siswaId: string, p: PeriodeRumah): string {
  return `${siswaId}_${slugTa(p.tahunAjaran)}_${p.semester}`
}

/** Awalan path Storage seluruh foto satu siswa pada satu periode. */
export function awalanFotoRumah(kelas: string, siswaId: string, p: PeriodeRumah): string {
  return `kuesioner_rumah/${slugTa(p.tahunAjaran)}/${p.semester}/${kelas}/${siswaId}/`
}

const POLA_NAMA_FOTO =
  /^(bangunPagi|beribadah|olahraga|makanSehat|gemarBelajar|bermasyarakat|tidurCepat)_[12]\.jpg$/

/**
 * Path foto hanya dipercaya bila persis berada di folder siswa+periode yang diharapkan.
 * Dokumen diisi klien orang tua, jadi isi `foto` tidak boleh dipakai mentah untuk membuka/menghapus berkas.
 */
export function pathFotoSah(path: unknown, kelas: string, siswaId: string, p: PeriodeRumah): path is string {
  if (typeof path !== 'string') return false
  const awalan = awalanFotoRumah(kelas, siswaId, p)
  if (!path.startsWith(awalan)) return false
  return POLA_NAMA_FOTO.test(path.slice(awalan.length))
}

/** Kebiasaan asal foto (dari nama berkas), atau null bila bukan path sah. */
export function kebiasaanDariPathFoto(path: string): string | null {
  const nama = path.split('/').pop() ?? ''
  return POLA_NAMA_FOTO.test(nama) ? nama.split('_')[0] : null
}

