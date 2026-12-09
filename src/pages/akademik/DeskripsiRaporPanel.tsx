import { useCallback, useEffect, useMemo, useState } from 'react'
import { getKokurikulerKelas, simpanKokurikulerBanyak } from '../../lib/raporData'
import { adaBukti, type Bukti7kaih } from '../../lib/deskripsiKokurikulerRumus'
import {
  buktiStemPerDpl,
  susunDrafDenganBatas,
  type BahanDplProyek,
  type BuktiStemPerDpl,
} from '../../lib/capaianStemRumus'
import {
  getDplByKelas,
  getG7kaihByKelas,
  getNilaiDplByProyek,
  getNilaiProyekByProyek,
  getProyekStemByKelas,
} from '../../lib/kokurikuler'
import { getSiswaList } from '../../lib/tahsinData'
import { BATAS_KOKURIKULER } from '../../types/raporData'
import { DAFTAR_KEBIASAAN_7KAIH, DPL_LEVEL_LABEL, rataNilaiProyek } from '../../types/kokurikuler'
import type { Dpl, G7kaih } from '../../types/kokurikuler'
import type { SiswaTahsin } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import { Notice, Spinner, btnGhost, btnGhostSm, btnPrimary, inputCls } from './shared'

type BuktiSiswa = { stem: BuktiStemPerDpl[]; bahan: BahanDplProyek[]; kebiasaan: Bukti7kaih[] }

/**
 * Tab «Deskripsi Rapor» di menu Kokurikuler: satu deskripsi kokurikuler per siswa per semester, yang tercetak
 * di rapor semester (koleksi `kokurikuler_rapor`, dibaca Rapor lewat getKokurikulerKelas).
 * Bukti dibaca dari Proyek STEM (level DPL) dan 7KAIH (level per kebiasaan); draf otomatis hanya titik awal,
 * tidak pernah menyimpan sendiri. Wali kelas menulis; admin hanya melihat. Hanya siswa yang berubah yang disimpan.
 */
export default function DeskripsiRaporPanel({
  kelas,
  periode,
  labelPeriode,
  bisaTulis,
  profile,
  toast,
}: {
  kelas: string
  periode: { tahunAjaran: string; semester: '1' | '2' }
  labelPeriode: string
  bisaTulis: boolean
  profile: AppUser
  toast: { show: (m: string, err?: boolean) => void }
}) {
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  const [bukti, setBukti] = useState<Record<string, BuktiSiswa>>({})
  const [dplKelas, setDplKelas] = useState<Dpl[]>([])
  const [tersimpan, setTersimpan] = useState<Record<string, string>>({})
  const [teks, setTeks] = useState<Record<string, string>>({})
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const muat = useCallback(async () => {
    setGalat('')
    try {
      const [s, dpl, proyek, g7, desk] = await Promise.all([
        getSiswaList(kelas, { role: profile.role, kelasAmpu: [kelas] }),
        getDplByKelas(kelas),
        getProyekStemByKelas(kelas, periode),
        getG7kaihByKelas(kelas, periode),
        getKokurikulerKelas(kelas, periode),
      ])
      const nilaiPerProyek = await Promise.all(proyek.map((p) => getNilaiDplByProyek(p.id, kelas)))
      const skorPerProyek = await Promise.all(proyek.map((p) => getNilaiProyekByProyek(p.id, kelas)))

      const hasil: Record<string, BuktiSiswa> = {}
      for (const sw of s) {
        // Satu bahan per proyek: skor siswa (untuk rata-rata antarproyek) + level tersimpan sebagai cadangan.
        const bahan: BahanDplProyek[] = proyek.map((p, i) => {
          const n = skorPerProyek[i]?.find((x) => x.siswaId === sw.id)
          const levelTersimpan: Record<string, number> = {}
          for (const [dplId, nd] of Object.entries(nilaiPerProyek[i]?.[sw.id] ?? {})) levelTersimpan[dplId] = nd.level
          return {
            judul: p.judul,
            dplId: p.dplId,
            subdimensiDpl: p.subdimensiDpl,
            skorSiswa: n ? rataNilaiProyek(n.nilai) : null,
            levelTersimpan,
          }
        })
        hasil[sw.id] = { stem: buktiStemPerDpl(dpl, bahan), bahan, kebiasaan: buktiKebiasaan(g7[sw.id]) }
      }

      setSiswa(s)
      setDplKelas(dpl)
      setBukti(hasil)
      setTersimpan(desk)
      setTeks({ ...desk })
    } catch (e) {
      console.error(e)
      setGalat('Gagal memuat data kokurikuler. Periksa koneksi dan hak akses.')
      setSiswa([])
    }
  }, [kelas, periode, profile.role])

  useEffect(() => {
    setSiswa(null)
    void muat()
  }, [muat])

  const berubah = useMemo(() => {
    const ids: string[] = []
    for (const sw of siswa ?? []) {
      if ((teks[sw.id] ?? '').trim() !== (tersimpan[sw.id] ?? '').trim()) ids.push(sw.id)
    }
    return ids
  }, [siswa, teks, tersimpan])

  const susunUntuk = (id: string): string => {
    const b = bukti[id]
    return b ? susunDrafDenganBatas(dplKelas, b.bahan, b.kebiasaan).teks : ''
  }

  function susunSatu(id: string) {
    if (!bisaTulis) return
    const ada = (teks[id] ?? '').trim()
    if (ada && !window.confirm('Kotak deskripsi sudah ada isinya. Timpa dengan draf otomatis?')) return
    const draf = susunUntuk(id)
    if (!draf) {
      toast.show('Belum ada bukti Proyek STEM maupun 7KAIH untuk siswa ini.', true)
      return
    }
    setTeks((t) => ({ ...t, [id]: draf }))
    toast.show('Draf disusun. Tinjau dan sunting sebelum menyimpan.')
  }

  /** Hanya mengisi kotak yang KOSONG; yang sudah ada isinya tidak disentuh. */
  function susunSemuaKosong() {
    if (!bisaTulis || !siswa) return
    const baru: Record<string, string> = {}
    for (const sw of siswa) {
      if ((teks[sw.id] ?? '').trim()) continue
      const d = susunUntuk(sw.id)
      if (d) baru[sw.id] = d
    }
    const n = Object.keys(baru).length
    if (!n) {
      toast.show('Tidak ada kotak kosong yang punya bukti untuk disusun.', true)
      return
    }
    setTeks((t) => ({ ...t, ...baru }))
    toast.show(`${n} draf disusun. Tinjau dan sunting, lalu simpan.`)
  }

  async function simpan() {
    if (!bisaTulis || !berubah.length) return
    setSibuk(true)
    try {
      const data: Record<string, string> = {}
      for (const id of berubah) data[id] = (teks[id] ?? '').trim()
      await simpanKokurikulerBanyak(kelas, periode, data)
      setTersimpan((t) => ({ ...t, ...data }))
      setTeks((t) => ({ ...t, ...data }))
      toast.show(`Deskripsi ${berubah.length} siswa tersimpan.`)
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyimpan deskripsi.', true)
    } finally {
      setSibuk(false)
    }
  }

  if (siswa === null) return <Spinner />
  if (!siswa.length) {
    return <Notice tone="warn">{galat || `Belum ada siswa aktif di kelas ${kelas}.`}</Notice>
  }

  const terisi = siswa.filter((s) => (tersimpan[s.id] ?? '').trim()).length

  return (
    <div className="space-y-4">
      {galat && <Notice tone="error">{galat}</Notice>}
      <div className="card-soft space-y-1 p-4">
        <p className="text-[13px] font-semibold text-slate-800">Deskripsi kokurikuler untuk rapor · {labelPeriode}</p>
        <p className="text-[12px] text-muted">
          Satu deskripsi per siswa; inilah yang tercetak di kolom kokurikuler rapor semester. Capaian DPL dirangkai dari
          alur kompetensi menurut subdimensi yang dipilih pada proyek; bila ada lebih dari satu proyek, skor DPL
          yang sama dirata-rata. Dipadukan dengan level 7KAIH. «Susun draf» hanya titik awal: tinjau dan sunting sebelum menyimpan. 7KAIH
          yang belum diisi tidak dihitung.
        </p>
        <p className="text-[12px] text-muted">
          Tersimpan {terisi} dari {siswa.length} siswa.
          {bisaTulis ? '' : ' Mode pantauan: hanya wali kelas yang dapat mengubah.'}
        </p>
        {bisaTulis && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={susunSemuaKosong}>
              Susun draf untuk yang masih kosong
            </button>
            <button type="button" className={btnPrimary} disabled={sibuk || !berubah.length} onClick={() => void simpan()}>
              {sibuk ? 'Menyimpan…' : berubah.length ? `Simpan perubahan (${berubah.length} siswa)` : 'Simpan perubahan'}
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {siswa.map((sw) => {
          const b = bukti[sw.id] ?? { stem: [], kebiasaan: [] }
          const nilai = teks[sw.id] ?? ''
          const ubah = berubah.includes(sw.id)
          const status = ubah ? 'Belum disimpan' : (tersimpan[sw.id] ?? '').trim() ? 'Tersimpan' : 'Belum disusun'
          return (
            <section key={sw.id} className="card-soft space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-semibold text-slate-800">{sw.nama}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    ubah ? 'bg-amber-100 text-amber-800' : status === 'Tersimpan' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {status}
                </span>
              </div>

              <details className="rounded-lg border border-border/70 bg-slate-50/60 px-3 py-2 text-[12px]">
                <summary className="cursor-pointer font-medium text-slate-700">
                  Bukti ({b.stem.length} DPL STEM · {b.kebiasaan.length} kebiasaan 7KAIH)
                </summary>
                <div className="mt-2 space-y-2">
                  <div>
                    <p className="font-semibold text-slate-700">Proyek STEM</p>
                    {b.stem.length ? (
                      <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
                        {b.stem.map((x, i) => (
                          <li key={i}>
                            <b>{x.dplNama}</b> ({DPL_LEVEL_LABEL[x.level - 1]}
                            {x.skor != null ? `, rata-rata skor ${x.skor}` : ''}) —{' '}
                            {x.deskripsi || '(tanpa deskripsi)'}{' '}
                            <span className="text-muted">· {x.proyekJudul}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted">Belum ada nilai DPL Proyek STEM untuk siswa ini semester ini.</p>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">7KAIH</p>
                    {b.kebiasaan.length ? (
                      <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
                        {b.kebiasaan.map((x) => (
                          <li key={x.label}>
                            {x.label}: {DPL_LEVEL_LABEL[x.level - 1]}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted">Belum ada level 7KAIH untuk siswa ini semester ini.</p>
                    )}
                  </div>
                </div>
              </details>

              <textarea
                className={`${inputCls} min-h-24`}
                rows={4}
                maxLength={BATAS_KOKURIKULER}
                value={nilai}
                readOnly={!bisaTulis}
                placeholder="Deskripsi kokurikuler: sebutkan nama dimensi secara eksplisit, sertakan capaian dan area yang masih perlu dikembangkan."
                onChange={(e) => setTeks((t) => ({ ...t, [sw.id]: e.target.value }))}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted">
                  {nilai.length}/{BATAS_KOKURIKULER}
                </span>
                {bisaTulis && (
                  <button
                    type="button"
                    className={btnGhostSm}
                    disabled={!adaBukti(b.stem, b.kebiasaan)}
                    title={adaBukti(b.stem, b.kebiasaan) ? '' : 'Belum ada bukti untuk disusun'}
                    onClick={() => susunSatu(sw.id)}
                  >
                    Susun draf
                  </button>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** Level 7KAIH yang sudah diisi (level null = belum teramati, tidak dihitung; ANTIREGRESI §17.3). */
function buktiKebiasaan(dok: G7kaih | undefined): Bukti7kaih[] {
  if (!dok) return []
  const hasil: Bukti7kaih[] = []
  for (const k of DAFTAR_KEBIASAAN_7KAIH) {
    const lv = dok.kebiasaan[k.id]?.level
    if (lv != null) hasil.push({ label: k.label, level: lv })
  }
  return hasil
}
