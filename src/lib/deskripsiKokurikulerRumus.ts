/**
 * Penyusun DRAF deskripsi kokurikuler untuk rapor (dipindahkan dari «Deskripsi Gabungan» penilaian-v2 dan
 * disesuaikan dengan model data baru: Proyek STEM = level DPL per siswa × proyek; 7KAIH = level 1–4 per
 * kebiasaan TANPA DPL, ANTIREGRESI §17).
 *
 * Susunan (2026-12-10, agar mudah dibaca): TIGA PARAGRAF dipisah baris kosong (`\n\n`):
 *  1. Capaian DPL dari Proyek STEM: kalimat ringkasan yang mengelompokkan DPL menurut level, lalu SATU kalimat
 *     rincian per DPL («Pada {dpl}, Ananda …»). Bila hanya ada satu DPL berkapaian, cukup satu kalimat.
 *     Level 2–4 (predikat STEM C/B/A) masuk paragraf capaian; level 1 (D) hanya di «masih perlu».
 *  2. Kebiasaan 7KAIH yang sudah terbiasa («Dalam kesehariannya, Ananda sudah terbiasa …»).
 *  3. Satu kalimat «masih perlu».
 *
 * Aturan (dari v2 §18, diperbarui 2026-12-10k untuk predikat C):
 * - Setiap klausa DPL menyebut nama DPL secara eksplisit + bukti konkret bila ada.
 * - Draf memuat satu kalimat «masih perlu»: diprioritaskan dari DPL ber-level 1, lalu kebiasaan
 *   7KAIH ber-level rendah (≤ 2); bila tidak ada, kalimat umum.
 * - Kebiasaan 7KAIH yang belum diisi (level null) TIDAK dihitung (bukan level 1, §17.3).
 * - Hanya teks AWAL untuk disunting guru. Tidak dipanggil otomatis dan tidak menyimpan apa pun.
 *
 * Murni (tanpa Firebase) agar teruji: scripts/cek-deskripsi-kokurikuler.mjs.
 */

export interface BuktiStem {
  dplNama: string
  /** 1–4 */
  level: number
  /** Deskripsi level yang ditulis wali (atau kalimat level DPL); boleh kosong. */
  deskripsi: string
  /**
   * Kata penghubung sebelum deskripsi pada klausa capaian. Bawaan «terlihat dari» (cocok untuk frasa bukti
   * yang ditulis wali); kalimat capaian dari alur BSKAP berawal kata kerja, mis. «yaitu».
   */
  penghubung?: string
}

export interface Bukti7kaih {
  label: string
  /** 1–4; kebiasaan tanpa level tidak boleh dikirim. */
  level: number
}

const rapikan = (t: string): string => String(t ?? '').trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '')

const kecil = (t: string): string => {
  const s = rapikan(t)
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s
}

/** Nama kebiasaan 7KAIH dalam kalimat: semua huruf kecil («Tidur Cepat» → «tidur cepat»). */
const labelKecil = (t: string): string => rapikan(t).toLowerCase()

/**
 * Nama DPL di tengah kalimat: huruf kecil, «&» → «dan» («Penalaran Kritis» → «penalaran kritis»,
 * «Keimanan & Ketakwaan» → «keimanan dan ketakwaan»). Nama diri tetap kapital («Tuhan», «YME»).
 */
export const namaDplKalimat = (t: string): string =>
  rapikan(t)
    .replace(/\s*&\s*/g, ' dan ')
    .toLowerCase()
    .replace(/\btuhan\b/g, 'Tuhan')
    .replace(/\byme\b/g, 'YME')

/** "a", "a dan b", "a, b, dan c" */
export function gabungDaftar(item: string[]): string {
  if (item.length <= 1) return item[0] ?? ''
  if (item.length === 2) return `${item[0]} dan ${item[1]}`
  return `${item.slice(0, -1).join(', ')}, dan ${item[item.length - 1]}`
}

/** Verba ringkasan per level DPL (2 = predikat STEM C, 3 = B, 4 = A). */
const VERBA_DPL: Record<number, string> = {
  4: 'sangat berkembang dalam',
  3: 'berkembang sesuai harapan dalam',
  2: 'mulai terlihat dalam',
}

interface PerDpl {
  nama: string
  entri: BuktiStem[]
  levelMin: number
}

export function susunDraftDeskripsiKokurikuler(stem: BuktiStem[], kebiasaan: Bukti7kaih[]): string {
  const peta = new Map<string, PerDpl>()
  for (const b of stem || []) {
    const nama = rapikan(b.dplNama)
    const level = Math.round(Number(b.level))
    if (!nama || !(level >= 1 && level <= 4)) continue
    const g = peta.get(nama) ?? { nama, entri: [], levelMin: 4 }
    g.entri.push({ ...b, dplNama: nama, level })
    g.levelMin = Math.min(g.levelMin, level)
    peta.set(nama, g)
  }
  const habit = (kebiasaan || []).filter((k) => rapikan(k.label) && k.level >= 1 && k.level <= 4)
  const dplList = [...peta.values()]
  if (!dplList.length && !habit.length) return ''

  /** Entri pembawa bukti: level tertinggi (capaian) atau terendah («masih perlu») yang punya deskripsi. */
  const pilihEntri = (g: PerDpl, terendah: boolean): BuktiStem | undefined =>
    [...g.entri]
      .sort((a, b) => (terendah ? a.level - b.level : b.level - a.level))
      .find((e) => rapikan(e.deskripsi))
  const buktiDari = (g: PerDpl, terendah: boolean): string => {
    const e = pilihEntri(g, terendah)
    return e ? kecil(e.deskripsi) : ''
  }

  // ── DPL yang perlu dikembangkan: hanya level 1 (predikat D / Belum Terlihat).
  // Level 2 (predikat C) masuk paragraf capaian («mulai terlihat»), bukan kekurangan.
  const dplPerlu = dplList.filter((g) => g.levelMin <= 1).sort((a, b) => a.levelMin - b.levelMin)[0] ?? null
  // Capaian: level 2–4 (C/B/A), urut level tertinggi dulu.
  const dplCapaian = dplList
    .filter((g) => g !== dplPerlu && g.levelMin >= 2)
    .sort((a, b) => b.levelMin - a.levelMin)
  const dplPerluLain = dplList.filter((g) => g !== dplPerlu && g.levelMin <= 1)

  // ── Paragraf 1: capaian DPL
  const kalimatStem: string[] = []
  if (dplCapaian.length === 1) {
    // Satu DPL: satu kalimat saja (ringkasan + rincian akan berulang).
    const g = dplCapaian[0]!
    const e = pilihEntri(g, false)
    const hubung = rapikan(e?.penghubung ?? '') || 'terlihat dari'
    const bukti = e ? kecil(e.deskripsi) : ''
    const levelPuncak = Math.max(...g.entri.map((x) => x.level))
    const verba = VERBA_DPL[levelPuncak] ?? VERBA_DPL[g.levelMin] ?? 'berkembang dalam'
    kalimatStem.push(
      `Ananda ${verba} ${namaDplKalimat(g.nama)}${bukti ? `, ${hubung} ${bukti}` : ''}.`,
    )
  } else if (dplCapaian.length > 1) {
    // Ringkasan: kelompokkan menurut level puncak per DPL, lalu satu kalimat rincian per DPL.
    const levelPuncak = (g: PerDpl) => Math.max(...g.entri.map((x) => x.level))
    const kelompok = [4, 3, 2]
      .map((lv) => ({
        lv,
        nama: dplCapaian.filter((g) => levelPuncak(g) === lv).map((g) => namaDplKalimat(g.nama)),
      }))
      .filter((k) => k.nama.length > 0)
      .map((k) => `${VERBA_DPL[k.lv]} ${gabungDaftar(k.nama)}`)
    kalimatStem.push(`Ananda ${kelompok.join(', serta ')}.`)
    for (const g of dplCapaian) {
      const e = pilihEntri(g, false)
      if (!e) continue
      const bukti = kecil(e.deskripsi)
      const nm = namaDplKalimat(g.nama)
      // «yaitu» = bukti berupa kalimat capaian berawal kata kerja (alur BSKAP); selain itu frasa ketikan wali.
      const hubung = rapikan(e.penghubung ?? '')
      kalimatStem.push(
        hubung === 'yaitu' ? `Pada ${nm}, Ananda ${bukti}.` : `Pada ${nm}, hal ini ${hubung || 'terlihat dari'} ${bukti}.`,
      )
    }
  }
  const paragrafStem = kalimatStem.join(' ')

  // ── Paragraf 2: 7KAIH (hanya kebiasaan yang terisi)
  const baik = habit.filter((k) => k.level >= 3).map((k) => labelKecil(k.label))
  const kurang = habit.filter((k) => k.level <= 2)
  const paragraf7kaih = baik.length ? `Dalam kesehariannya, Ananda sudah terbiasa ${gabungDaftar(baik)}.` : ''

  // ── Paragraf 3: «masih perlu» (satu kalimat, selalu ada bila ada bukti)
  const bagianPerlu: string[] = []
  if (dplPerlu) {
    const bukti = buktiDari(dplPerlu, true)
    bagianPerlu.push(`dikembangkan dalam ${namaDplKalimat(dplPerlu.nama)}${bukti ? `, terutama terkait ${bukti}` : ''}`)
  }
  for (const g of dplPerluLain) bagianPerlu.push(`dikembangkan dalam ${namaDplKalimat(g.nama)}`)
  if (kurang.length) {
    const terendah = Math.min(...kurang.map((k) => k.level))
    const daftar = kurang
      .filter((k) => k.level === terendah)
      .map((k) => labelKecil(k.label))
    bagianPerlu.push(`dibiasakan dalam ${gabungDaftar(daftar)}`)
  }
  const paragrafPerlu = bagianPerlu.length
    ? `Ananda masih perlu ${gabungDaftar(bagianPerlu)}.`
    : 'Ananda masih perlu pendampingan dalam menjaga konsistensi kebiasaan sehari-hari di luar sekolah.'

  return [paragrafStem, paragraf7kaih, paragrafPerlu].filter(Boolean).join('\n\n')
}

/** Ringkasan satu baris untuk status per siswa di tab. */
export function adaBukti(stem: BuktiStem[], kebiasaan: Bukti7kaih[]): boolean {
  return (stem?.length ?? 0) > 0 || (kebiasaan?.length ?? 0) > 0
}
