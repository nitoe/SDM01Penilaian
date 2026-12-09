import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getSiswaList } from '../../../lib/tahsinData'
import { getMapelList, getTPList } from '../../../lib/akademik'
import { tingkatanDariKelas } from '../../../lib/akademikRumus'
import { capaianDimensiPadaLevel, daftarNamaSubdimensi, getAlurDimensi } from '../../../lib/alurDplSd'
import { bolehGenerateAi, generateStemAi, type ProviderAi } from '../../../lib/generateAi'
import { getDplByKelas, getNilaiProyekByProyek, getProyekStemByKelas, hapusProyekStem, pastikanDplBaku, simpanDpl, simpanNilaiProyek, simpanProyekStem, subdimensiProyekUntukDpl } from '../../../lib/kokurikuler'
import type { TujuanPembelajaran } from '../../../types/akademik'
import type { AppUser } from '../../../types/user'
import type { SiswaTahsin } from '../../../types/tahsin'
import { type Dpl, type ProyekStem, type RubrikAspekStem, DPL_LEVEL_LABEL, STEM_NILAI_RANGE, predikatDariNilaiStem } from '../../../types/kokurikuler'
import { Notice, Spinner, btnGhost, btnGhostSm, btnPrimary, btnPrimarySm, btnDangerGhostSm, inputCls, selectCls, BilahAksi } from './ui'

type StemSubTab = 'identitas' | 'tujuan' | 'instrumen' | 'ai'

const LANGKAH_NAMA: Record<StemSubTab, string> = {
  identitas: 'Identitas',
  tujuan: 'Dimensi',
  instrumen: 'Penilaian',
  ai: 'Bantuan AI',
}

export default function TabStem({
  kelas,
  periode,
  labelPeriode,
  bisaTulis,
  profile,
  toast,
  onBerubah,
}: {
  kelas: string
  periode: { tahunAjaran: string; semester: '1' | '2' }
  labelPeriode: string
  bisaTulis: boolean
  profile: AppUser
  toast: { show: (m: string, err?: boolean) => void }
  /** Dipanggil setelah proyek tersimpan atau dihapus, agar ringkasan di menu samping diperbarui. */
  onBerubah?: () => void
}) {
  const bolehAi = bolehGenerateAi(profile.uid)

  const [dpl, setDpl] = useState<Dpl[] | null>(null)
  const [proyek, setProyek] = useState<ProyekStem[] | null>(null)
  const [mapelNama, setMapelNama] = useState<string[]>([])
  const [galat, setGalat] = useState('')
  const [formBuka, setFormBuka] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [isiNilaiId, setIsiNilaiId] = useState<string | null>(null)
  const [sibuk, setSibuk] = useState(false)
  const [subTab, setSubTab] = useState<StemSubTab>('identitas')

  // Form state
  const [judul, setJudul] = useState('')
  const [tMulai, setTMulai] = useState('')
  const [tSelesai, setTSelesai] = useState('')
  const [jPertemuan, setJPertemuan] = useState('6')
  const [deskripsi, setDeskripsi] = useState('')
  const [scaffolding, setScaffolding] = useState<string[]>([])
  const [dplPilih, setDplPilih] = useState<string[]>([])
  // Subdimensi yang diamati per DPL terpilih (dplId → nama subdimensi resmi); dasar deskripsi capaian.
  const [subPilih, setSubPilih] = useState<Record<string, string[]>>({})
  const [rubrik, setRubrik] = useState<RubrikAspekStem[]>([])
  const [ideAi, setIdeAi] = useState('')
  // Usulan deskripsi level DPL dari AI (hanya untuk DPL yang bank-nya kosong); disimpan bersama proyek.
  const [dplLevelAi, setDplLevelAi] = useState<Record<string, [string, string, string, string]>>({})
  const [providerAi, setProviderAi] = useState<ProviderAi>('gemini')
  const [sibukAi, setSibukAi] = useState(false)
  const [tpCache, setTpCache] = useState<Record<string, TujuanPembelajaran[]>>({})

  const muat = useCallback(async () => {
    setGalat('')
    try {
      const [d, p, mapel] = await Promise.all([
        pastikanDplBaku(kelas).catch(() => getDplByKelas(kelas)),
        getProyekStemByKelas(kelas, periode),
        getMapelList(),
      ])
      setDpl(d)
      setProyek(p)
      const ting = tingkatanDariKelas(kelas)
      setMapelNama(
        mapel
          .filter((m) => {
            const b = m.tingkatanBerlaku
            return !b?.length || b.includes(ting)
          })
          .map((m) => m.nama)
          .sort((a, b) => a.localeCompare(b, 'id')),
      )
    } catch (e) {
      console.error(e)
      setGalat(
        'Gagal memuat data. Pastikan firestore.rules sudah di-deploy (dpl, proyek_stem, kokurikuler, nilai_proyek_stem).',
      )
      setDpl([])
      setProyek([])
    }
  }, [kelas, periode])

  useEffect(() => {
    void muat()
  }, [muat])

  function resetForm() {
    setEditId(null)
    setJudul('')
    setDeskripsi('')
    setScaffolding([])
    setDplPilih([])
    setSubPilih({})
    setRubrik([])
    setIdeAi('')
    setDplLevelAi({})
    setTMulai('')
    setTSelesai('')
    setJPertemuan('6')
    setSubTab('identitas')
  }

  function bukaFormBaru() {
    resetForm()
    // Proyek baru dimulai dari tab AI: cukup tulis keterangan aktivitas.
    if (bolehAi) setSubTab('ai')
    setFormBuka(true)
    setIsiNilaiId(null)
  }

  function bukaFormEdit(p: ProyekStem) {
    setEditId(p.id)
    setJudul(p.judul)
    setDeskripsi(p.deskripsi || '')
    setScaffolding([...(p.scaffolding || [])])
    setTMulai(p.tanggalMulai)
    setTSelesai(p.tanggalSelesai)
    setJPertemuan(String(p.jumlahPertemuan || ''))
    setDplPilih([...p.dplId])
    // Proyek lama tanpa pilihan subdimensi: tampilkan sebagai terpilih semua agar guru bisa meninjau lalu menyaring.
    const sub: Record<string, string[]> = {}
    for (const id of p.dplId) {
      const d = (dpl || []).find((x) => x.id === id)
      if (!d) continue
      const dipilih = subdimensiProyekUntukDpl(p, d)
      sub[id] = dipilih.length > 0 ? [...dipilih] : daftarNamaSubdimensi(d.nama)
    }
    setSubPilih(sub)
    setRubrik([...(p.rubrik || [])])
    setIdeAi('')
    setDplLevelAi({})
    setSubTab('identitas')
    setFormBuka(true)
    setIsiNilaiId(null)
  }

  async function jalankanAi() {
    if (!bolehAi) {
      toast.show('Fitur AI tidak tersedia untuk akun Anda.', true)
      return
    }
    if (ideAi.trim().length < 10) {
      toast.show('Tulis ringkasan ide proyek (minimal ~10 karakter).', true)
      return
    }
    // Dimensi ditentukan di tab DPL: AI hanya memilih dari dimensi yang aktif untuk kelas ini.
    const dplUntukAi = (dpl || []).filter((d) => d.aktif)
    if (dplUntukAi.length < 3) {
      toast.show('Kelas ini baru punya kurang dari 3 dimensi aktif. Aktifkan dimensi di menu DPL terlebih dahulu.', true)
      return
    }
    setSibukAi(true)
    try {
      const katalogTp: { id: string; mapel: string; namaTp: string }[] = []
      for (const nama of mapelNama) {
        let list = tpCache[nama]
        if (!list) {
          try {
            list = await getTPList(nama, kelas)
            setTpCache((c) => ({ ...c, [nama]: list! }))
          } catch {
            list = []
          }
        }
        for (const tp of list || []) {
          katalogTp.push({ id: tp.id, mapel: nama, namaTp: tp.namaTp || tp.id })
        }
      }
      const mapelBerTp = new Set(katalogTp.map((t) => t.mapel))
      if (katalogTp.length < 2 || mapelBerTp.size < 2) {
        const tanpaTp = mapelNama.filter((n) => !mapelBerTp.has(n))
        toast.show(
          'TP kelas ini baru ada di ' +
            mapelBerTp.size +
            ' mapel; dibutuhkan minimal 2 mapel. Susun TP di Setup TP' +
            (tanpaTp.length ? ` — mapel belum punya TP: ${tanpaTp.slice(0, 6).join(', ')}${tanpaTp.length > 6 ? ', …' : ''}.` : '.'),
          true,
        )
        return
      }
      const hasil = await generateStemAi({
        provider: providerAi,
        ide: ideAi.trim(),
        kelas,
        katalogTp,
        katalogDpl: dplUntukAi.map((d) => ({ id: d.id, nama: d.nama, levelDeskripsi: d.levelDeskripsi })),
      })
      setJudul(hasil.judul || '')
      setDeskripsi(hasil.deskripsi || '')
      setJPertemuan(String(hasil.jumlahPertemuan || 6))
      setScaffolding(hasil.scaffolding || [])
      // Proyek tidak lagi terikat mapel/TP: pilihan mapel dari AI diabaikan. DPL dari AI dipakai dengan
      // seluruh subdimensinya; guru menyaring di langkah «DPL & Subdimensi» (AI dirombak terpisah).
      const aktifIds = new Set(dplUntukAi.map((d) => d.id))
      const dplAi = (hasil.dplId || []).filter((id) => aktifIds.has(id)).slice(0, 4)
      setDplPilih(dplAi)
      const subAi: Record<string, string[]> = {}
      for (const id of dplAi) {
        const d = (dpl || []).find((x) => x.id === id)
        if (d) subAi[id] = daftarNamaSubdimensi(d.nama)
      }
      setSubPilih(subAi)
      const stamp = Date.now()
      const empat = (a: string[] | undefined): [string, string, string, string] => [
        a?.[0] || '',
        a?.[1] || '',
        a?.[2] || '',
        a?.[3] || '',
      ]
      if (hasil.rubrik?.length) {
        setRubrik(
          hasil.rubrik.map((a, i) => ({
            id: `ai_${stamp}_${i}`,
            nama: a.nama,
            mapel: a.mapel || undefined,
            deskripsiRentang: empat(a.deskripsiRentang),
          })),
        )
      } else if (hasil.daftarNilai?.length) {
        setRubrik(
          hasil.daftarNilai.map((nama, i) => ({
            id: `ai_${stamp}_${i}`,
            nama,
            deskripsiRentang: ['', '', '', ''] as [string, string, string, string],
          })),
        )
      }
      const levelBaru: Record<string, [string, string, string, string]> = {}
      for (const l of hasil.dplLevel || []) levelBaru[l.dplId] = empat(l.levelDeskripsi)
      setDplLevelAi(levelBaru)
      setSubTab('identitas')
      toast.show(
        `AI mengisi proyek: ${dplAi.length} DPL, ${hasil.rubrik?.length || 0} aspek rubrik. Pilih subdimensi yang diamati, isi tanggal, periksa tiap tab, lalu simpan.`,
      )
    } catch (e) {
      console.error(e)
      toast.show(e instanceof Error ? e.message : 'Gagal memanggil AI.', true)
    } finally {
      setSibukAi(false)
    }
  }

  async function simpanForm() {
    if (!judul.trim()) {
      toast.show('Judul proyek wajib diisi (tab Identitas).', true)
      setSubTab('identitas')
      return
    }
    if (dplPilih.length < 2 || dplPilih.length > 4) {
      toast.show('Pilih 2–4 DPL yang diamati (tab DPL & Subdimensi).', true)
      setSubTab('tujuan')
      return
    }
    const tanpaSub = dplPilih
      .map((id) => (dpl || []).find((x) => x.id === id))
      .filter((d): d is Dpl => !!d && (subPilih[d.id] || []).length === 0)
    if (tanpaSub.length > 0) {
      toast.show(
        `Pilih minimal satu subdimensi untuk: ${tanpaSub.map((d) => d.nama).join(', ')}.`,
        true,
      )
      setSubTab('tujuan')
      return
    }
    setSibuk(true)
    try {
      // Menyimpan proyek TIDAK mengubah status aktif dimensi (itu hanya di menu DPL). Deskripsi level dari AI
      // hanya mengisi level yang masih kosong.
      for (const dplTerpilih of dplPilih) {
        const d = (dpl || []).find((x) => x.id === dplTerpilih)
        if (!d) continue
        const dariAi = dplLevelAi[d.id]
        const level = d.levelDeskripsi.map((t, i) => t || dariAi?.[i] || '') as [
          string,
          string,
          string,
          string,
        ]
        const levelBerubah = level.some((t, i) => t !== d.levelDeskripsi[i])
        if (levelBerubah) {
          await simpanDpl({
            id: d.id,
            kelas: d.kelas,
            nama: d.nama,
            urutan: d.urutan,
            aktif: d.aktif,
            levelDeskripsi: level,
            // jangan menghapus nilai lama: simpanDpl menimpa field ini bila tidak diteruskan
            subdimensiTarget: d.subdimensiTarget,
          })
        }
      }
      const id = await simpanProyekStem({
        id: editId || undefined,
        kelas,
        semester: periode.semester,
        tahunAjaran: periode.tahunAjaran,
        judul: judul.trim(),
        deskripsi: deskripsi.trim() || undefined,
        dplId: dplPilih,
        subdimensiDpl: subPilih,
        tanggalMulai: tMulai,
        tanggalSelesai: tSelesai,
        jumlahPertemuan: Number(jPertemuan) || 0,
        scaffolding,
        daftarNilai: rubrik.map((r) => r.nama),
        rubrik,
      })
      setEditId(id)
      toast.show('Proyek STEM tersimpan.')
      await muat()
      onBerubah?.()
    } catch (e) {
      console.error(e)
      toast.show(e instanceof Error ? e.message : 'Gagal menyimpan proyek.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function hapus(id: string) {
    if (!confirm('Hapus proyek STEM ini? Nilai DPL / skor proyek yang terikat tetap di database.')) return
    setSibuk(true)
    try {
      await hapusProyekStem(id)
      toast.show('Proyek dihapus.')
      if (isiNilaiId === id) setIsiNilaiId(null)
      if (editId === id) {
        setFormBuka(false)
        resetForm()
      }
      await muat()
      onBerubah?.()
    } catch {
      toast.show('Gagal menghapus.', true)
    } finally {
      setSibuk(false)
    }
  }

  // Dimensi yang bisa dipilih subdimensinya: yang aktif di menu DPL, ditambah dimensi nonaktif yang sudah dipakai
  // proyek lama (tetap tampil agar datanya tidak hilang, dengan penanda).
  const dplTampil = (dpl || []).filter((d) => d.aktif || dplPilih.includes(d.id))
  const dplNonaktifLain = (dpl || []).filter((d) => !d.aktif && !dplPilih.includes(d.id))

  /** Dimensi ikut proyek bila minimal satu subdimensinya dicentang (batas 4 dimensi per proyek). */
  function ubahSubdimensi(dplId: string, next: string[]) {
    if (next.length === 0) {
      setDplPilih((prev) => prev.filter((x) => x !== dplId))
      setSubPilih((prev) => {
        const n = { ...prev }
        delete n[dplId]
        return n
      })
      return
    }
    if (!dplPilih.includes(dplId)) {
      if (dplPilih.length >= 4) {
        toast.show('Satu proyek maksimal 4 dimensi. Kosongkan subdimensi pada dimensi lain terlebih dahulu.', true)
        return
      }
      setDplPilih((prev) => [...prev, dplId])
    }
    setSubPilih((prev) => ({ ...prev, [dplId]: next }))
  }

  if (dpl === null || proyek === null) return <Spinner />
  if (galat) return <Notice tone="error">{galat}</Notice>

  // Input nilai proyek dipindah ke halaman khusus /akademik/kokurikuler/proyek/:id
  if (isiNilaiId) {
    const p = (proyek || []).find((x) => x.id === isiNilaiId)
    if (!p) {
      setIsiNilaiId(null)
      return null
    }
    return (
      <div className="space-y-3">
        <Notice>
          Input nilai proyek (instrumen) dan DPL otomatis kini di halaman terpisah agar tidak
          terjepit di daftar.
        </Notice>
        <Link to={`/akademik/kokurikuler/proyek/${p.id}?kelas=${encodeURIComponent(kelas)}`} className={btnPrimary}>
          Buka nilai proyek: {p.judul}
        </Link>
        <button type="button" className={btnGhost} onClick={() => setIsiNilaiId(null)}>
          Kembali ke daftar
        </button>
      </div>
    )
  }

  const langkahUrut: StemSubTab[] = bolehAi
    ? ['identitas', 'tujuan', 'instrumen', 'ai']
    : ['identitas', 'tujuan', 'instrumen']
  const langkahIdx = Math.max(0, langkahUrut.indexOf(subTab))

  const jmlProyek = (proyek || []).length

  return (
    <div className="space-y-5">
      {/* Mode fokus: form rancang — daftar disembunyikan agar tidak overwhelming */}
      {formBuka && bisaTulis ? (
        <div className="space-y-4">
          <BilahAksi>
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-[14px] font-medium text-muh-700 hover:text-muh-800"
                onClick={() => {
                  setFormBuka(false)
                  resetForm()
                }}
              >
                <span aria-hidden>←</span> Daftar proyek
              </button>
              <span className="text-[15px] font-semibold text-slate-900">
                {editId ? 'Edit proyek STEM' : 'Rancang proyek STEM baru'}
              </span>
              <span className="text-[13px] text-muted">
                {labelPeriode} · Kelas {kelas}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btnGhost}
                disabled={sibuk}
                onClick={() => {
                  setFormBuka(false)
                  resetForm()
                }}
              >
                Batal
              </button>
              <button type="button" className={btnPrimary} disabled={sibuk} onClick={() => void simpanForm()}>
                {sibuk ? 'Menyimpan…' : 'Simpan proyek'}
              </button>
            </div>
          </BilahAksi>
          {galat && <Notice tone="error">{galat}</Notice>}

          <div className="grid gap-4 lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start">
            <nav aria-label="Langkah proyek" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {langkahUrut.map((id) => {
                const aktif = subTab === id
                const nama = LANGKAH_NAMA[id]
                const status =
                  id === 'identitas'
                    ? judul.trim()
                      ? '✓'
                      : ''
                    : id === 'tujuan'
                      ? `${dplPilih.length} dimensi`
                      : id === 'instrumen'
                        ? `${rubrik.length} aspek`
                        : ''
                const lengkap =
                  (id === 'identitas' && !!judul.trim()) ||
                  (id === 'tujuan' && dplPilih.length >= 2 && dplPilih.length <= 4)
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSubTab(id)}
                    aria-current={aktif ? 'step' : undefined}
                    className={`flex shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3.5 py-2.5 text-left text-[14px] transition ${
                      aktif ? 'bg-muh-600 font-semibold text-white' : 'bg-white text-slate-700 ring-1 ring-border hover:bg-slate-50'
                    }`}
                  >
                    <span>{nama}</span>
                    {status && (
                      <span
                        className={`text-[13px] tabular-nums ${
                          aktif ? 'text-white/85' : lengkap ? 'text-emerald-700' : 'text-muted'
                        }`}
                      >
                        {status}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>

          <div className="min-w-0 rounded-2xl border border-border bg-white shadow-sm">
            <div className="space-y-6 p-5 sm:p-6">
              {subTab === 'identitas' && (
                <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-slate-50 px-3 py-2">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Kelas</p>
                    <p className="text-[13px] font-medium text-slate-900">{kelas}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-slate-50 px-3 py-2">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                      Tahun pelajaran
                    </p>
                    <p className="text-[13px] font-medium text-slate-900">{periode.tahunAjaran}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-slate-50 px-3 py-2">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                      Semester
                    </p>
                    <p className="text-[13px] font-medium text-slate-900">{periode.semester}</p>
                  </div>
                </div>

                <label className="block text-[13px] font-medium text-slate-600">
                  Judul proyek
                  <textarea
                    className={`${inputCls} mt-1 min-h-[48px]`}
                    value={judul}
                    onChange={(e) => setJudul(e.target.value)}
                    placeholder="mis. Membuat Alat Penjernih Air Sederhana"
                  />
                </label>

                <label className="block text-[13px] font-medium text-slate-600">
                  Deskripsi proyek
                  <textarea
                    className={`${inputCls} mt-1 min-h-[88px]`}
                    value={deskripsi}
                    onChange={(e) => setDeskripsi(e.target.value)}
                    placeholder="Tujuan, konteks, dan hasil yang diharapkan…"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-[13px] font-medium text-slate-600">
                    Tanggal mulai
                    <input
                      type="date"
                      className={`${inputCls} mt-1`}
                      value={tMulai}
                      onChange={(e) => setTMulai(e.target.value)}
                    />
                  </label>
                  <label className="block text-[13px] font-medium text-slate-600">
                    Tanggal selesai
                    <input
                      type="date"
                      className={`${inputCls} mt-1`}
                      value={tSelesai}
                      onChange={(e) => setTSelesai(e.target.value)}
                    />
                  </label>
                  <label className="block text-[13px] font-medium text-slate-600">
                    Jumlah pertemuan
                    <input
                      type="number"
                      min={1}
                      max={24}
                      className={`${inputCls} mt-1`}
                      value={jPertemuan}
                      onChange={(e) => setJPertemuan(e.target.value)}
                    />
                  </label>
                </div>

                {scaffolding.length > 0 && (
                  <div className="rounded-lg border border-border bg-white p-3">
                    <p className="mb-1.5 text-[12px] font-semibold text-slate-700">
                      Scaffolding (per pertemuan)
                    </p>
                    <ol className="list-decimal space-y-1 pl-4 text-[13px] text-slate-700">
                      {scaffolding.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      className="mt-2 text-[12px] font-medium text-muh-700 hover:underline"
                      onClick={() => {
                        const next = prompt(
                          'Edit scaffolding (satu baris per pertemuan):',
                          scaffolding.join('\n'),
                        )
                        if (next != null) {
                          setScaffolding(
                            next
                              .split('\n')
                              .map((x) => x.trim())
                              .filter(Boolean),
                          )
                        }
                      }}
                    >
                      Sunting
                    </button>
                  </div>
                )}
              </div>
              )}
              {subTab === 'tujuan' && (
                <div className="space-y-4">
                  <div>
                    <p className="text-[16px] font-semibold text-slate-900">Dimensi dan subdimensi</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
                      Dimensi berasal dari menu DPL ({(dpl || []).filter((d) => d.aktif).length} aktif). Centang
                      subdimensi yang ingin dikembangkan di proyek ini; sebuah dimensi ikut proyek bila ada
                      subdimensinya yang dicentang. Pilih 2 sampai 4 dimensi.
                    </p>
                    <p
                      className={`mt-2 text-[14px] font-medium ${
                        dplPilih.length >= 2 && dplPilih.length <= 4 ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {dplPilih.length} dimensi dipilih
                      {dplPilih.length < 2 ? ' (minimal 2)' : dplPilih.length > 4 ? ' (maksimal 4)' : ''}
                    </p>
                  </div>

                  {dplTampil.length === 0 && (
                    <Notice tone="warn">
                      Belum ada dimensi aktif untuk kelas ini.{' '}
                      <Link
                        className="font-semibold underline"
                        to={`/akademik/kokurikuler/dpl?kelas=${encodeURIComponent(kelas)}`}
                      >
                        Aktifkan dimensi di menu DPL
                      </Link>
                      .
                    </Notice>
                  )}

                  <div className="grid gap-3 xl:grid-cols-2">
                    {dplTampil.map((d) => (
                      <SubdimensiProyekPanel
                        key={d.id}
                        nama={d.nama}
                        terpilih={subPilih[d.id] || []}
                        nonaktif={!d.aktif}
                        onUbah={(next) => ubahSubdimensi(d.id, next)}
                      />
                    ))}
                  </div>

                  {dplNonaktifLain.length > 0 && (
                    <p className="text-[14px] text-slate-600">
                      Dimensi nonaktif tidak tampil di sini: {dplNonaktifLain.map((d) => d.nama).join(', ')}.{' '}
                      <Link
                        className="font-medium text-muh-700 underline"
                        to={`/akademik/kokurikuler/dpl?kelas=${encodeURIComponent(kelas)}`}
                      >
                        Atur di menu DPL
                      </Link>
                    </p>
                  )}
                </div>
              )}
              {subTab === 'instrumen' && (
                <InstrumenPenilaianPanel
                rubrik={rubrik}
                setRubrik={setRubrik}
                editId={editId}
                judul={judul}
                kelas={kelas}
                periode={periode}
                bisaTulis={bisaTulis}
                toast={toast}
              />
              )}
              {subTab === 'ai' && bolehAi && (
                <div className="space-y-3">
                <p className="text-[14px] font-semibold text-muh-900">Generate Proyek STEM dengan AI</p>
                <p className="text-[13px] text-muted">
                  Cukup tulis keterangan aktivitas proyek. AI memilih mata pelajaran dan TP dari database
                  kelas, 3 DPL yang paling sesuai (aktif atau belum), lalu menyusun judul, deskripsi,
                  scaffolding, dan rubrik penilaian lengkap dengan deskripsi tiap rentang nilai. Tanggal
                  pelaksanaan diisi sendiri. Hasil mengisi tab Identitas, Tujuan, dan Instrumen — tidak
                  menulis nilai mapel. Periksa sebelum menyimpan.
                </p>
                <textarea
                  className={`${inputCls} min-h-[100px]`}
                  value={ideAi}
                  onChange={(e) => setIdeAi(e.target.value)}
                  placeholder="Contoh: siswa meneliti kualitas air sumur di sekitar sekolah, merancang filter sederhana, lalu mempresentasikan hasilnya…"
                  disabled={sibukAi}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className={selectCls}
                    value={providerAi}
                    disabled={sibukAi}
                    onChange={(e) => setProviderAi(e.target.value as ProviderAi)}
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                  <button
                    type="button"
                    className={btnPrimarySm}
                    disabled={sibukAi || !ideAi.trim()}
                    onClick={() => void jalankanAi()}
                  >
                    {sibukAi ? 'AI menyusun…' : 'Isi formulir dengan AI'}
                  </button>
                </div>
              </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                {langkahIdx > 0 && (
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={sibuk}
                    onClick={() => setSubTab(langkahUrut[langkahIdx - 1])}
                  >
                    ← Sebelumnya
                  </button>
                )}
                {langkahIdx < langkahUrut.length - 1 && (
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={sibuk}
                    onClick={() => setSubTab(langkahUrut[langkahIdx + 1])}
                  >
                    Lanjut →
                  </button>
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-[14px] text-slate-700">
              <b className="tabular-nums">{jmlProyek}</b> proyek · {labelPeriode} · Kelas {kelas}
            </p>
            {bisaTulis && (
              <button type="button" className={btnPrimary} onClick={bukaFormBaru}>
                + Rancang proyek
              </button>
            )}
          </div>

          {galat && <Notice tone="error">{galat}</Notice>}
          {proyek === null && <Spinner />}

          {jmlProyek === 0 && proyek !== null && (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-8 py-16 text-center">
              <p className="text-[15px] font-semibold text-slate-900">Belum ada proyek STEM</p>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-slate-600">
                Mulai dengan merancang satu proyek dan memilih DPL beserta subdimensinya. Setelah tersimpan,
                Anda bisa mengisi nilai instrumen per siswa; level DPL terisi otomatis dari rata-rata skor.
              </p>
              {bisaTulis && (
                <button type="button" className={`${btnPrimary} mt-5`} onClick={bukaFormBaru}>
                  + Rancang proyek pertama
                </button>
              )}
            </div>
          )}

          <ul className="space-y-4">
            {(proyek || []).map((p) => {
              const nScaffold = p.scaffolding?.length ?? 0
              const nRubrik = p.rubrik?.length ?? p.daftarNilai?.length ?? 0
              const nDpl = p.dplId?.length ?? 0
              return (
                <li
                  key={p.id}
                  className="overflow-hidden rounded-2xl border border-border/80 bg-white shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-3">
                        <div>
                          <Link
                            to={`/akademik/kokurikuler/proyek/${p.id}?kelas=${encodeURIComponent(kelas)}`}
                            className="block text-[17px] font-semibold leading-snug text-slate-900 hover:text-muh-700"
                          >
                            {p.judul}
                          </Link>
                          <p className="mt-1.5 text-[13px] text-slate-500">
                            <span className="font-medium text-slate-700">
                              {p.jumlahPertemuan || '—'} pertemuan
                            </span>
                            {p.tanggalMulai ? (
                              <>
                                <span className="mx-1.5 text-slate-300">·</span>
                                {p.tanggalMulai}
                                {p.tanggalSelesai ? ` – ${p.tanggalSelesai}` : ''}
                              </>
                            ) : null}
                          </p>
                        </div>

                        {p.deskripsi ? (
                          <p className="line-clamp-2 text-[13.5px] leading-relaxed text-slate-600">
                            {p.deskripsi}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap gap-2">
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                            {nRubrik} aspek
                          </span>
                          <span className="rounded-lg bg-muh-50 px-2.5 py-1 text-[13px] font-medium text-muh-800">
                            {nDpl} DPL
                          </span>
                          {nScaffold > 0 && (
                            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                              {nScaffold} langkah
                            </span>
                          )}
                        </div>

                        {p.dplId.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {p.dplId.map((id) => {
                              const d = (dpl || []).find((x) => x.id === id)
                              if (!d) return null
                              const sub = subdimensiProyekUntukDpl(p, d)
                              const jumlah = sub.length > 0 ? sub.length : daftarNamaSubdimensi(d.nama).length
                              return (
                                <span
                                  key={id}
                                  title={sub.length > 0 ? sub.join(', ') : 'Seluruh subdimensi'}
                                  className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[13px] text-slate-700"
                                >
                                  {d.nama} · {jumlah} subdimensi
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                        <Link
                          to={`/akademik/kokurikuler/proyek/${p.id}?kelas=${encodeURIComponent(kelas)}`}
                          className={`${btnPrimary} text-center`}
                        >
                          Isi nilai
                        </Link>
                        {bisaTulis && (
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={btnGhostSm} onClick={() => bukaFormEdit(p)}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className={btnDangerGhostSm}
                              disabled={sibuk}
                              onClick={() => void hapus(p.id)}
                            >
                              Hapus
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>

        </>
      )}
    </div>
  )
}


/**
 * Pemilih subdimensi satu DPL untuk proyek STEM. Menampilkan pratinjau kalimat capaian per level
 * yang dirangkai dari subdimensi terpilih (sama dengan yang dipakai deskripsi rapor).
 */
function SubdimensiProyekPanel({
  nama,
  terpilih,
  nonaktif = false,
  onUbah,
}: {
  nama: string
  terpilih: string[]
  /** Dimensi sudah dipakai proyek lama tetapi kini nonaktif di menu DPL. */
  nonaktif?: boolean
  onUbah: (next: string[]) => void
}) {
  const alur = getAlurDimensi(nama)
  if (!alur) {
    return (
      <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-[13px] text-muted">
        {nama}: alur kompetensi tidak tersedia untuk dimensi ini.
      </div>
    )
  }
  const semua = alur.subdimensi.map((x) => x.nama)
  const adaPilihan = terpilih.length > 0
  return (
    <div
      className={`rounded-xl border px-4 py-3 ${adaPilihan ? 'border-muh-300 bg-white' : 'border-border bg-white'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-semibold text-slate-900">
          {nama}
          {adaPilihan && (
            <span className="ml-2 rounded-full bg-muh-50 px-2 py-0.5 text-[12px] font-medium text-muh-800">
              {terpilih.length} subdimensi
            </span>
          )}
          {nonaktif && (
            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-medium text-amber-800">
              nonaktif di menu DPL
            </span>
          )}
        </p>
        {semua.length > 1 && (
          <button
            type="button"
            className={btnGhostSm}
            onClick={() => onUbah(terpilih.length === semua.length ? [] : [...semua])}
          >
            {terpilih.length === semua.length ? 'Kosongkan' : 'Pilih semua'}
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-1.5">
        {semua.map((sub) => {
          const on = terpilih.includes(sub)
          return (
            <li key={sub}>
              <label className="flex cursor-pointer items-start gap-2 text-[14px] text-slate-800">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={on}
                  onChange={() =>
                    onUbah(
                      on
                        ? terpilih.filter((x) => x !== sub)
                        : semua.filter((x) => x === sub || terpilih.includes(x)),
                    )
                  }
                />
                <span className="font-medium">{sub}</span>
              </label>
            </li>
          )
        })}
      </ul>
      {adaPilihan && (
        <details className="mt-2 rounded-md bg-slate-50/80 px-2.5 py-1.5">
          <summary className="cursor-pointer text-[13px] font-medium text-slate-700">
            Pratinjau deskripsi capaian
          </summary>
          <ul className="mt-1.5 space-y-1.5 text-[13px] leading-relaxed text-slate-600">
            {DPL_LEVEL_LABEL.map((lab, i) => (
              <li key={lab}>
                <span className="font-semibold text-slate-700">
                  {i + 1}. {lab}:
                </span>{' '}
                {capaianDimensiPadaLevel(nama, i + 1, terpilih)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

/** Panel rubrik + tabel input nilai 0–100 dengan rubrik samping (toggle). */
function InstrumenPenilaianPanel({
  rubrik,
  setRubrik,
  editId,
  judul,
  kelas,
  periode,
  bisaTulis,
  toast,
}: {
  rubrik: RubrikAspekStem[]
  setRubrik: (v: RubrikAspekStem[] | ((prev: RubrikAspekStem[]) => RubrikAspekStem[])) => void
  editId: string | null
  judul: string
  kelas: string
  periode: { tahunAjaran: string; semester: '1' | '2' }
  bisaTulis: boolean
  toast: { show: (m: string, err?: boolean) => void }
}) {
  const [siswa, setSiswa] = useState<SiswaTahsin[] | null>(null)
  const [nilaiMap, setNilaiMap] = useState<Record<string, Record<string, number | null>>>({})
  const [tampilRubrik, setTampilRubrik] = useState(true)
  const [sibukNilai, setSibukNilai] = useState(false)
  const [editAspekId, setEditAspekId] = useState<string | null>(null)

  useEffect(() => {
    let batal = false
    ;(async () => {
      try {
        const list = await getSiswaList(kelas, { role: 'guru_akademik', kelasAmpu: [kelas] })
        if (!batal) setSiswa(list)
      } catch {
        if (!batal) setSiswa([])
      }
    })()
    return () => {
      batal = true
    }
  }, [kelas])

  useEffect(() => {
    if (!editId) {
      setNilaiMap({})
      return
    }
    let batal = false
    ;(async () => {
      try {
        const list = await getNilaiProyekByProyek(editId, kelas)
        if (batal) return
        const m: Record<string, Record<string, number | null>> = {}
        for (const n of list) m[n.siswaId] = { ...n.nilai }
        setNilaiMap(m)
      } catch {
        if (!batal) setNilaiMap({})
      }
    })()
    return () => {
      batal = true
    }
  }, [editId])

  function tambahAspek() {
    const id = `r_${Date.now()}`
    setRubrik((r) => [
      ...r,
      {
        id,
        nama: `Aspek ${r.length + 1}`,
        deskripsiRentang: ['', '', '', ''],
      },
    ])
    setEditAspekId(id)
  }

  async function simpanSemuaNilai() {
    if (!editId) {
      toast.show('Simpan proyek dulu (tab Identitas/Tujuan) sebelum mengisi skor.', true)
      return
    }
    if (!rubrik.length) {
      toast.show('Tambah minimal satu aspek rubrik.', true)
      return
    }
    setSibukNilai(true)
    try {
      const list = siswa || []
      for (const s of list) {
        const nilai = nilaiMap[s.id] || {}
        await simpanNilaiProyek({
          proyekStemId: editId,
          siswaId: s.id,
          kelas,
          semester: periode.semester,
          tahunAjaran: periode.tahunAjaran,
          nilai,
        })
      }
      toast.show('Skor proyek tersimpan.')
    } catch (e) {
      console.error(e)
      toast.show(e instanceof Error ? e.message : 'Gagal menyimpan skor.', true)
    } finally {
      setSibukNilai(false)
    }
  }

  function setNilaiSiswa(siswaId: string, aspekId: string, raw: string) {
    const trimmed = raw.trim()
    let v: number | null = null
    if (trimmed !== '') {
      const n = Math.round(Number(trimmed))
      if (Number.isFinite(n)) v = Math.max(0, Math.min(100, n))
    }
    setNilaiMap((m) => ({
      ...m,
      [siswaId]: { ...(m[siswaId] || {}), [aspekId]: v },
    }))
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14px] font-semibold text-slate-800">Rubrik penilaian proyek</p>
          {bisaTulis && (
            <button type="button" className={btnGhostSm} onClick={tambahAspek}>
              + Aspek
            </button>
          )}
        </div>
        <p className="mb-2 text-[12px] text-muted">
          Skala 0–100 mengikuti rentang akademik:{' '}
          {STEM_NILAI_RANGE.map((r) => `${r.min}–${r.maks} ${r.label}`).join(' · ')}.
        </p>
        <ul className="space-y-2">
          {rubrik.map((a) => (
            <li key={a.id} className="rounded-lg border border-border bg-white p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${inputCls} min-w-[140px] flex-1`}
                  value={a.nama}
                  disabled={!bisaTulis}
                  onChange={(e) =>
                    setRubrik((list) =>
                      list.map((x) => (x.id === a.id ? { ...x, nama: e.target.value } : x)),
                    )
                  }
                />
                <button
                  type="button"
                  className={btnGhostSm}
                  onClick={() => setEditAspekId(editAspekId === a.id ? null : a.id)}
                >
                  {editAspekId === a.id ? 'Tutup deskripsi' : 'Deskripsi rentang'}
                </button>
                {bisaTulis && (
                  <button
                    type="button"
                    className={btnDangerGhostSm}
                    onClick={() => setRubrik((list) => list.filter((x) => x.id !== a.id))}
                  >
                    Hapus
                  </button>
                )}
              </div>
              {editAspekId === a.id && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {STEM_NILAI_RANGE.map((r, i) => (
                    <label key={r.label} className="block text-[13px] font-medium text-slate-600">
                      {r.min}–{r.maks} · {r.label}
                      <textarea
                        className={`${inputCls} mt-0.5 min-h-[52px]`}
                        value={a.deskripsiRentang[i] || ''}
                        disabled={!bisaTulis}
                        onChange={(e) => {
                          const val = e.target.value
                          setRubrik((list) =>
                            list.map((x) => {
                              if (x.id !== a.id) return x
                              const dr: [string, string, string, string] = [...x.deskripsiRentang]
                              dr[i] = val
                              return { ...x, deskripsiRentang: dr }
                            }),
                          )
                        }}
                        placeholder={`Deskripsi capaian level ${r.label}…`}
                      />
                    </label>
                  ))}
                </div>
              )}
            </li>
          ))}
          {rubrik.length === 0 && (
            <li className="text-[13px] text-muted">Belum ada aspek. Tambah atau isi lewat tab AI.</li>
          )}
        </ul>
      </div>

      {/* Tabel nilai + rubrik samping: hanya untuk proyek yang sudah tersimpan */}
      {editId ? (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14px] font-semibold text-slate-800">
            Input skor proyek {judul ? `· ${judul}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnGhostSm}
              onClick={() => setTampilRubrik((v) => !v)}
            >
              {tampilRubrik ? 'Sembunyikan rubrik' : 'Tampilkan rubrik'}
            </button>
            {bisaTulis && editId && (
              <button
                type="button"
                className={btnPrimarySm}
                disabled={sibukNilai || !rubrik.length}
                onClick={() => void simpanSemuaNilai()}
              >
                {sibukNilai ? 'Menyimpan…' : 'Simpan skor'}
              </button>
            )}
          </div>
        </div>

        {!editId && (
          <Notice tone="warn">
            Simpan proyek terlebih dahulu agar skor per siswa dapat disimpan.
          </Notice>
        )}

        {editId && rubrik.length > 0 && (
          <div className={`grid gap-3 ${tampilRubrik ? 'lg:grid-cols-[1fr_280px]' : ''}`}>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="min-w-full text-left text-[13px]">
                <thead className="bg-slate-50 text-[12px] font-semibold text-slate-600">
                  <tr>
                    <th className="sticky left-0 bg-slate-50 px-2 py-2">Siswa</th>
                    {rubrik.map((a) => (
                      <th key={a.id} className="whitespace-nowrap px-2 py-2">
                        {a.nama}
                      </th>
                    ))}
                    <th className="px-2 py-2">Rata-rata</th>
                  </tr>
                </thead>
                <tbody>
                  {(siswa || []).map((s) => {
                    const row = nilaiMap[s.id] || {}
                    const nums = rubrik
                      .map((a) => row[a.id])
                      .filter((v): v is number => typeof v === 'number')
                    const avg =
                      nums.length > 0
                        ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length)
                        : null
                    return (
                      <tr key={s.id} className="border-t border-border">
                        <td className="sticky left-0 bg-white px-2 py-1.5 font-medium text-slate-800">
                          {s.nama}
                        </td>
                        {rubrik.map((a) => (
                          <td key={a.id} className="px-1 py-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              className={`${inputCls} w-16 px-1.5 py-1 text-center`}
                              value={row[a.id] ?? ''}
                              disabled={!bisaTulis}
                              onChange={(e) => setNilaiSiswa(s.id, a.id, e.target.value)}
                              title={predikatDariNilaiStem(row[a.id]) || ''}
                            />
                          </td>
                        ))}
                        <td className="px-2 py-1.5 text-slate-600">
                          {avg != null ? (
                            <span>
                              {avg}
                              <span className="ml-1 text-[12px] text-muted">
                                {predikatDariNilaiStem(avg)}
                              </span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {siswa && siswa.length === 0 && (
                    <tr>
                      <td colSpan={rubrik.length + 2} className="px-2 py-3 text-muted">
                        Belum ada data siswa di kelas ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {tampilRubrik && (
              <aside className="max-h-[480px] space-y-2 overflow-y-auto rounded-lg border border-muh-200 bg-muh-50/40 p-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-muh-800">
                  Rubrik cepat
                </p>
                {rubrik.map((a) => (
                  <div key={a.id} className="rounded-md border border-border bg-white p-2">
                    <p className="text-[13px] font-semibold text-slate-800">{a.nama}</p>
                    <ul className="mt-1 space-y-1 text-[12px] text-slate-600">
                      {STEM_NILAI_RANGE.map((r, i) => (
                        <li key={r.label}>
                          <span className="font-semibold text-slate-700">
                            {r.min}–{r.maks} {r.label}:
                          </span>{' '}
                          {a.deskripsiRentang[i] || '—'}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </aside>
            )}
          </div>
        )}
      </div>
      ) : (
        <p className="text-[14px] leading-relaxed text-slate-600">
          Skor per siswa diisi lewat tombol «Isi nilai» pada daftar proyek, setelah proyek ini disimpan.
        </p>
      )}
    </div>
  )
}
