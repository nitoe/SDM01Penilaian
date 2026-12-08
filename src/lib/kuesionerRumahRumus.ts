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
  BATAS_CERITA_RUMAH,
  BATAS_FOTO_RUMAH,
  MIN_BUTIR_TERJAWAB,
  MIN_BUTIR_UJI_SERAGAM,
  type JawabanRumah,
  type KuesionerRumah,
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


// ── Normalisasi dokumen + sinkron ke tabel 7KAIH (murni) ─────────────────────

/** Firestore Timestamp / angka ms / kosong → milidetik atau null. */
export function keMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const t = v as { toMillis?: () => number } | null | undefined
  return t && typeof t.toMillis === 'function' ? t.toMillis() : null
}

/**
 * Dokumen `kuesioner_rumah` mentah (ditulis klien portal, jadi TIDAK dipercaya) → bentuk aman.
 * Nilai/kunci tak sah dibuang; path foto yang bukan milik siswa+periode ini dibuang.
 */
export function normalisasiDokumen(id: string, d: Record<string, unknown>, p: PeriodeRumah): KuesionerRumah {
  const siswaId = String(d.siswaId ?? '')
  const kelas = String(d.kelas ?? '')
  const fotoMentah = Array.isArray(d.foto) ? d.foto : []
  return {
    id,
    siswaId,
    kelas,
    tahunAjaran: String(d.tahunAjaran ?? p.tahunAjaran),
    semester: String(d.semester ?? p.semester) === '2' ? '2' : '1',
    jawaban: bersihkanJawaban(d.jawaban),
    foto: fotoMentah.filter((x) => pathFotoSah(x, kelas, siswaId, p)).slice(0, BATAS_FOTO_RUMAH) as string[],
    cerita: String(d.cerita ?? '').slice(0, BATAS_CERITA_RUMAH),
    versiBank: Number.isInteger(d.versiBank) ? (d.versiBank as number) : 0,
    dikirimAt: keMs(d.dikirimAt),
    ditinjauAt: keMs(d.ditinjauAt),
    ditinjauOleh: String(d.ditinjauOleh ?? ''),
    fotoDihapusAt: keMs(d.fotoDihapusAt),
  }
}

export interface OpsiSinkron {
  /** Siswa di tabel 7KAIH (urutan tabel). */
  siswaIds: string[]
  /** Isian orang tua per siswaId (sudah dinormalisasi). */
  data: Record<string, KuesionerRumah>
  /** Level yang sedang tampil di tabel (termasuk yang belum disimpan). */
  levelSekarang: Record<string, Record<string, number | null | undefined>>
  /** Boleh menimpa sel yang sudah ada isinya. Bawaan: tidak. */
  timpa: boolean
  /** Ikut mengambil siswa yang jawabannya seragam. Bawaan: tidak (perlu ditinjau manual). */
  sertakanSeragam: boolean
}

export interface HasilSinkron {
  /** Sel yang akan diisi: siswaId → kebiasaanId → level. */
  isi: Record<string, Record<string, LevelDpl>>
  ringkasan: {
    siswaDiisi: number
    selDiisi: number
    /** Siswa tanpa isian terkirim (belum membuka, hanya draf, atau tidak ada dokumen). */
    belumMengirim: number
    /** Sel yang dilewati karena sudah ada nilainya (saat timpa = false). */
    selSudahAda: number
    /** Sel «belum teramati» (kurang dari 2 butir terjawab). */
    selBelumTeramati: number
    /** Siswa yang dilewati karena pola jawabannya seragam. */
    siswaSeragam: string[]
    /** Sel yang nilainya sama dengan usulan (tidak perlu diubah). */
    selSudahSama: number
  }
}

/**
 * Susun rencana pengisian tabel 7KAIH dari isian orang tua. Tidak menyimpan apa pun:
 * hasilnya hanya mengisi sel di layar; wali kelas meninjau lalu menekan Simpan.
 */
export function rencanaSinkron(o: OpsiSinkron): HasilSinkron {
  const isi: HasilSinkron['isi'] = {}
  const r: HasilSinkron['ringkasan'] = {
    siswaDiisi: 0, selDiisi: 0, belumMengirim: 0, selSudahAda: 0, selBelumTeramati: 0, siswaSeragam: [], selSudahSama: 0,
  }
  for (const sid of o.siswaIds) {
    const k = o.data[sid]
    if (!k || k.dikirimAt === null) { r.belumMengirim++; continue }
    const u = hitungUsulan(k.jawaban)
    if (u.seragam && !o.sertakanSeragam) { r.siswaSeragam.push(sid); continue }
    let adaIsi = false
    for (const g of BANK_KUESIONER_RUMAH) {
      const x = u.perKebiasaan[g.kebiasaanId]
      if (!x || x.level === null) { r.selBelumTeramati++; continue }
      const sekarang = o.levelSekarang[sid]?.[g.kebiasaanId] ?? null
      if (sekarang === x.level) { r.selSudahSama++; continue }
      if (sekarang !== null && !o.timpa) { r.selSudahAda++; continue }
      ;(isi[sid] ||= {})[g.kebiasaanId] = x.level
      r.selDiisi++
      adaIsi = true
    }
    if (adaIsi) r.siswaDiisi++
  }
  return { isi, ringkasan: r }
}
