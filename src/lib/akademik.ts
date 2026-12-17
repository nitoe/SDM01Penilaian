import {
  addDoc,
  collection,
  deleteField,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { bobotSlmSasEfektif, faseDariTingkatan, LEVEL_RANGE_DEFAULT, tingkatanDariKelas } from './akademikRumus'
import { aliasNamaMapel, ekuivalenMapel, normalisasiMapel } from './tpImport'
import { adalahSeniBudaya, normalisasiDisiplinSeni } from './disiplinSeniRumus'
import { MAPEL_BAWAAN } from './mapelBawaan'
import type {
  AsesmenCakupan,
  ConfigAkademik,
  JenisAsesmen,
  LevelKktp,
  Mapel,
  NilaiAsesmenDoc,
  NilaiTpDoc,
  Semester,
  TipeTp,
  TujuanPembelajaran,
} from '../types/akademik'

// Rumus & konstanta ada di akademikRumus.ts; diekspor ulang agar halaman cukup impor dari sini.
export * from './akademikRumus'

/* ==========================================================================
   Firestore
   ========================================================================== */

const uid = () => auth.currentUser?.uid ?? null

/**
 * Jalankan query per nama alias mapel (IPAS/PJOK ↔ nama panjang) secara paralel.
 * Rules `nilai_tp` / `nilai_sts` / `nilai_sas` / `asesmen_cakupan` hanya mengizinkan baca untuk nama mapel
 * yang PERSIS ada di penugasan guru, sedangkan wali kelas lolos lewat `waliKelas`. Guru bidang studi
 * karena itu akan ditolak (`permission-denied`) pada nama alias yang bukan miliknya. Penolakan itu
 * DILEWATI selama masih ada satu nama yang berhasil dibaca; kesalahan lain (jaringan, dst.) tetap
 * dilempar. Bila SEMUA nama ditolak, penolakan dilempar apa adanya (ANTIREGRESI §30).
 */
async function selesaikanAlias<T>(janji: Promise<T>[]): Promise<T[]> {
  const hasil = await Promise.allSettled(janji)
  const sukses: T[] = []
  let ditolak: unknown
  for (const h of hasil) {
    if (h.status === 'fulfilled') {
      sukses.push(h.value)
      continue
    }
    const kode = (h.reason as { code?: string } | null)?.code
    if (kode !== 'permission-denied') throw h.reason
    ditolak = h.reason
  }
  if (!sukses.length && ditolak) throw ditolak
  return sukses
}

function dokumenKeMapel(id: string, data: Record<string, unknown>): Mapel {
  return {
    id,
    nama: typeof data.nama === 'string' && data.nama ? data.nama : id,
    urutan: typeof data.urutan === 'number' ? data.urutan : 0,
    tingkatanBerlaku: Array.isArray(data.tingkatanBerlaku)
      ? data.tingkatanBerlaku.filter((x): x is string => typeof x === 'string')
      : undefined,
  }
}

export async function getMapelList(): Promise<Mapel[]> {
  /**
   * Gabungkan MAPEL_BAWAAN dengan koleksi Firestore `mapel`.
   * Tanpa gabungan, mapel kurikulum yang belum diunggah admin (sering:
   * Kemuhammadiyahan, Bahasa Arab, Koding…) hilang dari Leger/Rapor/Setup TP
   * meskipun nilai & TP sudah ada di bawah nama resmi tersebut.
   * - Bawaan selalu menjadi basis (nama resmi, tingkatanBerlaku, urutan).
   * - Dokumen Firestore menimpa field yang terisi (urutan, tingkatan non-kosong).
   * - **Alias digabung** (PJOK ↔ «Pendidikan Jasmani…», IPAS ↔ nama panjang, dst.):
   *   hanya satu baris per mapel kanonik. Tanpa ini rapor/leger menampilkan dua baris
   *   untuk mapel yang sama bila master Firestore menyimpan nama panjang di samping
   *   nama resmi (regresi setelah baca multi-nama untuk penugasan guru bidang).
   * - Mapel custom di Firestore yang BUKAN alias bawaan tetap ikut.
   * Baca nilai/TP tetap lewat `aliasNamaMapel` (multi-query); tulis tetap memakai
   * string penugasan (`mapelUntukTulis`) — tidak diubah di sini.
   */
  try {
    const snap = await getDocs(collection(db, 'mapel'))
    const dariFs = new Map<string, Mapel>()
    for (const d of snap.docs) {
      const m = dokumenKeMapel(d.id, d.data() as Record<string, unknown>)
      if (m.nama) dariFs.set(m.nama, m)
    }

    /** Cari dokumen FS yang nama-nya ekuivalen dengan nama resmi bawaan. */
    function fsUntukBawaan(namaResmi: string): Mapel | undefined {
      const exact = dariFs.get(namaResmi)
      if (exact) return exact
      for (const [nama, m] of dariFs) {
        if (ekuivalenMapel(nama, namaResmi)) return m
      }
      return undefined
    }

    const out = new Map<string, Mapel>()
    for (const b of MAPEL_BAWAAN) {
      const fs = fsUntukBawaan(b.nama)
      if (fs) {
        const tingkatan =
          fs.tingkatanBerlaku && fs.tingkatanBerlaku.length
            ? fs.tingkatanBerlaku
            : [...(b.tingkatanBerlaku ?? [])]
        out.set(b.nama, {
          ...b,
          ...fs,
          // Paksa nama + id tampilan = nama resmi (bukan nama panjang di FS)
          nama: b.nama,
          id: b.nama,
          // Urutan kurikulum bawaan menang (Al-Islam = 1 di rapor); FS boleh ubah field lain
          urutan: b.urutan ?? fs.urutan,
          tingkatanBerlaku: tingkatan,
        })
      } else {
        out.set(b.nama, { ...b, tingkatanBerlaku: [...(b.tingkatanBerlaku ?? [])] })
      }
    }

    // Mapel custom FS: skip jika alias dari yang sudah ada di out
    for (const [nama, m] of dariFs) {
      if (out.has(nama)) continue
      const kanonik = normalisasiMapel(nama)
      if (kanonik && out.has(kanonik)) continue
      if ([...out.keys()].some((k) => ekuivalenMapel(k, nama))) continue
      out.set(nama, m)
    }

    return [...out.values()].sort(
      (a, b) => (a.urutan ?? 0) - (b.urutan ?? 0) || a.nama.localeCompare(b.nama, 'id'),
    )
  } catch {
    return MAPEL_BAWAAN.map((m) => ({ ...m, tingkatanBerlaku: [...(m.tingkatanBerlaku ?? [])] }))
  }
}

/** True bila koleksi Firestore `mapel` sudah berisi dokumen. */
export async function adaMapelTersimpan(): Promise<boolean> {
  const snap = await getDocs(collection(db, 'mapel'))
  return !snap.empty
}

export async function simpanMapel(m: Mapel): Promise<void> {
  const nama = m.nama.trim()
  await setDoc(doc(db, 'mapel', nama), {
    nama,
    urutan: m.urutan ?? 0,
    tingkatanBerlaku: m.tingkatanBerlaku ?? [],
  })
}

export async function hapusMapel(nama: string): Promise<void> {
  await deleteDoc(doc(db, 'mapel', nama))
}

/** Tulis daftar bawaan yang belum ada. Tidak menimpa mapel yang sudah disimpan. */
export async function unggahMapelBawaan(): Promise<number> {
  const snap = await getDocs(collection(db, 'mapel'))
  const punya = new Set(snap.docs.map((d) => d.id))
  let n = 0
  for (const m of MAPEL_BAWAAN) {
    if (punya.has(m.nama)) continue
    await simpanMapel(m)
    n += 1
  }
  return n
}

/** Satu mapel. Dokumen yang belum ada memakai daftar bawaan. Nama yang tidak dikenal dianggap berlaku di semua tingkatan. Kesalahan jaringan dilempar — pemanggil yang memutuskan apakah boleh lanjut. */
export async function getMapelByNama(nama: string): Promise<Mapel> {
  const snap = await getDoc(doc(db, 'mapel', nama))
  if (snap.exists()) return dokumenKeMapel(snap.id, snap.data() as Record<string, unknown>)
  const bawaan = MAPEL_BAWAAN.find((m) => m.nama === nama)
  if (bawaan) return { ...bawaan, tingkatanBerlaku: [...(bawaan.tingkatanBerlaku ?? [])] }
  return { id: nama, nama, tingkatanBerlaku: [] }
}

const CONFIG_BAWAAN: ConfigAkademik = { semesterAktif: '1', tahunAjaran: '2026/2027' }

export async function getConfigAkademik(): Promise<ConfigAkademik> {
  const snap = await getDoc(doc(db, 'config', 'akademik'))
  return snap.exists() ? ({ ...CONFIG_BAWAAN, ...snap.data() } as ConfigAkademik) : CONFIG_BAWAAN
}

/** Tahun ajaran dan semester aktif. Field lain di dokumen yang sama tidak ditimpa. */
export async function simpanSemesterAktif(p: { semesterAktif: Semester; tahunAjaran: string }): Promise<void> {
  await setDoc(
    doc(db, 'config', 'akademik'),
    { semesterAktif: p.semesterAktif, tahunAjaran: p.tahunAjaran.trim() },
    { merge: true },
  )
}

/** Identitas sekolah dan pengaturan akademik. Nilai lama di tahun ajaran lain tidak dipindahkan. */
export async function simpanProfilSekolah(p: {
  namaSekolah: string
  npsn: string
  alamatSekolah: string
  telpSekolah: string
  namaKepsek: string
  nbmKepsek: string
  tahunAjaran: string
  semesterAktif: Semester
  /** @deprecated Dipindah ke seni_kelas/{kelas} — diisi wali kelas. */
  seniSemesterGanjil?: string
  seniSemesterGenap?: string
  tglRapor: string
  tglRapor1sampai5: string
  kotaRapor: string
  dplSemesterIni: string[]
  /**
   * Data sekolah tambahan untuk Identitas Peserta Didik (opsional). Hanya kunci yang DIKIRIM yang ditulis;
   * yang tidak dikirim tidak disentuh (merge).
   */
  nss?: string
  kelurahan?: string
  kecamatan?: string
  kotaSekolah?: string
  provinsi?: string
  kodePos?: string
  website?: string
  email?: string
  /** Tanggal hari pertama masuk sekolah (YYYY-MM-DD); tanggal pengesahan Identitas Peserta Didik. */
  tanggalMasukSekolah?: string
  /** @deprecated Diganti `tanggalMasukSekolah`; tidak dikirim lagi dari Data Sekolah. */
  tanggalTtdIdentitas?: string
}): Promise<void> {
  const data: Record<string, unknown> = {
    namaSekolah: p.namaSekolah.trim(),
    npsn: p.npsn.trim(),
    alamatSekolah: p.alamatSekolah.trim(),
    telpSekolah: p.telpSekolah.trim(),
    namaKepsek: p.namaKepsek.trim(),
    nbmKepsek: p.nbmKepsek.trim(),
    tahunAjaran: p.tahunAjaran.trim(),
    semesterAktif: p.semesterAktif,
    tglRapor: p.tglRapor.trim(),
    tglRapor1sampai5: p.tglRapor1sampai5.trim(),
    kotaRapor: p.kotaRapor.trim(),
    dplSemesterIni: p.dplSemesterIni,
  }
  const TAMBAHAN = [
    'nss',
    'kelurahan',
    'kecamatan',
    'kotaSekolah',
    'provinsi',
    'kodePos',
    'website',
    'email',
    'tanggalMasukSekolah',
    'tanggalTtdIdentitas',
  ] as const
  for (const k of TAMBAHAN) {
    const v = p[k]
    if (typeof v === 'string') data[k] = v.trim()
  }
  // Legacy field global tidak lagi ditulis dari admin.
  await setDoc(doc(db, 'config', 'akademik'), data, { merge: true })
}

/**
 * Daftar TP satu mapel di satu kelas paralel (5A ≠ 5B).
 * Argumen kedua adalah KELAS (mis. "5A"), bukan tingkatan.
 *
 * Tidak difilter per penginput: TP milik "dapur" mapel×kelas — guru kelas dan
 * guru bidang studi yang mengampu mapel ini di kelas yang sama melihat data yang sama.
 * Nama mapel ekuivalen (IPAS ↔ nama panjang, PJOK ↔ …) digabung agar tidak "hilang"
 * hanya karena beda penamaan di penugasan vs master mapel.
 */
export async function getTPList(mapel: string, kelas: string): Promise<TujuanPembelajaran[]> {
  const kelasU = String(kelas).toUpperCase()
  const namaKandidat = aliasNamaMapel(mapel)
  const hasil = await Promise.all(
    namaKandidat.map(async (nama) => {
      const q = query(
        collection(db, 'tp_kktp'),
        where('mapel', '==', nama),
        where('kelas', '==', kelasU),
      )
      const snap = await getDocs(q)
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as TujuanPembelajaran)
    }),
  )
  const byId = new Map<string, TujuanPembelajaran>()
  for (const daftar of hasil) {
    for (const tp of daftar) byId.set(tp.id, tp)
  }
  return [...byId.values()].sort((a, b) => (a.nomorTp || 0) - (b.nomorTp || 0))
}

export interface TpPayload {
  id?: string
  mapel: string
  /** Kelas paralel, contoh "5A". */
  kelas: string
  nomorTp: number
  namaTp: string
  cp?: string
  tipe: TipeTp
  bobotSlm?: number
  bobotSas?: number
  levels: LevelKktp[]
  /** Seni Budaya saja: disiplin aktif untuk TP ini. */
  disiplinSeni?: string
}

/**
 * Simpan TP. `semester`, `bobotMapel`, dan `bobotPerSemester` SENGAJA tidak ditulis di sini —
 * ketiganya milik halaman Bobot Semester. Menulisnya di sini menimpa balik pengaturan guru
 * (v2 antiregresi §20.3).
 */
export async function saveTP(p: TpPayload): Promise<void> {
  const kelas = String(p.kelas || '').toUpperCase()
  const tingkatan = tingkatanDariKelas(kelas)
  const data: Record<string, unknown> = {
    mapel: p.mapel,
    kelas,
    tingkatan,
    fase: faseDariTingkatan(tingkatan),
    nomorTp: p.nomorTp,
    namaTp: p.namaTp,
    cp: p.cp || '',
    tipe: p.tipe === 'kinerja' ? 'kinerja' : 'pengetahuan',
    // Bobot dipaksa: SAS 0–25%, SLM = 100 − SAS (default 75/25)
    bobotSlm: bobotSlmSasEfektif(p).slm,
    bobotSas: bobotSlmSasEfektif(p).sas,
    levels: p.levels,
  }
  if (p.mapel === 'Seni Budaya' && p.disiplinSeni) {
    data.disiplinSeni = p.disiplinSeni
  } else if (p.mapel === 'Seni Budaya' && p.id && !p.disiplinSeni) {
    // biarkan field lama; jangan paksa hapus di sini
  }
  if (p.id) {
    await updateDoc(doc(db, 'tp_kktp', p.id), { ...data, updatedAt: serverTimestamp(), updatedBy: uid() })
  } else {
    await addDoc(collection(db, 'tp_kktp'), { ...data, createdAt: serverTimestamp(), createdBy: uid() })
  }
}

export async function deleteTP(id: string): Promise<void> {
  await deleteDoc(doc(db, 'tp_kktp', id))
}

export type ModeImporTp = 'tambah' | 'ganti'

/** Normalisasi teks TP untuk deteksi duplikat (abaikan spasi/tanda baca/kapital). */
function kunciNamaTp(nama: string): string {
  return String(nama || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Impor banyak TP sekaligus.
 * - mode `tambah`: lewati jika nomorTp ATAU teks namaTp (dinormalisasi) sudah ada di mapel×kelas.
 *   Duplikat di dalam file yang sama juga dilewati (pertahankan yang pertama).
 * - mode `ganti`: hapus dulu semua TP mapel×kelas yang muncul di payload, lalu tulis ulang.
 * Tidak menyentuh semester/bobotMapel/bobotPerSemester (milik halaman Bobot Semester).
 */
export async function importTPBatch(
  items: {
    mapel: string
    kelas: string
    nomorTp: number
    namaTp: string
    cp?: string
    tipe?: TipeTp
    bobotSlm?: number
    bobotSas?: number
    levels?: LevelKktp[]
    /** Seni Budaya saja. */
    disiplinSeni?: string
  }[],
  mode: ModeImporTp = 'tambah',
): Promise<{ ditulis: number; dilewati: number; dihapus: number; disiplinDilengkapi: number }> {
  if (!items.length) return { ditulis: 0, dilewati: 0, dihapus: 0, disiplinDilengkapi: 0 }

  // Kelompokkan per mapel|kelas
  const grup = new Map<string, typeof items>()
  for (const it of items) {
    const k = `${it.mapel}|${String(it.kelas).toUpperCase()}`
    if (!grup.has(k)) grup.set(k, [])
    grup.get(k)!.push(it)
  }

  let ditulis = 0
  let dilewati = 0
  let dihapus = 0
  let disiplinDilengkapi = 0

  for (const [kunci, daftarMentah] of grup) {
    const [mapel, kelas] = kunci.split('|') as [string, string]

    // Dedup di dalam payload: nomorTp sama atau namaTp sama → ambil yang pertama
    const seenNomorFile = new Set<number>()
    const seenNamaFile = new Set<string>()
    const daftar: typeof items = []
    for (const it of daftarMentah) {
      const kn = kunciNamaTp(it.namaTp)
      if (seenNomorFile.has(it.nomorTp) || (kn && seenNamaFile.has(kn))) {
        dilewati += 1
        continue
      }
      seenNomorFile.add(it.nomorTp)
      if (kn) seenNamaFile.add(kn)
      daftar.push(it)
    }

    const existing = await getTPList(mapel, kelas)
    const byNomor = new Map(existing.map((t) => [t.nomorTp, t]))
    const byNama = new Map(
      existing.map((t) => [kunciNamaTp(t.namaTp), t] as const).filter(([k]) => k),
    )

    if (mode === 'ganti') {
      for (let i = 0; i < existing.length; i += 400) {
        const batch = writeBatch(db)
        existing.slice(i, i + 400).forEach((t) => batch.delete(doc(db, 'tp_kktp', t.id)))
        await batch.commit()
        dihapus += Math.min(400, existing.length - i)
      }
      byNomor.clear()
      byNama.clear()
    }

    // Mode tambah: TP Seni Budaya yang sudah ada TANPA disiplin dilengkapi dari file (hanya mengisi yang kosong,
    // tidak pernah menimpa disiplin yang sudah ada, dan tidak menyentuh field lain).
    const pelengkapDisiplin: { id: string; disiplin: string }[] = []
    const yangAkanDitulis = daftar.filter((it) => {
      if (mode !== 'tambah') return true
      const kn = kunciNamaTp(it.namaTp)
      if (byNomor.has(it.nomorTp) || (kn && byNama.has(kn))) {
        const ada = byNomor.get(it.nomorTp) ?? (kn ? byNama.get(kn) : undefined)
        const disiplinFile = adalahSeniBudaya(it.mapel) ? normalisasiDisiplinSeni(it.disiplinSeni) : ''
        if (ada?.id && disiplinFile && !normalisasiDisiplinSeni(ada.disiplinSeni) && !pelengkapDisiplin.some((p) => p.id === ada.id)) {
          pelengkapDisiplin.push({ id: ada.id, disiplin: disiplinFile })
        }
        dilewati += 1
        return false
      }
      // Cegah dua item file yang lolos filter internal tetap bentrok dengan yang baru ditulis di batch ini
      byNomor.set(it.nomorTp, { id: '', nomorTp: it.nomorTp, namaTp: it.namaTp } as TujuanPembelajaran)
      if (kn) byNama.set(kn, { id: '', nomorTp: it.nomorTp, namaTp: it.namaTp } as TujuanPembelajaran)
      return true
    })

    for (let i = 0; i < pelengkapDisiplin.length; i += 400) {
      const batch = writeBatch(db)
      for (const p of pelengkapDisiplin.slice(i, i + 400)) {
        batch.update(doc(db, 'tp_kktp', p.id), { disiplinSeni: p.disiplin, updatedAt: serverTimestamp(), updatedBy: uid() })
        disiplinDilengkapi += 1
      }
      await batch.commit()
    }

    for (let i = 0; i < yangAkanDitulis.length; i += 400) {
      const batch = writeBatch(db)
      for (const it of yangAkanDitulis.slice(i, i + 400)) {
        const ref = doc(collection(db, 'tp_kktp'))
        const kls = String(it.kelas).toUpperCase()
        const tingkatan = tingkatanDariKelas(kls)
        batch.set(ref, {
          mapel: it.mapel,
          kelas: kls,
          tingkatan,
          fase: faseDariTingkatan(tingkatan),
          nomorTp: it.nomorTp,
          namaTp: it.namaTp,
          cp: it.cp || '',
          tipe: it.tipe === 'kinerja' ? 'kinerja' : 'pengetahuan',
          bobotSlm: bobotSlmSasEfektif(it).slm,
          bobotSas: bobotSlmSasEfektif(it).sas,
          levels: it.levels?.length === 4 ? it.levels : LEVEL_RANGE_DEFAULT.map((l) => ({ ...l, deskripsi: '' })),
          ...(adalahSeniBudaya(it.mapel) && normalisasiDisiplinSeni(it.disiplinSeni)
            ? { disiplinSeni: normalisasiDisiplinSeni(it.disiplinSeni) }
            : {}),
          createdAt: serverTimestamp(),
          createdBy: uid(),
        })
        ditulis += 1
      }
      await batch.commit()
    }
  }

  return { ditulis, dilewati, dihapus, disiplinDilengkapi }
}

export interface HasilSalinTpKelas {
  kelasTujuan: string
  ditulis: number
  dilewati: number
  dihapus: number
}

/**
 * Salin seluruh TP + KKTP (dan opsional bobot semester) dari satu kelas paralel ke kelas lain
 * yang setingkat. Untuk guru bidang studi yang menyusun TP di satu rombel lalu menyalin ke
 * rombel paralel (mis. PJOK 5A → 5B, 5C).
 *
 * - Hanya kelas tujuan dengan `tingkatan` sama dengan sumber yang diproses; yang beda tingkat dilewati.
 * - Mode `tambah`: lewati nomorTp / namaTp yang sudah ada di tujuan.
 * - Mode `ganti`: hapus dulu semua TP mapel×kelas tujuan, lalu tulis ulang dari sumber.
 * - `termasukBobot` (default true): salin juga `bobotPerSemester` + field legacy. Ini disengaja —
 *   berbeda dari `saveTP`/`importTPBatch` yang sengaja tidak menyentuh bobot (ANTIREGRESI §14.3).
 *   Salin antar-kelas adalah aksi eksplisit guru untuk menyamakan alokasi.
 * - Nilai siswa (nilai_tp / STS / SAS) TIDAK disalin.
 */
export async function salinTPKeKelas(opts: {
  mapel: string
  kelasSumber: string
  kelasTujuan: string[]
  mode?: ModeImporTp
  termasukBobot?: boolean
}): Promise<HasilSalinTpKelas[]> {
  const mapel = String(opts.mapel || '').trim()
  const sumber = String(opts.kelasSumber || '').toUpperCase()
  const mode: ModeImporTp = opts.mode === 'ganti' ? 'ganti' : 'tambah'
  const termasukBobot = opts.termasukBobot !== false
  if (!mapel || !sumber) return []

  const tingkatanSumber = tingkatanDariKelas(sumber)
  const tujuanUnik = [
    ...new Set(
      (opts.kelasTujuan || [])
        .map((k) => String(k || '').toUpperCase())
        .filter((k) => k && k !== sumber && tingkatanDariKelas(k) === tingkatanSumber),
    ),
  ]
  if (!tujuanUnik.length) return []

  const daftarSumber = await getTPList(mapel, sumber)
  if (!daftarSumber.length) {
    return tujuanUnik.map((kelasTujuan) => ({ kelasTujuan, ditulis: 0, dilewati: 0, dihapus: 0 }))
  }

  const hasil: HasilSalinTpKelas[] = []

  for (const kelasTujuan of tujuanUnik) {
    let ditulis = 0
    let dilewati = 0
    let dihapus = 0

    const existing = await getTPList(mapel, kelasTujuan)
    const byNomor = new Map(existing.map((t) => [t.nomorTp, t]))
    const byNama = new Map(
      existing.map((t) => [kunciNamaTp(t.namaTp), t] as const).filter(([k]) => k),
    )

    if (mode === 'ganti') {
      for (let i = 0; i < existing.length; i += 400) {
        const batch = writeBatch(db)
        existing.slice(i, i + 400).forEach((t) => batch.delete(doc(db, 'tp_kktp', t.id)))
        await batch.commit()
        dihapus += Math.min(400, existing.length - i)
      }
      byNomor.clear()
      byNama.clear()
    }

    const yangAkanDitulis = daftarSumber.filter((tp) => {
      if (mode !== 'tambah') return true
      const kn = kunciNamaTp(tp.namaTp)
      if (byNomor.has(tp.nomorTp) || (kn && byNama.has(kn))) {
        dilewati += 1
        return false
      }
      byNomor.set(tp.nomorTp, tp)
      if (kn) byNama.set(kn, tp)
      return true
    })

    const tingkatan = tingkatanDariKelas(kelasTujuan)
    for (let i = 0; i < yangAkanDitulis.length; i += 400) {
      const batch = writeBatch(db)
      for (const tp of yangAkanDitulis.slice(i, i + 400)) {
        const ref = doc(collection(db, 'tp_kktp'))
        const data: Record<string, unknown> = {
          mapel,
          kelas: kelasTujuan,
          tingkatan,
          fase: faseDariTingkatan(tingkatan),
          nomorTp: tp.nomorTp,
          namaTp: tp.namaTp,
          cp: tp.cp || '',
          tipe: tp.tipe === 'kinerja' ? 'kinerja' : 'pengetahuan',
          bobotSlm: bobotSlmSasEfektif(tp).slm,
          bobotSas: bobotSlmSasEfektif(tp).sas,
          levels:
            tp.levels?.length === 4
              ? tp.levels.map((l) => ({ min: l.min, maks: l.maks, deskripsi: l.deskripsi || '' }))
              : LEVEL_RANGE_DEFAULT.map((l) => ({ ...l, deskripsi: '' })),
          createdAt: serverTimestamp(),
          createdBy: uid(),
        }
        if (adalahSeniBudaya(mapel) && normalisasiDisiplinSeni(tp.disiplinSeni)) {
          data.disiplinSeni = normalisasiDisiplinSeni(tp.disiplinSeni)
        }
        if (termasukBobot) {
          const bps = tp.bobotPerSemester
          if (bps && typeof bps === 'object') {
            const keys = (Object.keys(bps) as Semester[]).filter((s) => bps[s] != null)
            if (keys.length) {
              const copy: Partial<Record<Semester, number>> = {}
              keys.forEach((s) => {
                copy[s] = Number(bps[s])
              })
              const primer: Semester = keys.includes('1') ? '1' : '2'
              data.bobotPerSemester = copy
              data.semester = primer
              data.bobotMapel = copy[primer] ?? 0
            }
          } else if (tp.semester && tp.bobotMapel != null) {
            // Legacy sumber tanpa bobotPerSemester
            data.semester = tp.semester === '2' ? '2' : '1'
            data.bobotMapel = Number(tp.bobotMapel)
            data.bobotPerSemester = { [data.semester as Semester]: Number(tp.bobotMapel) }
          }
        }
        batch.set(ref, data)
        ditulis += 1
      }
      await batch.commit()
    }

    hasil.push({ kelasTujuan, ditulis, dilewati, dihapus })
  }

  return hasil
}

/**
 * Tetapkan disiplin banyak TP Seni Budaya sekaligus. Hanya menulis `disiplinSeni` (dan jejak pembaruan);
 * nilai, bobot, semester, dan KKTP tidak tersentuh. Disiplin di luar daftar baku ditolak.
 */
export async function setDisiplinSeniBatch(daftar: { id: string; disiplin: string }[]): Promise<number> {
  const sah: { id: string; disiplin: string }[] = []
  for (const d of daftar) {
    const disiplin = normalisasiDisiplinSeni(d.disiplin)
    if (d.id && disiplin) sah.push({ id: d.id, disiplin })
  }
  if (sah.length !== daftar.length) throw new Error('Ada disiplin yang tidak dikenal; tidak ada yang disimpan.')
  for (let i = 0; i < sah.length; i += 400) {
    const batch = writeBatch(db)
    for (const d of sah.slice(i, i + 400)) {
      batch.update(doc(db, 'tp_kktp', d.id), { disiplinSeni: d.disiplin, updatedAt: serverTimestamp(), updatedBy: uid() })
    }
    await batch.commit()
  }
  return sah.length
}

/**
 * Simpan alokasi semester + bobot TP.
 * Menulis `bobotPerSemester` (sumber kebenaran baru) serta field legacy
 * `semester` + `bobotMapel` agar dokumen tetap terbaca oleh klien lama.
 * TP tanpa alokasi (kosong) → hapus ketiga field.
 */
export async function saveBobotSemesterBatch(
  daftar: {
    id: string
    /** Alokasi modern: key = semester yang dipakai, value = bobot %. */
    bobotPerSemester: Partial<Record<Semester, number>>
  }[],
): Promise<void> {
  for (let i = 0; i < daftar.length; i += 400) {
    const batch = writeBatch(db)
    daftar.slice(i, i + 400).forEach((d) => {
      const keys = (Object.keys(d.bobotPerSemester) as Semester[]).filter(
        (s) => d.bobotPerSemester[s] != null,
      )
      if (!keys.length) {
        batch.update(doc(db, 'tp_kktp', d.id), {
          semester: deleteField(),
          bobotMapel: deleteField(),
          bobotPerSemester: deleteField(),
        })
        return
      }
      const bps: Partial<Record<Semester, number>> = {}
      keys.forEach((s) => {
        bps[s] = Number(d.bobotPerSemester[s])
      })
      // Legacy: semester primer = yang pertama (urut 1 lalu 2); bobotMapel = bobot semester primer
      const primer: Semester = keys.includes('1') ? '1' : '2'
      batch.update(doc(db, 'tp_kktp', d.id), {
        bobotPerSemester: bps,
        semester: primer,
        bobotMapel: bps[primer] ?? 0,
      })
    })
    await batch.commit()
  }
}

/**
 * Nilai SLM satu TP untuk satu kelas. mapel & kelas WAJIB ikut sebagai filter karena rules
 * `nilai_tp` memeriksa keduanya (v2 antiregresi §1.1).
 */
export async function getNilaiTPUntukTP(ctx: {
  tpId: string
  mapel: string
  kelas: string
  semester: Semester
  tahunAjaran: string
}): Promise<Record<string, NilaiTpDoc>> {
  // Alias mapel (IPAS ↔ nama panjang, PJOK ↔ …) agar nilai yang disimpan
  // di bawah nama penugasan guru bidang tetap terbaca saat leger/input memakai nama resmi.
  const namaKandidat = aliasNamaMapel(ctx.mapel)
  const hasil = await selesaikanAlias(
    namaKandidat.map(async (nama) => {
      const q = query(
        collection(db, 'nilai_tp'),
        where('tpId', '==', ctx.tpId),
        where('mapel', '==', nama),
        where('kelas', '==', ctx.kelas),
        where('semester', '==', ctx.semester),
        where('tahunAjaran', '==', ctx.tahunAjaran),
      )
      return getDocs(q)
    }),
  )
  const map: Record<string, NilaiTpDoc> = {}
  for (const snap of hasil) {
    snap.forEach((d) => {
      const v = { id: d.id, ...d.data() } as NilaiTpDoc
      if (!v.siswaId) return
      // Prefer dokumen yang sudah ada; jangan timpa jika bentrok id berbeda
      if (!map[v.siswaId]) map[v.siswaId] = v
    })
  }
  return map
}

/** Semua nilai SLM satu mapel+kelas pada semester berjalan, dikelompokkan tpId → siswaId.
 * Query multi-nama (alias IPAS/PJOK) agar nilai guru bidang dengan nama panjang ikut masuk leger. */
export async function getNilaiTPKelas(ctx: {
  mapel: string
  kelas: string
  semester: Semester
  tahunAjaran: string
}): Promise<Record<string, Record<string, NilaiTpDoc>>> {
  const namaKandidat = aliasNamaMapel(ctx.mapel)
  const hasil = await selesaikanAlias(
    namaKandidat.map(async (nama) => {
      const q = query(
        collection(db, 'nilai_tp'),
        where('mapel', '==', nama),
        where('kelas', '==', ctx.kelas),
        where('semester', '==', ctx.semester),
        where('tahunAjaran', '==', ctx.tahunAjaran),
      )
      return getDocs(q)
    }),
  )
  const map: Record<string, Record<string, NilaiTpDoc>> = {}
  for (const snap of hasil) {
    snap.forEach((d) => {
      const v = { id: d.id, ...d.data() } as NilaiTpDoc
      if (!v.tpId || !v.siswaId) return
      if (!map[v.tpId]) map[v.tpId] = {}
      if (!map[v.tpId][v.siswaId]) map[v.tpId][v.siswaId] = v
    })
  }
  return map
}

/** Simpan/hapus SLM banyak siswa untuk satu TP (batch).
 *  `slm === null` → hapus dokumen yang sudah ada (nilai dikosongkan di UI).
 *  Nilai invalid tidak diterima di sini; pemanggil memfilter. */
export async function saveNilaiTPBatch(
  ctx: { tpId: string; mapel: string; kelas: string; tingkatan: string; semester: Semester; tahunAjaran: string },
  entries: { siswaId: string; slm: number | null }[],
  existing: Record<string, NilaiTpDoc>,
): Promise<number> {
  // mapel di ctx HARUS string yang lolos tulisMapelKelas (nama di penugasan user).
  // Untuk dokumen yang sudah ada, pertahankan mapel yang tersimpan agar
  // tulisMapelKelas(resource.data.mapel, …) tetap lolos saat update/delete.
  let n = 0
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db)
    for (const { siswaId, slm } of entries.slice(i, i + 400)) {
      const found = existing[siswaId]
      if (slm === null) {
        if (found) {
          batch.delete(doc(db, 'nilai_tp', found.id))
          n++
        }
        continue
      }
      const mapelTulis = (found?.mapel && String(found.mapel).trim()) || ctx.mapel
      const data = {
        tpId: ctx.tpId,
        siswaId,
        mapel: mapelTulis,
        kelas: ctx.kelas,
        tingkatan: String(ctx.tingkatan),
        semester: ctx.semester,
        tahunAjaran: ctx.tahunAjaran,
        slm,
      }
      if (found) {
        batch.update(doc(db, 'nilai_tp', found.id), { ...data, updatedAt: serverTimestamp(), updatedBy: uid() })
      } else {
        batch.set(doc(collection(db, 'nilai_tp')), { ...data, createdAt: serverTimestamp(), createdBy: uid() })
      }
      n++
    }
    await batch.commit()
  }
  return n
}

const KOLEKSI_ASESMEN: Record<JenisAsesmen, 'nilai_sts' | 'nilai_sas'> = {
  sts: 'nilai_sts',
  sas: 'nilai_sas',
}

/** Cakupan TP untuk STS atau SAS. Query wajib menyertakan mapel dan kelas. */
export async function getCakupanTP(ctx: {
  mapel: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  jenis: JenisAsesmen
}): Promise<AsesmenCakupan | null> {
  // Alias mapel: cakupan bisa tersimpan di bawah nama panjang dari penugasan guru bidang.
  const namaKandidat = aliasNamaMapel(ctx.mapel)
  const hasil = await selesaikanAlias(
    namaKandidat.map(async (nama) => {
      const q = query(
        collection(db, 'asesmen_cakupan'),
        where('mapel', '==', nama),
        where('kelas', '==', ctx.kelas),
        where('semester', '==', ctx.semester),
        where('tahunAjaran', '==', ctx.tahunAjaran),
        where('jenis', '==', ctx.jenis),
      )
      return getDocs(q)
    }),
  )
  let d: (typeof hasil)[0]['docs'][0] | undefined
  for (const snap of hasil) {
    if (!snap.empty) {
      d = snap.docs[0]
      break
    }
  }
  if (!d) return null
  const data = d.data()
  const tpBobotRaw = data.tpBobot
  let tpBobot: Record<string, number> | undefined
  if (tpBobotRaw && typeof tpBobotRaw === 'object' && !Array.isArray(tpBobotRaw)) {
    tpBobot = {}
    for (const [k, v] of Object.entries(tpBobotRaw as Record<string, unknown>)) {
      const n = Number(v)
      if (Number.isFinite(n) && n > 0) tpBobot[String(k)] = n
    }
    if (!Object.keys(tpBobot).length) tpBobot = undefined
  }
  return {
    id: d.id,
    mapel: String(data.mapel ?? ctx.mapel),
    kelas: String(data.kelas ?? ctx.kelas),
    tingkatan: String(data.tingkatan ?? ''),
    semester: data.semester === '2' ? '2' : '1',
    tahunAjaran: String(data.tahunAjaran ?? ctx.tahunAjaran),
    jenis: data.jenis === 'sas' ? 'sas' : 'sts',
    tpIds: Array.isArray(data.tpIds) ? data.tpIds.map(String) : [],
    ...(tpBobot ? { tpBobot } : {}),
  }
}

export async function saveCakupanTP(payload: Omit<AsesmenCakupan, 'id'>, existingId?: string): Promise<void> {
  // payload.mapel HARUS string yang lolos tulisMapelKelas (nama di penugasan user).
  const tpBobot: Record<string, number> = {}
  if (payload.tpBobot && typeof payload.tpBobot === 'object') {
    for (const id of payload.tpIds) {
      const n = Number(payload.tpBobot[id])
      if (Number.isFinite(n) && n > 0) tpBobot[id] = n
    }
  }
  // Default setara: setiap TP cakupan bobot 1 bila belum diisi
  for (const id of payload.tpIds) {
    if (tpBobot[id] == null) tpBobot[id] = 1
  }
  const data = {
    mapel: payload.mapel,
    kelas: payload.kelas,
    tingkatan: String(payload.tingkatan),
    semester: payload.semester,
    tahunAjaran: payload.tahunAjaran,
    jenis: payload.jenis,
    tpIds: payload.tpIds,
    tpBobot,
  }
  if (existingId) {
    await updateDoc(doc(db, 'asesmen_cakupan', existingId), {
      ...data,
      updatedAt: serverTimestamp(),
      updatedBy: uid(),
    })
  } else {
    await addDoc(collection(db, 'asesmen_cakupan'), {
      ...data,
      createdAt: serverTimestamp(),
      createdBy: uid(),
    })
  }
}

/** Nilai STS/SAS satu mapel+kelas, dikelompokkan tpId → siswaId. */
export async function getNilaiAsesmenKelas(ctx: {
  jenis: JenisAsesmen
  mapel: string
  kelas: string
  semester: Semester
  tahunAjaran: string
}): Promise<Record<string, Record<string, NilaiAsesmenDoc>>> {
  const namaKandidat = aliasNamaMapel(ctx.mapel)
  const hasil = await selesaikanAlias(
    namaKandidat.map(async (nama) => {
      const q = query(
        collection(db, KOLEKSI_ASESMEN[ctx.jenis]),
        where('mapel', '==', nama),
        where('kelas', '==', ctx.kelas),
        where('semester', '==', ctx.semester),
        where('tahunAjaran', '==', ctx.tahunAjaran),
      )
      return getDocs(q)
    }),
  )
  const map: Record<string, Record<string, NilaiAsesmenDoc>> = {}
  for (const snap of hasil) {
    snap.forEach((d) => {
      const raw = d.data()
      const tpId = String(raw.tpId ?? '')
      const siswaId = String(raw.siswaId ?? '')
      if (!tpId || !siswaId) return
      if (!map[tpId]) map[tpId] = {}
      if (map[tpId][siswaId]) return
      map[tpId][siswaId] = {
        id: d.id,
        tpId,
        siswaId,
        mapel: String(raw.mapel ?? ctx.mapel),
        kelas: String(raw.kelas ?? ctx.kelas),
        tingkatan: String(raw.tingkatan ?? ''),
        semester: raw.semester === '2' ? '2' : '1',
        tahunAjaran: String(raw.tahunAjaran ?? ctx.tahunAjaran),
        nilai: Number(raw.nilai),
      }
    })
  }
  return map
}

/** Simpan/hapus nilai STS/SAS (batch). `nilai === null` → hapus dokumen yang sudah ada. */
export async function saveNilaiAsesmenBatch(
  ctx: {
    jenis: JenisAsesmen
    tpId: string
    mapel: string
    kelas: string
    tingkatan: string
    semester: Semester
    tahunAjaran: string
  },
  entries: { siswaId: string; nilai: number | null }[],
  existing: Record<string, NilaiAsesmenDoc>,
): Promise<number> {
  // Sama pola saveNilaiTPBatch: mapel di ctx = string penugasan; dokumen lama
  // mempertahankan mapel yang sudah tersimpan.
  const kol = KOLEKSI_ASESMEN[ctx.jenis]
  let n = 0
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db)
    for (const { siswaId, nilai } of entries.slice(i, i + 400)) {
      const found = existing[siswaId]
      if (nilai === null) {
        if (found) {
          batch.delete(doc(db, kol, found.id))
          n++
        }
        continue
      }
      const mapelTulis = (found?.mapel && String(found.mapel).trim()) || ctx.mapel
      const data = {
        tpId: ctx.tpId,
        siswaId,
        mapel: mapelTulis,
        kelas: ctx.kelas,
        tingkatan: String(ctx.tingkatan),
        semester: ctx.semester,
        tahunAjaran: ctx.tahunAjaran,
        nilai,
      }
      if (found) {
        batch.update(doc(db, kol, found.id), { ...data, updatedAt: serverTimestamp(), updatedBy: uid() })
      } else {
        batch.set(doc(collection(db, kol)), { ...data, createdAt: serverTimestamp(), createdBy: uid() })
      }
      n++
    }
    await batch.commit()
  }
  return n
}
