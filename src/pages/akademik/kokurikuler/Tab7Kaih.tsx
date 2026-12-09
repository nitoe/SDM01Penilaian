import { useCallback, useEffect, useState } from 'react'
import { getSiswaList } from '../../../lib/tahsinData'
import { getG7kaihByKelas, simpanG7kaihBanyak } from '../../../lib/kokurikuler'
import KuesionerRumahPanel from '../KuesionerRumahPanel'
import { getKuesionerRumahByKelas } from '../../../lib/kuesionerRumah'
import { rencanaSinkron, type HasilSinkron } from '../../../lib/kuesionerRumahRumus'
import type { AppUser } from '../../../types/user'
import type { SiswaTahsin } from '../../../types/tahsin'
import { type CatatanKebiasaan, type LevelDpl, DAFTAR_KEBIASAAN_7KAIH, DPL_LEVEL_LABEL, KEBIASAAN_SULIT_VERIFIKASI_7KAIH } from '../../../types/kokurikuler'
import { Bantuan, BilahAksi, Laci, Notice, Spinner, btnGhost, btnPrimary, selectCls } from './ui'

/** Warna latar sel agar level mudah dipindai; hanya penanda, bukan satu-satunya penanda (ada angka). */
const WARNA_LEVEL_7KAIH: Record<number, string> = {
  1: 'bg-rose-50',
  2: 'bg-amber-50',
  3: 'bg-emerald-50',
  4: 'bg-sky-50',
}

/** Sel level dibuat lebih besar agar mudah diklik dan dibaca; kolom «Atur semua» sedikit lebih kecil. */
const selectNilai = selectCls.replace('text-[14px]', 'text-[15px] font-medium')
const selectKolom = selectCls.replace('text-[14px]', 'text-[13px]')

type LevelSiswa = Record<string, Record<string, LevelDpl | null>>

/**
 * 7KAIH — daftar nilai: baris = siswa, kolom = 7 kebiasaan, isi = level 1–4 (skala DPL).
 * Tidak ditautkan ke DPL. Observasi ringkas sekali per semester, bukan jurnal harian.
 */
export default function Tab7Kaih({
  kelas,
  periode,
  labelPeriode,
  bisaTulis,
  profile,
  toast,
  onBerubah,
  onBelumTersimpan,
}: {
  kelas: string
  periode: { tahunAjaran: string; semester: '1' | '2' }
  labelPeriode: string
  bisaTulis: boolean
  profile: AppUser
  toast: { show: (m: string, err?: boolean) => void }
  /** Dipanggil setelah data tersimpan, agar ringkasan di menu samping diperbarui. */
  onBerubah?: () => void
  /** Jumlah siswa yang berubah dan belum disimpan; dipakai untuk konfirmasi saat berpindah bagian. */
  onBelumTersimpan?: (n: number) => void
}) {
  const [laciBuka, setLaciBuka] = useState(false)
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  // Data dari database (termasuk catatan/dplId lama, dipertahankan saat menyimpan).
  const [tersimpan, setTersimpan] = useState<Record<string, Record<string, CatatanKebiasaan>>>({})
  const [level, setLevel] = useState<LevelSiswa>({})
  const [ubah, setUbah] = useState<Set<string>>(new Set())
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)
  // Sinkron dari isian orang tua (kuesioner «Kegiatan Anak di Rumah»)
  const [sinkronSibuk, setSinkronSibuk] = useState(false)
  const [sinkronTimpa, setSinkronTimpa] = useState(false)
  const [sinkronSeragam, setSinkronSeragam] = useState(false)
  const [sinkronHasil, setSinkronHasil] = useState<HasilSinkron['ringkasan'] | null>(null)

  const muat = useCallback(async () => {
    setGalat('')
    try {
      const [s, g] = await Promise.all([
        getSiswaList(kelas, { role: profile.role, kelasAmpu: [kelas] }),
        getG7kaihByKelas(kelas, periode),
      ])
      const simpanan: Record<string, Record<string, CatatanKebiasaan>> = {}
      const lv: LevelSiswa = {}
      for (const [sid, dok] of Object.entries(g)) {
        simpanan[sid] = dok.kebiasaan
        lv[sid] = {}
        for (const k of DAFTAR_KEBIASAAN_7KAIH) lv[sid][k.id] = dok.kebiasaan[k.id]?.level ?? null
      }
      setSiswa(s)
      setTersimpan(simpanan)
      setLevel(lv)
      setUbah(new Set())
    } catch (e) {
      console.error(e)
      setGalat('Gagal memuat 7KAIH. Pastikan rules g7kaih sudah di-deploy.')
      setSiswa([])
    }
  }, [kelas, periode, profile.role])

  useEffect(() => {
    void muat()
  }, [muat])

  useEffect(() => {
    onBelumTersimpan?.(ubah.size)
  }, [ubah.size, onBelumTersimpan])
  useEffect(() => () => onBelumTersimpan?.(0), [onBelumTersimpan])

  function ambil(siswaId: string, kebiasaanId: string): LevelDpl | null {
    return level[siswaId]?.[kebiasaanId] ?? null
  }

  function setNilai(siswaId: string, kebiasaanId: string, v: LevelDpl | null) {
    setLevel((prev) => ({ ...prev, [siswaId]: { ...(prev[siswaId] || {}), [kebiasaanId]: v } }))
    setUbah((prev) => new Set(prev).add(siswaId))
  }

  /**
   * Atur seluruh kolom satu kebiasaan: v = level (menimpa isian yang ada) atau null (kosongkan).
   * Hanya siswa yang nilainya benar-benar berubah yang ditandai berubah.
   */
  function aturKolom(kebiasaanId: string, v: LevelDpl | null) {
    const target = (siswa || []).filter((s) => ambil(s.id, kebiasaanId) !== v)
    if (!target.length) return
    setLevel((prev) => {
      const next = { ...prev }
      for (const s of target) next[s.id] = { ...(next[s.id] || {}), [kebiasaanId]: v }
      return next
    })
    setUbah((prev) => {
      const next = new Set(prev)
      for (const s of target) next.add(s.id)
      return next
    })
  }

  /** Usulan dari isian orang tua: hanya mengisi sel (belum tersimpan); wali kelas tetap menekan Simpan. */
  function terapkanUsulan(siswaId: string, levels: Record<string, LevelDpl>) {
    setLevel((prev) => ({ ...prev, [siswaId]: { ...(prev[siswaId] || {}), ...levels } }))
    setUbah((prev) => new Set(prev).add(siswaId))
  }

  /**
   * Ambil isian orang tua yang sudah TERKIRIM dan isi sel tabel dari usulannya. Hanya mengubah isi layar
   * (sel ditandai belum tersimpan); wali kelas meninjau lalu menekan Simpan. Bawaan: tidak menimpa sel
   * yang sudah terisi dan melewati siswa dengan pola jawaban seragam.
   */
  async function sinkronDariOrtu() {
    if (!siswa || sinkronSibuk) return
    setSinkronSibuk(true)
    setSinkronHasil(null)
    try {
      const data = await getKuesionerRumahByKelas(kelas, periode)
      const rencana = rencanaSinkron({
        siswaIds: siswa.map((sw) => sw.id),
        data,
        levelSekarang: level,
        timpa: sinkronTimpa,
        sertakanSeragam: sinkronSeragam,
      })
      const idIsi = Object.keys(rencana.isi)
      if (idIsi.length) {
        setLevel((prev) => {
          const next = { ...prev }
          for (const sid of idIsi) next[sid] = { ...(next[sid] || {}), ...rencana.isi[sid] }
          return next
        })
        setUbah((prev) => {
          const next = new Set(prev)
          for (const sid of idIsi) next.add(sid)
          return next
        })
      }
      setSinkronHasil(rencana.ringkasan)
    } catch (e) {
      console.error(e)
      toast.show('Gagal mengambil isian orang tua. Pastikan rules terbaru sudah di-deploy.', true)
    } finally {
      setSinkronSibuk(false)
    }
  }

  async function simpan() {
    const daftar = (siswa || []).filter((s) => ubah.has(s.id))
    if (!daftar.length) {
      toast.show('Belum ada perubahan untuk disimpan.')
      return
    }
    setSibuk(true)
    try {
      await simpanG7kaihBanyak({
        kelas,
        semester: periode.semester,
        tahunAjaran: periode.tahunAjaran,
        items: daftar.map((s) => {
          const kebiasaan: Record<string, CatatanKebiasaan> = {}
          for (const k of DAFTAR_KEBIASAAN_7KAIH) {
            kebiasaan[k.id] = { ...(tersimpan[s.id]?.[k.id] || {}), level: ambil(s.id, k.id) }
          }
          return { siswaId: s.id, kebiasaan }
        }),
      })
      toast.show(`7KAIH tersimpan untuk ${daftar.length} siswa.`)
      await muat()
      onBerubah?.()
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyimpan 7KAIH.', true)
    } finally {
      setSibuk(false)
    }
  }

  if (siswa === null) return <Spinner />
  if (galat) return <Notice tone="error">{galat}</Notice>

  const totalKebiasaan = DAFTAR_KEBIASAAN_7KAIH.length
  const jumlahTerisi = (siswaId: string) =>
    DAFTAR_KEBIASAAN_7KAIH.filter((k) => ambil(siswaId, k.id) !== null).length

  return (
    <div className="space-y-4">
      <BilahAksi>
        <div className="flex flex-wrap items-center gap-2">
          {bisaTulis && siswa.length > 0 && (
            <>
              <button
                type="button"
                disabled={sinkronSibuk}
                onClick={() => void sinkronDariOrtu()}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-[14px] font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                {sinkronSibuk ? 'Mengambil…' : 'Ambil dari isian orang tua'}
              </button>
              <details className="relative">
                <summary className={`${btnGhost} cursor-pointer list-none select-none`}>Opsi ▾</summary>
                <div className="absolute left-0 top-full z-20 mt-1 w-72 space-y-2 rounded-lg border border-border bg-white p-3 shadow-lg">
                  <label className="flex items-start gap-2 text-[13px] text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={sinkronTimpa}
                      onChange={(e) => setSinkronTimpa(e.target.checked)}
                    />
                    Timpa nilai yang sudah terisi
                  </label>
                  <label className="flex items-start gap-2 text-[13px] text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={sinkronSeragam}
                      onChange={(e) => setSinkronSeragam(e.target.checked)}
                    />
                    Sertakan jawaban yang tampak seragam
                  </label>
                </div>
              </details>
            </>
          )}
          <button type="button" className={btnGhost} onClick={() => setLaciBuka(true)}>
            Isian orang tua
          </button>
        </div>
        {bisaTulis && siswa.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {ubah.size > 0 && (
              <span className="text-[13px] font-medium text-amber-800">{ubah.size} siswa berubah</span>
            )}
            {ubah.size > 0 && (
              <button type="button" className={btnGhost} disabled={sibuk} onClick={() => void muat()}>
                Batalkan
              </button>
            )}
            <button
              type="button"
              className={btnPrimary}
              disabled={sibuk || ubah.size === 0}
              onClick={() => void simpan()}
            >
              {sibuk ? 'Menyimpan…' : 'Simpan 7KAIH'}
            </button>
          </div>
        )}
      </BilahAksi>

      {sinkronHasil && (
        <div role="status" className="space-y-0.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-[14px] text-slate-800">
          <p className="font-semibold">
            {sinkronHasil.selDiisi > 0
              ? `${sinkronHasil.selDiisi} sel terisi untuk ${sinkronHasil.siswaDiisi} siswa. Jangan lupa tekan Simpan.`
              : 'Tidak ada sel yang perlu diisi.'}
          </p>
          {sinkronHasil.belumMengirim > 0 && <p>{sinkronHasil.belumMengirim} siswa belum mengirim isian.</p>}
          {sinkronHasil.selSudahAda > 0 && (
            <p>{sinkronHasil.selSudahAda} sel dilewati karena sudah ada nilainya (centang «Timpa» di Opsi bila ingin mengganti).</p>
          )}
          {sinkronHasil.selSudahSama > 0 && <p>{sinkronHasil.selSudahSama} sel sudah sama dengan usulan.</p>}
          {sinkronHasil.selBelumTeramati > 0 && (
            <p>{sinkronHasil.selBelumTeramati} sel belum teramati (jawaban kurang dari 2 butir) dan dibiarkan kosong.</p>
          )}
          {sinkronHasil.siswaSeragam.length > 0 && (
            <p className="text-amber-800">
              Dilewati karena jawaban tampak seragam, periksa manual:{' '}
              {sinkronHasil.siswaSeragam.map((sid) => siswa.find((sw) => sw.id === sid)?.nama ?? sid).join(', ')}.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
        {DPL_LEVEL_LABEL.map((lab, i) => (
          <span key={lab} className={`rounded-md px-2.5 py-1 ${WARNA_LEVEL_7KAIH[i + 1]}`}>
            {i + 1} = {lab}
          </span>
        ))}
        <span className="text-muted">Semester {labelPeriode}</span>
      </div>

      <Bantuan>
        <p>
          Observasi ringkas sekali per semester ({labelPeriode}), bukan jurnal harian. Pembiasaan dinilai dengan 4
          level dan tidak dikaitkan dengan DPL.
        </p>
        <p>
          Bangun Pagi, Makan Sehat, dan Tidur Cepat sulit diverifikasi sehingga boleh dikosongkan. Menu «Isi…»
          di atas tiap kolom menimpa seluruh isian kolom itu (atau mengosongkannya).
        </p>
        <p>
          Cara cepat: klik sebuah sel lalu ketik angka 1 sampai 4, kemudian tekan Tab untuk pindah ke sel berikutnya.
          Perubahan baru tersimpan setelah tombol Simpan 7KAIH ditekan; tombol itu menempel di bagian atas.
        </p>
        <p>
          «Ambil dari isian orang tua» mengisi tabel dari jawaban orang tua yang sudah terkirim. Itu hanya mengisi
          layar: tinjau, sesuaikan dengan pengamatan Anda, lalu Simpan.
        </p>
      </Bantuan>

      <Laci buka={laciBuka} onTutup={() => setLaciBuka(false)} judul="Isian orang tua: Kegiatan Anak di Rumah">
        <KuesionerRumahPanel
          kelas={kelas}
          periode={periode}
          siswa={siswa.map((sw) => ({ id: sw.id, nama: sw.nama }))}
          bisaTulis={bisaTulis}
          toast={toast}
          onTerapkan={terapkanUsulan}
          modeLaci
        />
      </Laci>

      {siswa.length === 0 ? (
        <Notice tone="info">Belum ada data siswa di kelas ini.</Notice>
      ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-white shadow-sm">
          <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-left text-[14px]">
            <thead className="bg-slate-50 text-[12px] font-semibold text-slate-600">
              <tr>
                <th className="sticky left-0 z-20 min-w-[9.5rem] max-w-[12rem] border-b border-border bg-slate-50 px-3 py-3 align-bottom shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                  Siswa
                </th>
                {DAFTAR_KEBIASAAN_7KAIH.map((k) => {
                  const sulit = (KEBIASAAN_SULIT_VERIFIKASI_7KAIH as readonly string[]).includes(k.id)
                  return (
                    <th
                      key={k.id}
                      className="min-w-[5.25rem] border-b border-border px-1.5 py-2.5 align-top text-center"
                    >
                      <span className="mx-auto flex min-h-[2.5rem] max-w-[5.75rem] items-end justify-center text-center text-[12px] font-semibold leading-snug text-slate-700">
                        {k.label}
                      </span>
                      <span className="mt-0.5 block h-4 text-[12px] font-normal leading-4 text-muted">
                        {sulit ? 'boleh kosong' : '\u00A0'}
                      </span>
                      {bisaTulis && (
                        <div className="mx-auto mt-1.5 w-full max-w-[5.5rem]">
                          <select
                            className={`${selectKolom} w-full px-1.5 py-1 text-center font-normal`}
                            value=""
                            aria-label={`Atur seluruh kolom ${k.label}`}
                            title="Atur seluruh kolom (menimpa isian yang ada)"
                            onChange={(e) => {
                              const val = e.target.value
                              if (val === 'kosong') aturKolom(k.id, null)
                              else if (['1', '2', '3', '4'].includes(val)) aturKolom(k.id, Number(val) as LevelDpl)
                            }}
                          >
                            <option value="">Isi…</option>
                            {DPL_LEVEL_LABEL.map((lab, i) => (
                              <option key={lab} value={i + 1}>
                                Semua {i + 1}
                              </option>
                            ))}
                            <option value="kosong">Kosongkan</option>
                          </select>
                        </div>
                      )}
                    </th>
                  )
                })}
                <th className="min-w-[3.25rem] border-b border-border px-3 py-3 text-center align-bottom">
                  Terisi
                </th>
              </tr>
            </thead>
            <tbody>
              {siswa.map((sw) => {
                const terisi = jumlahTerisi(sw.id)
                return (
                  <tr key={sw.id} className="group border-t border-border transition-colors hover:bg-slate-50/80">
                    <td className="sticky left-0 z-10 max-w-[12rem] truncate border-b border-border/60 bg-white px-3 py-2 font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50/80">
                      {sw.nama}
                      {ubah.has(sw.id) && <span className="ml-1.5 text-[12px] text-amber-700">●</span>}
                    </td>
                    {DAFTAR_KEBIASAAN_7KAIH.map((k) => {
                      const v = ambil(sw.id, k.id)
                      return (
                        <td key={k.id} className="border-b border-border/60 px-1.5 py-1.5 text-center">
                          <div className="mx-auto w-full max-w-[5.5rem]">
                            <select
                              className={`${selectNilai} w-full px-1.5 py-2 text-center ${v ? WARNA_LEVEL_7KAIH[v] : ''}`}
                              value={v ?? ''}
                              disabled={!bisaTulis}
                              aria-label={`${k.label} — ${sw.nama}`}
                              title={v ? DPL_LEVEL_LABEL[v - 1] : 'Belum diisi'}
                              onChange={(e) => {
                                const n = Number(e.target.value)
                                setNilai(sw.id, k.id, n >= 1 && n <= 4 ? (n as LevelDpl) : null)
                              }}
                            >
                              <option value="">—</option>
                              {DPL_LEVEL_LABEL.map((lab, i) => (
                                <option key={lab} value={i + 1}>
                                  {i + 1}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                      )
                    })}
                    <td className="whitespace-nowrap border-b border-border/60 px-3 py-2 text-center tabular-nums text-slate-600">
                      {terisi}/{totalKebiasaan}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {bisaTulis && siswa.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          <button
            type="button"
            className={btnPrimary}
            disabled={sibuk || ubah.size === 0}
            onClick={() => void simpan()}
          >
            {sibuk ? 'Menyimpan…' : `Simpan 7KAIH${ubah.size ? ` (${ubah.size} siswa)` : ''}`}
          </button>
          {ubah.size > 0 && (
            <button type="button" className={btnGhost} disabled={sibuk} onClick={() => void muat()}>
              Batalkan
            </button>
          )}
        </div>
      )}
    </div>
  )
}
