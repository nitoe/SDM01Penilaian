# Membuat proyek STEM dengan bantuan AI

Panduan ini untuk guru wali kelas. Aplikasi tidak memanggil AI sendiri dalam alur ini: Anda memakai AI pilihan
(ChatGPT, Gemini, Claude, dan sebagainya), lalu membawa hasilnya kembali ke aplikasi dalam bentuk berkas JSON.

## Alur singkat

1. Buka **Kokurikuler → Proyek STEM → Buat dengan AI / impor**.
2. Isi gambaran proyek (jumlah pertemuan, produk akhir, hal yang wajib ada, dimensi yang diinginkan), lalu tekan
   **Salin prompt**. Prompt sudah memuat dimensi aktif kelas Anda beserta subdimensi resminya, sehingga AI memakai nama
   yang persis sama.
3. Tempel prompt ke AI. Salin jawabannya (JSON), tempel di langkah 3, tekan **Periksa hasil**, lalu
   **Buka di formulir proyek**.
4. Periksa tiap langkah di formulir (Identitas, Dimensi, Penilaian) dan tekan **Simpan proyek**. Hasil impor belum
   tersimpan sebelum Anda menyimpannya.

Dimensi yang tidak aktif di menu **DPL** tidak ikut dipilih (aktifkan lebih dulu bila diperlukan).

## Berkas yang tersedia

| Fitur | Lokasi | Format |
| --- | --- | --- |
| Unduh template proyek | laci «Buat dengan AI / impor» | `.json` (berisi contoh lengkap; judul berawalan «Contoh:» tidak bisa diimpor sebelum diganti) |
| Ekspor proyek | menu «⋯» pada kartu proyek → «Ekspor proyek (.json)» | `.json` berisi identitas, langkah, dimensi/subdimensi, dan rubrik (tanpa nilai siswa) |
| Impor proyek | laci «Buat dengan AI / impor» (tempel teks atau pilih berkas) | `.json` hasil AI atau hasil ekspor |
| Unduh template nilai | halaman «Isi nilai» → menu «Berkas» | `.xlsx` (lembar Nilai, Rubrik, Petunjuk) |
| Ekspor nilai | halaman «Isi nilai» → menu «Berkas» | `.xlsx` berisi skor, rata-rata, dan predikat |
| Impor nilai | halaman «Isi nilai» → menu «Berkas» → «Impor dari file» | `.xlsx` dari template/ekspor; hanya mengisi layar, tersimpan lewat «Simpan nilai» |

Ekspor proyek juga berguna sebagai bahan AI: tempel isinya ke AI dan minta perubahan (mis. "tambahkan aspek untuk
subdimensi X"), lalu impor kembali hasilnya.

## Format JSON proyek (versi 1)

```json
{
  "format": "sdm01-proyek-stem",
  "versi": 1,
  "judul": "…",
  "deskripsi": "…",
  "tanggalMulai": "YYYY-MM-DD atau kosong",
  "tanggalSelesai": "YYYY-MM-DD atau kosong",
  "jumlahPertemuan": 5,
  "langkah": ["Pertemuan 1: …", "…"],
  "dimensi": [{ "nama": "nama dimensi persis", "subdimensi": ["nama subdimensi persis"] }],
  "rubrik": [
    { "aspek": "…", "D": "0–74", "C": "75–83", "B": "84–89", "A": "90–100", "mewakili": ["subdimensi yang diukur"] }
  ]
}
```

- `mewakili` opsional dan tidak disimpan; bila diisi, aplikasi memeriksa bahwa setiap subdimensi terpilih terwakili
  minimal satu aspek rubrik.
- Pemeriksaan saat impor: judul wajib (bukan «Contoh:»); dimensi/subdimensi dicocokkan tanpa memedulikan huruf besar/kecil
  dan tanda baca; dimensi nonaktif/tak dikenal dan subdimensi yang tidak ada dilewati dengan peringatan; jumlah langkah
  berbeda dari jumlah pertemuan, tanggal tidak valid, dan deskripsi level kosong diperingatkan. Nilai siswa tidak dapat
  diimpor lewat berkas proyek.

## Prompt (contoh hasil «Salin prompt» untuk kelas 4A)

Teks di bawah ini dibuat otomatis oleh aplikasi dengan dimensi aktif kelas Anda. Bagian dalam tanda kurung siku
adalah isian guru. Sebaiknya gunakan tombol «Salin prompt» di aplikasi agar daftar dimensi sesuai kelas Anda.

```text
Kamu adalah perancang pembelajaran SD yang ahli Kurikulum Merdeka dan penilaian kokurikuler. Rancanglah SATU proyek kokurikuler bergaya STEM berdasarkan konteks di bawah, lalu keluarkan hasilnya sebagai JSON yang akan diimpor ke aplikasi penilaian sekolah.

KONTEKS
- Sekolah: SD Muhammadiyah 01 Kukusan (sekolah dasar Islam), Kurikulum Merdeka.
- Kelas: 4 (Fase B). Periode: Ganjil 2026/2027.
- Jumlah pertemuan: 5.
- Durasi tiap pertemuan: [mis. 2 jam pelajaran]
- Gambaran/ide proyek dari guru: [TULIS GAMBARAN PROYEK ANDA]
- Produk akhir yang diharapkan: [mis. prototipe dan laporan]
- Sarana, bahan, dan lokasi yang tersedia: [mis. bahan bekas, halaman sekolah]
- Hal spesifik yang WAJIB muncul dalam proyek: [hal spesifik yang wajib muncul]

DIMENSI PROFIL LULUSAN YANG BOLEH DIPAKAI (gunakan nama persis seperti tertulis; sub-butir adalah subdimensi resmi)
• Keimanan & Ketakwaan
    - Hubungan dengan Tuhan Yang Maha Esa
    - Hubungan dengan sesama manusia
    - Hubungan dengan lingkungan alam
• Kewargaan
    - Kewargaan lokal
    - Kewargaan nasional
    - Kewargaan global
• Penalaran Kritis
    - Penyampaian argumentasi
    - Pengambilan keputusan
    - Penyelesaian masalah
• Kreativitas
    - Gagasan baru
    - Fleksibilitas berpikir
    - Karya
• Kolaborasi
    - Peduli
    - Berbagi
    - Kerja sama
• Kemandirian
    - Bertanggung jawab
    - Kepemimpinan
    - Pengembangan diri

ATURAN ISI
1. Proyek tidak terikat satu mata pelajaran. Aktivitas harus nyata, bisa dikerjakan siswa kelas 4 dengan sarana yang disebutkan, dan menghasilkan produk atau kinerja yang bisa diamati.
2. Dimensi: pilih 2 sampai 4 dimensi dari daftar. Untuk tiap dimensi pilih hanya subdimensi yang benar-benar dikembangkan oleh aktivitas (umumnya 1–3 per dimensi; jangan memilih semua). Tulis nama dimensi dan subdimensi PERSIS seperti pada daftar.
3. Judul: singkat dan konkret (maksimal sekitar 90 karakter). Deskripsi: 3–5 kalimat berisi konteks masalah, pertanyaan pemantik, produk akhir, dan kaitannya dengan dimensi terpilih.
4. Langkah: tepat 5 butir, satu per pertemuan, berawalan "Pertemuan 1:", "Pertemuan 2:", dan seterusnya. Tiap butir 1–2 kalimat: apa yang dilakukan siswa, peran guru, dan keluaran pertemuan itu. Urutannya membangun menuju produk akhir (mengamati/menyelidiki → merancang → membuat → menguji → memperbaiki → mempresentasikan, sesuaikan dengan jumlah pertemuan).
5. Rubrik: 3 sampai 5 aspek penilaian. Tiap aspek mengukur SATU hal yang teramati dari proses atau produk siswa (hindari aspek samar seperti "sikap baik"). Setiap subdimensi terpilih harus terwakili oleh minimal satu aspek, dan tulis subdimensi itu pada "mewakili". Skor siswa 0–100 dengan rentang D = 0–74, C = 75–83, B = 84–89, A = 90–100.
6. Deskripsi tiap aspek ditulis untuk keempat level (D, C, B, A): satu atau dua kalimat, dapat diamati, memakai bahasa guru, maksimal sekitar 200 karakter. Perbedaan antarlevel harus konkret (ketepatan, kelengkapan, tingkat kemandirian/bimbingan), bukan hanya pergantian kata sifat. Level D menggambarkan capaian yang belum memadai tanpa merendahkan siswa; level A menggambarkan capaian mandiri dan mendalam.
7. Jangan membuat nilai atau nama siswa. Jika tanggal tidak diberikan, isi "" (kosong).

FORMAT KELUARAN (WAJIB)
Jawab HANYA dengan satu objek JSON valid, tanpa pembuka, penutup, penjelasan, atau pagar kode (```). Gunakan tanda kutip lurus ("), jangan ada koma di akhir daftar, dan tulis setiap teks dalam satu baris (tanpa baris baru di dalam teks). Bentuknya:
{
  "format": "sdm01-proyek-stem",
  "versi": 1,
  "judul": "…",
  "deskripsi": "…",
  "tanggalMulai": "",
  "tanggalSelesai": "",
  "jumlahPertemuan": 5,
  "langkah": ["Pertemuan 1: …", "… (tepat 5 butir)"],
  "dimensi": [
    { "nama": "nama dimensi persis dari daftar", "subdimensi": ["nama subdimensi persis dari daftar"] }
  ],
  "rubrik": [
    {
      "aspek": "…",
      "D": "… (0–74)",
      "C": "… (75–83)",
      "B": "… (84–89)",
      "A": "… (90–100)",
      "mewakili": ["nama subdimensi yang diukur aspek ini"]
    }
  ]
}

PERIKSA SEBELUM MENJAWAB
- Semua nama dimensi dan subdimensi sama persis dengan daftar, dan jumlah dimensi 2–4.
- "langkah" berisi tepat 5 butir dan "jumlahPertemuan" bernilai 5.
- Setiap subdimensi terpilih muncul pada "mewakili" minimal satu aspek, dan setiap aspek memiliki D, C, B, A yang berbeda secara konkret.
- Semua hal spesifik yang diminta pada KONTEKS tercakup di deskripsi, langkah, atau rubrik.
- Keluaran hanya JSON valid.
```

## Tips agar hasil AI lebih tepat

- Semakin konkret isian «Hal spesifik yang WAJIB ada», semakin sedikit revisi. Sebutkan kegiatan, tempat, atau nilai
  yang harus muncul.
- Bila hasil kurang pas, jangan mulai dari awal: balas AI dengan perbaikan spesifik, misalnya "rubrik aspek 2 terlalu
  umum, buat lebih teramati" atau "langkah pertemuan 3 terlalu padat".
- Bila AI menjawab dengan kalimat pengantar atau pagar kode, tidak masalah; aplikasi mengambil bagian JSON-nya.
- Bila muncul peringatan «subdimensi belum terwakili aspek rubrik», minta AI menambah aspek untuk subdimensi itu atau
  lepas subdimensi tersebut di formulir.
