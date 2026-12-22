/**
 * Cetak daftar pengambilan & pengembalian rapor (kelas).
 * Hanya kolom nama peserta didik yang terisi; tanggal, nama orang tua/wali, dan paraf kosong
 * untuk diisi tangan saat serah terima. Dirancang muat satu lembar A4 tanpa TTD guru/kepsek.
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

function dokumen(judul: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(judul)}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{ size: A4 portrait; margin: 1cm 1.1cm; }
body{font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;line-height:1.25;color:#000;background:#fff}
.hdr{text-align:center;margin-bottom:6pt}
.hdr .sekolah{font-size:11pt;font-weight:bold;letter-spacing:.02em;text-transform:uppercase}
.hdr .judul{font-size:12pt;font-weight:bold;margin-top:2pt;text-transform:uppercase}
.hdr .meta{font-size:9.5pt;margin-top:2pt}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:4pt}
th,td{border:0.7pt solid #000;padding:2.5pt 4pt;vertical-align:middle}
th{font-size:8.5pt;font-weight:bold;background:#f3f3f3;text-align:center}
td{font-size:9pt}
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
.catatan{margin-top:6pt;font-size:8pt;color:#333}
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
    return `<tr><td class="no">—</td><td class="nama" colspan="1">Belum ada siswa aktif di kelas ini</td><td class="tgl"></td><td class="ortu"></td><td class="paraf"></td></tr>`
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
  return dokumen(`${judulUtama} - Kelas ${d.kelas}`, body)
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
