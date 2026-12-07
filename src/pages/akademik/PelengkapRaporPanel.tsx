import { useEffect, useMemo, useState } from 'react'
import { getConfigAkademik } from '../../lib/akademik'
import { getIdentitasRapor, muatPengajuanDisetujui, simpanIdentitasRapor } from '../../lib/pelengkapRapor'
import {
  alamatLengkap,
  labelJenisKelamin,
  riwayatSiswa,
  siswaPindahKeluar,
  type IdentitasRapor,
  type SiswaPelengkap,
} from '../../lib/pelengkapRaporRumus'
import { cetakCover, cetakIdentitas, cetakPindah, type DataPelengkap } from '../../lib/pelengkapRaporHtml'
import type { ConfigAkademik } from '../../types/akademik'
import type { PengajuanMutasi } from '../../types/mutasi'
import type { SiswaTahsin } from '../../types/tahsin'
import { Field, Notice, Spinner, btnGhost, btnPrimary, inputCls, selectCls } from './shared'

type Form = {
  jenisKelamin: string
  agama: string
  statusDalamKeluarga: string
  anakKe: string
  teleponRumah: string
  sekolahAsal: string
  diterimaDiKelas: string
  diterimaTanggal: string
  namaAyah: string
  namaIbu: string
  alamatOrangTua: string
  pekerjaanAyah: string
  pekerjaanIbu: string
  namaWali: string
  alamatWali: string
  teleponWali: string
  pekerjaanWali: string
}

const FORM_KOSONG: Form = {
  jenisKelamin: '',
  agama: 'Islam',
  statusDalamKeluarga: '',
  anakKe: '',
  teleponRumah: '',
  sekolahAsal: '',
  diterimaDiKelas: '',
  diterimaTanggal: '',
  namaAyah: '',
  namaIbu: '',
  alamatOrangTua: '',
  pekerjaanAyah: '',
  pekerjaanIbu: '',
  namaWali: '',
  alamatWali: '',
  teleponWali: '',
  pekerjaanWali: '',
}

function formDariIdentitas(i: IdentitasRapor): Form {
  const f: Form = { ...FORM_KOSONG }
  for (const k of Object.keys(f) as (keyof Form)[]) {
    const v = i[k]
    if (typeof v === 'string' && v.trim()) f[k] = v
  }
  f.jenisKelamin = labelJenisKelamin(f.jenisKelamin)
  return f
}

/**
 * Pelengkap Rapor: biodata siswa untuk Identitas Peserta Didik + cetak Cover Rapor, Identitas Peserta Didik
 * (termasuk Petunjuk Penggunaan), dan Keterangan Pindah Sekolah. Dipindahkan dari penilaian-v2.
 * Siswa yang sudah pindah keluar tetap bisa dipilih (diambil dari cuplikan pengajuan mutasi yang disetujui)
 * supaya Keterangan Pindah Sekolah-nya bisa dicetak.
 */
export default function PelengkapRaporPanel({
  kelas,
  siswa,
  boleh,
  onToast,
}: {
  kelas: string
  siswa: SiswaTahsin[]
  /** Admin dan wali kelas boleh mengubah biodata. */
  boleh: boolean
  onToast: (pesan: string, galat?: boolean) => void
}) {
  const [config, setConfig] = useState<ConfigAkademik | null>(null)
  const [pengajuan, setPengajuan] = useState<PengajuanMutasi[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState('')
  const [siswaId, setSiswaId] = useState('')
  const [identitas, setIdentitas] = useState<IdentitasRapor>({})
  const [form, setForm] = useState<Form>(FORM_KOSONG)
  const [alamat, setAlamat] = useState('')
  const [alamatAwal, setAlamatAwal] = useState('')
  const [memuatSiswa, setMemuatSiswa] = useState(false)
  const [menyimpan, setMenyimpan] = useState(false)

  // Data bersama (profil sekolah + riwayat mutasi kelas) dimuat sekali per kelas.
  useEffect(() => {
    let batal = false
    setMemuat(true)
    setGalat('')
    void Promise.all([getConfigAkademik(), muatPengajuanDisetujui(kelas)])
      .then(([c, p]) => {
        if (batal) return
        setConfig(c)
        setPengajuan(p)
      })
      .catch((e) => {
        console.error(e)
        if (!batal) setGalat('Gagal memuat profil sekolah atau riwayat mutasi. Periksa koneksi dan hak akses.')
      })
      .finally(() => !batal && setMemuat(false))
    return () => {
      batal = true
    }
  }, [kelas])

  const daftar = useMemo<SiswaPelengkap[]>(() => {
    const aktif: SiswaPelengkap[] = siswa.map((s) => ({
      id: s.id,
      nama: s.nama,
      nis: s.nis || s.nipd,
      nisn: s.nisn,
      tempatLahir: s.tempatLahir,
      tanggalLahir: s.tanggalLahir,
    }))
    return [...aktif, ...siswaPindahKeluar(pengajuan, new Set(aktif.map((s) => s.id)))]
  }, [siswa, pengajuan])

  // Ganti kelas → pilihan siswa dikosongkan.
  useEffect(() => {
    setSiswaId('')
  }, [kelas])

  const terpilih = daftar.find((s) => s.id === siswaId) ?? null

  useEffect(() => {
    if (!terpilih) return
    let batal = false
    setMemuatSiswa(true)
    void getIdentitasRapor(terpilih.id)
      .then((i) => {
        if (batal) return
        setIdentitas(i)
        setForm(formDariIdentitas(i))
        const a = alamatLengkap(i)
        setAlamat(a)
        setAlamatAwal(a)
      })
      .catch((e) => {
        console.error(e)
        if (!batal) onToast('Gagal memuat biodata siswa.', true)
      })
      .finally(() => !batal && setMemuatSiswa(false))
    return () => {
      batal = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terpilih?.id])

  const ubah = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const alamatBerubah = alamat.trim() !== alamatAwal.trim()

  /** Biodata sesuai isian form saat ini (tercetak walau belum disimpan, seperti v2). */
  const identitasSaatIni = (): IdentitasRapor => {
    const dasar: IdentitasRapor = { ...identitas, ...form }
    if (alamatBerubah) {
      return { ...dasar, alamatSiswa: alamat.trim(), rt: '', rw: '', kelurahan: '', kecamatan: '', kodePos: '' }
    }
    return dasar
  }

  async function simpan() {
    if (!terpilih || !boleh) return
    setMenyimpan(true)
    try {
      await simpanIdentitasRapor(terpilih.id, form, alamatBerubah ? alamat : null)
      const i = await getIdentitasRapor(terpilih.id)
      setIdentitas(i)
      const a = alamatLengkap(i)
      setAlamat(a)
      setAlamatAwal(a)
      onToast('Biodata tersimpan.')
    } catch (e) {
      console.error(e)
      onToast('Gagal menyimpan biodata.', true)
    } finally {
      setMenyimpan(false)
    }
  }

  function dataCetak(): DataPelengkap | null {
    if (!terpilih || !config) return null
    const r = riwayatSiswa(pengajuan, terpilih.id)
    return {
      siswa: terpilih,
      identitas: identitasSaatIni(),
      config,
      keluar: r.keluar,
      masuk: r.masuk,
      logoUrl: `${window.location.origin}/logo-sdm.png`,
    }
  }

  const cetak = (fn: (d: DataPelengkap) => void) => {
    const d = dataCetak()
    if (d) fn(d)
  }

  if (memuat) return <Spinner />

  const profilBelumLengkap =
    !!config && (!config.npsn || !config.alamatSekolah || !(typeof config.kecamatan === 'string' && config.kecamatan))

  return (
    <div className="space-y-4">
      {galat && <Notice tone="error">{galat}</Notice>}
      {profilBelumLengkap && (
        <Notice tone="warn">
          Data sekolah belum lengkap (NPSN, alamat, kelurahan, kecamatan, kota, provinsi, kode pos, e-mail, nama dan NBM
          kepala sekolah, tanggal tanda tangan identitas). Bagian itu akan tercetak kosong di Identitas Peserta Didik.
          Admin mengisinya di Administrasi → Data Sekolah.
        </Notice>
      )}

      <div className="card-soft space-y-3 p-4">
        <label className="block min-w-0">
          <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Siswa</span>
          <select className={`${selectCls} w-full`} value={siswaId} onChange={(e) => setSiswaId(e.target.value)}>
            <option value="">— Pilih siswa —</option>
            {daftar.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama}
                {s.sudahKeluar ? ' (sudah pindah keluar)' : ''}
              </option>
            ))}
          </select>
        </label>
        {terpilih && (
          <p className="text-[12px] text-muted">
            NIS {terpilih.nis || terpilih.id} · NISN {terpilih.nisn || '—'}
          </p>
        )}
      </div>

      {!terpilih ? (
        <Notice>Pilih siswa untuk mengisi biodata dan mencetak cover, identitas, dan keterangan pindah.</Notice>
      ) : memuatSiswa || !config ? (
        <Spinner />
      ) : (
        <>
          <div className="card-soft space-y-2 p-4">
            <p className="text-[13px] font-semibold text-slate-800">Cetak</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnGhost} onClick={() => cetak(cetakCover)}>
                Cetak Cover Rapor
              </button>
              <button type="button" className={btnGhost} onClick={() => cetak(cetakIdentitas)}>
                Cetak Identitas Peserta Didik
              </button>
              <button type="button" className={btnGhost} onClick={() => cetak(cetakPindah)}>
                Cetak Keterangan Pindah Sekolah
              </button>
            </div>
            <p className="text-[11.5px] text-muted">
              Identitas Peserta Didik terdiri dari 3 halaman: biodata, data sekolah, dan Petunjuk Penggunaan Rapor.
              Keterangan Pindah Sekolah diisi dari mutasi siswa yang sudah disetujui admin; slot yang belum terpakai
              dicetak kosong.
            </p>
          </div>

          <fieldset disabled={!boleh} className="card-soft min-w-0 space-y-4 p-4">
            <p className="text-[13px] font-semibold text-slate-800">Biodata untuk Identitas Peserta Didik</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Jenis kelamin">
                <select className={`${selectCls} w-full`} value={form.jenisKelamin} onChange={(e) => ubah('jenisKelamin', e.target.value)}>
                  <option value="">—</option>
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </Field>
              <Field label="Agama">
                <input className={inputCls} value={form.agama} onChange={(e) => ubah('agama', e.target.value)} />
              </Field>
              <Field label="Status dalam keluarga">
                <input className={inputCls} value={form.statusDalamKeluarga} placeholder="Anak Kandung" onChange={(e) => ubah('statusDalamKeluarga', e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Anak ke">
                <input className={inputCls} value={form.anakKe} placeholder="Contoh: 1 dari 2 bersaudara" onChange={(e) => ubah('anakKe', e.target.value)} />
              </Field>
              <Field label="Nomor telepon rumah">
                <input className={inputCls} value={form.teleponRumah} onChange={(e) => ubah('teleponRumah', e.target.value)} />
              </Field>
            </div>
            <Field
              label="Alamat peserta didik"
              hint="Alamat lengkap (jalan, RT/RW, kelurahan, kecamatan, kode pos) dari data impor. Boleh dikoreksi."
            >
              <textarea className={inputCls} rows={2} value={alamat} onChange={(e) => setAlamat(e.target.value)} />
            </Field>
            <Field label="Sekolah asal" hint="Kosongkan bila baru pertama kali bersekolah.">
              <input className={inputCls} value={form.sekolahAsal} onChange={(e) => ubah('sekolahAsal', e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Diterima di kelas">
                <input className={inputCls} value={form.diterimaDiKelas} placeholder="1A" onChange={(e) => ubah('diterimaDiKelas', e.target.value)} />
              </Field>
              <Field label="Pada tanggal">
                <input type="date" className={inputCls} value={form.diterimaTanggal} onChange={(e) => ubah('diterimaTanggal', e.target.value)} />
              </Field>
            </div>

            <p className="pt-1 text-[12px] font-semibold text-slate-700">Orang tua</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nama ayah">
                <input className={inputCls} value={form.namaAyah} onChange={(e) => ubah('namaAyah', e.target.value)} />
              </Field>
              <Field label="Nama ibu">
                <input className={inputCls} value={form.namaIbu} onChange={(e) => ubah('namaIbu', e.target.value)} />
              </Field>
              <Field label="Pekerjaan ayah">
                <input className={inputCls} value={form.pekerjaanAyah} onChange={(e) => ubah('pekerjaanAyah', e.target.value)} />
              </Field>
              <Field label="Pekerjaan ibu">
                <input className={inputCls} value={form.pekerjaanIbu} onChange={(e) => ubah('pekerjaanIbu', e.target.value)} />
              </Field>
            </div>
            <Field label="Alamat orang tua" hint="Kosongkan bila sama dengan alamat siswa.">
              <textarea className={inputCls} rows={2} value={form.alamatOrangTua} onChange={(e) => ubah('alamatOrangTua', e.target.value)} />
            </Field>

            <p className="pt-1 text-[12px] font-semibold text-slate-700">Wali (bila ada, di luar orang tua)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nama wali">
                <input className={inputCls} value={form.namaWali} onChange={(e) => ubah('namaWali', e.target.value)} />
              </Field>
              <Field label="Pekerjaan wali">
                <input className={inputCls} value={form.pekerjaanWali} onChange={(e) => ubah('pekerjaanWali', e.target.value)} />
              </Field>
              <Field label="Telepon wali">
                <input className={inputCls} value={form.teleponWali} onChange={(e) => ubah('teleponWali', e.target.value)} />
              </Field>
            </div>
            <Field label="Alamat wali">
              <textarea className={inputCls} rows={2} value={form.alamatWali} onChange={(e) => ubah('alamatWali', e.target.value)} />
            </Field>

            {boleh && (
              <button type="button" className={btnPrimary} disabled={menyimpan} onClick={() => void simpan()}>
                {menyimpan ? 'Menyimpan…' : 'Simpan biodata'}
              </button>
            )}
          </fieldset>
        </>
      )}
    </div>
  )
}
