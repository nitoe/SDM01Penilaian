/**
 * Leger nilai kelas: satu tabel seluruh siswa × seluruh mapel untuk SLM / STS / SAS / Rapor.
 * Kolom tambahan: Total, Rata-rata, Peringkat kelas.
 * Akses (dua mode, `mode=kelas|mapel`):
 *  - `kelas` — wali kelas (kelas yang diwalikan, SELURUH mapel) dan admin (semua kelas).
 *  - `mapel` — guru bidang studi: hanya kelas dari `penugasan` dan HANYA kolom mapel yang
 *    diampunya di kelas itu (`aksesMapelAmpu`), sejalan dengan `lihatMapelKelas` di rules.
 *    Guru yang sekaligus wali kelas dapat berpindah mode.
 *    Tab Rapor mode mapel: tiap mapel dipecah jadi SLM | SAS | Rapor. SLM = SLM efektif (STS yang
 *    lebih tinggi sudah masuk ke SLM), sehingga tidak ada kolom STS (`komponenRaporMapel`).
 * Route: /akademik/leger?jenis=slm|sts|sas|rapor&kelas=…&mode=kelas|mapel
 *
 * - SLM / STS / SAS: nilai murni jenis itu (STS/SAS memakai hitungStsMapel + tpBobot cakupan).
 * - Rapor: nilai akhir mapel yang sama dengan cetak rapor semester (hitungSasMapel /
 *   nilaiSasMapel = gabungan SLM + STS efektif + SAS per TP, rata tertimbang bobot TP semester).
 *   Tab terpisah agar Leger SAS tetap murni (ANTIREGRESI §6).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { AppUser } from '../../types/user'
import type {
  JenisAsesmen,
  Mapel,
  NilaiAsesmenDoc,
  NilaiTpDoc,
  TujuanPembelajaran,
} from '../../types/akademik'
import {
  bobotEfektifPerTp,
  getCakupanTP,
  getMapelList,
  getNilaiAsesmenKelas,
  getNilaiTPKelas,
  getTPList,
  hitungNilaiAkhirMapel,
  hitungNilaiAkhirTP,
  mapelBerlakuDiTingkatan,
  tingkatanDariKelas,
  tpMasukSemester,
} from '../../lib/akademik'
import {
  hitungStsMapel,
  komponenRaporMapel,
  nilaiSasMapel,
  rincianNilaiTp,
} from '../../lib/asesmenRumus'
import { getSeniKelas, labelSeniBudaya } from '../../lib/seniKelas'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import { getSiswaList } from '../../lib/tahsinData'
import { kelasSaya } from '../../lib/kelasSaya'
import { isAdminRole, isGuruAkademikRole } from '../../lib/roles'
import { aksesMapelAmpu } from '../../lib/aksesAkademik'
import { SEMUA_KELAS, type SiswaTahsin } from '../../types/tahsin'
import { PageHeader } from '../../components/ui'
import Tabs from '../../components/Tabs'
import {
  batalkanPublikasiPeringkatRapor,
  getRaporPeringkatPublikasi,
  publikasikanPeringkatRapor,
  type RaporPeringkatPublikasi,
} from '../../lib/raporPeringkatPublikasi'
import {
  batalkanPublikasiCapaianRapor,
  getRaporCapaianPublikasi,
  publikasikanCapaianRapor,
  type RaporCapaianPublikasi,
} from '../../lib/raporCapaianPublikasi'
import { BackLink, Notice, Spinner, btnGhost, btnPrimary, btnWarn, inputCls, useToast } from './shared'

type JenisLeger = 'slm' | 'sts' | 'sas' | 'rapor'
/** `kelas` = leger wali/admin (seluruh mapel); `mapel` = leger guru bidang studi (mapel diampu saja). */
type ModeLeger = 'kelas' | 'mapel'

type NilaiSlmKelas = Record<string, Record<string, NilaiTpDoc>>
type NilaiAsesmenKelas = Record<string, Record<string, NilaiAsesmenDoc>>

interface SumberMapel {
  mapel: Mapel
  label: string
  tpList: TujuanPembelajaran[]
  /** SLM: nilai per TP; STS/SAS murni: nilai asesmen per TP */
  nilaiSlm?: NilaiSlmKelas
  nilaiAsesmen?: NilaiAsesmenKelas
  tpBobot?: Record<string, number> | null
  /** Semua TP semester ini — pool cadangan sama seperti rapor STS (raporSts.ts). */
  tpSemester?: TujuanPembelajaran[]
  /** Rapor (nilai akhir): bahan gabungan SLM + STS + SAS + cakupan SAS — sama raporSas. */
  nilaiSts?: NilaiAsesmenKelas
  nilaiSas?: NilaiAsesmenKelas
  cakupanSas?: Set<string>
}

function parseJenis(v: string | null): JenisLeger {
  if (v === 'sts' || v === 'sas' || v === 'rapor') return v
  return 'slm'
}

function labelJenis(j: JenisLeger): string {
  if (j === 'sts') return 'STS'
  if (j === 'sas') return 'SAS'
  if (j === 'rapor') return 'Rapor'
  return 'SLM'
}

function subJenis(j: JenisLeger): string {
  if (j === 'sts') return 'Ujian tengah semester — nilai per mapel dari TP cakupan'
  if (j === 'sas') return 'Ujian akhir semester — nilai per mapel dari TP cakupan (murni SAS)'
  if (j === 'rapor')
    return 'Nilai akhir rapor — gabungan SLM + STS + SAS per TP (sama dengan cetak rapor semester)'
  return 'Sumatif lingkup materi — rata-rata tertimbang TP per mapel'
}

/** Rata-rata dengan 2 digit desimal (mis. 87.25). */
function rataDuaDigit(angka: number[]): number | null {
  if (!angka.length) return null
  const sum = angka.reduce((a, b) => a + b, 0)
  return Math.round((sum / angka.length) * 100) / 100
}

/** Tampilkan angka rata-rata: selalu 2 digit di belakang koma. */
function fmtRata(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  return n.toFixed(2)
}

/** Nilai satu mapel untuk satu siswa (SLM). */
function nilaiSlmMapel(
  siswaId: string,
  tpList: TujuanPembelajaran[],
  nilai: NilaiSlmKelas | undefined,
  semester: string,
): number | null {
  if (!nilai || !tpList.length) return null
  const bobotTp = bobotEfektifPerTp(tpList, semester)
  return hitungNilaiAkhirMapel(
    tpList.map((tp) => {
      const slm = nilai[tp.id]?.[siswaId]?.slm
      return {
        nilai: slm == null ? null : hitungNilaiAkhirTP(slm, null, tp),
        bobot: bobotTp.get(tp.id) ?? 0,
      }
    }),
  )
}

/** Nilai satu mapel untuk satu siswa (STS/SAS murni). */
function nilaiAsesmenMapel(
  siswaId: string,
  tpList: TujuanPembelajaran[],
  nilai: NilaiAsesmenKelas | undefined,
  tpBobot: Record<string, number> | null | undefined,
  semester: string,
  tpSemester?: TujuanPembelajaran[],
): number | null {
  if (!nilai || !tpList.length) return null
  // Pool = semua TP semester, persis seperti rapor STS, agar leger & rapor tidak berbeda
  // (ANTIREGRESI §Peringkat-STS).
  return hitungStsMapel(tpList, nilai, siswaId, semester, tpSemester ?? tpList, tpBobot).nilaiAkhir
}

function dataRapor(src: SumberMapel) {
  return {
    slm: src.nilaiSlm ?? {},
    sts: src.nilaiSts ?? {},
    sas: src.nilaiSas ?? {},
    cakupanSas: src.cakupanSas ?? new Set<string>(),
  }
}

/**
 * Nilai satu mapel untuk satu siswa (Rapor = nilai akhir cetak rapor semester ganjil/genap).
 * Memakai `nilaiSasMapel` agar identik dengan `hitungSasMapel` di raporSas.ts.
 */
function nilaiRaporMapel(
  siswaId: string,
  src: SumberMapel,
  semester: string,
): number | null {
  const tpSemester = src.tpSemester ?? src.tpList
  if (!tpSemester.length) return null
  return nilaiSasMapel(tpSemester, dataRapor(src), siswaId, semester)
}

/** Peringkat padat dari skor (rata-rata). Nilai lebih tinggi = peringkat lebih baik.
 * Skor sama = peringkat sama; berikutnya naik 1 (1, 2, 2, 3 — tanpa lompatan).
 * Siswa tanpa nilai (null) tidak mendapat nomor peringkat.
 */
function hitungPeringkat(skorList: (number | null)[]): (number | null)[] {
  const indexed = skorList
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r != null && Number.isFinite(x.r as number)) as { r: number; i: number }[]
  indexed.sort((a, b) => b.r - a.r)
  const out: (number | null)[] = skorList.map(() => null)
  let rank = 0
  for (let k = 0; k < indexed.length; k++) {
    if (k === 0 || indexed[k].r < indexed[k - 1].r) {
      rank += 1
    }
    out[indexed[k].i] = rank
  }
  return out
}

/** Sub-judul kolom Leger Rapor guru bidang studi (tanpa STS: sudah masuk SLM). */
function SubKolomRapor() {
  return (
    <>
      <th className="border-l border-border/70 px-1.5 py-1 text-center font-semibold" title="SLM efektif (termasuk STS yang lebih tinggi)">
        SLM
      </th>
      <th className="px-1.5 py-1 text-center font-semibold" title="SAS pada TP cakupan SAS">
        SAS
      </th>
      <th className="border-r border-border/70 px-1.5 py-1 text-center font-semibold text-muh-700" title="Nilai akhir rapor semester">
        Rapor
      </th>
    </>
  )
}

function SelKomponenRapor({
  slm,
  sas,
  rapor,
  onRincian,
}: {
  slm: number | null
  sas: number | null
  rapor: number | null
  onRincian: () => void
}) {
  const ada = (n: number | null): n is number => n != null && Number.isFinite(n)
  return (
    <>
      <td className="border-l border-border/70 px-1.5 py-1.5 text-center tabular-nums text-slate-700">
        {ada(slm) ? Math.round(slm) : '–'}
      </td>
      <td className="px-1.5 py-1.5 text-center tabular-nums text-slate-700">{ada(sas) ? Math.round(sas) : '–'}</td>
      <td className="border-r border-border/70 px-1.5 py-1.5 text-center tabular-nums text-slate-900">
        {ada(rapor) ? (
          <button
            type="button"
            className="rounded px-1 font-semibold underline decoration-dotted underline-offset-2 hover:bg-muh-50"
            title="Lihat rincian perhitungan"
            onClick={onRincian}
          >
            {Math.round(rapor)}
          </button>
        ) : (
          '–'
        )}
      </td>
    </>
  )
}

function FooterKomponenRapor({ slm, sas, rapor }: { slm: string; sas: string; rapor: string }) {
  return (
    <>
      <td className="border-l border-border/70 px-1.5 py-2 text-center font-semibold text-slate-700">{slm}</td>
      <td className="px-1.5 py-2 text-center font-semibold text-slate-700">{sas}</td>
      <td className="border-r border-border/70 px-1.5 py-2 text-center font-bold text-muh-800">{rapor}</td>
    </>
  )
}

export default function Leger({ profile }: { profile: AppUser }) {
  const [params, setParams] = useSearchParams()
  const jenis = parseJenis(params.get('jenis'))
  const kelasParam = (params.get('kelas') || '').toUpperCase()
  const admin = isAdminRole(profile.role)

  /**
   * Stabilkan daftar kelas: `kelasSaya()` selalu mengembalikan array baru,
   * jadi jangan pakai referensi itu sebagai dependency useMemo/useEffect
   * (akan memicu muat ulang tak berujung / flicker spinner).
   */
  const waliKey = (profile.waliKelas ?? []).join('|')
  const kelasWali = useMemo<string[]>(() => {
    if (admin) return [...SEMUA_KELAS]
    return kelasSaya(profile).wali
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stabil lewat waliKey
  }, [admin, waliKey])

  /**
   * Kelas tempat guru bidang studi mengampu mapel (dari `penugasan`). Admin tidak memakai mode ini
   * (sudah melihat semua kelas). Peran harus guru akademik, sama dengan `tulisMapelKelas` di rules.
   */
  const penugasanKey = (profile.penugasan ?? []).map((p) => `${p.kelas}::${p.mapel}`).join('|')
  const kelasAmpu = useMemo<string[]>(() => {
    if (admin || !isGuruAkademikRole(profile.role)) return []
    return kelasSaya(profile).mengajar
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stabil lewat penugasanKey
  }, [admin, profile.role, penugasanKey])

  const bisaModeKelas = admin || kelasWali.length > 0
  const bisaModeMapel = kelasAmpu.length > 0
  const modeParam = params.get('mode')
  const mode: ModeLeger =
    modeParam === 'mapel' && bisaModeMapel
      ? 'mapel'
      : modeParam === 'kelas' && bisaModeKelas
        ? 'kelas'
        : bisaModeKelas
          ? 'kelas'
          : 'mapel'
  const kelasBoleh = mode === 'mapel' ? kelasAmpu : kelasWali
  const kelasBolehKey = kelasBoleh.join('|')

  const periodeAk = usePeriodeAkademik()
  const [kelas, setKelas] = useState(() => kelasParam || kelasBoleh[0] || '')
  const [sumber, setSumber] = useState<SumberMapel[] | null>(null)
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  const [galat, setGalat] = useState('')
  const [loading, setLoading] = useState(false)
  /** Rincian perhitungan nilai rapor satu siswa × satu mapel (tab Rapor). */
  const [detail, setDetail] = useState<{ siswaId: string; mapelIdx: number } | null>(null)
  /** Status publish 10 besar portal (hanya tab Rapor + mode kelas). */
  const [pubRank, setPubRank] = useState<RaporPeringkatPublikasi | null>(null)
  const [pubMemuat, setPubMemuat] = useState(false)
  const [pubMenyimpan, setPubMenyimpan] = useState(false)
  const [pubKonfirmasi, setPubKonfirmasi] = useState<'publish' | 'revoke' | null>(null)
  const [pubCap, setPubCap] = useState<RaporCapaianPublikasi | null>(null)
  const [capKonfirmasi, setCapKonfirmasi] = useState<'publish' | 'revoke' | null>(null)
  const [capMenyimpan, setCapMenyimpan] = useState(false)
  const toast = useToast()

  // Sinkron query kelas
  useEffect(() => {
    if (kelasParam && kelasParam !== kelas && kelasBoleh.includes(kelasParam)) {
      setKelas(kelasParam)
    }
  }, [kelasParam, kelas, kelasBoleh])

  // Kelas aktif harus termasuk daftar mode yang berlaku (mis. setelah ganti mode / URL lama).
  useEffect(() => {
    if (kelasBoleh.length && !kelasBoleh.includes(kelas)) setKelas(kelasBoleh[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stabil lewat kelasBolehKey
  }, [kelas, kelasBolehKey])

  /** Status publikasi 10 besar: hanya relevan tab Rapor + mode kelas (wali/admin). */
  const bisaPublishRank =
    jenis === 'rapor' && mode === 'kelas' && !!kelas && (admin || kelasWali.includes(kelas))

  useEffect(() => {
    if (!bisaPublishRank || !periodeAk.ready) {
      setPubRank(null)
      setPubKonfirmasi(null)
      return
    }
    let batal = false
    setPubMemuat(true)
    void Promise.all([
      getRaporPeringkatPublikasi(kelas, periodeAk.tahunAjaran, periodeAk.semester),
      getRaporCapaianPublikasi(kelas, periodeAk.tahunAjaran, periodeAk.semester),
    ])
      .then(([p, c]) => {
        if (!batal) {
          setPubRank(p)
          setPubCap(c)
        }
      })
      .catch((err) => {
        console.error(err)
        if (!batal) {
          setPubRank(null)
          setPubCap(null)
        }
      })
      .finally(() => {
        if (!batal) setPubMemuat(false)
      })
    return () => {
      batal = true
    }
  }, [bisaPublishRank, kelas, periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester])

  async function muatUlangPub() {
    if (!periodeAk.ready || !kelas) return
    try {
      const [p, c] = await Promise.all([
        getRaporPeringkatPublikasi(kelas, periodeAk.tahunAjaran, periodeAk.semester),
        getRaporCapaianPublikasi(kelas, periodeAk.tahunAjaran, periodeAk.semester),
      ])
      setPubRank(p)
      setPubCap(c)
    } catch (err) {
      console.error(err)
    }
  }

  async function jalankanPublishCap() {
    if (!periodeAk.ready || !kelas) return
    setCapMenyimpan(true)
    try {
      const nama = [profile.nama, profile.gelar].filter(Boolean).join(', ')
      const r = await publikasikanCapaianRapor({
        kelas,
        tahunAjaran: periodeAk.tahunAjaran,
        semester: periodeAk.semester as '1' | '2',
        profil: profile,
        namaPublisher: nama,
      })
      toast.show(`Capaian rapor semester kelas ${kelas} dipublikasikan (${r.nSiswa} siswa).`)
      setCapKonfirmasi(null)
      await muatUlangPub()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal mempublikasikan capaian.', true)
    } finally {
      setCapMenyimpan(false)
    }
  }

  async function jalankanRevokeCap() {
    if (!periodeAk.ready || !kelas) return
    setCapMenyimpan(true)
    try {
      await batalkanPublikasiCapaianRapor(
        kelas,
        periodeAk.tahunAjaran,
        periodeAk.semester as '1' | '2',
      )
      toast.show(`Publikasi capaian rapor kelas ${kelas} dibatalkan.`)
      setCapKonfirmasi(null)
      await muatUlangPub()
    } catch (err) {
      console.error(err)
      toast.show('Gagal membatalkan capaian.', true)
    } finally {
      setCapMenyimpan(false)
    }
  }

  async function jalankanPublishRank() {
    if (!periodeAk.ready || !kelas) return
    setPubMenyimpan(true)
    try {
      const nama = [profile.nama, profile.gelar].filter(Boolean).join(', ')
      const r = await publikasikanPeringkatRapor({
        kelas,
        tahunAjaran: periodeAk.tahunAjaran,
        semester: periodeAk.semester as '1' | '2',
        role: profile.role,
        namaPublisher: nama,
      })
      toast.show(
        `10 besar Leger Rapor kelas ${kelas} dipublikasikan ke portal (${r.nTop} baris).`,
      )
      setPubKonfirmasi(null)
      await muatUlangPub()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal mempublikasikan.', true)
    } finally {
      setPubMenyimpan(false)
    }
  }

  async function jalankanRevokeRank() {
    if (!periodeAk.ready || !kelas) return
    setPubMenyimpan(true)
    try {
      await batalkanPublikasiPeringkatRapor(
        kelas,
        periodeAk.tahunAjaran,
        periodeAk.semester as '1' | '2',
      )
      toast.show(`Publikasi 10 besar kelas ${kelas} dibatalkan di portal.`)
      setPubKonfirmasi(null)
      await muatUlangPub()
    } catch (err) {
      console.error(err)
      toast.show('Gagal membatalkan publikasi.', true)
    } finally {
      setPubMenyimpan(false)
    }
  }

  function gantiMode(next: ModeLeger) {
    const daftar = next === 'mapel' ? kelasAmpu : kelasWali
    const k = daftar.includes(kelas) ? kelas : daftar[0] || ''
    setKelas(k)
    const q = new URLSearchParams(params)
    q.set('mode', next)
    q.set('jenis', jenis)
    if (k) q.set('kelas', k)
    else q.delete('kelas')
    setParams(q, { replace: true })
  }

  function setJenis(next: JenisLeger) {
    const q = new URLSearchParams(params)
    q.set('jenis', next)
    setParams(q, { replace: true })
  }

  function gantiKelas(next: string) {
    setKelas(next)
    const q = new URLSearchParams(params)
    q.set('jenis', jenis)
    q.set('kelas', next)
    setParams(q, { replace: true })
  }

  useEffect(() => {
    if (!kelas || !periodeAk.ready) return
    // Jangan memuat kelas di luar hak mode aktif (URL lama/ketikan); efek di atas memperbaikinya.
    if (!kelasBoleh.includes(kelas)) return
    let batal = false
    setLoading(true)
    setSumber(null)
    setSiswa(null)
    setGalat('')
    setDetail(null)
    const semester = periodeAk.semester
    const tahunAjaran = periodeAk.tahunAjaran
    const tingkatan = tingkatanDariKelas(kelas)

    void (async () => {
      try {
        const [mapelList, siswaList, seni] = await Promise.all([
          getMapelList(),
          getSiswaList(kelas, { role: profile.role, kelasAmpu: [] }),
          getSeniKelas(kelas),
        ])
        if (batal) return
        const disiplinAktif = semester === '2' ? seni.genap : seni.ganjil
        // Mode mapel: HANYA mapel yang diampu di kelas ini (penugasan), bukan seluruh mapel kelas.
        const ampuDiKelas =
          mode === 'mapel'
            ? new Set(
                aksesMapelAmpu(profile, mapelList)
                  .filter((x) => x.kelas === kelas)
                  .map((x) => x.mapel),
              )
            : null
        const mapelBerlaku = mapelList
          .filter((m) => mapelBerlakuDiTingkatan(m, tingkatan))
          .filter((m) => !ampuDiKelas || ampuDiKelas.has(m.nama))
          .sort((a, b) => (a.urutan ?? 0) - (b.urutan ?? 0) || a.nama.localeCompare(b.nama, 'id'))

        const sumberMapel: SumberMapel[] = await Promise.all(
          mapelBerlaku.map(async (m) => {
            const label =
              m.nama === 'Seni Budaya' ? labelSeniBudaya(disiplinAktif) : m.nama

            if (jenis === 'slm') {
              const [tpList, nilai] = await Promise.all([
                getTPList(m.nama, kelas),
                getNilaiTPKelas({ mapel: m.nama, kelas, semester, tahunAjaran }),
              ])
              return {
                mapel: m,
                label,
                tpList: tpList.filter((tp) => tpMasukSemester(tp, semester)),
                nilaiSlm: nilai,
              }
            }

            // Nilai Rapor = bahan yang sama dengan muatSumberSas di raporSas.ts
            if (jenis === 'rapor') {
              const [tpList, cakupan, slm, sts, sas] = await Promise.all([
                getTPList(m.nama, kelas),
                getCakupanTP({ mapel: m.nama, kelas, semester, tahunAjaran, jenis: 'sas' }),
                getNilaiTPKelas({ mapel: m.nama, kelas, semester, tahunAjaran }),
                getNilaiAsesmenKelas({ jenis: 'sts', mapel: m.nama, kelas, semester, tahunAjaran }),
                getNilaiAsesmenKelas({ jenis: 'sas', mapel: m.nama, kelas, semester, tahunAjaran }),
              ])
              const semesterTp = tpList.filter((tp) => tpMasukSemester(tp, semester))
              return {
                mapel: m,
                label,
                tpList: semesterTp,
                tpSemester: semesterTp,
                nilaiSlm: slm,
                nilaiSts: sts,
                nilaiSas: sas,
                cakupanSas: new Set(cakupan?.tpIds ?? []),
              }
            }

            // STS / SAS murni
            const j = jenis as JenisAsesmen
            const [tpList, cakupan, angka] = await Promise.all([
              getTPList(m.nama, kelas),
              getCakupanTP({ mapel: m.nama, kelas, semester, tahunAjaran, jenis: j }),
              getNilaiAsesmenKelas({ jenis: j, mapel: m.nama, kelas, semester, tahunAjaran }),
            ])
            const ids = new Set(cakupan?.tpIds ?? [])
            const semesterTp = tpList.filter((tp) => tpMasukSemester(tp, semester))
            const tampil = ids.size ? semesterTp.filter((tp) => ids.has(tp.id)) : semesterTp
            return {
              mapel: m,
              label,
              tpList: tampil,
              nilaiAsesmen: angka,
              tpBobot: cakupan?.tpBobot ?? null,
              tpSemester: semesterTp,
            }
          }),
        )
        if (batal) return
        setSiswa(siswaList)
        setSumber(sumberMapel)
      } catch (e) {
        console.error(e)
        if (!batal) setGalat('Gagal memuat leger. Periksa koneksi dan izin akses.')
      } finally {
        if (!batal) setLoading(false)
      }
    })()

    return () => {
      batal = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- profile stabil lewat penugasanKey/kelasBolehKey
  }, [
    kelas,
    jenis,
    mode,
    kelasBolehKey,
    penugasanKey,
    periodeAk.ready,
    periodeAk.semester,
    periodeAk.tahunAjaran,
    profile.role,
  ])

  if (!bisaModeKelas && !bisaModeMapel) {
    return (
      <div className="space-y-4">
        <BackLink to="/akademik">Akademik & Rapor</BackLink>
        <Notice tone="warn">
          Akun Anda belum ditetapkan sebagai wali kelas maupun pengampu mapel. Minta admin mengisi
          wali kelas atau penugasan mapel di Kelola Akun.
        </Notice>
      </div>
    )
  }

  if (!periodeAk.loading && !periodeAk.ready) {
    return (
      <div className="space-y-4">
        <BackLink to="/akademik">Akademik & Rapor</BackLink>
        <Notice tone="warn">
          Belum ada periode akademik yang dipilih. Minta admin membuat periode di Administrasi →
          Periode Akademik, lalu login ulang atau pilih periode di header.
        </Notice>
      </div>
    )
  }

  const tabItems = [
    { id: 'slm', label: 'SLM' },
    { id: 'sts', label: 'STS' },
    { id: 'sas', label: 'SAS' },
    { id: 'rapor', label: 'Rapor' },
  ]

  const semester = periodeAk.semester
  /** Leger Rapor guru bidang studi: kolom SLM | SAS | Rapor per mapel (tanpa STS — sudah di SLM). */
  const pecahRapor = mode === 'mapel' && jenis === 'rapor'
  const baris =
    sumber && siswa
      ? siswa.map((s) => {
          const nilaiPerMapel = sumber.map((src) => {
            if (jenis === 'slm') {
              return nilaiSlmMapel(s.id, src.tpList, src.nilaiSlm, semester)
            }
            if (jenis === 'rapor') {
              return nilaiRaporMapel(s.id, src, semester)
            }
            return nilaiAsesmenMapel(
              s.id,
              src.tpList,
              src.nilaiAsesmen,
              src.tpBobot,
              semester,
              src.tpSemester,
            )
          })
          // Komponen SLM/SAS hanya untuk tampilan; nilai rapor & peringkat tetap dari nilaiPerMapel.
          const komponen = pecahRapor
            ? sumber.map((src) =>
                komponenRaporMapel(src.tpSemester ?? src.tpList, dataRapor(src), s.id, semester),
              )
            : null
          const terisi = nilaiPerMapel.filter((n) => n != null && Number.isFinite(n)) as number[]
          const total = terisi.length ? terisi.reduce((a, b) => a + b, 0) : null
          const rata = rataDuaDigit(terisi)
          return { siswa: s, nilaiPerMapel, komponen, total, rata, nTerisi: terisi.length }
        })
      : []

  // Peringkat padat berdasarkan rata-rata mapel yang sudah terisi.
  // Semua siswa yang punya ≥1 nilai ikut diperingkat (termasuk yang belum lengkap).
  // Rata-rata dipakai (bukan total) agar jumlah mapel berbeda tetap sebanding
  // (ANTIREGRESI §Peringkat-Leger).
  const nMapelLengkap = baris.reduce((m, b) => Math.max(m, b.nTerisi), 0)
  const peringkat = hitungPeringkat(
    baris.map((b) => (b.nTerisi > 0 && b.rata != null ? b.rata : null)),
  )

  // Urutkan tampilan: peringkat naik, lalu nama
  const barisUrut = baris
    .map((b, i) => ({ ...b, peringkat: peringkat[i] }))
    .sort((a, b) => {
      if (a.peringkat == null && b.peringkat == null) return a.siswa.nama.localeCompare(b.siswa.nama, 'id')
      if (a.peringkat == null) return 1
      if (b.peringkat == null) return -1
      if (a.peringkat !== b.peringkat) return a.peringkat - b.peringkat
      return a.siswa.nama.localeCompare(b.siswa.nama, 'id')
    })

  const modeMapel = mode === 'mapel'
  /** Total & rata-rata hanya bermakna bila ada lebih dari satu mapel (mode kelas selalu). */
  const tampilTotal = !modeMapel || (sumber?.length ?? 0) > 1
  const namaMapelTampil = (sumber ?? []).map((src) => src.label).join(', ')
  const judul = modeMapel ? `Leger ${labelJenis(jenis)} — Mapel Diampu` : `Leger ${labelJenis(jenis)}`
  const sekolah = 'SD Muhammadiyah 01 Kukusan'

  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <PageHeader
          back={{ to: '/akademik', label: admin ? 'Pantauan Akademik' : 'Akademik & Rapor' }}
          title={admin ? `Rekap Leger ${labelJenis(jenis)}` : judul}
          subtitle={
            periodeAk.ready
              ? modeMapel
                ? `Periode ${periodeAk.label} · Nilai mapel yang Anda ampu saja, per kelas (guru bidang studi).`
                : `Periode ${periodeAk.label} · Capaian seluruh mapel dalam satu tabel (total, rata-rata, peringkat).`
              : 'Pilih periode di header atau login ulang.'
          }
        />
      </div>

      <div className="print:hidden">
        <Tabs
          items={tabItems}
          aktif={jenis}
          onUbah={(id) => setJenis(id as JenisLeger)}
          ariaLabel="Jenis leger"
        >
          <p className="mb-3 text-[13px] text-slate-600">
            <span className="font-semibold text-muh-700">{labelJenis(jenis)}</span>
            {' — '}
            {subJenis(jenis)}
          </p>
        </Tabs>
      </div>

      <div className="card-soft flex flex-wrap items-end gap-3 p-4 print:hidden">
        {bisaModeKelas && bisaModeMapel && (
          <div className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600">Tampilan</span>
            <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="Mode leger">
              {(
                [
                  { id: 'kelas', label: 'Kelas yang diwalikan' },
                  { id: 'mapel', label: 'Mapel yang diampu' },
                ] as { id: ModeLeger; label: string }[]
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={mode === o.id}
                  className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium ${
                    mode === o.id ? 'bg-muh-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                  onClick={() => gantiMode(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="block min-w-[140px]">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Kelas</span>
          <select
            className={inputCls}
            value={kelas}
            onChange={(e) => gantiKelas(e.target.value)}
          >
            {kelasBoleh.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnPrimary} onClick={() => window.print()}>
          Cetak
        </button>
        {bisaPublishRank && (
          <div className="flex flex-wrap items-center gap-2 border-l border-border pl-3">
            {pubMemuat ? (
              <span className="text-[12px] text-muted">Status portal…</span>
            ) : pubRank?.published ? (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[12px] font-medium text-emerald-800">
                10 besar: dipublikasikan
              </span>
            ) : (
              <span className="rounded-md bg-amber-50 px-2 py-1 text-[12px] font-medium text-amber-900">
                10 besar: belum di portal
              </span>
            )}
            {!pubRank?.published ? (
              <button
                type="button"
                className={btnPrimary}
                disabled={pubMenyimpan || loading || !siswa?.length}
                onClick={() => setPubKonfirmasi('publish')}
              >
                Publikasikan 10 besar
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={pubMenyimpan || loading || !siswa?.length}
                  onClick={() => setPubKonfirmasi('publish')}
                >
                  Perbarui publikasi
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  disabled={pubMenyimpan}
                  onClick={() => setPubKonfirmasi('revoke')}
                >
                  Batalkan
                </button>
              </>
            )}
            <span className="text-slate-300">|</span>
            {pubCap?.published ? (
              <span className="rounded-md bg-emerald-50 px-2 py-1 text-[12px] font-medium text-emerald-800">
                Capaian: dipublikasikan
              </span>
            ) : (
              <span className="rounded-md bg-amber-50 px-2 py-1 text-[12px] font-medium text-amber-900">
                Capaian: belum
              </span>
            )}
            {!pubCap?.published ? (
              <button
                type="button"
                className={btnGhost}
                disabled={capMenyimpan || loading}
                onClick={() => setCapKonfirmasi('publish')}
              >
                Publikasikan capaian
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={btnGhost}
                  disabled={capMenyimpan || loading}
                  onClick={() => setCapKonfirmasi('publish')}
                >
                  Perbarui capaian
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  disabled={capMenyimpan}
                  onClick={() => setCapKonfirmasi('revoke')}
                >
                  Batalkan capaian
                </button>
              </>
            )}
            <Link
              to="/akademik/publikasi-peringkat-rapor"
              className="text-[12.5px] font-medium text-muh-700 underline-offset-2 hover:underline"
            >
              Halaman publikasi
            </Link>
          </div>
        )}
      </div>

      {toast.node}

      {bisaPublishRank && pubKonfirmasi === 'publish' && (
        <div className="card-soft space-y-2 border border-muh-200 bg-muh-50/40 p-4 print:hidden">
          <p className="text-[13px] text-slate-800">
            Publikasikan <strong>10 besar Leger Rapor</strong> kelas <strong>{kelas}</strong> ke portal
            orang tua? Ranking memakai <strong>rata-rata nilai akhir rapor</strong> yang sama dengan
            tabel di bawah (bukan nilai SAS murni). Portal hanya menyimpan snapshot — tidak menghitung
            ulang.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnPrimary}
              disabled={pubMenyimpan}
              onClick={() => void jalankanPublishRank()}
            >
              {pubMenyimpan ? 'Menyimpan…' : 'Ya, publikasikan'}
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={pubMenyimpan}
              onClick={() => setPubKonfirmasi(null)}
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {bisaPublishRank && pubKonfirmasi === 'revoke' && (
        <div className="card-soft space-y-2 border border-border bg-slate-50 p-4 print:hidden">
          <p className="text-[13px] text-slate-800">
            Sembunyikan 10 besar kelas <strong>{kelas}</strong> dari portal? Snapshot tetap tersimpan;
            publish ulang akan menimpa dengan data terbaru dari Leger ini.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnWarn}
              disabled={pubMenyimpan}
              onClick={() => void jalankanRevokeRank()}
            >
              {pubMenyimpan ? 'Menyimpan…' : 'Ya, batalkan publikasi'}
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={pubMenyimpan}
              onClick={() => setPubKonfirmasi(null)}
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {bisaPublishRank && capKonfirmasi === 'publish' && (
        <div className="card-soft space-y-2 border border-muh-200 bg-muh-50/40 p-4 print:hidden">
          <p className="text-[13px] text-slate-800">
            Publikasikan <strong>capaian rapor semester</strong> kelas <strong>{kelas}</strong>? Kalimat
            capaian dari <strong>nilai akhir rapor</strong> (Leger tab Rapor) — bukan capaian STS, bukan
            lembar rapor lengkap.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={capMenyimpan} onClick={() => void jalankanPublishCap()}>
              {capMenyimpan ? 'Menyimpan…' : 'Ya, publikasikan capaian'}
            </button>
            <button type="button" className={btnGhost} disabled={capMenyimpan} onClick={() => setCapKonfirmasi(null)}>
              Batal
            </button>
          </div>
        </div>
      )}

      {bisaPublishRank && capKonfirmasi === 'revoke' && (
        <div className="card-soft space-y-2 border border-border bg-slate-50 p-4 print:hidden">
          <p className="text-[13px] text-slate-800">
            Sembunyikan capaian rapor semester kelas <strong>{kelas}</strong> dari portal?
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnWarn} disabled={capMenyimpan} onClick={() => void jalankanRevokeCap()}>
              {capMenyimpan ? 'Menyimpan…' : 'Ya, batalkan capaian'}
            </button>
            <button type="button" className={btnGhost} disabled={capMenyimpan} onClick={() => setCapKonfirmasi(null)}>
              Batal
            </button>
          </div>
        </div>
      )}

      {galat && <Notice tone="error">{galat}</Notice>}

      {loading || !sumber || !siswa ? (
        <Spinner />
      ) : siswa.length === 0 ? (
        <Notice>Tidak ada siswa aktif di kelas {kelas}.</Notice>
      ) : modeMapel && sumber.length === 0 ? (
        <Notice tone="warn">
          Tidak ada mapel yang Anda ampu dan berlaku di kelas {kelas}. Periksa penugasan mapel di
          Kelola Akun (admin).
        </Notice>
      ) : (
        <article className="card-soft overflow-hidden print:border-0 print:shadow-none">
          <header className="border-b border-border px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{sekolah}</p>
            <h1 className="mt-1 text-[18px] font-semibold text-slate-900">{judul}</h1>
            <p className="mt-1 text-[12.5px] text-slate-700">
              Kelas {kelas}
              {modeMapel && <> · Mapel {namaMapelTampil}</>} · Semester {periodeAk.semester} · Tahun
              ajaran {periodeAk.tahunAjaran}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
              {pecahRapor ? (
                <>
                  Hanya mapel yang Anda ampu di kelas ini. <b>SLM</b> = rata-rata tertimbang bobot TP
                  dari SLM efektif (nilai STS yang lebih tinggi dari SLM sudah dimasukkan ke SLM
                  sebagai satu penugasan lagi, jadi STS tidak ditampilkan terpisah). <b>SAS</b> =
                  rata-rata SAS pada TP yang masuk cakupan SAS (yang ikut dihitung di rapor).{' '}
                  <b>Rapor</b> = nilai akhir mapel yang dicetak di rapor semester; penggabungan SLM dan
                  SAS dilakukan per TP sesuai bobot SLM/SAS masing-masing TP, sehingga tidak selalu
                  sama dengan SLM×75% + SAS×25% — klik nilai Rapor untuk melihat rinciannya. Peringkat
                  dari nilai Rapor; nilai sama = peringkat sama. Nilai kosong ditandai “–”.
                </>
              ) : modeMapel && !tampilTotal ? (
                <>
                  Hanya mapel yang Anda ampu di kelas ini.{' '}
                  {jenis === 'rapor'
                    ? 'Nilai = nilai akhir rapor mapel (gabungan SLM + STS efektif + SAS per TP, sama dengan cetak rapor semester); klik nilai untuk melihat rinciannya. '
                    : ''}
                  Peringkat = urutan nilai mapel ini di kelas (padat: nilai sama = peringkat sama,
                  berikutnya naik 1). Siswa tanpa nilai ditandai “–”. Rata-rata kelas tercantum di
                  baris terakhir.
                </>
              ) : jenis === 'rapor' ? (
                <>
                  Nilai per mapel = nilai akhir rapor (gabungan SLM + STS efektif + SAS per TP,
                  sama dengan yang dicetak di rapor semester). Total = jumlah nilai mapel yang terisi.
                  Rata-rata = rata-rata mapel yang terisi (2 digit desimal). Peringkat dihitung dari
                  rata-rata untuk semua siswa yang sudah punya nilai (termasuk yang belum lengkap);
                  rata-rata sama = peringkat sama (padat, tanpa lompatan). Penanda (n/
                  {nMapelLengkap}) di samping peringkat menunjukkan jumlah mapel yang sudah terisi.
                  Mapel tanpa nilai ditandai “–” dan tidak masuk total/rata-rata.
                </>
              ) : (
                <>
                  Total = jumlah nilai mapel yang terisi. Rata-rata = rata-rata mapel yang terisi (2
                  digit desimal). Peringkat dihitung dari rata-rata untuk semua siswa yang sudah
                  punya nilai (termasuk yang belum lengkap); rata-rata sama = peringkat sama (padat,
                  tanpa lompatan). Penanda (n/{nMapelLengkap}) di samping peringkat menunjukkan
                  jumlah mapel yang sudah terisi. Mapel tanpa nilai ditandai “–” dan tidak masuk
                  total/rata-rata.
                </>
              )}
            </p>
          </header>
          <div className="overflow-x-auto pb-3">
            <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
              <thead>
                {pecahRapor ? (
                  <>
                    <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                      <th rowSpan={2} className="sticky left-0 z-10 w-12 min-w-[3rem] bg-slate-50 py-2 pl-4 pr-2 align-bottom font-semibold">No</th>
                      <th rowSpan={2} className="sticky left-12 z-10 bg-slate-50 px-2 py-2 align-bottom font-semibold">Nama</th>
                      {sumber.map((src) => (
                        <th
                          key={src.mapel.nama}
                          colSpan={3}
                          className="border-x border-border/70 px-1.5 py-1.5 text-center font-semibold"
                          title={src.mapel.nama}
                        >
                          {src.label}
                        </th>
                      ))}
                      {tampilTotal && (
                        <>
                          <th rowSpan={2} className="px-2 py-2 text-center align-bottom font-semibold">Total</th>
                          <th rowSpan={2} className="px-2 py-2 text-center align-bottom font-semibold">Rata</th>
                        </>
                      )}
                      <th rowSpan={2} className="py-2 pl-2 pr-4 text-center align-bottom font-semibold">Peringkat</th>
                    </tr>
                    <tr className="border-b border-border bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      {sumber.map((src) => (
                        <SubKolomRapor key={src.mapel.nama} />
                      ))}
                    </tr>
                  </>
                ) : (
                <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                  <th className="sticky left-0 z-10 w-12 min-w-[3rem] bg-slate-50 py-2 pl-4 pr-2 font-semibold">No</th>
                  <th className="sticky left-12 z-10 bg-slate-50 px-2 py-2 font-semibold">Nama</th>
                  {sumber.map((src) => (
                    <th
                      key={src.mapel.nama}
                      className="px-1.5 py-2 text-center font-semibold"
                      title={src.mapel.nama}
                    >
                      <span className="mx-auto block max-w-[4.5rem] truncate">{src.label}</span>
                    </th>
                  ))}
                  {tampilTotal && (
                    <>
                      <th className="px-2 py-2 text-center font-semibold">Total</th>
                      <th className="px-2 py-2 text-center font-semibold">Rata</th>
                    </>
                  )}
                  <th className="py-2 pl-2 pr-4 text-center font-semibold">Peringkat</th>
                </tr>
                )}
              </thead>
              <tbody>
                {barisUrut.map((b, idx) => (
                  <tr
                    key={b.siswa.id}
                    className="border-b border-border/70 odd:bg-white even:bg-slate-50/40"
                  >
                    <td className="sticky left-0 z-10 w-12 min-w-[3rem] bg-inherit py-1.5 pl-4 pr-2 text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="sticky left-12 z-10 bg-inherit px-2 py-1.5 font-medium text-slate-800">
                      {b.siswa.nama}
                    </td>
                    {b.komponen
                      ? b.komponen.map((k, mi) => (
                          <SelKomponenRapor
                            key={sumber[mi].mapel.nama}
                            slm={k.slm}
                            sas={k.sas}
                            rapor={b.nilaiPerMapel[mi]}
                            onRincian={() => setDetail({ siswaId: b.siswa.id, mapelIdx: mi })}
                          />
                        ))
                      : b.nilaiPerMapel.map((n, mi) => (
                      <td
                        key={sumber[mi].mapel.nama}
                        className="px-1.5 py-1.5 text-center tabular-nums text-slate-800"
                      >
                        {n == null || !Number.isFinite(n) ? (
                          '–'
                        ) : jenis === 'rapor' ? (
                          <button
                            type="button"
                            className="rounded px-1 font-medium underline decoration-dotted underline-offset-2 hover:bg-muh-50"
                            title="Lihat rincian perhitungan"
                            onClick={() => setDetail({ siswaId: b.siswa.id, mapelIdx: mi })}
                          >
                            {Math.round(n)}
                          </button>
                        ) : (
                          Math.round(n)
                        )}
                      </td>
                    ))}
                    {tampilTotal && (
                      <>
                        <td className="px-2 py-1.5 text-center font-semibold tabular-nums text-slate-800">
                          {b.total == null ? '–' : Math.round(b.total)}
                        </td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-slate-700">
                          {fmtRata(b.rata)}
                        </td>
                      </>
                    )}
                    <td className="py-1.5 pl-2 pr-4 text-center font-semibold tabular-nums text-muh-800">
                      {b.peringkat == null ? (
                        '–'
                      ) : (
                        <span
                          title={
                            b.nTerisi > 0 && b.nTerisi < nMapelLengkap
                              ? `Peringkat berdasarkan rata-rata ${b.nTerisi} dari ${nMapelLengkap} mapel terisi`
                              : undefined
                          }
                        >
                          {b.peringkat}
                          {b.nTerisi > 0 && b.nTerisi < nMapelLengkap && (
                            <span className="ml-0.5 text-[9px] font-medium text-amber-700">
                              ({b.nTerisi}/{nMapelLengkap})
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-slate-50">
                  <td className="py-2 pl-4 pr-2" colSpan={2}>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Rata-rata kelas
                    </span>
                  </td>
                  {sumber.map((src, mi) => {
                    const angka = baris
                      .map((b) => b.nilaiPerMapel[mi])
                      .filter((n): n is number => n != null && Number.isFinite(n))
                    if (pecahRapor) {
                      const rataKomp = (ambil: (k: { slm: number | null; sas: number | null }) => number | null) =>
                        fmtRata(
                          rataDuaDigit(
                            baris
                              .map((b) => (b.komponen ? ambil(b.komponen[mi]) : null))
                              .filter((n): n is number => n != null && Number.isFinite(n)),
                          ),
                        )
                      return (
                        <FooterKomponenRapor
                          key={src.mapel.nama}
                          slm={rataKomp((k) => k.slm)}
                          sas={rataKomp((k) => k.sas)}
                          rapor={fmtRata(rataDuaDigit(angka))}
                        />
                      )
                    }
                    return (
                      <td key={src.mapel.nama} className="px-1.5 py-2 text-center font-semibold text-slate-700">
                        {fmtRata(rataDuaDigit(angka))}
                      </td>
                    )
                  })}
                  {tampilTotal && (
                    <>
                      <td className="px-2 py-2 text-center font-semibold text-slate-700">
                        {(() => {
                          const angka = baris
                            .map((b) => b.total)
                            .filter((n): n is number => n != null && Number.isFinite(n))
                          return angka.length
                            ? Math.round(angka.reduce((a, b) => a + b, 0) / angka.length)
                            : '–'
                        })()}
                      </td>
                      <td className="px-2 py-2 text-center text-[13px] font-bold text-muh-800">
                        {fmtRata(
                          rataDuaDigit(
                            baris
                              .map((b) => b.rata)
                              .filter((n): n is number => n != null && Number.isFinite(n)),
                          ),
                        )}
                      </td>
                    </>
                  )}
                  <td className="py-2 pl-2 pr-4" />
                </tr>
              </tfoot>
            </table>
          </div>
        </article>
      )}
      {detail && jenis === 'rapor' && sumber && siswa && (() => {
        const src = sumber[detail.mapelIdx]
        const sis = siswa.find((x) => x.id === detail.siswaId)
        if (!src || !sis) return null
        const tpSem = src.tpSemester ?? src.tpList
        const uraian = rincianNilaiTp(tpSem, dataRapor(src), sis.id, periodeAk.semester)
        const akhir = nilaiRaporMapel(sis.id, src, periodeAk.semester)
        const f = (v: number | null) => (v == null ? '–' : String(Math.round(v * 100) / 100).replace('.', ','))
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 print:hidden sm:items-center"
            role="dialog"
            aria-modal="true"
            onClick={() => setDetail(null)}
          >
            <div
              className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm font-semibold text-slate-900">
                {sis.nama} — {src.label}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Per TP: SLM efektif = SLM, ditambah STS bila lebih tinggi (satu penugasan lagi). Nilai TP = SLM efektif ×
                bobot SLM + SAS × bobot SAS (bila SAS dipakai). Nilai mapel = rata-rata tertimbang bobot TP (TP tanpa SLM
                tidak dihitung).
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-2 py-1.5">TP</th>
                      <th className="px-2 py-1.5 text-center">Bobot TP</th>
                      <th className="px-2 py-1.5 text-center">SLM (n)</th>
                      <th className="px-2 py-1.5 text-center">STS</th>
                      <th className="px-2 py-1.5 text-center">SLM efektif</th>
                      <th className="px-2 py-1.5 text-center">SAS</th>
                      <th className="px-2 py-1.5 text-center">SLM/SAS %</th>
                      <th className="px-2 py-1.5 text-center">Nilai TP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uraian.map((r) => (
                      <tr key={r.tpId} className="border-b border-border/70" title={r.namaTp}>
                        <td className="px-2 py-1.5 font-medium text-slate-800">TP {r.nomorTp ?? '–'}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums">{r.bobotTp > 0 ? f(r.bobotTp) : '0 (tidak dihitung)'}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums">
                          {f(r.slm)}
                          {r.slm != null && <span className="text-muted"> ({r.jumlahSumber})</span>}
                        </td>
                        <td className="px-2 py-1.5 text-center tabular-nums">
                          {f(r.sts)}
                          {r.sts != null && (
                            <span className="text-muted">{r.stsDipakai ? ' ✓' : ' (tidak dipakai)'}</span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-center tabular-nums">{f(r.slmEfektif)}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums">
                          {f(r.sasTercatat)}
                          {r.sasTercatat != null && (
                            <span className="text-muted">{r.sasDipakai ? ' ✓' : ' (belum masuk cakupan SAS)'}</span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-muted">
                          {r.bobotSlm}/{r.bobotSas}
                        </td>
                        <td className="px-2 py-1.5 text-center font-semibold tabular-nums">
                          {r.akhir == null ? (r.slm == null ? 'SLM kosong' : '–') : r.akhir}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-sm font-semibold">Nilai rapor mapel: {akhir == null ? '–' : akhir}</p>
              <button
                type="button"
                className="mt-3 w-full rounded-lg border border-border px-3 py-2 text-sm font-medium"
                onClick={() => setDetail(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
