/**
 * Template, ekspor, dan impor Excel untuk skor proyek STEM (siswa × aspek rubrik, skor 0–100).
 * Bagian penyusun baris dan pembaca baris murni (tanpa Firebase) agar bisa diuji di Node:
 * `npx tsx scripts/cek-proyek-stem-transfer.mts`. Pembuatan/pembacaan berkas memakai `xlsx` (dimuat saat dipakai).
 *
 * Lembar «Nilai»: baris 1 = judul kolom («Nama siswa», «NIS», nama setiap aspek, lalu pada ekspor «Rata-rata» dan
 * «Predikat»). Saat impor, kolom dicocokkan lewat NAMA ASPEK dan siswa lewat NIS (bila ada) atau nama, jadi urutan
 * baris boleh berubah; kolom lain (Rata-rata, Predikat, catatan) diabaikan.
 */
import { normNama } from './proyekStemTransfer'
import { STEM_NILAI_RANGE } from '../types/kokurikuler'

export interface AspekNilai {
  id: string
  nama: string
  deskripsiRentang: string[]
}

export interface SiswaNilai {
  id: string
  nama: string
  nis?: string
}

export type SkorSiswa = Record<string, Record<string, number | null | undefined>>

export interface OpsiExcelNilai {
  judul: string
  kelas: string
  periodeLabel: string
  aspek: AspekNilai[]
  siswa: SiswaNilai[]
  mode: 'template' | 'ekspor'
  /** Hanya untuk ekspor. */
  skor?: SkorSiswa
  rata?: (siswaId: string) => number | null
  predikat?: (nilai: number | null) => string | null
}

export const JUDUL_KOLOM_NAMA = 'Nama siswa'
export const JUDUL_KOLOM_NIS = 'NIS'
export const LEMBAR_NILAI = 'Nilai'

type Sel = string | number | null
export interface LembarData {
  nama: string
  baris: Sel[][]
  lebar: number[]
}

/** Susun isi tiap lembar (murni). */
export function susunLembarNilai(o: OpsiExcelNilai): LembarData[] {
  const ekspor = o.mode === 'ekspor'
  const kepala: Sel[] = [JUDUL_KOLOM_NAMA, JUDUL_KOLOM_NIS, ...o.aspek.map((a) => a.nama)]
  if (ekspor) kepala.push('Rata-rata', 'Predikat')
  const nilai: Sel[][] = [kepala]
  for (const s of o.siswa) {
    const baris: Sel[] = [s.nama, s.nis || '']
    for (const a of o.aspek) {
      const v = ekspor ? o.skor?.[s.id]?.[a.id] : null
      baris.push(typeof v === 'number' ? v : null)
    }
    if (ekspor) {
      const r = o.rata ? o.rata(s.id) : null
      baris.push(r == null ? null : Math.round(r * 100) / 100, (o.predikat && o.predikat(r)) || null)
    }
    nilai.push(baris)
  }

  const rubrik: Sel[][] = [
    ['Aspek', ...STEM_NILAI_RANGE.map((r) => `${r.label} (${r.min}–${r.maks})`)],
    ...o.aspek.map((a) => [a.nama, a.deskripsiRentang[0] || '', a.deskripsiRentang[1] || '', a.deskripsiRentang[2] || '', a.deskripsiRentang[3] || '']),
  ]

  const petunjuk: Sel[][] = [
    [ekspor ? 'Ekspor nilai proyek STEM' : 'Template nilai proyek STEM'],
    [`Proyek: ${o.judul}`],
    [`Kelas ${o.kelas} · ${o.periodeLabel}`],
    [],
    ['1. Isi skor 0–100 (angka) pada lembar «Nilai», satu kolom per aspek rubrik. Lembar «Rubrik» memuat arti tiap rentang.'],
    ['2. Jangan mengubah judul kolom (nama aspek). Siswa dicocokkan lewat NIS atau nama; urutan baris boleh berubah.'],
    ['3. Sel kosong dilewati (nilai yang sudah ada di aplikasi tidak dihapus). Desimal dibulatkan ke bilangan bulat.'],
    ['4. Kolom Rata-rata dan Predikat (bila ada) hanya informasi dan diabaikan saat impor.'],
    [
      'Impor: buka proyek → halaman «Isi nilai» → tombol «Berkas» → «Impor dari file». Nilai hanya mengisi layar; tekan «Simpan nilai» untuk menyimpan. ' +
        'Alternatif: salin blok angka lalu tempel (Ctrl+V) di sel pertama aspek pada tabel.',
    ],
  ]

  return [
    { nama: LEMBAR_NILAI, baris: nilai, lebar: [30, 14, ...o.aspek.map(() => 22), ...(ekspor ? [12, 10] : [])] },
    { nama: 'Rubrik', baris: rubrik, lebar: [30, 45, 45, 45, 45] },
    { nama: 'Petunjuk', baris: petunjuk, lebar: [110] },
  ]
}

export function namaFileNilai(jenis: 'template' | 'ekspor', judul: string, kelas: string, tanggal = new Date()): string {
  const slug = (s: string, maks: number) =>
    String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, maks)
      .replace(/-+$/, '') || 'proyek'
  const ymd = tanggal.toISOString().slice(0, 10)
  return jenis === 'template'
    ? `template-nilai_${slug(kelas, 10)}_${slug(judul, 40)}.xlsx`
    : `nilai-proyek_${slug(kelas, 10)}_${slug(judul, 40)}_${ymd}.xlsx`
}

export async function buatExcelNilaiProyek(o: OpsiExcelNilai): Promise<Blob> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const l of susunLembarNilai(o)) {
    const ws = XLSX.utils.aoa_to_sheet(l.baris)
    ws['!cols'] = l.lebar.map((wch) => ({ wch }))
    // NIS harus tetap berupa teks agar angka nol di depan tidak hilang.
    if (l.nama === LEMBAR_NILAI) {
      for (let r = 1; r < l.baris.length; r++) {
        const addr = XLSX.utils.encode_cell({ r, c: 1 })
        const sel = ws[addr]
        if (sel) {
          sel.t = 's'
          sel.v = String(l.baris[r][1] ?? '')
        }
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, l.nama)
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** Baca lembar «Nilai» (atau lembar pertama) menjadi matriks baris. */
export async function bacaExcelNilaiProyek(buf: ArrayBuffer | Uint8Array): Promise<unknown[][]> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buf, { type: 'array' })
  const nama = wb.SheetNames.find((n) => n.trim().toLowerCase() === LEMBAR_NILAI.toLowerCase()) ?? wb.SheetNames[0]
  if (!nama) return []
  return XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nama], { header: 1, raw: true, defval: null, blankrows: false })
}

// ── Impor (murni) ─────────────────────────────────────────────────────────────

export interface HasilImporNilai {
  /** [siswaId, aspekId, skor bulat 0–100] */
  isi: [string, string, number][]
  siswaTerisi: number
  /** Sel yang bukan angka 0–100. */
  dilewati: number
  contohDilewati: string[]
  /** Nama pada berkas yang tidak cocok dengan siswa kelas ini. */
  siswaTakDikenal: string[]
  /** Aspek rubrik yang kolomnya tidak ada di berkas. */
  aspekTakAda: string[]
  galat: string | null
}

const kosongHasil = (galat: string | null): HasilImporNilai => ({
  isi: [],
  siswaTerisi: 0,
  dilewati: 0,
  contohDilewati: [],
  siswaTakDikenal: [],
  aspekTakAda: [],
  galat,
})

const sebagaiTeks = (v: unknown) => (v == null ? '' : String(v).trim())

export function parseNilaiProyekRows(rows: unknown[][], aspek: AspekNilai[], siswa: SiswaNilai[]): HasilImporNilai {
  // Cari baris judul: yang memuat «Nama siswa» (atau «Nama») dalam 10 baris pertama.
  let h = -1
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = (rows[i] || []).map((c) => normNama(c))
    if (cells.includes(normNama(JUDUL_KOLOM_NAMA)) || cells.includes('nama')) {
      h = i
      break
    }
  }
  if (h < 0) return kosongHasil('Judul kolom «Nama siswa» tidak ditemukan. Gunakan berkas dari tombol «Unduh template» atau «Ekspor nilai».')

  const kepala = (rows[h] || []).map((c) => normNama(c))
  const kolNama = kepala.findIndex((c) => c === normNama(JUDUL_KOLOM_NAMA) || c === 'nama')
  const kolNis = kepala.findIndex((c) => c === 'nis' || c === 'nipd')

  const kolomAspek: { kolom: number; id: string }[] = []
  const aspekTakAda: string[] = []
  const terpakai = new Set<number>()
  for (const a of aspek) {
    const k = kepala.findIndex((c, idx) => !terpakai.has(idx) && c !== '' && c === normNama(a.nama))
    if (k < 0) aspekTakAda.push(a.nama)
    else {
      terpakai.add(k)
      kolomAspek.push({ kolom: k, id: a.id })
    }
  }
  if (kolomAspek.length === 0) {
    return { ...kosongHasil('Tidak ada kolom aspek yang cocok dengan rubrik proyek ini. Jangan mengubah judul kolom pada template.'), aspekTakAda }
  }

  const perNis = new Map<string, SiswaNilai>()
  const perNama = new Map<string, SiswaNilai[]>()
  for (const s of siswa) {
    if (s.nis) perNis.set(normNama(s.nis), s)
    const k = normNama(s.nama)
    perNama.set(k, [...(perNama.get(k) || []), s])
  }

  const hasil = kosongHasil(null)
  hasil.aspekTakAda = aspekTakAda
  const sudahTerisi = new Set<string>()
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || []
    const nama = sebagaiTeks(r[kolNama])
    const nis = kolNis >= 0 ? sebagaiTeks(r[kolNis]) : ''
    if (!nama && !nis) continue
    let sw: SiswaNilai | undefined = nis ? perNis.get(normNama(nis)) : undefined
    if (!sw && nama) {
      const kandidat = perNama.get(normNama(nama)) || []
      if (kandidat.length === 1) sw = kandidat[0]
    }
    if (!sw) {
      hasil.siswaTakDikenal.push(nama || nis)
      continue
    }
    for (const { kolom, id } of kolomAspek) {
      const mentah = r[kolom]
      if (mentah == null || sebagaiTeks(mentah) === '') continue
      const n = typeof mentah === 'number' ? mentah : Number(sebagaiTeks(mentah).replace(',', '.'))
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        hasil.dilewati++
        if (hasil.contohDilewati.length < 3) hasil.contohDilewati.push(`${sw.nama}: «${sebagaiTeks(mentah)}»`)
        continue
      }
      hasil.isi.push([sw.id, id, Math.round(n)])
      sudahTerisi.add(sw.id)
    }
  }
  hasil.siswaTerisi = sudahTerisi.size
  return hasil
}
