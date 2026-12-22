/**
 * Cover map rapor (sisipan map transparan).
 * Area tengah: logo sekolah + nama sekolah (besar, rata tengah) agar halaman tidak kosong.
 * Tepi kanan: nama peserta didik vertikal + garis — mudah dicari saat map ditumpuk.
 * Tidak menampilkan nilai. Satu halaman A4 per siswa; cetak batch satu kelas = banyak halaman.
 */
import { cetakDokumenHtml } from './cetakIframe'
import { escapeHtml } from './raporHtml'

export interface DataCoverMapRapor {
  namaSekolah: string
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  /** Nama siswa (sudah diurutkan pemanggil bila perlu). */
  namaSiswa: string[]
  /** URL absolut logo (mis. `${location.origin}/logo-sdm.png`). */
  logoUrl: string
}

const labelSemester = (s: '1' | '2') => (s === '2' ? 'II' : 'I')

/**
 * Ukuran font nama (pt) menyesuaikan panjang teks agar muat di tinggi area tepi (~250 mm).
 * Nama pendek → besar; nama sangat panjang → diperkecil.
 */
function fontNamaPt(nama: string): number {
  const len = nama.trim().length
  if (len <= 12) return 36
  if (len <= 18) return 30
  if (len <= 24) return 26
  if (len <= 32) return 22
  if (len <= 40) return 18
  return 15
}

function halamanSiswa(
  nama: string,
  meta: {
    kelas: string
    tahunAjaran: string
    semester: '1' | '2'
    namaSekolah: string
    logoUrl: string
  },
): string {
  const n = (nama || '—').trim()
  const pt = fontNamaPt(n)
  const sekolah = (meta.namaSekolah || 'SD Muhammadiyah 01 Kukusan').trim()
  const kelasLabel = `Kelas ${meta.kelas}`
  const periodeLabel = `${meta.tahunAjaran} · Sem ${labelSemester(meta.semester)}`
  const logo = meta.logoUrl
    ? `<img class="brand-logo" src="${escapeHtml(meta.logoUrl)}" alt="" />`
    : ''
  return `
<section class="page">
  <div class="brand">
    ${logo}
    <div class="brand-nama">${escapeHtml(sekolah)}</div>
  </div>
  <div class="spine">
    <div class="spine-line" aria-hidden="true"></div>
    <div class="spine-text">
      <div class="spine-nama" style="font-size:${pt}pt">${escapeHtml(n)}</div>
      <div class="spine-meta">
        <span class="spine-kelas">${escapeHtml(kelasLabel)}</span>
        <span class="spine-periode">${escapeHtml(periodeLabel)}</span>
      </div>
    </div>
  </div>
</section>`
}

function htmlCoverMap(d: DataCoverMapRapor): string {
  const daftar = d.namaSiswa.length > 0 ? d.namaSiswa : ['—']
  const pages = daftar
    .map((nama) =>
      halamanSiswa(nama, {
        kelas: d.kelas,
        tahunAjaran: d.tahunAjaran,
        semester: d.semester,
        namaSekolah: d.namaSekolah,
        logoUrl: d.logoUrl,
      }),
    )
    .join('\n')

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(`Cover Map Rapor - Kelas ${d.kelas}`)}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{ size: A4 portrait; margin: 0; }
html,body{margin:0;padding:0;background:#fff;color:#000;
  font-family:Arial,Helvetica,sans-serif}
.page{
  width:210mm;height:297mm;
  position:relative;
  page-break-after:always;
  break-after:page;
  overflow:hidden;
  background:#fff;
}
.page:last-child{page-break-after:auto;break-after:auto}

/* Area tengah kiri–tengah: logo + nama sekolah (tidak menimpa tepi nama) */
.brand{
  position:absolute;
  top:0;left:0;
  width:calc(100% - 32mm);
  height:100%;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:14mm;
  padding:20mm 12mm;
  text-align:center;
}
.brand-logo{
  width:55mm;
  height:auto;
  max-height:70mm;
  object-fit:contain;
  display:block;
}
.brand-nama{
  font-size:22pt;
  font-weight:700;
  letter-spacing:0.04em;
  line-height:1.25;
  text-transform:uppercase;
  color:#000;
  max-width:140mm;
}

/* Tepi kanan: nama vertikal — terbaca saat map ditumpuk */
.spine{
  position:absolute;
  top:0;right:0;
  width:28mm;height:100%;
  display:flex;
  flex-direction:row;
  align-items:stretch;
  justify-content:flex-end;
  padding:18mm 7mm 18mm 0;
}
.spine-line{
  width:0;
  border-left:1.6pt solid #000;
  margin-right:5mm;
  align-self:stretch;
}
.spine-text{
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  height:100%;
  writing-mode:vertical-rl;
  transform:rotate(180deg);
  text-orientation:mixed;
}
.spine-nama{
  font-weight:700;
  letter-spacing:0.02em;
  line-height:1.15;
  white-space:nowrap;
  color:#000;
}
.spine-meta{
  margin-top:10mm;
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:3mm;
  font-size:9pt;
  font-weight:600;
  letter-spacing:0.04em;
  color:#222;
  white-space:nowrap;
}
.spine-kelas{font-size:10pt}
.spine-periode{font-size:8.5pt;font-weight:500;color:#333}
@media print{
  html,body{margin:0}
  .page{width:210mm;height:297mm}
}
</style>
</head>
<body>
${pages}
</body>
</html>`
}

export function cetakCoverMapRapor(d: DataCoverMapRapor): void {
  const n = d.namaSiswa.length
  const judul =
    n <= 1
      ? `Cover Map Rapor - ${d.namaSiswa[0] || d.kelas}`
      : `Cover Map Rapor - Kelas ${d.kelas} (${n} siswa)`
  cetakDokumenHtml(htmlCoverMap(d), judul)
}
