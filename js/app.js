/* ABSENSI WAJAH - Logika aplikasi | Author: IT FOURSKA | Pengembang: Deva Suryanta */
'use strict';

// ===================== UTILITAS =====================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (nama, kelas = '') => `<i data-lucide="${nama}" class="icon ${kelas}" aria-hidden="true"></i>`;
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
const isi = (el, html) => { el.innerHTML = html; if (window.lucide) lucide.createIcons(); };

const tglPanjang = (t) => t ? new Date(t + 'T00:00:00Z').toLocaleDateString('id-ID', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '-';
const tglPendek = (t) => t ? new Date(t + 'T00:00:00Z').toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : '-';
const jarakTeks = (m) => m >= 1000 ? (m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' meter';
const hariIniLokal = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function toast(pesan, jenis = 'ok') {
  const wadah = $('#toast');
  const el = document.createElement('div');
  el.className = 'max-w-md rounded-lg px-4 py-3 text-sm font-semibold shadow-lg ' + (jenis === 'ok' ? 'bg-pine text-white' : 'bg-red-700 text-white');
  el.textContent = pesan;
  // Popover dibuka ulang supaya toast selalu di atas dialog.
  if (wadah.showPopover) { if (wadah.matches(':popover-open')) wadah.hidePopover(); wadah.showPopover(); }
  wadah.append(el);
  setTimeout(() => el.remove(), jenis === 'ok' ? 4000 : 7000);
}

const WARNA = {
  'Tepat Waktu': 'bg-emerald-100 text-emerald-800', Terlambat: 'bg-amber-100 text-amber-900', 'Pulang Cepat': 'bg-orange-100 text-orange-900',
  'Lupa Absen': 'bg-sky-100 text-sky-900', 'Tidak Hadir': 'bg-red-100 text-red-800', 'Di Luar Jadwal': 'bg-violet-100 text-violet-900', Pending: 'bg-amber-100 text-amber-900', Disetujui: 'bg-emerald-100 text-emerald-800', Ditolak: 'bg-red-100 text-red-800'
};
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const URUT_HARI = [1, 2, 3, 4, 5, 6, 0]; // Senin tampil pertama
const namaBulan = (b) => new Date(b + '-01T00:00:00Z').toLocaleDateString('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const geserBulan = (b, n) => { const d = new Date(b + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const hariMengajar = (hari) => URUT_HARI.filter((i) => hari[i]);
const chip = (s) => `<span class="chip ${WARNA[s] || 'bg-slate-200 text-slate-800'}">${esc(s)}</span>`;
const kosong = (teks) => `<p class="px-5 py-8 text-center text-sm text-soft">${esc(teks)}</p>`;

function haversine(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ===================== STATE & API =====================
const KUNCI_SESI = 'absensi_wajah_sesi';
const state = { sesi: null, mode: 'user', tab: '', dash: null, geo: null, geoErr: '', selisihJam: 0, pegawai: [], laporan: [], cfg: null };

function simpanSesi(s) {
  state.sesi = s;
  try { s ? localStorage.setItem(KUNCI_SESI, JSON.stringify(s)) : localStorage.removeItem(KUNCI_SESI); } catch { /* penyimpanan diblokir: sesi hanya di memori */ }
}

async function api(action, data = {}) {
  if (!/^https?:\/\//.test(CONFIG.API_URL)) throw new Error('API_URL di js/config.js belum diisi dengan URL Web App.');
  const batas = new AbortController();
  const timer = setTimeout(() => batas.abort(), 60000);
  let teks;
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // Menghindari preflight CORS
      body: JSON.stringify({ action, data, token: state.sesi?.token }),
      signal: batas.signal
    });
    teks = await res.text();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Server terlalu lama merespons. Coba lagi.' : 'Tidak dapat terhubung ke server. Periksa koneksi internet.');
  } finally {
    clearTimeout(timer);
  }
  let r;
  try { r = JSON.parse(teks); } catch { throw new Error('Respons server tidak dikenali. Pastikan Web App di-deploy dengan akses "Anyone".'); }
  if (!r.ok) {
    if (r.code === 'AUTH' && state.sesi) keluar();
    throw new Error(r.error || 'Terjadi kesalahan.');
  }
  return r.data;
}

const fileKeBase64 = (blob) => new Promise((ok, gagal) => {
  const fr = new FileReader();
  fr.onload = () => ok(fr.result.split(',')[1]);
  fr.onerror = () => gagal(new Error('File tidak dapat dibaca.'));
  fr.readAsDataURL(blob);
});

// ===================== MODAL =====================
function bukaModal(judul, html) {
  $('#modal-title').textContent = judul;
  isi($('#modal-body'), html);
  if (!$('#modal').open) $('#modal').showModal();
}
const tutupModal = () => $('#modal').close();

function konfirmasi(judul, pesan, tombol) {
  return new Promise((ok) => {
    bukaModal(judul, `<p class="text-sm">${esc(pesan)}</p>
      <div class="mt-5 flex justify-end gap-2"><button type="button" class="btn-line" data-act="tutupModal">Batal</button>
      <button type="button" class="btn-main" id="modal-ya">${esc(tombol)}</button></div>`);
    let ya = false;
    $('#modal-ya').onclick = () => { ya = true; tutupModal(); };
    $('#modal').addEventListener('close', () => ok(ya), { once: true });
  });
}

// ===================== GPS =====================
function ambilPosisi() {
  return new Promise((ok, gagal) => {
    if (!navigator.geolocation) return gagal(new Error('Perangkat ini tidak mendukung GPS.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, akurasi: Math.round(p.coords.accuracy) }),
      (e) => gagal(new Error(e.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser.'
        : e.code === 3 ? 'GPS terlalu lama merespons. Coba di tempat yang lebih terbuka.' : 'Lokasi tidak ditemukan. Pastikan GPS aktif.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

function hitungGeo(pos, lokasi) {
  const jarak = haversine(pos.lat, pos.lng, lokasi.office_lat, lokasi.office_lng);
  return { ...pos, jarak, diDalam: Math.round(jarak) <= lokasi.office_radius_meter };
}

const pesanLuar = (geo, lok) => `Di luar jangkauan. Jarak Anda saat ini: ${jarakTeks(geo.jarak)} dari batas maksimal ${lok.office_radius_meter} meter.`;

// ===================== WAJAH & LIVENESS =====================
let janjiUnduh = null, janjiModel = null;

/** Mengunduh model (sekitar 13 MB, lalu tersimpan di cache browser). */
function unduhModel() {
  janjiUnduh ??= (async () => {
    if (!window.faceapi) throw new Error('Pustaka pengenalan wajah gagal dimuat. Periksa koneksi internet, lalu tekan Sync.');
    let jam;
    const batas = new Promise((_, gagal) => { jam = setTimeout(() => gagal(new Error('Unduhan data pengenalan wajah terlalu lama. Pindah ke sinyal atau Wi-Fi yang lebih kuat, lalu coba lagi.')), CONFIG.MODEL_TIMEOUT_SEC * 1000); });
    const muat = Promise.all([siapkanPembacaKedip(), ...['tinyFaceDetector', 'faceLandmark68Net', 'faceRecognitionNet'].map((n) => faceapi.nets[n].loadFromUri(CONFIG.MODEL_URL))])
      .catch(() => { throw new Error('Data pengenalan wajah gagal diunduh. Periksa koneksi internet, lalu coba lagi.'); });
    try { await Promise.race([muat, batas]); } finally { clearTimeout(jam); }
  })().catch((e) => { janjiUnduh = null; throw e; });
  return janjiUnduh;
}

let pembacaKedip = null;

/** MediaPipe dipakai khusus untuk kedipan: jauh lebih peka terhadap mata terpejam daripada 68 titik face-api. */
async function siapkanPembacaKedip() {
  if (pembacaKedip) return;
  const { FaceLandmarker, FilesetResolver } = await import(CONFIG.MEDIAPIPE_URL + 'vision_bundle.mjs');
  const berkas = await FilesetResolver.forVisionTasks(CONFIG.MEDIAPIPE_URL + 'wasm');
  pembacaKedip = await FaceLandmarker.createFromOptions(berkas, {
    baseOptions: { modelAssetPath: CONFIG.BLINK_MODEL_URL, delegate: 'CPU' },
    canvas: document.createElement('canvas'),
    runningMode: 'VIDEO', numFaces: 2, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true
  });
}

/** Satu frame: { wajah: kotak-kotak wajah, u: { kedip 0-1, putar: matriks rotasi, bentuk: tinggi dibagi lebar wajah, lebar } } */
function bacaKedip(sumber) {
  const h = pembacaKedip.detectForVideo(sumber, performance.now());
  const w = sumber.videoWidth || sumber.width, t = sumber.videoHeight || sumber.height;
  const wajah = h.faceLandmarks.map((p) => {
    const x = p.map((q) => q.x * w), y = p.map((q) => q.y * t), kiri = Math.min(...x), atas = Math.min(...y);
    return { detection: { box: { x: kiri, y: atas, width: Math.max(...x) - kiri, height: Math.max(...y) - atas } } };
  });
  if (wajah.length !== 1) return { wajah };
  const nilai = (n) => h.faceBlendshapes[0].categories.find((c) => c.categoryName === n).score;
  const m = h.facialTransformationMatrixes[0].data;
  const putar = [0, 4, 8].flatMap((k) => { const v = [m[k], m[k + 1], m[k + 2]], n = Math.hypot(...v) || 1; return v.map((a) => a / n); });
  const px = (i) => ({ x: h.faceLandmarks[0][i].x * w, y: h.faceLandmarks[0][i].y * t });
  const bentuk = titik(px(10), px(152)) / (titik(px(234), px(454)) || 1); // Dahi-dagu dibagi pipi-pipi
  return { wajah, u: { bentuk, lebar: titik(px(234), px(454)), kedip: Math.min(nilai('eyeBlinkLeft'), nilai('eyeBlinkRight')), putar } };
}

/** Sudut (derajat) antara dua arah kepala. */
const bedaSudut = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a.reduce((t, x, i) => t + x * b[i], 0) - 1) / 2))) * 180 / Math.PI;

/**
 * Mengunduh model lalu menjalankannya sekali pada gambar kosong. Pemakaian pertama jauh lebih lambat karena GPU
 * harus disiapkan; dengan ini jeda itu tidak terjadi di tengah scan dan tidak memotong batas waktunya.
 */
function muatModel() {
  janjiModel ??= (async () => {
    await unduhModel();
    const kanvas = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); c.getContext('2d').fillRect(0, 0, w, h); return c; };
    const langkah = [
      () => deteksiWajah(kanvas(480, 640)),
      () => bacaKedip(kanvas(480, 640)),
      () => faceapi.nets.faceLandmark68Net.detectLandmarks(kanvas(150, 150)),
      () => faceapi.nets.faceRecognitionNet.computeFaceDescriptor(kanvas(150, 150))
    ];
    for (const jalan of langkah) {
      try { await jalan(); } catch { /* hanya pemanasan */ }
      await tunggu(30); // Beri kesempatan layar merespons
    }
  })().catch((e) => { janjiModel = null; throw e; });
  return janjiModel;
}

const opsiDeteksi = (ukuran) => new faceapi.TinyFaceDetectorOptions({ inputSize: ukuran, scoreThreshold: 0.5 });
const deteksiWajah = (sumber) => faceapi.detectAllFaces(sumber, opsiDeteksi(224));
const deteksiLengkap = (sumber, ukuran = 224) => faceapi.detectAllFaces(sumber, opsiDeteksi(ukuran)).withFaceLandmarks().withFaceDescriptors();
const deteksiCepat = (sumber) => deteksiWajah(sumber).withFaceLandmarks();
const jarakWajah = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));

const titik = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const tengah = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Posisi titik p di sepanjang garis a-b (0 = di a, 1 = di b). Tahan terhadap kemiringan kepala. */
const proyeksi = (p, a, b) => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (titik(a, b) ** 2 || 1);

/** Mengubah 68 landmark menjadi ukuran gerakan. Rasio dipakai agar jarak ke kamera tidak berpengaruh. */
function ukurWajah(p) {
  const ear = (i) => (titik(p[i + 1], p[i + 5]) + titik(p[i + 2], p[i + 4])) / (2 * titik(p[i], p[i + 3]) || 1);
  const mata = tengah(tengah(p[36], p[39]), tengah(p[42], p[45]));
  return {
    ear: (ear(36) + ear(42)) / 2,
    yaw: proyeksi(p[30], p[0], p[16]),   // Hidung antara rahang kiri dan kanan gambar
    pitch: proyeksi(p[30], mata, p[8]),  // Hidung antara garis mata dan dagu
    aspek: titik(mata, p[8]) / (titik(p[0], p[16]) || 1)
  };
}

const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const buatAcuan = (sampel) => Object.fromEntries(['ear', 'yaw', 'pitch', 'aspek'].map((k) => [k, median(sampel.map((s) => s[k]))]));

/** Foto yang dimiringkan tampak menyempit atau memipih (aspek berubah) atau landmark-nya kacau (ear melonjak). */
const wajar = (u, acuan) => u.aspek < acuan.aspek * 1.08 && u.aspek > acuan.aspek * 0.8 && u.ear < acuan.ear * 1.4;

/** Tiap tantangan: buat(acuan) menghasilkan fungsi yang menerima ukuran per frame dan mengembalikan true saat selesai. */
const TANTANGAN = {
  kedip: {
    nama: 'Kedip Mata', teks: 'Kedipkan mata 2 kali', petunjuk: 'Kepala tetap diam. Pejamkan kedua mata, lalu buka kembali.',
    /**
     * dasar = nilai kedip dan bentuk wajah saat mata terbuka. Foto yang dimiringkan juga menaikkan nilai kedip,
     * tetapi bentuk, ukuran, atau arah wajahnya ikut berubah, sedangkan pada kedipan asli semuanya tetap.
     */
    buat(dasar) {
      const tetap = (u) => Math.abs(u.bentuk / dasar.bentuk - 1) < CONFIG.BLINK_MAX_SHAPE 
        && Math.abs(u.lebar / terbuka.lebar - 1) < CONFIG.BLINK_MAX_SIZE && bedaSudut(u.putar, terbuka.putar) < CONFIG.BLINK_MAX_HEAD_DEG;
      let terbuka = null, tertutup = false, jumlah = 0, kedipDasar = dasar.kedip;
      return (u) => {
        // Jika mata sempat terpejam saat nilai dasar diambil, turunkan dasarnya begitu mata terlihat lebih terbuka.
        if (u.kedip < kedipDasar - 0.2) kedipDasar = u.kedip + 0.05;
        const naik = u.kedip - kedipDasar;
        if (naik < CONFIG.BLINK_RISE * 0.5) {
          if (tertutup && tetap(u)) jumlah++;
          tertutup = false;
          terbuka = u;
        } else if (terbuka && !tetap(u)) {
          tertutup = false;
          terbuka = null; // Kepala bergerak: tunggu mata terbuka lagi
        } else if (terbuka && naik > CONFIG.BLINK_RISE) tertutup = true;
        return jumlah;
      };
    }
  },
  angguk: {
    nama: 'Angguk Kepala', teks: 'Anggukkan kepala', petunjuk: 'Tundukkan kepala sejenak, lalu tegakkan kembali.',
    buat(acuan) {
      let turun = 0;
      return (u) => {
        const beda = Math.abs(u.pitch - acuan.pitch);
        if (turun < 3) { turun = wajar(u, acuan) && beda > CONFIG.NOD_THRESHOLD ? turun + 1 : 0; return false; }
        return beda < CONFIG.NOD_THRESHOLD * 0.5;
      };
    }
  },
  // Gambar kamera tidak dicerminkan: menengok ke kiri menggeser hidung ke kanan gambar.
  kiri: { nama: 'Tengok Kiri', teks: 'Tengok ke kiri', petunjuk: 'Putar kepala ke arah kiri Anda dan tahan sejenak.', buat: (a) => buatTengok(a, 1) },
  kanan: { nama: 'Tengok Kanan', teks: 'Tengok ke kanan', petunjuk: 'Putar kepala ke arah kanan Anda dan tahan sejenak.', buat: (a) => buatTengok(a, -1) }
};

function buatTengok(acuan, arah) {
  let n = 0;
  return (u) => {
    n = wajar(u, acuan) && (u.yaw - acuan.yaw) * arah > CONFIG.TURN_THRESHOLD ? n + 1 : 0;
    return n >= 3;
  };
}

/**
 * 1-2 tantangan acak dengan urutan acak. Kedip selalu disertakan karena tidak bisa ditiru foto,
 * sedangkan angguk dan tengok sesekali bisa terbaca dari foto yang digoyang.
 */
function pilihTantangan() {
  const acak = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  if (acak(2)) return ['kedip'];
  const gerakan = ['angguk', 'kiri', 'kanan'][acak(3)];
  return acak(2) ? ['kedip', gerakan] : [gerakan, 'kedip'];
}

async function bukaKamera(video) {
  // Kamera yang masih menyala dipakai lagi supaya gambar tidak berpindah atau berkedip saat mencoba ulang.
  if (video.srcObject?.getVideoTracks().some((t) => t.readyState === 'live')) { await video.play(); return video.srcObject; }
  matikanKamera(video);
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera tidak tersedia. Buka aplikasi lewat HTTPS dengan browser terbaru.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan izin kamera untuk situs ini di pengaturan browser.'
      : e.name === 'NotFoundError' ? 'Kamera tidak ditemukan di perangkat ini.' : 'Kamera tidak dapat dibuka. Tutup aplikasi lain yang memakai kamera.');
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}

function matikanKamera(video) {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

async function ambilSnapshot(video) {
  const skala = Math.min(1, CONFIG.SNAPSHOT_MAX_WIDTH / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * skala);
  c.height = Math.round(video.videoHeight * skala);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return fileKeBase64(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', CONFIG.SNAPSHOT_QUALITY)));
}

// ===================== ALUR SCAN =====================
let scan = null; // Sesi scan aktif: { batal, lepas }
class ScanBatal extends Error {}

const layar = {
  langkah: [],
  tahap(aktif) {
    isi($('#scan-steps'), this.langkah.map((t, i) => `<li class="flex items-center gap-1.5 border-t-2 pt-2 ${i <= aktif ? 'border-sun text-white' : 'border-white/20 text-white/70'}">
      ${i < aktif ? icon('check', '!h-4 !w-4 text-sun') : ''}${t}</li>`).join(''));
  },
  teks(teks, petunjuk = '') { $('#scan-text').textContent = teks; $('#scan-hint').textContent = petunjuk; },
  bar(persen) { $('#scan-bar').style.width = Math.max(0, Math.min(100, persen)) + '%'; },
  kotak(hasil, cocok) {
    const v = $('#scan-video'), c = $('#scan-canvas');
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.lineWidth = 4;
    g.strokeStyle = hasil.length === 1 && cocok ? '#F2B632' : '#ffffff';
    hasil.forEach(({ detection: { box } }) => g.strokeRect(box.x, box.y, box.width, box.height));
  }
};

const cekBatal = (s) => { if (s.batal) throw new ScanBatal(); };

function tungguTombol(s, label) {
  const b = $('#scan-retry');
  b.textContent = label;
  b.classList.remove('hidden');
  return new Promise((ok, gagal) => {
    b.onclick = () => { b.classList.add('hidden'); s.lepas = null; ok(); };
    s.lepas = () => gagal(new ScanBatal());
  });
}

const pesanJumlah = (n) => n === 0 ? ['Wajah belum terlihat', 'Posisikan wajah di tengah dan cari tempat yang terang.']
  : ['Terdeteksi lebih dari 1 wajah', 'Pastikan hanya Anda yang terlihat di kamera.'];

const lurus = (h) => Math.abs(ukurWajah(h.landmarks.positions).yaw - 0.5) <= 0.12;

/** Menunggu satu wajah menghadap kamera yang cocok dengan data terdaftar. */
async function cariWajahCocok(s, detik, judul) {
  const akhir = performance.now() + detik * 1000;
  let sebab = 'Wajah tidak terlihat jelas.';
  while (performance.now() < akhir) {
    // Pengenalan wajah (langkah terberat) hanya dijalankan saat ada tepat satu wajah yang menghadap lurus.
    let hasil = await deteksiCepat($('#scan-video'));
    cekBatal(s);
    if (hasil.length === 1 && lurus(hasil[0])) {
      hasil = await deteksiLengkap($('#scan-video'));
      cekBatal(s);
    }
    let cocok = false;
    if (hasil.length !== 1) {
      layar.teks(...pesanJumlah(hasil.length));
    } else {
      const d = hasil[0].descriptor;
      const jarak = s.acuanWajah && d ? jarakWajah([...d], s.acuanWajah) : 0; // Tanpa acuan: pendaftaran baru
      cocok = !!d && jarak <= CONFIG.FACE_MATCH_THRESHOLD;
      if (!d || !lurus(hasil[0])) { sebab = 'Wajah belum menghadap lurus ke kamera.'; layar.teks('Lihat lurus ke kamera', 'Pegang HP sejajar dengan wajah.'); cocok = false; }
      else if (!cocok) { sebab = s.pesanBeda; layar.teks('Wajah belum cocok', 'Lepas masker atau kacamata gelap, lalu lihat lurus ke kamera.'); }
      else layar.teks(judul);
    }
    layar.kotak(hasil, cocok);
    if (cocok) return hasil[0];
    await tunggu(60);
  }
  throw new Error(sebab);
}

/** Tantangan kedip. true jika dua kedipan terbaca, false jika waktu habis. */
async function tantanganKedip(s, nomor) {
  const video = $('#scan-video'), t = TANTANGAN.kedip;
  const baca = async () => {
    const h = bacaKedip(video);
    layar.kotak(h.wajah, true);
    await tunggu(15);
    cekBatal(s);
    return h;
  };
  layar.teks('Buka mata, lihat ke kamera', nomor + 'Tahan sebentar.');
  const sampel = [];
  const batas = performance.now() + 8000;
  while (sampel.length < 8) {
    if (performance.now() > batas) return false;
    const { u } = await baca();
    if (u) sampel.push(u);
  }
  const cek = t.buat({ kedip: median(sampel.map((u) => u.kedip)), bentuk: median(sampel.map((u) => u.bentuk)) });
  const durasi = CONFIG.LIVENESS_TIMEOUT_SEC * 1000, mulai = performance.now();
  let jumlah = 0;
  while (jumlah < 2) {
    const sisa = durasi - (performance.now() - mulai);
    if (sisa <= 0) return false;
    layar.bar(sisa / durasi * 100);
    const { wajah, u } = await baca();
    if (wajah.length > 1) layar.teks(...pesanJumlah(wajah.length));
    else layar.teks(jumlah ? 'Terbaca 1, kedip sekali lagi' : t.teks, nomor + t.petunjuk);
    if (u) jumlah = cek(u);
  }
  return true;
}

/** Menjalankan tantangan acak. Mengembalikan nama gerakan, atau null jika waktu habis. */
async function jalankanLiveness(s) {
  const video = $('#scan-video');
  layar.teks('Lihat lurus ke kamera', 'Tahan sebentar, jangan bergerak.');
  layar.bar(0);
  const sampel = [];
  const batasSampel = performance.now() + 10000;
  while (sampel.length < 6) {
    if (performance.now() > batasSampel) return null;
    const hasil = await deteksiCepat(video);
    cekBatal(s);
    layar.kotak(hasil, true);
    if (hasil.length === 1) {
      const u = ukurWajah(hasil[0].landmarks.positions);
      if (Math.abs(u.yaw - 0.5) < 0.12) sampel.push(u);
    }
    await tunggu(30);
  }
  const acuan = buatAcuan(sampel);
  const daftar = pilihTantangan();
  for (const [i, id] of daftar.entries()) {
    const t = TANTANGAN[id];
    const nomor = daftar.length > 1 ? `Tantangan ${i + 1} dari ${daftar.length}. ` : '';
    let selesai = id === 'kedip';
    if (selesai && !(await tantanganKedip(s, nomor))) return null;
    const cek = t.buat(acuan);
    const durasi = CONFIG.LIVENESS_TIMEOUT_SEC * 1000;
    const mulai = performance.now();
    while (!selesai) {
      const sisa = durasi - (performance.now() - mulai);
      if (sisa <= 0) return null;
      layar.bar(sisa / durasi * 100);
      const hasil = await deteksiCepat(video);
      cekBatal(s);
      layar.kotak(hasil, true);
      if (hasil.length > 1) layar.teks(...pesanJumlah(hasil.length));
      else {
        layar.teks(t.teks, nomor + t.petunjuk);
        if (hasil.length === 1) selesai = cek(ukurWajah(hasil[0].landmarks.positions));
      }
      await tunggu(15);
    }
    layar.teks('Gerakan diterima');
    await tunggu(500);
    cekBatal(s);
  }
  return daftar.map((id) => TANTANGAN[id].nama).join(' + ');
}

async function siapkanKamera(s) {
  const video = $('#scan-video');
  layar.teks('Menyiapkan kamera', 'Izinkan akses kamera jika diminta.');
  const model = unduhModel();
  model.catch(() => {}); // Kegagalannya ditangani di bawah, setelah kamera terbuka
  await bukaKamera(video);
  if (s.batal && !scan) matikanKamera(video);
  cekBatal(s);
  layar.teks('Mengunduh data pengenalan wajah', 'Sekitar 13 MB, hanya pada pemakaian pertama.');
  await model;
  cekBatal(s);
  layar.teks('Menyiapkan pengenalan wajah', 'Gambar bisa berhenti beberapa detik. Mohon tunggu.');
  await tunggu(50); // Pesan tampil dulu sebelum GPU bekerja
  await muatModel();
  await deteksiCepat(video);
  if (s.batal && !scan) matikanKamera(video);
  cekBatal(s);
  return video;
}

/** Mengulang tantangan sampai lolos atau dibatalkan. */
async function wajibLiveness(s) {
  if (!CONFIG.ENABLE_LIVENESS) return 'Tidak aktif';
  let metode;
  while (!(metode = await jalankanLiveness(s))) {
    layar.bar(0);
    layar.teks('Waktu habis', 'Gerakan belum terbaca. Tantangan berikutnya bisa berbeda.');
    await tungguTombol(s, 'Ulangi Tantangan');
  }
  return metode;
}

/** Pendaftaran wajah oleh pegawai: kamera langsung + liveness, tanpa unggah foto. */
async function prosesDaftar(s) {
  layar.langkah = ['Wajah', 'Gerakan', 'Simpan'];
  s.acuanWajah = null;
  s.pesanBeda = 'Wajah berubah di tengah pendaftaran. Ulangi dengan orang yang sama.';
  layar.tahap(0);
  layar.bar(0);
  const video = await siapkanKamera(s);
  s.acuanWajah = [...(await cariWajahCocok(s, 25, 'Wajah terbaca')).descriptor];
  layar.tahap(1);
  const metode = await wajibLiveness(s);
  layar.tahap(2);
  layar.bar(100);
  const sampel = [];
  while (sampel.length < 3) sampel.push((await cariWajahCocok(s, 15, 'Tahan, lihat lurus ke kamera')).descriptor);
  matikanKamera(video);
  layar.teks('Menyimpan wajah', 'Jangan tutup halaman ini.');
  s.mengirim = true;
  return api('daftarWajahSaya', { descriptor: rataRata(sampel), liveness_method: metode });
}

const rataRata = (sampel) => Array.from({ length: 128 }, (_, k) => sampel.reduce((t, d) => t + d[k], 0) / sampel.length);

async function prosesAbsen(s, aksi) {
  const lok = state.dash.lokasi;
  layar.langkah = ['Lokasi', 'Wajah', 'Gerakan'];
  s.acuanWajah = state.dash.face_descriptor;
  s.pesanBeda = 'Wajah tidak cocok dengan data terdaftar.';

  // Tahap 1: lokasi
  layar.tahap(0);
  layar.bar(0);
  layar.teks('Memeriksa lokasi Anda', 'Izinkan akses lokasi jika diminta.');
  let geo = null;
  try {
    geo = hitungGeo(await ambilPosisi(), lok);
  } catch (e) {
    if (lok.gps_enabled) throw e;
  }
  cekBatal(s);
  if (geo) { state.geo = geo; state.geoErr = ''; }
  if (lok.gps_enabled && !geo.diDalam) throw new Error(pesanLuar(geo, lok));

  // Tahap 2: satu wajah dan cocok
  layar.tahap(1);
  const video = await siapkanKamera(s);
  await cariWajahCocok(s, 25, 'Wajah cocok');

  // Tahap 3: liveness
  layar.tahap(2);
  const metode = await wajibLiveness(s);

  // Cocokkan sekali lagi agar orangnya tidak bisa ditukar setelah tantangan selesai.
  layar.bar(100);
  layar.teks('Lihat lurus ke kamera');
  const akhir = await cariWajahCocok(s, 15, 'Mengambil foto');
  const foto = await ambilSnapshot(video);
  matikanKamera(video);
  layar.tahap(3);
  layar.teks('Menyimpan absen', 'Jangan tutup halaman ini.');
  s.mengirim = true;
  return api('absen', {
    aksi, descriptor: [...akhir.descriptor], foto_base64: foto, liveness_method: metode, lat: geo?.lat, lng: geo?.lng
  });
}

/** Membuka layar scan dan menjalankan proses(s) sampai berhasil atau dibatalkan. */
async function mulaiScan(judulScan, proses, pesanSukses, pesanGagal) {
  if (scan) return;
  const s = scan = { batal: false, lepas: null, mengirim: false };
  $('#scan-title').textContent = judulScan;
  $('#scan-retry').classList.add('hidden');
  $('#scanner').classList.replace('hidden', 'flex');
  document.body.style.overflow = 'hidden';
  try {
    for (;;) {
      try {
        // Pembatalan langsung berlaku walau GPS atau model masih dimuat.
        const r = await Promise.race([proses(s), new Promise((_, gagal) => { s.hentikan = () => gagal(new ScanBatal()); })]);
        toast(pesanSukses(r));
        break;
      } catch (e) {
        if (e instanceof ScanBatal || s.batal || !state.sesi) break;
        s.mengirim = false;
        layar.bar(0);
        layar.teks(pesanGagal, e.message);
        await tungguTombol(s, 'Coba Lagi');
      }
    }
  } catch (e) {
    if (!(e instanceof ScanBatal)) throw e;
  } finally {
    matikanKamera($('#scan-video'));
    $('#scan-canvas').getContext('2d').clearRect(0, 0, 9999, 9999);
    $('#scanner').classList.replace('flex', 'hidden');
    document.body.style.overflow = '';
    scan = null;
    if (state.sesi) bukaTab('beranda');
  }
}

function batalScan() {
  if (!scan) return;
  if (scan.mengirim) return toast('Data sedang disimpan. Tunggu sebentar.', 'gagal');
  scan.batal = true;
  scan.lepas?.();
  scan.hentikan?.();
  matikanKamera($('#scan-video'));
  $('#scanner').classList.replace('flex', 'hidden');
}

// ===================== TAMPILAN: LOGIN & KERANGKA =====================
function tampilLogin() {
  unduhModel().catch(() => {}); // Diunduh selagi pengguna mengisi password
  isi($('#app'), `<main class="grid min-h-screen place-items-center p-5">
    <div class="w-full max-w-sm">
      <div class="mb-8 flex items-center gap-3">
        <span class="grid h-12 w-12 place-items-center rounded-xl bg-ink text-sun">${icon('scan-face', '!h-7 !w-7')}</span>
        <div><h1 class="text-2xl font-extrabold tracking-tight">Absensi Wajah</h1><p class="text-sm text-soft">Masuk untuk mencatat kehadiran</p></div>
      </div>
      <form data-form="login" class="panel space-y-4 p-6">
        <div><label class="label" for="username">NIP / Username</label><input class="field" id="username" name="username" autocomplete="username" autocapitalize="none" required></div>
        <div><label class="label" for="password">Password</label><input class="field" id="password" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn-main w-full">Masuk</button>
      </form>
      <p class="mt-6 text-center text-xs text-soft">IT FOURSKA. Dikembangkan oleh Deva Suryanta.</p>
    </div></main>`);
}

const MENU = {
  user: [['beranda', 'house', 'Beranda'], ['riwayat', 'calendar-days', 'Riwayat'], ['lupa', 'clock-alert', 'Lupa Absen'], ['izin', 'file-text', 'Izin']],
  admin: [['ringkasan', 'layout-dashboard', 'Ringkasan'], ['pegawai', 'users', 'Pegawai'], ['persetujuan', 'inbox', 'Persetujuan'], ['laporan', 'table', 'Laporan'],
    ['lokasi', 'map-pin', 'Lokasi Absen'], ['jadwal', 'clock', 'Jadwal Kerja'], ['libur', 'calendar-off', 'Hari Libur']]
};

function tampilKerangka() {
  const u = state.sesi.user;
  const tombolAkun = `<button data-act="sync" class="flex items-center gap-1.5 rounded-lg p-2 text-xs font-semibold hover:bg-white/10" title="Muat versi dan data terbaru">${icon('refresh-cw')}Sync</button>
    <button data-act="gantiPassword" class="rounded-lg p-2 hover:bg-white/10" aria-label="Ganti password" title="Ganti password">${icon('key-round')}</button>
    <button data-act="keluar" class="rounded-lg p-2 hover:bg-white/10" aria-label="Keluar" title="Keluar">${icon('log-out')}</button>`;
  const pindah = u.role === 'admin' ? `<button data-act="gantiMode" class="rounded-lg px-3 py-2 text-xs font-semibold hover:bg-white/10">${state.mode === 'admin' ? 'Mode Pegawai' : 'Mode Admin'}</button>` : '';
  if (state.mode === 'admin') {
    isi($('#app'), `<div class="lg:grid lg:min-h-screen lg:grid-cols-[15rem_1fr]">
      <aside class="bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div class="flex items-center gap-2 px-4 py-4 font-extrabold">${icon('scan-face', 'text-sun')} Absensi Wajah
          <span class="ml-auto flex items-center lg:hidden">${pindah}${tombolAkun}</span></div>
        <nav class="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-1 lg:flex-col" aria-label="Menu admin">${MENU.admin.map(([id, ik, t]) => `
          <button data-act="tab" data-id="${id}" class="flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium text-white/80 hover:bg-white/10 aria-[current=page]:bg-white/15 aria-[current=page]:text-white">${icon(ik)}${t}</button>`).join('')}</nav>
        <div class="hidden border-t border-white/15 p-3 lg:block"><p class="px-2 text-sm font-semibold">${esc(u.nama)}</p>
          <div class="mt-1 flex items-center">${pindah}<span class="ml-auto"></span>${tombolAkun}</div></div>
      </aside>
      <main id="isi" class="min-w-0 p-5 lg:p-8"></main></div>`);
  } else {
    isi($('#app'), `<div class="mx-auto max-w-md pb-28">
      <header class="flex items-center justify-between bg-ink px-5 pb-20 pt-5 text-white sm:rounded-b-2xl">
        <div class="min-w-0"><p class="truncate font-bold">${esc(u.nama)}</p><p class="truncate text-sm text-white/75">${esc(u.jabatan || u.nip_username)}</p></div>
        <div class="flex shrink-0 items-center">${pindah}${tombolAkun}</div></header>
      <main id="isi" class="-mt-14 space-y-4 px-4"></main></div>
      <nav class="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-white" aria-label="Menu utama" style="padding-bottom:env(safe-area-inset-bottom)">
        <div class="mx-auto grid max-w-md grid-cols-4">${MENU.user.map(([id, ik, t]) => `
          <button data-act="tab" data-id="${id}" class="flex flex-col items-center gap-1 py-3 text-xs font-medium text-soft aria-[current=page]:font-bold aria-[current=page]:text-pine">${icon(ik)}${t}</button>`).join('')}</div></nav>`);
  }
}

async function bukaTab(id) {
  state.tab = id;
  $$('[data-act="tab"]').forEach((b) => b.dataset.id === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const el = $('#isi');
  isi(el, `<div class="panel flex items-center justify-center gap-2 p-10 text-sm text-soft">${icon('loader-circle', 'animate-spin')} Memuat data</div>`);
  try {
    await HALAMAN[id](el);
  } catch (e) {
    if (state.tab !== id || !el.isConnected) return;
    isi(el, `<div class="panel p-6 text-center"><p class="text-sm">${esc(e.message)}</p><button class="btn-main mt-4" data-act="tab" data-id="${id}">Muat Ulang</button></div>`);
  }
}

/** Mengisi halaman hanya jika pengguna belum pindah tab selama data dimuat. */
function isiTab(id, el, html) {
  if (state.tab === id && el.isConnected) isi(el, html);
}

const judul = (teks, aksi = '') => `<div class="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 class="text-2xl font-extrabold tracking-tight">${teks}</h1><div class="flex flex-wrap gap-2">${aksi}</div></div>`;

function masukAplikasi() {
  const admin = state.sesi.user.role === 'admin';
  const asal = ambilAsalSync();
  state.mode = admin && asal?.mode !== 'user' ? 'admin' : 'user';
  tampilKerangka();
  bukaTab(MENU[state.mode].some(([id]) => id === asal?.tab) ? asal.tab : MENU[state.mode][0][0]);
  if (asal) toast('Sync selesai. Aplikasi dan data sudah versi terbaru.');
}

const KUNCI_SYNC = 'absensi_wajah_sync';

/** Halaman yang dibuka sebelum Sync, dibaca sekali setelah aplikasi dimuat ulang. */
function ambilAsalSync() {
  try {
    const asal = JSON.parse(sessionStorage.getItem(KUNCI_SYNC));
    sessionStorage.removeItem(KUNCI_SYNC);
    return asal;
  } catch { return null; }
}

/** Memperbarui cache browser dengan halaman dan skrip terbaru dari server, lalu memuat ulang aplikasi. */
async function sinkronkan() {
  const ambil = async (url) => {
    const res = await fetch(url, { cache: 'reload' });
    if (!res.ok) throw new Error();
    return res.text();
  };
  try {
    const halaman = new DOMParser().parseFromString(await ambil(location.href.split('#')[0]), 'text/html');
    await Promise.all($$('script[src^="js/"]', halaman).map((el) => ambil(el.getAttribute('src'))));
  } catch {
    throw new Error('Sync gagal. Periksa koneksi internet, lalu coba lagi.');
  }
  try { sessionStorage.setItem(KUNCI_SYNC, JSON.stringify({ mode: state.mode, tab: state.tab })); } catch { /* tetap dimuat ulang, kembali ke halaman awal */ }
  location.reload();
}

function keluar() {
  if (scan) { scan.mengirim = false; batalScan(); }
  simpanSesi(null);
  Object.assign(state, { dash: null, geo: null, geoErr: '', pegawai: [], laporan: [], cfg: null, tab: '' });
  if ($('#modal').open) tutupModal();
  tampilLogin();
}

// ===================== HALAMAN PEGAWAI =====================
const HALAMAN = {
  async beranda(el) {
    const d = await api('dashboard');
    state.dash = d;
    state.selisihJam = d.waktu.ms - Date.now();
    isiTab('beranda', el, htmlBeranda(d));
    detakJam();
    if (state.tab !== 'beranda') return;
    perbaruiGeo();
    muatModel().catch(() => {}); // Dimuat lebih awal supaya scan cepat; kegagalan ditangani saat scan.
  },

  async riwayat(el) {
    const bulan = state.bulan || (state.dash?.waktu.tanggal || hariIniLokal()).slice(0, 7);
    state.bulan = bulan;
    const data = await api('riwayat', { bulan });
    isiTab('riwayat', el, `<section class="panel p-5"><label class="label" for="bulan">Riwayat bulan</label><input type="month" id="bulan" class="field" value="${bulan}"></section>
      <section class="panel divide-y divide-line">${data.map((a) => `<div class="p-4">
        <div class="flex items-center justify-between gap-2"><p class="text-sm font-semibold">${tglPanjang(a.tanggal)}</p>${chip(a.status)}</div>
        <p class="mt-1 text-sm tabular-nums text-soft">Masuk ${esc(a.jam_masuk || '--:--')}, pulang ${esc(a.jam_pulang || '--:--')}${Number(a.menit_terlambat) > 0 ? `, terlambat ${esc(a.menit_terlambat)} menit` : ''}</p>
      </div>`).join('') || kosong('Belum ada absensi pada bulan ini.')}</section>`);
  },

  async lupa(el) {
    const { lupa } = await api('pengajuanSaya');
    isiTab('lupa', el, `<section class="panel p-5"><h1 class="text-lg font-bold">Ajukan lupa absen</h1>
      <form data-form="lupa" class="mt-4 space-y-4">
        <div><label class="label" for="l-tgl">Tanggal</label><input type="date" class="field" id="l-tgl" name="tanggal" max="${hariIniLokal()}" required></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="label" for="l-jenis">Jenis</label><select class="field" id="l-jenis" name="jenis"><option>Masuk</option><option>Pulang</option></select></div>
          <div><label class="label" for="l-jam">Jam sebenarnya</label><input type="time" class="field" id="l-jam" name="jam" required></div></div>
        <div><label class="label" for="l-alasan">Alasan</label><textarea class="field" id="l-alasan" name="alasan" rows="3" maxlength="500" required></textarea></div>
        <button class="btn-main w-full">Kirim Pengajuan</button></form></section>
      ${daftarStatus(lupa, (r) => `Absen ${esc(r.jenis.toLowerCase())}, ${tglPendek(r.tanggal)} pukul ${esc(r.jam_diajukan)}`)}`);
  },

  async izin(el) {
    const { izin } = await api('pengajuanSaya');
    isiTab('izin', el, `<section class="panel p-5"><h1 class="text-lg font-bold">Ajukan izin, sakit, atau cuti</h1>
      <form data-form="izin" class="mt-4 space-y-4">
        <div><label class="label" for="i-kat">Kategori</label><select class="field" id="i-kat" name="kategori"><option>Izin</option><option>Sakit</option><option>Cuti</option></select></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="label" for="i-mulai">Mulai</label><input type="date" class="field" id="i-mulai" name="tgl_mulai" required></div>
          <div><label class="label" for="i-selesai">Selesai</label><input type="date" class="field" id="i-selesai" name="tgl_selesai" required></div></div>
        <div><label class="label" for="i-alasan">Alasan</label><textarea class="field" id="i-alasan" name="alasan" rows="3" maxlength="500" required></textarea></div>
        <div><label class="label" for="i-file">Lampiran bukti (opsional)</label><input type="file" class="field" id="i-file" name="lampiran" accept="image/jpeg,image/png,application/pdf"><p class="mt-1 text-xs text-soft">JPG, PNG, atau PDF. Maksimal 2 MB.</p></div>
        <button class="btn-main w-full">Kirim Pengajuan</button></form></section>
      ${daftarStatus(izin, (r) => `${esc(r.kategori)}, ${tglPendek(r.tgl_mulai)}${r.tgl_selesai !== r.tgl_mulai ? ' s.d. ' + tglPendek(r.tgl_selesai) : ''}`)}`);
  }
};

const daftarStatus = (data, teks) => `<section class="panel"><h2 class="border-b border-line px-5 py-3 text-sm font-bold">Riwayat pengajuan</h2>
  <div class="divide-y divide-line">${data.map((r) => `<div class="px-5 py-4"><div class="flex items-start justify-between gap-2"><p class="text-sm font-semibold">${teks(r)}</p>${chip(r.status)}</div>
    <p class="mt-1 break-words text-sm text-soft">${esc(r.alasan)}</p>
    ${r.catatan_admin ? `<p class="mt-2 break-words rounded-md bg-mist px-3 py-2 text-sm">Catatan admin: ${esc(r.catatan_admin)}</p>` : ''}
    ${r.lampiran_url ? `<button class="btn-line btn-sm mt-2" data-act="lihatFile" data-url="${esc(r.lampiran_url)}">Lihat lampiran</button>` : ''}</div>`).join('') || kosong('Belum ada pengajuan.')}</div></section>`;

function htmlBeranda(d) {
  const a = d.absen;
  const status = a?.jam_pulang ? 'Sudah pulang' : a?.jam_masuk ? 'Sudah masuk' : d.tidak_hadir ? 'Tidak Hadir' : d.hari.kerja ? 'Belum absen' : 'Tidak ada jadwal';
  const slot = (label, jam) => `<div class="px-4 py-3"><p class="text-xs font-medium text-soft">${label}</p><p class="text-2xl font-extrabold tabular-nums ${jam ? '' : 'text-line'}">${esc(jam || '--:--')}</p></div>`;
  const r = d.rekap;
  const angka = (n, t) => `<div><p class="text-2xl font-extrabold tabular-nums">${n}</p><p class="text-xs text-soft">${t}</p></div>`;
  return `<section class="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      <div class="p-5"><div class="flex items-start justify-between gap-3"><p class="text-sm font-medium">${tglPanjang(d.waktu.tanggal)}</p>${chip(status)}</div>
        <p id="jam" class="mt-2 text-5xl font-extrabold tabular-nums tracking-tight" aria-label="Jam sekarang">--:--:--</p>
        <p class="mt-2 text-sm text-soft">${d.hari.kerja ? `Jadwal ${d.hari.mengajar ? 'mengajar ' : d.hari.kelompok ? esc(d.hari.kelompok) + ' ' : ''}${esc(d.hari.jam_masuk)} sampai ${esc(d.hari.jam_pulang)}, toleransi ${d.hari.toleransi_menit} menit. Absen masuk ditutup ${esc(d.hari.batas_akhir_masuk)}, absen pulang ditutup ${esc(d.hari.batas_akhir_pulang)}.`
          : d.hari.libur ? 'Libur: ' + esc(d.hari.libur) : d.hari.mengajar ? 'Tidak ada jadwal mengajar hari ini.' : 'Hari ini bukan hari kerja.'}</p></div>
      <div class="perforated h-2.5"></div>
      <div class="grid grid-cols-2 divide-x divide-line border-b border-line">${slot('Masuk', a?.jam_masuk)}${slot('Pulang', a?.jam_pulang)}</div>
      <div class="space-y-3 p-5">
        ${a && Number(a.menit_terlambat) > 0 ? `<p class="text-sm">Terlambat ${esc(a.menit_terlambat)} menit.</p>` : ''}
        ${d.pesan ? `<p class="rounded-lg bg-mist px-3 py-2 text-sm">${esc(d.pesan)}</p>` : ''}
        ${!d.face_descriptor ? `<p class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Wajah Anda belum terdaftar. Daftarkan dulu sebelum absen.</p>
          <button class="btn-main w-full !py-4 !text-base" data-act="daftarWajahSaya">${icon('scan-face')} Daftarkan Wajah</button>` : ''}
        ${d.aksi && d.face_descriptor ? `<button id="tombol-absen" class="btn-main w-full !py-4 !text-base" data-act="absen" disabled>${icon('scan-face')} Absen ${d.aksi}</button>` : ''}
      </div></section>
    <section class="panel p-5"><div class="flex items-center justify-between gap-3"><h2 class="font-bold">${esc(d.lokasi.office_name)}</h2>
      <button class="btn-line btn-sm" data-act="cekLokasi">${icon('locate-fixed', '!h-4 !w-4')} Perbarui</button></div><div id="geo" class="mt-3" aria-live="polite"></div></section>
    ${d.jadwal_mengajar ? `<section class="panel p-5"><h2 class="font-bold">Jadwal mengajar ${namaBulan(d.waktu.tanggal.slice(0, 7))}</h2><ul class="mt-3 space-y-1.5 text-sm">
      ${hariMengajar(d.jadwal_mengajar).map((i) => `<li class="flex justify-between gap-3"><span>${HARI[i]}</span><span class="tabular-nums text-soft">${esc(d.jadwal_mengajar[i].masuk)} sampai ${esc(d.jadwal_mengajar[i].pulang)}</span></li>`).join('')}</ul></section>` : ''}
    <section class="panel p-5"><h2 class="font-bold">Rekap bulan ini</h2><div class="mt-3 grid grid-cols-4 gap-2">
      ${angka(r.hadir, 'Hadir')}${angka(r.terlambat, 'Terlambat')}${angka(r.izin, 'Izin')}${angka(r.tidak_hadir, 'Tidak hadir')}</div>
      ${r.menit_terlambat ? `<p class="mt-3 text-sm text-soft">Total terlambat ${r.menit_terlambat} menit.</p>` : ''}</section>`;
}

function detakJam() {
  const el = $('#jam');
  if (!el || !state.dash) return;
  el.textContent = new Date(Date.now() + state.selisihJam).toLocaleTimeString('en-GB', { timeZone: state.dash.timezone });
}
setInterval(detakJam, 1000);

async function perbaruiGeo() {
  const d = state.dash;
  tampilGeo(true);
  try {
    state.geo = hitungGeo(await ambilPosisi(), d.lokasi);
    state.geoErr = '';
  } catch (e) {
    state.geo = null;
    state.geoErr = e.message;
  }
  tampilGeo(false);
}

function tampilGeo(memuat) {
  const el = $('#geo');
  if (!el) return;
  const { geo, geoErr, dash: { lokasi: lok, face_descriptor: wajah } } = state;
  const b = $('#tombol-absen');
  if (b) b.disabled = !wajah || (lok.gps_enabled && (memuat || !geo?.diDalam));
  if (memuat) return isi(el, '<p class="text-sm text-soft">Mencari lokasi Anda</p>');
  if (!geo) return isi(el, `<p class="text-sm ${lok.gps_enabled ? 'text-red-700' : 'text-soft'}">${esc(geoErr)}</p>`);
  const persen = Math.min(100, geo.jarak / (lok.office_radius_meter * 2) * 100);
  isi(el, `<p class="text-sm font-semibold ${geo.diDalam || !lok.gps_enabled ? 'text-pine' : 'text-red-700'}">${geo.diDalam ? `Di dalam area absen, ${jarakTeks(geo.jarak)} dari titik kantor.`
    : lok.gps_enabled ? esc(pesanLuar(geo, lok)) : `${jarakTeks(geo.jarak)} dari titik kantor. Validasi lokasi tidak aktif.`}</p>
    <div class="relative mt-3 h-2 rounded-full bg-mist"><div class="h-full w-1/2 rounded-l-full bg-pine/25"></div><span class="absolute -top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white ${geo.diDalam ? 'bg-pine' : 'bg-red-700'}" style="left:${Math.max(3, Math.min(97, persen))}%"></span></div>
    <p class="mt-2 text-xs text-soft">Radius ${lok.office_radius_meter} meter. Akurasi GPS sekitar ${geo.akurasi} meter.</p>`);
}

// ===================== HALAMAN ADMIN =====================
Object.assign(HALAMAN, {
  async ringkasan(el) {
    const d = await api('ringkasan');
    const kotak = (n, t) => `<div class="px-5 py-4"><p class="text-3xl font-extrabold tabular-nums">${n}</p><p class="text-sm text-soft">${t}</p></div>`;
    const daftarNama = (t, nama, teksKosong) => `<section class="panel"><h2 class="border-b border-line px-5 py-3 font-bold">${t}</h2>${nama.length ? `<ul class="max-h-96 overflow-y-auto px-5 py-3 text-sm">${nama.map((n) => `<li class="py-1.5">${esc(n)}</li>`).join('')}</ul>` : kosong(teksKosong)}</section>`;
    const totalPending = d.pending.lupa + d.pending.izin;
    isiTab('ringkasan', el, judul(tglPanjang(d.tanggal)) + `
      ${!d.hari.kerja ? `<p class="panel mb-4 px-5 py-3 text-sm">${d.hari.libur ? 'Libur: ' + esc(d.hari.libur) : 'Hari ini bukan hari kerja umum.'}</p>` : ''}
      <section class="panel grid grid-cols-2 md:grid-cols-5 md:divide-x md:divide-line">${kotak(`${d.hadir}<span class="text-lg text-soft">/${d.pegawai}</span>`, 'Pegawai hadir')}${kotak(d.terlambat, 'Terlambat')}${kotak(d.izin, 'Izin, sakit, cuti')}${kotak(d.belum.length, 'Belum absen')}${kotak(d.tidak_hadir.length, 'Tidak hadir')}</section>
      ${d.tanpa_jadwal && !d.hari.libur ? `<p class="mt-3 text-sm text-soft">${d.tanpa_jadwal} pegawai tidak memiliki jadwal hari ini.</p>` : ''}
      ${d.jadwal_belum?.pegawai || d.jadwal_belum?.umum ? `<div class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-5 py-4 text-sm text-amber-900"><p>Jadwal ${namaBulan(d.jadwal_belum.bulan)} belum lengkap${d.jadwal_belum.pegawai ? `: ${d.jadwal_belum.pegawai} pegawai belum diatur` : ''}. Sementara memakai jadwal sebelumnya.</p>
        <button class="btn-main btn-sm" data-act="bukaJadwal" data-bulan="${d.jadwal_belum.bulan}">Atur Jadwal</button></div>` : ''}
      ${totalPending || d.tanpa_wajah ? `<div class="mt-4 flex flex-wrap gap-2">
        ${totalPending ? `<button class="btn-main" data-act="tab" data-id="persetujuan">${totalPending} pengajuan menunggu persetujuan</button>` : ''}
        ${d.tanpa_wajah ? `<button class="btn-line" data-act="tab" data-id="pegawai">${d.tanpa_wajah} pegawai belum mendaftarkan wajah</button>` : ''}</div>` : ''}
      <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_18rem]">
        <section class="panel min-w-0 overflow-x-auto"><h2 class="border-b border-line px-5 py-3 font-bold">Absensi hari ini</h2>${d.absensi.length ? `<table class="tbl"><thead><tr><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th></tr></thead><tbody>
          ${d.absensi.map((a) => `<tr><td class="font-semibold">${esc(a.nama)}</td><td class="tabular-nums">${esc(a.jam_masuk || '-')}</td><td class="tabular-nums">${esc(a.jam_pulang || '-')}</td><td>${chip(a.status)}</td></tr>`).join('')}</tbody></table>` : kosong('Belum ada yang absen hari ini.')}</section>
        <div class="space-y-6 self-start">${daftarNama('Belum absen', d.belum, 'Tidak ada yang ditunggu.')}${daftarNama('Tidak hadir', d.tidak_hadir, 'Tidak ada.')}</div>
      </div>`);
  },

  async pegawai(el) {
    state.pegawai = await api('daftarPegawai');
    isiTab('pegawai', el, judul('Pegawai', `<button class="btn-main" data-act="formPegawai">${icon('user-plus')} Tambah Pegawai</button>`) + `
      <input type="search" id="cari-pegawai" class="field mb-4 max-w-sm" placeholder="Cari nama, NIP, atau jabatan" aria-label="Cari pegawai">
      <section class="panel overflow-x-auto"><table class="tbl"><thead><tr><th>Nama</th><th>NIP / Username</th><th>Jabatan</th><th>Role</th><th>Jadwal</th><th>Wajah</th><th>Status</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody id="baris-pegawai">
      ${state.pegawai.map((p) => `<tr data-cari="${esc((p.nama + ' ' + p.nip_username + ' ' + p.jabatan).toLowerCase())}"><td class="font-semibold">${esc(p.nama)}</td><td>${esc(p.nip_username)}</td><td>${esc(p.jabatan || '-')}</td><td>${p.role === 'admin' ? 'Admin' : 'Pegawai'}</td><td>${p.jadwal?.hari ? 'Mengajar: ' + hariMengajar(p.jadwal.hari).map((i) => HARI[i].slice(0, 3)).join(', ') : esc(p.jadwal?.kelompok_nama || 'Tetap')}</td>
        <td><span class="chip ${p.punya_wajah ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}">${p.punya_wajah ? 'Terdaftar' : 'Belum'}</span></td>
        <td>${p.is_active ? 'Aktif' : '<span class="text-red-700">Nonaktif</span>'}</td>
        <td><div class="flex justify-end gap-2"><button class="btn-line btn-sm" data-act="${p.punya_wajah ? 'resetWajah' : 'daftarWajah'}" data-id="${esc(p.id)}">${p.punya_wajah ? 'Reset Wajah' : 'Daftar Wajah'}</button>
          <button class="btn-line btn-sm" data-act="formPegawai" data-id="${esc(p.id)}">Edit</button>
          <button class="${p.is_active ? 'btn-bad' : 'btn-line'} btn-sm" data-act="statusPegawai" data-id="${esc(p.id)}">${p.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button></div></td></tr>`).join('')}
      </tbody></table></section>`);
  },

  async persetujuan(el) {
    const d = await api('daftarPengajuan');
    const kartu = (r, tipe, rincian) => `<article class="p-5" data-pengajuan="${esc(r.id)}"><div class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 flex-1"><p class="font-bold">${esc(r.nama)}</p><p class="mt-0.5 text-sm">${rincian}</p><p class="mt-2 break-words text-sm text-soft">${esc(r.alasan)}</p>
        ${r.lampiran_url ? `<div class="mt-3 flex flex-wrap items-center gap-3"><button class="btn-line btn-sm" data-act="lihatFile" data-url="${esc(r.lampiran_url)}">Pratinjau lampiran</button><a class="text-xs font-semibold text-pine underline" href="${esc(r.lampiran_url)}" target="_blank" rel="noopener">Buka di Google Drive</a></div>` : ''}
        <p class="mt-2 text-xs text-soft">Diajukan ${esc(r.created_at)}</p></div>
      <div class="w-full space-y-2 sm:w-64"><input class="field" placeholder="Catatan admin (opsional)" aria-label="Catatan admin" maxlength="300">
        <div class="grid grid-cols-2 gap-2"><button class="btn-bad" data-act="putuskan" data-tipe="${tipe}" data-id="${esc(r.id)}" data-status="Ditolak">Tolak</button><button class="btn-main" data-act="putuskan" data-tipe="${tipe}" data-id="${esc(r.id)}" data-status="Disetujui">Setujui</button></div></div></div></article>`;
    const blok = (t, html, n) => `<section class="panel mb-6"><h2 class="border-b border-line px-5 py-3 font-bold">${t} (${n})</h2><div class="divide-y divide-line">${html || kosong('Tidak ada pengajuan yang menunggu.')}</div></section>`;
    isiTab('persetujuan', el, judul('Pusat Persetujuan')
      + blok('Lupa absen', d.lupa.map((r) => kartu(r, 'lupa', `Absen ${esc(r.jenis.toLowerCase())}, ${tglPanjang(r.tanggal)} pukul ${esc(r.jam_diajukan)}`)).join(''), d.lupa.length)
      + blok('Izin, sakit, dan cuti', d.izin.map((r) => kartu(r, 'izin', `${esc(r.kategori)}, ${tglPendek(r.tgl_mulai)} s.d. ${tglPendek(r.tgl_selesai)}`)).join(''), d.izin.length));
  },

  async laporan(el) {
    state.pegawai = await api('daftarPegawai');
    const hari = hariIniLokal();
    isiTab('laporan', el, judul('Laporan Absensi', `<button class="btn-line" data-act="eksporCsv">${icon('download')} Ekspor CSV</button>`) + `
      <form data-form="laporan" class="panel mb-5 grid items-end gap-4 p-5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_1fr_auto]">
        <div><label class="label" for="r-dari">Dari</label><input type="date" class="field" id="r-dari" name="dari" value="${hari.slice(0, 8)}01" required></div>
        <div><label class="label" for="r-sampai">Sampai</label><input type="date" class="field" id="r-sampai" name="sampai" value="${hari}" required></div>
        <div><label class="label" for="r-user">Pegawai</label><select class="field" id="r-user" name="user_id"><option value="">Semua pegawai</option>${state.pegawai.map((p) => `<option value="${esc(p.id)}">${esc(p.nama)}</option>`).join('')}</select></div>
        <div><label class="label" for="r-status">Status</label><select class="field" id="r-status" name="status"><option value="">Semua status</option>${['Tepat Waktu', 'Terlambat', 'Pulang Cepat', 'Lupa Absen', 'Di Luar Jadwal', 'Tidak Hadir', 'Izin', 'Sakit', 'Cuti'].map((s) => `<option>${s}</option>`).join('')}</select></div>
        <button class="btn-main">Tampilkan</button></form>
      <section id="hasil-laporan" class="panel overflow-x-auto"></section>`);
    if (state.tab === 'laporan') await FORM.laporan(Object.fromEntries(new FormData($('[data-form="laporan"]'))));
  },

  async lokasi(el) {
    const { lokasi: l } = await api('konfigurasi');
    isiTab('lokasi', el, judul('Lokasi Absen') + `<form data-form="lokasi" class="panel max-w-2xl space-y-5 p-6">
      <div><label class="label" for="o-nama">Nama lokasi</label><input class="field" id="o-nama" name="office_name" value="${esc(l.office_name)}" maxlength="100" required></div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div><label class="label" for="o-lat">Latitude</label><input class="field" id="o-lat" name="office_lat" type="number" step="any" min="-90" max="90" value="${esc(l.office_lat)}" required></div>
        <div><label class="label" for="o-lng">Longitude</label><input class="field" id="o-lng" name="office_lng" type="number" step="any" min="-180" max="180" value="${esc(l.office_lng)}" required></div></div>
      <div class="flex flex-wrap items-center gap-3"><button type="button" class="btn-line" data-act="lokasiSaya">${icon('locate-fixed')} Gunakan Lokasi Saya Saat Ini</button>
        <a id="tautan-peta" class="text-sm font-semibold text-pine underline" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${esc(l.office_lat)},${esc(l.office_lng)}">Lihat di Google Maps</a></div>
      <p id="info-akurasi" class="text-sm text-soft">Untuk hasil terbaik, ambil lokasi dari HP di titik kantor. GPS laptop sering kurang akurat.</p>
      <div class="max-w-xs"><label class="label" for="o-rad">Radius maksimal (meter)</label><input class="field" id="o-rad" name="office_radius_meter" type="number" min="5" max="100000" value="${esc(l.office_radius_meter)}" required></div>
      <label class="flex items-start gap-3 text-sm"><input type="checkbox" name="gps_enabled" class="mt-0.5 h-5 w-5 accent-pine" ${l.gps_enabled ? 'checked' : ''}><span><b>Aktifkan validasi GPS</b><br>Pegawai hanya bisa absen di dalam radius.</span></label>
      <button class="btn-main">Simpan Lokasi</button></form>`);
  },

  async jadwal(el) {
    state.bulanJadwal ??= hariIniLokal().slice(0, 7);
    state.jadwalBulan = await api('jadwalBulan', { bulan: state.bulanJadwal });
    if (state.tab === 'jadwal') this.gambarJadwal(el);
  },
  /** Menggambar ulang dari data yang sudah dimuat, misalnya saat pindah kelompok. */
  gambarJadwal(el) {
    const d = state.jadwalBulan;
    if (state.kelompok !== 'baru' && !d.kelompok.some((k) => k.id === state.kelompok)) state.kelompok = 'UMUM';
    const baru = state.kelompok === 'baru' && !d.terkunci;
    const pilih = baru ? { id: 'baru', nama: '', hari: d.kelompok[0].hari } : d.kelompok.find((k) => k.id === state.kelompok) || d.kelompok[0];
    const nama = namaBulan(d.bulan), kunci = d.terkunci ? 'disabled' : '';
    const status = (asal) => asal === d.bulan ? '<span class="chip bg-emerald-100 text-emerald-800">Sudah diatur</span>'
      : `<span class="chip bg-amber-100 text-amber-900">${d.terkunci ? 'Memakai' : 'Belum, memakai'} ${asal ? namaBulan(asal) : 'jadwal awal'}</span>`;
    const belum = d.pegawai.filter((p) => p.asal !== d.bulan).length + d.kelompok.filter((k) => k.asal !== d.bulan).length;
    const urut = URUT_HARI.map((i) => pilih.hari.find((j) => Number(j.hari_index) === i));
    isiTab('jadwal', el, judul('Jadwal Kerja', `<button class="btn-line !px-3" data-act="geserJadwal" data-n="-1" aria-label="Bulan sebelumnya">${icon('chevron-left')}</button>
        <input type="month" id="bulan-jadwal" class="field !w-44" aria-label="Bulan jadwal" value="${d.bulan}">
        <button class="btn-line !px-3" data-act="geserJadwal" data-n="1" aria-label="Bulan berikutnya">${icon('chevron-right')}</button>`) + `
      ${d.terkunci ? `<p class="panel mb-5 px-5 py-4 text-sm">Jadwal ${nama} sudah lewat dan dikunci supaya laporannya tidak berubah.</p>`
        : belum ? `<div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-5 py-4 text-sm text-amber-900"><p class="max-w-2xl">Jadwal ${nama} belum lengkap. Yang belum diatur sementara memakai jadwal sebelumnya, jadi absen tetap berjalan.</p>
          <button class="btn-main btn-sm" data-act="salinJadwal">Tetapkan Jadwal Sebelumnya</button></div>` : ''}
      <section class="panel mb-6"><div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 class="font-bold">Penugasan pegawai dan guru, ${nama}</h2>
        ${d.terkunci ? '' : '<button class="btn-line btn-sm" id="atur-dipilih" data-act="aturJadwal" disabled>Atur yang Dipilih</button>'}</div>
        ${d.pegawai.length ? `<div class="overflow-x-auto"><table class="tbl"><thead><tr>${d.terkunci ? '' : '<th><input type="checkbox" id="pilih-semua" class="h-5 w-5 accent-pine" aria-label="Pilih semua pegawai"></th>'}<th>Nama</th><th>Jadwal</th><th>Status</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>
        ${d.pegawai.map((p) => `<tr>${d.terkunci ? '' : `<td><input type="checkbox" class="h-5 w-5 accent-pine" data-pilih="${esc(p.id)}" aria-label="Pilih ${esc(p.nama)}"></td>`}<td><p class="font-semibold">${esc(p.nama)}</p><p class="text-xs text-soft">${esc(p.jabatan || '')}</p></td>
          <td class="min-w-[14rem]">${p.hari ? hariMengajar(p.hari).map((i) => `<span class="mr-3 inline-block whitespace-nowrap tabular-nums">${HARI[i].slice(0, 3)} ${esc(p.hari[i].masuk)}-${esc(p.hari[i].pulang)}</span>`).join('') : esc(p.kelompok_nama)}</td><td>${status(p.asal)}</td>
          <td class="text-right">${d.terkunci ? '' : `<button class="btn-line btn-sm" data-act="aturJadwal" data-id="${esc(p.id)}">Atur</button>`}</td></tr>`).join('')}</tbody></table></div>` : kosong('Belum ada pegawai aktif.')}</section>
      <form data-form="jadwal" class="panel"><div class="border-b border-line px-5 py-4"><h2 class="font-bold">Kelompok jadwal, ${nama}</h2>
        <div class="mt-3 flex flex-wrap gap-2">${d.kelompok.map((k) => `<button type="button" class="${k === pilih ? 'btn-main' : 'btn-line'} btn-sm" data-act="pilihKelompok" data-id="${esc(k.id)}" aria-pressed="${k === pilih}">${esc(k.nama)} (${d.pegawai.filter((p) => p.kelompok === k.id).length})</button>`).join('')}
          ${d.terkunci ? '' : `<button type="button" class="${baru ? 'btn-main' : 'btn-line'} btn-sm" data-act="pilihKelompok" data-id="baru" aria-pressed="${baru}">${icon('plus')}Tambah Kelompok</button>`}</div></div>
      <fieldset class="min-w-0" ${kunci}><div class="flex flex-wrap items-end gap-x-6 gap-y-3 px-5 py-4"><div class="w-full max-w-xs"><label class="label" for="k-nama">Nama kelompok</label><input class="field" id="k-nama" name="nama" maxlength="40" required placeholder="Contoh: TU, CS, Satpam" value="${esc(pilih.nama)}"></div>
        <label class="flex items-center gap-2 py-2.5 text-sm"><input type="checkbox" class="h-5 w-5 accent-pine" id="k-libur" ${pilih.masuk_libur ? 'checked' : ''}>Tetap masuk di Hari Libur</label><span class="py-2.5">${baru ? '' : status(pilih.asal)}</span></div>
      <div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Hari</th><th>Hari kerja</th><th>Jam masuk</th><th>Toleransi (menit)</th><th>Batas akhir masuk</th><th>Jam pulang</th><th>Batas akhir pulang</th></tr></thead><tbody>
      ${urut.map((j) => {
        const jam = (k, t) => `<td><input type="time" class="field w-32" data-k="${k}" aria-label="${t} ${esc(j.nama_hari)}" value="${esc(j[k])}" required></td>`;
        return `<tr data-hari="${esc(j.hari_index)}"><td class="font-semibold">${esc(j.nama_hari)}</td>
        <td><input type="checkbox" class="h-5 w-5 accent-pine" data-k="is_hari_kerja" aria-label="${esc(j.nama_hari)} hari kerja" ${j.is_hari_kerja ? 'checked' : ''}></td>${jam('jam_masuk', 'Jam masuk')}
        <td><input type="number" class="field w-24" data-k="toleransi_menit" aria-label="Toleransi ${esc(j.nama_hari)}" min="0" max="240" value="${esc(j.toleransi_menit)}" required></td>${jam('batas_akhir_masuk', 'Batas akhir masuk')}${jam('jam_pulang', 'Jam pulang')}${jam('batas_akhir_pulang', 'Batas akhir pulang')}</tr>`;
      }).join('')}
      </tbody></table></div><div class="space-y-4 border-t border-line p-4"><p class="max-w-3xl text-sm text-soft">Berlaku untuk pegawai yang ditugaskan ke kelompok ini. Lewat jam masuk + toleransi tercatat Terlambat, lewat batas akhir masuk tanpa absen tercatat Tidak Hadir.</p>${d.terkunci ? '' : `<div class="flex flex-wrap gap-2"><button class="btn-main">Simpan Kelompok</button>${baru || pilih.id === 'UMUM' ? '' : `<button type="button" class="btn-line" data-act="hapusKelompok">Hapus Kelompok</button>`}</div>`}</div></fieldset></form>`);
  },

  async libur(el) {
    state.cfg = await api('konfigurasi');
    isiTab('libur', el, judul('Hari Libur', `<button class="btn-main" data-act="formLibur">${icon('plus')} Tambah Hari Libur</button>`) + `
      <section class="panel overflow-x-auto">${state.cfg.libur.length ? `<table class="tbl"><thead><tr><th>Tanggal</th><th>Nama libur</th><th>Keterangan</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>
      ${state.cfg.libur.map((l) => `<tr><td class="whitespace-nowrap">${tglPanjang(l.tanggal)}</td><td class="font-semibold">${esc(l.nama_libur)}</td><td>${esc(l.keterangan || '-')}</td>
        <td><div class="flex justify-end gap-2"><button class="btn-line btn-sm" data-act="formLibur" data-id="${esc(l.id)}">Edit</button><button class="btn-bad btn-sm" data-act="hapusLibur" data-id="${esc(l.id)}">Hapus</button></div></td></tr>`).join('')}</tbody></table>`
        : kosong('Belum ada hari libur. Tambahkan libur nasional atau libur khusus kantor.')}</section>`);
  }
});

function tampilLaporan() {
  const data = state.laporan;
  const foto = (url, t) => url ? `<button class="btn-line btn-sm" data-act="lihatFile" data-url="${esc(url)}">${t}</button>` : '';
  isi($('#hasil-laporan'), data.length ? `<table class="tbl"><thead><tr><th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Terlambat</th><th>Sumber</th><th>Liveness</th><th>Jarak</th><th>Bukti foto</th></tr></thead><tbody>
    ${data.map((a) => `<tr><td class="whitespace-nowrap">${tglPendek(a.tanggal)}</td><td class="font-semibold">${esc(a.nama)}</td><td class="tabular-nums">${esc(a.jam_masuk || '-')}</td><td class="tabular-nums">${esc(a.jam_pulang || '-')}</td>
      <td>${chip(a.status)}</td><td class="whitespace-nowrap tabular-nums">${Number(a.menit_terlambat) > 0 ? esc(a.menit_terlambat) + ' menit' : '-'}</td><td class="whitespace-nowrap">${{ scan: 'Scan wajah', lupa_absen: 'Lupa absen', izin: 'Pengajuan', sistem: 'Otomatis' }[a.sumber] || esc(a.sumber)}</td>
      <td class="min-w-[12rem] text-xs">${esc(a.liveness_method || '-')}</td><td class="whitespace-nowrap tabular-nums">${a.jarak_meter !== '' ? esc(a.jarak_meter) + ' m' : '-'}</td>
      <td><div class="flex gap-2">${foto(a.foto_masuk_url, 'Masuk')}${foto(a.foto_pulang_url, 'Pulang') || (a.foto_masuk_url ? '' : '-')}</div></td></tr>`).join('')}</tbody></table>`
    : kosong('Tidak ada data untuk filter ini.'));
}

/** Nilai yang diawali = + - @ diberi tanda petik agar tidak dijalankan sebagai rumus oleh Excel. */
function selCsv(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function buatCsv(data) {
  const kolom = [['tanggal', 'Tanggal'], ['nama', 'Nama'], ['jam_masuk', 'Jam Masuk'], ['jam_pulang', 'Jam Pulang'], ['status', 'Status'], ['menit_terlambat', 'Menit Terlambat'],
    ['sumber', 'Sumber'], ['liveness_method', 'Liveness'], ['lat_absen', 'Latitude'], ['lng_absen', 'Longitude'], ['jarak_meter', 'Jarak (meter)'], ['foto_masuk_url', 'Foto Masuk'], ['foto_pulang_url', 'Foto Pulang']];
  return '\ufeff' + [kolom.map((k) => k[1]), ...data.map((a) => kolom.map((k) => a[k[0]]))].map((b) => b.map(selCsv).join(CONFIG.CSV_DELIMITER)).join('\r\n');
}

// ===================== REGISTRASI WAJAH =====================
let wajahBaru = null;

function modalWajah(p) {
  wajahBaru = null;
  bukaModal('Daftar wajah: ' + p.nama, `
    <div class="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink"><video id="reg-video" class="mirror hidden h-full w-full object-cover" autoplay playsinline muted></video><canvas id="reg-canvas" class="hidden h-full w-full object-contain"></canvas>
      <p id="reg-kosong" class="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">Pilih kamera atau unggah foto. Gunakan foto terang, menghadap depan, tanpa masker.</p></div>
    <p id="reg-info" class="mt-3 min-h-[1.25rem] text-sm" aria-live="polite"></p>
    <div class="mt-3 grid grid-cols-2 gap-2"><button type="button" class="btn-line" data-act="regKamera">${icon('camera')} Buka Kamera</button>
      <label class="btn-line cursor-pointer focus-within:border-pine">${icon('upload')} Unggah Foto<input type="file" id="reg-file" accept="image/jpeg,image/png,image/webp" class="sr-only"></label></div>
    <button type="button" id="reg-simpan" class="btn-main mt-3 w-full" data-act="regSimpan" data-id="${esc(p.id)}" disabled>Simpan Wajah</button>`);
}

/** Beberapa sampel dirata-ratakan agar descriptor kamera lebih stabil. */
async function ekstrakWajah(sumber, jumlah) {
  const kumpulan = [];
  for (let i = 0; i < jumlah * 3 && kumpulan.length < jumlah; i++) {
    const hasil = await deteksiLengkap(sumber, 416);
    if (hasil.length > 1) throw new Error('Terdeteksi lebih dari 1 wajah. Gunakan foto satu orang saja.');
    if (hasil.length === 1) kumpulan.push(hasil[0]);
    else if (jumlah === 1) break;
  }
  if (kumpulan.length < jumlah) throw new Error('Wajah tidak terdeteksi. Coba dengan cahaya lebih terang dan posisi lebih dekat.');
  if (Math.abs(ukurWajah(kumpulan[0].landmarks.positions).yaw - 0.5) > 0.12) throw new Error('Wajah harus menghadap lurus ke depan.');
  return rataRata(kumpulan.map((h) => h.descriptor));
}

function gambarReg(sumber, w, h) {
  const c = $('#reg-canvas');
  const skala = Math.min(1, 1024 / Math.max(w, h));
  c.width = Math.round(w * skala);
  c.height = Math.round(h * skala);
  c.getContext('2d').drawImage(sumber, 0, 0, c.width, c.height);
  c.classList.remove('hidden');
  $('#reg-video').classList.add('hidden');
  $('#reg-kosong').classList.add('hidden');
  return c;
}

async function prosesReg(fn) {
  const info = $('#reg-info'), simpan = $('#reg-simpan');
  wajahBaru = null;
  simpan.disabled = true;
  info.className = 'mt-3 min-h-[1.25rem] text-sm';
  info.textContent = 'Menganalisis wajah';
  try {
    await muatModel();
    const hasil = await fn();
    if (!info.isConnected) return;
    wajahBaru = hasil;
    info.textContent = 'Wajah terbaca. Simpan jika fotonya sudah benar.';
    info.classList.add('font-semibold', 'text-pine');
    simpan.disabled = false;
  } catch (e) {
    info.textContent = e.message;
    info.classList.add('text-red-700');
  }
}

// ===================== JADWAL MENGAJAR =====================
function isianJadwal({ hari, kelompok }) {
  return `<fieldset class="min-w-0 space-y-3 rounded-lg border border-line p-4" id="isian-jadwal"><legend class="sr-only">Jadwal</legend>
    <div><label class="label" for="g-jenis">Jenis jadwal</label><select class="field" id="g-jenis" name="jenis_jadwal">${state.jadwalBulan.kelompok.map((k) => `<option value="${esc(k.id)}" ${k.id === kelompok ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}<option value="mengajar" ${hari ? 'selected' : ''}>Sesuai jam mengajar</option></select></div>
    <div id="g-mengajar" class="${hari ? '' : 'hidden'}"><p class="text-xs text-soft">Centang hari mengajar, lalu isi jam mulai pelajaran pertama dan jam selesai pelajaran terakhir.</p>
      ${URUT_HARI.map((i) => `<div class="mt-3 grid grid-cols-2 items-center gap-2 sm:grid-cols-[6rem_1fr_1fr]" data-mengajar="${i}"><label class="col-span-2 flex items-center gap-2 text-sm sm:col-span-1"><input type="checkbox" class="h-5 w-5 accent-pine" ${hari?.[i] ? 'checked' : ''}>${HARI[i]}</label>
        ${['masuk', 'pulang'].map((k) => `<input type="time" class="field min-w-0 ${hari?.[i] ? '' : 'hidden'}" data-jam="${k}" aria-label="${HARI[i]}, jam ${k === 'masuk' ? 'mulai' : 'selesai'} mengajar" value="${esc(hari?.[i]?.[k] || '')}" ${hari?.[i] ? '' : 'disabled'} required>`).join('')}</div>`).join('')}</div></fieldset>`;
}

/** Menyesuaikan isian saat jenis atau hari diubah. */
function ubahIsianJadwal() {
  const mengajar = $('#g-jenis').value === 'mengajar';
  $('#g-mengajar').classList.toggle('hidden', !mengajar);
  $$('[data-mengajar]').forEach((b) => {
    const aktif = mengajar && $('[type="checkbox"]', b).checked;
    $$('[data-jam]', b).forEach((i) => { i.disabled = !aktif; i.classList.toggle('hidden', !aktif); });
  });
}

// ===================== AKSI TOMBOL =====================
const AKSI = {
  tutupModal,
  batalScan,
  keluar,
  sync: sinkronkan,
  tab: (d) => bukaTab(d.id),
  gantiMode() { state.mode = state.mode === 'admin' ? 'user' : 'admin'; tampilKerangka(); return bukaTab(MENU[state.mode][0][0]); },
  cekLokasi: perbaruiGeo,

  async absen() {
    const d = state.dash;
    const jam = new Date(Date.now() + state.selisihJam).toLocaleTimeString('en-GB', { timeZone: d.timezone }).slice(0, 5);
    if (d.aksi === 'Pulang' && jam < d.hari.jam_pulang &&
      !await konfirmasi('Pulang lebih awal?', `Jam pulang hari ini ${d.hari.jam_pulang}. Absen sekarang akan tercatat sebagai Pulang Cepat.`, 'Tetap Absen Pulang')) return;
    // Tidak ditunggu: tombol pemicunya diganti saat scan selesai.
    mulaiScan('Absen ' + d.aksi, (s) => prosesAbsen(s, d.aksi), (r) => `Absen ${d.aksi.toLowerCase()} tercatat pukul ${r.jam}. Status: ${r.status}.`, 'Absen belum berhasil');
  },

  async daftarWajahSaya() {
    if (!await konfirmasi('Daftarkan wajah Anda?', 'Data wajah disimpan sebagai angka dan hanya dipakai untuk absensi. Lepas masker dan kacamata gelap, lalu cari tempat yang terang. Setelah tersimpan, perubahan hanya bisa dilakukan lewat reset oleh admin.', 'Setuju dan Mulai')) return;
    mulaiScan('Daftar Wajah', prosesDaftar, () => 'Wajah berhasil didaftarkan. Anda sudah bisa absen.', 'Pendaftaran belum berhasil');
  },

  async resetWajah(d) {
    const p = state.pegawai.find((x) => x.id === d.id);
    if (!await konfirmasi('Reset wajah?', `Data wajah ${p.nama} akan dihapus. Pegawai tidak bisa absen sampai mendaftarkan wajahnya lagi dari akunnya.`, 'Reset Wajah')) return;
    await api('resetWajah', { id: p.id });
    toast('Wajah direset. Pegawai bisa mendaftar ulang dari akunnya.');
    return bukaTab('pegawai');
  },

  gantiPassword() {
    bukaModal('Ganti password', `<form data-form="password" class="space-y-4">
      <input type="hidden" autocomplete="username" value="${esc(state.sesi.user.nip_username)}">
      <div><label class="label" for="p-lama">Password lama</label><input class="field" id="p-lama" name="lama" type="password" autocomplete="current-password" required></div>
      <div><label class="label" for="p-baru">Password baru</label><input class="field" id="p-baru" name="baru" type="password" minlength="6" autocomplete="new-password" required></div>
      <div><label class="label" for="p-ulang">Ulangi password baru</label><input class="field" id="p-ulang" name="ulang" type="password" minlength="6" autocomplete="new-password" required></div>
      <button class="btn-main w-full">Ganti Password</button></form>`);
  },

  async lihatFile(d) {
    const f = await api('ambilFile', { url: d.url });
    const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: f.mime }));
    bukaModal('Pratinjau file', f.mime === 'application/pdf'
      ? `<iframe src="${url}" title="Lampiran PDF" class="h-[60vh] w-full rounded-lg border border-line"></iframe><a class="btn-line mt-3 w-full" href="${url}" download="lampiran.pdf">Unduh PDF</a>`
      : `<img src="${url}" alt="Bukti foto" class="mx-auto max-h-[65vh] rounded-lg">`);
    $('#modal').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  },

  bukaJadwal(d) { state.bulanJadwal = d.bulan; return bukaTab('jadwal'); },
  geserJadwal(d) { state.bulanJadwal = geserBulan(state.bulanJadwal, Number(d.n)); return bukaTab('jadwal'); },
  pilihKelompok(d) {
    state.kelompok = d.id;
    HALAMAN.gambarJadwal($('#isi'));
    $('[data-form="jadwal"]').scrollIntoView({ block: 'start' });
    if (d.id === 'baru') $('#k-nama').focus({ preventScroll: true });
  },
  async hapusKelompok() {
    const k = state.jadwalBulan.kelompok.find((x) => x.id === state.kelompok);
    if (!await konfirmasi('Hapus kelompok?', `Kelompok ${k.nama} dihapus mulai ${namaBulan(state.bulanJadwal)}. Laporan bulan sebelumnya tidak berubah.`, 'Hapus')) return;
    await api('hapusKelompok', { bulan: state.bulanJadwal, kelompok: k.id });
    state.kelompok = 'UMUM';
    toast(`Kelompok ${k.nama} dihapus.`);
    return bukaTab('jadwal');
  },
  async salinJadwal() {
    const nama = namaBulan(state.bulanJadwal);
    if (!await konfirmasi('Tetapkan jadwal sebelumnya?', `Jadwal terakhir akan ditetapkan untuk ${nama} bagi semua yang belum diatur. Yang sudah diatur tidak berubah, dan Anda tetap bisa mengubahnya nanti.`, 'Tetapkan')) return;
    await api('salinJadwal', { bulan: state.bulanJadwal });
    toast(`Jadwal ${nama} sudah ditetapkan.`);
    return bukaTab('jadwal');
  },
  /** Satu pegawai (data-id) atau semua yang dicentang. */
  aturJadwal(d) {
    const ids = d.id ? [d.id] : $$('[data-pilih]:checked').map((c) => c.dataset.pilih);
    const orang = state.jadwalBulan.pegawai.filter((p) => ids.includes(p.id));
    bukaModal(`Jadwal ${namaBulan(state.bulanJadwal)}`, `<form data-form="jadwalPegawai" class="space-y-4"><input type="hidden" name="ids" value="${esc(ids.join(','))}">
      <p class="text-sm"><b>${orang.length > 1 ? orang.length + ' orang: ' : ''}</b>${esc(orang.map((p) => p.nama).join(', '))}</p>${isianJadwal(orang[0])}
      <button class="btn-main w-full">Simpan Jadwal</button></form>`);
  },
  formPegawai(d) {
    const p = state.pegawai.find((x) => x.id === d.id) || { id: '', nama: '', nip_username: '', jabatan: '', role: 'user', tgl_mulai: hariIniLokal() };
    bukaModal(p.id ? 'Edit pegawai' : 'Tambah pegawai', `<form data-form="pegawai" class="space-y-4" autocomplete="off"><input type="hidden" name="id" value="${esc(p.id)}">
      <div><label class="label" for="g-nama">Nama lengkap</label><input class="field" id="g-nama" name="nama" value="${esc(p.nama)}" maxlength="100" required></div>
      <div class="grid gap-4 sm:grid-cols-2"><div><label class="label" for="g-nip">NIP / Username</label><input class="field" id="g-nip" name="nip_username" value="${esc(p.nip_username)}" maxlength="60" pattern="\\S+" title="Tanpa spasi" required></div>
        <div><label class="label" for="g-jab">Jabatan</label><input class="field" id="g-jab" name="jabatan" value="${esc(p.jabatan)}" maxlength="100"></div></div>
      <div class="grid gap-4 sm:grid-cols-2"><div><label class="label" for="g-role">Role</label><select class="field" id="g-role" name="role"><option value="user">Pegawai</option><option value="admin" ${p.role === 'admin' ? 'selected' : ''}>Admin</option></select></div>
        <div><label class="label" for="g-pass">${p.id ? 'Password baru (opsional)' : 'Password'}</label><input class="field" id="g-pass" name="password" type="password" minlength="6" autocomplete="new-password" ${p.id ? '' : 'required'}></div></div>
      <div><label class="label" for="g-mulai">Mulai wajib absen</label><input class="field" id="g-mulai" name="tgl_mulai" type="date" value="${esc(p.tgl_mulai)}" required><p class="mt-1 text-xs text-soft">Tidak Hadir dihitung sejak tanggal ini.</p></div>
      <p class="text-xs text-soft">Jadwal diatur per bulan di menu Jadwal Kerja.</p>
      <button class="btn-main w-full">Simpan</button></form>`);
  },

  async statusPegawai(d) {
    const p = state.pegawai.find((x) => x.id === d.id);
    if (p.is_active && !await konfirmasi('Nonaktifkan pegawai?', `${p.nama} tidak akan bisa login atau absen. Data absensinya tetap tersimpan.`, 'Nonaktifkan')) return;
    await api('statusPegawai', { id: p.id, is_active: !p.is_active });
    toast(p.is_active ? 'Pegawai dinonaktifkan.' : 'Pegawai diaktifkan.');
    return bukaTab('pegawai');
  },

  daftarWajah: (d) => modalWajah(state.pegawai.find((x) => x.id === d.id)),

  async regKamera(d, el) {
    const video = $('#reg-video');
    if (!video.srcObject) {
      await bukaKamera(video);
      if (!video.isConnected || !$('#modal').open) return matikanKamera(video);
      video.classList.remove('hidden');
      $('#reg-canvas').classList.add('hidden');
      $('#reg-kosong').classList.add('hidden');
      $('#reg-info').textContent = 'Lihat lurus ke kamera, lalu ambil foto.';
      $('#reg-simpan').disabled = true;
      wajahBaru = null;
      isi(el, icon('camera') + ' Ambil Foto');
      return;
    }
    await prosesReg(async () => {
      const hasil = await ekstrakWajah(video, 3);
      gambarReg(video, video.videoWidth, video.videoHeight);
      return hasil;
    });
    if (wajahBaru) { matikanKamera(video); isi(el, icon('camera') + ' Ulangi Foto'); }
  },

  async regSimpan(d) {
    if (!wajahBaru) return;
    await api('simpanWajah', { id: d.id, descriptor: wajahBaru });
    tutupModal();
    toast('Wajah berhasil didaftarkan.');
    return bukaTab('pegawai');
  },

  async putuskan(d, el) {
    const kartu = el.closest('[data-pengajuan]');
    await api('putuskanPengajuan', { tipe: d.tipe, id: d.id, status: d.status, catatan: $('input', kartu).value });
    toast('Pengajuan ' + d.status.toLowerCase() + '.');
    return bukaTab('persetujuan');
  },

  async lokasiSaya() {
    const p = await ambilPosisi();
    if (!$('#o-lat')) return; // Admin sudah pindah halaman
    $('#o-lat').value = p.lat.toFixed(7);
    $('#o-lng').value = p.lng.toFixed(7);
    $('#tautan-peta').href = `https://www.google.com/maps?q=${p.lat},${p.lng}`;
    $('#info-akurasi').textContent = `Lokasi terisi dengan akurasi sekitar ${p.akurasi} meter. Periksa di peta, lalu simpan.`;
  },

  formLibur(d) {
    const l = state.cfg.libur.find((x) => x.id === d.id) || { id: '', tanggal: '', nama_libur: '', keterangan: '' };
    bukaModal(l.id ? 'Edit hari libur' : 'Tambah hari libur', `<form data-form="libur" class="space-y-4"><input type="hidden" name="id" value="${esc(l.id)}">
      <div><label class="label" for="h-tgl">Tanggal</label><input type="date" class="field" id="h-tgl" name="tanggal" value="${esc(l.tanggal)}" required></div>
      <div><label class="label" for="h-nama">Nama libur</label><input class="field" id="h-nama" name="nama_libur" value="${esc(l.nama_libur)}" maxlength="100" required></div>
      <div><label class="label" for="h-ket">Keterangan</label><input class="field" id="h-ket" name="keterangan" value="${esc(l.keterangan)}" maxlength="300"></div>
      <button class="btn-main w-full">Simpan</button></form>`);
  },

  async hapusLibur(d) {
    const l = state.cfg.libur.find((x) => x.id === d.id);
    if (!await konfirmasi('Hapus hari libur?', `${l.nama_libur} (${tglPendek(l.tanggal)}) akan dihapus dan tanggalnya mengikuti jadwal kerja biasa.`, 'Hapus')) return;
    await api('hapusLibur', { id: d.id });
    toast('Hari libur dihapus.');
    return bukaTab('libur');
  },

  eksporCsv() {
    if (!state.laporan.length) throw new Error('Tidak ada data untuk diekspor.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buatCsv(state.laporan)], { type: 'text/csv;charset=utf-8' }));
    a.download = `laporan-absensi_${$('#r-dari').value}_${$('#r-sampai').value}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
};

// ===================== FORM =====================
const FORM = {
  async login(d) {
    const sesi = await api('login', d);
    simpanSesi(sesi);
    masukAplikasi();
    if (d.password === 'admin123' || d.password === '123456') toast('Anda memakai password bawaan. Segera ganti lewat ikon kunci.', 'gagal');
  },
  async password(d) {
    if (d.baru !== d.ulang) throw new Error('Password baru dan ulangannya tidak sama.');
    const { token } = await api('gantiPassword', { lama: d.lama, baru: d.baru });
    simpanSesi({ ...state.sesi, token });
    tutupModal();
    toast('Password berhasil diganti.');
  },
  async lupa(d) {
    await api('ajukanLupa', d);
    toast('Pengajuan lupa absen terkirim.');
    return bukaTab('lupa');
  },
  async izin(d) {
    const { lampiran, ...data } = d;
    if (lampiran?.size) {
      if (lampiran.size > 2 * 1024 * 1024) throw new Error('Ukuran lampiran maksimal 2 MB.');
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(lampiran.type)) throw new Error('Lampiran harus JPG, PNG, atau PDF.');
      data.lampiran_mime = lampiran.type;
      data.lampiran_base64 = await fileKeBase64(lampiran);
    }
    await api('ajukanIzin', data);
    toast(`Pengajuan ${data.kategori.toLowerCase()} terkirim.`);
    return bukaTab('izin');
  },
  async pegawai(d) {
    await api('simpanPegawai', d);
    tutupModal();
    toast('Data pegawai tersimpan.');
    return bukaTab('pegawai');
  },
  async lokasi(d) {
    await api('simpanLokasi', { ...d, gps_enabled: 'gps_enabled' in d });
    toast('Lokasi absen tersimpan.');
  },
  async jadwalPegawai({ ids, jenis_jadwal: jenis }) {
    const hari = $$('[data-mengajar]').filter((b) => $('[type="checkbox"]', b).checked)
      .map((b) => ({ hari_index: b.dataset.mengajar, masuk: $('[data-jam="masuk"]', b).value, pulang: $('[data-jam="pulang"]', b).value }));
    if (jenis === 'mengajar' && !hari.length) throw new Error('Pilih minimal satu hari mengajar.');
    await api('tetapkanJadwal', { bulan: state.bulanJadwal, ids: ids.split(','), ...(jenis === 'mengajar' ? { jenis, hari } : { jenis: 'tetap', kelompok: jenis }) });
    tutupModal();
    toast('Jadwal tersimpan.');
    return bukaTab('jadwal');
  },
  async jadwal({ nama }) {
    const jadwal = $$('[data-hari]').map((tr) => ({ hari_index: tr.dataset.hari, ...Object.fromEntries($$('[data-k]', tr).map((i) => [i.dataset.k, i.type === 'checkbox' ? i.checked : i.value])) }));
    const { id } = await api('simpanJadwal', { bulan: state.bulanJadwal, kelompok: state.kelompok, nama, masuk_libur: $('#k-libur').checked, jadwal });
    state.kelompok = id;
    toast(`Jadwal ${nama} ${namaBulan(state.bulanJadwal)} tersimpan.`);
    return bukaTab('jadwal');
  },
  async libur(d) {
    await api('simpanLibur', d);
    tutupModal();
    toast('Hari libur tersimpan.');
    return bukaTab('libur');
  },
  async laporan(d) {
    state.laporan = [];
    isi($('#hasil-laporan'), kosong('Memuat laporan'));
    try {
      state.laporan = await api('laporan', d);
    } catch (e) {
      if ($('#hasil-laporan')) isi($('#hasil-laporan'), kosong('Laporan belum dapat dimuat.'));
      throw e;
    }
    if ($('#hasil-laporan')) tampilLaporan();
  }
};

// ===================== EVENT =====================
async function jalankan(tombol, fn) {
  if (tombol?.dataset.sibuk) return;
  if (tombol) { tombol.dataset.sibuk = '1'; tombol.style.opacity = '.6'; tombol.setAttribute('aria-busy', 'true'); }
  try {
    await fn();
  } catch (e) {
    toast(e.message || 'Terjadi kesalahan.', 'gagal');
  } finally {
    if (tombol) { delete tombol.dataset.sibuk; tombol.style.opacity = ''; tombol.removeAttribute('aria-busy'); }
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) jalankan(el, () => AKSI[el.dataset.act](el.dataset, el));
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  jalankan($('button:not([type="button"])', form), () => FORM[form.dataset.form](Object.fromEntries(new FormData(form)), form));
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'cari-pegawai') return;
  const q = e.target.value.trim().toLowerCase();
  $$('#baris-pegawai tr').forEach((tr) => { tr.hidden = !tr.dataset.cari.includes(q); });
});

document.addEventListener('change', (e) => {
  if (e.target.closest('#isian-jadwal')) ubahIsianJadwal();
  if (e.target.id === 'bulan-jadwal' && e.target.value) { state.bulanJadwal = e.target.value; bukaTab('jadwal'); }
  if (e.target.id === 'pilih-semua') $$('[data-pilih]').forEach((c) => { c.checked = e.target.checked; });
  if (e.target.matches('#pilih-semua, [data-pilih]')) {
    const n = $$('[data-pilih]:checked').length;
    $('#atur-dipilih').disabled = !n;
    $('#atur-dipilih').textContent = n ? `Atur ${n} yang Dipilih` : 'Atur yang Dipilih';
  }
  if (e.target.id === 'bulan' && e.target.value) { state.bulan = e.target.value; bukaTab('riwayat'); }
  if (e.target.id === 'reg-file' && e.target.files[0]) {
    const file = e.target.files[0];
    e.target.value = '';
    matikanKamera($('#reg-video'));
    isi($('[data-act="regKamera"]'), icon('camera') + ' Buka Kamera');
    prosesReg(async () => {
      const gambar = await createImageBitmap(file).catch(() => { throw new Error('Gambar tidak dapat dibaca.'); });
      return ekstrakWajah(gambarReg(gambar, gambar.width, gambar.height), 1);
    });
  }
});

$('#modal').addEventListener('close', () => { const v = $('#reg-video'); if (v) matikanKamera(v); wajahBaru = null; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && scan) batalScan(); });

// ===================== MULAI =====================
try { state.sesi = JSON.parse(localStorage.getItem(KUNCI_SESI)); } catch { state.sesi = null; }
state.sesi?.token ? masukAplikasi() : tampilLogin();
