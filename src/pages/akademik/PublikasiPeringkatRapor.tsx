/**
 * Publikasikan 10 besar peringkat Leger Rapor ke portal orang tua.
 * Nilai = nilai akhir rapor (bukan SAS murni). Ranking = §Peringkat-Leger.
 * Wali: kelas wali saja. Admin: semua kelas.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { PageHeader, StatStrip, Badge } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import { isAdminRole } from '../../lib/roles'
import {
  batalkanPublikasiPeringkatRapor,
  getRaporPeringkatPublikasi,
  pratinjauPeringkatRapor,
  publikasikanPeringkatRapor,
  type RaporPeringkatPublikasi,
} from '../../lib/raporPeringkatPublikasi'
import {
  batalkanPublikasiCapaianRapor,
  getRaporCapaianPublikasi,
  publikasikanCapaianRapor,
  type RaporCapaianPublikasi,
} from '../../lib/raporCapaianPublikasi'
import type { HasilPeringkatRaporKelas } from '../../lib/legerPeringkat'
import { potongTopPeringkat } from '../../lib/legerPeringkat'
import { SEMUA_KELAS } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import {
  BackLink,
  Notice,
  Spinner,
  btnGhost,
  btnPrimary,
  btnWarn,
  selectCls,
  useToast,
} from './shared'

const FMT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function fmtRata(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  return n.toFixed(2)
}

export default function PublikasiPeringkatRapor({ profile }: { profile: AppUser }) {
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const { wali } = kelasSaya(profile)
  const kelasBoleh = useMemo(
    () => (admin ? [...SEMUA_KELAS] : [...wali]),
    [admin, wali],
  )

  const [kelas, setKelas] = useState(kelasBoleh[0] || '')
  const [pub, setPub] = useState<RaporPeringkatPublikasi | null>(null)
  const [hasil, setHasil] = useState<HasilPeringkatRaporKelas | null>(null)
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const [konfirmasi, setKonfirmasi] = useState<'publish' | 'revoke' | null>(null)
  const [menyimpan, setMenyimpan] = useState(false)
  const [pubCap, setPubCap] = useState<RaporCapaianPublikasi | null>(null)
  const [konfirmasiCap, setKonfirmasiCap] = useState<'publish' | 'revoke' | null>(null)
  const [menyimpanCap, setMenyimpanCap] = useState(false)
  const toast = useToast()

  const periode = useMemo(
    () =>
      periodeAk.ready
        ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester as '1' | '2' }
        : null,
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  useEffect(() => {
    if (!kelasBoleh.length) {
      setKelas('')
      return
    }
    if (!kelasBoleh.includes(kelas)) setKelas(kelasBoleh[0])
  }, [kelasBoleh, kelas])

  const muat = useCallback(async () => {
    if (!kelas || !periode) return
    setMemuat(true)
    setGalat('')
    try {
      const [p, h, c] = await Promise.all([
        getRaporPeringkatPublikasi(kelas, periode.tahunAjaran, periode.semester),
        pratinjauPeringkatRapor({
          kelas,
          tahunAjaran: periode.tahunAjaran,
          semester: periode.semester,
          role: profile.role,
        }),
        getRaporCapaianPublikasi(kelas, periode.tahunAjaran, periode.semester),
      ])
      setPub(p)
      setHasil(h)
      setPubCap(c)
    } catch (err) {
      console.error(err)
      setGalat(
        'Gagal memuat. Periksa koneksi, hak akses, dan apakah rules rapor_peringkat_* sudah di-deploy.',
      )
      setPub(null)
      setHasil(null)
    } finally {
      setMemuat(false)
    }
  }, [kelas, periode, profile.role])

  useEffect(() => {
    void muat()
  }, [muat])

  async function jalankanPublish() {
    if (!periode || !kelas) return
    setMenyimpan(true)
    try {
      const nama = [profile.nama, profile.gelar].filter(Boolean).join(', ')
      const r = await publikasikanPeringkatRapor({
        kelas,
        tahunAjaran: periode.tahunAjaran,
        semester: periode.semester,
        role: profile.role,
        namaPublisher: nama,
      })
      toast.show(
        `10 besar Leger Rapor kelas ${kelas} dipublikasikan (${r.nTop} baris, ${r.nSiswaBerNilai} siswa ber-nilai).`,
      )
      setKonfirmasi(null)
      await muat()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal mempublikasikan.', true)
    } finally {
      setMenyimpan(false)
    }
  }

  async function jalankanRevoke() {
    if (!periode || !kelas) return
    setMenyimpan(true)
    try {
      await batalkanPublikasiPeringkatRapor(kelas, periode.tahunAjaran, periode.semester)
      toast.show(`Publikasi 10 besar kelas ${kelas} dibatalkan.`)
      setKonfirmasi(null)
      await muat()
    } catch (err) {
      console.error(err)
      toast.show('Gagal membatalkan publikasi.', true)
    } finally {
      setMenyimpan(false)
    }
  }

  async function jalankanPublishCap() {
    if (!periode || !kelas) return
    setMenyimpanCap(true)
    try {
      const nama = [profile.nama, profile.gelar].filter(Boolean).join(', ')
      const r = await publikasikanCapaianRapor({
        kelas,
        tahunAjaran: periode.tahunAjaran,
        semester: periode.semester,
        profil: profile,
        namaPublisher: nama,
      })
      toast.show(`Capaian rapor semester kelas ${kelas} dipublikasikan (${r.nSiswa} siswa).`)
      setKonfirmasiCap(null)
      await muat()
    } catch (err) {
      console.error(err)
      toast.show(err instanceof Error ? err.message : 'Gagal mempublikasikan capaian.', true)
    } finally {
      setMenyimpanCap(false)
    }
  }

  async function jalankanRevokeCap() {
    if (!periode || !kelas) return
    setMenyimpanCap(true)
    try {
      await batalkanPublikasiCapaianRapor(kelas, periode.tahunAjaran, periode.semester)
      toast.show(`Publikasi capaian rapor kelas ${kelas} dibatalkan.`)
      setKonfirmasiCap(null)
      await muat()
    } catch (err) {
      console.error(err)
      toast.show('Gagal membatalkan capaian.', true)
    } finally {
      setMenyimpanCap(false)
    }
  }

  const sudahPublish = pub?.published === true
  const top = hasil ? potongTopPeringkat(hasil, 10) : []
  const nMapel = hasil?.nMapelLengkap ?? 0

  if (!kelasBoleh.length) {
    return (
      <div className="space-y-4">
        {toast.node}
        <BackLink to="/akademik">Akademik</BackLink>
        <PageHeader
          title="Publikasikan 10 besar & capaian Rapor"
          subtitle="Hanya wali kelas (atau admin) yang dapat mempublikasikan peringkat ke portal orang tua."
        />
        <Notice tone="warn">
          Akun Anda belum ditetapkan sebagai wali kelas. Hubungi admin untuk penugasan wali kelas.
        </Notice>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {toast.node}
      <BackLink to="/akademik">Akademik</BackLink>
      <PageHeader
        title="Publikasikan 10 besar & capaian Rapor"
        subtitle="Hanya ranking 10 besar dan ringkasan capaian rapor semester (nilai akhir Leger Rapor). Bukan lembar rapor, bukan capaian STS/SAS murni."
        actions={
          periode ? (
            <span className="rounded-md bg-muh-50 px-2.5 py-1 text-[12px] font-medium text-muh-800">
              Semester {periode.semester} · {periode.tahunAjaran}
            </span>
          ) : null
        }
      />

      <Notice tone="info">
        Aturan ranking identik Leger: rata-rata mapel terisi (2 desimal), semua siswa yang sudah punya
        nilai ikut diperingkat, peringkat padat (nilai sama = rank sama). Buka{' '}
        <a className="font-semibold text-muh-800 underline" href={`/akademik/leger?jenis=rapor&kelas=${encodeURIComponent(kelas)}`}>
          Leger → tab Rapor
        </a>{' '}
        kelas ini untuk memverifikasi angka sebelum publish.
      </Notice>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[140px]">
          <span className="mb-1 block text-[12px] font-medium text-muted">Kelas</span>
          <select
            className={selectCls + ' min-w-[120px]'}
            value={kelas}
            onChange={(e) => {
              setKelas(e.target.value)
              setKonfirmasi(null)
            }}
            disabled={memuat}
          >
            {kelasBoleh.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnGhost} disabled={memuat || !periode} onClick={() => void muat()}>
          Muat ulang
        </button>
      </div>

      {galat && <Notice tone="error">{galat}</Notice>}

      {memuat && (
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <Spinner /> Menghitung ranking Leger Rapor…
        </div>
      )}

      {!memuat && periode && hasil && (
        <>
          <StatStrip
            items={[
              { label: 'Siswa aktif', value: hasil.nSiswa },
              { label: 'Sudah ber-nilai', value: hasil.nSiswaBerNilai },
              { label: 'Mapel di leger', value: nMapel },
              {
                label: 'Status portal',
                value: sudahPublish ? 'Dipublikasikan' : 'Belum',
              },
            ]}
          />

          {hasil.nSiswaBerNilai === 0 && (
            <Notice tone="warn">
              Belum ada nilai akhir rapor. Isi SLM/STS/SAS, pastikan Leger tab Rapor menampilkan angka,
              baru publikasikan.
            </Notice>
          )}

          <section className="card-soft overflow-hidden">
            <div className="border-b border-border bg-slate-50/80 px-3.5 py-2.5">
              <h2 className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                Pratinjau 10 besar (rank ≤ 10, seri ikut)
              </h2>
            </div>
            {top.length === 0 ? (
              <p className="px-3.5 py-4 text-[13px] text-muted">Belum ada siswa yang bisa diperingkat.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2 font-semibold">Rank</th>
                      <th className="px-2 py-2 font-semibold">Nama</th>
                      <th className="px-2 py-2 text-center font-semibold">Rata</th>
                      <th className="px-2 py-2 text-center font-semibold">Total</th>
                      <th className="px-3 py-2 text-center font-semibold">Mapel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {top.map((b) => (
                      <tr key={b.siswaId} className="border-b border-border/70 odd:bg-white even:bg-slate-50/40">
                        <td className="px-3 py-2 font-semibold tabular-nums text-muh-800">{b.peringkat}</td>
                        <td className="px-2 py-2 font-medium text-slate-900">{b.nama}</td>
                        <td className="px-2 py-2 text-center tabular-nums">{fmtRata(b.rata)}</td>
                        <td className="px-2 py-2 text-center tabular-nums text-slate-700">
                          {b.total == null ? '–' : Math.round(b.total)}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-muted">
                          {b.nTerisi}/{hasil.nMapelLengkap}
                          {b.nTerisi < hasil.nMapelLengkap ? (
                            <span className="ml-1 text-[11px] text-amber-700">(belum lengkap)</span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card-soft space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-semibold text-slate-900">Status di portal ortu</h2>
              {sudahPublish ? (
                <Badge tone="ok">Dipublikasikan</Badge>
              ) : (
                <Badge tone="peach">Belum dipublikasikan</Badge>
              )}
            </div>

            {sudahPublish && pub?.publishedAt && (
              <p className="text-[13px] text-muted">
                {FMT.format(pub.publishedAt)}
                {pub.publishedByNama ? ` · oleh ${pub.publishedByNama}` : ''}
                {pub.nTop != null ? ` · ${pub.nTop} baris di snapshot` : ''}
              </p>
            )}

            {!sudahPublish && (
              <p className="text-[13px] text-muted">
                Setelah dipublikasikan, portal menampilkan daftar di atas sebagai snapshot. Mengubah
                nilai di Leger tidak mengubah portal sampai Anda publikasikan ulang.
              </p>
            )}

            {konfirmasi === 'publish' && (
              <div className="space-y-2 rounded-lg border border-border bg-slate-50 p-3">
                <p className="text-[13px] text-slate-800">
                  Publikasikan <strong>10 besar Leger Rapor</strong> kelas <strong>{kelas}</strong>?
                  Snapshot memakai angka yang sama dengan pratinjau (nilai akhir rapor, bukan SAS
                  murni).
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={menyimpan || hasil.nSiswaBerNilai === 0}
                    onClick={() => void jalankanPublish()}
                  >
                    {menyimpan ? 'Menyimpan…' : 'Ya, publikasikan'}
                  </button>
                  <button type="button" className={btnGhost} disabled={menyimpan} onClick={() => setKonfirmasi(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}

            {konfirmasi === 'revoke' && (
              <div className="space-y-2 rounded-lg border border-border bg-slate-50 p-3">
                <p className="text-[13px] text-slate-800">
                  Sembunyikan 10 besar kelas <strong>{kelas}</strong> dari portal? Snapshot tetap
                  tersimpan; publish ulang akan menimpa dengan data terbaru.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={btnWarn}
                    disabled={menyimpan}
                    onClick={() => void jalankanRevoke()}
                  >
                    {menyimpan ? 'Menyimpan…' : 'Ya, batalkan publikasi'}
                  </button>
                  <button type="button" className={btnGhost} disabled={menyimpan} onClick={() => setKonfirmasi(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}

            {!konfirmasi && (
              <div className="flex flex-wrap gap-2">
                {!sudahPublish ? (
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={menyimpan || hasil.nSiswaBerNilai === 0}
                    onClick={() => setKonfirmasi('publish')}
                  >
                    Publikasikan 10 besar
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={btnPrimary}
                      disabled={menyimpan || hasil.nSiswaBerNilai === 0}
                      onClick={() => setKonfirmasi('publish')}
                    >
                      Perbarui publikasi
                    </button>
                    <button
                      type="button"
                      className={btnGhost}
                      disabled={menyimpan}
                      onClick={() => setKonfirmasi('revoke')}
                    >
                      Batalkan publikasi
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="card-soft space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-semibold text-slate-900">Capaian rapor semester (portal)</h2>
              {pubCap?.published ? (
                <Badge tone="ok">Dipublikasikan</Badge>
              ) : (
                <Badge tone="peach">Belum dipublikasikan</Badge>
              )}
            </div>
            <p className="text-[13px] text-muted">
              Kalimat capaian per mapel dari <strong>nilai akhir rapor</strong> (sama Leger tab Rapor /
              cetak rapor semester). Portal menampilkan ringkasan untuk ananda saja —{' '}
              <strong>bukan</strong> lembar rapor lengkap, <strong>bukan</strong> capaian STS.
            </p>
            {pubCap?.published && pubCap.publishedAt && (
              <p className="text-[13px] text-muted">
                {FMT.format(pubCap.publishedAt)}
                {pubCap.publishedByNama ? ` · oleh ${pubCap.publishedByNama}` : ''}
                {pubCap.nSiswa != null ? ` · ${pubCap.nSiswa} siswa` : ''}
              </p>
            )}
            {konfirmasiCap === 'publish' && (
              <div className="space-y-2 rounded-lg border border-border bg-slate-50 p-3">
                <p className="text-[13px] text-slate-800">
                  Publikasikan <strong>capaian rapor semester</strong> kelas <strong>{kelas}</strong>?
                  Snapshot memakai rumus nilai akhir rapor (SLM+STS efektif+SAS per TP).
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnPrimary} disabled={menyimpanCap} onClick={() => void jalankanPublishCap()}>
                    {menyimpanCap ? 'Menyimpan…' : 'Ya, publikasikan capaian'}
                  </button>
                  <button type="button" className={btnGhost} disabled={menyimpanCap} onClick={() => setKonfirmasiCap(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
            {konfirmasiCap === 'revoke' && (
              <div className="space-y-2 rounded-lg border border-border bg-slate-50 p-3">
                <p className="text-[13px] text-slate-800">
                  Sembunyikan capaian rapor kelas <strong>{kelas}</strong> dari portal?
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnWarn} disabled={menyimpanCap} onClick={() => void jalankanRevokeCap()}>
                    {menyimpanCap ? 'Menyimpan…' : 'Ya, batalkan'}
                  </button>
                  <button type="button" className={btnGhost} disabled={menyimpanCap} onClick={() => setKonfirmasiCap(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
            {!konfirmasiCap && (
              <div className="flex flex-wrap gap-2">
                {!pubCap?.published ? (
                  <button type="button" className={btnPrimary} disabled={menyimpanCap} onClick={() => setKonfirmasiCap('publish')}>
                    Publikasikan capaian rapor
                  </button>
                ) : (
                  <>
                    <button type="button" className={btnPrimary} disabled={menyimpanCap} onClick={() => setKonfirmasiCap('publish')}>
                      Perbarui capaian
                    </button>
                    <button type="button" className={btnGhost} disabled={menyimpanCap} onClick={() => setKonfirmasiCap('revoke')}>
                      Batalkan capaian
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
