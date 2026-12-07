import { useCallback, useEffect, useMemo, useState } from 'react'
import Tabs, { type TabItem } from '../../components/Tabs'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import {
  getAbsensiKelas,
  getKokurikulerKelas,
  simpanAbsensiBanyak,
  simpanKokurikulerBanyak,
} from '../../lib/raporData'
import { bersihkanAbsensi } from '../../lib/raporDataRumus'
import { isAdminRole } from '../../lib/roles'
import { SEMUA_KELAS, type SiswaTahsin } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import {
  BATAS_CATATAN,
  BATAS_KOKURIKULER,
  KEPUTUSAN_OPSI,
  type AbsensiRapor,
  type KeputusanKenaikan,
} from '../../types/raporData'
import { BackLink, Notice, Spinner, btnGhost, btnPrimary, inputCls, selectCls, useToast } from './shared'

type TabId = 'absensi' | 'kokurikuler'

/**
 * Kelengkapan Rapor SAS: data pelengkap yang diisi wali kelas untuk rapor akhir —
 * ketidakhadiran, catatan wali, keputusan kenaikan (semester 2), dan deskripsi kokurikuler.
 *
 * Ekstrakurikuler TIDAK diisi di sini (2026-12-07): input & rekap hanya lewat menu
 * Akademik → Ekstrakurikuler (pengampu / wali). Rapor SAS tetap membaca koleksi
 * ekstrakurikuler_siswa yang sama.
 *
 * Wali kelas mengisi kelasnya; admin hanya melihat (isian dinonaktifkan).
 */
export default function KelengkapanRapor({ profile }: { profile: AppUser }) {
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const { wali } = kelasSaya(profile)
  const kelasBoleh = useMemo<string[]>(() => (admin ? [...SEMUA_KELAS] : wali), [admin, wali])
  const [kelas, setKelas] = useState(kelasBoleh[0] || '')
  const [tab, setTab] = useState<TabId>('absensi')
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  const [absensi, setAbsensi] = useState<Record<string, AbsensiRapor>>({})
  const [kokur, setKokur] = useState<Record<string, string>>({})
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [umum, setUmum] = useState('')
  const toast = useToast()

  const periode = useMemo(
    () => (periodeAk.ready ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester } : null),
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const muat = useCallback(async () => {
    if (!kelas || !periode) return
    setMemuat(true)
    setGalat('')
    try {
      const [s, a, k] = await Promise.all([
        getSiswaList(kelas, { role: profile.role, kelasAmpu: [] }),
        getAbsensiKelas(kelas, periode),
        getKokurikulerKelas(kelas, periode),
      ])
      setSiswa(s)
      setAbsensi(a)
      setKokur(k)
    } catch (err) {
      console.error(err)
      setGalat('Gagal memuat data. Periksa koneksi, hak akses, dan apakah rules terbaru sudah di-deploy.')
    } finally {
      setMemuat(false)
    }
  }, [kelas, periode, profile.role])

  useEffect(() => {
    void muat()
  }, [muat])

  const draft = (id: string): AbsensiRapor =>
    absensi[id] ??
    bersihkanAbsensi({
      siswaId: id,
      kelas,
      semester: periode?.semester ?? '1',
      tahunAjaran: periode?.tahunAjaran ?? '',
    })

  const ubahAbsensi = (id: string, p: Partial<AbsensiRapor>) =>
    setAbsensi((m) => ({ ...m, [id]: { ...draft(id), ...p } as AbsensiRapor }))

  async function simpanAbsensi() {
    if (!periode || !siswa) return
    setMenyimpan(true)
    try {
      await simpanAbsensiBanyak(
        siswa.map((s) => ({
          ...draft(s.id),
          kelas,
          semester: periode.semester,
          tahunAjaran: periode.tahunAjaran,
        })),
      )
      toast.show('Ketidakhadiran dan catatan wali tersimpan.')
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyimpan. Coba lagi.', true)
    } finally {
      setMenyimpan(false)
    }
  }

  async function simpanKokurikuler() {
    if (!periode || !siswa) return
    setMenyimpan(true)
    try {
      await simpanKokurikulerBanyak(
        kelas,
        periode,
        Object.fromEntries(siswa.map((s) => [s.id, kokur[s.id] ?? ''])),
      )
      toast.show('Deskripsi kokurikuler tersimpan.')
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyimpan. Coba lagi.', true)
    } finally {
      setMenyimpan(false)
    }
  }

  if (kelasBoleh.length === 0) {
    return (
      <div className="space-y-4">
        <BackLink to="/akademik">Akademik & Rapor</BackLink>
        <Notice>
          Halaman ini untuk wali kelas. Akun Anda belum ditetapkan sebagai wali kelas; hubungi admin.
        </Notice>
      </div>
    )
  }

  const tabs: TabItem[] = [
    { id: 'absensi', label: 'Ketidakhadiran & Keputusan' },
    { id: 'kokurikuler', label: 'Kokurikuler' },
  ]
  const semester2 = periode?.semester === '2'

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ to: '/akademik', label: admin ? 'Pantauan Akademik' : 'Akademik & Rapor' }}
        title="Kelengkapan Rapor SAS"
        subtitle={
          admin
            ? 'Mode lihat. Wali kelas mengisi ketidakhadiran dan kokurikuler; ekstrakurikuler di menu Ekstrakurikuler.'
            : 'Isi ketidakhadiran, catatan wali, dan kokurikuler. Nilai ekstrakurikuler diisi di menu Ekstrakurikuler.'
        }
      />

      <div className="card-soft grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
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
        <div className="flex min-w-0 flex-col justify-end">
          <p className="text-[12.5px] text-muted">
            {periode ? (
              <>
                Periode <span className="font-medium text-slate-700">{periodeAk.label}</span>
              </>
            ) : (
              'Pilih periode akademik di header terlebih dahulu.'
            )}
          </p>
        </div>
      </div>

      {galat && <Notice tone="error">{galat}</Notice>}
      {!periode && (
        <Notice tone="warn">
          Belum ada periode akademik. Minta admin membuat periode, lalu pilih di header atau login ulang.
        </Notice>
      )}

      {memuat || !siswa ? (
        <Spinner />
      ) : siswa.length === 0 ? (
        <Notice>Tidak ada siswa aktif di kelas {kelas}.</Notice>
      ) : (
        <Tabs items={tabs} aktif={tab} onUbah={(id) => setTab(id as TabId)} ariaLabel="Kelengkapan rapor">
          {tab === 'absensi' && (
            <fieldset disabled={admin} className="min-w-0 space-y-4">
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[760px] text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2.5 font-semibold">Nama</th>
                      <th className="px-2 py-2.5 text-center font-semibold">Sakit</th>
                      <th className="px-2 py-2.5 text-center font-semibold">Izin</th>
                      <th className="px-2 py-2.5 text-center font-semibold">Tanpa ket.</th>
                      <th className="px-3 py-2.5 font-semibold">Catatan wali</th>
                      {semester2 && <th className="px-3 py-2.5 font-semibold">Keputusan</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {siswa.map((s) => {
                      const d = draft(s.id)
                      return (
                        <tr key={s.id} className="border-b border-border/70 odd:bg-white even:bg-slate-50/40">
                          <td className="px-3 py-2 font-medium text-slate-800">{s.nama}</td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputCls} mx-auto w-16 text-center`}
                              value={d.sakit}
                              onChange={(e) => ubahAbsensi(s.id, { sakit: Number(e.target.value) || 0 })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputCls} mx-auto w-16 text-center`}
                              value={d.izin}
                              onChange={(e) => ubahAbsensi(s.id, { izin: Number(e.target.value) || 0 })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputCls} mx-auto w-16 text-center`}
                              value={d.tanpaKeterangan}
                              onChange={(e) =>
                                ubahAbsensi(s.id, { tanpaKeterangan: Number(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              maxLength={BATAS_CATATAN}
                              className={`${inputCls} w-full min-w-[12rem]`}
                              value={d.catatanWali}
                              onChange={(e) => ubahAbsensi(s.id, { catatanWali: e.target.value })}
                            />
                          </td>
                          {semester2 && (
                            <td className="px-3 py-2">
                              <select
                                className={`${selectCls} w-full min-w-[9rem]`}
                                value={d.keputusan}
                                onChange={(e) =>
                                  ubahAbsensi(s.id, {
                                    keputusan: e.target.value as KeputusanKenaikan,
                                  })
                                }
                              >
                                {KEPUTUSAN_OPSI.map((k) => (
                                  <option key={k} value={k}>
                                    {k}
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {!admin && (
                <button type="button" className={btnPrimary} disabled={menyimpan} onClick={simpanAbsensi}>
                  {menyimpan ? 'Menyimpan…' : 'Simpan semua'}
                </button>
              )}
            </fieldset>
          )}

          {tab === 'kokurikuler' && (
            <fieldset disabled={admin} className="min-w-0 space-y-4">
              {!admin && (
                <div className="card-soft space-y-3 p-4">
                  <label className="block text-[12px] font-medium text-slate-600">
                    Deskripsi umum kelas (opsional)
                    <textarea
                      rows={3}
                      maxLength={BATAS_KOKURIKULER}
                      className={`${inputCls} mt-1.5`}
                      value={umum}
                      onChange={(e) => setUmum(e.target.value)}
                      placeholder="Tulis deskripsi yang sama untuk banyak siswa, lalu terapkan ke yang masih kosong."
                    />
                  </label>
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={!umum.trim()}
                    onClick={() =>
                      setKokur((m) => {
                        const baru = { ...m }
                        for (const s of siswa) if (!(baru[s.id] ?? '').trim()) baru[s.id] = umum.trim()
                        return baru
                      })
                    }
                  >
                    Terapkan ke siswa yang masih kosong
                  </button>
                </div>
              )}
              <ul className="space-y-3">
                {siswa.map((s) => (
                  <li key={s.id} className="card-soft space-y-1.5 p-4">
                    <label className="block text-[13px] font-semibold text-slate-800">
                      {s.nama}
                      <textarea
                        rows={3}
                        maxLength={BATAS_KOKURIKULER}
                        className={`${inputCls} mt-1.5 font-normal`}
                        value={kokur[s.id] ?? ''}
                        onChange={(e) => setKokur((m) => ({ ...m, [s.id]: e.target.value }))}
                      />
                    </label>
                  </li>
                ))}
              </ul>
              {!admin && (
                <button type="button" className={btnPrimary} disabled={menyimpan} onClick={simpanKokurikuler}>
                  {menyimpan ? 'Menyimpan…' : 'Simpan semua'}
                </button>
              )}
            </fieldset>
          )}
        </Tabs>
      )}
      {toast.node}
    </div>
  )
}
