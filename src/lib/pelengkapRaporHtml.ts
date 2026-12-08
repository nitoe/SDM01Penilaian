import type { ConfigAkademik } from '../types/akademik'
import type { PengajuanMutasi } from '../types/mutasi'
import { cetakDokumenHtml } from './cetakIframe'
import { escapeHtml } from './raporHtml'
import {
  alamatLengkap,
  kotaTandaTangan,
  labelJenisKelamin,
  tanggalMasukSekolahEfektif,
  semesterTahunDariTanggal,
  tanggalIndonesia,
  type IdentitasRapor,
  type SiswaPelengkap,
} from './pelengkapRaporRumus'

/**
 * Dokumen pelengkap rapor (dipindahkan dari penilaian-v2 `kelengkapan-rapor.html`):
 * Cover Rapor, Identitas Peserta Didik (3 halaman: biodata, data sekolah, Petunjuk Penggunaan),
 * dan Keterangan Pindah Sekolah (2 halaman: keluar, masuk). Dicetak lewat iframe tersembunyi
 * (cetakDokumenHtml) seperti Rapor STS/SAS. Tidak ada nomor halaman berjalan; tiap dokumen tetap
 * dibatasi halamannya sendiri.
 */

export interface DataPelengkap {
  siswa: SiswaPelengkap
  identitas: IdentitasRapor
  config: ConfigAkademik
  keluar: PengajuanMutasi[]
  masuk: PengajuanMutasi[]
  /** URL absolut logo sekolah (mis. `${location.origin}/logo-sdm.png`). */
  logoUrl: string
}

const isi = (v: unknown): string => (v === null || v === undefined ? '' : escapeHtml(String(v).trim()))
const teksConfig = (config: ConfigAkademik, kunci: string): string => {
  const v = config[kunci]
  return typeof v === 'string' ? v : ''
}
const TITIK = '…………………'

function dokumen(judul: string, css: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(judul)}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{ size: A4; margin: 2cm; }
body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.6;color:#000;background:#fff}
${css}
</style>
</head>
<body>
${body}
</body>
</html>`
}

/* ---- 1. Cover Rapor ------------------------------------------------------ */

const CSS_COVER = `
@page{ size: A4; margin: 0; }
.cv-page{width:21cm;height:29.7cm;box-sizing:border-box;padding:2cm;display:flex;flex-direction:column;align-items:center;justify-content:center}
.cv-wrap{text-align:center}
.cv-title{font-size:22pt;font-weight:bold}
.cv-sub{font-size:22pt;font-weight:bold;margin-top:2pt}
.cv-nss{font-size:11pt;margin-top:6pt}
.cv-logo{width:260pt;margin:44pt auto;display:block}
.cv-box-label{font-size:11pt;margin-top:38pt}
.cv-box{border:1pt solid #000;padding:12pt;margin:7pt auto 0;width:340pt;min-height:20pt;font-size:15pt;font-weight:bold;text-align:center}`

export function htmlCover(d: DataPelengkap): string {
  const c = d.config
  const nss = teksConfig(c, 'nss')
  const npsn = c.npsn || ''
  const barisNomor = [nss ? `NSS : ${isi(nss)}` : '', npsn ? `NPSN: ${isi(npsn)}` : ''].filter(Boolean).join('  |  ')
  const nis = d.siswa.nis || d.siswa.id
  const body = `
<div class="cv-page"><div class="cv-wrap">
  <div class="cv-title">RAPOR</div>
  <div class="cv-sub">${(isi(c.namaSekolah) || 'SD MUHAMMADIYAH 01 KUKUSAN').toUpperCase()}</div>
  <div class="cv-nss">${barisNomor}</div>
  <img class="cv-logo" src="${escapeHtml(d.logoUrl)}" alt="">
  <div class="cv-box-label">Nama Peserta Didik</div>
  <div class="cv-box">${isi(d.siswa.nama)}</div>
  <div class="cv-box-label">NIS / NISN:</div>
  <div class="cv-box">${isi(nis)} / ${isi(d.siswa.nisn)}</div>
</div></div>`
  return dokumen(`Cover Rapor - ${d.siswa.nama}`, CSS_COVER, body)
}

/* ---- 2. Identitas Peserta Didik (3 halaman) ------------------------------- */

const CSS_IDENTITAS = `
@page{ size: A4; margin: 1.4cm 2cm; }
.id-page{page-break-after:always}
.id-page:last-child{page-break-after:auto}
.id-banner{background:#999;color:#fff;font-weight:bold;text-align:center;padding:8pt;font-size:12.5pt;text-transform:uppercase;margin-bottom:12pt}
.id-banner div{line-height:1.5}
.id-row{display:flex;font-size:10pt;line-height:1.45;margin-bottom:4.5pt}
.id-num{width:20pt;flex-shrink:0}
.id-label{width:190pt;flex-shrink:0}
.id-colon{width:10pt;flex-shrink:0}
.id-val{flex:1;border-bottom:.7pt dotted #999;min-height:13pt;padding-bottom:1pt}
.id-sub .id-label{width:190pt}
/* Blok bawah mengikuti kolom isian: tanda tangan mulai tepat di kolom isian (20pt nomor + 190pt label +
   10pt titik dua = 220pt). Foto 3x4 cm (85pt) dirapatkan ke tanda tangan: tepi kanan foto di 192pt, jarak ±28pt,
   supaya satu stempel sekolah dapat menutup sudut foto dan tanda tangan sekaligus. */
.id-bottom{display:flex;align-items:flex-start;margin-top:24pt}
.id-photo-col{width:220pt;flex-shrink:0;padding-left:107pt}
.id-photo{width:3cm;height:4cm;border:1pt solid #000;display:flex;align-items:center;justify-content:center;font-size:8.5pt;color:#555;text-align:center}
.id-ttd{flex:1;font-size:10.5pt;line-height:1.5}
.id-ttd-space{height:64pt}
.id-ttd-name{font-weight:bold;text-decoration:underline}
.id-ttd-nbm{font-weight:bold}
.ds-row{display:flex;font-size:10.5pt;margin-bottom:8pt}
.ds-label{width:130pt;flex-shrink:0}
.ds-colon{width:10pt;flex-shrink:0}
.ds-val{flex:1}
.ds-val a{color:#1a4fa0;text-decoration:underline}
.pt-p{font-size:10pt;line-height:1.5;margin-bottom:7pt;text-align:justify}
.pt-item{display:flex;font-size:10pt;line-height:1.5;margin-bottom:5pt;text-align:justify}
.pt-num{width:22pt;flex-shrink:0}
.pt-txt{flex:1}`

/**
 * Teks Petunjuk Penggunaan: disalin PERSIS dari dokumen sumber (identitas_rapor.pdf lewat v2), termasuk
 * cacat kecilnya: nomor 11 tidak ada (loncat 10 → 12) dan kalimat nomor 9 terpotong. Sengaja tidak
 * diperbaiki agar cetakan identik dengan format yang diberikan (ANTIREGRESI §Rapor.Pelengkap).
 */
export const PETUNJUK_PARAGRAF: string[] = [
  "Rapor merupakan ringkasan informasi capaian belajar dan perkembangan karakter peserta didik dalam kurun waktu tertentu. Dalam Kurikulum Merdeka, rapor memuat capaian peserta didik terhadap Capaian Pembelajaran (CP) melalui berbagai Tujuan Pembelajaran (TP), hasil asesmen formatif dan sumatif, serta capaian dalam projek penguatan karakter (misalnya Projek Penguatan Profil Pelajar Pancasila atau program sejenis yang ditetapkan satuan pendidikan).",
  "Rapor digunakan selama peserta didik mengikuti seluruh program pembelajaran di satuan pendidikan tersebut. Berikut petunjuk pengisian rapor dalam konteks Kurikulum Merdeka:",
]

/** Indeks 10 (nomor 11) sengaja null: nomor itu memang tidak ada di dokumen sumber. */
export const PETUNJUK_BUTIR: (string | null)[] = [
  "Diisi dengan data resmi satuan pendidikan: nama sekolah, NPSN, alamat lengkap, kecamatan, kabupaten/kota, provinsi, dan kontak sekolah sesuai kondisi aktual.",
  "Diisi lengkap meliputi: nama peserta didik, NISN, NIS, tempat dan tanggal lahir, jenis kelamin, agama, alamat, nama orang tua/wali, serta informasi lain yang dianggap perlu oleh satuan pendidikan.",
  "Rapor dilengkapi dengan pas foto peserta didik ukuran (3 x 4) cm berwarna.",
  "Deskripsi Perkembangan Karakter/Profil Lulusan: Diisi dengan deskripsi perkembangan karakter (misalnya sikap spiritual, sosial, serta dimensi-dimensi karakter yang diadopsi sekolah, seperti Profil Pelajar Pancasila atau 8 Dimensi Profil Lulusan.",
  "Capaian belajar setiap mata pelajaran ditulis berdasarkan hasil analisis berbagai asesmen terhadap Tujuan Pembelajaran (TP) yang diajarkan pada semester tersebut.",
  "Laporan Kegiatan Projek Penguatan Karakter: Diisi dengan informasi tentang projek penguatan karakter yang diikuti peserta didik (misalnya Projek Penguatan Profil Pelajar Pancasila atau program penguatan profil lulusan lain yang digunakan di sekolah).",
  "Saran-Saran/ Catatan Guru: Berisi apresiasi, umpan balik perbaikan, dan harapan ke depan yang ditulis secara singkat, jelas, dan tetap positif.",
  "Ketidakhadiran ditulis dengan data akumulasi ketidakhadiran peserta didik karena sakit, izin, atau tanpa keterangan selama satu semester.",
  "Tanggapan orangtua/wali adalah tanggapan atas pencapaian hasil belajar peserta",
  "Keterangan pindah keluar sekolah diisi dengan alasan kepindahan. Sedangkan pindah masuk diisi dengan sekolah asal.",
  null,
  "Satuan pendidikan menetapkan Kriteria Ketercapaian Tujuan Pembelajaran (KKTP) berisi ringkasan kriteria capaian (misalnya batas nilai dan deskripsi singkat untuk setiap predikat), sesuai dokumen KKTP sekolah.",
  "Nilai diisi dengan nilai pencapaian kompetensi belajar peserta didik.",
  "Predikat untuk aspek sikap diisi dengan Sangat Baik, Baik, Cukup, atau Kurang.",
  "Diisi dengan uraian singkat dan jelas mengenai capaian kompetensi peserta didik pada setiap mata pelajaran sesuai CP dan TP yang dipelajari pada semester tersebut.",
]

export function htmlIdentitas(d: DataPelengkap): string {
  const idn = d.identitas
  const c = d.config
  const baris = (no: number | string, label: string, val: string) =>
    `<div class="id-row"><span class="id-num">${no ? `${no}.` : ''}</span><span class="id-label">${label}</span><span class="id-colon">:</span><span class="id-val">${isi(val)}</span></div>`
  const barisHeader = (no: number, label: string) =>
    `<div class="id-row"><span class="id-num">${no}.</span><span class="id-label" style="font-weight:normal">${label}</span></div>`
  const barisSub = (label: string, val: string) =>
    `<div class="id-row id-sub"><span class="id-num"></span><span class="id-label">${label}</span><span class="id-colon">:</span><span class="id-val">${isi(val)}</span></div>`

  const nis = d.siswa.nis || d.siswa.id
  const tempatTanggal = [d.siswa.tempatLahir || '', tanggalIndonesia(d.siswa.tanggalLahir)].filter(Boolean).join(', ')
  const kota = kotaTandaTangan(c.kotaRapor)
  // Tanggal pengesahan = hari pertama masuk sekolah (diatur admin di Data Sekolah, bawaan otomatis 15 Juli
  // tahun ajaran), BUKAN titi mangsa rapor.
  const tglTtd = tanggalIndonesia(tanggalMasukSekolahEfektif(c)) || TITIK

  const halaman1 = `
<div class="id-page">
  <div class="id-banner">Keterangan Tentang Diri Peserta Didik</div>
  ${baris(1, 'Nama Peserta Didik (Lengkap)', d.siswa.nama)}
  ${baris(2, 'Nomor Induk / NISN', nis + (d.siswa.nisn ? ` / ${d.siswa.nisn}` : ''))}
  ${baris(3, 'Tempat, Tanggal Lahir', tempatTanggal)}
  ${baris(4, 'Jenis Kelamin', labelJenisKelamin(idn.jenisKelamin))}
  ${baris(5, 'Agama', idn.agama || 'Islam')}
  ${baris(6, 'Status dalam Keluarga', idn.statusDalamKeluarga || '')}
  ${baris(7, 'Anak ke', idn.anakKe || '')}
  ${baris(8, 'Alamat Peserta Didik', alamatLengkap(idn))}
  ${baris(9, 'Nomor Telepon Rumah', idn.teleponRumah || '')}
  ${baris(10, 'Sekolah Asal', idn.sekolahAsal || '')}
  ${barisHeader(11, 'Diterima di sekolah ini')}
  ${barisSub('Di kelas', idn.diterimaDiKelas || '')}
  ${barisSub('Pada tanggal', tanggalIndonesia(idn.diterimaTanggal))}
  ${barisHeader(12, 'Nama Orangtua')}
  ${barisSub('a. Ayah', idn.namaAyah || '')}
  ${barisSub('b. Ibu', idn.namaIbu || '')}
  ${baris(13, 'Alamat Orang Tua', idn.alamatOrangTua || '')}
  ${barisHeader(14, 'Pekerjaan Orangtua')}
  ${barisSub('a. Ayah', idn.pekerjaanAyah || '')}
  ${barisSub('b. Ibu', idn.pekerjaanIbu || '')}
  ${baris(15, 'Nama Wali Siswa', idn.namaWali || '')}
  ${baris(16, 'Alamat Wali Peserta Didik', idn.alamatWali || '')}
  ${barisSub('Nomor Telepon Rumah', idn.teleponWali || '')}
  ${baris(17, 'Pekerjaan Wali Peserta Didik', idn.pekerjaanWali || '')}
  <div class="id-bottom">
    <div class="id-photo-col"><div class="id-photo">Pas Foto<br>3 x 4 cm</div></div>
    <div class="id-ttd">
      ${isi(kota)}, ${tglTtd}<br>Kepala Sekolah,
      <div class="id-ttd-space"></div>
      <span class="id-ttd-name">${isi(c.namaKepsek) || TITIK}</span><br>
      <span class="id-ttd-nbm">${c.nbmKepsek ? `NBM. ${isi(c.nbmKepsek)}` : 'NBM. ' + TITIK}</span>
    </div>
  </div>
</div>`

  const ds = (label: string, val: string, tautan = false) =>
    `<div class="ds-row"><span class="ds-label">${label}</span><span class="ds-colon">:</span><span class="ds-val">${
      tautan && val ? `<a href="${isi(val)}">${isi(val)}</a>` : isi(val)
    }</span></div>`
  const halaman2 = `
<div class="id-page">
  <div class="id-banner"><div>RAPOR</div><div>SEKOLAH DASAR</div><div>( SD )</div></div>
  ${ds('Nama Sekolah', c.namaSekolah || 'SD Muhammadiyah 01 Kukusan')}
  ${ds('NPSN', c.npsn || '')}
  ${ds('Alamat Sekolah', c.alamatSekolah || '')}
  ${ds('No. Telpon', c.telpSekolah || '')}
  ${ds('Kode Pos', teksConfig(c, 'kodePos'))}
  ${ds('Kelurahan/Desa', teksConfig(c, 'kelurahan'))}
  ${ds('Kecamatan', teksConfig(c, 'kecamatan'))}
  ${ds('Kota / Kabupaten', teksConfig(c, 'kotaSekolah'))}
  ${ds('Provinsi', teksConfig(c, 'provinsi'))}
  ${ds('Website', teksConfig(c, 'website'), true)}
  ${ds('E-mail', teksConfig(c, 'email'), true)}
</div>`

  const halaman3 = `
<div class="id-page">
  <div class="id-banner">Petunjuk Penggunaan</div>
  ${PETUNJUK_PARAGRAF.map((t) => `<div class="pt-p">${escapeHtml(t)}</div>`).join('\n  ')}
  ${PETUNJUK_BUTIR.map((t, i) =>
    t ? `<div class="pt-item"><span class="pt-num">${i + 1}.</span><span class="pt-txt">${escapeHtml(t)}</span></div>` : '',
  ).join('')}
</div>`

  return dokumen(`Identitas Peserta Didik - ${d.siswa.nama}`, CSS_IDENTITAS, halaman1 + halaman2 + halaman3)
}

/* ---- 3. Keterangan Pindah Sekolah (2 halaman) ------------------------------ */

const CSS_PINDAH = `
.kp-page{page-break-after:always}
.kp-page:last-child{page-break-after:auto}
.kp-title{text-align:center;font-size:13pt;font-weight:bold;margin-bottom:12pt;text-transform:uppercase}
.kp-nama{font-size:11pt;margin-bottom:14pt;display:flex;align-items:flex-end}
.kp-nama .lbl{white-space:nowrap;margin-right:6pt}
.kp-nama b{margin-right:6pt}
.kp-nama .dot{flex:1;border-bottom:.7pt dotted #000;margin-bottom:2pt}
table{width:100%;border-collapse:collapse;font-size:9.5pt}
th{border:1pt solid #000;padding:6pt;font-weight:normal;text-align:center;vertical-align:middle}
td{border:1pt solid #000;padding:6pt;vertical-align:top;height:110pt}
.kp-ttd-cell{font-size:9pt;line-height:2.1}
.kp-dot{display:inline-block;border-bottom:.7pt dotted #000;width:130pt}
.kp-no-cell{width:22pt;text-align:center;vertical-align:top;padding-top:8pt}
.kp-info-row{display:flex;font-size:9.5pt;margin-bottom:4pt}
.kp-info-label{width:110pt;flex-shrink:0}
.kp-info-colon{width:8pt;flex-shrink:0}
.kp-info-val{flex:1;border-bottom:.7pt dotted #000;min-height:11pt}`

/** Jumlah slot per halaman sama dengan form asli (3). Riwayat lebih dari 3 memakai slot terakhir yang tersedia: 3 terbaru. */
const SLOT = 3

const ambilSlot = (daftar: PengajuanMutasi[]): (PengajuanMutasi | null)[] => {
  const terbaru = daftar.length > SLOT ? daftar.slice(daftar.length - SLOT) : daftar
  return Array.from({ length: SLOT }, (_, i) => terbaru[i] ?? null)
}

export function htmlPindah(d: DataPelengkap): string {
  const nama = `<div class="kp-nama"><span class="lbl">Nama Peserta Didik:</span><b>${isi(d.siswa.nama)}</b><span class="dot"></span></div>`
  const judul = '<div class="kp-title">Keterangan Pindah Sekolah</div>'

  const barisKeluar = ambilSlot(d.keluar)
    .map(
      (m) => `
      <tr>
        <td>${m ? isi(tanggalIndonesia(m.tanggal)) : ''}</td>
        <td>${m ? isi(m.kelas) : ''}</td>
        <td>${m ? isi([m.alasan, m.sekolahTerkait ? `Pindah ke: ${m.sekolahTerkait}` : ''].filter(Boolean).join(' — ')) : ''}</td>
        <td class="kp-ttd-cell">
          <span class="kp-dot"></span><br>Kepala Sekolah<br><br>
          <span class="kp-dot"></span><br>NIP.<br><br>
          Orang Tua / Wali<br><br>
          <span class="kp-dot"></span>
        </td>
      </tr>`,
    )
    .join('')
  const halamanKeluar = `
<div class="kp-page">
  ${judul}
  ${nama}
  <table>
    <tr><th colspan="4" style="background:#ccc"><b>KELUAR</b></th></tr>
    <tr>
      <th style="width:70pt">Tanggal</th>
      <th style="width:90pt">Kelas yang<br>ditinggalkan</th>
      <th>Sebab-sebab Keluar atau<br>Atas Permintaan (Tertulis)</th>
      <th style="width:150pt">Tanda Tangan Kepala Sekolah<br>dan Stempel Sekolah Serta<br>Tanda Tangan Orang Tua/Wali</th>
    </tr>
    ${barisKeluar}
  </table>
</div>`

  const info = (label: string, val: string) =>
    `<div class="kp-info-row"><span class="kp-info-label">${label}</span><span class="kp-info-colon">:</span><span class="kp-info-val">${isi(val)}</span></div>`
  const nis = d.siswa.nis || d.siswa.id
  const barisMasuk = ambilSlot(d.masuk)
    .map((m) => {
      const st = m ? semesterTahunDariTanggal(m.tanggal) : null
      return `
      <tr>
        <td class="kp-no-cell">1.<br>2.<br>3.<br>4.</td>
        <td>
          ${info('Nama Siswa', m ? d.siswa.nama : '')}
          ${info('NIS / NISN', m ? nis + (d.siswa.nisn ? ` / ${d.siswa.nisn}` : '') : '')}
          ${info('Nama Sekolah Asal', m ? m.sekolahTerkait || '(Pertama sekolah)' : '')}
          ${info('Masuk di Sekolah ini', '')}
          <div style="padding-left:14pt">
            ${info('a. Tanggal', m ? tanggalIndonesia(m.tanggal) : '')}
            ${info('b. Di Kelas', m ? m.kelas : '')}
            ${info('c. Semester', st ? st.semester : '')}
            ${info('d. Tahun Pelajaran', st ? st.tahunAjaran : '')}
          </div>
        </td>
        <td class="kp-ttd-cell" style="width:150pt">
          <span class="kp-dot"></span><br>Kepala Sekolah<br><br>
          <span class="kp-dot"></span><br>NIP.
        </td>
      </tr>`
    })
    .join('')
  const halamanMasuk = `
<div class="kp-page">
  ${judul}
  ${nama}
  <table>
    <tr><th style="width:24pt;background:#ccc">No.</th><th colspan="2" style="background:#ccc"><b>MASUK</b></th></tr>
    ${barisMasuk}
  </table>
</div>`

  return dokumen(`Keterangan Pindah Sekolah - ${d.siswa.nama}`, CSS_PINDAH, halamanKeluar + halamanMasuk)
}

/* ---- Pemicu cetak ---------------------------------------------------------- */

export const cetakCover = (d: DataPelengkap) => cetakDokumenHtml(htmlCover(d), `Cover Rapor - ${d.siswa.nama}`)
export const cetakIdentitas = (d: DataPelengkap) =>
  cetakDokumenHtml(htmlIdentitas(d), `Identitas Peserta Didik - ${d.siswa.nama}`)
export const cetakPindah = (d: DataPelengkap) =>
  cetakDokumenHtml(htmlPindah(d), `Keterangan Pindah Sekolah - ${d.siswa.nama}`)
