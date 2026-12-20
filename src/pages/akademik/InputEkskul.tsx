import { useCallback, useEffect, useMemo, useState } from 'react'
import Tabs, { type TabItem } from '../../components/Tabs'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaAktifSemua, getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import {
  getEkskulSiswaByEkskul,
  getEkskulSiswaKelas,
  hapusEkskulSiswa,
  simpanEkskulSiswaBanyak,
} from '../../lib/raporData'
import {
  ajukanPengampu,
  ekskulSayaAmpu,
  getEkskulMasterLengkap,
  getPengajuanSaya,
  hapusPengajuan,
  simpanDeskripsiCapaian,
} from '../../lib/ekskul'
import { isAdminRole } from '../../lib/roles'
import { SEMUA_KELAS, type SiswaTahsin } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import type {
  DeskripsiCapaianTemplate,
  EkskulSiswa,
  Ekstrakurikuler,
  LevelEkskul,
  PredikatEkskul,
} from '../../types/raporData'
import {
  BATAS_EKSKUL_DESKRIPSI,
  EKS_LEVEL_LABEL,
  PREDIKAT_EKSKUL,
  levelKePredikat,
  predikatKeLevel,
} from '../../types/raporData'
import { Notice, Spinner, btnGhost, btnPrimary, inputCls, selectCls, useToast } from './shared'

type TabUtama = 'kerja' | 'pengaturan'
type ModeHalaman = 'peserta' | 'nilai' | 'template' | 'rekap'

type BarisNilai = {
  siswaId: string
  nama: string
  kelas: string
  /** Dokumen ada di Firestore (sudah peserta). */
  docId?: string
  predikat: PredikatEkskul | ''
  deskripsi: string
  dirty: boolean
  /**
   * true bila siswaId tidak ada di roster aktif yang dimuat.
   * Field `nama` di dokumen ekstrakurikuler_siswa = nama KEGIATAN (bukan nama anak);
   * tanpa lookup roster, UI dulu menampilkan nama kegiatan sebagai "siswa" (bug Hizbul Wathan).
   */
  yatim: boolean
}

/**
 * Ekstrakurikuler — pengampu & wali kelas.
 *
 * Alur ideal (2026-12-07):
 * 1. **Peserta** — daftarkan anak yang mengikuti kegiatan (pengampu: lintas kelas).
 * 2. **Nilai** — tabel hanya nama peserta kegiatan itu; predikat → deskripsi dari template.
 * 3. **Template capaian** — pengampu (atau admin) menyetel teks C/B/A per kegiatan.
 * 4. **Rekap** — pantauan kelengkapan.
 *
 * Peserta baru disimpan level=4 (belum dinilai); rapor hanya mencetak level 1–3 + deskripsi terisi.
 */
export default function InputEkskul({ profile }: { profile: AppUser }) {
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const toast = useToast()

  // Stabilkan wali: kelasSaya() selalu return array baru → loop useCallback/useEffect
  const waliKey = (profile.waliKelas ?? []).join('|')
  const wali = useMemo(() => kelasSaya(profile).wali, [waliKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const [tabUtama, setTabUtama] = useState<TabUtama>('kerja')
  const [mode, setMode] = useState<ModeHalaman>('peserta')
  const [master, setMaster] = useState<Ekstrakurikuler[] | null>(null)
  const [pengajuanSaya, setPengajuanSaya] = useState<string[]>([])
  const [pengajuanStatus, setPengajuanStatus] = useState<Record<string, string>>({})
  const [pengajuanIdByEkskul, setPengajuanIdByEkskul] = useState<Record<string, string>>({})
  const [ekskulId, setEkskulId] = useState('')
  const [kelasFilter, setKelasFilter] = useState('')
  const [semuaSiswa, setSemuaSiswa] = useState<SiswaTahsin[] | null>(null)
  const [siswaKelas, setSiswaKelas] = useState<SiswaTahsin[] | null>(null)
  const [pesertaDocs, setPesertaDocs] = useState<EkskulSiswa[]>([])
  const [baris, setBaris] = useState<BarisNilai[]>([])
  const [centangPeserta, setCentangPeserta] = useState<Record<string, boolean>>({})
  const [templateDraft, setTemplateDraft] = useState<Record<PredikatEkskul, string>>({
    C: '',
    B: '',
    A: '',
  })
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const [galatNilai, setGalatNilai] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const periode = useMemo(
    () => (periodeAk.ready ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester } : null),
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const ampu = useMemo(() => (master ? ekskulSayaAmpu(master, profile.uid) : []), [master, profile.uid])
  const isPengampu = ampu.length > 0
  const isWali = wali.length > 0
  const bisaKelola = admin || isPengampu || isWali

  /** Kegiatan yang boleh dipilih: admin/wali semua aktif; pengampu murni hanya yang diampu. */
  const daftarPilih = useMemo(() => {
    if (!master) return []
    if (admin || isWali) return master.filter((m) => m.aktif)
    return ampu.filter((m) => m.aktif)
  }, [master, admin, isWali, ampu])

  const ekskulAktif = daftarPilih.find((e) => e.id === ekskulId) ?? null
  const isPengampuKegiatan = Boolean(ekskulAktif && (ekskulAktif.pengampuUids ?? []).includes(profile.uid))
  /** Admin, pengampu kegiatan, atau wali kelas — pengampu eksternal sering tanpa akun app. */
  const bisaUbahTemplate = admin || isPengampuKegiatan || isWali

  const kelasBolehFilter = useMemo(() => {
    if (admin || isPengampu) return SEMUA_KELAS as unknown as string[]
    return wali
  }, [admin, isPengampu, wali])

  useEffect(() => {
    setKelasFilter((prev) => {
      if (prev && kelasBolehFilter.includes(prev)) return prev
      return kelasBolehFilter[0] || ''
    })
  }, [kelasBolehFilter])

  const muatMaster = useCallback(async () => {
    try {
      const [m, aj] = await Promise.all([
        getEkskulMasterLengkap(),
        getPengajuanSaya(profile.uid).catch(() => []),
      ])
      setMaster(m)
      const pending = aj.filter((a) => a.status === 'pending')
      setPengajuanSaya(pending.map((a) => a.ekskulId))
      const status: Record<string, string> = {}
      const idMap: Record<string, string> = {}
      for (const a of aj) {
        status[a.ekskulId] = a.status
        if (a.status === 'pending' && a.id) idMap[a.ekskulId] = a.id
      }
      setPengajuanStatus(status)
      setPengajuanIdByEkskul(idMap)
    } catch (e) {
      console.error(e)
      setGalat('Gagal memuat daftar ekstrakurikuler. Periksa koneksi dan rules.')
    }
  }, [profile.uid])

  useEffect(() => {
    void muatMaster()
  }, [muatMaster])

  /** Roster siswa untuk tab Peserta (satu kelas). */
  useEffect(() => {
    if (!kelasFilter) {
      setSiswaKelas(null)
      return
    }
    let batal = false
    void (async () => {
      try {
        const s = await getSiswaList(kelasFilter, {
          role: profile.role,
          kelasAmpu: [...SEMUA_KELAS],
        })
        if (!batal) setSiswaKelas(s)
      } catch (err) {
        console.error(err)
        if (!batal) setSiswaKelas([])
      }
    })()
    return () => {
      batal = true
    }
  }, [kelasFilter, profile.role])

  /** Semua siswa aktif (resolusi nama + deteksi dokumen yatim di tab Nilai/Rekap). */
  useEffect(() => {
    // Wali juga butuh peta nama: dokumen ekskul menyimpan nama KEGIATAN di field `nama`,
    // bukan nama siswa. Tanpa roster, baris yatim tampil sebagai nama kegiatan (mis. «Hizbul Wathan»).
    if (!isPengampu && !admin && !isWali) return
    let batal = false
    void (async () => {
      try {
        const s = await getSiswaAktifSemua()
        if (!batal) setSemuaSiswa(s)
      } catch (err) {
        console.error(err)
        if (!batal) setSemuaSiswa([])
      }
    })()
    return () => {
      batal = true
    }
  }, [isPengampu, admin, isWali])

  const muatPesertaDocs = useCallback(async () => {
    if (!periode || !ekskulId) {
      setPesertaDocs([])
      setGalatNilai('')
      return
    }
    setMemuat(true)
    setGalatNilai('')
    try {
      let docs: EkskulSiswa[]
      if (isPengampuKegiatan || admin) {
        docs = await getEkskulSiswaByEkskul(ekskulId, periode)
      } else {
        const perKelas = await Promise.all(
          wali.map((k) => getEkskulSiswaKelas(k, periode, ekskulId)),
        )
        docs = perKelas.flat()
      }
      setPesertaDocs(docs)
    } catch (err) {
      console.error(err)
      setPesertaDocs([])
      setGalatNilai(
        'Gagal memuat peserta. Pastikan Anda pengampu kegiatan ini atau wali kelas, dan rules/index sudah di-deploy.',
      )
    } finally {
      setMemuat(false)
    }
  }, [periode, ekskulId, isPengampuKegiatan, admin, wali])

  useEffect(() => {
    void muatPesertaDocs()
  }, [muatPesertaDocs])

  useEffect(() => {
    const namaMap = new Map<string, string>()
    for (const s of semuaSiswa ?? []) namaMap.set(s.id, s.nama)
    for (const s of siswaKelas ?? []) namaMap.set(s.id, s.nama)
    // Roster sudah dimuat (null = masih loading → jangan tandai yatim dulu).
    const rosterSiap = semuaSiswa !== null || siswaKelas !== null
    setBaris(
      pesertaDocs
        .map((d) => {
          const pred = levelKePredikat(d.level as LevelEkskul)
          const belum = d.level === 4 || !String(d.deskripsi ?? '').trim()
          const namaSiswa = namaMap.get(d.siswaId)
          // d.nama di Firestore = nama KEGIATAN ekskul, BUKAN nama anak — jangan dipakai fallback.
          const yatim = rosterSiap && !namaSiswa
          return {
            siswaId: d.siswaId,
            nama: namaSiswa || (yatim ? '(Siswa tidak ditemukan)' : d.siswaId),
            kelas: d.kelas,
            docId: d.id,
            predikat: (belum ? '' : pred || '') as PredikatEkskul | '',
            deskripsi: d.deskripsi || '',
            dirty: false,
            yatim,
          }
        })
        .sort((a, b) => {
          // Yatim di bawah daftar agar tidak mengganggu urutan abjad siswa nyata.
          if (a.yatim !== b.yatim) return a.yatim ? 1 : -1
          return a.kelas.localeCompare(b.kelas, 'id') || a.nama.localeCompare(b.nama, 'id')
        }),
    )
    const setIds = new Set(pesertaDocs.map((d) => d.siswaId))
    const c: Record<string, boolean> = {}
    for (const s of siswaKelas ?? []) c[s.id] = setIds.has(s.id)
    setCentangPeserta(c)
  }, [pesertaDocs, siswaKelas, semuaSiswa])


  /** Sinkron template draft saat kegiatan berubah. */
  useEffect(() => {
    if (!ekskulAktif) {
      setTemplateDraft({ C: '', B: '', A: '' })
      return
    }
    const d: Record<PredikatEkskul, string> = { C: '', B: '', A: '' }
    for (const t of ekskulAktif.deskripsiCapaian ?? []) {
      if (PREDIKAT_EKSKUL.includes(t.predikat)) d[t.predikat] = t.teks
    }
    setTemplateDraft(d)
  }, [ekskulAktif])

  function teksTemplate(predikat: PredikatEkskul): string {
    if (!ekskulAktif) return ''
    const t = (ekskulAktif.deskripsiCapaian ?? []).find((x) => x.predikat === predikat)
    return t?.teks ?? ''
  }

  async function ajukan(e: Ekstrakurikuler) {
    const ok = window.confirm(
      `Ajukan diri sebagai pengampu «${e.nama}»?\n\nPengajuan menunggu persetujuan admin. Anda bisa membatalkan selama status masih menunggu.`,
    )
    if (!ok) return
    setSibuk(true)
    try {
      await ajukanPengampu({
        ekskulId: e.id,
        ekskulNama: e.nama,
        uid: profile.uid,
        namaGuru: profile.nama || profile.email || profile.uid,
      })
      toast.show('Pengajuan terkirim. Menunggu persetujuan admin.')
      await muatMaster()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal mengajukan.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function batalkanPengajuan(idEkskul: string, namaKegiatan: string) {
    const id = pengajuanIdByEkskul[idEkskul]
    if (!id) {
      toast.show('Pengajuan tidak ditemukan. Muat ulang halaman.', true)
      return
    }
    if (!window.confirm(`Batalkan pengajuan pengampu «${namaKegiatan}»?`)) return
    setSibuk(true)
    try {
      await hapusPengajuan(id)
      toast.show('Pengajuan dibatalkan.')
      await muatMaster()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal membatalkan.', true)
    } finally {
      setSibuk(false)
    }
  }

  /** Simpan daftar peserta kelas filter: yang dicentang = peserta (level 4 bila baru). */
  async function simpanPesertaKelas() {
    if (!periode || !ekskulAktif || !siswaKelas) return
    setSibuk(true)
    try {
      const existing = new Map(
        pesertaDocs.filter((d) => d.kelas === kelasFilter).map((d) => [d.siswaId, d]),
      )
      const toSave: Parameters<typeof simpanEkskulSiswaBanyak>[1] = []
      const toDelete: string[] = []

      for (const s of siswaKelas) {
        const on = Boolean(centangPeserta[s.id])
        const prev = existing.get(s.id)
        if (on && !prev) {
          toSave.push({
            siswaId: s.id,
            kelas: s.kelas,
            ekskulId: ekskulAktif.id,
            nama: ekskulAktif.nama,
            level: 4,
            deskripsi: '',
            diisiOleh: profile.uid,
          })
        } else if (!on && prev) {
          toDelete.push(prev.id)
        }
      }

      if (toSave.length) await simpanEkskulSiswaBanyak(periode, toSave)
      for (const id of toDelete) await hapusEkskulSiswa(id)

      toast.show(
        toSave.length || toDelete.length
          ? `Peserta disimpan (+${toSave.length} / −${toDelete.length}).`
          : 'Tidak ada perubahan peserta.',
      )
      await muatPesertaDocs()
    } catch (err) {
      console.error(err)
      toast.show('Gagal menyimpan peserta. Periksa hak akses (pengampu/wali).', true)
    } finally {
      setSibuk(false)
    }
  }

  function ubahBaris(siswaId: string, patch: Partial<BarisNilai>) {
    setBaris((rows) =>
      rows.map((r) => {
        if (r.siswaId !== siswaId) return r
        const next = { ...r, ...patch, dirty: true }
        if (patch.predikat !== undefined && patch.predikat !== '') {
          const auto = teksTemplate(patch.predikat)
          if (auto && (patch.deskripsi === undefined || !r.dirty || r.deskripsi === teksTemplate(r.predikat as PredikatEkskul))) {
            next.deskripsi = auto
          } else if (patch.predikat && !next.deskripsi) {
            next.deskripsi = teksTemplate(patch.predikat)
          }
        }
        return next
      }),
    )
  }

  async function simpanNilai() {
    if (!periode || !ekskulAktif) return
    const dirty = baris.filter((b) => !b.yatim && b.dirty && b.predikat)
    if (!dirty.length) {
      toast.show('Tidak ada perubahan nilai untuk disimpan.', true)
      return
    }
    setSibuk(true)
    try {
      await simpanEkskulSiswaBanyak(
        periode,
        dirty.map((b) => ({
          siswaId: b.siswaId,
          kelas: b.kelas,
          ekskulId: ekskulAktif.id,
          nama: ekskulAktif.nama,
          level: predikatKeLevel(b.predikat as PredikatEkskul),
          deskripsi: b.deskripsi.trim(),
          diisiOleh: profile.uid,
        })),
      )
      toast.show(`${dirty.length} nilai tersimpan.`)
      await muatPesertaDocs()
    } catch (err) {
      console.error(err)
      toast.show('Gagal menyimpan nilai.', true)
    } finally {
      setSibuk(false)
    }
  }
  /** Hapus dokumen ekstrakurikuler_siswa yatim (siswaId tidak ada di roster aktif). */
  async function hapusBarisYatim(b: BarisNilai) {
    if (!b.docId) {
      toast.show('Dokumen tidak ditemukan.', true)
      return
    }
    const ok = window.confirm(
      `Hapus data ekskul untuk siswaId «${b.siswaId}» (kelas ${b.kelas})?\n\n` +
        'Baris ini bukan nama siswa di roster aktif — biasanya sisa data lama atau ID yang sudah diganti. ' +
        'Setelah dihapus, baris tidak muncul lagi di Nilai/Rekap.',
    )
    if (!ok) return
    setSibuk(true)
    try {
      await hapusEkskulSiswa(b.docId)
      toast.show('Dokumen yatim dihapus.')
      await muatPesertaDocs()
    } catch (err) {
      console.error(err)
      toast.show('Gagal menghapus dokumen. Periksa hak akses.', true)
    } finally {
      setSibuk(false)
    }
  }


  async function simpanTemplate() {
    if (!ekskulAktif) return
    if (!bisaUbahTemplate) {
      toast.show('Hanya pengampu, wali kelas, atau admin yang dapat mengubah template capaian.', true)
      return
    }
    setSibuk(true)
    try {
      const templates: DeskripsiCapaianTemplate[] = PREDIKAT_EKSKUL.map((p) => ({
        predikat: p,
        teks: templateDraft[p].trim().slice(0, BATAS_EKSKUL_DESKRIPSI),
      })).filter((t) => t.teks)
      await simpanDeskripsiCapaian(ekskulAktif.id, templates)
      toast.show('Template capaian tersimpan.')
      await muatMaster()
    } catch (err) {
      console.error(err)
      toast.show('Gagal menyimpan template. Pastikan rules terbaru sudah di-deploy.', true)
    } finally {
      setSibuk(false)
    }
  }

  const bisaDiajukan = useMemo(() => {
    if (!master) return []
    return master.filter((m) => m.aktif && !(m.pengampuUids ?? []).includes(profile.uid))
  }, [master, profile.uid])

  const tabUtamaItems: TabItem[] = [
    { id: 'kerja', label: 'Kerja' },
    { id: 'pengaturan', label: 'Pengaturan' },
  ]
  const tabItems: TabItem[] = [
    { id: 'peserta', label: 'Peserta' },
    { id: 'nilai', label: 'Nilai' },
    { id: 'rekap', label: 'Rekap' },
  ]
  const tabAturItems: TabItem[] = [
    { id: 'pengampu', label: 'Ajukan pengampu' },
    { id: 'template', label: 'Template capaian' },
  ]

  const barisNyata = baris.filter((b) => !b.yatim)
  const nYatim = baris.filter((b) => b.yatim).length
  const nDirty = barisNyata.filter((b) => b.dirty).length
  const nSudahNilai = barisNyata.filter((b) => b.predikat && b.deskripsi.trim()).length

  return (
    <div className="space-y-5">
      <PageHeader
        back={{
          to: admin ? '/admin' : isWali || isPengampu ? '/akademik' : '/',
          label: admin ? 'Administrasi' : isWali || isPengampu ? 'Akademik & Rapor' : 'Beranda',
        }}
        title="Ekstrakurikuler"
        subtitle={
          admin
            ? 'Tab Kerja: peserta & nilai. Tab Pengaturan: pengampu & template.'
            : 'Tab Kerja untuk peserta/nilai harian. Tab Pengaturan (ajukan pengampu, template) jarang dipakai.'
        }
      />

      {galat && <Notice tone="error">{galat}</Notice>}
      {master === null && <Spinner />}

      {master && (
        <Tabs
          items={tabUtamaItems}
          aktif={tabUtama}
          onUbah={(id) => {
            const next = id as TabUtama
            setTabUtama(next)
            if (next === 'kerja' && mode === 'template') setMode('peserta')
            if (next === 'pengaturan' && mode !== 'template') setMode('peserta')
          }}
          ariaLabel="Ekstrakurikuler"
        >
          {tabUtama === 'pengaturan' && (
            <div className="space-y-4">
              <Tabs
                items={tabAturItems}
                aktif={mode === 'template' ? 'template' : 'pengampu'}
                onUbah={(id) => setMode(id === 'template' ? 'template' : 'peserta')}
                ariaLabel="Pengaturan"
              >
                {(mode !== 'template') && (
                  <div className="space-y-4">
                    <p className="text-[12.5px] text-muted">
                      Ajukan diri sebagai pengampu. Setelah disetujui admin, kelola peserta di tab Kerja.
                    </p>
      {!admin && bisaDiajukan.length > 0 && (
        <div className="space-y-3">
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">Ajukan sebagai pengampu</h3>
            <p className="mt-0.5 text-[12px] text-muted">
              Guru kelas, bidang studi, dan Tahsin-Tahfizh dapat mengajukan. Batalkan jika salah klik.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bisaDiajukan.map((m) => {
              const st = pengajuanStatus[m.id]
              const pending = st === 'pending' || pengajuanSaya.includes(m.id)
              const ditolak = st === 'ditolak'
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-slate-800">{m.nama}</p>
                    {ditolak && !pending && (
                      <p className="text-[11px] text-red-600">Ditolak — ajukan ulang</p>
                    )}
                  </div>
                  {pending ? (
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                        Menunggu
                      </span>
                      <button
                        type="button"
                        className="text-[12px] font-semibold text-red-700 hover:underline"
                        disabled={sibuk}
                        onClick={() => void batalkanPengajuan(m.id, m.nama)}
                      >
                        Batalkan
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="shrink-0 text-[12px] font-semibold text-muh-700 hover:underline"
                      disabled={sibuk}
                      onClick={() => void ajukan(m)}
                    >
                      Ajukan
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
                )}


                    {isPengampu && (
                      <div className="card-soft p-4">
                        <p className="text-[12px] font-semibold text-slate-800">Anda pengampu</p>
                        <ul className="mt-2 list-inside list-disc text-[12.5px] text-slate-700">
                          {ampu.map((e) => (
                            <li key={e.id}>{e.nama}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {!admin && bisaDiajukan.length === 0 && !isPengampu && (
                      <Notice>Tidak ada kegiatan untuk diajukan, atau master belum diisi admin.</Notice>
                    )}
                  </div>
                )}
                {mode === 'template' && (
                  <div className="space-y-4">
                    <p className="text-[12.5px] text-muted">
                      Template deskripsi capaian / KKTP ekskul per predikat (C / B / A). Dipakai otomatis
                      saat mengisi nilai. Dapat diubah pengampu, <strong>wali kelas</strong>, atau admin
                      (pengampu eksternal sering tanpa akun aplikasi).
                    </p>
                    <label className="block max-w-md">
                      <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Kegiatan</span>
                      <select
                        className={`${selectCls} w-full`}
                        value={ekskulId}
                        onChange={(e) => setEkskulId(e.target.value)}
                      >
                        <option value="">— Pilih kegiatan —</option>
                        {daftarPilih.map((m) => (
                          <option key={m.id} value={m.id}>{m.nama}</option>
                        ))}
                      </select>
                    </label>
                    {!ekskulId && <Notice tone="warn">Pilih kegiatan untuk melihat atau mengubah template.</Notice>}
                    {ekskulAktif && (
                      <>
                        {isWali && !isPengampuKegiatan && !admin && (
                          <Notice>
                            Anda dapat mengubah deskripsi capaian (KKTP ekskul) sebagai wali kelas —
                            berguna bila pengampu kegiatan tidak memiliki akun aplikasi.
                          </Notice>
                        )}
                        <div className="card-soft space-y-4 p-4">
                          {PREDIKAT_EKSKUL.map((p) => (
                            <label key={p} className="block">
                              <span className="mb-1.5 block text-[12px] font-semibold text-slate-700">
                                Predikat {p} · {EKS_LEVEL_LABEL[predikatKeLevel(p) - 1]}
                              </span>
                              <textarea
                                rows={3}
                                maxLength={BATAS_EKSKUL_DESKRIPSI}
                                className={`${inputCls} w-full resize-y leading-snug`}
                                value={templateDraft[p]}
                                disabled={!bisaUbahTemplate}
                                onChange={(e) =>
                                  setTemplateDraft((d) => ({ ...d, [p]: e.target.value }))
                                }
                                placeholder={`Deskripsi capaian predikat ${p}…`}
                              />
                              {templateDraft[p]?.length > 0 && (
                                <p className="mt-0.5 text-right text-[10px] text-slate-400">
                                  {templateDraft[p].length}/{BATAS_EKSKUL_DESKRIPSI}
                                </p>
                              )}
                            </label>
                          ))}
                        </div>
                        {bisaUbahTemplate && (
                          <button
                            type="button"
                            className={btnPrimary}
                            disabled={sibuk}
                            onClick={() => void simpanTemplate()}
                          >
                            {sibuk ? 'Menyimpan…' : 'Simpan template capaian'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </Tabs>
            </div>
          )}

          {tabUtama === 'kerja' && (
            <div className="space-y-4">
{bisaKelola && (
        <>
          <div className="card-soft grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Kegiatan</span>
              <select
                className={`${selectCls} w-full`}
                value={ekskulId}
                onChange={(e) => setEkskulId(e.target.value)}
              >
                <option value="">— Pilih kegiatan —</option>
                {daftarPilih.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nama}
                    {(m.pengampuUids ?? []).includes(profile.uid) ? ' · Anda pengampu' : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex min-w-0 flex-col justify-end sm:col-span-2 lg:col-span-2">
              <p className="text-[12.5px] text-muted">
                {periode ? (
                  <>
                    Periode <span className="font-medium text-slate-700">{periodeAk.label}</span>
                    {ekskulAktif && (
                      <>
                        {' · '}
                        <span className="font-medium text-slate-700">{pesertaDocs.length} peserta</span>
                      </>
                    )}
                  </>
                ) : (
                  'Pilih periode di header terlebih dahulu.'
                )}
              </p>
            </div>
          </div>

          {!ekskulId && (
            <Notice tone="warn">Pilih kegiatan untuk mengelola peserta, nilai, dan template capaian.</Notice>
          )}
          {galatNilai && <Notice tone="error">{galatNilai}</Notice>}

          {ekskulId && periode && (
            <Tabs
              items={tabItems}
              aktif={mode}
              onUbah={(id) => setMode(id as ModeHalaman)}
              ariaLabel="Mode ekstrakurikuler"
            >
              {/* ── PESERTA ── */}
              {mode === 'peserta' && (
                <div className="space-y-4">
                  <p className="text-[12.5px] text-muted">
                    Centang siswa yang mengikuti <strong>{ekskulAktif?.nama}</strong>. Pengampu dapat
                    berpindah kelas untuk mendaftarkan peserta dari seluruh sekolah. Peserta baru belum
                    bernilai sampai diisi di tab Nilai.
                  </p>
                  <div className="card-soft grid gap-4 p-4 sm:grid-cols-2">
                    <label className="block min-w-0">
                      <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
                        Kelas (pendaftaran)
                      </span>
                      <select
                        className={`${selectCls} w-full`}
                        value={kelasFilter}
                        onChange={(e) => setKelasFilter(e.target.value)}
                      >
                        {kelasBolehFilter.map((k) => (
                          <option key={k} value={k}>
                            Kelas {k}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-wrap items-end gap-2">
                      <button
                        type="button"
                        className={btnGhost}
                        disabled={!siswaKelas?.length}
                        onClick={() => {
                          const c: Record<string, boolean> = {}
                          for (const s of siswaKelas ?? []) c[s.id] = true
                          setCentangPeserta(c)
                        }}
                      >
                        Pilih semua
                      </button>
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() => setCentangPeserta({})}
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>

                  {memuat && <Spinner />}
                  {!memuat && siswaKelas && (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full min-w-[420px] text-left text-[12.5px]">
                        <thead>
                          <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                            <th className="w-12 px-3 py-2.5 font-semibold">Ikut</th>
                            <th className="px-3 py-2.5 font-semibold">Nama</th>
                            <th className="px-3 py-2.5 font-semibold">Kelas</th>
                          </tr>
                        </thead>
                        <tbody>
                          {siswaKelas.map((s) => (
                            <tr
                              key={s.id}
                              className="border-b border-border/70 odd:bg-white even:bg-slate-50/40"
                            >
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-muh-600"
                                  checked={Boolean(centangPeserta[s.id])}
                                  disabled={admin}
                                  onChange={(e) =>
                                    setCentangPeserta((m) => ({ ...m, [s.id]: e.target.checked }))
                                  }
                                />
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-800">{s.nama}</td>
                              <td className="px-3 py-2 text-slate-600">{s.kelas}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {!admin && (
                    <button
                      type="button"
                      className={btnPrimary}
                      disabled={sibuk || !siswaKelas?.length}
                      onClick={() => void simpanPesertaKelas()}
                    >
                      {sibuk ? 'Menyimpan…' : 'Simpan peserta kelas ini'}
                    </button>
                  )}
                </div>
              )}

              {/* ── NILAI ── */}
              {mode === 'nilai' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-full bg-muh-50 px-3 py-1 text-[12px] font-medium text-muh-800">
                      {barisNyata.length} peserta
                    </span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-[12px] font-medium text-slate-700">
                      {nSudahNilai} sudah dinilai
                    </span>
                    {nDirty > 0 && (
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-[12px] font-medium text-amber-800">
                        {nDirty} belum disimpan
                      </span>
                    )}
                    {nYatim > 0 && (
                      <span className="rounded-full bg-red-50 px-3 py-1 text-[12px] font-medium text-red-800">
                        {nYatim} data yatim
                      </span>
                    )}
                  </div>
                  {nYatim > 0 && (
                    <Notice tone="warn">
                      Ada {nYatim} baris dengan siswaId yang tidak ada di daftar siswa aktif (sering sisa data
                      lama). Nama kegiatan ekskul tidak boleh tampil sebagai nama siswa. Hapus baris yatim agar
                      tidak ikut rekap/rapor.
                    </Notice>
                  )}
                  <p className="text-[12.5px] text-muted">
                    Tabel hanya memuat siswa yang terdaftar sebagai peserta{' '}
                    <strong>{ekskulAktif?.nama}</strong>
                    {isPengampuKegiatan || admin ? ' (semua kelas).' : ' (kelas Anda).'} Pilih predikat —
                    deskripsi terisi dari template bila ada.
                  </p>
                  {memuat && <Spinner />}
                  {!memuat && baris.length === 0 && (
                    <Notice tone="warn">
                      Belum ada peserta. Buka tab Peserta untuk mendaftarkan siswa terlebih dahulu.
                    </Notice>
                  )}
                  {!memuat && baris.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full min-w-[720px] text-left text-[12.5px]">
                        <thead>
                          <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2.5 font-semibold">No</th>
                            <th className="px-3 py-2.5 font-semibold">Nama</th>
                            <th className="px-3 py-2.5 font-semibold">Kelas</th>
                            <th className="px-3 py-2.5 font-semibold">Predikat</th>
                            <th className="px-3 py-2.5 font-semibold">Deskripsi capaian</th>
                          </tr>
                        </thead>
                        <tbody>
                          {baris.map((b, i) => (
                            <tr
                              key={b.docId || b.siswaId}
                              className={
                                b.yatim
                                  ? 'border-b border-red-100 bg-red-50/50'
                                  : 'border-b border-border/70 odd:bg-white even:bg-slate-50/40'
                              }
                            >
                              <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                              <td className="px-3 py-2 font-medium text-slate-800">
                                {b.nama}
                                {b.yatim && (
                                  <span className="mt-0.5 block text-[10px] font-normal text-red-700">
                                    ID: {b.siswaId} · data yatim
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-slate-600">{b.kelas}</td>
                              <td className="px-3 py-2">
                                {b.yatim ? (
                                  <button
                                    type="button"
                                    className={`${btnGhost} text-red-700`}
                                    disabled={sibuk || admin}
                                    onClick={() => void hapusBarisYatim(b)}
                                  >
                                    Hapus data yatim
                                  </button>
                                ) : (
                                  <select
                                    className={`${selectCls} min-w-[7rem]`}
                                    value={b.predikat}
                                    disabled={admin}
                                    onChange={(e) =>
                                      ubahBaris(b.siswaId, {
                                        predikat: e.target.value as PredikatEkskul | '',
                                      })
                                    }
                                  >
                                    <option value="">—</option>
                                    {PREDIKAT_EKSKUL.map((p) => (
                                      <option key={p} value={p}>
                                        {p} · {EKS_LEVEL_LABEL[predikatKeLevel(p) - 1]}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                {b.yatim ? (
                                  <span className="text-[12px] text-muted">
                                    Dokumen tidak terhubung ke siswa aktif. Hapus agar tidak muncul di rekap.
                                  </span>
                                ) : (
                                  <>
                                    <textarea
                                      rows={3}
                                      maxLength={BATAS_EKSKUL_DESKRIPSI}
                                      className={`${inputCls} w-full min-w-[14rem] resize-y leading-snug`}
                                      value={b.deskripsi}
                                      disabled={admin}
                                      onChange={(e) =>
                                        ubahBaris(b.siswaId, { deskripsi: e.target.value })
                                      }
                                      placeholder="Deskripsi di rapor (boleh panjang, maks. 1500 karakter)"
                                    />
                                    {b.deskripsi?.length > 0 && (
                                      <p className="mt-0.5 text-right text-[10px] text-slate-400">
                                        {b.deskripsi.length}/{BATAS_EKSKUL_DESKRIPSI}
                                      </p>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {!admin && baris.length > 0 && (
                    <button
                      type="button"
                      className={btnPrimary}
                      disabled={sibuk || nDirty === 0}
                      onClick={() => void simpanNilai()}
                    >
                      {sibuk ? 'Menyimpan…' : `Simpan nilai${nDirty ? ` (${nDirty})` : ''}`}
                    </button>
                  )}
                </div>
              )}

              {/* ── TEMPLATE ── */}
              {mode === 'rekap' && (
                <div className="space-y-4">
                  {memuat && <Spinner />}
                  {!memuat && (
                    <>
                      <div className="flex flex-wrap gap-3">
                        <span className="rounded-full bg-muh-50 px-3 py-1 text-[12px] font-medium text-muh-800">
                          {baris.length} peserta
                        </span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-[12px] font-medium text-slate-700">
                          {nSudahNilai} sudah dinilai
                        </span>
                        <span className="rounded-full bg-amber-50 px-3 py-1 text-[12px] font-medium text-amber-800">
                          {baris.length - nSudahNilai} belum dinilai
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-border">
                        <table className="w-full min-w-[640px] text-left text-[12.5px]">
                          <thead>
                            <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                              <th className="px-3 py-2.5 font-semibold">No</th>
                              <th className="px-3 py-2.5 font-semibold">Nama</th>
                              <th className="px-3 py-2.5 font-semibold">Kelas</th>
                              <th className="px-3 py-2.5 font-semibold">Predikat</th>
                              <th className="px-3 py-2.5 font-semibold">Deskripsi</th>
                            </tr>
                          </thead>
                          <tbody>
                            {baris.map((b, i) => (
                              <tr
                                key={b.docId || b.siswaId}
                                className={
                                  b.yatim
                                    ? 'border-b border-red-100 bg-red-50/50'
                                    : 'border-b border-border/70 odd:bg-white even:bg-slate-50/40'
                                }
                              >
                                <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                                <td className="px-3 py-2 font-medium text-slate-800">
                                  {b.nama}
                                  {b.yatim && (
                                    <span className="mt-0.5 block text-[10px] font-normal text-red-700">
                                      ID: {b.siswaId} · data yatim
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2">{b.kelas}</td>
                                <td className="px-3 py-2">
                                  {b.yatim
                                    ? '—'
                                    : b.predikat
                                      ? `${b.predikat} · ${EKS_LEVEL_LABEL[predikatKeLevel(b.predikat) - 1]}`
                                      : '—'}
                                </td>
                                <td className="max-w-xs px-3 py-2 text-muted">
                                  {b.yatim ? (
                                    <button
                                      type="button"
                                      className={`${btnGhost} text-red-700`}
                                      disabled={sibuk || admin}
                                      onClick={() => void hapusBarisYatim(b)}
                                    >
                                      Hapus data yatim
                                    </button>
                                  ) : (
                                    <span className="line-clamp-2">{b.deskripsi || 'Belum diisi'}</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                            {baris.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-3 py-4 text-muted">
                                  Belum ada peserta untuk kegiatan ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </Tabs>
          )}
        </>
      )}


            </div>
          )}
        </Tabs>
      )}

      {toast.node}
    </div>
  )
}
