// js/nota-scanner.js — Scan Foto Nota Grosir Otomatis (Gemini Vision server-side + Browser OCR fallback untuk hosting statis)
(function (global) {
  'use strict';

  var MODAL_ID = 'notaScannerModal';
  var STYLE_ID = 'notaScannerStyle';
  var TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

  var state = {
    products: [],
    categories: [],
    onApply: null,
    rows: [],
    supplier: '',
    engineLabel: '',
    rawOcrText: '',
    isScanning: false,
    previewUrl: '',
    cameraStream: null,
    facingMode: 'environment'
  };

  function escapeHtml(val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function formatRupiah(num) {
    var n = Math.round(Number(num) || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function showMsg(msg, type) {
    if (global.Utils && typeof global.Utils.showToast === 'function') {
      global.Utils.showToast(msg, type || 'info');
    } else if (typeof global.showToast === 'function') {
      global.showToast(msg, type || 'info');
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.ns-backdrop{position:fixed;inset:0;z-index:10060;background:rgba(15,23,42,.68);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:0.75rem;}',
      '.ns-backdrop.active{display:flex;}',
      '.ns-dialog{width:100%;max-width:680px;max-height:92vh;background:var(--bg-card,#fff);color:var(--text-primary,var(--text-main,#0f172a));border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 56px rgba(2,6,23,.32);}',
      '.ns-header{padding:0.9rem 1.1rem;border-bottom:1px solid var(--border-color,var(--border,#e2e8f0));display:flex;align-items:center;justify-content:space-between;gap:0.75rem;}',
      '.ns-title{margin:0;font-size:1rem;font-weight:800;display:flex;align-items:center;gap:0.5rem;}',
      '.ns-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-secondary,var(--bg-subtle,#f8fafc));color:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:0.95rem;}',
      '.ns-body{padding:0.95rem 1.05rem;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:0.85rem;}',
      '.ns-upload-grid{display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;}',
      '.ns-upload-btn{display:flex;align-items:center;justify-content:center;gap:0.45rem;padding:0.72rem 0.85rem;border-radius:12px;border:1.5px dashed var(--primary,#4f46e5);background:rgba(79,70,229,.08);color:var(--primary,#4f46e5);font-weight:700;font-size:0.84rem;cursor:pointer;transition:transform .15s,background .15s;}',
      '.ns-upload-btn:hover{background:rgba(79,70,229,.14);}',
      '.ns-upload-btn.secondary{border-color:var(--border-color,var(--border,#cbd5e1));background:var(--bg-secondary,var(--bg-subtle,#f8fafc));color:var(--text-primary,var(--text-main,#0f172a));}',
      '.ns-hidden-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;}',
      '.ns-camera-wrap{display:none;flex-direction:column;gap:0.55rem;padding:0.65rem;border-radius:14px;background:#0f172a;color:#f8fafc;border:1px solid rgba(148,163,184,.28);}',
      '.ns-camera-wrap.active{display:flex;}',
      '.ns-video-box{position:relative;width:100%;border-radius:10px;overflow:hidden;background:#020617;aspect-ratio:4/3;max-height:52vh;display:flex;align-items:center;justify-content:center;}',
      '.ns-video-box video{width:100%;height:100%;object-fit:cover;display:block;}',
      '.ns-video-guide{position:absolute;inset:8%;border:2px dashed rgba(255,255,255,.55);border-radius:10px;pointer-events:none;}',
      '.ns-video-hint{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);background:rgba(2,6,23,.72);color:#e2e8f0;font-size:0.7rem;font-weight:600;padding:3px 10px;border-radius:999px;white-space:nowrap;pointer-events:none;}',
      '.ns-cam-controls{display:flex;gap:0.5rem;align-items:center;justify-content:space-between;flex-wrap:wrap;}',
      '.ns-cam-btn{flex:1;min-width:96px;padding:0.62rem 0.75rem;border-radius:10px;border:none;font-weight:700;font-size:0.8rem;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;}',
      '.ns-cam-btn.snap{background:linear-gradient(135deg,#10b981,#059669);color:#fff;flex:1.6;}',
      '.ns-cam-btn.alt{background:rgba(255,255,255,.12);color:#f8fafc;}',
      '.ns-cam-btn.danger{background:rgba(239,68,68,.2);color:#fca5a5;}',
      '.ns-preview-wrap{display:none;align-items:center;gap:0.75rem;padding:0.65rem;border-radius:12px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-secondary,var(--bg-subtle,#f8fafc));}',
      '.ns-preview-wrap.show{display:flex;}',
      '.ns-preview-img{width:64px;height:64px;object-fit:cover;border-radius:9px;border:1px solid var(--border-color,var(--border,#cbd5e1));flex-shrink:0;}',
      '.ns-status-box{flex:1;min-width:0;font-size:0.78rem;line-height:1.4;}',
      '.ns-badge{display:inline-flex;align-items:center;gap:0.3rem;font-size:0.68rem;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,.14);color:#059669;}',
      '.ns-badge.warn{background:rgba(245,158,11,.15);color:#d97706;}',
      '.ns-badge.err{background:rgba(239,68,68,.14);color:#dc2626;}',
      '.ns-supplier-row{display:flex;flex-direction:column;gap:0.3rem;}',
      '.ns-label{font-size:0.75rem;font-weight:700;color:var(--text-muted,#64748b);}',
      '.ns-input,.ns-select{width:100%;padding:0.52rem 0.68rem;border-radius:10px;border:1.5px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-card,#fff);color:var(--text-primary,var(--text-main,#0f172a));font-size:0.83rem;box-sizing:border-box;}',
      '.ns-rows{display:flex;flex-direction:column;gap:0.65rem;}',
      '.ns-row-card{border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:12px;padding:0.7rem;background:var(--bg-secondary,var(--bg-subtle,#f8fafc));display:flex;flex-direction:column;gap:0.5rem;}',
      '.ns-row-card.unchecked{opacity:0.52;}',
      '.ns-row-top{display:flex;align-items:center;justify-content:space-between;gap:0.5rem;}',
      '.ns-row-check{display:flex;align-items:center;gap:0.45rem;font-size:0.78rem;font-weight:700;cursor:pointer;min-width:0;flex:1;}',
      '.ns-row-check input{width:16px;height:16px;accent-color:var(--primary,#4f46e5);flex-shrink:0;}',
      '.ns-raw-tag{font-size:0.7rem;color:var(--text-muted,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ns-del-btn{border:none;background:rgba(239,68,68,.12);color:#ef4444;width:28px;height:28px;border-radius:8px;cursor:pointer;flex-shrink:0;}',
      '.ns-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:0.55rem;}',
      '.ns-grid-3{display:grid;grid-template-columns:0.85fr 1.15fr 1fr;gap:0.5rem;align-items:end;}',
      '.ns-subtotal-pill{padding:0.52rem 0.6rem;border-radius:10px;background:rgba(79,70,229,.1);color:var(--primary,#4f46e5);font-weight:800;font-size:0.8rem;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ns-new-fields{display:grid;grid-template-columns:1.3fr 1fr;gap:0.5rem;padding-top:0.25rem;border-top:1px dashed var(--border-color,var(--border,#cbd5e1));}',
      '.ns-footer{padding:0.85rem 1.05rem;border-top:1px solid var(--border-color,var(--border,#e2e8f0));display:flex;align-items:center;justify-content:space-between;gap:0.65rem;flex-wrap:wrap;background:var(--bg-card,#fff);}',
      '.ns-total-info{font-size:0.8rem;line-height:1.3;}',
      '.ns-total-info strong{display:block;font-size:0.96rem;color:var(--primary,#4f46e5);}',
      '.ns-actions{display:flex;gap:0.5rem;flex-wrap:wrap;}',
      '.ns-btn{padding:0.62rem 0.95rem;border-radius:10px;border:none;font-weight:700;font-size:0.83rem;cursor:pointer;display:inline-flex;align-items:center;gap:0.4rem;}',
      '.ns-btn-primary{background:linear-gradient(135deg,#4f46e5,#6366f1);color:#fff;}',
      '.ns-btn-primary:disabled{opacity:0.5;cursor:not-allowed;}',
      '.ns-btn-outline{background:var(--bg-secondary,var(--bg-subtle,#f1f5f9));color:var(--text-primary,var(--text-main,#0f172a));border:1px solid var(--border-color,var(--border,#cbd5e1));}',
      '@media(max-width:520px){.ns-upload-grid,.ns-grid-3,.ns-new-fields{grid-template-columns:1fr;}.ns-footer{flex-direction:column;align-items:stretch;}.ns-actions{width:100%;}.ns-actions .ns-btn{flex:1;justify-content:center;}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureModal() {
    injectStyles();
    var existing = document.getElementById(MODAL_ID);
    if (existing) return existing;

    var wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'ns-backdrop';
    wrap.innerHTML = [
      '<div class="ns-dialog" role="dialog" aria-modal="true" aria-labelledby="nsModalTitle">',
      '  <div class="ns-header">',
      '    <h3 class="ns-title" id="nsModalTitle"><i class="fas fa-camera" style="color:var(--primary,#4f46e5);"></i> Scan Foto Nota Grosir</h3>',
      '    <button type="button" class="ns-close" id="nsBtnClose" title="Tutup"><i class="fas fa-times"></i></button>',
      '  </div>',
      '  <div class="ns-body">',
      '    <div class="ns-upload-grid">',
      '      <button type="button" class="ns-upload-btn" id="nsBtnOpenCamera"><i class="fas fa-camera"></i> Foto Nota (Kamera)</button>',
      '      <label class="ns-upload-btn secondary" for="nsInputGallery"><i class="fas fa-image"></i> Pilih Foto dari Galeri</label>',
      '      <input type="file" id="nsInputCamera" class="ns-hidden-file" accept="image/*" capture="environment">',
      '      <input type="file" id="nsInputGallery" class="ns-hidden-file" accept="image/*">',
      '    </div>',
      '    <div class="ns-camera-wrap" id="nsCameraWrap">',
      '      <div class="ns-video-box">',
      '        <video id="nsCameraVideo" autoplay playsinline muted></video>',
      '        <div class="ns-video-guide"></div>',
      '        <div class="ns-video-hint">Posisikan nota di dalam kotak agar tulisan jelas</div>',
      '      </div>',
      '      <div class="ns-cam-controls">',
      '        <button type="button" class="ns-cam-btn snap" id="nsBtnSnapPhoto"><i class="fas fa-camera"></i> Jepret Foto Nota</button>',
      '        <button type="button" class="ns-cam-btn alt" id="nsBtnSwitchCam" title="Ganti kamera depan/belakang"><i class="fas fa-sync-alt"></i> Balik</button>',
      '        <button type="button" class="ns-cam-btn danger" id="nsBtnCloseCam"><i class="fas fa-times"></i> Tutup</button>',
      '      </div>',
      '    </div>',
      '    <div class="ns-preview-wrap" id="nsPreviewWrap">',
      '      <img class="ns-preview-img" id="nsPreviewImg" alt="Preview nota">',
      '      <div class="ns-status-box">',
      '        <div id="nsStatusBadge"></div>',
      '        <div id="nsStatusText" style="margin-top:0.25rem;color:var(--text-muted,#64748b);">Pilih atau foto nota kertas dari supplier untuk membaca daftar barang otomatis.</div>',
      '        <details id="nsRawOcrWrap" style="display:none;margin-top:0.4rem;font-size:0.7rem;color:var(--text-muted,#64748b);">',
      '          <summary style="cursor:pointer;font-weight:700;color:var(--primary,#4f46e5);">Lihat teks mentah hasil baca OCR</summary>',
      '          <pre id="nsRawOcrPre" style="margin:0.35rem 0 0;padding:0.45rem;border-radius:8px;background:rgba(15,23,42,.06);white-space:pre-wrap;word-break:break-word;max-height:140px;overflow:auto;font-family:monospace;font-size:0.68rem;"></pre>',
      '        </details>',
      '      </div>',
      '    </div>',
      '    <div id="nsResultSection" style="display:none;flex-direction:column;gap:0.75rem;">',
      '      <div class="ns-supplier-row">',
      '        <label class="ns-label" for="nsSupplierInput">Nama Supplier / Grosir Terbaca</label>',
      '        <input type="text" class="ns-input" id="nsSupplierInput" placeholder="Contoh: Grosir Axis Jaya">',
      '      </div>',
      '      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">',
      '        <span class="ns-label" id="nsRowsCountLabel">Daftar Barang Terdeteksi (0)</span>',
      '        <button type="button" class="ns-btn ns-btn-outline" id="nsBtnAddRow" style="padding:0.35rem 0.65rem;font-size:0.74rem;"><i class="fas fa-plus"></i> Tambah Baris</button>',
      '      </div>',
      '      <div class="ns-rows" id="nsRowsContainer"></div>',
      '    </div>',
      '  </div>',
      '  <div class="ns-footer">',
      '    <div class="ns-total-info">',
      '      <span id="nsFooterCount" style="color:var(--text-muted,#64748b);">0 item dipilih</span>',
      '      <strong id="nsFooterTotal">Rp 0</strong>',
      '    </div>',
      '    <div class="ns-actions">',
      '      <button type="button" class="ns-btn ns-btn-outline" id="nsBtnCancel">Batal</button>',
      '      <button type="button" class="ns-btn ns-btn-primary" id="nsBtnApply" disabled><i class="fas fa-check"></i> Masukkan ke Daftar</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target === wrap && !state.isScanning) closeModal();
    });
    document.getElementById('nsBtnClose').onclick = closeModal;
    document.getElementById('nsBtnCancel').onclick = closeModal;
    document.getElementById('nsBtnOpenCamera').onclick = function () {
      if (state.isScanning) return;
      startLiveCamera(state.facingMode || 'environment');
    };
    document.getElementById('nsBtnSnapPhoto').onclick = snapCameraPhoto;
    document.getElementById('nsBtnSwitchCam').onclick = function () {
      var nextFacing = state.facingMode === 'environment' ? 'user' : 'environment';
      startLiveCamera(nextFacing);
    };
    document.getElementById('nsBtnCloseCam').onclick = stopCamera;
    document.getElementById('nsInputCamera').onchange = handleFileSelect;
    document.getElementById('nsInputGallery').onchange = handleFileSelect;
    document.getElementById('nsSupplierInput').oninput = function () {
      state.supplier = this.value;
    };
    document.getElementById('nsBtnAddRow').onclick = function () {
      state.rows.push(createRowFromScanned({ rawName: '', qty: 1, unitPrice: 0 }));
      renderRows();
    };
    document.getElementById('nsBtnApply').onclick = applySelectedRows;

    return wrap;
  }

  function stopCamera() {
    if (state.cameraStream) {
      try {
        state.cameraStream.getTracks().forEach(function (track) { track.stop(); });
      } catch (e) {}
      state.cameraStream = null;
    }
    var video = document.getElementById('nsCameraVideo');
    if (video) {
      try { video.pause(); } catch (e) {}
      video.srcObject = null;
    }
    var camWrap = document.getElementById('nsCameraWrap');
    if (camWrap) camWrap.classList.remove('active');
  }

  async function startLiveCamera(preferredFacing) {
    stopCamera();
    var targetFacing = preferredFacing || 'environment';
    state.facingMode = targetFacing;

    var hasMedia = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    if (!hasMedia) {
      var fallbackInput = document.getElementById('nsInputCamera');
      if (fallbackInput) fallbackInput.click();
      return;
    }

    var camWrap = document.getElementById('nsCameraWrap');
    var video = document.getElementById('nsCameraVideo');
    try {
      var stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        });
      } catch (firstErr) {
        if (firstErr && (firstErr.name === 'NotAllowedError' || firstErr.name === 'SecurityError')) {
          throw firstErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      state.cameraStream = stream;
      if (video) {
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play().catch(function () {});
      }
      if (camWrap) camWrap.classList.add('active');
    } catch (err) {
      stopCamera();
      var errName = (err && err.name) ? String(err.name) : '';
      var isApkWebView = !!global.AndroidBT;
      var reason = 'Kamera tidak dapat diakses (' + (errName || 'unknown') + ').';

      if (!global.isSecureContext && global.location && global.location.protocol !== 'https:' && global.location.hostname !== 'localhost') {
        reason = 'Kamera live hanya berjalan di alamat HTTPS. Buka lewat link HTTPS atau pakai foto dari galeri.';
      } else if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        reason = isApkWebView
          ? 'Izin kamera belum aktif di APK WebView (izin Kamera aplikasi/WebChromeClient belum diaktifkan). Sementara foto nota dulu lewat kamera HP lalu pilih dari Galeri.'
          : 'Izin kamera diblokir browser/preview. Ketuk ikon gembok/izin di alamat browser lalu izinkan Kamera, atau buka langsung dari browser Chrome HP (bukan iframe preview).';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        reason = 'Perangkat ini tidak mendeteksi kamera. Gunakan tombol Pilih Foto dari Galeri.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        reason = 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi kamera lain lalu coba lagi.';
      }

      setStatus(
        '<span class="ns-badge warn"><i class="fas fa-video-slash"></i> Kamera Live Terkendala</span>',
        reason
      );
      showMsg(reason, 'warning');
      var fallback = document.getElementById('nsInputCamera');
      if (fallback && !isApkWebView) {
        try { fallback.click(); } catch (e) {}
      }
    }
  }

  function snapCameraPhoto() {
    var video = document.getElementById('nsCameraVideo');
    if (!video || !video.videoWidth || !video.videoHeight) {
      showMsg('Kamera sedang menyiapkan gambar, coba klik lagi sebentar...', 'warning');
      return;
    }
    var maxDim = 1500;
    var w = video.videoWidth;
    var h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(video, 0, 0, w, h);
    var dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    stopCamera();
    processImageDataUrl(dataUrl);
  }

  function closeModal() {
    stopCamera();
    var modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.remove('active');
    state.isScanning = false;
  }

  function setStatus(badgeHtml, text) {
    var wrap = document.getElementById('nsPreviewWrap');
    var badge = document.getElementById('nsStatusBadge');
    var txt = document.getElementById('nsStatusText');
    if (wrap) wrap.classList.add('show');
    if (badge) badge.innerHTML = badgeHtml || '';
    if (txt) txt.textContent = text || '';
  }

  function compressImageToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Gagal membaca file gambar.')); };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () { reject(new Error('Format gambar tidak didukung.')); };
        img.onload = function () {
          var maxDim = 1500;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/\b(\d+)\s*(?:h|hr)\b/g, '$1 hari')
      .replace(/\b(\d+)\s*g\b/g, '$1gb')
      .replace(/\btsel\b|\btlkmsl\b/g, 'telkomsel')
      .replace(/\bisat\b|\bim3\b|\bm3\b/g, 'indosat')
      .replace(/\btri\b/g, 'three')
      .replace(/\bsf\b|\bsmart\b/g, 'smartfren')
      .replace(/\bax\b/g, 'axis')
      .replace(/\bby\.?u\b/g, 'byu')
      .replace(/\bvcr\b|\bvch\b|\bvc\b/g, 'voucher')
      .replace(/\bkbl\b/g, 'kabel')
      .replace(/\bchg\b|\bcas\b/g, 'charger')
      .replace(/\bhf\b|\bhs\b/g, 'headset')
      .replace(/\btg\b/g, 'tempered glass')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function findBestProductMatch(rawName) {
    var normRaw = normalizeText(rawName);
    if (!normRaw || !Array.isArray(state.products) || state.products.length === 0) {
      return { product: null, score: 0 };
    }
    var rawTokens = normRaw.split(/\s+/).filter(Boolean);
    var rawNums = rawTokens.filter(function (t) { return /\d/.test(t); });
    var best = null;
    var bestScore = 0;

    state.products.forEach(function (p) {
      if (!p || p.status === 'deleted') return;
      var normProd = normalizeText(p.name);
      if (!normProd) return;
      if (normProd === normRaw) {
        best = p;
        bestScore = 1;
        return;
      }
      var prodTokens = normProd.split(/\s+/).filter(Boolean);
      var prodNums = prodTokens.filter(function (t) { return /\d/.test(t); });
      var overlap = 0;
      var digitBonus = 0;
      var numMismatchPenalty = 0;
      rawTokens.forEach(function (t) {
        if (prodTokens.indexOf(t) !== -1) {
          overlap += 1;
          if (/\d/.test(t)) digitBonus += 0.16;
        } else if (/\d/.test(t)) {
          if (prodNums.length > 0) numMismatchPenalty += 0.22;
        } else if (t.length >= 3 && normProd.indexOf(t) !== -1) {
          overlap += 0.6;
        }
      });
      var union = Math.max(1, rawTokens.length + prodTokens.length - overlap);
      var score = (overlap / union) + digitBonus - numMismatchPenalty;
      if (normProd.indexOf(normRaw) !== -1 || normRaw.indexOf(normProd) !== -1) {
        score += 0.25;
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    });

    if (bestScore >= 0.42 && best) {
      return { product: best, score: Math.min(1, bestScore) };
    }
    return { product: null, score: 0 };
  }

  function suggestSellingPrice(unitPrice) {
    var p = Number(unitPrice) || 0;
    if (p <= 0) return 0;
    var margin = p < 10000 ? 1500 : Math.round(p * 0.15);
    return Math.ceil((p + margin) / 500) * 500;
  }

  function createRowFromScanned(item) {
    var rawName = String(item.rawName || '').trim();
    var qty = Math.max(1, Math.round(Number(item.qty) || 1));
    var unitPrice = Math.max(0, Math.round(Number(item.unitPrice) || 0));
    var match = findBestProductMatch(rawName);
    return {
      checked: true,
      rawName: rawName,
      matchedProductId: match.product ? match.product.id : '__NEW__',
      matchScore: match.score,
      newName: rawName,
      sellingPrice: match.product ? Number(match.product.sellingPrice || 0) : suggestSellingPrice(unitPrice),
      resellerPrice: match.product ? Number(match.product.resellerPrice || 0) : 0,
      categoryId: '',
      qty: qty,
      unitPrice: unitPrice
    };
  }

  function loadTesseractScript() {
    if (global.Tesseract) return Promise.resolve(global.Tesseract);
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = TESSERACT_CDN;
      script.async = true;
      script.onload = function () {
        if (global.Tesseract) resolve(global.Tesseract);
        else reject(new Error('Library OCR gagal dimuat.'));
      };
      script.onerror = function () { reject(new Error('Gagal mengunduh library OCR dari CDN. Periksa koneksi internet.')); };
      document.head.appendChild(script);
    });
  }

  function detectPaperBounds(img) {
    var srcW = img.naturalWidth || img.width;
    var srcH = img.naturalHeight || img.height;
    var full = { sx: 0, sy: 0, sw: srcW, sh: srcH, cropped: false };
    if (!srcW || !srcH) return full;

    try {
      var probeMax = 220;
      var pScale = Math.min(1, probeMax / Math.max(srcW, srcH));
      var pw = Math.max(16, Math.round(srcW * pScale));
      var ph = Math.max(16, Math.round(srcH * pScale));

      var pCanvas = document.createElement('canvas');
      pCanvas.width = pw;
      pCanvas.height = ph;
      var pCtx = pCanvas.getContext('2d');
      pCtx.drawImage(img, 0, 0, pw, ph);
      var data = pCtx.getImageData(0, 0, pw, ph).data;

      var total = pw * ph;
      var lum = new Uint8Array(total);
      var sat = new Uint8Array(total);
      var hist = new Uint32Array(256);
      var neutralCount = 0;

      for (var i = 0; i < total; i++) {
        var o = i * 4;
        var r = data[o];
        var g = data[o + 1];
        var b = data[o + 2];
        var l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        var mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
        var mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
        var s = mx - mn;
        lum[i] = l;
        sat[i] = s;
        if (s <= 48) {
          hist[l]++;
          neutralCount++;
        }
      }

      if (neutralCount < total * 0.18) return full;

      // Ambil persentil ke-80 kecerahan piksel netral (abu/putih kertas, kebal meja berwarna & jari)
      var targetRank = Math.floor(neutralCount * 0.8);
      var acc = 0;
      var p80 = 180;
      for (var lv = 0; lv < 256; lv++) {
        acc += hist[lv];
        if (acc >= targetRank) {
          p80 = lv;
          break;
        }
      }
      var lumThresh = Math.max(76, Math.round(p80 * 0.56));
      var satThresh = 46;

      var colHits = new Uint16Array(pw);
      var rowHits = new Uint16Array(ph);
      for (var y = 0; y < ph; y++) {
        var rowOff = y * pw;
        for (var x = 0; x < pw; x++) {
          var idx = rowOff + x;
          if (lum[idx] >= lumThresh && sat[idx] <= satThresh) {
            colHits[x]++;
            rowHits[y]++;
          }
        }
      }

      var findBestSpan = function (hits, length, denom, minRatio) {
        var bestStart = -1;
        var bestEnd = -1;
        var curStart = -1;
        for (var k = 0; k < length; k++) {
          if ((hits[k] / denom) >= minRatio) {
            if (curStart === -1) curStart = k;
            if ((k - curStart) > (bestEnd - bestStart)) {
              bestStart = curStart;
              bestEnd = k;
            }
          } else {
            curStart = -1;
          }
        }
        return bestStart === -1 ? { start: 0, end: length - 1 } : { start: bestStart, end: bestEnd };
      };

      var xSpan = findBestSpan(colHits, pw, ph, 0.28);
      var ySpan = findBestSpan(rowHits, ph, pw, 0.22);

      // Trim tipis 1.2% di sisi yang terpotong dari pinggir gelap agar sisa tepi jari/meja bersih
      var trimX = Math.max(1, Math.round((xSpan.end - xSpan.start) * 0.015));
      var trimY = Math.max(1, Math.round((ySpan.end - ySpan.start) * 0.012));
      var x0 = xSpan.start > 2 ? Math.min(xSpan.end - 4, xSpan.start + trimX) : 0;
      var x1 = xSpan.end < pw - 3 ? Math.max(x0 + 4, xSpan.end - trimX) : pw - 1;
      var y0 = ySpan.start > 2 ? Math.min(ySpan.end - 4, ySpan.start + trimY) : 0;
      var y1 = ySpan.end < ph - 3 ? Math.max(y0 + 4, ySpan.end - trimY) : ph - 1;

      var cwRatio = (x1 - x0 + 1) / pw;
      var chRatio = (y1 - y0 + 1) / ph;
      if (cwRatio < 0.30 || chRatio < 0.30) return full;
      if (cwRatio > 0.95 && chRatio > 0.95) return full;

      var sx = Math.max(0, Math.floor((x0 / pw) * srcW));
      var sy = Math.max(0, Math.floor((y0 / ph) * srcH));
      var sw = Math.min(srcW - sx, Math.ceil(((x1 - x0 + 1) / pw) * srcW));
      var sh = Math.min(srcH - sy, Math.ceil(((y1 - y0 + 1) / ph) * srcH));
      if (sw < 120 || sh < 120) return full;

      return { sx: sx, sy: sy, sw: sw, sh: sh, cropped: true };
    } catch (e) {
      return full;
    }
  }

  function preprocessImageForOCR(dataUrl, mode) {
    var procMode = mode || 'soft';
    return new Promise(function (resolve) {
      var img = new Image();
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var bounds = detectPaperBounds(img);
          var srcW = bounds.sw;
          var srcH = bounds.sh;
          if (!srcW || !srcH) { resolve(dataUrl); return; }

          // Normalisasi resolusi optimal agar teks struk thermal tajam untuk Tesseract LSTM
          var targetMax = procMode === 'clean' ? 1450 : 1600;
          var scale = 1;
          if (Math.max(srcW, srcH) > targetMax) {
            scale = targetMax / Math.max(srcW, srcH);
          } else if (Math.max(srcW, srcH) < 1000) {
            scale = Math.min(2, 1200 / Math.max(srcW, srcH));
          }
          var w = Math.max(1, Math.round(srcW * scale));
          var h = Math.max(1, Math.round(srcH * scale));
          var pad = 24;

          var canvas = document.createElement('canvas');
          canvas.width = w + pad * 2;
          canvas.height = h + pad * 2;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, bounds.sx, bounds.sy, srcW, srcH, pad, pad, w, h);

          // Mode 'clean' meniru resize bersih seperti page-printer.html + auto-crop kertas
          if (procMode === 'clean') {
            resolve(canvas.toDataURL('image/png'));
            return;
          }

          var imgData = ctx.getImageData(pad, pad, w, h);
          var d = imgData.data;
          var len = w * h;
          var gray = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            var p = i * 4;
            gray[i] = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
          }

          // Estimasi peta pencahayaan latar lokal (menghilangkan bayangan HP pada kertas struk)
          var r = Math.max(12, Math.min(34, Math.round(Math.min(w, h) * 0.035)));
          var tmp = new Float32Array(len);
          var bg = new Float32Array(len);

          var rowPrefix = new Float32Array(w + 1);
          for (var y = 0; y < h; y++) {
            var rowOff = y * w;
            rowPrefix[0] = 0;
            for (var x = 0; x < w; x++) {
              rowPrefix[x + 1] = rowPrefix[x] + gray[rowOff + x];
            }
            for (var x2 = 0; x2 < w; x2++) {
              var x0 = Math.max(0, x2 - r);
              var x1 = Math.min(w - 1, x2 + r);
              tmp[rowOff + x2] = (rowPrefix[x1 + 1] - rowPrefix[x0]) / (x1 - x0 + 1);
            }
          }

          var colPrefix = new Float32Array(h + 1);
          for (var cx = 0; cx < w; cx++) {
            colPrefix[0] = 0;
            for (var cy = 0; cy < h; cy++) {
              colPrefix[cy + 1] = colPrefix[cy] + tmp[cy * w + cx];
            }
            for (var cy2 = 0; cy2 < h; cy2++) {
              var y0 = Math.max(0, cy2 - r);
              var y1 = Math.min(h - 1, cy2 + r);
              bg[cy2 * w + cx] = (colPrefix[y1 + 1] - colPrefix[y0]) / (y1 - y0 + 1);
            }
          }

          // Grayscale lembut anti-bayangan (tanpa pemotongan hitam-putih keras yang merusak huruf tipis)
          var lowCut = procMode === 'bold' ? 128 : 108;
          var highCut = procMode === 'bold' ? 228 : 236;
          var span = Math.max(1, highCut - lowCut);
          var outGray = new Uint8Array(len);
          for (var k = 0; k < len; k++) {
            var localBg = bg[k] < 28 ? 28 : bg[k];
            var norm = (gray[k] / localBg) * 246;
            var val;
            if (norm <= lowCut) {
              val = 0;
            } else if (norm >= highCut) {
              val = 255;
            } else {
              val = Math.round(((norm - lowCut) / span) * 255);
            }
            outGray[k] = val;
          }

          // Mode 'bold': penebalan halus 3x3 khusus tinta dot-matrix thermal yang sangat tipis/pudar
          if (procMode === 'bold') {
            var boldGray = new Uint8Array(len);
            for (var by = 0; by < h; by++) {
              var bOff = by * w;
              for (var bx = 0; bx < w; bx++) {
                var bi = bOff + bx;
                var c = outGray[bi];
                if (bx > 0 && bx < w - 1 && by > 0 && by < h - 1 && c > 20) {
                  var mnN = c;
                  var n1 = outGray[bi - 1];
                  var n2 = outGray[bi + 1];
                  var n3 = outGray[bi - w];
                  var n4 = outGray[bi + w];
                  if (n1 < mnN) mnN = n1;
                  if (n2 < mnN) mnN = n2;
                  if (n3 < mnN) mnN = n3;
                  if (n4 < mnN) mnN = n4;
                  boldGray[bi] = Math.round(0.68 * c + 0.32 * mnN);
                } else {
                  boldGray[bi] = c;
                }
              }
            }
            outGray = boldGray;
          }

          for (var m = 0; m < len; m++) {
            var v = outGray[m];
            var idx = m * 4;
            d[idx] = v;
            d[idx + 1] = v;
            d[idx + 2] = v;
            d[idx + 3] = 255;
          }

          ctx.putImageData(imgData, pad, pad);
          resolve(canvas.toDataURL('image/png'));
        } catch (err) {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    });
  }

  function parseIndoMoney(token) {
    var s = String(token || '').toLowerCase().replace(/rp\.?/g, '').trim();
    if (!s) return 0;
    // Perbaiki salah baca OCR umum di dalam token nominal (O->0, l/I->1)
    s = s.replace(/[oO]/g, '0').replace(/[lI|]/g, '1');
    var mult = 1;
    if (/(k|rb|ribu)$/.test(s)) {
      mult = 1000;
      s = s.replace(/(k|rb|ribu)$/, '').trim();
    }
    if (mult === 1000) {
      var f = parseFloat(s.replace(',', '.'));
      return isNaN(f) ? 0 : Math.round(f * 1000);
    }
    var digits = s.replace(/[.,;'\s]/g, '');
    var n = parseInt(digits, 10);
    return isNaN(n) ? 0 : n;
  }

  function cleanOcrLineForParsing(rawLine) {
    return String(rawLine || '')
      .replace(/[×✕✖]/g, ' x ')
      // Gabungkan ribuan/angka berspasi pada struk thermal: "8. 200" -> "8.200", "13. 30" -> "13.30"
      .replace(/(\d{1,3})\s*[.,;']\s+(\d{2,3})(?!\d)/g, '$1.$2')
      .replace(/(\d{1,3})\s*[.,;']\s+(\d{2,3})(?!\d)/g, '$1.$2')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripItemNumberPrefix(text) {
    return String(text || '')
      .replace(/^\s*(?:\d{1,2}|[Il|])\s*[.)\-:]\s+/, '')
      .replace(/^\s*[-•*]\s+/, '')
      .trim();
  }

  function cleanSupplierName(rawHeader) {
    var cleaned = String(rawHeader || '').replace(/[^a-zA-Z0-9\s.&-]/g, ' ').replace(/\s+/g, ' ').trim();
    // Buang karakter sampah pendek di awal baris hasil noise tepi kertas (misal "4 i JR CELL" -> "JR CELL")
    cleaned = cleaned.replace(/^(?:[0-9]{1,2}\s+)?(?:[a-zA-Z0-9]\s+){1,2}(?=[A-Za-z]{2,})/, '').trim();
    return cleaned;
  }

  function parseReceiptTextFallback(rawText) {
    var lines = String(rawText || '')
      .split(/\r?\n/)
      .map(cleanOcrLineForParsing)
      .filter(Boolean);

    var ignoreRe = /\b(total|sub\s*total|grand\s*total|tunai|cash|kembalian|kembali|bayar|diskon|discount|terima\s*kasih|nota\s*no|nomor|no\.?\s*inv|inv\s*\d+|invoice|tanggal|tgl|customer|pelanggan|kasir|cashier|operator|telp|hp\.?|wa\b|whatsapp|jl\.|jalan|alamat|pasar|hormat\s*kami|tanda\s*terima|harga\s*sewaktu|dapat\s*berubah|program\s*provider|sesuai\s*program)\b/i;
    var itemTotalLineRe = /^item\s*[:=]?\s*\d+\s*$/i;
    var storeHintRe = /\b(cell|cel|konter|counter|grosir|toko|reload|server|pulsa|mart|store|kom|comm|jaya|abadi|makmur)\b/i;

    var supplier = '';
    var fallbackSupplier = '';
    var items = [];
    var pendingItemName = '';

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];

      // Deteksi nama supplier di bagian atas struk (sebelum daftar barang)
      if (!supplier && i < 6 && items.length === 0) {
        var cleanHeader = cleanSupplierName(line);
        var alphaCount = (cleanHeader.match(/[a-zA-Z]/g) || []).length;
        var hasLongNum = /\d{4,}/.test(cleanHeader);
        if (cleanHeader.length >= 4 && alphaCount >= 4 && !hasLongNum && !ignoreRe.test(cleanHeader)) {
          if (storeHintRe.test(cleanHeader)) {
            supplier = cleanHeader;
          } else if (!fallbackSupplier && (alphaCount / cleanHeader.length) >= 0.65 && cleanHeader.split(/\s+/).every(function (w) { return w.length >= 2; })) {
            fallbackSupplier = cleanHeader;
          }
        }
      }

      if (ignoreRe.test(line) || itemTotalLineRe.test(line)) {
        pendingItemName = '';
        continue;
      }
      // Lewati garis pemisah dekoratif (=====, -----, .....)
      if (/^[\s=\-_*.:~#+=]{4,}$/.test(line)) {
        pendingItemName = '';
        continue;
      }

      // Pattern A: Format perkalian 1 baris ATAU 2 baris thermal ("6 pcs X 8.200  49.200" dengan nama di baris sebelumnya "1. TSEL 7GB 1H")
      var mMult = line.match(/(?:^|\s)(\d{1,4})\s*(?:pcs|pes|pos|pc|bh|biji|box|kotak|lsn|pak|pack|strip|lbr|krt)?\s*[xX*@]\s*(?:rp\.?\s*)?(\d[\d.,;']*(?:k|rb)?)(?:\s*[=:]?\s*(?:rp\.?\s*)?(\d[\d.,;']*(?:k|rb)?))?/i);
      if (mMult) {
        var qty = Math.max(1, parseInt(mMult[1], 10) || 1);
        var price = parseIndoMoney(mMult[2]);
        var lineSubtotal = mMult[3] ? parseIndoMoney(mMult[3]) : 0;

        // Validasi silang qty * price = subtotal (pulihkan harga jika salah satu digit agak pudar)
        if (lineSubtotal >= 500) {
          var expected = qty * price;
          if (price < 100 || Math.abs(expected - lineSubtotal) > Math.max(500, lineSubtotal * 0.05)) {
            if (lineSubtotal % qty === 0 && (lineSubtotal / qty) >= 500) {
              price = Math.round(lineSubtotal / qty);
            } else if (price >= 500 && lineSubtotal % price === 0) {
              qty = Math.max(1, Math.round(lineSubtotal / price));
            }
          }
        }

        var namePart = stripItemNumberPrefix(
          line
            .replace(mMult[0], ' ')
            .replace(/(?:rp\.?\s*)?\d[\d.,;']{2,}(?:k|rb)?\s*$/i, '')
            .replace(/[=:\-]+/g, ' ')
            .trim()
        );
        var nameAlpha = (namePart.match(/[a-zA-Z]/g) || []).length;

        // Jika baris perkalian tidak memuat nama barang (format struk thermal 2 baris), ambil dari baris atasnya
        if (nameAlpha < 2 && pendingItemName) {
          namePart = pendingItemName;
          nameAlpha = (namePart.match(/[a-zA-Z]/g) || []).length;
        }

        if (nameAlpha >= 2 && price >= 100) {
          items.push({ rawName: namePart, qty: qty, unitPrice: price, subtotal: qty * price });
          pendingItemName = '';
          continue;
        }
      }

      // Pattern A2: Baris qty + harga + subtotal pada struk 2 baris ketika tanda "X" terlewat oleh OCR ("6 pcs 8.200 49.200")
      if (pendingItemName) {
        var mNoX = line.match(/^(\d{1,4})\s*(?:pcs|pes|pos|pc|bh|biji|box|kotak|lsn|pak|pack|strip|lbr|krt)\s+(?:rp\.?\s*)?(\d[\d.,;']{2,}(?:k|rb)?)(?:\s+(?:rp\.?\s*)?(\d[\d.,;']{2,}(?:k|rb)?))?$/i);
        if (mNoX) {
          var qty2 = Math.max(1, parseInt(mNoX[1], 10) || 1);
          var pr2 = parseIndoMoney(mNoX[2]);
          var sub2 = mNoX[3] ? parseIndoMoney(mNoX[3]) : 0;
          if (sub2 >= 500 && (pr2 < 100 || Math.abs(qty2 * pr2 - sub2) > Math.max(500, sub2 * 0.05))) {
            if (sub2 % qty2 === 0 && (sub2 / qty2) >= 500) pr2 = Math.round(sub2 / qty2);
          }
          if (pr2 >= 100) {
            items.push({ rawName: pendingItemName, qty: qty2, unitPrice: pr2, subtotal: qty2 * pr2 });
            pendingItemName = '';
            continue;
          }
        }
      }

      // Pattern B: Format kolom 1 baris ("Nama Barang   10   6.000   60.000")
      var mCols = line.match(/^([a-zA-Z0-9][a-zA-Z0-9\s\/.+_-]{2,}?)\s+(\d{1,4})\s+(?:pcs|pes|bh|box|lsn|pak)?\s*(?:rp\.?\s*)?(\d[\d.,;']{2,}(?:k|rb)?)(?:\s+(?:rp\.?\s*)?(\d[\d.,;']{2,}(?:k|rb)?))?$/i);
      if (mCols && !/^\d{1,4}\s*(?:pcs|pes|pos|pc|bh|box|pak)?\s*[xX*@]/i.test(mCols[1].trim())) {
        var nameB = stripItemNumberPrefix(mCols[1].trim());
        var qtyB = Math.max(1, parseInt(mCols[2], 10) || 1);
        var p1 = parseIndoMoney(mCols[3]);
        var p2 = mCols[4] ? parseIndoMoney(mCols[4]) : 0;
        var unitB = p1;
        if (p2 > 0 && Math.abs(qtyB * p1 - p2) <= Math.max(500, p2 * 0.05)) {
          unitB = p1;
        } else if (p2 > 0 && p2 % qtyB === 0 && (p2 / qtyB) >= 500) {
          unitB = Math.round(p2 / qtyB);
        } else if (p2 === 0 && qtyB > 1 && p1 >= qtyB * 500 && p1 % qtyB === 0) {
          unitB = Math.round(p1 / qtyB);
        }
        if ((nameB.match(/[a-zA-Z]/g) || []).length >= 2 && unitB >= 100) {
          items.push({ rawName: nameB, qty: qtyB, unitPrice: unitB, subtotal: qtyB * unitB });
          pendingItemName = '';
          continue;
        }
      }

      // Simpan kandidat nama barang untuk struk format 2 baris (contoh: "1. TSEL 7GB 1H")
      var cand = stripItemNumberPrefix(line);
      var candAlpha = (cand.match(/[a-zA-Z]/g) || []).length;
      var looksNumbered = /^\s*(?:\d{1,2}|[Il|])\s*[.)\-:]\s+/.test(line);
      if (candAlpha >= 3 && cand.length <= 60 && !/^\d{2,4}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(cand) && (looksNumbered || !/\d{5,}/.test(cand))) {
        pendingItemName = cand;
      }
    }

    return {
      engine: 'ocr-browser',
      supplier: supplier || fallbackSupplier,
      items: items,
      rawText: String(rawText || '').trim()
    };
  }

  async function scanWithServerOrStaticOCR(dataUrl) {
    // 1. Coba server-side Gemini Vision endpoint (/api/scan-nota)
    try {
      var res = await fetch('/api/scan-nota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg'
        })
      });
      var contentType = (res.headers.get('content-type') || '').toLowerCase();
      var isJson = contentType.indexOf('application/json') !== -1;

      if (res.ok && isJson) {
        return await res.json();
      }

      // Jika endpoint ada & mengembalikan error JSON nyata dari server/API, tampilkan langsung tanpa disembunyikan
      if (isJson && res.status !== 404 && res.status !== 405) {
        var errJson = await res.json().catch(function () { return {}; });
        throw new Error(errJson.error || ('Server gagal memproses nota (HTTP ' + res.status + ').'));
      }
      // Jika 404 / 405 non-JSON -> berarti hosting statis (misal GitHub Pages) tanpa server Node
    } catch (netErr) {
      if (netErr && netErr.message && netErr.message.indexOf('Failed to fetch') === -1 && netErr.message.indexOf('NetworkError') === -1) {
        throw netErr;
      }
    }

    // 2. Jalur OCR Browser (Tesseract.js PSM 6 seperti page-printer.html + auto-crop kertas)
    setStatus('<span class="ns-badge warn"><i class="fas fa-spinner fa-spin"></i> OCR Browser</span>', 'Memotong area kertas nota & menyiapkan mesin OCR (PSM 6)...');
    var Tesseract = await loadTesseractScript();

    var currentPassLabel = 'Membaca teks struk (tahap 1)...';
    var worker = null;
    try {
      worker = await Tesseract.createWorker('eng', 1, {
        logger: function (m) {
          if (m && m.status === 'recognizing text' && typeof m.progress === 'number') {
            setStatus(
              '<span class="ns-badge warn"><i class="fas fa-spinner fa-spin"></i> OCR Browser ' + Math.round(m.progress * 100) + '%</span>',
              currentPassLabel
            );
          }
        }
      });
      await worker.setParameters({
        tessedit_pageseg_mode: '6',
        preserve_interword_spaces: '1'
      });

      var runPass = async function (mode, label) {
        currentPassLabel = label;
        setStatus('<span class="ns-badge warn"><i class="fas fa-spinner fa-spin"></i> OCR Browser</span>', label);
        var preparedImg = await preprocessImageForOCR(dataUrl, mode);
        var resOcr = await worker.recognize(preparedImg);
        return parseReceiptTextFallback(resOcr && resOcr.data ? resOcr.data.text : '');
      };

      // Tahap 1: Auto-crop + anti-bayangan lembut (grayscale halus untuk Tesseract LSTM)
      var best = await runPass('soft', 'Membaca nota (tahap 1 — auto-crop + anti bayangan)...');

      // Tahap 2: Jika belum dapat barang, coba gambar bersih ala page-printer.html (auto-crop tanpa filter)
      if (!best.items || best.items.length === 0) {
        var cleanRes = await runPass('clean', 'Mencoba ulang dengan gambar bersih (tahap 2)...');
        if (cleanRes.items && cleanRes.items.length > (best.items ? best.items.length : 0)) {
          best = cleanRes;
        } else if (!best.supplier && cleanRes.supplier) {
          best.supplier = cleanRes.supplier;
        }
        if ((!best.items || best.items.length === 0) && cleanRes.rawText && cleanRes.rawText.length > (best.rawText || '').length) {
          best.rawText = cleanRes.rawText;
        }
      }

      // Tahap 3: Jika masih kosong (tinta thermal sangat tipis/pudar), coba penebalan huruf halus
      if (!best.items || best.items.length === 0) {
        var boldRes = await runPass('bold', 'Mencoba ulang dengan penebalan tinta tipis (tahap 3)...');
        if (boldRes.items && boldRes.items.length > (best.items ? best.items.length : 0)) {
          best = boldRes;
        } else if (!best.supplier && boldRes.supplier) {
          best.supplier = boldRes.supplier;
        }
        if ((!best.items || best.items.length === 0) && boldRes.rawText && boldRes.rawText.length > (best.rawText || '').length) {
          best.rawText = boldRes.rawText;
        }
      }

      return best;
    } finally {
      if (worker) {
        try { await worker.terminate(); } catch (e) {}
      }
    }
  }

  async function processImageDataUrl(dataUrl) {
    if (!dataUrl) return;
    state.isScanning = true;
    var applyBtn = document.getElementById('nsBtnApply');
    if (applyBtn) applyBtn.disabled = true;

    try {
      state.previewUrl = dataUrl;
      var imgEl = document.getElementById('nsPreviewImg');
      if (imgEl) imgEl.src = dataUrl;

      setStatus('<span class="ns-badge warn"><i class="fas fa-spinner fa-spin"></i> Membaca Nota...</span>', 'Mengekstrak nama supplier, daftar barang, qty, dan harga beli...');
      var data = await scanWithServerOrStaticOCR(dataUrl);

      state.supplier = data.supplier || '';
      state.rawOcrText = data.rawText || '';
      var supEl = document.getElementById('nsSupplierInput');
      if (supEl) supEl.value = state.supplier;
      var rawWrap = document.getElementById('nsRawOcrWrap');
      var rawPre = document.getElementById('nsRawOcrPre');
      if (rawWrap && rawPre) {
        if (state.rawOcrText) {
          rawPre.textContent = state.rawOcrText;
          rawWrap.style.display = 'block';
          rawWrap.open = false;
        } else {
          rawPre.textContent = '';
          rawWrap.style.display = 'none';
        }
      }

      var rawItems = Array.isArray(data.items) ? data.items : [];
      state.rows = rawItems.map(createRowFromScanned);

      var engineText = data.engine === 'gemini' ? 'AI Vision Akurat' : 'OCR Browser (Statis)';
      if (state.rows.length > 0) {
        setStatus(
          '<span class="ns-badge"><i class="fas fa-check-circle"></i> ' + escapeHtml(engineText) + '</span>',
          'Terdeteksi ' + state.rows.length + ' item barang. Silakan cek cepat atau edit jika perlu sebelum dimasukkan ke daftar pembelian.'
        );
      } else {
        setStatus(
          '<span class="ns-badge warn"><i class="fas fa-exclamation-circle"></i> ' + escapeHtml(engineText) + '</span>',
          'Tidak ada baris barang yang terbaca jelas. Coba foto tegak lurus tanpa bayangan HP, atau klik "Tambah Baris".'
        );
      }

      var resSec = document.getElementById('nsResultSection');
      if (resSec) resSec.style.display = 'flex';
      renderRows();
    } catch (err) {
      setStatus(
        '<span class="ns-badge err"><i class="fas fa-times-circle"></i> Gagal Scan</span>',
        (err && err.message) ? err.message : 'Gagal membaca foto nota.'
      );
      showMsg((err && err.message) ? err.message : 'Gagal membaca foto nota', 'error');
    } finally {
      state.isScanning = false;
      updateFooterSummary();
    }
  }

  async function handleFileSelect(ev) {
    var file = ev.target && ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    stopCamera();

    state.isScanning = true;
    var applyBtn = document.getElementById('nsBtnApply');
    if (applyBtn) applyBtn.disabled = true;

    try {
      setStatus('<span class="ns-badge warn"><i class="fas fa-spinner fa-spin"></i> Memproses Foto</span>', 'Mengompres & menyiapkan foto nota agar tajam...');
      var dataUrl = await compressImageToDataUrl(file);
      await processImageDataUrl(dataUrl);
    } catch (err) {
      state.isScanning = false;
      setStatus(
        '<span class="ns-badge err"><i class="fas fa-times-circle"></i> Gagal Foto</span>',
        (err && err.message) ? err.message : 'Gagal membaca file gambar.'
      );
      showMsg((err && err.message) ? err.message : 'Gagal membaca file gambar', 'error');
      updateFooterSummary();
    }
  }

  function buildProductOptionsHtml(selectedId) {
    var html = '<option value="__NEW__"' + (selectedId === '__NEW__' ? ' selected' : '') + '>➕ Buat sebagai Produk Baru</option>';
    var sorted = (state.products || []).filter(function (p) { return p && p.status !== 'deleted'; }).slice().sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    sorted.forEach(function (p) {
      var sel = p.id === selectedId ? ' selected' : '';
      html += '<option value="' + escapeHtml(p.id) + '"' + sel + '>' + escapeHtml(p.name) + ' (Stok: ' + Number(p.stock || 0) + ')</option>';
    });
    return html;
  }

  function buildCategoryOptionsHtml(selectedCatId) {
    var html = '<option value="">Tanpa kategori</option>';
    (state.categories || []).forEach(function (c) {
      var sel = c.id === selectedCatId ? ' selected' : '';
      html += '<option value="' + escapeHtml(c.id) + '"' + sel + '>' + escapeHtml(c.name || c.title || 'Kategori') + '</option>';
    });
    return html;
  }

  function renderRows() {
    var container = document.getElementById('nsRowsContainer');
    var countLabel = document.getElementById('nsRowsCountLabel');
    if (countLabel) countLabel.textContent = 'Daftar Barang Terdeteksi (' + state.rows.length + ')';
    if (!container) return;

    if (state.rows.length === 0) {
      container.innerHTML = '<div style="text-align:center;padding:1.25rem;color:var(--text-muted,#64748b);font-size:0.82rem;border:1px dashed var(--border-color,var(--border,#cbd5e1));border-radius:12px;">Belum ada baris barang. Foto nota ulang atau klik "+ Tambah Baris".</div>';
      updateFooterSummary();
      return;
    }

    container.innerHTML = state.rows.map(function (row, idx) {
      var isNew = row.matchedProductId === '__NEW__';
      var subtotal = (Number(row.qty) || 0) * (Number(row.unitPrice) || 0);
      var matchBadge = !isNew
        ? '<span class="ns-badge" style="font-size:0.65rem;"><i class="fas fa-link"></i> Produk Ada</span>'
        : '<span class="ns-badge warn" style="font-size:0.65rem;"><i class="fas fa-plus"></i> Produk Baru</span>';

      return [
        '<div class="ns-row-card' + (row.checked ? '' : ' unchecked') + '" data-idx="' + idx + '">',
        '  <div class="ns-row-top">',
        '    <label class="ns-row-check">',
        '      <input type="checkbox" class="ns-chk" data-idx="' + idx + '"' + (row.checked ? ' checked' : '') + '>',
        '      <span>#' + (idx + 1) + '</span>',
        '      ' + matchBadge,
        '      <span class="ns-raw-tag" title="' + escapeHtml(row.rawName) + '">' + escapeHtml(row.rawName || 'Baris manual') + '</span>',
        '    </label>',
        '    <button type="button" class="ns-del-btn" data-idx="' + idx + '" title="Hapus baris"><i class="fas fa-trash"></i></button>',
        '  </div>',
        '  <div>',
        '    <label class="ns-label">Cocokkan Produk Toko</label>',
        '    <select class="ns-select ns-prod-sel" data-idx="' + idx + '">' + buildProductOptionsHtml(row.matchedProductId) + '</select>',
        '  </div>',
        isNew ? [
          '  <div class="ns-new-fields">',
          '    <div>',
          '      <label class="ns-label">Nama Produk Baru *</label>',
          '      <input type="text" class="ns-input ns-new-name" data-idx="' + idx + '" value="' + escapeHtml(row.newName) + '" placeholder="Nama produk">',
          '    </div>',
          '    <div>',
          '      <label class="ns-label">Harga Jual Umum *</label>',
          '      <input type="number" class="ns-input ns-sell-price" data-idx="' + idx + '" min="0" value="' + (Number(row.sellingPrice) || '') + '" placeholder="0">',
          '    </div>',
          '  </div>',
          state.categories && state.categories.length > 0 ? [
            '  <div>',
            '    <label class="ns-label">Kategori Produk Baru</label>',
            '    <select class="ns-select ns-cat-sel" data-idx="' + idx + '">' + buildCategoryOptionsHtml(row.categoryId) + '</select>',
            '  </div>'
          ].join('') : ''
        ].join('') : '',
        '  <div class="ns-grid-3">',
        '    <div>',
        '      <label class="ns-label">Qty *</label>',
        '      <input type="number" class="ns-input ns-qty" data-idx="' + idx + '" min="1" value="' + (Number(row.qty) || 1) + '">',
        '    </div>',
        '    <div>',
        '      <label class="ns-label">Harga Beli/pcs *</label>',
        '      <input type="number" class="ns-input ns-price" data-idx="' + idx + '" min="0" value="' + (Number(row.unitPrice) || '') + '" placeholder="0">',
        '    </div>',
        '    <div>',
        '      <label class="ns-label">Subtotal</label>',
        '      <div class="ns-subtotal-pill" id="nsSub_' + idx + '">' + formatRupiah(subtotal) + '</div>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');
    }).join('');

    container.querySelectorAll('.ns-chk').forEach(function (el) {
      el.onchange = function () {
        var i = Number(this.dataset.idx);
        if (state.rows[i]) state.rows[i].checked = this.checked;
        var card = this.closest('.ns-row-card');
        if (card) card.classList.toggle('unchecked', !this.checked);
        updateFooterSummary();
      };
    });

    container.querySelectorAll('.ns-del-btn').forEach(function (el) {
      el.onclick = function () {
        var i = Number(this.dataset.idx);
        state.rows.splice(i, 1);
        renderRows();
      };
    });

    container.querySelectorAll('.ns-prod-sel').forEach(function (el) {
      el.onchange = function () {
        var i = Number(this.dataset.idx);
        var row = state.rows[i];
        if (!row) return;
        row.matchedProductId = this.value;
        if (this.value !== '__NEW__') {
          var p = (state.products || []).find(function (x) { return x.id === row.matchedProductId; });
          if (p) {
            row.sellingPrice = Number(p.sellingPrice || 0);
            row.resellerPrice = Number(p.resellerPrice || 0);
            if (!row.unitPrice && p.costPrice) row.unitPrice = Number(p.costPrice || 0);
          }
        } else {
          if (!row.sellingPrice && row.unitPrice) row.sellingPrice = suggestSellingPrice(row.unitPrice);
        }
        renderRows();
      };
    });

    container.querySelectorAll('.ns-new-name').forEach(function (el) {
      el.oninput = function () {
        var i = Number(this.dataset.idx);
        if (state.rows[i]) state.rows[i].newName = this.value;
      };
    });

    container.querySelectorAll('.ns-sell-price').forEach(function (el) {
      el.oninput = function () {
        var i = Number(this.dataset.idx);
        if (state.rows[i]) state.rows[i].sellingPrice = parseInt(this.value, 10) || 0;
      };
    });

    container.querySelectorAll('.ns-cat-sel').forEach(function (el) {
      el.onchange = function () {
        var i = Number(this.dataset.idx);
        if (state.rows[i]) state.rows[i].categoryId = this.value;
      };
    });

    container.querySelectorAll('.ns-qty').forEach(function (el) {
      el.oninput = function () {
        var i = Number(this.dataset.idx);
        if (!state.rows[i]) return;
        state.rows[i].qty = Math.max(0, parseInt(this.value, 10) || 0);
        var subEl = document.getElementById('nsSub_' + i);
        if (subEl) subEl.textContent = formatRupiah(state.rows[i].qty * (Number(state.rows[i].unitPrice) || 0));
        updateFooterSummary();
      };
    });

    container.querySelectorAll('.ns-price').forEach(function (el) {
      el.oninput = function () {
        var i = Number(this.dataset.idx);
        if (!state.rows[i]) return;
        state.rows[i].unitPrice = Math.max(0, parseInt(this.value, 10) || 0);
        var subEl = document.getElementById('nsSub_' + i);
        if (subEl) subEl.textContent = formatRupiah((Number(state.rows[i].qty) || 0) * state.rows[i].unitPrice);
        updateFooterSummary();
      };
    });

    updateFooterSummary();
  }

  function updateFooterSummary() {
    var selected = state.rows.filter(function (r) { return r.checked; });
    var totalNominal = selected.reduce(function (s, r) {
      return s + ((Number(r.qty) || 0) * (Number(r.unitPrice) || 0));
    }, 0);
    var countEl = document.getElementById('nsFooterCount');
    var totalEl = document.getElementById('nsFooterTotal');
    var btn = document.getElementById('nsBtnApply');
    if (countEl) countEl.textContent = selected.length + ' item dipilih';
    if (totalEl) totalEl.textContent = formatRupiah(totalNominal);
    if (btn) btn.disabled = state.isScanning || selected.length === 0;
  }

  function applySelectedRows() {
    var selectedEntries = state.rows
      .map(function (r, idx) { return { row: r, rowNo: idx + 1 }; })
      .filter(function (entry) { return entry.row.checked; });
    if (selectedEntries.length === 0) {
      showMsg('Pilih minimal 1 barang untuk dimasukkan', 'warning');
      return;
    }

    var prepared = [];
    for (var i = 0; i < selectedEntries.length; i++) {
      var r = selectedEntries[i].row;
      var rowNo = selectedEntries[i].rowNo;
      var qty = Math.round(Number(r.qty) || 0);
      var hargaBeli = Math.round(Number(r.unitPrice) || 0);
      if (qty < 1 || hargaBeli < 1) {
        showMsg('Baris #' + rowNo + ': Qty dan Harga Beli harus lebih dari 0', 'error');
        return;
      }

      if (r.matchedProductId === '__NEW__') {
        var nm = String(r.newName || r.rawName || '').trim();
        var sell = Math.round(Number(r.sellingPrice) || 0);
        if (!nm) {
          showMsg('Baris #' + rowNo + ': Nama produk baru wajib diisi', 'error');
          return;
        }
        if (sell < 1) {
          showMsg('Baris #' + rowNo + ': Harga jual produk baru wajib diisi', 'error');
          return;
        }
        var catObj = (state.categories || []).find(function (c) { return c.id === r.categoryId; });
        prepared.push({
          isNewProduct: true,
          productId: 'NEW_' + Date.now() + '_' + i,
          productName: nm,
          qty: qty,
          hargaBeli: hargaBeli,
          sellingPrice: sell,
          resellerPrice: 0,
          categoryId: r.categoryId || null,
          categoryName: catObj ? (catObj.name || catObj.title || '') : ''
        });
      } else {
        var prod = (state.products || []).find(function (p) { return p.id === r.matchedProductId; });
        if (!prod) {
          showMsg('Baris #' + rowNo + ': Produk toko tidak ditemukan', 'error');
          return;
        }
        prepared.push({
          isNewProduct: false,
          productId: prod.id,
          productName: prod.name,
          qty: qty,
          hargaBeli: hargaBeli,
          sellingPrice: Number(prod.sellingPrice || 0),
          resellerPrice: Number(prod.resellerPrice || 0),
          categoryId: prod.categoryId || null,
          categoryName: prod.category || ''
        });
      }
    }

    var cb = state.onApply;
    var supplierName = String(state.supplier || '').trim();
    closeModal();
    if (typeof cb === 'function') {
      cb({ supplier: supplierName, items: prepared });
    }
  }

  function open(options) {
    var opts = options || {};
    stopCamera();
    state.products = Array.isArray(opts.products) ? opts.products : [];
    state.categories = Array.isArray(opts.categories) ? opts.categories : [];
    state.onApply = typeof opts.onApply === 'function' ? opts.onApply : null;
    state.rows = [];
    state.supplier = '';
    state.rawOcrText = '';
    state.isScanning = false;

    var modal = ensureModal();
    var previewWrap = document.getElementById('nsPreviewWrap');
    var resSec = document.getElementById('nsResultSection');
    var supInput = document.getElementById('nsSupplierInput');
    var rawWrap = document.getElementById('nsRawOcrWrap');
    if (previewWrap) previewWrap.classList.remove('show');
    if (resSec) resSec.style.display = 'none';
    if (supInput) supInput.value = '';
    if (rawWrap) rawWrap.style.display = 'none';
    renderRows();
    modal.classList.add('active');
  }

  global.NotaScanner = {
    open: open,
    close: closeModal
  };
})(window);
