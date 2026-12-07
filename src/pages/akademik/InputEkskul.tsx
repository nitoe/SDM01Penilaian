import { useCallback, useEffect, useMemo, useState } from 'react'
import Tabs, { type TabItem } from '../../components/Tabs'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import {
  getEkskulSiswaKelas,
  hapusEkskulSiswa,
  simpanEkskulSiswa,
} from '../../lib/raporData'
import {
  ajukanPengampu,
  ekskulSayaAmpu,
  getEkskulMasterLengkap,
  getPengajuanSaya,
  hapusPengajuan,
} from '../../lib/ekskul'
import { isAdminRole } from '../../lib/roles'
import { SEMUA_KELAS, type SiswaTahsin } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import type { EkskulSiswa, Ekstrakurikuler, LevelEkskul, PredikatEkskul } from '../../types/raporData'
import {
  BATAS_EKSKUL_DESKRIPSI,
  EKS_LEVEL_LABEL,
  PREDIKAT_EKSKUL,
  predikatKeLevel,
} from '../../types/raporData'
import { Notice, Spinner, btnPrimary, inputCls, selectCls, useToast } from './shared'

type ModeHalaman = 'input' | 'rekap'

/**
 * Input & rekap nilai ekstrakurikuler oleh pengampu atau wali kelas.
 * - Tab Input: predikat → deskripsi otomatis dari template admin; mode manual untuk capaian unik.
 * - Tab Rekap kelas: tabel seluruh siswa × isian kegiatan (satu sumber kebenaran untuk cek kelengkapan rapor).
 * Ekstrakurikuler tidak lagi diisi di Kelengkapan Rapor SAS (2026-12-07).
 */
export default function InputEkskul({ profile }: { profile: AppUser }) {
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const { wali } = kelasSaya(profile)
  const toast = useToast()

  const [mode, setMode] = useState<ModeHalaman>('input')
  const [master, setMaster] = useState<Ekstrakurikuler[] | null>(null)
  const [pengajuanSaya, setPengajuanSaya] = useState<string[]>([])
  const [pengajuanStatus, setPengajuanStatus] = useState<Record<string, string>>({})
  /** id dokumen pengajuan pending per ekskulId — untuk batalkan. */
  const [pengajuanIdByEkskul, setPengajuanIdByEkskul] = useState<Record<string, string>>({})
  const [ekskulId, setEkskulId] = useState('')
  const [kelas, setKelas] = useState('')
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  const [ekskulSiswa, setEkskulSiswa] = useState<EkskulSiswa[]>([])
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const [galatNilai, setGalatNilai] = useState('')

  const [siswaId, setSiswaId] = useState('')
  const [predikat, setPredikat] = useState<PredikatEkskul>('B')
  const [deskripsi, setDeskripsi] = useState('')
  const [manual, setManual] = useState(false)
  const [sibuk, setSibuk] = useState(false)

  const periode = useMemo(
    () => (periodeAk.ready ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester } : null),
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const ampu = useMemo(() => (master ? ekskulSayaAmpu(master, profile.uid) : []), [master, profile.uid])
  const isPengampu = ampu.length > 0
  const isWali = wali.length > 0

  const daftarPilih = useMemo(() => {
    if (!master) return []
    if (admin || isWali) return master.filter((m) => m.aktif)
    return ampu.filter((m) => m.aktif)
  }, [master, admin, isWali, ampu])

  const ekskulAktif = daftarPilih.find((e) => e.id === ekskulId) ?? null

  const kelasBoleh = useMemo(() => {
    if (admin || isPengampu) return [...SEMUA_KELAS]
    return wali
  }, [admin, isPengampu, wali])

  useEffect(() => {
    if (!kelas && kelasBoleh[0]) setKelas(kelasBoleh[0])
    else if (kelas && !kelasBoleh.includes(kelas)) setKelas(kelasBoleh[0] || '')
  }, [kelasBoleh, kelas])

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

  const muatSiswa = useCallback(async () => {
    if (!kelas) return
    try {
      const s = await getSiswaList(kelas, { role: profile.role, kelasAmpu: [...SEMUA_KELAS] })
      setSiswa(s)
    } catch (err) {
      console.error(err)
      setSiswa([])
      setGalat('Gagal memuat daftar siswa. Pastikan akun guru aktif.')
    }
  }, [kelas, profile.role])

  /**
   * Muat nilai:
   * - Tab input + kegiatan dipilih: filter ekskulId
   * - Tab rekap: semua isian kelas (tanpa filter) agar rekap lengkap
   * - Pengampu murni (bukan wali/admin) di input wajib pilih kegiatan dulu
   */
  const muatNilai = useCallback(async () => {
    if (!kelas || !periode) return
    const mustFilter = isPengampu && !admin && !isWali
    if (mode === 'input' && mustFilter && !ekskulId) {
      setEkskulSiswa([])
      setGalatNilai('')
      return
    }
    setMemuat(true)
    setGalatNilai('')
    try {
      const filterId = mode === 'input' && ekskulId ? ekskulId : undefined
      // Di rekap: pengampu murni hanya melihat kegiatan yang diampu
      let e = await getEkskulSiswaKelas(kelas, periode, filterId)
      if (mode === 'rekap' && mustFilter) {
        const ampuIds = new Set(ampu.map((a) => a.id))
        e = e.filter((x) => ampuIds.has(x.ekskulId))
      }
      setEkskulSiswa(e)
    } catch (err) {
      console.error(err)
      setEkskulSiswa([])
      setGalatNilai(
        'Gagal memuat nilai ekstrakurikuler. Pastikan Anda pengampu kegiatan ini atau wali kelas, dan rules sudah di-deploy.',
      )
    } finally {
      setMemuat(false)
    }
  }, [kelas, periode, ekskulId, admin, isWali, isPengampu, mode, ampu])

  useEffect(() => {
    void muatSiswa()
  }, [muatSiswa])
  useEffect(() => {
    void muatNilai()
  }, [muatNilai])

  /** Predikat → deskripsi otomatis (kecuali mode manual). */
  useEffect(() => {
    if (manual || !ekskulAktif) return
    const t = (ekskulAktif.deskripsiCapaian ?? []).find((x) => x.predikat === predikat)
    setDeskripsi(t?.teks ?? '')
  }, [predikat, ekskulAktif, manual])

  useEffect(() => {
    setManual(false)
  }, [ekskulId])

  async function simpan() {
    if (!periode || !ekskulAktif || !siswaId) {
      toast.show('Pilih kegiatan, kelas, dan siswa.', true)
      return
    }
    if (!deskripsi.trim()) {
      toast.show('Deskripsi capaian masih kosong. Pilih predikat atau tulis manual.', true)
      return
    }
    const level: LevelEkskul = predikatKeLevel(predikat)
    setSibuk(true)
    try {
      await simpanEkskulSiswa(kelas, periode, {
        siswaId,
        ekskulId: ekskulAktif.id,
        nama: ekskulAktif.nama,
        level,
        deskripsi: deskripsi.trim(),
        diisiOleh: profile.uid,
      })
      toast.show('Nilai ekstrakurikuler tersimpan.')
      await muatNilai()
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyimpan. Pastikan Anda pengampu kegiatan ini atau wali kelas.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function hapus(id: string) {
    setSibuk(true)
    try {
      await hapusEkskulSiswa(id)
      await muatNilai()
    } catch {
      toast.show('Gagal menghapus.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function ajukan(e: Ekstrakurikuler) {
    const ok = window.confirm(
      `Ajukan diri sebagai pengampu «${e.nama}»?\n\nPengajuan akan menunggu persetujuan admin. Anda bisa membatalkan selama status masih menunggu.`,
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
      toast.show(err instanceof Error ? err.message : 'Gagal mengajukan. Periksa rules (deploy rules terbaru).', true)
    } finally {
      setSibuk(false)
    }
  }

  async function batalkanPengajuan(ekskulId: string, namaKegiatan: string) {
    const id = pengajuanIdByEkskul[ekskulId]
    if (!id) {
      toast.show('Pengajuan tidak ditemukan. Muat ulang halaman.', true)
      return
    }
    const ok = window.confirm(
      `Batalkan pengajuan pengampu «${namaKegiatan}»?\n\nAnda dapat mengajukan lagi nanti bila masih diperlukan.`,
    )
    if (!ok) return
    setSibuk(true)
    try {
      await hapusPengajuan(id)
      toast.show('Pengajuan dibatalkan.')
      await muatMaster()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal membatalkan pengajuan.', true)
    } finally {
      setSibuk(false)
    }
  }

  const bisaInput = admin || isPengampu || isWali
  const perSiswaFilter = useMemo(() => {
    if (!ekskulId) return ekskulSiswa
    return ekskulSiswa.filter((e) => e.ekskulId === ekskulId)
  }, [ekskulSiswa, ekskulId])

  const bisaDiajukan = useMemo(() => {
    if (!master) return []
    return master.filter((m) => m.aktif && !(m.pengampuUids ?? []).includes(profile.uid))
  }, [master, profile.uid])

  /** Statistik rekap: berapa siswa punya minimal 1 isian. */
  const rekapStats = useMemo(() => {
    if (!siswa) return { siswaTerisi: 0, totalSiswa: 0, totalIsian: 0 }
    const ids = new Set(ekskulSiswa.map((e) => e.siswaId))
    return {
      siswaTerisi: siswa.filter((s) => ids.has(s.id)).length,
      totalSiswa: siswa.length,
      totalIsian: ekskulSiswa.length,
    }
  }, [siswa, ekskulSiswa])

  const tabItems: TabItem[] = [
    { id: 'input', label: 'Input nilai' },
    { id: 'rekap', label: 'Rekap kelas' },
  ]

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
            ? 'Mode pantauan. Pengampu dan wali kelas mengisi nilai; rekap kelas untuk cek kelengkapan.'
            : isPengampu || isWali
              ? 'Input predikat (deskripsi otomatis) atau buka Rekap kelas untuk melihat kelengkapan seluruh siswa.'
              : 'Semua guru (kelas, bidang studi, Tahsin-Tahfizh) dapat mengajukan sebagai pengampu. Setelah admin menyetujui, Anda dapat menginput nilai.'
        }
      />

      {galat && <Notice tone="error">{galat}</Notice>}
      {master === null && <Spinner />}

      {!admin && master && bisaDiajukan.length > 0 && (
        <section className="card-soft space-y-3 p-4">
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">Ajukan sebagai pengampu</h3>
            <p className="mt-0.5 text-[12px] text-muted">
              Untuk guru kelas, guru bidang studi, dan guru Tahsin-Tahfizh. Pilih kegiatan yang Anda ampu —
              admin menyetujui sebelum Anda dapat menginput nilai. Pengajuan menunggu bisa dibatalkan.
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
        </section>
      )}

      {bisaInput && master && (
        <>
          {/* Filter bar — grid dengan jarak jelas, tidak berdempetan */}
          <div className="card-soft grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Kegiatan</span>
              <select
                className={`${selectCls} w-full`}
                value={ekskulId}
                onChange={(e) => {
                  setEkskulId(e.target.value)
                  setSiswaId('')
                }}
              >
                <option value="">
                  {mode === 'rekap' ? '— Semua kegiatan —' : '— Pilih kegiatan —'}
                </option>
                {daftarPilih.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Kelas</span>
              <select
                className={`${selectCls} w-full`}
                value={kelas}
                onChange={(e) => setKelas(e.target.value)}
              >
                {kelasBoleh.map((k) => (
                  <option key={k} value={k}>
                    Kelas {k}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex min-w-0 flex-col justify-end sm:col-span-2 lg:col-span-1">
              <p className="text-[12.5px] text-muted">
                {periode ? (
                  <>
                    Periode <span className="font-medium text-slate-700">{periodeAk.label}</span>
                  </>
                ) : (
                  'Pilih periode di header terlebih dahulu.'
                )}
              </p>
            </div>
          </div>

          <Tabs
            items={tabItems}
            aktif={mode}
            onUbah={(id) => setMode(id as ModeHalaman)}
            ariaLabel="Mode ekstrakurikuler"
          >
            {mode === 'input' && (
              <div className="space-y-4">
                {!ekskulId && (
                  <Notice tone="warn">Pilih kegiatan terlebih dahulu untuk memuat dan mengisi nilai.</Notice>
                )}
                {galatNilai && <Notice tone="error">{galatNilai}</Notice>}
                {memuat && <Spinner />}

                {ekskulAktif && (ekskulAktif.aktivitas ?? []).length > 0 && (
                  <p className="text-[12.5px] text-muted">
                    <span className="font-medium text-slate-600">Konteks aktivitas:</span>{' '}
                    {(ekskulAktif.aktivitas ?? []).join(' · ')}
                  </p>
                )}

                {!admin && ekskulAktif && periode && siswa && (
                  <div className="card-soft grid gap-4 p-4 sm:grid-cols-2">
                    <label className="block min-w-0">
                      <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Siswa</span>
                      <select
                        className={`${selectCls} w-full`}
                        value={siswaId}
                        onChange={(e) => setSiswaId(e.target.value)}
                      >
                        <option value="">— Pilih —</option>
                        {siswa.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nama}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block min-w-0">
                      <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Predikat</span>
                      <select
                        className={`${selectCls} w-full`}
                        value={predikat}
                        onChange={(e) => {
                          setPredikat(e.target.value as PredikatEkskul)
                          if (manual) setManual(false)
                        }}
                        disabled={manual}
                      >
                        {PREDIKAT_EKSKUL.map((p) => (
                          <option key={p} value={p}>
                            {p} — {EKS_LEVEL_LABEL[predikatKeLevel(p) - 1]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block min-w-0 sm:col-span-2">
                      <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
                        <span>Deskripsi capaian (dicetak di rapor)</span>
                        <button
                          type="button"
                          className="text-[11px] font-semibold text-muh-700 hover:underline"
                          onClick={() => setManual((v) => !v)}
                        >
                          {manual ? 'Pakai template predikat' : 'Tulis manual'}
                        </button>
                      </span>
                      <textarea
                        rows={3}
                        maxLength={BATAS_EKSKUL_DESKRIPSI}
                        className={`${inputCls} w-full font-normal`}
                        value={deskripsi}
                        onChange={(e) => {
                          setDeskripsi(e.target.value)
                          if (!manual) setManual(true)
                        }}
                        placeholder={
                          (ekskulAktif.deskripsiCapaian ?? []).length
                            ? 'Terisi otomatis dari predikat, atau tulis manual.'
                            : 'Template predikat belum diisi admin — tulis deskripsi manual.'
                        }
                      />
                      {!(ekskulAktif.deskripsiCapaian ?? []).length && (
                        <span className="mt-1 block text-[11px] text-amber-700">
                          Template predikat belum diisi admin untuk kegiatan ini.
                        </span>
                      )}
                    </label>

                    <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                      <button
                        type="button"
                        className={btnPrimary}
                        disabled={sibuk || !siswaId || !deskripsi.trim()}
                        onClick={() => void simpan()}
                      >
                        {sibuk ? 'Menyimpan…' : 'Simpan'}
                      </button>
                      <span className="text-[11px] text-muted">Hanya deskripsi yang dicetak di rapor.</span>
                    </div>
                  </div>
                )}

                {!memuat && siswa && periode && ekskulId && (
                  <ul className="space-y-3">
                    {siswa.map((s) => {
                      const list = perSiswaFilter.filter((e) => e.siswaId === s.id)
                      if (list.length === 0) return null
                      return (
                        <li key={s.id} className="card-soft p-4">
                          <p className="text-[13px] font-semibold text-slate-900">{s.nama}</p>
                          <ul className="mt-2 divide-y divide-border">
                            {list.map((e) => (
                              <li
                                key={e.id}
                                className="flex items-start justify-between gap-4 py-2 text-[12.5px]"
                              >
                                <span className="min-w-0">
                                  <span className="font-medium">{e.nama}</span>
                                  {' · '}
                                  {EKS_LEVEL_LABEL[e.level - 1] ?? e.level}
                                  {e.deskripsi ? (
                                    <span className="mt-0.5 block text-muted">{e.deskripsi}</span>
                                  ) : null}
                                </span>
                                {!admin && (
                                  <button
                                    type="button"
                                    className="shrink-0 text-[12px] font-medium text-red-700 hover:underline"
                                    onClick={() => void hapus(e.id)}
                                  >
                                    Hapus
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        </li>
                      )
                    })}
                    {siswa.every((s) => perSiswaFilter.filter((e) => e.siswaId === s.id).length === 0) && (
                      <li className="text-[12.5px] text-muted">
                        Belum ada nilai untuk kegiatan ini di kelas {kelas}.
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}

            {mode === 'rekap' && (
              <div className="space-y-4">
                {galatNilai && <Notice tone="error">{galatNilai}</Notice>}
                {!periode && (
                  <Notice tone="warn">Pilih periode akademik di header terlebih dahulu.</Notice>
                )}
                {memuat && <Spinner />}

                {!memuat && siswa && periode && (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-full bg-muh-50 px-3 py-1 text-[12px] font-medium text-muh-800">
                        {rekapStats.siswaTerisi}/{rekapStats.totalSiswa} siswa punya isian
                      </span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[12px] font-medium text-slate-700">
                        {rekapStats.totalIsian} isian kegiatan
                      </span>
                      {ekskulId && ekskulAktif && (
                        <span className="text-[12px] text-muted">Filter: {ekskulAktif.nama}</span>
                      )}
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full min-w-[640px] text-left text-[12.5px]">
                        <thead>
                          <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2.5 font-semibold">No</th>
                            <th className="px-3 py-2.5 font-semibold">Nama</th>
                            <th className="px-3 py-2.5 font-semibold">Kegiatan</th>
                            <th className="px-3 py-2.5 font-semibold">Predikat</th>
                            <th className="px-3 py-2.5 font-semibold">Deskripsi</th>
                            {!admin && <th className="px-3 py-2.5 font-semibold">Aksi</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {siswa.flatMap((s, idx) => {
                            const list = ekskulId
                              ? ekskulSiswa.filter((e) => e.siswaId === s.id && e.ekskulId === ekskulId)
                              : ekskulSiswa.filter((e) => e.siswaId === s.id)
                            if (list.length === 0) {
                              return [
                                <tr
                                  key={s.id}
                                  className="border-b border-border/70 odd:bg-white even:bg-slate-50/40"
                                >
                                  <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                                  <td className="px-3 py-2 font-medium text-slate-800">{s.nama}</td>
                                  <td className="px-3 py-2 text-muted" colSpan={admin ? 3 : 4}>
                                    Belum ada isian
                                  </td>
                                </tr>,
                              ]
                            }
                            return list.map((e, i) => (
                              <tr
                                key={e.id}
                                className="border-b border-border/70 odd:bg-white even:bg-slate-50/40"
                              >
                                <td className="px-3 py-2 text-slate-500">
                                  {i === 0 ? idx + 1 : ''}
                                </td>
                                <td className="px-3 py-2 font-medium text-slate-800">
                                  {i === 0 ? s.nama : ''}
                                </td>
                                <td className="px-3 py-2 text-slate-800">{e.nama}</td>
                                <td className="px-3 py-2 text-slate-700">
                                  {EKS_LEVEL_LABEL[e.level - 1] ?? e.level}
                                </td>
                                <td className="max-w-xs px-3 py-2 text-muted">
                                  <span className="line-clamp-2">{e.deskripsi || '—'}</span>
                                </td>
                                {!admin && (
                                  <td className="px-3 py-2">
                                    <button
                                      type="button"
                                      className="text-[12px] font-medium text-red-700 hover:underline"
                                      onClick={() => void hapus(e.id)}
                                    >
                                      Hapus
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[11.5px] text-muted">
                      Rekap ini memakai data yang sama dengan yang dicetak di Rapor SAS. Isian
                      ekstrakurikuler hanya melalui halaman ini (bukan Kelengkapan Rapor).
                    </p>
                  </>
                )}
              </div>
            )}
          </Tabs>
        </>
      )}

      {toast.node}
    </div>
  )
}
