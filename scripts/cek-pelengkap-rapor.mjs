// Uji rumus murni Pelengkap Rapor. Jalankan: node --experimental-strip-types scripts/cek-pelengkap-rapor.mjs
import {
  alamatLengkap,
  kotaTandaTangan,
  tanggalMasukSekolahEfektif,
  labelJenisKelamin,
  riwayatSiswa,
  semesterTahunDariTanggal,
  siswaPindahKeluar,
  tanggalIndonesia,
} from '../src/lib/pelengkapRaporRumus.ts'

let gagal = 0
const uji = (nama, ok) => {
  console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${nama}`)
  if (!ok) gagal++
}

uji('tanggalIndonesia 2026-12-07', tanggalIndonesia('2026-12-07') === '7 Desember 2026')
uji('tanggalIndonesia tidak valid → kosong', tanggalIndonesia('7/12/2026') === '' && tanggalIndonesia('') === '' && tanggalIndonesia('2026-13-01') === '')
uji('jenis kelamin L/P', labelJenisKelamin('L') === 'Laki-laki' && labelJenisKelamin('p') === 'Perempuan' && labelJenisKelamin('') === '')
uji(
  'alamat lengkap dari bagian terstruktur',
  alamatLengkap({ alamatSiswa: 'Jl. Mawar 3', rt: '006', rw: '005', kelurahan: 'Kukusan', kecamatan: 'Beji', kodePos: '16425' }) ===
    'Jl. Mawar 3, RT 006/RW 005, Kel. Kukusan, Kec. Beji, 16425',
)
uji('alamat hanya satu teks → apa adanya', alamatLengkap({ alamatSiswa: 'Jl. Melati 1 Depok' }) === 'Jl. Melati 1 Depok')
uji('alamat kosong → kosong', alamatLengkap({}) === '')
uji('semester dari tanggal: Agustus → Ganjil 2026/2027', JSON.stringify(semesterTahunDariTanggal('2026-08-03')) === JSON.stringify({ semester: 'Ganjil', tahunAjaran: '2026/2027' }))
uji('semester dari tanggal: Februari → Genap 2026/2027', JSON.stringify(semesterTahunDariTanggal('2027-02-10')) === JSON.stringify({ semester: 'Genap', tahunAjaran: '2026/2027' }))
uji('semester dari tanggal tidak valid → null', semesterTahunDariTanggal('x') === null)

uji('tanggal masuk sekolah: diatur admin dipakai', tanggalMasukSekolahEfektif({ tanggalMasukSekolah: '2026-07-20', tahunAjaran: '2026/2027' }) === '2026-07-20')
uji('tanggal masuk sekolah: kosong → 15 Juli tahun awal', tanggalMasukSekolahEfektif({ tanggalMasukSekolah: '', tahunAjaran: '2026/2027' }) === '2026-07-15' && tanggalMasukSekolahEfektif({ tahunAjaran: '2027/2028' }) === '2027-07-15')
uji('tanggal masuk sekolah: format rusak / tahun ajaran tak dikenal → kosong atau otomatis', tanggalMasukSekolahEfektif({ tanggalMasukSekolah: '15/07/2026', tahunAjaran: '2026/2027' }) === '2026-07-15' && tanggalMasukSekolahEfektif({ tahunAjaran: 'abc' }) === '')
uji('kota tanda tangan: Depok → Kota Depok', kotaTandaTangan('Depok') === 'Kota Depok')
uji('kota tanda tangan: sudah berawalan Kota / kosong', kotaTandaTangan('Kota Depok') === 'Kota Depok' && kotaTandaTangan('') === 'Kota Depok' && kotaTandaTangan(undefined) === 'Kota Depok')
uji('kota tanda tangan: Kabupaten tidak ditambah Kota', kotaTandaTangan('Kab. Bogor') === 'Kab. Bogor')

const p = (o) => ({ id: 'x', arah: 'keluar', status: 'disetujui', tanggal: '2026-09-01', alasan: '', kelas: '5A', siswaId: 's1', siswaNama: 'Ani', diajukanOleh: 'u', diajukanNama: 'W', ...o })
const daftar = [
  p({ id: 'a', tanggal: '2026-10-01' }),
  p({ id: 'b', arah: 'masuk', tanggal: '2026-07-20' }),
  p({ id: 'c', status: 'diajukan' }),
  p({ id: 'd', siswaId: 's2' }),
  p({ id: 'e', tanggal: '2026-09-01' }),
]
const r = riwayatSiswa(daftar, 's1')
uji('riwayat hanya yang disetujui dan siswa itu', r.keluar.length === 2 && r.masuk.length === 1)
uji('riwayat terurut tanggal terlama dulu', r.keluar[0].id === 'e' && r.keluar[1].id === 'a')

const keluar = siswaPindahKeluar(
  [p({ siswaId: 's9', siswaNama: 'Budi', snapshot: { id: 's9', nama: 'Budi Santoso', kelas: '5A', nis: '123' } }), p({ siswaId: 's1' })],
  new Set(['s1']),
)
uji('siswa pindah keluar: abaikan yang masih aktif, pakai cuplikan', keluar.length === 1 && keluar[0].nama === 'Budi Santoso' && keluar[0].sudahKeluar === true)

if (gagal) {
  console.log(`\n${gagal} uji GAGAL`)
  process.exit(1)
}
console.log('\nSemua uji Pelengkap Rapor lolos.')
