/* ============================================================================
 * WebPOS — Modul Cetak Label Barcode & Harga Rak (Offline Code 128B SVG)
 * File: js/barcode-label.js
 * - Standalone & non-destruktif (otomatis injeksi tombol di Produk & Laporan Stok)
 * - 100% Offline (Code 128B SVG murni tanpa CDN eksternal)
 * - Mendukung Kertas A4 (3 kolom / 4 kolom) & Roll Thermal 58mm via cetak iframe aman
 * - Multi-tenant aman (data produk & nama toko otomatis sesuai toko aktif)
 * ============================================================================ */
(function initWebPOSBarcodeLabel() {
  if (window.WebPOSBarcodeLabel) return;

  var MODAL_ID = 'wposBarcodeModal';
  var STYLE_ID = 'wposBarcodeStyle';
  var BTN_ID = 'btnOpenBarcodeLabel';
  var FRAME_ID = 'wposBarcodePrintFrame';

  // Pola modul resmi ISO/IEC 15417 Code 128 (0..106)
  var CODE128_PATTERNS = [
    '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
    '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
    '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
    '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
    '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
    '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
    '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
    '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
    '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
    '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
    '114131','311141','411131','211412','211214','211232','2331112'
  ];

  var state = {
    isOpen: false,
    isLoading: false,
    products: [],
    categoriesMap: {},
    selectedQty: {}, // { productId: count }
    searchQuery: '',
    categoryFilter: '',
    filterMode: 'all', // all | selected
    paperFormat: 'a4_3', // a4_3 | a4_4 | thermal_58
    showStoreName: true,
    showPrice: true,
    showCodeText: true,
    showCutBorder: true
  };

  function escHtml(str) {
    if (window.Utils && typeof window.Utils.escapeHtml === 'function') {
      return window.Utils.escapeHtml(String(str == null ? '' : str));
    }
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRp(num) {
    var n = Math.round(Number(num) || 0);
    return 'Rp ' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function getStoreName() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreName === 'function') {
        var n = window.WebPOSTenant.getStoreName();
        if (n) return n;
      }
    } catch (e) {}
    return localStorage.getItem('webpos_store_name') || 'HIFZI CELL';
  }

  function notify(msg, type) {
    try {
      if (window.Utils && typeof window.Utils.showToast === 'function') {
        window.Utils.showToast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var old = document.getElementById('wposBarcodeToast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'wposBarcodeToast';
    var bg = type === 'error' ? '#dc2626' : (type === 'success' ? '#059669' : (type === 'warning' ? '#d97706' : '#1e293b'));
    el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:99999;background:' + bg + ';color:#fff;padding:10px 18px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,.25);max-width:90vw;text-align:center;';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function() { if (el && el.parentNode) el.remove(); }, 3000);
  }

  function getProductBarcodeValue(p) {
    var raw = String(p.barcode || p.code || '').trim();
    if (!raw) {
      raw = String(p.id || 'PRD').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12).toUpperCase() || 'PRD001';
    }
    var clean = '';
    for (var i = 0; i < raw.length; i++) {
      var cc = raw.charCodeAt(i);
      if (cc >= 32 && cc <= 126) clean += raw.charAt(i);
    }
    return clean || 'PRD001';
  }

  function getProductSellPrice(p) {
    var val = p.sellingPrice !== undefined ? p.sellingPrice : (p.price !== undefined ? p.price : 0);
    return Math.max(0, Math.round(Number(val) || 0));
  }

  // ---------------- CODE 128B SVG GENERATOR ----------------
  function encodeCode128B(text) {
    var safe = String(text || '0000');
    var codes = [104]; // Start Code B
    var checksum = 104;
    for (var i = 0; i < safe.length; i++) {
      var ch = safe.charCodeAt(i);
      if (ch < 32 || ch > 126) continue;
      var val = ch - 32;
      codes.push(val);
      checksum += val * (codes.length - 1);
    }
    if (codes.length === 1) {
      codes.push(16); // '0'
      checksum += 16;
    }
    codes.push(checksum % 103);
    codes.push(106); // Stop
    return codes;
  }

  function renderBarcodeSvg(text, barHeight) {
    var codes = encodeCode128B(text);
    var h = barHeight || 42;
    var quiet = 10;
    var x = quiet;
    var rects = [];

    for (var i = 0; i < codes.length; i++) {
      var pat = CODE128_PATTERNS[codes[i]];
      if (!pat) continue;
      for (var j = 0; j < pat.length; j++) {
        var w = parseInt(pat.charAt(j), 10);
        if (j % 2 === 0) {
          rects.push('<rect x="' + x + '" y="0" width="' + w + '" height="' + h + '" fill="#000"/>');
        }
        x += w;
      }
    }
    var totalW = x + quiet;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + totalW + ' ' + h + '" preserveAspectRatio="none" style="width:100%;height:' + h + 'px;display:block;shape-rendering:crispEdges;">' +
      '<rect x="0" y="0" width="' + totalW + '" height="' + h + '" fill="#fff"/>' +
      rects.join('') +
      '</svg>';
  }

  // ---------------- STYLES ----------------
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.toast-container,#toastContainer{z-index:10060 !important;}',
      '.wpos-bc-btn{border-color:#0284c7 !important;color:#0284c7 !important;font-weight:700 !important;}',
      '.wpos-bc-btn:hover{background:#0284c7 !important;color:#fff !important;}',
      'body.dark-mode .wpos-bc-btn,[data-theme="dark"] .wpos-bc-btn{border-color:#38bdf8 !important;color:#38bdf8 !important;}',
      'body.dark-mode .wpos-bc-btn:hover,[data-theme="dark"] .wpos-bc-btn:hover{background:#0284c7 !important;color:#fff !important;}',

      '.wpos-bc-overlay{position:fixed;inset:0;z-index:9996;background:rgba(15,23,42,.64);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}',
      '.wpos-bc-overlay.active{display:flex;}',
      '.wpos-bc-dialog{width:100%;max-width:980px;max-height:92dvh;background:var(--bg-surface,#ffffff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;animation:wposBcFade .18s ease-out;}',
      '@keyframes wposBcFade{from{opacity:0;transform:translateY(8px) scale(.985);}to{opacity:1;transform:translateY(0) scale(1);}}',

      '.wpos-bc-header{padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--bg-surface,#ffffff);flex-shrink:0;}',
      '.wpos-bc-title-wrap{display:flex;align-items:center;gap:11px;min-width:0;}',
      '.wpos-bc-icon{width:38px;height:38px;border-radius:11px;background:rgba(2,132,199,.12);color:#0284c7;display:flex;align-items:center;justify-content:center;font-size:17px;flex-shrink:0;}',
      '.wpos-bc-title{margin:0;font-size:16px;font-weight:800;line-height:1.25;color:var(--text-main,#0f172a);}',
      '.wpos-bc-sub{margin:2px 0 0;font-size:12px;color:var(--text-muted,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.wpos-bc-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:transparent;color:var(--text-muted,#64748b);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;}',
      '.wpos-bc-close:hover{background:rgba(239,68,68,.1);color:#ef4444;border-color:rgba(239,68,68,.3);}',

      '.wpos-bc-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px 18px;display:flex;flex-direction:column;gap:12px;background:var(--bg-body,#f8fafc);}',

      '.wpos-bc-config{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px;display:grid;grid-template-columns:1.25fr 1fr;gap:12px;align-items:start;}',
      '.wpos-bc-opt-group{display:flex;flex-direction:column;gap:8px;}',
      '.wpos-bc-lbl{font-size:11.5px;font-weight:800;color:var(--text-muted,#64748b);text-transform:uppercase;letter-spacing:.03em;}',
      '.wpos-bc-select{width:100%;height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;font-weight:600;}',
      '.wpos-bc-checks{display:flex;flex-wrap:wrap;gap:8px;}',
      '.wpos-bc-check{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--text-main,#0f172a);padding:5px 9px;border-radius:8px;border:1px solid var(--border,#e2e8f0);background:var(--bg-body,#f8fafc);cursor:pointer;user-select:none;}',
      '.wpos-bc-check input{accent-color:#0284c7;width:14px;height:14px;cursor:pointer;}',

      '.wpos-bc-preview-box{background:var(--bg-body,#f1f5f9);border:1px dashed var(--border,#cbd5e1);border-radius:12px;padding:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;}',
      '.wpos-bc-sample{background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;width:100%;max-width:220px;text-align:center;box-shadow:0 4px 12px rgba(15,23,42,.08);}',
      '.wpos-bc-sample.cut{border-style:dashed;border-color:#94a3b8;}',
      '.wpos-bc-sample-store{font-size:9px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#475569;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.wpos-bc-sample-name{font-size:11px;font-weight:800;color:#0f172a;line-height:1.2;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}',
      '.wpos-bc-sample-code{font-size:9.5px;font-family:monospace;color:#334155;margin-top:2px;letter-spacing:.06em;}',
      '.wpos-bc-sample-price{font-size:13px;font-weight:900;color:#0f172a;margin-top:3px;}',

      '.wpos-bc-toolbar{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:11px 12px;display:flex;flex-direction:column;gap:9px;}',
      '.wpos-bc-search-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}',
      '.wpos-bc-search-wrap{flex:1;min-width:180px;position:relative;display:flex;align-items:center;}',
      '.wpos-bc-search-wrap i{position:absolute;left:12px;color:var(--text-muted,#64748b);font-size:13px;pointer-events:none;}',
      '.wpos-bc-input{width:100%;height:38px;padding:0 12px 0 34px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;outline:none;box-sizing:border-box;}',
      '.wpos-bc-input:focus{border-color:#0284c7;box-shadow:0 0 0 3px rgba(2,132,199,.15);}',
      '.wpos-bc-actions-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.wpos-bc-tabs{display:flex;gap:6px;flex-wrap:wrap;}',
      '.wpos-bc-tab{padding:5px 11px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:transparent;color:var(--text-muted,#64748b);font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-bc-tab.active{background:#0284c7;color:#fff;border-color:#0284c7;}',
      '.wpos-bc-mini-btns{display:flex;gap:6px;flex-wrap:wrap;}',
      '.wpos-bc-mbtn{padding:5px 10px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:11.5px;font-weight:700;cursor:pointer;}',
      '.wpos-bc-mbtn:hover{border-color:#0284c7;color:#0284c7;}',

      '.wpos-bc-list{display:flex;flex-direction:column;gap:7px;}',
      '.wpos-bc-row{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.wpos-bc-row.selected{border-color:#0284c7;background:rgba(2,132,199,.04);}',
      '.wpos-bc-row-left{display:flex;align-items:center;gap:10px;flex:1;min-width:190px;cursor:pointer;}',
      '.wpos-bc-row-left input{width:17px;height:17px;accent-color:#0284c7;flex-shrink:0;cursor:pointer;}',
      '.wpos-bc-row-name{font-size:13.5px;font-weight:800;color:var(--text-main,#0f172a);line-height:1.25;}',
      '.wpos-bc-row-meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:3px;font-size:11px;color:var(--text-muted,#64748b);}',
      '.wpos-bc-chip{padding:2px 6px;border-radius:6px;background:var(--bg-body,#f1f5f9);font-weight:600;}',
      '.wpos-bc-stepper{display:inline-flex;align-items:center;border:1px solid var(--border,#cbd5e1);border-radius:9px;overflow:hidden;background:var(--bg-surface,#ffffff);}',
      '.wpos-bc-step{width:32px;height:34px;border:none;background:var(--bg-body,#f1f5f9);color:var(--text-main,#0f172a);font-size:15px;font-weight:800;cursor:pointer;}',
      '.wpos-bc-qty{width:52px;height:34px;border:none;text-align:center;font-size:13.5px;font-weight:800;background:transparent;color:var(--text-main,#0f172a);outline:none;-moz-appearance:textfield;}',
      '.wpos-bc-qty::-webkit-outer-spin-button,.wpos-bc-qty::-webkit-inner-spin-button{-webkit-appearance:none;margin:0;}',

      '.wpos-bc-footer{padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);background:var(--bg-surface,#ffffff);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;flex-shrink:0;}',
      '.wpos-bc-summary{font-size:12.5px;font-weight:700;color:var(--text-muted,#475569);}',
      '.wpos-bc-fbtn{height:38px;padding:0 15px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;}',
      '.wpos-bc-fbtn.primary{background:#0284c7;border-color:#0284c7;color:#fff;}',
      '.wpos-bc-fbtn.primary:hover{background:#0369a1;}',
      '.wpos-bc-fbtn.primary:disabled{opacity:.5;cursor:not-allowed;}',

      'body.dark-mode .wpos-bc-dialog,[data-theme="dark"] .wpos-bc-dialog,body.dark-mode .wpos-bc-header,[data-theme="dark"] .wpos-bc-header,body.dark-mode .wpos-bc-footer,[data-theme="dark"] .wpos-bc-footer{background:#1e293b;color:#f1f5f9;border-color:#334155;}',
      'body.dark-mode .wpos-bc-body,[data-theme="dark"] .wpos-bc-body{background:#0f172a;}',
      'body.dark-mode .wpos-bc-config,[data-theme="dark"] .wpos-bc-config,body.dark-mode .wpos-bc-toolbar,[data-theme="dark"] .wpos-bc-toolbar,body.dark-mode .wpos-bc-row,[data-theme="dark"] .wpos-bc-row{background:#1e293b;border-color:#334155;}',
      'body.dark-mode .wpos-bc-input,[data-theme="dark"] .wpos-bc-input,body.dark-mode .wpos-bc-select,[data-theme="dark"] .wpos-bc-select,body.dark-mode .wpos-bc-check,[data-theme="dark"] .wpos-bc-check,body.dark-mode .wpos-bc-mbtn,[data-theme="dark"] .wpos-bc-mbtn,body.dark-mode .wpos-bc-chip,[data-theme="dark"] .wpos-bc-chip,body.dark-mode .wpos-bc-step,[data-theme="dark"] .wpos-bc-step,body.dark-mode .wpos-bc-fbtn,[data-theme="dark"] .wpos-bc-fbtn,body.dark-mode .wpos-bc-preview-box,[data-theme="dark"] .wpos-bc-preview-box{background:#0f172a;color:#e2e8f0;border-color:#334155;}',
      'body.dark-mode .wpos-bc-stepper,[data-theme="dark"] .wpos-bc-stepper{background:#0f172a;border-color:#334155;}',
      'body.dark-mode .wpos-bc-qty,[data-theme="dark"] .wpos-bc-qty{color:#f8fafc;}',

      '@media (max-width:720px){',
      '  .wpos-bc-overlay{padding:6px;}',
      '  .wpos-bc-dialog{max-height:95dvh;border-radius:14px;}',
      '  .wpos-bc-header,.wpos-bc-body,.wpos-bc-footer{padding:11px 12px;}',
      '  .wpos-bc-config{grid-template-columns:1fr;}',
      '  .wpos-bc-footer{flex-direction:column;align-items:stretch;}',
      '  .wpos-bc-footer > div:last-child{display:flex;gap:8px;}',
      '  .wpos-bc-fbtn{flex:1;justify-content:center;}',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureModalDOM() {
    injectStyles();
    if (document.getElementById(MODAL_ID)) return;

    var wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'wpos-bc-overlay';
    wrap.innerHTML = [
      '<div class="wpos-bc-dialog" role="dialog" aria-modal="true" aria-labelledby="wposBcTitle">',
      '  <div class="wpos-bc-header">',
      '    <div class="wpos-bc-title-wrap">',
      '      <div class="wpos-bc-icon"><i class="fas fa-barcode"></i></div>',
      '      <div style="min-width:0;">',
      '        <h3 class="wpos-bc-title" id="wposBcTitle">Cetak Label Barcode & Harga</h3>',
      '        <p class="wpos-bc-sub" id="wposBcSub">Pilih produk & jumlah stiker — siap cetak ke kertas A4 atau Thermal 58mm.</p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="wpos-bc-close" id="wposBcCloseBtn" title="Tutup"><i class="fas fa-times"></i></button>',
      '  </div>',
      '  <div class="wpos-bc-body" id="wposBcBody"></div>',
      '  <div class="wpos-bc-footer">',
      '    <div class="wpos-bc-summary" id="wposBcSummary">0 produk dipilih • 0 total label</div>',
      '    <div style="display:flex;gap:8px;align-items:center;">',
      '      <button type="button" class="wpos-bc-fbtn" id="wposBcCancelBtn">Tutup</button>',
      '      <button type="button" class="wpos-bc-fbtn primary" id="wposBcPrintBtn" disabled><i class="fas fa-print"></i> Cetak / Simpan PDF</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(wrap);

    document.getElementById('wposBcCloseBtn').onclick = closeModal;
    document.getElementById('wposBcCancelBtn').onclick = closeModal;
    document.getElementById('wposBcPrintBtn').onclick = printSelectedLabels;
    wrap.addEventListener('click', function(e) {
      if (e.target === wrap) closeModal();
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && state.isOpen) closeModal();
    });
  }

  async function loadProducts() {
    state.isLoading = true;
    renderBody();
    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) throw new Error('Database belum siap');

      var res = await Promise.all([
        dbInst.collection('products').get(),
        dbInst.collection('categories').get().catch(function() { return null; })
      ]);
      var cats = {};
      if (res[1]) {
        res[1].forEach(function(doc) {
          var d = doc.data() || {};
          cats[doc.id] = d.name || d.title || 'Umum';
        });
      }
      state.categoriesMap = cats;

      var list = [];
      res[0].forEach(function(doc) {
        var d = doc.data() || {};
        if (d.status === 'deleted') return;
        list.push(Object.assign({ id: doc.id }, d));
      });
      list.sort(function(a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'id');
      });
      state.products = list;
    } catch (err) {
      console.error('BarcodeLabel load error:', err);
      notify('Gagal memuat daftar produk: ' + (err.message || err), 'error');
    } finally {
      state.isLoading = false;
      renderBody();
    }
  }

  function getSelectedStats() {
    var prodCount = 0;
    var labelCount = 0;
    var firstProd = null;
    for (var i = 0; i < state.products.length; i++) {
      var p = state.products[i];
      var q = parseInt(state.selectedQty[p.id], 10) || 0;
      if (q > 0) {
        prodCount++;
        labelCount += q;
        if (!firstProd) firstProd = p;
      }
    }
    return { prodCount: prodCount, labelCount: labelCount, firstProd: firstProd };
  }

  function getFilteredProducts() {
    var q = String(state.searchQuery || '').trim().toLowerCase();
    var cat = state.categoryFilter;
    return state.products.filter(function(p) {
      if (cat && String(p.categoryId || '') !== cat) return false;
      if (state.filterMode === 'selected' && !(parseInt(state.selectedQty[p.id], 10) > 0)) return false;
      if (q) {
        var n = String(p.name || '').toLowerCase();
        var c = String(p.code || '').toLowerCase();
        var b = String(p.barcode || '').toLowerCase();
        if (n.indexOf(q) === -1 && c.indexOf(q) === -1 && b.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function buildSampleLabelHtml(sampleProd) {
    var p = sampleProd || state.products[0] || { name: 'Contoh Produk', code: 'PRD-001', sellingPrice: 25000 };
    var codeVal = getProductBarcodeValue(p);
    var priceVal = getProductSellPrice(p);
    var store = getStoreName();
    return [
      '<div class="wpos-bc-sample' + (state.showCutBorder ? ' cut' : '') + '">',
      (state.showStoreName ? ('  <div class="wpos-bc-sample-store">' + escHtml(store) + '</div>') : ''),
      '  <div class="wpos-bc-sample-name">' + escHtml(p.name || 'Produk') + '</div>',
      '  ' + renderBarcodeSvg(codeVal, 38),
      (state.showCodeText ? ('  <div class="wpos-bc-sample-code">' + escHtml(codeVal) + '</div>') : ''),
      (state.showPrice ? ('  <div class="wpos-bc-sample-price">' + formatRp(priceVal) + '</div>') : ''),
      '</div>'
    ].join('');
  }

  function updateSummaryAndPreview() {
    var st = getSelectedStats();
    var sumEl = document.getElementById('wposBcSummary');
    var btnPrint = document.getElementById('wposBcPrintBtn');
    if (sumEl) sumEl.textContent = st.prodCount + ' produk dipilih • ' + st.labelCount + ' total label';
    if (btnPrint) btnPrint.disabled = st.labelCount === 0;

    var prevEl = document.getElementById('wposBcPreviewSample');
    if (prevEl) prevEl.innerHTML = buildSampleLabelHtml(st.firstProd);

    var tabSel = document.querySelector('[data-bc-mode="selected"]');
    if (tabSel) tabSel.textContent = 'Dipilih (' + st.prodCount + ')';
  }

  function renderBody() {
    var body = document.getElementById('wposBcBody');
    var sub = document.getElementById('wposBcSub');
    if (!body) return;

    if (sub) sub.textContent = getStoreName() + ' • ' + state.products.length + ' produk tersedia (Barcode Code 128B Offline)';

    if (state.isLoading) {
      body.innerHTML = '<div style="text-align:center;padding:48px 16px;color:var(--text-muted,#64748b);"><i class="fas fa-spinner fa-spin" style="font-size:26px;color:#0284c7;margin-bottom:10px;display:block;"></i>Memuat daftar produk...</div>';
      updateSummaryAndPreview();
      return;
    }

    var st = getSelectedStats();
    var usedCats = {};
    for (var i = 0; i < state.products.length; i++) {
      var cid = state.products[i].categoryId || '';
      if (cid && !usedCats[cid]) usedCats[cid] = state.categoriesMap[cid] || 'Kategori';
    }
    var catOpts = '<option value="">Semua Kategori</option>';
    Object.keys(usedCats).sort(function(a, b) {
      return usedCats[a].localeCompare(usedCats[b], 'id');
    }).forEach(function(cid) {
      catOpts += '<option value="' + escHtml(cid) + '"' + (state.categoryFilter === cid ? ' selected' : '') + '>' + escHtml(usedCats[cid]) + '</option>';
    });

    var configHtml = [
      '<div class="wpos-bc-config">',
      '  <div class="wpos-bc-opt-group">',
      '    <div class="wpos-bc-lbl">Format Kertas / Printer</div>',
      '    <select id="wposBcFormat" class="wpos-bc-select">',
      '      <option value="a4_3"' + (state.paperFormat === 'a4_3' ? ' selected' : '') + '>Kertas A4 / Stiker — 3 Kolom (Sedang 63×34 mm)</option>',
      '      <option value="a4_4"' + (state.paperFormat === 'a4_4' ? ' selected' : '') + '>Kertas A4 / Stiker — 4 Kolom (Mini 46×28 mm)</option>',
      '      <option value="thermal_58"' + (state.paperFormat === 'thermal_58' ? ' selected' : '') + '>Printer Thermal Roll 58mm (1 Kolom)</option>',
      '    </select>',
      '    <div class="wpos-bc-lbl" style="margin-top:4px;">Elemen di Label</div>',
      '    <div class="wpos-bc-checks">',
      '      <label class="wpos-bc-check"><input type="checkbox" id="wposBcOptStore"' + (state.showStoreName ? ' checked' : '') + '> Nama Toko</label>',
      '      <label class="wpos-bc-check"><input type="checkbox" id="wposBcOptPrice"' + (state.showPrice ? ' checked' : '') + '> Harga Jual</label>',
      '      <label class="wpos-bc-check"><input type="checkbox" id="wposBcOptCode"' + (state.showCodeText ? ' checked' : '') + '> Kode / SKU</label>',
      '      <label class="wpos-bc-check"><input type="checkbox" id="wposBcOptBorder"' + (state.showCutBorder ? ' checked' : '') + '> Garis Potong</label>',
      '    </div>',
      '  </div>',
      '  <div class="wpos-bc-preview-box">',
      '    <div class="wpos-bc-lbl">Preview Label</div>',
      '    <div id="wposBcPreviewSample" style="width:100%;display:flex;justify-content:center;">' + buildSampleLabelHtml(st.firstProd) + '</div>',
      '  </div>',
      '</div>'
    ].join('');

    var toolbarHtml = [
      '<div class="wpos-bc-toolbar">',
      '  <div class="wpos-bc-search-row">',
      '    <div class="wpos-bc-search-wrap">',
      '      <i class="fas fa-search"></i>',
      '      <input type="text" id="wposBcSearch" class="wpos-bc-input" placeholder="Cari nama produk, SKU, atau barcode..." value="' + escHtml(state.searchQuery) + '" autocomplete="off">',
      '    </div>',
      '    <select id="wposBcCatFilter" class="wpos-bc-select" style="width:auto;min-width:165px;">' + catOpts + '</select>',
      '  </div>',
      '  <div class="wpos-bc-actions-row">',
      '    <div class="wpos-bc-tabs">',
      '      <button type="button" class="wpos-bc-tab' + (state.filterMode === 'all' ? ' active' : '') + '" data-bc-mode="all">Semua (' + state.products.length + ')</button>',
      '      <button type="button" class="wpos-bc-tab' + (state.filterMode === 'selected' ? ' active' : '') + '" data-bc-mode="selected">Dipilih (' + st.prodCount + ')</button>',
      '    </div>',
      '    <div class="wpos-bc-mini-btns">',
      '      <button type="button" class="wpos-bc-mbtn" id="wposBcSelectFiltered"><i class="fas fa-check-square"></i> Pilih Filter (+1)</button>',
      '      <button type="button" class="wpos-bc-mbtn" id="wposBcMatchStock"><i class="fas fa-cubes"></i> Jumlah = Stok</button>',
      '      <button type="button" class="wpos-bc-mbtn" id="wposBcClearAll"><i class="fas fa-eraser"></i> Kosongkan</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');

    body.innerHTML = configHtml + toolbarHtml + '<div class="wpos-bc-list" id="wposBcList"></div>';
    renderListOnly();
    bindBodyEvents();
    updateSummaryAndPreview();
  }

  function renderListOnly() {
    var listEl = document.getElementById('wposBcList');
    if (!listEl) return;
    var filtered = getFilteredProducts();
    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:30px 16px;color:var(--text-muted,#64748b);background:var(--bg-surface,#fff);border:1px dashed var(--border,#cbd5e1);border-radius:12px;">Tidak ada produk yang cocok.</div>';
      return;
    }

    var rows = [];
    for (var i = 0; i < filtered.length; i++) {
      var p = filtered[i];
      var qty = parseInt(state.selectedQty[p.id], 10) || 0;
      var codeVal = getProductBarcodeValue(p);
      var priceVal = getProductSellPrice(p);
      var stockTxt = p.isUnlimited ? 'Unlimited' : ('Stok ' + (Number(p.stock) || 0));
      var catName = state.categoriesMap[p.categoryId] || 'Umum';
      rows.push([
        '<div class="wpos-bc-row' + (qty > 0 ? ' selected' : '') + '" data-bc-row="' + escHtml(p.id) + '">',
        '  <label class="wpos-bc-row-left">',
        '    <input type="checkbox" data-bc-chk="' + escHtml(p.id) + '"' + (qty > 0 ? ' checked' : '') + '>',
        '    <div style="min-width:0;">',
        '      <div class="wpos-bc-row-name">' + escHtml(p.name || 'Produk') + '</div>',
        '      <div class="wpos-bc-row-meta">',
        '        <span class="wpos-bc-chip"><i class="fas fa-barcode"></i> ' + escHtml(codeVal) + '</span>',
        '        <span class="wpos-bc-chip">' + formatRp(priceVal) + '</span>',
        '        <span class="wpos-bc-chip">' + escHtml(catName) + '</span>',
        '        <span class="wpos-bc-chip">' + escHtml(stockTxt) + '</span>',
        '      </div>',
        '    </div>',
        '  </label>',
        '  <div class="wpos-bc-stepper">',
        '    <button type="button" class="wpos-bc-step" data-bc-step="-1" data-bc-id="' + escHtml(p.id) + '">-</button>',
        '    <input type="number" min="0" max="200" inputmode="numeric" class="wpos-bc-qty" data-bc-qty="' + escHtml(p.id) + '" value="' + qty + '">',
        '    <button type="button" class="wpos-bc-step" data-bc-step="1" data-bc-id="' + escHtml(p.id) + '">+</button>',
        '  </div>',
        '</div>'
      ].join(''));
    }
    listEl.innerHTML = rows.join('');
    bindListEvents();
  }

  function setItemQty(pid, newQty) {
    var q = Math.max(0, Math.min(200, parseInt(newQty, 10) || 0));
    if (q > 0) state.selectedQty[pid] = q;
    else delete state.selectedQty[pid];

    var row = document.querySelector('[data-bc-row="' + pid.replace(/"/g, '\\"') + '"]');
    if (row) {
      row.classList.toggle('selected', q > 0);
      var chk = row.querySelector('[data-bc-chk]');
      var inp = row.querySelector('[data-bc-qty]');
      if (chk) chk.checked = q > 0;
      if (inp && document.activeElement !== inp) inp.value = String(q);
    }
    updateSummaryAndPreview();
  }

  function bindBodyEvents() {
    var fmt = document.getElementById('wposBcFormat');
    if (fmt) fmt.onchange = function() { state.paperFormat = this.value; };

    var cStore = document.getElementById('wposBcOptStore');
    var cPrice = document.getElementById('wposBcOptPrice');
    var cCode = document.getElementById('wposBcOptCode');
    var cBorder = document.getElementById('wposBcOptBorder');
    if (cStore) cStore.onchange = function() { state.showStoreName = this.checked; updateSummaryAndPreview(); };
    if (cPrice) cPrice.onchange = function() { state.showPrice = this.checked; updateSummaryAndPreview(); };
    if (cCode) cCode.onchange = function() { state.showCodeText = this.checked; updateSummaryAndPreview(); };
    if (cBorder) cBorder.onchange = function() { state.showCutBorder = this.checked; updateSummaryAndPreview(); };

    var sInp = document.getElementById('wposBcSearch');
    if (sInp) sInp.addEventListener('input', function() { state.searchQuery = this.value; renderListOnly(); });

    var cSel = document.getElementById('wposBcCatFilter');
    if (cSel) cSel.onchange = function() { state.categoryFilter = this.value; renderListOnly(); };

    document.querySelectorAll('[data-bc-mode]').forEach(function(btn) {
      btn.onclick = function() {
        state.filterMode = this.getAttribute('data-bc-mode');
        document.querySelectorAll('[data-bc-mode]').forEach(function(b) { b.classList.remove('active'); });
        this.classList.add('active');
        renderListOnly();
      };
    });

    var btnSelF = document.getElementById('wposBcSelectFiltered');
    if (btnSelF) btnSelF.onclick = function() {
      var list = getFilteredProducts();
      for (var i = 0; i < list.length; i++) {
        if (!(parseInt(state.selectedQty[list[i].id], 10) > 0)) state.selectedQty[list[i].id] = 1;
      }
      renderListOnly();
      updateSummaryAndPreview();
    };

    var btnStock = document.getElementById('wposBcMatchStock');
    if (btnStock) btnStock.onclick = function() {
      var list = getFilteredProducts();
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!p.isUnlimited && (Number(p.stock) || 0) > 0) {
          state.selectedQty[p.id] = Math.min(200, Math.round(Number(p.stock)));
          count++;
        }
      }
      renderListOnly();
      updateSummaryAndPreview();
      notify(count > 0 ? ('Jumlah label disesuaikan dengan stok (' + count + ' produk)') : 'Tidak ada produk berstok fisik di filter ini', count > 0 ? 'success' : 'warning');
    };

    var btnClr = document.getElementById('wposBcClearAll');
    if (btnClr) btnClr.onclick = function() {
      state.selectedQty = {};
      renderListOnly();
      updateSummaryAndPreview();
    };
  }

  function bindListEvents() {
    document.querySelectorAll('[data-bc-chk]').forEach(function(chk) {
      chk.onchange = function() {
        var pid = this.getAttribute('data-bc-chk');
        setItemQty(pid, this.checked ? 1 : 0);
      };
    });
    document.querySelectorAll('[data-bc-step]').forEach(function(btn) {
      btn.onclick = function() {
        var pid = this.getAttribute('data-bc-id');
        var d = parseInt(this.getAttribute('data-bc-step'), 10) || 0;
        var cur = parseInt(state.selectedQty[pid], 10) || 0;
        setItemQty(pid, cur + d);
      };
    });
    document.querySelectorAll('[data-bc-qty]').forEach(function(inp) {
      inp.addEventListener('input', function() {
        setItemQty(this.getAttribute('data-bc-qty'), this.value);
      });
    });
  }

  // ---------------- PRINT ENGINE (SAFE HIDDEN IFRAME) ----------------
  function printSelectedLabels() {
    var st = getSelectedStats();
    if (st.labelCount === 0) {
      notify('Pilih minimal 1 produk untuk dicetak labelnya', 'warning');
      return;
    }
    var store = getStoreName();
    var cards = [];
    var barH = state.paperFormat === 'a4_4' ? 32 : (state.paperFormat === 'thermal_58' ? 38 : 36);

    for (var i = 0; i < state.products.length; i++) {
      var p = state.products[i];
      var qty = parseInt(state.selectedQty[p.id], 10) || 0;
      if (qty <= 0) continue;
      var codeVal = getProductBarcodeValue(p);
      var priceVal = getProductSellPrice(p);
      var svgHtml = renderBarcodeSvg(codeVal, barH);
      var oneCard = [
        '<div class="lbl-card">',
        (state.showStoreName ? ('  <div class="lbl-store">' + escHtml(store) + '</div>') : ''),
        '  <div class="lbl-name">' + escHtml(p.name || 'Produk') + '</div>',
        '  <div class="lbl-svg">' + svgHtml + '</div>',
        (state.showCodeText ? ('  <div class="lbl-code">' + escHtml(codeVal) + '</div>') : ''),
        (state.showPrice ? ('  <div class="lbl-price">' + formatRp(priceVal) + '</div>') : ''),
        '</div>'
      ].join('');
      for (var k = 0; k < qty; k++) cards.push(oneCard);
    }

    var pageCss = '';
    if (state.paperFormat === 'thermal_58') {
      pageCss = [
        '@page { size: 58mm auto; margin: 2mm; }',
        'body { width: 54mm; margin: 0 auto; }',
        '.lbl-grid { display: flex; flex-direction: column; gap: 3mm; }',
        '.lbl-card { width: 100%; padding: 2.5mm 2mm; page-break-inside: avoid; break-inside: avoid; }'
      ].join('\n');
    } else if (state.paperFormat === 'a4_4') {
      pageCss = [
        '@page { size: A4 portrait; margin: 7mm; }',
        '.lbl-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; }',
        '.lbl-card { padding: 2.2mm 2mm; min-height: 27mm; page-break-inside: avoid; break-inside: avoid; }'
      ].join('\n');
    } else {
      pageCss = [
        '@page { size: A4 portrait; margin: 8mm; }',
        '.lbl-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3.5mm; }',
        '.lbl-card { padding: 2.8mm 2.5mm; min-height: 33mm; page-break-inside: avoid; break-inside: avoid; }'
      ].join('\n');
    }

    var borderCss = state.showCutBorder ? 'border: 0.4mm dashed #64748b;' : 'border: 0.25mm solid transparent;';
    var docHtml = [
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Label Barcode - ' + escHtml(store) + '</title><style>',
      '*{box-sizing:border-box;margin:0;padding:0;}',
      'body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}',
      pageCss,
      '.lbl-card{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border-radius:1.5mm;' + borderCss + 'overflow:hidden;}',
      '.lbl-store{font-size:7pt;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#334155;margin-bottom:.6mm;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.lbl-name{font-size:' + (state.paperFormat === 'a4_4' ? '7.5pt' : '8.5pt') + ';font-weight:700;line-height:1.15;margin-bottom:1.2mm;max-width:100%;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}',
      '.lbl-svg{width:94%;max-width:100%;margin:0 auto;}',
      '.lbl-code{font-size:7pt;font-family:monospace;letter-spacing:.6px;margin-top:.6mm;color:#111;}',
      '.lbl-price{font-size:' + (state.paperFormat === 'a4_4' ? '9.5pt' : '11pt') + ';font-weight:900;margin-top:.8mm;color:#000;}',
      '</style></head><body><div class="lbl-grid">' + cards.join('') + '</div></body></html>'
    ].join('');

    var oldFrame = document.getElementById(FRAME_ID);
    if (oldFrame) oldFrame.remove();
    var iframe = document.createElement('iframe');
    iframe.id = FRAME_ID;
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);

    var iDoc = iframe.contentWindow.document;
    iDoc.open();
    iDoc.write(docHtml);
    iDoc.close();

    setTimeout(function() {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {
        notify('Gagal membuka dialog cetak: ' + (e.message || e), 'error');
      }
    }, 250);
  }

  function openModal() {
    ensureModalDOM();
    state.isOpen = true;
    state.searchQuery = '';
    state.categoryFilter = '';
    state.filterMode = 'all';
    var overlay = document.getElementById(MODAL_ID);
    if (overlay) overlay.classList.add('active');
    loadProducts();
  }

  function closeModal() {
    state.isOpen = false;
    var overlay = document.getElementById(MODAL_ID);
    if (overlay) overlay.classList.remove('active');
  }

  function injectTriggerButton() {
    injectStyles();
    if (document.getElementById(BTN_ID)) return;

    // 1) page-produk.html (sebelah Stok Opname / Edit Harga Massal / Tambah Produk)
    var opnBtn = document.getElementById('btnOpenStokOpname');
    var bulkBtn = document.getElementById('btnOpenBulkPrice');
    var addBtn = document.getElementById('btnAddProduk');
    if (opnBtn || bulkBtn || addBtn) {
      var anchor = opnBtn || bulkBtn || addBtn;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = BTN_ID;
      btn.className = 'btn btn-secondary wpos-bc-btn';
      btn.innerHTML = '<i class="fas fa-barcode"></i> Cetak Barcode';
      btn.title = 'Cetak label barcode & harga produk (A4 / Thermal 58mm)';
      btn.onclick = openModal;
      anchor.parentNode.insertBefore(btn, anchor);
      return;
    }

    // 2) page-laporan-stok.html (sebelah Stok Opname / Daftar Order)
    var restockBtn = document.getElementById('btnCopyRestock');
    var exportBtn = document.getElementById('btnExport');
    if (restockBtn || exportBtn) {
      var target = document.getElementById('btnOpenStokOpname') || restockBtn || exportBtn;
      var btn2 = document.createElement('button');
      btn2.type = 'button';
      btn2.id = BTN_ID;
      btn2.className = 'btn btn-secondary btn-sm wpos-bc-btn';
      btn2.innerHTML = '<i class="fas fa-barcode"></i> Cetak Barcode';
      btn2.title = 'Cetak label barcode & harga produk (A4 / Thermal 58mm)';
      btn2.onclick = openModal;
      if (target.nextSibling) target.parentNode.insertBefore(btn2, target.nextSibling);
      else target.parentNode.appendChild(btn2);
    }
  }

  function boot() {
    injectTriggerButton();
    setTimeout(injectTriggerButton, 600);
    setTimeout(injectTriggerButton, 1800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WebPOSBarcodeLabel = {
    open: openModal,
    close: closeModal,
    renderBarcodeSvg: renderBarcodeSvg
  };
})();
