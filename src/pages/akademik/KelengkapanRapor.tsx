import { useCallback, useEffect, useMemo, useState } from 'react'
import Tabs, { type TabItem } from '../../components/Tabs'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import { getAbsensiKelas, simpanAbsensiBanyak } from '../../lib/raporData'
import { bersihkanAbsensi } from '../../lib/raporDataRumus'
import { isAdminRole } from '../../lib/roles'
import { bolehGenerateAi, generateCatatanWaliAi } from '../../lib/generateAi'
import { muatDataRaporSasKelas } from '../../lib/raporSas'
import type { DataRaporSts } from '../../lib/raporHtml'
import { SEMUA_KELAS, type SiswaTahsin } from '../../types/tahsin'
import type { AppUser } from '../../types/user'
import {
  BATAS_CATATAN,
  KEPUTUSAN_OPSI,
  type AbsensiRapor,
  type KeputusanKenaikan,
} from '../../types/raporData'
import { getConfigAkademik } from '../../lib/akademik'
import {
  cetakPengambilanRapor,
  cetakPengembalianRapor,
} from '../../lib/daftarSerahRaporHtml'
import { cetakCoverMapRapor } from '../../lib/coverMapRaporHtml'
import { BackLink, Notice, Spinner, btnGhost, btnPrimary, inputCls, inputSempitCls, selectCls, useToast } from './shared'
import PelengkapRaporPanel from './PelengkapRaporPanel'

type TabId = 'absensi' | 'pelengkap'

/**
 * Kelengkapan Rapor (rapor semester ganjil / genap): data pelengkap yang diisi wali kelas —
 * ketidakhadiran, catatan wali, keputusan kenaikan (semester 2), dan Pelengkap Rapor
 * (biodata siswa; cetak Cover Rapor, Identitas Peserta Didik + Petunjuk Penggunaan, Keterangan Pindah Sekolah).
 * Plus cetak kelas: Daftar Pengambilan Rapor dan Daftar Pengembalian Rapor (nama siswa terisi; tanggal,
 * nama ortu/wali, paraf kosong; satu lembar A4, tanpa TTD guru/kepsek).
 *
 * Tidak ada di sini (disengaja): ekstrakurikuler (menu Ekstrakurikuler, 2026-12-07) dan kokurikuler
 * (menu Kokurikuler, 2026-12-07). Rapor tetap membaca koleksi ekstrakurikuler_siswa dan kokurikuler_rapor.
 *
 * Ketidakhadiran & keputusan: wali kelas mengisi, admin hanya melihat. Pelengkap Rapor: wali kelas dan admin.
 * Generate AI catatan wali: hanya akun arif.azwar79@gmail.com (bolehGenerateAi); membaca capaian rapor semester.
 * Field lokal «Arahan untuk AI» (tidak disimpan ke Firestore) dikirim sebagai arahanGuru agar catatan lebih tepat sasaran.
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
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  /** Cache DataRaporSts per siswaId untuk kelas aktif (dipakai generate AI). */
  const [cacheRaporKelas, setCacheRaporKelas] = useState<Record<string, DataRaporSts> | null>(null)
  const [memuatRaporAi, setMemuatRaporAi] = useState(false)
  const [siswaAiSedang, setSiswaAiSedang] = useState<string | null>(null)
  /**
   * Arahan opsional per siswa untuk AI — hanya di memori UI, tidak disimpan ke absensi/Firestore.
   * Diisi wali sebelum menekan tombol AI agar catatan lebih tepat sasaran.
   */
  const [arahanAi, setArahanAi] = useState<Record<string, string>>({})
  const toast = useToast()
  const bolehAi = bolehGenerateAi(profile.uid)

  const periode = useMemo(
    () => (periodeAk.ready ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester } : null),
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const muat = useCallback(async () => {
    if (!kelas || !periode) return
    setMemuat(true)
    setGalat('')
    setCacheRaporKelas(null)
    setArahanAi({})
    try {
      const [s, a] = await Promise.all([
        getSiswaList(kelas, { role: profile.role, kelasAmpu: [] }),
        getAbsensiKelas(kelas, periode),
      ])
      setSiswa(s)
      setAbsensi(a)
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

  const ubahArahanAi = (id: string, teks: string) =>
    setArahanAi((m) => ({ ...m, [id]: teks }))

  async function pastikanCacheRapor(): Promise<Record<string, DataRaporSts>> {
    if (cacheRaporKelas) return cacheRaporKelas
    if (!periode || !kelas) throw new Error('Periode atau kelas belum siap.')
    setMemuatRaporAi(true)
    try {
      const daftar = await muatDataRaporSasKelas({
        kelas,
        waliNama: profile.nama || 'Wali Kelas',
        waliNbm: profile.nbm,
        role: profile.role,
        semester: periode.semester,
        tahunAjaran: periode.tahunAjaran,
      })
      const map: Record<string, DataRaporSts> = {}
      for (const d of daftar) map[d.siswa.id] = d
      setCacheRaporKelas(map)
      return map
    } finally {
      setMemuatRaporAi(false)
    }
  }

  async function generateCatatanUntuk(s: SiswaTahsin) {
    if (!bolehAi || admin) return
    setSiswaAiSedang(s.id)
    try {
      const map = await pastikanCacheRapor()
      const data = map[s.id]
      if (!data) {
        toast.show('Data rapor siswa tidak ditemukan.', true)
        return
      }
      const mapel = (data.daftarNilai ?? []).map((b) => ({
        mapel: b.mapel,
        label: b.labelMapel || b.mapel,
        nilaiAkhir: b.nilaiAkhir ?? null,
        capaianTerbaik: b.capaianTerbaik || '',
        capaianPerluBimbingan: b.capaianPerluBimbingan || '',
      }))
      const ekskul = (data.ekskul ?? []).map((e) => ({
        nama: e.nama,
        predikat: e.predikat,
        ket: e.ket,
      }))
      const arahanGuru = (arahanAi[s.id] || '').trim()
      const { catatan } = await generateCatatanWaliAi({
        namaSiswa: s.nama,
        kelas,
        semester: periode?.semester ?? '1',
        tahunAjaran: periode?.tahunAjaran ?? '',
        mapel,
        kokurikuler: data.kokurikuler || '',
        ekskul,
        arahanGuru: arahanGuru || undefined,
      })
      const potong = catatan.slice(0, BATAS_CATATAN)
      ubahAbsensi(s.id, { catatanWali: potong })
      toast.show(
        arahanGuru
          ? 'Catatan disusun AI dengan arahan Anda. Periksa lalu simpan.'
          : 'Catatan wali diisi dari AI. Periksa lalu simpan.',
      )
    } catch (e) {
      console.error(e)
      toast.show(e instanceof Error ? e.message : 'Gagal generate catatan.', true)
    } finally {
      setSiswaAiSedang(null)
    }
  }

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
    { id: 'pelengkap', label: 'Pelengkap Rapor' },
  ]

  const semester2 = periode?.semester === '2'

  async function cetakDaftarSerah(jenis: 'pengambilan' | 'pengembalian') {
    if (!periode || !siswa || !kelas) return
    try {
      const config = await getConfigAkademik()
      const namaSiswa = [...siswa]
        .map((s) => (s.nama || '').trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'id'))
      const data = {
        namaSekolah: (config.namaSekolah || 'SD Muhammadiyah 01 Kukusan').trim(),
        kelas,
        tahunAjaran: periode.tahunAjaran,
        semester: periode.semester,
        namaSiswa,
      }
      if (jenis === 'pengambilan') cetakPengambilanRapor(data)
      else cetakPengembalianRapor(data)
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyiapkan daftar cetak. Periksa koneksi.', true)
    }
  }

  async function cetakCoverMap() {
    if (!periode || !siswa || !kelas) return
    try {
      const config = await getConfigAkademik()
      const namaSiswa = [...siswa]
        .map((s) => (s.nama || '').trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'id'))
      if (namaSiswa.length === 0) {
        toast.show('Tidak ada siswa aktif di kelas ini.', true)
        return
      }
      cetakCoverMapRapor({
        namaSekolah: (config.namaSekolah || 'SD Muhammadiyah 01 Kukusan').trim(),
        kelas,
        tahunAjaran: periode.tahunAjaran,
        semester: periode.semester,
        namaSiswa,
        logoUrl: `${window.location.origin}/logo-sdm.png`,
      })
    } catch (e) {
      console.error(e)
      toast.show('Gagal menyiapkan cover map. Periksa koneksi.', true)
    }
  }

  return (
    <div className="space-y-4">
      <BackLink to="/akademik">Akademik & Rapor</BackLink>
      <PageHeader
        title="Kelengkapan Rapor"
        subtitle={
          admin
            ? 'Lihat ketidakhadiran dan catatan wali; lengkapi biodata serta cetak cover, identitas, keterangan pindah, dan daftar serah terima rapor.'
            : 'Isi ketidakhadiran, catatan wali, dan keputusan kenaikan; lengkapi biodata dan cetak cover, identitas, keterangan pindah, serta daftar pengambilan/pengembalian rapor.'
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-slate-600">
          Kelas{' '}
          <select
            className={`${selectCls} ml-1`}
            value={kelas}
            onChange={(e) => setKelas(e.target.value)}
          >
            {kelasBoleh.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        {periode && (
          <span className="text-sm text-slate-500">
            {periode.tahunAjaran} · Semester {periode.semester === '2' ? 'II' : 'I'}
          </span>
        )}
      </div>

      {galat && <Notice tone="error">{galat}</Notice>}
      {memuat || !periode || !siswa ? (
        <Spinner />
      ) : (
        <>
          <div className="card-soft space-y-2 p-4">
            <p className="text-[13px] font-semibold text-slate-800">Cetak daftar serah terima & cover map rapor</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btnGhost}
                onClick={() => void cetakDaftarSerah('pengambilan')}
              >
                Cetak Daftar Pengambilan Rapor
              </button>
              <button
                type="button"
                className={btnGhost}
                onClick={() => void cetakDaftarSerah('pengembalian')}
              >
                Cetak Daftar Pengembalian Rapor
              </button>
              <button
                type="button"
                className={btnGhost}
                onClick={() => void cetakCoverMap()}
              >
                Cetak Cover Map Rapor
              </button>
            </div>
            <p className="text-[11.5px] text-muted">
              Daftar serah terima: hanya nama terisi; tanggal, nama orang tua/wali, dan paraf dikosongkan. Cover map:
              satu lembar per siswa, nama di tepi kanan (vertikal) agar mudah dicari saat map transparan ditumpuk dan
              nilai di dalam tidak terlihat.
            </p>
          </div>
        <Tabs items={tabs} aktif={tab} onUbah={(id: string) => setTab(id as TabId)} ariaLabel="Kelengkapan rapor">
          {tab === 'absensi' && (
            <fieldset disabled={admin} className="space-y-3 disabled:opacity-90">
              {admin && (
                <Notice>Mode admin: hanya melihat. Perubahan ketidakhadiran/catatan dilakukan wali kelas.</Notice>
              )}
              {bolehAi && !admin && (
                <Notice>
                  Tombol <strong>AI</strong> menyusun usulan catatan wali dari capaian rapor semester, kokurikuler,
                  dan ekstrakurikuler. Isi kolom <strong>Arahan untuk AI</strong> (opsional) dengan poin observasi
                  Anda — misalnya sikap, kebiasaan, atau fokus yang ingin ditonjolkan — agar hasil lebih tepat
                  sasaran. Hasil muncul di kolom Catatan wali dan bisa diedit sebelum disimpan.
                  {memuatRaporAi ? ' Memuat data rapor kelas…' : ''}
                </Notice>
              )}
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full table-fixed text-left text-[12.5px]">
                  <colgroup>
                    <col className="w-[12rem]" />
                    <col className="w-[4.25rem]" />
                    <col className="w-[4.25rem]" />
                    <col className="w-[4.75rem]" />
                    <col />
                    {semester2 ? <col className="w-[10rem]" /> : null}
                  </colgroup>
                  <thead>
                    <tr className="border-b border-border bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2.5 font-semibold">Nama</th>
                      <th className="px-1 py-2.5 text-center font-semibold">Sakit</th>
                      <th className="px-1 py-2.5 text-center font-semibold">Izin</th>
                      <th className="px-1 py-2.5 text-center font-semibold">Tanpa ket.</th>
                      <th className="px-3 py-2.5 font-semibold">Catatan wali</th>
                      {semester2 && <th className="px-2 py-2.5 font-semibold">Keputusan</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {siswa.map((s) => {
                      const d = draft(s.id)
                      const sedangAi = siswaAiSedang === s.id
                      const arahan = arahanAi[s.id] ?? ''
                      return (
                        <tr key={s.id} className="border-b border-border/70 align-top odd:bg-white even:bg-slate-50/40">
                          <td className="px-3 py-2 font-medium text-slate-800">{s.nama}</td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputSempitCls} w-12 text-center tabular-nums`}
                              value={d.sakit}
                              onChange={(e) => ubahAbsensi(s.id, { sakit: Number(e.target.value) || 0 })}
                            />
                          </td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputSempitCls} w-12 text-center tabular-nums`}
                              value={d.izin}
                              onChange={(e) => ubahAbsensi(s.id, { izin: Number(e.target.value) || 0 })}
                            />
                          </td>
                          <td className="px-1 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={366}
                              className={`${inputSempitCls} w-12 text-center tabular-nums`}
                              value={d.tanpaKeterangan}
                              onChange={(e) =>
                                ubahAbsensi(s.id, { tanpaKeterangan: Number(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-start gap-1.5">
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <textarea
                                  rows={3}
                                  maxLength={BATAS_CATATAN}
                                  className={`${inputCls} min-h-[4.5rem] resize-y leading-snug`}
                                  value={d.catatanWali}
                                  onChange={(e) => ubahAbsensi(s.id, { catatanWali: e.target.value })}
                                  placeholder="Catatan wali…"
                                />
                                {bolehAi && !admin && (
                                  <div>
                                    <label className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muh-800">
                                      Arahan untuk AI (opsional)
                                    </label>
                                    <input
                                      type="text"
                                      className={`${inputCls} text-[12px]`}
                                      value={arahan}
                                      maxLength={500}
                                      placeholder="Contoh: sering membantu teman; perlu lebih rapi menulis; aktif piket"
                                      onChange={(e) => ubahArahanAi(s.id, e.target.value)}
                                      disabled={sedangAi || !!siswaAiSedang}
                                    />
                                  </div>
                                )}
                              </div>
                              {bolehAi && !admin && (
                                <button
                                  type="button"
                                  className="mt-0.5 shrink-0 rounded-md border border-muh-300 bg-muh-50 px-2 py-1 text-[11px] font-medium text-muh-800 hover:bg-muh-100 disabled:opacity-50"
                                  disabled={sedangAi || memuatRaporAi || !!siswaAiSedang}
                                  title="Susun catatan dari capaian rapor + arahan (AI)"
                                  onClick={() => void generateCatatanUntuk(s)}
                                >
                                  {sedangAi ? '…' : 'AI'}
                                </button>
                              )}
                            </div>
                            {d.catatanWali?.length > 0 && (
                              <p className="mt-0.5 text-right text-[10px] text-slate-400">
                                {d.catatanWali.length}/{BATAS_CATATAN}
                              </p>
                            )}
                          </td>
                          {semester2 && (
                            <td className="px-2 py-2">
                              <select
                                className={`${selectCls} w-full`}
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

          {tab === 'pelengkap' && (
            <PelengkapRaporPanel
              kelas={kelas}
              siswa={siswa}
              boleh
              onToast={(pesan, galatToast) => toast.show(pesan, galatToast)}
            />
          )}
        </Tabs>
        </>
      )}
      {toast.node}
    </div>
  )
}
