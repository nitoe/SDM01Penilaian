/**
 * Penyusun DRAF deskripsi kokurikuler untuk rapor (dipindahkan dari «Deskripsi Gabungan» penilaian-v2 dan
 * disesuaikan dengan model data baru: Proyek STEM = level DPL per siswa × proyek; 7KAIH = level 1–4 per
 * kebiasaan TANPA DPL, ANTIREGRESI §17).
 *
 * Aturan (dari v2 §18):
 * - Setiap klausa DPL menyebut nama DPL secara eksplisit + bukti konkret bila ada.
 * - Draf memuat satu kalimat «masih perlu»: diprioritaskan dari DPL ber-level rendah (≤ 2), lalu kebiasaan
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

/** "a", "a dan b", "a, b, dan c" */
export function gabungDaftar(item: string[]): string {
  if (item.length <= 1) return item[0] ?? ''
  if (item.length === 2) return `${item[0]} dan ${item[1]}`
  return `${item.slice(0, -1).join(', ')}, dan ${item[item.length - 1]}`
}

const VERBA_DPL: Record<number, string> = {
  4: 'sangat berkembang dalam',
  3: 'berkembang sesuai harapan dalam',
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

  const buktiDari = (g: PerDpl, terendah: boolean): string => {
    const urut = [...g.entri].sort((a, b) => (terendah ? a.level - b.level : b.level - a.level))
    const ada = urut.find((e) => rapikan(e.deskripsi))
    return ada ? kecil(ada.deskripsi) : ''
  }

  // ── DPL yang perlu dikembangkan: level terendah (≤ 2); seri → urutan masuk.
  const dplPerlu = dplList.filter((g) => g.levelMin <= 2).sort((a, b) => a.levelMin - b.levelMin)[0] ?? null
  const dplCapaian = dplList.filter((g) => g !== dplPerlu && g.levelMin >= 3)
  // DPL ber-level rendah lain (selain yang dipilih) tetap jujur disebut, sebagai bagian «masih perlu».
  const dplPerluLain = dplList.filter((g) => g !== dplPerlu && g.levelMin <= 2)

  // ── Klausa capaian DPL
  const klausa = dplCapaian.map((g) => {
    const bukti = buktiDari(g, false)
    const verba = VERBA_DPL[g.levelMin] ?? 'berkembang dalam'
    const hubung = rapikan(g.entri.find((e) => rapikan(e.deskripsi))?.penghubung ?? '') || 'terlihat dari'
    return `${verba} ${g.nama}${bukti ? `, ${hubung} ${bukti}` : ''}`
  })
  const kalimatDpl = klausa.length ? `Ananda ${klausa.join(', serta ')}.` : ''

  // ── Kalimat 7KAIH (hanya kebiasaan yang terisi)
  const baik = habit.filter((k) => k.level >= 3).map((k) => labelKecil(k.label))
  const kurang = habit.filter((k) => k.level <= 2)
  const kalimat7kaih = baik.length
    ? `Dalam 7 Kebiasaan Anak Indonesia Hebat, Ananda sudah terbiasa ${gabungDaftar(baik)}.`
    : ''

  // ── Kalimat «masih perlu» (satu kalimat, selalu ada bila ada bukti)
  const bagianPerlu: string[] = []
  if (dplPerlu) {
    const bukti = buktiDari(dplPerlu, true)
    bagianPerlu.push(`dikembangkan dalam ${dplPerlu.nama}${bukti ? `, terutama terkait ${bukti}` : ''}`)
  }
  for (const g of dplPerluLain) bagianPerlu.push(`dikembangkan dalam ${g.nama}`)
  if (kurang.length) {
    const terendah = Math.min(...kurang.map((k) => k.level))
    const daftar = kurang
      .filter((k) => k.level === terendah)
      .map((k) => labelKecil(k.label))
    bagianPerlu.push(`dibiasakan dalam ${gabungDaftar(daftar)}`)
  }
  const kalimatPerlu = bagianPerlu.length
    ? `Ananda masih perlu ${gabungDaftar(bagianPerlu)}.`
    : 'Ananda masih perlu pendampingan dalam menjaga konsistensi kebiasaan sehari-hari di luar sekolah.'

  return [kalimatDpl, kalimat7kaih, kalimatPerlu].filter(Boolean).join(' ')
}

/** Ringkasan satu baris untuk status per siswa di tab. */
export function adaBukti(stem: BuktiStem[], kebiasaan: Bukti7kaih[]): boolean {
  return (stem?.length ?? 0) > 0 || (kebiasaan?.length ?? 0) > 0
}
