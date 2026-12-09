import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getGerbangRumah,
  getKuesionerRumahByKelas,
  hapusFotoPeriode,
  kebiasaanDariPathFoto,
  setGerbangRumah,
  tandaiDitinjau,
  urlFotoRumah,
  type PeriodeRumah,
} from '../../lib/kuesionerRumah'
import { hitungUsulan } from '../../lib/kuesionerRumahRumus'
import { BANK_KUESIONER_RUMAH, OPSI_FREKUENSI } from '../../types/kuesionerRumah'
import type { GerbangKuesionerRumah, KuesionerRumah } from '../../types/kuesionerRumah'
import { DAFTAR_KEBIASAAN_7KAIH, DPL_LEVEL_LABEL } from '../../types/kokurikuler'
import type { LevelDpl } from '../../types/kokurikuler'
import { Notice, Spinner, btnDangerGhostSm, btnGhostSm, btnPrimarySm } from './kokurikuler/ui'

interface SiswaRingkas {
  id: string
  nama: string
}

/**
 * Panel isian orang tua («Kegiatan Anak di Rumah») di tab 7KAIH.
 * Hanya MEMBERI USULAN level. Level baru berlaku setelah wali kelas menekan «Pakai» lalu «Simpan 7KAIH»
 * di tabel utama (onTerapkan hanya mengubah sel yang belum tersimpan). ANTIREGRESI §Kuesioner.Rumah.
 */
export default function KuesionerRumahPanel({
  kelas,
  periode,
  siswa,
  bisaTulis,
  toast,
  onTerapkan,
  modeLaci = false,
}: {
  kelas: string
  periode: PeriodeRumah
  siswa: SiswaRingkas[]
  bisaTulis: boolean
  toast: { show: (m: string, err?: boolean) => void }
  onTerapkan: (siswaId: string, levels: Record<string, LevelDpl>) => void
  /** Dipakai di dalam laci: isi selalu terbuka dan tombol lipat disembunyikan. */
  modeLaci?: boolean
}) {
  const [terbukaSendiri, setTerbuka] = useState(false)
  const terbuka = modeLaci || terbukaSendiri
  const [gerbang, setGerbang] = useState<GerbangKuesionerRumah | null>(null)
  const [data, setData] = useState<Record<string, KuesionerRumah> | null>(null)
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)

  const muat = useCallback(async () => {
    setGalat('')
    try {
      const [g, d] = await Promise.all([getGerbangRumah(kelas, periode), getKuesionerRumahByKelas(kelas, periode)])
      setGerbang(g)
      setData(d)
    } catch (e) {
      console.error(e)
      setGalat('Gagal memuat isian orang tua. Pastikan rules terbaru sudah di-deploy.')
      setData({})
    }
  }, [kelas, periode])

  useEffect(() => {
    void muat()
  }, [muat])

  const usulan = useMemo(() => {
    const m: Record<string, ReturnType<typeof hitungUsulan>> = {}
    for (const [sid, k] of Object.entries(data ?? {})) m[sid] = hitungUsulan(k.jawaban)
    return m
  }, [data])

  const jumlahKirim = Object.values(data ?? {}).filter((k) => k.dikirimAt !== null).length
  const jumlahFoto = Object.values(data ?? {}).reduce((n, k) => n + k.foto.length, 0)

  async function ubahGerbang(buka: boolean) {
    setSibuk(true)
    try {
      await setGerbangRumah(kelas, periode, buka)
      toast.show(buka ? 'Isian orang tua dibuka.' : 'Isian orang tua ditutup.')
      await muat()
    } catch (e) {
      console.error(e)
      toast.show('Gagal mengubah status isian orang tua.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function hapusFoto() {
    if (!data) return
    const ok = window.confirm(
      `Hapus ${jumlahFoto} foto kegiatan di rumah untuk kelas ${kelas}? Lakukan hanya setelah rapor semester selesai. Tindakan ini tidak dapat dibatalkan.`,
    )
    if (!ok) return
    setSibuk(true)
    try {
      const r = await hapusFotoPeriode(kelas, periode, data)
      toast.show(r.galat ? `${r.terhapus} foto terhapus, ${r.galat} gagal.` : `${r.terhapus} foto terhapus.`, r.galat > 0)
      await muat()
    } catch (e) {
      console.error(e)
      toast.show('Gagal menghapus foto.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function tinjau(k: KuesionerRumah) {
    try {
      await tandaiDitinjau(k.id)
      await muat()
    } catch (e) {
      console.error(e)
      toast.show('Gagal menandai ditinjau.', true)
    }
  }

  function pakaiSemua(siswaId: string) {
    const u = usulan[siswaId]
    if (!u) return
    const levels: Record<string, LevelDpl> = {}
    for (const [kid, v] of Object.entries(u.perKebiasaan)) if (v.level) levels[kid] = v.level
    if (!Object.keys(levels).length) {
      toast.show('Belum ada usulan yang bisa dipakai untuk siswa ini.')
      return
    }
    onTerapkan(siswaId, levels)
  }

  return (
    <div className="rounded-xl border border-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-slate-800">Isian orang tua: Kegiatan Anak di Rumah</div>
          <div className="mt-0.5 text-[13px] text-muted">
            {data === null
              ? 'Memuat…'
              : `${jumlahKirim} dari ${siswa.length} orang tua sudah mengirim${jumlahFoto ? ` · ${jumlahFoto} foto` : ''}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-1 text-[13px] font-semibold ${
              gerbang?.buka ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {gerbang === null ? '…' : gerbang.buka ? 'Sedang dibuka untuk orang tua' : 'Belum dibuka'}
          </span>
          {bisaTulis && gerbang && (
            <button
              type="button"
              disabled={sibuk}
              onClick={() => void ubahGerbang(!gerbang.buka)}
              className={
                gerbang.buka
                  ? 'rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[14px] font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60'
                  : 'rounded-lg bg-emerald-600 px-3.5 py-2 text-[14px] font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60'
              }
            >
              {gerbang.buka ? 'Tutup isian' : 'Buka isian untuk orang tua'}
            </button>
          )}
          {!modeLaci && (
            <button
              type="button"
              className="rounded-lg border border-border bg-white px-3 py-2 text-[14px] font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              onClick={() => setTerbuka((v) => !v)}
              aria-expanded={terbuka}
            >
              {terbuka ? 'Sembunyikan isian ▴' : 'Lihat isian ▾'}
            </button>
          )}
        </div>
      </div>
      {galat && !terbuka && <div className="px-4 pb-3 text-[13px] text-red-700">{galat}</div>}

      {terbuka && (
        <div className="space-y-3 border-t border-border px-4 py-3">
          {data === null ? (
            <Spinner />
          ) : (
            <>
              {galat && <Notice tone="error">{galat}</Notice>}
              <p className="text-[13px] text-muted">
                Orang tua mengisi sekali per semester lewat portal. Hasilnya hanya usulan: angka usulan berasal dari
                laporan orang tua tentang kebiasaan di rumah, bukan pengamatan langsung. Tinjau, sesuaikan dengan
                pengamatan Anda di sekolah, lalu pakai dan simpan di tabel di bawah. "Belum teramati" berarti jawaban
                tidak cukup, bukan level 1.
              </p>

              <div className="flex flex-wrap items-center gap-3 text-[14px]">
                <button type="button" className={btnGhostSm} disabled={sibuk} onClick={() => void muat()}>
                  Muat ulang
                </button>
              </div>

              {siswa.length === 0 ? (
                <Notice tone="info">Belum ada data siswa di kelas ini.</Notice>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full min-w-[52rem] text-left text-[13px]">
                    <thead className="bg-slate-50 text-[12px] font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Siswa</th>
                        {DAFTAR_KEBIASAAN_7KAIH.map((k) => (
                          <th key={k.id} className="px-2 py-2 text-center">
                            {k.label}
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {siswa.map((sw) => {
                        const k = data[sw.id]
                        const u = usulan[sw.id]
                        return (
                          <tr key={sw.id} className="border-t border-border/60 align-top">
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-800">{sw.nama}</div>
                              <div className="text-[12px] text-muted">
                                {!k || k.dikirimAt === null
                                  ? 'Belum mengisi'
                                  : k.ditinjauAt
                                    ? 'Sudah ditinjau'
                                    : 'Terkirim, belum ditinjau'}
                                {k && k.foto.length > 0 ? ` · ${k.foto.length} foto` : ''}
                              </div>
                              {u?.seragam && (
                                <div className="mt-0.5 text-[12px] font-medium text-amber-700">
                                  Jawaban seragam: periksa dengan hati-hati
                                </div>
                              )}
                            </td>
                            {DAFTAR_KEBIASAAN_7KAIH.map((kb) => {
                              const x = u?.perKebiasaan[kb.id]
                              return (
                                <td key={kb.id} className="px-2 py-2 text-center">
                                  {!x ? (
                                    <span className="text-slate-300">—</span>
                                  ) : x.level === null ? (
                                    <span className="text-[12px] text-muted">Belum teramati</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="rounded border border-border px-2 py-0.5 text-[13px] tabular-nums hover:bg-slate-50 disabled:opacity-60"
                                      disabled={!bisaTulis}
                                      title={`${DPL_LEVEL_LABEL[x.level - 1]} (rata-rata ${x.rata}, ${x.terjawab}/${x.total} butir). Klik untuk memakai.`}
                                      onClick={() => onTerapkan(sw.id, { [kb.id]: x.level as LevelDpl })}
                                    >
                                      {x.level}
                                    </button>
                                  )}
                                </td>
                              )
                            })}
                            <td className="whitespace-nowrap px-2 py-2 text-center">
                              {k && (
                                <>
                                  {bisaTulis && u && (
                                    <button type="button" className={btnGhostSm} onClick={() => pakaiSemua(sw.id)}>
                                      Pakai semua
                                    </button>
                                  )}{' '}
                                  <button
                                    type="button"
                                    className={btnGhostSm}
                                    onClick={() => setDetail(detail === sw.id ? null : sw.id)}
                                  >
                                    {detail === sw.id ? 'Tutup' : 'Detail'}
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {detail && data[detail] && (
                <DetailIsian
                  k={data[detail]}
                  nama={siswa.find((s) => s.id === detail)?.nama ?? ''}
                  bisaTulis={bisaTulis}
                  onTinjau={() => void tinjau(data[detail])}
                />
              )}

              {bisaTulis && jumlahFoto > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className={btnDangerGhostSm} disabled={sibuk} onClick={() => void hapusFoto()}>
                    Hapus foto semester ini ({jumlahFoto})
                  </button>
                  <span className="text-[13px] text-muted">Lakukan setelah rapor semester selesai.</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function DetailIsian({
  k,
  nama,
  bisaTulis,
  onTinjau,
}: {
  k: KuesionerRumah
  nama: string
  bisaTulis: boolean
  onTinjau: () => void
}) {
  const [urls, setUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    let batal = false
    setUrls({})
    void Promise.all(
      k.foto.map(async (p) => {
        try {
          return [p, await urlFotoRumah(p)] as const
        } catch {
          return [p, ''] as const
        }
      }),
    ).then((hasil) => {
      if (!batal) setUrls(Object.fromEntries(hasil))
    })
    return () => {
      batal = true
    }
  }, [k.foto])

  return (
    <div className="space-y-3 rounded-lg border border-border bg-slate-50/60 p-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-800">Isian orang tua {nama}</span>
        {bisaTulis && !k.ditinjauAt && (
          <button type="button" className={btnPrimarySm} onClick={onTinjau}>
            Tandai sudah ditinjau
          </button>
        )}
      </div>

      {BANK_KUESIONER_RUMAH.map((g) => (
        <div key={g.kebiasaanId}>
          <div className="font-medium text-slate-700">
            {DAFTAR_KEBIASAAN_7KAIH.find((x) => x.id === g.kebiasaanId)?.label ?? g.kebiasaanId}
          </div>
          <ul className="ml-4 list-disc text-slate-600">
            {g.pertanyaan.map((p) => {
              const v = k.jawaban[p.id]
              return (
                <li key={p.id}>
                  {p.teks}{' '}
                  <span className="font-medium text-slate-800">
                    {v === undefined ? '(tidak tahu)' : `→ ${OPSI_FREKUENSI[v]}`}
                  </span>
                </li>
              )
            })}
          </ul>
          {k.foto
            .filter((p) => kebiasaanDariPathFoto(p) === g.kebiasaanId)
            .map((p) =>
              urls[p] ? (
                <a key={p} href={urls[p]} target="_blank" rel="noreferrer" className="mr-2 mt-1 inline-block">
                  <img src={urls[p]} alt={`Foto ${g.judul}`} className="h-24 rounded border border-border object-cover" />
                </a>
              ) : null,
            )}
        </div>
      ))}

      {k.cerita && (
        <div>
          <div className="font-medium text-slate-700">Cerita orang tua</div>
          <p className="whitespace-pre-wrap text-slate-600">{k.cerita}</p>
        </div>
      )}
    </div>
  )
}
