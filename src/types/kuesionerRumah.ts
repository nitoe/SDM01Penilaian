/**
 * Kuesioner «Kegiatan Anak di Rumah» (ANTIREGRESI §Kuesioner.Rumah).
 *
 * Diisi orang tua lewat portal-orangtua sekali per semester. Jawabannya TIDAK menyebut istilah
 * program apa pun; sistem memakainya hanya sebagai USULAN level 1–4 untuk tiap kebiasaan 7KAIH,
 * yang wajib ditinjau dan dikonfirmasi wali kelas sebelum masuk ke koleksi `g7kaih`.
 *
 * Bank pertanyaan ini DISALIN di portal-orangtua (portal tidak bisa mengimpor TS). Setiap perubahan
 * isi/urutan/jumlah pertanyaan WAJIB menaikkan VERSI_BANK_KUESIONER dan disalin ke portal.
 * Kunci jawaban `{kebiasaanId}_{n}` juga tertulis di firestore.rules (kunciJawabanRumah) — sinkronkan.
 */
import type { LevelDpl } from './kokurikuler.ts'

export const VERSI_BANK_KUESIONER = 2

/**
 * Pilihan jawaban, urut dari paling jarang (indeks 0) ke paling sering (indeks 3).
 * Indeks inilah yang disimpan (0..3) dan dipetakan ke skor 1–4. «Selalu» = setiap hari tanpa terlewat.
 */
export const OPSI_FREKUENSI = [
  'Hampir tidak pernah',
  'Kadang-kadang',
  'Sering',
  'Selalu',
] as const

/** Keterangan singkat tiap pilihan (ditampilkan kecil di bawah label agar orang tua punya acuan yang sama). */
export const OPSI_KETERANGAN = [
  'kurang dari 1 hari seminggu',
  '1–2 hari seminggu',
  '3–6 hari seminggu',
  'setiap hari',
] as const

/** Satu pertanyaan. `balik` = butir bernada negatif: jawaban «sering» berarti kebiasaan kurang baik. */
export interface PertanyaanRumah {
  /** Kunci jawaban: `{kebiasaanId}_{n}`, tanpa titik. */
  id: string
  teks: string
  balik: boolean
}

export interface KelompokPertanyaanRumah {
  /** Sama dengan id di DAFTAR_KEBIASAAN_7KAIH. */
  kebiasaanId: string
  /** Judul ramah orang tua (tidak memuat nama program). */
  judul: string
  pertanyaan: PertanyaanRumah[]
}

export const BANK_KUESIONER_RUMAH: KelompokPertanyaanRumah[] = [
  {
    kebiasaanId: 'bangunPagi',
    judul: 'Pagi hari',
    pertanyaan: [
      { id: 'bangunPagi_1', teks: 'Anak bangun tidur pada jam yang kurang lebih sama setiap pagi.', balik: false },
      { id: 'bangunPagi_2', teks: 'Anak perlu dibangunkan berulang kali sampai benar-benar bangun.', balik: true },
      { id: 'bangunPagi_3', teks: 'Setelah bangun, anak merapikan tempat tidurnya sendiri.', balik: false },
      { id: 'bangunPagi_4', teks: 'Anak sudah siap berangkat sekolah tepat waktu tanpa terburu-buru.', balik: false },
    ],
  },
  {
    kebiasaanId: 'beribadah',
    judul: 'Ibadah',
    pertanyaan: [
      { id: 'beribadah_1', teks: 'Anak menjalankan ibadah wajib sesuai agama yang dianutnya.', balik: false },
      { id: 'beribadah_2', teks: 'Anak berdoa sebelum dan sesudah kegiatan penting (makan, belajar, tidur).', balik: false },
      { id: 'beribadah_3', teks: 'Anak perlu disuruh atau diingatkan berkali-kali untuk beribadah.', balik: true },
      { id: 'beribadah_4', teks: 'Anak ikut kegiatan keagamaan di rumah atau lingkungan (mengaji, ibadah bersama, kegiatan di rumah ibadah).', balik: false },
    ],
  },
  {
    kebiasaanId: 'olahraga',
    judul: 'Bergerak dan berolahraga',
    pertanyaan: [
      { id: 'olahraga_1', teks: 'Anak bergerak aktif minimal 30 menit sehari (bermain di luar, bersepeda, olahraga).', balik: false },
      { id: 'olahraga_2', teks: 'Anak berolahraga atau bermain aktif atas kemauannya sendiri.', balik: false },
      { id: 'olahraga_3', teks: 'Anak mengeluh malas atau menolak ketika diajak bergerak atau berolahraga.', balik: true },
      { id: 'olahraga_4', teks: 'Anak berolahraga atau bermain aktif bersama keluarga atau teman.', balik: false },
    ],
  },
  {
    kebiasaanId: 'makanSehat',
    judul: 'Makan dan minum',
    pertanyaan: [
      { id: 'makanSehat_1', teks: 'Anak sarapan sebelum berangkat sekolah.', balik: false },
      { id: 'makanSehat_2', teks: 'Anak makan sayur dan/atau buah.', balik: false },
      { id: 'makanSehat_3', teks: 'Anak minum air putih sepanjang hari.', balik: false },
      { id: 'makanSehat_4', teks: 'Anak makan atau minum yang manis, gorengan, atau jajanan kemasan dalam jumlah banyak.', balik: true },
    ],
  },
  {
    kebiasaanId: 'gemarBelajar',
    judul: 'Belajar di rumah',
    pertanyaan: [
      { id: 'gemarBelajar_1', teks: 'Anak membaca buku (di luar buku pelajaran wajib) di rumah.', balik: false },
      { id: 'gemarBelajar_2', teks: 'Anak mengerjakan tugas atau mengulang pelajaran tanpa harus terus disuruh.', balik: false },
      { id: 'gemarBelajar_3', teks: 'Anak bercerita atau bertanya tentang hal baru yang ia pelajari.', balik: false },
      { id: 'gemarBelajar_4', teks: 'Anak menunda atau menolak belajar sampai harus dimarahi atau dipaksa.', balik: true },
    ],
  },
  {
    kebiasaanId: 'bermasyarakat',
    judul: 'Bersama keluarga dan lingkungan',
    pertanyaan: [
      { id: 'bermasyarakat_1', teks: 'Anak membantu pekerjaan rumah sederhana (merapikan, menyapu, mencuci piring, dll.).', balik: false },
      { id: 'bermasyarakat_2', teks: 'Anak menyapa dan bersikap sopan kepada tetangga dan orang yang lebih tua.', balik: false },
      { id: 'bermasyarakat_3', teks: 'Anak ikut bermain atau berkegiatan bersama teman atau tetangga (kerja bakti, kegiatan lingkungan).', balik: false },
      { id: 'bermasyarakat_4', teks: 'Anak bertengkar dengan saudara atau teman hingga perlu dilerai orang dewasa.', balik: true },
    ],
  },
  {
    kebiasaanId: 'tidurCepat',
    judul: 'Malam hari',
    pertanyaan: [
      { id: 'tidurCepat_1', teks: 'Anak tidur pada jam yang kurang lebih sama setiap malam.', balik: false },
      { id: 'tidurCepat_2', teks: 'Anak sudah tidur sebelum pukul 21.00.', balik: false },
      { id: 'tidurCepat_3', teks: 'Satu jam sebelum tidur, anak masih bermain gawai atau menonton televisi.', balik: true },
      { id: 'tidurCepat_4', teks: 'Anak perlu dibujuk atau dimarahi berkali-kali agar mau tidur.', balik: true },
    ],
  },
]

/** Jumlah minimum butir terjawab agar satu kebiasaan boleh diusulkan levelnya. */
export const MIN_BUTIR_TERJAWAB = 2
/** Jumlah minimum butir terjawab (dari 28) agar pola jawaban seragam dianggap mencurigakan. */
export const MIN_BUTIR_UJI_SERAGAM = 10

export const BATAS_CERITA_RUMAH = 500
export const BATAS_FOTO_RUMAH = 14
export const BATAS_BYTE_FOTO_RUMAH = 1536 * 1024

/** Jawaban: kunci butir → 0..3 (indeks OPSI_FREKUENSI). Kunci tidak ada = «tidak tahu». */
export type JawabanRumah = Record<string, number>

/** Dokumen `kuesioner_rumah/{siswaId}_{taSlug}_{semester}`. */
export interface KuesionerRumah {
  id: string
  siswaId: string
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  jawaban: JawabanRumah
  /** Path penuh Storage: kuesioner_rumah/{taSlug}/{semester}/{kelas}/{siswaId}/{kebiasaanId}_{1|2}.jpg */
  foto: string[]
  cerita: string
  versiBank: number
  /** Milidetik epoch; null bila belum ada. */
  dikirimAt: number | null
  ditinjauAt: number | null
  ditinjauOleh: string
  fotoDihapusAt: number | null
}

/** Dokumen `kuesioner_rumah_gerbang/{kelas}_{taSlug}_{semester}`. */
export interface GerbangKuesionerRumah {
  id: string
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  buka: boolean
}

/** Hasil olah satu kebiasaan untuk satu siswa. */
export interface UsulanKebiasaan {
  kebiasaanId: string
  /** Rata-rata skor 1–4 dari butir terjawab; null bila terjawab < MIN_BUTIR_TERJAWAB. */
  rata: number | null
  /** Level usulan 1–4; null = «belum teramati» (BUKAN level 1). */
  level: LevelDpl | null
  terjawab: number
  total: number
}

export interface UsulanSiswa {
  perKebiasaan: Record<string, UsulanKebiasaan>
  terjawab: number
  /** Semua jawaban (termasuk butir negatif) sama persis pada ≥ MIN_BUTIR_UJI_SERAGAM butir. */
  seragam: boolean
}
