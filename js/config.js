/* ABSENSI WAJAH - Konfigurasi | Author: IT FOURSKA | Pengembang: Deva Suryanta */
const CONFIG = {
  // URL Web App Google Apps Script (berakhiran /exec)
  API_URL: 'https://script.google.com/macros/s/AKfycbyuRbwFo9HQ27HeU5HdP7OtBmikNbtGObr0_uyPcaWt1N20f3IoD0RIsFbOnYv8jYCn/exec',

  // Liveness (anti-foto)
  ENABLE_LIVENESS: true,
  LIVENESS_TIMEOUT_SEC: 15,     // Batas waktu per tantangan
  BLINK_RISE: 0.25,             // Kenaikan nilai kedip agar mata dianggap terpejam. Turunkan jika kedipan sulit terbaca.
  BLINK_MAX_SHAPE: 0.12,        // Perubahan bentuk wajah terbesar saat berkedip (menahan foto yang dimiringkan)
  BLINK_MAX_SIZE: 0.08,         // Perubahan ukuran wajah terbesar saat berkedip (menahan foto yang didekatkan)
  BLINK_MAX_HEAD_DEG: 8,        // Kepala tidak boleh berputar lebih dari ini saat berkedip (menahan foto yang dimiringkan)
  NOD_THRESHOLD: 0.08,          // Turunkan jika anggukan sulit terbaca
  TURN_THRESHOLD: 0.15,         // Turunkan jika tengokan sulit terbaca

  // Kecocokan wajah: makin kecil makin ketat. Samakan dengan FACE_MATCH_THRESHOLD di Code.gs.
  FACE_MATCH_THRESHOLD: 0.5,

  // Snapshot
  SNAPSHOT_MAX_WIDTH: 640,
  SNAPSHOT_QUALITY: 0.6,

  // Pemisah kolom CSV: ';' untuk Excel berbahasa Indonesia, ',' untuk Excel berbahasa Inggris
  CSV_DELIMITER: ';',

  MODEL_TIMEOUT_SEC: 120,       // Batas waktu unduh model wajah
  MEDIAPIPE_URL: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/',
  BLINK_MODEL_URL: 'model/face_landmarker.task',
  MODEL_URL: 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/'
};
