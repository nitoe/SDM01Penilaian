import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { kelasSaya } from '../lib/kelasSaya'
import { listAllSiswa, updateSiswaOlehWali, type SiswaInput } from '../lib/siswaAdmin'
import { gabungSiswa } from '../lib/siswaImport'
import { isAdminRole } from '../lib/roles'
import { SEMUA_KELAS } from '../types/tahsin'
import type { JenjangTahsin, SiswaTahsin } from '../types/tahsin'
import type { AppUser } from '../types/user'
import { PageHeader } from '../components/ui'
import {
  ChipToggle,
  Field,
  Notice,
  Spinner,
  btnGhost,
  btnPrimary,
  inputCls,
  useToast,
} from './akademik/shared'

interface Props {
  profile: AppUser
}

/** Kelas yang boleh dilihat guru: wali + penugasan akademik + kelasAmpu Tahsin, urut 1A→6B. */
function kelasYangDiampu(p: AppUser): string[] {
  const akademik = kelasSaya(p).semua
  const tahsin = p.kelasAmpu ?? []
  const set = new Set([...akademik, ...tahsin])
  return SEMUA_KELAS.filter((k) => set.has(k))
}

function isWaliKelas(p: AppUser, kelas: string): boolean {
  return (p.waliKelas ?? []).includes(kelas)
}

const emptyForm: SiswaInput = {
  nipd: '',
  nisn: '',
  nama: '',
  kelas: '1A',
  jk: '',
  tempatLahir: '',
  tanggalLahir: '',
  agama: 'Islam',
  alamat: '',
  rt: '',
  rw: '',
  kelurahan: '',
  kecamatan: '',
  kodePos: '',
  hp: '',
  email: '',
  ayahNama: '',
  ayahPekerjaan: '',
  ibuNama: '',
  ibuPekerjaan: '',
  sekolahAsal: '',
  beratBadan: undefined,
  tinggiBadan: undefined,
  jenjang: undefined,
}

export default function DataSiswaGuru({ profile }: Props) {
  const kelasSayaList = useMemo(() => kelasYangDiampu(profile), [profile])
  const [kelasFilter, setKelasFilter] = useState(kelasSayaList[0] || '')
  const [list, setList] = useState<SiswaTahsin[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<SiswaTahsin | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'list' | 'form'>('list')
  const [form, setForm] = useState<SiswaInput>({ ...emptyForm })
  const [busy, setBusy] = useState(false)
  const { show: showToast, node: toastNode } = useToast()

  const load = useCallback(async () => {
    if (!kelasFilter) {
      setList([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const dasar = await listAllSiswa(kelasFilter)
      const aktif = dasar.filter((s) => s.aktif !== false)

      // Wali kelas boleh membaca biodata sensitif; guru lain hanya data dasar.
      if (isWaliKelas(profile, kelasFilter)) {
        const snaps = await Promise.all(
          aktif.map((s) => getDoc(doc(db, 'identitas_siswa', s.id))),
        )
        const gabung = aktif.map((s, i) =>
          gabungSiswa(s, snaps[i]!.exists() ? snaps[i]!.data() : null),
        )
        setList(gabung)
      } else {
        setList(aktif)
      }
    } catch (e) {
      console.error(e)
      setError('Gagal memuat data siswa. Periksa koneksi atau hak akses.')
      setList([])
    } finally {
      setLoading(false)
    }
  }, [kelasFilter, profile])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter((s) => {
      const blob = [s.nama, s.nis, s.nipd, s.nisn, s.kelas, s.hp, s.ayahNama, s.ibuNama]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return blob.includes(q)
    })
  }, [list, search])

  const asideRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (selected && window.matchMedia('(max-width: 1023px)').matches) {
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [selected])

  // Admin punya halaman sendiri di /admin/siswa
  if (isAdminRole(profile.role)) {
    return <Navigate to="/admin/siswa" replace />
  }

  if (kelasSayaList.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Data Siswa"
          subtitle="Daftar siswa di kelas yang Anda ampu."
        />
        <Notice tone="warn">
          Akun Anda belum memiliki kelas yang diampu (wali kelas, penugasan mapel, atau kelas Tahsin).
          Hubungi administrator untuk mengatur penugasan.
        </Notice>
      </div>
    )
  }

  const waliIni = isWaliKelas(profile, kelasFilter)
  const backTo = profile.role === 'guru_tahsin_tahfizh' ? '/tahsin' : '/akademik'

  function openEdit(s: SiswaTahsin) {
    setForm({
      ...emptyForm,
      ...s,
      nipd: s.nipd || s.nis || s.id,
      nisn: s.nisn || '',
      kelas: s.kelas,
      jenjang: s.jenjang,
      beratBadan: s.beratBadan ?? undefined,
      tinggiBadan: s.tinggiBadan ?? undefined,
    })
    setMode('form')
  }

  function setF<K extends keyof SiswaInput>(key: K, value: SiswaInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!waliIni) {
      showToast('Hanya wali kelas yang dapat mengedit data siswa.', true)
      return
    }
    setBusy(true)
    try {
      await updateSiswaOlehWali(form)
      showToast('Data siswa diperbarui.')
      setMode('list')
      setSelected(null)
      await load()
    } catch (err) {
      console.error(err)
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan.', true)
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'form') {
    return (
      <div className="space-y-5 pb-16">
        <PageHeader
          back={{ to: backTo, label: backTo === '/tahsin' ? 'Tahsin-Tahfizh' : 'Akademik & Rapor' }}
          title="Edit data siswa"
          subtitle={`Kelas ${form.kelas} · NIPD ${form.nipd || form.id || '—'} (tidak dapat diubah). Pindah kelas lewat menu Mutasi.`}
          actions={
            <button
              type="button"
              onClick={() => setMode('list')}
              className={btnGhost}
            >
              ← Kembali ke daftar
            </button>
          }
        />
        {toastNode}
        <section className="card-soft max-w-5xl p-4 sm:p-5">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="NIPD">
                <input className={inputCls} value={form.nipd || ''} disabled />
              </Field>
              <Field label="NISN">
                <input
                  className={inputCls}
                  value={form.nisn || ''}
                  onChange={(e) => setF('nisn', e.target.value)}
                />
              </Field>
              <Field label="Nama" required>
                <input
                  required
                  className={inputCls}
                  value={form.nama || ''}
                  onChange={(e) => setF('nama', e.target.value)}
                />
              </Field>
              <Field label="Kelas">
                <input className={inputCls} value={form.kelas || ''} disabled />
              </Field>
              <Field label="Jenjang">
                <select
                  className={inputCls}
                  value={form.jenjang || ''}
                  onChange={(e) =>
                    setF('jenjang', (e.target.value || undefined) as JenjangTahsin | undefined)
                  }
                >
                  <option value="">Otomatis dari kelas</option>
                  <option value="iqro">Iqro</option>
                  <option value="quran">Al-Qur&apos;an</option>
                </select>
              </Field>
              <Field label="Jenis kelamin">
                <select
                  className={inputCls}
                  value={form.jk || ''}
                  onChange={(e) => setF('jk', e.target.value)}
                >
                  <option value="">—</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </Field>
              <Field label="Tempat lahir">
                <input
                  className={inputCls}
                  value={form.tempatLahir || ''}
                  onChange={(e) => setF('tempatLahir', e.target.value)}
                />
              </Field>
              <Field label="Tanggal lahir">
                <input
                  type="date"
                  className={inputCls}
                  value={form.tanggalLahir || ''}
                  onChange={(e) => setF('tanggalLahir', e.target.value)}
                />
              </Field>
              <Field label="Agama">
                <input
                  className={inputCls}
                  value={form.agama || ''}
                  onChange={(e) => setF('agama', e.target.value)}
                />
              </Field>
            </div>

            <div>
              <h3 className="mb-3 text-[13px] font-semibold text-slate-800">Alamat & kontak</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Alamat">
                  <input
                    className={inputCls}
                    value={form.alamat || ''}
                    onChange={(e) => setF('alamat', e.target.value)}
                  />
                </Field>
                <Field label="RT">
                  <input
                    className={inputCls}
                    value={form.rt || ''}
                    onChange={(e) => setF('rt', e.target.value)}
                  />
                </Field>
                <Field label="RW">
                  <input
                    className={inputCls}
                    value={form.rw || ''}
                    onChange={(e) => setF('rw', e.target.value)}
                  />
                </Field>
                <Field label="Kelurahan">
                  <input
                    className={inputCls}
                    value={form.kelurahan || ''}
                    onChange={(e) => setF('kelurahan', e.target.value)}
                  />
                </Field>
                <Field label="Kecamatan">
                  <input
                    className={inputCls}
                    value={form.kecamatan || ''}
                    onChange={(e) => setF('kecamatan', e.target.value)}
                  />
                </Field>
                <Field label="Kode pos">
                  <input
                    className={inputCls}
                    value={form.kodePos || ''}
                    onChange={(e) => setF('kodePos', e.target.value)}
                  />
                </Field>
                <Field label="HP">
                  <input
                    className={inputCls}
                    value={form.hp || ''}
                    onChange={(e) => setF('hp', e.target.value)}
                  />
                </Field>
                <Field label="Email">
                  <input
                    type="email"
                    className={inputCls}
                    value={form.email || ''}
                    onChange={(e) => setF('email', e.target.value)}
                  />
                </Field>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-[13px] font-semibold text-slate-800">Orang tua & lain-lain</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Nama ayah">
                  <input
                    className={inputCls}
                    value={form.ayahNama || ''}
                    onChange={(e) => setF('ayahNama', e.target.value)}
                  />
                </Field>
                <Field label="Pekerjaan ayah">
                  <input
                    className={inputCls}
                    value={form.ayahPekerjaan || ''}
                    onChange={(e) => setF('ayahPekerjaan', e.target.value)}
                  />
                </Field>
                <Field label="Nama ibu">
                  <input
                    className={inputCls}
                    value={form.ibuNama || ''}
                    onChange={(e) => setF('ibuNama', e.target.value)}
                  />
                </Field>
                <Field label="Pekerjaan ibu">
                  <input
                    className={inputCls}
                    value={form.ibuPekerjaan || ''}
                    onChange={(e) => setF('ibuPekerjaan', e.target.value)}
                  />
                </Field>
                <Field label="Sekolah asal">
                  <input
                    className={inputCls}
                    value={form.sekolahAsal || ''}
                    onChange={(e) => setF('sekolahAsal', e.target.value)}
                  />
                </Field>
                <Field label="Berat badan (kg)">
                  <input
                    type="number"
                    step="0.1"
                    className={inputCls}
                    value={form.beratBadan ?? ''}
                    onChange={(e) =>
                      setF(
                        'beratBadan',
                        e.target.value === '' ? undefined : Number(e.target.value),
                      )
                    }
                  />
                </Field>
                <Field label="Tinggi badan (cm)">
                  <input
                    type="number"
                    step="0.1"
                    className={inputCls}
                    value={form.tinggiBadan ?? ''}
                    onChange={(e) =>
                      setF(
                        'tinggiBadan',
                        e.target.value === '' ? undefined : Number(e.target.value),
                      )
                    }
                  />
                </Field>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <button type="submit" disabled={busy} className={btnPrimary}>
                {busy ? 'Menyimpan…' : 'Simpan perubahan'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode('list')}
                className={btnGhost}
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      </div>
    )
  }

  return (
    <div className="space-y-5 pb-16">
      <PageHeader
        back={{ to: backTo, label: backTo === '/tahsin' ? 'Tahsin-Tahfizh' : 'Akademik & Rapor' }}
        title="Data Siswa"
        subtitle={
          waliIni
            ? `Kelas ${kelasFilter} · Anda wali kelas — biodata lengkap & edit tersedia. ${list.length} siswa aktif.`
            : `Kelas ${kelasFilter} · data dasar (nama, NIPD, kelas, JK, TTL). ${list.length} siswa aktif.`
        }
      />

      {toastNode}
      {error && <Notice tone="error">{error}</Notice>}

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
        <section className="card-soft p-4" aria-label="Daftar siswa">
          <div className="flex flex-wrap gap-1.5">
            {kelasSayaList.map((k) => (
              <ChipToggle
                key={k}
                active={kelasFilter === k}
                onClick={() => {
                  setKelasFilter(k)
                  setSelected(null)
                  setSearch('')
                }}
              >
                {k}
                {isWaliKelas(profile, k) ? ' · Wali' : ''}
              </ChipToggle>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, NIPD, NISN…"
            aria-label="Cari siswa"
            className={`${inputCls} mt-3`}
          />

          <div className="mt-3 max-h-[34rem] overflow-auto rounded-lg border border-border">
            {loading ? (
              <Spinner />
            ) : filtered.length === 0 ? (
              <p className="p-8 text-center text-[13px] text-muted">
                Tidak ada siswa aktif di kelas {kelasFilter}.
              </p>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Nama</th>
                    <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">NIPD</th>
                    <th className="px-3 py-2.5 font-semibold">Kelas</th>
                    <th className="px-3 py-2.5 font-semibold">JK</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((siswa) => {
                    const terpilih = selected?.id === siswa.id
                    return (
                      <tr
                        key={siswa.id}
                        tabIndex={0}
                        aria-selected={terpilih}
                        onClick={() => setSelected(siswa)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelected(siswa)
                          }
                        }}
                        className={`cursor-pointer border-t border-border transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 ${
                          terpilih ? 'bg-muh-50 hover:bg-muh-50' : ''
                        }`}
                      >
                        <td
                          className={`px-3 py-2.5 font-medium text-slate-900 ${
                            terpilih ? 'shadow-[inset_3px_0_0_0_var(--color-muh-600)]' : ''
                          }`}
                        >
                          {siswa.nama}
                        </td>
                        <td className="tabular hidden px-3 py-2.5 text-muted sm:table-cell">
                          {siswa.nipd || siswa.nis || siswa.id}
                        </td>
                        <td className="px-3 py-2.5">{siswa.kelas}</td>
                        <td className="px-3 py-2.5">{siswa.jk || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          <p className="tabular mt-2 text-[12px] text-muted">{filtered.length} ditampilkan</p>
        </section>

        <aside ref={asideRef} className="card-soft p-4 lg:sticky lg:top-20" aria-label="Detail siswa">
          {!selected ? (
            <p className="text-[13px] leading-relaxed text-muted">
              Pilih baris siswa untuk melihat detail.
              {waliIni
                ? ' Sebagai wali kelas Anda dapat melihat biodata lengkap dan mengedit data.'
                : ' Hanya data dasar yang ditampilkan untuk kelas ini.'}
            </p>
          ) : (
            <div className="space-y-4 text-[13px]">
              <div>
                <div className="text-[15px] font-semibold text-slate-900">{selected.nama}</div>
                <div className="mt-0.5 text-[12px] text-muted">
                  {selected.kelas} · {selected.jenjang === 'iqro' ? 'Iqro' : "Al-Qur'an"} · NIPD{' '}
                  {selected.nipd || selected.id}
                </div>
              </div>

              <dl className="space-y-2 border-t border-border pt-3">
                {(
                  [
                    ['NISN', selected.nisn],
                    ['JK', selected.jk],
                    [
                      'TTL',
                      [selected.tempatLahir, selected.tanggalLahir].filter(Boolean).join(', '),
                    ],
                    ['Jenjang', selected.jenjang === 'iqro' ? 'Iqro' : "Al-Qur'an"],
                    ...(waliIni
                      ? ([
                          ['Agama', selected.agama],
                          ['Alamat', selected.alamat],
                          ['RT/RW', [selected.rt, selected.rw].filter(Boolean).join('/')],
                          ['Kelurahan', selected.kelurahan],
                          ['Kecamatan', selected.kecamatan],
                          ['Kode Pos', selected.kodePos],
                          ['HP', selected.hp],
                          ['Email', selected.email],
                          [
                            'Ayah',
                            [selected.ayahNama, selected.ayahPekerjaan].filter(Boolean).join(' · '),
                          ],
                          [
                            'Ibu',
                            [selected.ibuNama, selected.ibuPekerjaan].filter(Boolean).join(' · '),
                          ],
                          ['Sekolah asal', selected.sekolahAsal],
                          [
                            'BB/TB',
                            [
                              selected.beratBadan != null ? `${selected.beratBadan} kg` : null,
                              selected.tinggiBadan != null ? `${selected.tinggiBadan} cm` : null,
                            ]
                              .filter(Boolean)
                              .join(' / '),
                          ],
                        ] as [string, string | undefined][])
                      : []),
                  ] as [string, string | undefined][]
                ).map(([k, v]) =>
                  v ? (
                    <div key={k} className="grid grid-cols-[88px_1fr] gap-2">
                      <dt className="text-muted">{k}</dt>
                      <dd className="break-words font-medium text-slate-800">{v}</dd>
                    </div>
                  ) : null,
                )}
              </dl>

              {waliIni ? (
                <button
                  type="button"
                  onClick={() => openEdit(selected)}
                  className={`${btnPrimary} w-full`}
                >
                  Edit data
                </button>
              ) : (
                <p className="text-[12px] leading-snug text-muted">
                  Biodata sensitif (alamat, HP, data orang tua) hanya dapat dilihat dan diedit wali
                  kelas.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
