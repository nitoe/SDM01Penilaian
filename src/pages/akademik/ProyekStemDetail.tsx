import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import { isAdminRole } from '../../lib/roles'
import {
  capaianDplProyek,
  getDplByKelas,
  getNilaiProyekByProyek,
  getProyekStemById,
  simpanNilaiProyekBanyak,
  subdimensiProyekUntukDpl,
} from '../../lib/kokurikuler'
import type { AppUser } from '../../types/user'
import type { SiswaTahsin } from '../../types/tahsin'
import type { Dpl, FotoBuktiStem, ProyekStem, RubrikAspekStem } from '../../types/kokurikuler'
import {
  BATAS_NILAI_DPL_DESKRIPSI,
  DPL_LEVEL_LABEL,
  MAKS_FOTO_BUKTI_STEM,
  STEM_NILAI_RANGE,
  levelDplDariNilaiStem,
  predikatDariNilaiStem,
  rataNilaiProyek,
} from '../../types/kokurikuler'
import {
  bolehGenerateAi,
  generateNilaiProyekAi,
  nilaiProyekDariBuktiAi,
  PREDIKAT_NILAI_PROYEK,
  type HasilNilaiProyekBuktiAi,
  type KualitasAiStem,
} from '../../lib/generateAi'
import { getFotoBukti, hapusFotoBukti, kompresFotoBukti, simpanFotoBukti, slotKosong } from '../../lib/buktiProyekStem'
import {
  Notice,
  Spinner,
  btnGhost,
  btnGhostSm,
  btnPrimary,
  selectCls,
  useToast,
} from './shared'
import { Laci, MenuPilihan } from './kokurikuler/ui'
import {
  bacaExcelNilaiProyek,
  buatExcelNilaiProyek,
  namaFileNilai,
  parseNilaiProyekRows,
  type OpsiExcelNilai,
} from '../../lib/nilaiProyekTransfer'
import { unduhBlob } from '../../lib/tpImport'
import {
  BilahProgres,
  IkonCentang,
  IkonInfo,
  LencanaPredikat,
  MeterDpl,
  Tombol,
  formatAngka,
  kelasWarnaSkor,
} from './kokurikuler/NilaiStemUi'

/** Batas tunggu simpan: lebih dari ini jaringan dianggap bermasalah (penulisan tetap diantrekan SDK). */
const BATAS_WAKTU_SIMPAN_MS = 30_000

class SimpanMelebihiWaktu extends Error {}

/** Menolak bila `p` belum selesai dalam `ms`; `p` sendiri tidak dibatalkan (SDK tetap mengirim ulang di latar). */
function batasiWaktu<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new SimpanMelebihiWaktu()), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

/**
 * Halaman detail proyek STEM: input nilai instrumen (rubrik 0–100) per siswa.
 * Rata-rata skor → level DPL otomatis untuk DPL yang terikat proyek.
 * Isi AI (hanya akun AI, Gemini saja): (a) input langsung predikat → skor aspek tanpa bukti, atau
 * (b) unggah foto bukti per siswa lalu «Nilai dari bukti» (mesin penilaian tugas LMS). AI hanya
 * mengusulkan; nilai baru tersimpan setelah wali kelas menekan Simpan. ANTIREGRESI §Stem.NilaiAi.
 */
export default function ProyekStemDetail({ profile }: { profile: AppUser }) {
  const { proyekId = '' } = useParams<{ proyekId: string }>()
  const [searchParams] = useSearchParams()
  const kelasParam = (searchParams.get('kelas') || '').trim()
  /** Kembali ke daftar proyek di menu Kokurikuler, dengan kelas yang sama. */
  const kembaliKe = `/akademik/kokurikuler/stem${kelasParam ? `?kelas=${encodeURIComponent(kelasParam)}` : ''}`
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const { wali } = kelasSaya(profile)
  const toast = useToast()

  const [proyek, setProyek] = useState<ProyekStem | null | undefined>(undefined)
  const [dplList, setDplList] = useState<Dpl[]>([])
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  /** siswaId → aspekId → skor */
  const [skor, setSkor] = useState<Record<string, Record<string, number | null>>>({})
  const [ubah, setUbah] = useState<Set<string>>(new Set())
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)
  /** Predikat per siswa untuk isi AI (D…A+). */
  const [predikatAi, setPredikatAi] = useState<Record<string, string>>({})
  const [sibukAi, setSibukAi] = useState<string | null>(null)
  const bolehAi = bolehGenerateAi(profile.uid)
  /** Panel bukti & penilaian AI dari bukti: siswa yang sedang dibuka. */
  const [panelBukti, setPanelBukti] = useState<string | null>(null)
  const [fotoBukti, setFotoBukti] = useState<Record<string, FotoBuktiStem[]>>({})
  const [sibukBukti, setSibukBukti] = useState<string | null>(null)
  const [galatBukti, setGalatBukti] = useState('')
  const [kualitasAi, setKualitasAi] = useState<KualitasAiStem>('seimbang')
  // Rubrik sesuai kebutuhan: id aspek, 'semua', atau null (tertutup).
  const [rubrikBuka, setRubrikBuka] = useState<string | null>(null)
  // Penyaring «hanya yang belum lengkap»: daftar siswa pada saat penyaring dinyalakan (agar baris tidak
  // menghilang saat nilainya sedang diketik).
  const [hanyaBelum, setHanyaBelum] = useState<Set<string> | null>(null)
  const tabelRef = useRef<HTMLTableElement>(null)
  const berkasRef = useRef<HTMLInputElement>(null)
  /** ID proyek yang datanya sudah termuat penuh; dipakai agar muat ulang yang gagal tidak mengosongkan halaman. */
  const dimuatUntuk = useRef<string | null>(null)
  const [hasilBukti, setHasilBukti] = useState<Record<string, HasilNilaiProyekBuktiAi>>({})

  const periode = useMemo(
    () =>
      periodeAk.ready
        ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester }
        : null,
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const rubrik: RubrikAspekStem[] = useMemo(() => {
    if (!proyek) return []
    if (proyek.rubrik && proyek.rubrik.length) return proyek.rubrik
    return (proyek.daftarNilai || []).map((nama, i) => ({
      id: `legacy_${i + 1}`,
      nama,
      deskripsiRentang: ['', '', '', ''] as [string, string, string, string],
    }))
  }, [proyek])

  const dplProyek = useMemo(
    () => (proyek?.dplId || []).map((id) => dplList.find((d) => d.id === id)).filter(Boolean) as Dpl[],
    [proyek?.dplId, dplList],
  )

  const bisaTulis = Boolean(proyek && !admin && wali.includes(proyek.kelas))
  const bisaBaca = Boolean(proyek && (admin || wali.includes(proyek.kelas)))

  const muat = useCallback(async () => {
    if (!proyekId) return
    setGalat('')
    try {
      const periodeOpts =
        periodeAk.ready
          ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester as '1' | '2' }
          : undefined
      // Sertakan kelas agar fallback query lolos rules (waliKelasSendiri)
      const p = await getProyekStemById(proyekId, {
        kelas: kelasParam || undefined,
        periode: periodeOpts,
      })
      setProyek(p)
      if (!p) {
        setGalat(
          kelasParam
            ? 'Proyek tidak ditemukan di kelas ini. Kembali ke daftar lalu buka ulang.'
            : 'Proyek tidak ditemukan atau tidak ada izin baca. Buka dari daftar proyek (bukan URL langsung).',
        )
        return
      }
      const [dpl, s, np] = await Promise.all([
        getDplByKelas(p.kelas),
        getSiswaList(p.kelas, { role: profile.role, kelasAmpu: [p.kelas] }),
        getNilaiProyekByProyek(p.id, p.kelas),
      ])
      setDplList(dpl)
      setSiswa(s)
      const map: Record<string, Record<string, number | null>> = {}
      for (const sw of s) map[sw.id] = {}
      for (const row of np) {
        map[row.siswaId] = { ...(map[row.siswaId] || {}), ...row.nilai }
      }
      setSkor(map)
      setUbah(new Set())
      dimuatUntuk.current = p.id
    } catch (e) {
      console.error(e)
      const msg = e instanceof Error ? e.message : String(e)
      const izin = /permission|insufficient|Missing or insufficient/i.test(msg)
      setGalat(
        izin
          ? 'Tidak ada izin membaca data proyek. Pastikan Anda wali kelas proyek ini, dan firestore.rules sudah di-deploy (proyek_stem, nilai_proyek_stem, dpl).'
          : 'Gagal memuat proyek. Periksa koneksi dan rules Firestore.',
      )
      // Muat ulang yang gagal (jaringan putus-sambung) tidak boleh membuang halaman yang sudah terisi.
      if (dimuatUntuk.current !== proyekId) setProyek(null)
    }
  }, [proyekId, kelasParam, profile.role, periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester])

  useEffect(() => {
    void muat()
  }, [muat])

  function setNilaiAspek(siswaId: string, aspekId: string, raw: string) {
    let v: number | null = null
    if (raw.trim() !== '') {
      const n = Math.round(Number(raw))
      if (Number.isFinite(n)) v = Math.max(0, Math.min(100, n))
    }
    setSkor((prev) => ({
      ...prev,
      [siswaId]: { ...(prev[siswaId] || {}), [aspekId]: v },
    }))
    setUbah((prev) => new Set(prev).add(siswaId))
  }

  async function simpanSemua() {
    if (!proyek || !periode || ubah.size === 0) return
    setSibuk(true)
    try {
      const ids = [...ubah]
      const items = ids.map((siswaId) => {
        const nilai = skor[siswaId] || {}
        // Pastikan semua aspek ada di objek (null jika kosong)
        const lengkap: Record<string, number | null> = {}
        for (const r of rubrik) lengkap[r.id] = nilai[r.id] ?? null

        // DPL otomatis dari rata-rata skor instrumen
        const level = levelDplDariNilaiStem(rataNilaiProyek(lengkap))
        const dpl =
          level == null
            ? []
            : dplProyek.map((d) => ({
                dplId: d.id,
                level,
                // Dirangkai dari alur BSKAP menurut subdimensi proyek ini. Salinan untuk pembacaan cepat saja;
                // deskripsi rapor selalu dihitung ulang dari level + subdimensi proyek.
                deskripsi: capaianDplProyek(proyek, d, level, BATAS_NILAI_DPL_DESKRIPSI),
              }))
        return { siswaId, nilai: lengkap, dpl }
      })

      // Satu batch (bukan puluhan setDoc berurutan): jaringan sekolah yang putus-sambung tidak lagi
      // menyisakan simpanan setengah jadi. ANTIREGRESI §Kokurikuler.SimpanBatch.
      await batasiWaktu(
        simpanNilaiProyekBanyak({
          proyekStemId: proyek.id,
          kelas: proyek.kelas,
          semester: periode.semester,
          tahunAjaran: periode.tahunAjaran,
          items,
        }),
        BATAS_WAKTU_SIMPAN_MS,
      )

      // Layar sudah memuat nilai yang baru saja disimpan; tidak perlu memuat ulang (muat ulang yang gagal
      // dulu membuat halaman tampak galat padahal data sudah tersimpan).
      setGalat('')
      setUbah(new Set())
      toast.show(
        `Nilai proyek tersimpan (${ids.length} siswa). Level DPL diisi otomatis dari rata-rata skor.`,
      )
    } catch (e) {
      console.error(e)
      const kode = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code?: unknown }).code) : ''
      if (e instanceof SimpanMelebihiWaktu) {
        toast.show(
          'Server belum membalas (koneksi lambat). Nilai di layar tidak hilang dan mungkin sudah masuk. Tunggu sebentar lalu tekan Simpan lagi (aman diulang).',
          true,
        )
      } else if (kode === 'permission-denied') {
        toast.show(
          'Tidak ada izin menyimpan nilai proyek. Pastikan Anda wali kelas proyek ini dan firestore.rules terbaru sudah di-deploy.',
          true,
        )
      } else {
        toast.show(
          'Gagal menyimpan nilai proyek (koneksi terganggu). Nilai di layar tidak hilang; tekan Simpan lagi (aman diulang).',
          true,
        )
      }
    } finally {
      setSibuk(false)
    }
  }


  const lengkap = (siswaId: string) => rubrik.length > 0 && rubrik.every((r) => skor[siswaId]?.[r.id] != null)

  function fokusSel(baris: number, kolom: number) {
    const el = tabelRef.current?.querySelector<HTMLInputElement>(
      `input[data-baris="${baris}"][data-kolom="${kolom}"]`,
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  /** Enter / panah bawah: siswa berikutnya pada aspek yang sama; Shift+Enter / panah atas: sebelumnya. */
  function tekanSel(e: KeyboardEvent<HTMLInputElement>, baris: number, kolom: number, jumlahBaris: number) {
    const mundur = (e.key === 'Enter' && e.shiftKey) || e.key === 'ArrowUp'
    const maju = (e.key === 'Enter' && !e.shiftKey) || e.key === 'ArrowDown'
    if (!mundur && !maju) return
    e.preventDefault()
    const tujuan = baris + (mundur ? -1 : 1)
    if (tujuan >= 0 && tujuan < jumlahBaris) fokusSel(tujuan, kolom)
  }

  /**
   * Tempel dari spreadsheet: beberapa angka (dipisah baris/tab) mengisi sel mulai dari sel yang aktif, ke
   * bawah menurut siswa yang tampil dan ke kanan menurut aspek. Hanya mengisi layar; tersimpan setelah Simpan.
   * Satu nilai saja memakai perilaku tempel bawaan.
   */
  function tempelSel(e: ClipboardEvent<HTMLInputElement>, baris: number, kolom: number, daftar: SiswaTahsin[]) {
    const teks = e.clipboardData.getData('text')
    if (!/[\t\n\r]/.test(teks.trim())) return
    e.preventDefault()
    const barisTeks = teks.replace(/\r/g, '').split('\n')
    while (barisTeks.length && barisTeks[barisTeks.length - 1].trim() === '') barisTeks.pop()
    const isi: [string, string, number][] = []
    let dilewati = 0
    let lebihBaris = 0
    let lebihKolom = 0
    barisTeks.forEach((rb, i) => {
      const sw = daftar[baris + i]
      if (!sw) {
        lebihBaris++
        return
      }
      rb.split('\t').forEach((tok, j) => {
        const asp = rubrik[kolom + j]
        if (!asp) {
          lebihKolom++
          return
        }
        const s = tok.trim().replace(',', '.')
        if (s === '') return
        const n = Number(s)
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          dilewati++
          return
        }
        isi.push([sw.id, asp.id, Math.round(n)])
      })
    })
    if (isi.length > 0) {
      setSkor((prev) => {
        const next = { ...prev }
        for (const [sid, aid, v] of isi) next[sid] = { ...(next[sid] || {}), [aid]: v }
        return next
      })
      setUbah((prev) => {
        const next = new Set(prev)
        for (const [sid] of isi) next.add(sid)
        return next
      })
    }
    const catatan = [
      dilewati ? `${dilewati} dilewati (bukan angka 0–100)` : '',
      lebihBaris ? `${lebihBaris} baris melebihi jumlah siswa diabaikan` : '',
      lebihKolom ? `${lebihKolom} kolom melebihi jumlah aspek diabaikan` : '',
    ].filter(Boolean)
    toast.show(
      `Tempel: ${isi.length} nilai terisi${catatan.length ? `; ${catatan.join('; ')}` : ''}. Tekan Simpan untuk menyimpan.`,
      isi.length === 0,
    )
  }

  /** Bahan berkas Excel (template/ekspor) dari keadaan layar saat ini. */
  function opsiExcel(mode: OpsiExcelNilai['mode']): OpsiExcelNilai | null {
    if (!proyek || !siswa) return null
    return {
      judul: proyek.judul,
      kelas: proyek.kelas,
      periodeLabel: periodeAk.label,
      aspek: rubrik.map((r) => ({ id: r.id, nama: r.nama, deskripsiRentang: [...r.deskripsiRentang] })),
      siswa: siswa.map((s) => ({ id: s.id, nama: s.nama, nis: s.nis || s.nipd || '' })),
      mode,
      skor,
      rata: (id) => rataNilaiProyek(Object.fromEntries(rubrik.map((r) => [r.id, skor[id]?.[r.id] ?? null]))),
      predikat: (n) => predikatDariNilaiStem(n),
    }
  }

  async function unduhExcel(mode: OpsiExcelNilai['mode']) {
    const o = opsiExcel(mode)
    if (!o || !proyek) return
    if (o.aspek.length === 0) {
      toast.show('Proyek ini belum punya aspek rubrik.', true)
      return
    }
    try {
      unduhBlob(await buatExcelNilaiProyek(o), namaFileNilai(mode, proyek.judul, proyek.kelas))
    } catch (e) {
      console.error(e)
      toast.show('Gagal membuat berkas Excel.', true)
    }
  }

  /** Impor dari Excel: hanya mengisi layar (sel kosong dilewati); tersimpan lewat «Simpan nilai». */
  async function imporExcel(f: File | undefined) {
    const o = opsiExcel('template')
    if (!f || !o) return
    try {
      const baris = await bacaExcelNilaiProyek(await f.arrayBuffer())
      const h = parseNilaiProyekRows(baris, o.aspek, o.siswa)
      if (h.galat) {
        toast.show(h.galat, true)
        return
      }
      if (h.isi.length > 0) {
        setSkor((prev) => {
          const next = { ...prev }
          for (const [sid, aid, v] of h.isi) next[sid] = { ...(next[sid] || {}), [aid]: v }
          return next
        })
        setUbah((prev) => {
          const next = new Set(prev)
          for (const [sid] of h.isi) next.add(sid)
          return next
        })
      }
      const catatan = [
        h.dilewati ? `${h.dilewati} sel dilewati (bukan angka 0–100${h.contohDilewati.length ? `, mis. ${h.contohDilewati.join('; ')}` : ''})` : '',
        h.siswaTakDikenal.length ? `${h.siswaTakDikenal.length} baris tidak cocok dengan siswa kelas ini (${h.siswaTakDikenal.slice(0, 3).join(', ')}${h.siswaTakDikenal.length > 3 ? ', …' : ''})` : '',
        h.aspekTakAda.length ? `kolom tidak ditemukan untuk aspek: ${h.aspekTakAda.join(', ')}` : '',
      ].filter(Boolean)
      toast.show(
        `Impor: ${h.isi.length} nilai terisi untuk ${h.siswaTerisi} siswa${catatan.length ? `; ${catatan.join('; ')}` : ''}. Tekan Simpan nilai untuk menyimpan.`,
        h.isi.length === 0,
      )
    } catch (e) {
      console.error(e)
      toast.show('Berkas tidak dapat dibaca. Gunakan berkas Excel (.xlsx) dari «Template nilai» atau «Ekspor nilai».', true)
    }
  }

  async function isiNilaiAi(siswaId: string, namaSiswa: string) {
    if (!bolehAi || !bisaTulis) {
      toast.show('Fitur AI tidak tersedia untuk akun Anda.', true)
      return
    }
    const predikat = (predikatAi[siswaId] || '').trim()
    if (!predikat) {
      toast.show('Pilih predikat (D … A+) dulu untuk siswa ini.', true)
      return
    }
    if (!rubrik.length) {
      toast.show('Proyek belum punya aspek rubrik.', true)
      return
    }
    setSibukAi(`${siswaId}:predikat`)
    try {
      const hasil = await generateNilaiProyekAi({
        predikat,
        namaSiswa,
        aspek: rubrik.map((r) => ({ id: r.id, nama: r.nama, mapel: r.mapel })),
      })
      setSkor((prev) => {
        const row = { ...(prev[siswaId] || {}) }
        for (const r of rubrik) {
          const n = hasil.nilai[r.id]
          if (typeof n === 'number' && Number.isFinite(n)) {
            row[r.id] = Math.max(0, Math.min(100, Math.round(n)))
          }
        }
        return { ...prev, [siswaId]: row }
      })
      setUbah((prev) => new Set(prev).add(siswaId))
      toast.show(`Nilai ${namaSiswa} diisi AI (Gemini, predikat ${predikat}). Simpan untuk menerapkan.`)
    } catch (e) {
      console.error(e)
      toast.show(e instanceof Error ? e.message : 'Gagal mengisi nilai lewat AI.', true)
    } finally {
      setSibukAi(null)
    }
  }

  async function bukaPanelBukti(siswaId: string) {
    if (panelBukti === siswaId) {
      setPanelBukti(null)
      return
    }
    setPanelBukti(siswaId)
    setGalatBukti('')
    if (!proyek || fotoBukti[siswaId]) return
    setSibukBukti(`${siswaId}:muat`)
    try {
      const f = await getFotoBukti(proyek.id, siswaId, proyek.kelas)
      setFotoBukti((prev) => ({ ...prev, [siswaId]: f }))
    } catch (e) {
      console.error(e)
      setGalatBukti('Gagal memuat foto bukti. Pastikan firestore.rules terbaru sudah di-deploy (proyek_stem_bukti_foto).')
    } finally {
      setSibukBukti(null)
    }
  }

  async function unggahBukti(siswaId: string, files: FileList | null) {
    if (!proyek || !bisaTulis || !files || files.length === 0) return
    setGalatBukti('')
    setSibukBukti(`${siswaId}:unggah`)
    let daftar = [...(fotoBukti[siswaId] ?? [])]
    let masuk = 0
    try {
      for (const file of Array.from(files)) {
        const slot = slotKosong(daftar)
        if (slot == null) {
          setGalatBukti(`Maksimal ${MAKS_FOTO_BUKTI_STEM} foto per siswa. Hapus foto lama dulu.`)
          break
        }
        const dataUrl = await kompresFotoBukti(file)
        await simpanFotoBukti({ proyekStemId: proyek.id, siswaId, kelas: proyek.kelas, slot, dataUrl })
        daftar = [
          ...daftar,
          { id: `${proyek.id}_${siswaId}_${slot}`, proyekStemId: proyek.id, siswaId, kelas: proyek.kelas, slot: String(slot), data: dataUrl },
        ].sort((a, b) => Number(a.slot) - Number(b.slot))
        masuk += 1
      }
      setFotoBukti((prev) => ({ ...prev, [siswaId]: daftar }))
      // Bukti berubah → hasil AI sebelumnya tidak lagi sesuai.
      if (masuk > 0) setHasilBukti((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== siswaId)))
      if (masuk > 0) toast.show(`${masuk} foto bukti tersimpan.`)
    } catch (e) {
      console.error(e)
      setGalatBukti(e instanceof Error ? e.message : 'Gagal mengunggah foto bukti.')
      setFotoBukti((prev) => ({ ...prev, [siswaId]: daftar }))
    } finally {
      setSibukBukti(null)
    }
  }

  async function hapusBukti(siswaId: string, slot: string) {
    if (!proyek || !bisaTulis) return
    if (!window.confirm('Hapus foto bukti ini?')) return
    setGalatBukti('')
    setSibukBukti(`${siswaId}:hapus`)
    try {
      await hapusFotoBukti(proyek.id, siswaId, slot)
      setFotoBukti((prev) => ({ ...prev, [siswaId]: (prev[siswaId] ?? []).filter((f) => f.slot !== slot) }))
      setHasilBukti((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== siswaId)))
    } catch (e) {
      console.error(e)
      setGalatBukti('Gagal menghapus foto bukti.')
    } finally {
      setSibukBukti(null)
    }
  }

  async function nilaiDariBukti(siswaId: string, namaSiswa: string, nilaiUlang: boolean) {
    if (!proyek || !bolehAi || !bisaTulis) {
      toast.show('Fitur AI tidak tersedia untuk akun Anda.', true)
      return
    }
    if (!rubrik.length) {
      toast.show('Proyek belum punya aspek rubrik.', true)
      return
    }
    setGalatBukti('')
    setSibukBukti(`${siswaId}:nilai`)
    try {
      const hasil = await nilaiProyekDariBuktiAi({ proyekId: proyek.id, siswaId, kualitas: kualitasAi, nilaiUlang })
      setHasilBukti((prev) => ({ ...prev, [siswaId]: hasil }))
      toast.show(`Usulan AI untuk ${namaSiswa} siap diperiksa. Klik «Terapkan skor» bila setuju.`)
    } catch (e) {
      console.error(e)
      setGalatBukti(e instanceof Error ? e.message : 'Gagal menilai dari bukti lewat AI.')
    } finally {
      setSibukBukti(null)
    }
  }

  function terapkanHasilBukti(siswaId: string, namaSiswa: string) {
    const hasil = hasilBukti[siswaId]
    if (!hasil) return
    setSkor((prev) => {
      const row = { ...(prev[siswaId] || {}) }
      for (const a of hasil.aspek) {
        if (!a.dinilaiAi || a.skor == null) continue
        if (!rubrik.some((r) => r.id === a.id)) continue
        row[a.id] = Math.max(0, Math.min(100, Math.round(a.skor)))
      }
      return { ...prev, [siswaId]: row }
    })
    setUbah((prev) => new Set(prev).add(siswaId))
    toast.show(`Skor usulan AI untuk ${namaSiswa} dimasukkan ke kolom nilai. Periksa, lalu Simpan.`)
  }

  if (proyek === undefined) {
    return (
      <div className="space-y-5">
        <PageHeader
          back={{ to: kembaliKe, label: 'Kokurikuler' }}
          title="Proyek STEM"
          subtitle="Memuat…"
        />
        <Spinner />
      </div>
    )
  }

  if (proyek === null) {
    return (
      <div className="space-y-5">
        <PageHeader
          back={{ to: kembaliKe, label: 'Kokurikuler' }}
          title="Proyek tidak dapat dibuka"
        />
        <Notice tone="error">
          {galat || 'Proyek STEM tidak ada, sudah dihapus, atau tidak ada izin baca.'}
        </Notice>
        <Link to={kembaliKe} className="text-[13px] font-medium text-muh-700 hover:underline">
          ← Kembali ke daftar proyek
        </Link>
      </div>
    )
  }

  if (!bisaBaca) {
    return (
      <div className="space-y-5">
        <PageHeader
          back={{ to: kembaliKe, label: 'Kokurikuler' }}
          title={proyek.judul}
        />
        <Notice tone="error">Anda tidak berhak melihat proyek kelas {proyek.kelas}.</Notice>
      </div>
    )
  }

  const tampil = siswa ? (hanyaBelum ? siswa.filter((sw) => hanyaBelum.has(sw.id)) : siswa) : []

  // Ringkasan tampilan (tidak disimpan): jumlah siswa lengkap dan rata-rata kelas per aspek.
  const jumlahLengkap = siswa ? siswa.filter((sw) => lengkap(sw.id)).length : 0
  const rataAspek = rubrik.map((r) => {
    const nilai = (siswa ?? [])
      .map((sw) => skor[sw.id]?.[r.id])
      .filter((v): v is number => typeof v === 'number')
    return {
      id: r.id,
      n: nilai.length,
      rata: nilai.length ? nilai.reduce((x, y) => x + y, 0) / nilai.length : null,
    }
  })
  const rataSiswaSemua = (siswa ?? [])
    .map((sw) => rataNilaiProyek(Object.fromEntries(rubrik.map((r) => [r.id, skor[sw.id]?.[r.id] ?? null]))))
    .filter((v): v is number => v != null)
  const rataKelas = rataSiswaSemua.length ? rataSiswaSemua.reduce((x, y) => x + y, 0) / rataSiswaSemua.length : null

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ to: kembaliKe, label: 'Kokurikuler' }}
        title={proyek.judul}
        subtitle={
          admin
            ? `Pantauan · Kelas ${proyek.kelas} · ${periodeAk.label}`
            : `Isi skor per siswa · Kelas ${proyek.kelas} · ${periodeAk.label}`
        }
      />

      {galat && <Notice tone="error">{galat}</Notice>}
      {bolehAi && !bisaTulis && (
        <Notice tone="warn">
          Fitur Isi AI hanya tampil untuk wali kelas proyek ini yang masuk dengan akun berperan guru (bukan admin) dan
          kelas {proyek.kelas} ada di daftar kelas wali akun tersebut. Akun admin hanya memantau.
        </Notice>
      )}

      {/* Ringkasan proyek */}
      <section className="card-soft space-y-2 p-4">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
          <span>{proyek.jumlahPertemuan || '—'} pertemuan</span>
          {proyek.tanggalMulai && (
            <span>
              {proyek.tanggalMulai}
              {proyek.tanggalSelesai ? ` – ${proyek.tanggalSelesai}` : ''}
            </span>
          )}
          <span>{rubrik.length} aspek instrumen</span>
          <span>{dplProyek.length} DPL terkait</span>
        </div>
        {proyek.deskripsi && (
          <p className="text-[13px] leading-relaxed text-slate-700">{proyek.deskripsi}</p>
        )}
        {dplProyek.length > 0 && (
          <div className="space-y-1 pt-1">
            <p className="text-[13px] text-muted">DPL diamati (level terisi otomatis dari rata-rata skor):</p>
            <ul className="space-y-0.5 text-[13px] text-slate-700">
              {dplProyek.map((d) => {
                const sub = subdimensiProyekUntukDpl(proyek, d)
                return (
                  <li key={d.id}>
                    <span className="font-medium">{d.nama}</span>
                    <span className="text-muted">
                      {' '}
                      — {sub.length > 0 ? sub.join(', ') : 'seluruh subdimensi'}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        <details className="pt-1">
          <summary className="cursor-pointer text-[13px] font-medium text-muh-700 hover:text-muh-800">
            Cara baca skor &amp; level DPL
          </summary>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            Skala instrumen:{' '}
            {STEM_NILAI_RANGE.map((r) => `${r.min}–${r.maks} ${r.label}`).join(' · ')}.
            Rata-rata skor otomatis mengisi level DPL:{' '}
            {DPL_LEVEL_LABEL.map((lab, i) => `${i + 1} = ${lab}`).join(' · ')}.
          </p>
        </details>
      </section>

      {!rubrik.length && (
        <Notice tone="warn">
          Proyek ini belum punya aspek rubrik penilaian. Edit proyek di daftar Kokurikuler → tab
          Instrumen, lalu kembali ke sini.
        </Notice>
      )}

      {siswa === null && <Spinner />}
      {siswa && siswa.length === 0 && <Notice tone="info">Belum ada data siswa di kelas ini.</Notice>}

      {siswa && siswa.length > 0 && rubrik.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="min-w-[14rem] flex-1 space-y-1.5">
              <p className="text-[14px] text-slate-700">
                <b className="tabular-nums text-slate-900">{jumlahLengkap}</b> dari {siswa.length} siswa lengkap pada{' '}
                {rubrik.length} aspek
              </p>
              <BilahProgres lengkap={jumlahLengkap} total={siswa.length} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MenuPilihan
                label="Berkas"
                items={[
                  { label: 'Unduh template nilai (.xlsx)', onClick: () => void unduhExcel('template') },
                  { label: 'Ekspor nilai saat ini (.xlsx)', onClick: () => void unduhExcel('ekspor') },
                  ...(bisaTulis ? [{ label: 'Impor dari file (.xlsx)', onClick: () => berkasRef.current?.click() }] : []),
                ]}
              />
              <input
                ref={berkasRef}
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                aria-label="Pilih berkas nilai Excel"
                onChange={(e) => {
                  void imporExcel(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <button type="button" className={btnGhostSm} onClick={() => setRubrikBuka('semua')}>
                Rubrik penilaian
              </button>
              <button
                type="button"
                aria-pressed={hanyaBelum !== null}
                className={`${btnGhostSm} ${hanyaBelum ? '!border-muh-300 !bg-muh-50 !text-muh-700' : ''}`}
                onClick={() =>
                  setHanyaBelum(
                    hanyaBelum ? null : new Set(siswa.filter((sw) => !lengkap(sw.id)).map((sw) => sw.id)),
                  )
                }
              >
                {hanyaBelum ? 'Tampilkan semua siswa' : 'Hanya yang belum lengkap'}
              </button>
            </div>
          </div>
          {bisaTulis && (
            <p className="hidden flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[13px] leading-relaxed text-muted md:flex">
              <Tombol>Enter</Tombol> atau <Tombol>↓</Tombol> pindah ke siswa berikutnya pada aspek yang sama.
              Angka dari Excel dapat ditempel (<Tombol>Ctrl</Tombol>+<Tombol>V</Tombol>) di sel mana pun, atau pakai
              menu <b>Berkas</b> untuk template dan impor file. Klik nama aspek untuk melihat rubriknya.
            </p>
          )}
          <div className="card-soft overflow-x-auto">
            <table ref={tabelRef} className="w-full min-w-[44rem] border-separate border-spacing-0 text-left text-[14px]">
              <thead className="text-[13px] font-semibold text-slate-600">
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-10 min-w-[9.5rem] border-b border-border bg-slate-50 px-2.5 py-3 align-bottom shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] md:min-w-[14rem] md:px-4"
                  >
                    Siswa
                  </th>
                  <th
                    colSpan={rubrik.length}
                    className="border-b border-l border-border bg-slate-50 px-3 py-2 text-center"
                  >
                    Skor aspek <span className="font-normal text-muted">· skala 0–100</span>
                  </th>
                  <th
                    colSpan={2}
                    className="border-b border-l border-border bg-muh-50 px-3 py-2 text-center text-muh-700"
                  >
                    Dihitung otomatis
                  </th>
                  {bolehAi && bisaTulis && (
                    <th
                      rowSpan={2}
                      className="min-w-[11rem] border-b border-l border-border bg-slate-50 px-2 py-2.5 text-center align-bottom"
                    >
                      <span className="block">Isi AI</span>
                      <span className="mt-0.5 block text-[13px] font-normal text-muted">predikat atau bukti</span>
                    </th>
                  )}
                </tr>
                <tr>
                  {rubrik.map((r, kolom) => (
                    <th
                      key={r.id}
                      className={`min-w-[7.5rem] border-b border-border bg-slate-50 px-2 py-2 text-center align-bottom ${
                        kolom === 0 ? 'border-l' : ''
                      }`}
                    >
                      <button
                        type="button"
                        className="group/asp mx-auto flex max-w-[10rem] flex-col items-center gap-0.5 rounded-md px-1.5 py-1 text-slate-800 transition hover:bg-white hover:text-muh-700"
                        title="Lihat rubrik aspek ini"
                        onClick={() => setRubrikBuka(r.id)}
                      >
                        <span className="text-center leading-snug">
                          {r.nama}
                          <IkonInfo className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-slate-400 group-hover/asp:text-muh-600" />
                        </span>
                        {r.mapel && <span className="text-[12px] font-normal leading-tight text-muted">{r.mapel}</span>}
                      </button>
                    </th>
                  ))}
                  <th className="min-w-[8rem] border-b border-l border-border bg-muh-50 px-2 py-2.5 text-center align-bottom">
                    Rata-rata
                  </th>
                  <th className="min-w-[10rem] border-b border-border bg-muh-50 px-2 py-2.5 text-center align-bottom">
                    DPL
                  </th>
                </tr>
              </thead>
              <tbody>
                {tampil.map((sw, baris) => {
                  const row = skor[sw.id] || {}
                  const rata = rataNilaiProyek(
                    Object.fromEntries(rubrik.map((r) => [r.id, row[r.id] ?? null])),
                  )
                  const level = levelDplDariNilaiStem(rata)
                  const predikat = predikatDariNilaiStem(rata)
                  const terisi = rubrik.filter((r) => row[r.id] != null).length
                  const noUrut = siswa.indexOf(sw) + 1
                  return (
                    <Fragment key={sw.id}>
                    <tr className="group transition-colors hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 min-w-[9.5rem] border-b border-border/70 bg-white px-2.5 py-2 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 md:min-w-[14rem] md:px-4">
                        <div className="flex items-center gap-2 md:gap-3">
                          <span className="w-5 shrink-0 text-right text-[13px] tabular-nums text-muted">{noUrut}</span>
                          <div className="min-w-0 flex-1">
                            <span className="block font-medium leading-snug text-slate-900">{sw.nama}</span>
                            {ubah.has(sw.id) && (
                              <span className="mt-0.5 block text-[12px] font-medium text-amber-800">Belum disimpan</span>
                            )}
                          </div>
                          {lengkap(sw.id) ? (
                            <span className="shrink-0 text-emerald-700" title="Semua aspek sudah terisi">
                              <IkonCentang />
                              <span className="sr-only">Semua aspek sudah terisi</span>
                            </span>
                          ) : (
                            terisi > 0 && (
                              <span
                                className="shrink-0 text-[12px] tabular-nums text-muted"
                                title={`${terisi} dari ${rubrik.length} aspek terisi`}
                              >
                                {terisi}/{rubrik.length}
                              </span>
                            )
                          )}
                        </div>
                      </td>
                      {rubrik.map((r, kolom) => (
                        <td
                          key={r.id}
                          className={`border-b border-border/70 px-2 py-2 text-center ${kolom === 0 ? 'border-l' : ''}`}
                        >
                          {bisaTulis ? (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              inputMode="numeric"
                              className={`h-9 w-[4.5rem] rounded-lg border px-1 text-center text-[14px] font-medium tabular-nums outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-muh-500 focus:ring-2 focus:ring-muh-500/20 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${kelasWarnaSkor(row[r.id])}`}
                              value={row[r.id] ?? ''}
                              placeholder="—"
                              aria-label={`${r.nama} — ${sw.nama}`}
                              data-baris={baris}
                              data-kolom={kolom}
                              onKeyDown={(e) => tekanSel(e, baris, kolom, tampil.length)}
                              onPaste={(e) => tempelSel(e, baris, kolom, tampil)}
                              onChange={(e) => setNilaiAspek(sw.id, r.id, e.target.value)}
                            />
                          ) : (
                            <span
                              className={`inline-flex h-9 w-[4.5rem] items-center justify-center rounded-lg border text-[14px] font-medium tabular-nums ${kelasWarnaSkor(row[r.id])}`}
                            >
                              {row[r.id] ?? '—'}
                            </span>
                          )}
                        </td>
                      ))}
                      <td className="border-b border-l border-border/70 bg-muh-50/50 px-3 py-2 text-center">
                        {rata != null ? (
                          <div className="flex items-center justify-center gap-2">
                            <span className="text-[15px] font-semibold tabular-nums text-slate-900">
                              {formatAngka(rata)}
                            </span>
                            <LencanaPredikat predikat={predikat} nilai={rata} />
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="border-b border-border/70 bg-muh-50/50 px-2 py-2 text-center">
                        <MeterDpl level={level} />
                      </td>
                      {bolehAi && bisaTulis && (
                        <td className="border-b border-l border-border/70 px-2 py-2">
                          <div className="flex flex-col items-stretch gap-1 min-w-[10rem]">
                            <select
                              className={`${selectCls} w-full py-1 text-center text-[13px]`}
                              value={predikatAi[sw.id] ?? ''}
                              disabled={sibukAi != null}
                              aria-label={`Predikat AI — ${sw.nama}`}
                              onChange={(e) =>
                                setPredikatAi((prev) => ({ ...prev, [sw.id]: e.target.value }))
                              }
                            >
                              <option value="">Predikat…</option>
                              {PREDIKAT_NILAI_PROYEK.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className={`${btnGhostSm} w-full !px-1.5 !py-1 text-[13px]`}
                              disabled={sibukAi != null || !(predikatAi[sw.id] || '').trim()}
                              title="Isi skor aspek dari predikat lewat Gemini (tanpa bukti)"
                              onClick={() => void isiNilaiAi(sw.id, sw.nama)}
                            >
                              {sibukAi === `${sw.id}:predikat` ? '…' : 'Isi dari predikat'}
                            </button>
                            <button
                              type="button"
                              className={`${btnGhostSm} w-full !px-1.5 !py-1 text-[13px]`}
                              title="Unggah foto bukti karya dan nilai lewat Gemini"
                              onClick={() => void bukaPanelBukti(sw.id)}
                            >
                              {panelBukti === sw.id ? 'Tutup bukti' : 'Bukti & nilai AI'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                      {bolehAi && bisaTulis && panelBukti === sw.id && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={rubrik.length + 4} className="border-b border-border/70 px-3 py-3">
                            <PanelBuktiStem
                              nama={sw.nama}
                              rubrik={rubrik}
                              foto={fotoBukti[sw.id]}
                              hasil={hasilBukti[sw.id]}
                              sibuk={sibukBukti}
                              sibukKey={sw.id}
                              galat={galatBukti}
                              kualitas={kualitasAi}
                              onKualitas={setKualitasAi}
                              onUnggah={(f) => void unggahBukti(sw.id, f)}
                              onHapus={(slot) => void hapusBukti(sw.id, slot)}
                              onNilai={(ulang) => void nilaiDariBukti(sw.id, sw.nama, ulang)}
                              onTerapkan={() => terapkanHasilBukti(sw.id, sw.nama)}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="text-[13px] font-semibold text-slate-700">
                  <td className="sticky left-0 z-10 bg-slate-50 px-2.5 py-2.5 text-slate-600 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] md:px-4">
                    <span className="pl-7 md:pl-8">Rata kelas</span>
                  </td>
                  {rataAspek.map((a, kolom) => (
                    <td
                      key={a.id}
                      className={`bg-slate-50 px-2 py-2.5 text-center tabular-nums ${kolom === 0 ? 'border-l border-border' : ''}`}
                      title={`${a.n} dari ${siswa.length} siswa terisi`}
                    >
                      {formatAngka(a.rata, 1)}
                    </td>
                  ))}
                  <td className="border-l border-border bg-muh-50 px-3 py-2.5 text-center tabular-nums">
                    {formatAngka(rataKelas, 1)}
                  </td>
                  <td className="bg-muh-50" />
                  {bolehAi && bisaTulis && <td className="border-l border-border bg-slate-50" />}
                </tr>
              </tfoot>
            </table>
          </div>

          {bisaTulis && (
            <div className="card-soft sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-3 px-4 py-3 md:bottom-3">
              <button
                type="button"
                className={btnPrimary}
                disabled={sibuk || ubah.size === 0}
                onClick={() => void simpanSemua()}
              >
                {sibuk
                  ? 'Menyimpan…'
                  : ubah.size
                    ? `Simpan (${ubah.size} siswa)`
                    : 'Simpan nilai'}
              </button>
              {ubah.size > 0 && (
                <button
                  type="button"
                  className={btnGhost}
                  disabled={sibuk}
                  onClick={() => void muat()}
                >
                  Batalkan
                </button>
              )}
              <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted">
                {ubah.size > 0
                  ? 'Ada perubahan belum disimpan. Menyimpan juga mengisi level DPL dari rata-rata skor.'
                  : 'Ubah skor di tabel, lalu simpan. Level DPL terisi otomatis dari rata-rata.'}
              </p>
            </div>
          )}
          {admin && (
            <Notice tone="info">Mode pantauan — hanya wali kelas yang mengisi nilai proyek.</Notice>
          )}
        </>
      )}

      <Laci
        buka={rubrikBuka !== null}
        onTutup={() => setRubrikBuka(null)}
        judul={rubrikBuka === 'semua' ? 'Rubrik penilaian' : 'Rubrik aspek'}
      >
        <div className="space-y-6">
          {(rubrikBuka === 'semua' ? rubrik : rubrik.filter((r) => r.id === rubrikBuka)).map((r) => (
            <section key={r.id}>
              <h3 className="text-[16px] font-semibold text-slate-900">{r.nama}</h3>
              <ul className="mt-2 space-y-2">
                {STEM_NILAI_RANGE.map((rg, i) => (
                  <li
                    key={rg.label}
                    className="rounded-lg border border-border bg-white px-3.5 py-2.5 text-[14px] leading-relaxed text-slate-700"
                  >
                    <span className="font-semibold text-slate-900">
                      {rg.min}–{rg.maks} {rg.label}
                    </span>
                    {': '}
                    {r.deskripsiRentang[i] || <span className="text-muted">belum ada deskripsi</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Laci>

      {toast.node}
    </div>
  )
}

const KUALITAS_LABEL: Record<KualitasAiStem, string> = {
  hemat: 'Hemat (paling murah)',
  seimbang: 'Seimbang (disarankan)',
  akurat: 'Akurat (paling teliti, paling mahal)',
}

/** Panel bukti foto + penilaian AI dari bukti untuk satu siswa. AI hanya mengusulkan; tidak menyimpan nilai. */
function PanelBuktiStem(props: {
  nama: string
  rubrik: RubrikAspekStem[]
  foto: FotoBuktiStem[] | undefined
  hasil: HasilNilaiProyekBuktiAi | undefined
  sibuk: string | null
  sibukKey: string
  galat: string
  kualitas: KualitasAiStem
  onKualitas: (k: KualitasAiStem) => void
  onUnggah: (f: FileList | null) => void
  onHapus: (slot: string) => void
  onNilai: (ulang: boolean) => void
  onTerapkan: () => void
}) {
  const { nama, foto, hasil, sibuk, sibukKey, galat } = props
  const mukaSibuk = sibuk != null && sibuk.startsWith(`${sibukKey}:`)
  const aksi = mukaSibuk ? sibuk.split(':')[1] : ''
  const jumlah = foto?.length ?? 0
  const penuh = jumlah >= MAKS_FOTO_BUKTI_STEM
  return (
    <div className="space-y-3 text-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">Bukti karya — {nama}</p>
        <p className="text-[13px] text-muted">
          {jumlah}/{MAKS_FOTO_BUKTI_STEM} foto. Foto dikompres otomatis; pastikan karya dan tulisan terlihat jelas.
        </p>
      </div>

      {foto === undefined && aksi === 'muat' && <Spinner />}
      {foto && foto.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {foto.map((f) => (
            <figure key={f.id} className="relative">
              <img
                src={f.data}
                alt={`Bukti ${f.slot} — ${nama}`}
                className="h-24 w-24 rounded-lg border border-border object-cover"
              />
              <button
                type="button"
                className="absolute right-1 top-1 rounded bg-white/90 px-1.5 text-[13px] font-semibold text-rose-700 shadow"
                disabled={mukaSibuk}
                aria-label={`Hapus bukti ${f.slot}`}
                onClick={() => props.onHapus(f.slot)}
              >
                ✕
              </button>
            </figure>
          ))}
        </div>
      )}
      {foto && foto.length === 0 && (
        <p className="text-[13px] text-muted">Belum ada foto bukti untuk siswa ini.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`${btnGhostSm} cursor-pointer ${penuh || mukaSibuk || foto === undefined ? 'pointer-events-none opacity-50' : ''}`}
        >
          {aksi === 'unggah' ? 'Mengunggah…' : 'Tambah foto'}
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={penuh || mukaSibuk || foto === undefined}
            onChange={(e) => {
              props.onUnggah(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        <select
          className={`${selectCls} py-1 text-[13px]`}
          value={props.kualitas}
          disabled={mukaSibuk}
          aria-label="Tingkat mutu analisis AI"
          onChange={(e) => props.onKualitas(e.target.value as KualitasAiStem)}
        >
          {(Object.keys(KUALITAS_LABEL) as KualitasAiStem[]).map((k) => (
            <option key={k} value={k}>
              {KUALITAS_LABEL[k]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={btnPrimary}
          disabled={mukaSibuk || jumlah === 0}
          onClick={() => props.onNilai(false)}
        >
          {aksi === 'nilai' ? 'Menganalisis… (bisa beberapa menit)' : 'Nilai dari bukti'}
        </button>
        {hasil && (
          <button type="button" className={btnGhostSm} disabled={mukaSibuk} onClick={() => props.onNilai(true)}>
            Nilai ulang
          </button>
        )}
      </div>

      {galat && <Notice tone="error">{galat}</Notice>}

      {hasil && (
        <div className="space-y-2 rounded-lg border border-border bg-white p-3">
          {hasil.ringkasan && <p className="leading-relaxed text-slate-700">{hasil.ringkasan}</p>}
          <ul className="space-y-1.5">
            {hasil.aspek.map((a) => (
              <li key={a.id} className="rounded-md bg-slate-50 px-2.5 py-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-slate-800">{a.nama}</span>
                  {a.dinilaiAi && a.skor != null ? (
                    <span className="tabular-nums font-semibold text-slate-900">{a.skor}</span>
                  ) : (
                    <span className="text-[13px] text-amber-700">tidak dinilai AI — isi manual</span>
                  )}
                  {a.keyakinan && a.dinilaiAi && (
                    <span className="text-[13px] text-muted">keyakinan {a.keyakinan}</span>
                  )}
                  {a.perluDicek && (
                    <span className="rounded bg-amber-100 px-1.5 text-[13px] font-medium text-amber-800">
                      perlu Anda periksa
                    </span>
                  )}
                </div>
                <p className="text-[13px] leading-relaxed text-slate-600">
                  {a.dinilaiAi ? a.alasan : a.catatanMode}
                </p>
                {a.penyesuaian.length > 0 && (
                  <p className="text-[13px] text-muted">{a.penyesuaian.join(' ')}</p>
                )}
              </li>
            ))}
          </ul>
          {(hasil.kekuatan.length > 0 || hasil.poinPerbaikan.length > 0) && (
            <div className="grid gap-2 text-[13px] text-slate-600 sm:grid-cols-2">
              {hasil.kekuatan.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700">Kekuatan karya</p>
                  <ul className="list-disc pl-4">
                    {hasil.kekuatan.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {hasil.poinPerbaikan.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700">Yang dapat diperbaiki</p>
                  <ul className="list-disc pl-4">
                    {hasil.poinPerbaikan.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              className={btnPrimary}
              disabled={mukaSibuk || !hasil.aspek.some((a) => a.dinilaiAi && a.skor != null)}
              onClick={props.onTerapkan}
            >
              Terapkan skor ke kolom nilai
            </button>
            <p className="text-[13px] text-muted">
              {hasil.jumlahFoto} foto dianalisis
              {hasil.biaya ? ` · taksiran biaya ± Rp ${hasil.biaya.rp.toLocaleString('id-ID')}` : ''}
              {hasil.model ? ` · ${hasil.model}` : ''}. Skor baru tersimpan setelah tombol Simpan nilai proyek.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
