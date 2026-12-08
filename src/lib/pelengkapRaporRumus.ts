import type { PengajuanMutasi } from '../types/mutasi'

/**
 * Rumus murni Pelengkap Rapor (cover, identitas peserta didik, petunjuk, keterangan pindah).
 * Tanpa Firebase supaya bisa diuji dengan scripts/cek-pelengkap-rapor.mjs.
 */

const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

/** YYYY-MM-DD → "7 Desember 2026". Kosong/tidak valid → ''. */
export function tanggalIndonesia(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim())
  if (!m) return ''
  const bulan = Number(m[2])
  if (bulan < 1 || bulan > 12) return ''
  return `${Number(m[3])} ${NAMA_BULAN[bulan - 1]} ${m[1]}`
}

/**
 * Tanggal hari pertama masuk sekolah (YYYY-MM-DD) untuk pengesahan Identitas Peserta Didik.
 * Urutan: nilai yang diatur admin (`tanggalMasukSekolah`, harus YYYY-MM-DD) → otomatis 15 Juli tahun awal
 * tahun ajaran aktif ("2026/2027" → 2026-07-15) → '' (dicetak titik-titik).
 * Otomatis ini ikut berganti saat tahun ajaran diganti, sehingga admin cukup mengatur bila tanggalnya berbeda.
 */
export function tanggalMasukSekolahEfektif(c: { tanggalMasukSekolah?: unknown; tahunAjaran?: unknown }): string {
  const atur = typeof c.tanggalMasukSekolah === 'string' ? c.tanggalMasukSekolah.trim() : ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(atur)) return atur
  const m = /^\s*(\d{4})\s*\/\s*\d{4}\s*$/.exec(String(c.tahunAjaran ?? ''))
  return m ? `${m[1]}-07-15` : ''
}

/**
 * Penulisan kota di atas tanda tangan Identitas Peserta Didik: "Kota Depok". Bila sudah diawali
 * "Kota"/"Kab."/"Kabupaten" dipakai apa adanya; kosong → "Kota Depok" (bawaan sekolah).
 */
export function kotaTandaTangan(kota?: string | null): string {
  const t = String(kota ?? '').trim() || 'Depok'
  return /^(kota|kab\.?|kabupaten)\s/i.test(t) ? t : `Kota ${t}`
}

/** 'L'/'P' (impor Dapodik) atau teks penuh → "Laki-laki"/"Perempuan"; selain itu apa adanya. */
export function labelJenisKelamin(v?: string | null): string {
  const t = String(v ?? '').trim()
  if (/^l(aki-?laki)?$/i.test(t)) return 'Laki-laki'
  if (/^p(erempuan)?$/i.test(t)) return 'Perempuan'
  return t
}

export interface AlamatTerstruktur {
  alamatSiswa?: string
  rt?: string
  rw?: string
  kelurahan?: string
  kecamatan?: string
  kodePos?: string
}

/**
 * Alamat lengkap dari alamat jalan + RT/RW + kelurahan + kecamatan + kode pos (hasil impor Dapodik).
 * Bila isinya hanya satu teks (alamat sudah diketik lengkap), dikembalikan apa adanya.
 */
export function alamatLengkap(a: AlamatTerstruktur): string {
  const jalan = String(a.alamatSiswa ?? '').trim()
  const rt = String(a.rt ?? '').trim()
  const rw = String(a.rw ?? '').trim()
  const bagian: string[] = []
  if (jalan) bagian.push(jalan)
  if (rt || rw) bagian.push(`RT ${rt || '-'}/RW ${rw || '-'}`)
  if (String(a.kelurahan ?? '').trim()) bagian.push(`Kel. ${String(a.kelurahan).trim()}`)
  if (String(a.kecamatan ?? '').trim()) bagian.push(`Kec. ${String(a.kecamatan).trim()}`)
  if (String(a.kodePos ?? '').trim()) bagian.push(String(a.kodePos).trim())
  return bagian.join(', ')
}

/**
 * Semester dan tahun ajaran dari tanggal (pengajuan mutasi tidak menyimpannya; arsip yang menyimpan hanya
 * bisa dibaca admin). Juli–Desember = Ganjil tahun ajaran Y/Y+1; Januari–Juni = Genap tahun ajaran Y-1/Y.
 */
export function semesterTahunDariTanggal(iso?: string | null): { semester: 'Ganjil' | 'Genap'; tahunAjaran: string } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(iso ?? '').trim())
  if (!m) return null
  const y = Number(m[1])
  const bulan = Number(m[2])
  if (bulan < 1 || bulan > 12) return null
  return bulan >= 7
    ? { semester: 'Ganjil', tahunAjaran: `${y}/${y + 1}` }
    : { semester: 'Genap', tahunAjaran: `${y - 1}/${y}` }
}

const urutTanggal = (a: PengajuanMutasi, b: PengajuanMutasi) => (a.tanggal || '').localeCompare(b.tanggal || '')

/** Riwayat mutasi DISETUJUI satu siswa, terlama dulu. */
export function riwayatSiswa(
  pengajuan: PengajuanMutasi[],
  siswaId: string,
): { keluar: PengajuanMutasi[]; masuk: PengajuanMutasi[] } {
  const sah = pengajuan.filter((p) => p.status === 'disetujui' && p.siswaId === siswaId)
  return {
    keluar: sah.filter((p) => p.arah === 'keluar').sort(urutTanggal),
    masuk: sah.filter((p) => p.arah === 'masuk').sort(urutTanggal),
  }
}

export interface SiswaPelengkap {
  id: string
  nama: string
  nis?: string
  nisn?: string
  tempatLahir?: string
  tanggalLahir?: string
  /** true = sudah pindah keluar (tidak lagi ada di daftar siswa aktif). */
  sudahKeluar?: boolean
}

/** Siswa yang sudah pindah keluar dari kelas ini (dari cuplikan pengajuan disetujui), tanpa duplikat. */
export function siswaPindahKeluar(pengajuan: PengajuanMutasi[], idAktif: Set<string>): SiswaPelengkap[] {
  const hasil = new Map<string, SiswaPelengkap>()
  for (const p of pengajuan) {
    if (p.status !== 'disetujui' || p.arah !== 'keluar' || !p.siswaId) continue
    if (idAktif.has(p.siswaId) || hasil.has(p.siswaId)) continue
    const s = p.snapshot
    hasil.set(p.siswaId, {
      id: p.siswaId,
      nama: s?.nama || p.siswaNama,
      nis: s?.nis,
      nisn: s?.nisn,
      tempatLahir: s?.tempatLahir,
      tanggalLahir: s?.tanggalLahir,
      sudahKeluar: true,
    })
  }
  return [...hasil.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
}

/** Biodata rapor di koleksi `identitas_siswa` (nama kunci mengikuti v2 dan impor Dapodik). */
export interface IdentitasRapor extends AlamatTerstruktur {
  jenisKelamin?: string
  agama?: string
  statusDalamKeluarga?: string
  anakKe?: string
  teleponRumah?: string
  sekolahAsal?: string
  diterimaDiKelas?: string
  /** YYYY-MM-DD */
  diterimaTanggal?: string
  namaAyah?: string
  namaIbu?: string
  alamatOrangTua?: string
  pekerjaanAyah?: string
  pekerjaanIbu?: string
  namaWali?: string
  alamatWali?: string
  teleponWali?: string
  pekerjaanWali?: string
}

/** Kunci teks biodata yang diedit di form Pelengkap Rapor (alamat siswa ditangani terpisah). */
export const KUNCI_IDENTITAS_FORM = [
  'jenisKelamin',
  'agama',
  'statusDalamKeluarga',
  'anakKe',
  'teleponRumah',
  'sekolahAsal',
  'diterimaDiKelas',
  'diterimaTanggal',
  'namaAyah',
  'namaIbu',
  'alamatOrangTua',
  'pekerjaanAyah',
  'pekerjaanIbu',
  'namaWali',
  'alamatWali',
  'teleponWali',
  'pekerjaanWali',
] as const
