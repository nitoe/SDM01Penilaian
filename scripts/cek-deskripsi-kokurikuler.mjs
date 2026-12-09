// Uji penyusun draf deskripsi kokurikuler. Jalankan: node --experimental-strip-types scripts/cek-deskripsi-kokurikuler.mjs
import { gabungDaftar, susunDraftDeskripsiKokurikuler as susun } from '../src/lib/deskripsiKokurikulerRumus.ts'

let gagal = 0
const uji = (nama, ok) => {
  console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${nama}`)
  if (!ok) gagal++
}

uji('gabungDaftar', gabungDaftar(['a']) === 'a' && gabungDaftar(['a', 'b']) === 'a dan b' && gabungDaftar(['a', 'b', 'c']) === 'a, b, dan c')
uji('tanpa bukti sama sekali → string kosong', susun([], []) === '')
uji('level tidak sah diabaikan', susun([{ dplNama: 'Kolaborasi', level: 0, deskripsi: 'x' }], []) === '')

const d1 = susun(
  [
    { dplNama: 'Kolaborasi', level: 4, deskripsi: 'Aktif membagi tugas dalam kelompok.' },
    { dplNama: 'Kreativitas', level: 3, deskripsi: 'Merancang alat dari bahan bekas' },
    { dplNama: 'Penalaran Kritis', level: 2, deskripsi: 'Menjelaskan alasan hasil percobaan dengan bantuan guru' },
  ],
  [],
)
uji('setiap DPL disebut eksplisit', ['Kolaborasi', 'Kreativitas', 'Penalaran Kritis'].every((n) => d1.includes(n)))
uji('DPL level ≤ 2 masuk kalimat «masih perlu», bukan capaian', /masih perlu dikembangkan dalam Penalaran Kritis, terutama terkait menjelaskan alasan/.test(d1) && !/(berkembang|sangat berkembang)[^.]*Penalaran Kritis/.test(d1.split('Ananda masih perlu')[0]))
uji('verba mengikuti level (4 sangat, 3 sesuai harapan)', d1.includes('sangat berkembang dalam Kolaborasi') && d1.includes('berkembang sesuai harapan dalam Kreativitas'))
uji('bukti memakai huruf kecil awal dan tanpa titik ganda', d1.includes('terlihat dari aktif membagi tugas dalam kelompok,') && !d1.includes('..'))

const d2 = susun([{ dplNama: 'Kemandirian', level: 4, deskripsi: '' }], [])
uji('tanpa bukti teks: klausa tanpa «terlihat dari»', d2.startsWith('Ananda sangat berkembang dalam Kemandirian.') && !d2.includes('terlihat dari'))
uji('semua DPL baik, tanpa 7KAIH → kalimat umum «masih perlu»', d2.endsWith('Ananda masih perlu pendampingan dalam menjaga konsistensi kebiasaan sehari-hari di luar sekolah.'))

const d3 = susun([], [
  { label: 'Beribadah', level: 4 },
  { label: 'Berolahraga', level: 3 },
  { label: 'Gemar Belajar', level: 2 },
  { label: 'Tidur Cepat', level: 1 },
])
uji('7KAIH level ≥ 3 → sudah terbiasa', d3.includes('Ananda sudah terbiasa beribadah dan berolahraga.'))
uji('7KAIH: «masih perlu» memakai level terendah saja', d3.includes('Ananda masih perlu dibiasakan dalam tidur cepat.') && !d3.includes('gemar belajar'))
uji('7KAIH level 2 tanpa level 1 → ikut «masih perlu»', susun([], [{ label: 'Beribadah', level: 4 }, { label: 'Gemar Belajar', level: 2 }]).includes('dibiasakan dalam gemar belajar'))

const d4 = susun([{ dplNama: 'Kesehatan', level: 1, deskripsi: 'Belum rutin' }], [{ label: 'Beribadah', level: 3 }])
uji('DPL rendah + 7KAIH baik: ada kalimat capaian 7KAIH dan satu kalimat «masih perlu»', d4.includes('sudah terbiasa beribadah') && (d4.match(/masih perlu/g) || []).length === 1)
uji('dua DPL rendah: satu dipilih terperinci, yang lain tetap disebut', (() => {
  const t = susun([{ dplNama: 'A', level: 2, deskripsi: 'p' }, { dplNama: 'B', level: 1, deskripsi: 'q' }], [])
  return t.includes('dikembangkan dalam B, terutama terkait q') && t.includes('dikembangkan dalam A') && (t.match(/masih perlu/g) || []).length === 1
})())
uji('DPL sama di dua proyek: level terendah menentukan', (() => {
  const t = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'baik' }, { dplNama: 'Kolaborasi', level: 2, deskripsi: 'kurang' }], [])
  return t.includes('masih perlu dikembangkan dalam Kolaborasi, terutama terkait kurang') && !t.includes('sangat berkembang')
})())

uji('penghubung kustom dipakai bila diberikan; bawaan tetap «terlihat dari»', (() => {
  const a = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan kepedulian', penghubung: 'yaitu' }], [])
  const b = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan kepedulian' }], [])
  return a.includes('Kolaborasi, yaitu menunjukkan kepedulian') && b.includes('Kolaborasi, terlihat dari menunjukkan kepedulian')
})())

if (gagal) {
  console.log(`\n${gagal} uji GAGAL`)
  process.exit(1)
}
console.log('\nSemua uji deskripsi kokurikuler lolos.')
