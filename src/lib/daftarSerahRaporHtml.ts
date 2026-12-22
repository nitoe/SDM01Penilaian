/**
 * Cetak daftar pengambilan & pengembalian rapor (kelas).
 * Hanya kolom nama peserta didik yang terisi; tanggal, nama orang tua/wali, dan paraf kosong
 * untuk diisi tangan saat serah terima. Dirancang muat satu lembar A4 tanpa TTD guru/kepsek.
 *
 * Tinggi baris diskalakan otomatis menurut jumlah siswa: cukup lega untuk paraf saat kelas
 * kecil/sedang, diperketat saat roster besar agar tetap satu halaman.
 */
import { cetakDokumenHtml } from './cetakIframe'
import { escapeHtml } from './raporHtml'

export interface DataDaftarSerahRapor {
  namaSekolah: string
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  /** Nama siswa kelas (sudah diurutkan pemanggil bila perlu). */
  namaSiswa: string[]
}

type JenisSerah = 'pengambilan' | 'pengembalian'

const labelSemester = (s: '1' | '2') => (s === '2' ? 'II (Genap)' : 'I (Ganjil)')

/**
 * Tinggi baris data (mm) agar tabel + header + catatan muat di area cetak A4 (~277 mm
 * setelah margin 1 cm). Target: baris lega untuk paraf (≥ ~9 mm) bila memungkinkan;
 * diperketat bertahap untuk kelas besar.
 */
function ukurBaris(jumlahSiswa: number): { tinggiMm: number; fontPt: number; paddingPt: number } {
  const n = Math.max(jumlahSiswa, 1)
  // Cadangan: header ~20 mm, thead ~8 mm, catatan ~10 mm, sisa ~239 mm untuk baris data.
  const sisaMm = 239
  const ideal = sisaMm / n
  // Batas nyaman paraf ~10–11 mm; minimum ~6.8 mm agar 35 siswa masih 1 halaman.
  const tinggiMm = Math.min(11.5, Math.max(6.8, ideal))
  const fontPt = tinggiMm >= 9.5 ? 9.5 : tinggiMm >= 8 ? 9 : 8.5
  const paddingPt = tinggiMm >= 10 ? 4 : tinggiMm >= 8.5 ? 3 : 2
  return { tinggiMm, fontPt, paddingPt }
}

function dokumen(judul: string, cssExtra: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(judul)}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{ size: A4 portrait; margin: 1cm 1.1cm; }
body{font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;line-height:1.25;color:#000;background:#fff}
.hdr{text-align:center;margin-bottom:5pt}
.hdr .sekolah{font-size:11pt;font-weight:bold;letter-spacing:.02em;text-transform:uppercase}
.hdr .judul{font-size:12pt;font-weight:bold;margin-top:2pt;text-transform:uppercase}
.hdr .meta{font-size:9.5pt;margin-top:2pt}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:3pt}
th,td{border:0.7pt solid #000;vertical-align:middle}
th{font-size:8.5pt;font-weight:bold;background:#f3f3f3;text-align:center;padding:3pt 4pt;height:8mm}
td.no{text-align:center;width:6%}
td.nama{width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
td.tgl{width:16%}
td.ortu{width:28%}
td.paraf{width:12%}
th.no{width:6%}
th.nama{width:38%}
th.tgl{width:16%}
th.ortu{width:28%}
th.paraf{width:12%}
.catatan{margin-top:5pt;font-size:8pt;color:#333}
${cssExtra}
@media print{
  body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  thead{display:table-header-group}
}
</style>
</head>
<body>
${body}
</body>
</html>`
}

function barisTabel(namaSiswa: string[]): string {
  if (namaSiswa.length === 0) {
    return `<tr><td class="no">—</td><td class="nama">Belum ada siswa aktif di kelas ini</td><td class="tgl"></td><td class="ortu"></td><td class="paraf"></td></tr>`
  }
  return namaSiswa
    .map((nama, i) => {
      const n = escapeHtml(nama || '—')
      return `<tr>
  <td class="no">${i + 1}</td>
  <td class="nama">${n}</td>
  <td class="tgl">&nbsp;</td>
  <td class="ortu">&nbsp;</td>
  <td class="paraf">&nbsp;</td>
</tr>`
    })
    .join('\n')
}

function htmlSerah(d: DataDaftarSerahRapor, jenis: JenisSerah): string {
  const judulUtama =
    jenis === 'pengambilan' ? 'Daftar Pengambilan Rapor' : 'Daftar Pengembalian Rapor'
  const labelOrtu =
    jenis === 'pengambilan'
      ? 'Nama Orang Tua/Wali yang Mengambil'
      : 'Nama Orang Tua/Wali yang Mengembalikan'
  const sekolah = (d.namaSekolah || 'SD Muhammadiyah 01 Kukusan').trim()
  const sem = labelSemester(d.semester)
  const n = d.namaSiswa.length
  const { tinggiMm, fontPt, paddingPt } = ukurBaris(n)
  const cssExtra = `
tbody tr{height:${tinggiMm.toFixed(2)}mm}
tbody td{height:${tinggiMm.toFixed(2)}mm;font-size:${fontPt}pt;padding:${paddingPt}pt 4pt}
`
  const body = `
<div class="hdr">
  <div class="sekolah">${escapeHtml(sekolah)}</div>
  <div class="judul">${escapeHtml(judulUtama)}</div>
  <div class="meta">Kelas ${escapeHtml(d.kelas)} · Tahun Ajaran ${escapeHtml(d.tahunAjaran)} · Semester ${escapeHtml(sem)}</div>
</div>
<table>
  <thead>
    <tr>
      <th class="no">No</th>
      <th class="nama">Nama Peserta Didik</th>
      <th class="tgl">Tanggal</th>
      <th class="ortu">${escapeHtml(labelOrtu)}</th>
      <th class="paraf">Paraf</th>
    </tr>
  </thead>
  <tbody>
${barisTabel(d.namaSiswa)}
  </tbody>
</table>
<p class="catatan">Kolom tanggal, nama orang tua/wali, dan paraf diisi tangan saat serah terima. Hanya nama peserta didik yang dicetak otomatis.</p>`
  return dokumen(`${judulUtama} - Kelas ${d.kelas}`, cssExtra, body)
}

export function htmlPengambilanRapor(d: DataDaftarSerahRapor): string {
  return htmlSerah(d, 'pengambilan')
}

export function htmlPengembalianRapor(d: DataDaftarSerahRapor): string {
  return htmlSerah(d, 'pengembalian')
}

export function cetakPengambilanRapor(d: DataDaftarSerahRapor): void {
  cetakDokumenHtml(
    htmlPengambilanRapor(d),
    `Daftar Pengambilan Rapor - Kelas ${d.kelas}`,
  )
}

export function cetakPengembalianRapor(d: DataDaftarSerahRapor): void {
  cetakDokumenHtml(
    htmlPengembalianRapor(d),
    `Daftar Pengembalian Rapor - Kelas ${d.kelas}`,
  )
}
