// Uji penyusun draf deskripsi kokurikuler. Jalankan: node --experimental-strip-types scripts/cek-deskripsi-kokurikuler.mjs
import { gabungDaftar, namaDplKalimat, susunDraftDeskripsiKokurikuler as susun } from '../src/lib/deskripsiKokurikulerRumus.ts'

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
const [stem1, perlu1] = d1.split('\n\n')
uji('setiap DPL disebut eksplisit (huruf kecil di tengah kalimat)', ['kolaborasi', 'kreativitas', 'penalaran kritis'].every((n) => d1.includes(n)) && !/Kolaborasi|Kreativitas|Penalaran Kritis/.test(d1))
uji('DPL level 2 (predikat C) masuk paragraf capaian, bukan «masih perlu»', /mulai terlihat dalam penalaran kritis/.test(stem1) && !/masih perlu dikembangkan dalam penalaran kritis/.test(d1))
uji('tiga paragraf bila ada STEM + «masih perlu» (7KAIH kosong → dua paragraf: capaian + umum)', d1.split('\n\n').length === 2 && /^Ananda masih perlu pendampingan/.test(perlu1))
uji('ringkasan mengelompokkan level: sangat berkembang (4), sesuai harapan (3), mulai terlihat (2)', stem1.startsWith('Ananda sangat berkembang dalam kolaborasi, serta berkembang sesuai harapan dalam kreativitas, serta mulai terlihat dalam penalaran kritis.'))
uji('bukti frasa ketikan wali: «Pada X, hal ini terlihat dari …», huruf kecil awal, tanpa titik ganda', stem1.includes('Pada kolaborasi, hal ini terlihat dari aktif membagi tugas dalam kelompok.') && !d1.includes('..'))
uji('urutan rincian mengikuti level tertinggi dulu', stem1.indexOf('Pada kolaborasi') < stem1.indexOf('Pada kreativitas') && stem1.indexOf('Pada kreativitas') < stem1.indexOf('Pada penalaran kritis'))

const d2 = susun([{ dplNama: 'Kemandirian', level: 4, deskripsi: '' }], [])
uji('tanpa bukti teks: satu kalimat tanpa «terlihat dari»', d2.startsWith('Ananda sangat berkembang dalam kemandirian.') && !d2.includes('terlihat dari'))
uji('semua DPL baik, tanpa 7KAIH → kalimat umum «masih perlu» di paragraf sendiri', d2.endsWith('\n\nAnanda masih perlu pendampingan dalam menjaga konsistensi kebiasaan sehari-hari di luar sekolah.'))

const d2b = susun(
  [
    { dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan inisiatif untuk bekerja sama', penghubung: 'yaitu' },
    { dplNama: 'Kreativitas', level: 4, deskripsi: 'Menemukan beberapa solusi alternatif', penghubung: 'yaitu' },
  ],
  [],
)
uji('bukti kalimat alur («yaitu»): «Pada X, Ananda {kata kerja}.» — tanpa «yaitu» dan «terlihat dari»', d2b.startsWith('Ananda sangat berkembang dalam kolaborasi dan kreativitas. Pada kolaborasi, Ananda menunjukkan inisiatif untuk bekerja sama. Pada kreativitas, Ananda menemukan beberapa solusi alternatif.') && !d2b.includes('yaitu') && !d2b.includes('terlihat dari'))

const d3 = susun([], [
  { label: 'Beribadah', level: 4 },
  { label: 'Berolahraga', level: 3 },
  { label: 'Gemar Belajar', level: 2 },
  { label: 'Tidur Cepat', level: 1 },
])
uji('7KAIH level ≥ 3 → «Dalam kesehariannya, Ananda sudah terbiasa …»', d3.includes('Dalam kesehariannya, Ananda sudah terbiasa beribadah dan berolahraga.') && !d3.includes('7 Kebiasaan Anak Indonesia Hebat'))
uji('7KAIH: «masih perlu» memakai level terendah saja', d3.includes('Ananda masih perlu dibiasakan dalam tidur cepat.') && !d3.includes('gemar belajar'))
uji('7KAIH level 2 tanpa level 1 → ikut «masih perlu»', susun([], [{ label: 'Beribadah', level: 4 }, { label: 'Gemar Belajar', level: 2 }]).includes('dibiasakan dalam gemar belajar'))
uji('paragraf: STEM, 7KAIH, «masih perlu» dipisah baris kosong, tanpa baris kosong di awal/akhir', (() => {
  const t = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: '' }], [{ label: 'Beribadah', level: 3 }, { label: 'Tidur Cepat', level: 1 }])
  const p = t.split('\n\n')
  return p.length === 3 && p[0].startsWith('Ananda sangat berkembang') && p[1].startsWith('Dalam kesehariannya') && p[2].startsWith('Ananda masih perlu') && !t.startsWith('\n') && !t.endsWith('\n')
})())

const d4 = susun([{ dplNama: 'Kesehatan', level: 1, deskripsi: 'Belum rutin' }], [{ label: 'Beribadah', level: 3 }])
uji('DPL level 1 + 7KAIH baik: ada kalimat capaian 7KAIH dan satu kalimat «masih perlu»', d4.includes('sudah terbiasa beribadah') && (d4.match(/masih perlu/g) || []).length === 1)
uji('DPL level 2 (C) + level 1 (D): C di capaian, D di «masih perlu»', (() => {
  const t = susun([{ dplNama: 'A', level: 2, deskripsi: 'Mulai mencoba' }, { dplNama: 'B', level: 1, deskripsi: 'q' }], [])
  const [stem, perlu] = t.split('\n\n')
  return /mulai terlihat dalam a/.test(stem) && /dikembangkan dalam b, terutama terkait q/.test(perlu) && (t.match(/masih perlu/g) || []).length === 1
})())
uji('DPL sama di dua proyek level 4 dan 2: level puncak untuk verba, tetap di capaian', (() => {
  const t = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'baik' }, { dplNama: 'Kolaborasi', level: 2, deskripsi: 'kurang' }], [])
  return t.includes('sangat berkembang dalam kolaborasi') && !t.includes('masih perlu dikembangkan dalam kolaborasi')
})())

uji('satu DPL berkapaian: satu kalimat; «yaitu» bila diberikan, bawaan «terlihat dari»', (() => {
  const a = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan kepedulian', penghubung: 'yaitu' }], [])
  const b = susun([{ dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan kepedulian' }], [])
  return a.includes('dalam kolaborasi, yaitu menunjukkan kepedulian') && b.includes('dalam kolaborasi, terlihat dari menunjukkan kepedulian') && !a.includes('Pada kolaborasi')
})())

uji('namaDplKalimat: huruf kecil, «&» → «dan», nama diri tetap kapital', namaDplKalimat('Penalaran Kritis') === 'penalaran kritis' && namaDplKalimat('Keimanan & Ketakwaan') === 'keimanan dan ketakwaan' && namaDplKalimat('Keimanan dan Ketakwaan terhadap Tuhan YME') === 'keimanan dan ketakwaan terhadap Tuhan YME')

// Contoh dari wali kelas (2026-12-10): tiga DPL level 4 + tujuh kebiasaan baik.
const contoh = susun(
  [
    { dplNama: 'Penalaran Kritis', level: 4, deskripsi: 'Mengambil keputusan secara logis berdasarkan informasi yang relevan', penghubung: 'yaitu' },
    { dplNama: 'Kreativitas', level: 4, deskripsi: 'Menemukan beberapa solusi alternatif', penghubung: 'yaitu' },
    { dplNama: 'Kolaborasi', level: 4, deskripsi: 'Menunjukkan inisiatif untuk bekerja sama', penghubung: 'yaitu' },
  ],
  ['Bangun Pagi', 'Beribadah', 'Berolahraga', 'Makan Sehat dan Bergizi', 'Gemar Belajar', 'Bermasyarakat', 'Tidur Cepat'].map((label) => ({ label, level: 4 })),
)
uji('contoh wali: ringkasan, tiga rincian, 7KAIH, «masih perlu» umum — tiga paragraf', (() => {
  const p = contoh.split('\n\n')
  return (
    p.length === 3 &&
    p[0].startsWith('Ananda sangat berkembang dalam penalaran kritis, kreativitas, dan kolaborasi. Pada penalaran kritis, Ananda mengambil keputusan') &&
    p[1] === 'Dalam kesehariannya, Ananda sudah terbiasa bangun pagi, beribadah, berolahraga, makan sehat dan bergizi, gemar belajar, bermasyarakat, dan tidur cepat.' &&
    p[2].startsWith('Ananda masih perlu pendampingan')
  )
})())

uji('hanya predikat C (level 2): paragraf capaian «mulai terlihat», tanpa «masih perlu» DPL', (() => {
  const t = susun([{ dplNama: 'Kolaborasi', level: 2, deskripsi: 'Mulai menunjukkan kepedulian pada teman', penghubung: 'yaitu' }], [])
  return t.startsWith('Ananda mulai terlihat dalam kolaborasi, yaitu mulai menunjukkan kepedulian') && t.includes('masih perlu pendampingan')
})())

if (gagal) {
  console.log(`\n${gagal} uji GAGAL`)
  process.exit(1)
}
console.log('\nSemua uji deskripsi kokurikuler lolos.')
