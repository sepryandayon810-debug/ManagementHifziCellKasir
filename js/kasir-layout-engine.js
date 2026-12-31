/* ============================================================================
 * WebPOS Kasir Layout Engine (Global Seragam Semua Toko)
 * ----------------------------------------------------------------------------
 * - Menyimpan pilihan layout kasir secara GLOBAL di Firestore:
 *     settings / kasir_layout_global  (via WebPOSTenant.rawCollection agar
 *     berlaku seragam untuk SEMUA toko / cabang tanpa dibeda-bedakan).
 * - Mode "standard" tidak mengubah 1 baris pun tampilan/rumus asli Kasir.
 * - Mudah diperluas: cukup tambah entri baru di LAYOUTS + renderer di file ini.
 * ============================================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'webpos_kasir_layout';
  var GLOBAL_DOC_ID = 'kasir_layout_global';

  var LAYOUTS = [
    {
      id: 'standard',
      name: 'Standar (Default WebPOS)',
      tag: 'Bawaan',
      desc: 'Tampilan 2-layer asli (Pilih Kategori → Daftar Produk) dengan keranjang di kanan (Desktop) atau tombol keranjang melayang (HP). Paling familiar & cepat untuk ratusan produk.',
      bestFor: 'Semua toko · Default paling ringan',
      wireframe: 'standard'
    },
    {
      id: 'stack_hybrid',
      name: 'Sticky Stacking Kategori (Hybrid Tipis)',
      tag: 'Modern · Rekomendasi',
      desc: 'Setiap kategori tampil sebagai kartu yang menumpuk rapi saat di-scroll (maksimal 3 header mengintip agar layar HP tetap lega). Desktop: keranjang tetap sejajar di kanan. HP: dock bayar menempel di bawah.',
      bestFor: 'Tampilan modern tetap cepat di HP & Laptop',
      wireframe: 'stack_hybrid'
    },
    {
      id: 'stack_zones',
      name: 'Sticky Stacking 3 Zona Alur Kasir',
      tag: '1-Kolom Bertumpuk',
      desc: 'Alur kerja kasir disusun menjadi 3 kartu besar bertumpuk dari atas ke bawah: 1. Menu Cepat → 2. Katalog Produk → 3. Keranjang & Pembayaran, lengkap dengan tombol lompat zona cepat.',
      bestFor: 'Fokus 1 layar mengalir tanpa buka-tutup panel',
      wireframe: 'stack_zones'
    }
  ];

  var CAT_PALETTE = [
    { color: '#4f46e5', bg: 'rgba(79,70,229,0.12)' },
    { color: '#059669', bg: 'rgba(5,150,105,0.12)' },
    { color: '#d97706', bg: 'rgba(217,119,6,0.12)' },
    { color: '#0284c7', bg: 'rgba(2,132,199,0.12)' },
    { color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
    { color: '#e11d48', bg: 'rgba(225,29,72,0.12)' }
  ];

  function isValidLayout(id) {
    return LAYOUTS.some(function (l) { return l.id === id; });
  }

  function getCachedLayout() {
    try {
      var val = localStorage.getItem(STORAGE_KEY) || 'standard';
      return isValidLayout(val) ? val : 'standard';
    } catch (e) {
      return 'standard';
    }
  }

  function setCachedLayout(id) {
    var safe = isValidLayout(id) ? id : 'standard';
    try { localStorage.setItem(STORAGE_KEY, safe); } catch (e) {}
    return safe;
  }

  function getGlobalSettingsDocRef() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.rawCollection === 'function') {
        return window.WebPOSTenant.rawCollection('settings').doc(GLOBAL_DOC_ID);
      }
      if (typeof window.db !== 'undefined' && window.db && typeof window.db.collection === 'function') {
        return window.db.collection('settings').doc(GLOBAL_DOC_ID);
      }
      if (typeof firebase !== 'undefined' && firebase.firestore) {
        return firebase.firestore().collection('settings').doc(GLOBAL_DOC_ID);
      }
    } catch (e) {}
    return null;
  }

  function loadGlobalLayout() {
    var cached = getCachedLayout();
    var ref = getGlobalSettingsDocRef();
    if (!ref) return Promise.resolve(cached);
    return ref.get().then(function (doc) {
      if (doc && doc.exists) {
        var data = doc.data() || {};
        if (isValidLayout(data.layout)) {
          setCachedLayout(data.layout);
          return data.layout;
        }
      }
      return cached;
    }).catch(function () {
      return cached;
    });
  }

  function saveGlobalLayout(layoutId) {
    var safe = setCachedLayout(layoutId);
    var ref = getGlobalSettingsDocRef();
    if (!ref) return Promise.resolve({ ok: true, localOnly: true, layout: safe });
    var userEmail = '';
    try {
      if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) {
        userEmail = firebase.auth().currentUser.email || '';
      }
    } catch (e) {}
    return ref.set({
      layout: safe,
      scope: 'global_all_stores',
      updatedAt: Date.now(),
      updatedBy: userEmail
    }, { merge: true }).then(function () {
      return { ok: true, localOnly: false, layout: safe };
    }).catch(function (err) {
      console.warn('[WebPOSKasirLayout] Gagal simpan ke Firestore global, tersimpan lokal:', err && err.message ? err.message : err);
      return { ok: true, localOnly: true, layout: safe, error: err };
    });
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRp(n) {
    var num = Math.round(Number(n) || 0);
    return 'Rp ' + num.toLocaleString('id-ID');
  }

  /* ==========================================================================
   * BAGIAN 1: UI TAB "LAYOUT KASIR" DI page-setting.html
   * ========================================================================== */
  function buildWireframeSvg(type) {
    if (type === 'standard') {
      return '' +
        '<div class="kle-wf">' +
          '<div class="kle-wf-split">' +
            '<div class="kle-wf-left">' +
              '<div class="kle-wf-bar"></div>' +
              '<div class="kle-wf-grid2">' +
                '<div class="kle-wf-box"></div><div class="kle-wf-box"></div>' +
                '<div class="kle-wf-box"></div><div class="kle-wf-box"></div>' +
              '</div>' +
            '</div>' +
            '<div class="kle-wf-right">' +
              '<div class="kle-wf-line"></div>' +
              '<div class="kle-wf-line short"></div>' +
              '<div class="kle-wf-cta"></div>' +
            '</div>' +
          '</div>' +
        '</div>';
    }
    if (type === 'stack_hybrid') {
      return '' +
        '<div class="kle-wf">' +
          '<div class="kle-wf-split">' +
            '<div class="kle-wf-left">' +
              '<div class="kle-wf-stack-lip s1"></div>' +
              '<div class="kle-wf-stack-lip s2"></div>' +
              '<div class="kle-wf-stack-card">' +
                '<div class="kle-wf-line"></div>' +
                '<div class="kle-wf-line short"></div>' +
              '</div>' +
            '</div>' +
            '<div class="kle-wf-right">' +
              '<div class="kle-wf-line"></div>' +
              '<div class="kle-wf-line short"></div>' +
              '<div class="kle-wf-cta"></div>' +
            '</div>' +
          '</div>' +
        '</div>';
    }
    return '' +
      '<div class="kle-wf">' +
        '<div class="kle-wf-zones">' +
          '<div class="kle-wf-stack-lip s1"></div>' +
          '<div class="kle-wf-stack-lip s2"></div>' +
          '<div class="kle-wf-stack-card">' +
            '<div class="kle-wf-line"></div>' +
            '<div class="kle-wf-cta" style="margin-top:8px;"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function injectSettingStyles() {
    if (document.getElementById('wposKasirLayoutSettingCss')) return;
    var st = document.createElement('style');
    st.id = 'wposKasirLayoutSettingCss';
    st.textContent = [
      '.kle-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:0.85rem 1rem;border-radius:12px;background:var(--bg-subtle);border:1px solid var(--border);margin-bottom:1.1rem;font-size:0.82rem;color:var(--text-sub);}',
      '.kle-banner strong{color:var(--text-main);}',
      '.kle-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(265px,1fr));gap:0.9rem;margin-bottom:1.15rem;}',
      '.kle-card{position:relative;display:flex;flex-direction:column;text-align:left;padding:0.95rem;border-radius:14px;border:2px solid var(--border);background:var(--bg-surface);cursor:pointer;font-family:inherit;transition:border-color 0.16s,box-shadow 0.16s,transform 0.14s;}',
      '.kle-card:hover{border-color:var(--primary);transform:translateY(-2px);}',
      '.kle-card.active{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-light);}',
      '.kle-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:0.65rem;}',
      '.kle-card-name{font-size:0.92rem;font-weight:800;color:var(--text-main);line-height:1.25;}',
      '.kle-check{width:22px;height:22px;border-radius:50%;border:2px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:0.7rem;color:transparent;flex-shrink:0;transition:all 0.15s;}',
      '.kle-card.active .kle-check{background:var(--primary);border-color:var(--primary);color:#fff;}',
      '.kle-tag{font-size:0.72rem;font-weight:700;color:var(--primary);margin-bottom:0.35rem;}',
      '.kle-desc{font-size:0.78rem;color:var(--text-sub);line-height:1.48;margin-bottom:0.65rem;flex:1;}',
      '.kle-best{font-size:0.72rem;color:var(--text-muted);font-weight:600;padding-top:0.55rem;border-top:1px solid var(--border);}',
      '.kle-wf{height:84px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border);padding:8px;margin-bottom:0.75rem;overflow:hidden;}',
      '.kle-wf-split{display:grid;grid-template-columns:1.6fr 1fr;gap:7px;height:100%;}',
      '.kle-wf-left,.kle-wf-right,.kle-wf-zones{display:flex;flex-direction:column;gap:5px;height:100%;}',
      '.kle-wf-right{background:var(--bg-surface);border:1px solid var(--border);border-radius:7px;padding:6px;justify-content:space-between;}',
      '.kle-wf-bar{height:12px;border-radius:4px;background:var(--border);}',
      '.kle-wf-grid2{display:grid;grid-template-columns:1fr 1fr;gap:5px;flex:1;}',
      '.kle-wf-box{border-radius:5px;background:var(--bg-surface);border:1px solid var(--border);}',
      '.kle-wf-line{height:7px;border-radius:4px;background:var(--border);width:100%;}',
      '.kle-wf-line.short{width:65%;}',
      '.kle-wf-cta{height:14px;border-radius:5px;background:var(--primary);opacity:0.85;}',
      '.kle-wf-stack-lip{height:11px;border-radius:6px 6px 0 0;background:var(--bg-surface);border:1px solid var(--border);border-bottom:none;margin:0 6px -6px;opacity:0.82;}',
      '.kle-wf-stack-lip.s2{margin:0 3px -6px;opacity:0.92;}',
      '.kle-wf-stack-card{flex:1;border-radius:8px;background:var(--bg-surface);border:1.5px solid var(--primary);padding:7px;display:flex;flex-direction:column;justify-content:center;gap:5px;position:relative;z-index:2;}',
      '.kle-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:0.85rem;border-top:1px solid var(--border);}',
      '.kle-status{font-size:0.78rem;color:var(--text-muted);font-weight:600;}',
      '.kle-acts{display:flex;gap:8px;flex-wrap:wrap;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function showSettingNotice(msg, type) {
    if (window.Utils && typeof window.Utils.showToast === 'function') {
      window.Utils.showToast(msg, type || 'success');
      return;
    }
    var box = document.getElementById('toastContainer');
    if (box) {
      var el = document.createElement('div');
      el.className = 'toast-pill ' + (type || 'success');
      el.innerHTML = '<i class="fas fa-check-circle"></i><span></span>';
      el.querySelector('span').textContent = msg;
      box.appendChild(el);
      setTimeout(function () { el.remove(); }, 3200);
    }
  }

  function initSettingTab() {
    var mount = document.getElementById('kasirLayoutPickerMount');
    if (!mount) return;
    injectSettingStyles();

    var selectedId = getCachedLayout();
    var savedId = selectedId;

    function renderPicker(statusText) {
      var cardsHtml = LAYOUTS.map(function (l) {
        var isAct = l.id === selectedId;
        return '' +
          '<button type="button" class="kle-card ' + (isAct ? 'active' : '') + '" data-layout-id="' + esc(l.id) + '">' +
            buildWireframeSvg(l.wireframe) +
            '<div class="kle-card-top">' +
              '<span class="kle-card-name">' + esc(l.name) + '</span>' +
              '<span class="kle-check"><i class="fas fa-check"></i></span>' +
            '</div>' +
            '<div class="kle-tag">' + esc(l.tag) + '</div>' +
            '<div class="kle-desc">' + esc(l.desc) + '</div>' +
            '<div class="kle-best">' + esc(l.bestFor) + '</div>' +
          '</button>';
      }).join('');

      var activeObj = LAYOUTS.find(function (x) { return x.id === savedId; }) || LAYOUTS[0];
      mount.innerHTML = '' +
        '<div class="kle-banner">' +
          '<div><i class="fas fa-globe" style="color:var(--primary);margin-right:6px;"></i>' +
            'Layout yang dipilih berlaku <strong>seragam untuk semua toko &amp; cabang</strong> tanpa mengubah rumus kasir.</div>' +
          '<a href="page-kasir.html" class="btn btn-secondary" style="padding:0.42rem 0.8rem;font-size:0.78rem;text-decoration:none;"><i class="fas fa-external-link-alt"></i> Buka Kasir</a>' +
        '</div>' +
        '<div class="kle-grid">' + cardsHtml + '</div>' +
        '<div class="kle-footer">' +
          '<div class="kle-status" id="kleStatusText">' + esc(statusText || ('Layout aktif saat ini: ' + activeObj.name)) + '</div>' +
          '<div class="kle-acts">' +
            '<button type="button" class="btn btn-primary" id="btnSaveKasirLayout"><i class="fas fa-save"></i> Terapkan ke Semua Toko</button>' +
          '</div>' +
        '</div>';

      mount.querySelectorAll('.kle-card').forEach(function (card) {
        card.addEventListener('click', function () {
          selectedId = card.getAttribute('data-layout-id') || 'standard';
          renderPicker(selectedId !== savedId ? 'Belum disimpan — klik "Terapkan ke Semua Toko"' : ('Layout aktif saat ini: ' + activeObj.name));
        });
      });

      var saveBtn = document.getElementById('btnSaveKasirLayout');
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          saveBtn.disabled = true;
          saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
          saveGlobalLayout(selectedId).then(function (res) {
            savedId = res.layout;
            var chosen = LAYOUTS.find(function (x) { return x.id === savedId; }) || LAYOUTS[0];
            var msg = res.localOnly
              ? 'Layout "' + chosen.name + '" aktif di perangkat ini (sinkronisasi cloud menunggu koneksi/izin).'
              : 'Layout "' + chosen.name + '" berhasil diterapkan seragam ke semua toko!';
            renderPicker('Tersimpan: ' + chosen.name + (res.localOnly ? ' (lokal)' : ' (Global semua toko)'));
            showSettingNotice(msg, 'success');
          });
        });
      }
    }

    renderPicker('Memuat pengaturan layout global...');

    function syncFromCloud() {
      loadGlobalLayout().then(function (cloudLayout) {
        selectedId = cloudLayout;
        savedId = cloudLayout;
        var activeObj = LAYOUTS.find(function (x) { return x.id === savedId; }) || LAYOUTS[0];
        renderPicker('Layout aktif saat ini: ' + activeObj.name);
      });
    }

    if (typeof firebase !== 'undefined' && firebase.auth) {
      firebase.auth().onAuthStateChanged(function (user) {
        if (user) syncFromCloud();
      });
    } else {
      syncFromCloud();
    }
  }

  /* ==========================================================================
   * BAGIAN 2: RENDERER LAYOUT ALTERNATIF DI page-kasir.html
   * ========================================================================== */
  function injectKasirLayoutStyles() {
    if (document.getElementById('wposKasirLayoutCss')) return;
    var st = document.createElement('style');
    st.id = 'wposKasirLayoutCss';
    st.textContent = [
      '/* === WEBPOS KASIR STACKING LAYOUT ENGINE === */',
      'body[data-kasir-layout="stack_hybrid"] #layerKategori, body[data-kasir-layout="stack_hybrid"] #layerProduk,',
      'body[data-kasir-layout="stack_zones"] #layerKategori, body[data-kasir-layout="stack_zones"] #layerProduk { display:none !important; }',

      'body[data-kasir-layout="stack_hybrid"] .quick-actions-bar {',
      '  display:flex !important; flex-wrap:nowrap !important; overflow-x:auto !important; gap:0.5rem !important;',
      '  margin-bottom:0.75rem !important; padding-bottom:2px !important; scrollbar-width:none;',
      '}',
      'body[data-kasir-layout="stack_hybrid"] .quick-actions-bar::-webkit-scrollbar { display:none; }',
      'body[data-kasir-layout="stack_hybrid"] .quick-actions-bar .quick-action-btn {',
      '  flex:0 0 auto !important; min-width:78px !important; padding:0.55rem 0.65rem !important;',
      '  border-radius:0.85rem !important; gap:0.28rem !important; font-size:0.72rem !important;',
      '}',
      'body[data-kasir-layout="stack_hybrid"] .quick-actions-bar .qa-icon { width:26px !important; height:26px !important; }',

      'body[data-kasir-layout="stack_hybrid"] .product-section { overflow:hidden !important; display:flex !important; flex-direction:column !important; min-height:0 !important; }',

      '#wposKasirStackRoot { display:flex; flex-direction:column; flex:1; min-height:0; gap:0.65rem; }',

      '.ks-toolbar { display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; flex-shrink:0; }',
      '.ks-search-wrap { flex:1; min-width:170px; position:relative; }',
      '.ks-search-wrap i { position:absolute; left:0.85rem; top:50%; transform:translateY(-50%); color:var(--text-muted); font-size:0.84rem; pointer-events:none; }',
      '.ks-search-inp { width:100%; height:42px; padding:0 0.85rem 0 2.3rem; border:1px solid var(--border-color); border-radius:11px; background:var(--bg-card); color:var(--text-primary); font-family:inherit; font-size:0.86rem; outline:none; }',
      '.ks-search-inp:focus { border-color:var(--primary); box-shadow:0 0 0 3px var(--primary-light); }',
      '.ks-icon-btn { width:42px; height:42px; border-radius:11px; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-primary); cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; font-size:0.95rem; }',
      '.ks-icon-btn:hover { border-color:var(--primary); color:var(--primary); }',
      '.ks-mode-seg { display:inline-flex; background:var(--bg-secondary); padding:3px; border-radius:10px; border:1px solid var(--border-color); flex-shrink:0; }',
      '.ks-mode-btn { border:none; background:transparent; color:var(--text-secondary); font-family:inherit; font-size:0.76rem; font-weight:700; padding:0 11px; height:34px; border-radius:7px; cursor:pointer; white-space:nowrap; }',
      '.ks-mode-btn.active { background:var(--bg-card); color:var(--primary); box-shadow:var(--shadow-sm); }',

      '.ks-jump-bar { display:flex; gap:6px; overflow-x:auto; scrollbar-width:none; padding-bottom:2px; flex-shrink:0; }',
      '.ks-jump-bar::-webkit-scrollbar { display:none; }',
      '.ks-jump-btn { height:34px; padding:0 12px; border-radius:9px; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-secondary); font-family:inherit; font-size:0.75rem; font-weight:700; cursor:pointer; white-space:nowrap; flex-shrink:0; transition:border-color 0.14s,color 0.14s; }',
      '.ks-jump-btn:hover { border-color:var(--primary); color:var(--primary); }',

      '.ks-scroll { flex:1; min-height:0; overflow-y:auto; padding:2px 2px 96px; scroll-behavior:smooth; position:relative; }',
      '.ks-stack-list { display:flex; flex-direction:column; gap:12px; position:relative; }',

      '.ks-stack-card {',
      '  position:sticky; top:calc(var(--ks-idx, 0) * 40px); z-index:calc(10 + var(--ks-idx, 0));',
      '  background:var(--bg-card); border:1px solid var(--border-color); border-radius:16px;',
      '  box-shadow:0 -8px 22px rgba(15,23,42,0.08), 0 6px 18px rgba(15,23,42,0.05);',
      '  overflow:hidden; transform-origin:top center; transition:transform 0.16s ease;',
      '}',
      '[data-theme="dark"] .ks-stack-card { box-shadow:0 -10px 26px rgba(0,0,0,0.52), 0 6px 18px rgba(0,0,0,0.34); }',
      '.ks-stack-card.is-buried { transform:scale(0.985); }',

      '.ks-card-head { height:40px; padding:0 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; border-bottom:1px solid var(--border-color); background:var(--bg-card); cursor:pointer; user-select:none; }',
      '.ks-head-left { display:flex; align-items:center; gap:9px; min-width:0; }',
      '.ks-cat-dot { width:24px; height:24px; border-radius:7px; display:inline-flex; align-items:center; justify-content:center; font-size:0.74rem; font-weight:800; flex-shrink:0; }',
      '.ks-cat-title { font-size:0.86rem; font-weight:800; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }',
      '.ks-cat-meta { font-size:0.73rem; font-weight:600; color:var(--text-muted); white-space:nowrap; font-variant-numeric:tabular-nums; }',

      '.ks-card-body { padding:10px 12px 12px; }',
      '.ks-prod-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr)); gap:8px; }',
      '.ks-prod-item { width:100%; min-height:54px; border:1px solid var(--border-color); background:var(--bg-secondary); border-radius:11px; padding:9px 11px; display:flex; align-items:center; justify-content:space-between; gap:9px; cursor:pointer; text-align:left; font-family:inherit; transition:border-color 0.14s,background 0.14s,transform 0.1s; }',
      '.ks-prod-item:hover { border-color:var(--primary); background:var(--bg-card); }',
      '.ks-prod-item:active { transform:scale(0.985); }',
      '.ks-prod-item.in-cart { border-color:var(--primary); background:var(--primary-light); }',
      '.ks-prod-item.is-empty { opacity:0.55; cursor:not-allowed; }',
      '.ks-pleft { min-width:0; flex:1; }',
      '.ks-pname { font-size:0.83rem; font-weight:700; color:var(--text-primary); line-height:1.25; margin-bottom:2px; word-break:break-word; }',
      '.ks-psub { font-size:0.72rem; color:var(--text-muted); font-variant-numeric:tabular-nums; }',
      '.ks-psub .low { color:var(--warning); font-weight:700; }',
      '.ks-psub .empty { color:var(--danger); font-weight:700; }',
      '.ks-pright { text-align:right; flex-shrink:0; font-variant-numeric:tabular-nums; }',
      '.ks-pprice { font-size:0.86rem; font-weight:800; color:var(--primary); white-space:nowrap; }',
      '.ks-pqty { font-size:0.7rem; font-weight:800; color:var(--success); margin-top:2px; }',
      '.ks-reseller-note { font-size:0.65rem; font-weight:700; color:var(--warning); display:block; }',

      '/* MOBILE DOCK BAYAR UNTUK STACK HYBRID */',
      '#wposKasirMobDock { display:none; }',
      '@media (max-width:1024px) {',
      '  body[data-kasir-layout="stack_hybrid"] .cart-toggle { display:none !important; }',
      '  body[data-kasir-layout="stack_hybrid"] .kasir-layout { height:auto !important; }',
      '  body[data-kasir-layout="stack_hybrid"] .ks-scroll { overflow-y:visible; padding-bottom:135px; }',
      '  body[data-kasir-layout="stack_hybrid"] .ks-stack-card { top:calc(74px + (var(--ks-idx, 0) * 40px)); }',
      '  body[data-kasir-layout="stack_hybrid"] .ks-prod-grid { grid-template-columns:1fr; gap:7px; }',
      '  body[data-kasir-layout="stack_hybrid"] #wposKasirMobDock {',
      '    display:flex; position:fixed; left:10px; right:10px; bottom:calc(var(--bottom-nav-height, 60px) + 8px); z-index:995;',
      '    background:#0f172a; color:#fff; border-radius:14px; padding:10px 14px; align-items:center; justify-content:space-between; gap:10px;',
      '    box-shadow:0 12px 28px rgba(15,23,42,0.38); cursor:pointer; border:1px solid rgba(255,255,255,0.12);',
      '  }',
      '  #wposKasirMobDock small { display:block; font-size:0.68rem; color:#94a3b8; font-weight:600; }',
      '  #wposKasirMobDock strong { font-size:0.96rem; font-weight:800; font-variant-numeric:tabular-nums; }',
      '  #wposKasirMobDock .ks-dock-btn { background:var(--primary); color:#fff; border:none; border-radius:9px; padding:9px 14px; font-family:inherit; font-size:0.78rem; font-weight:800; white-space:nowrap; cursor:pointer; }',
      '}',

      '/* === OPSI 3: STACK ZONES (1-KOLOM BERTUMPUK 3 ZONA) === */',
      'body[data-kasir-layout="stack_zones"] .kasir-layout {',
      '  display:flex !important; flex-direction:column !important; height:auto !important; gap:14px !important;',
      '}',
      'body[data-kasir-layout="stack_zones"] .product-section { overflow:visible !important; }',
      'body[data-kasir-layout="stack_zones"] .ks-scroll { overflow:visible !important; padding-bottom:12px !important; }',
      'body[data-kasir-layout="stack_zones"] .ks-zone-jump {',
      '  position:sticky; top:var(--header-height, 68px); z-index:85; background:var(--bg-primary); padding:6px 0 8px;',
      '}',
      'body[data-kasir-layout="stack_zones"] .quick-actions-bar {',
      '  position:sticky; top:calc(var(--header-height, 68px) + 46px); z-index:11;',
      '  background:var(--bg-card) !important; border:1px solid var(--border-color); border-radius:16px;',
      '  padding:12px !important; box-shadow:0 -6px 20px rgba(15,23,42,0.07), 0 6px 16px rgba(15,23,42,0.05);',
      '  margin-bottom:0.85rem !important;',
      '}',
      'body[data-kasir-layout="stack_zones"] #wposKasirZoneProdCard {',
      '  position:sticky; top:calc(var(--header-height, 68px) + 88px); z-index:15;',
      '  background:var(--bg-card); border:1px solid var(--border-color); border-radius:16px;',
      '  box-shadow:0 -8px 24px rgba(15,23,42,0.09), 0 6px 18px rgba(15,23,42,0.06); overflow:hidden;',
      '}',
      'body[data-kasir-layout="stack_zones"] .cart-section {',
      '  position:sticky !important; top:calc(var(--header-height, 68px) + 128px) !important; bottom:auto !important;',
      '  left:auto !important; right:auto !important; transform:none !important; z-index:20 !important;',
      '  width:100% !important; max-height:none !important; height:auto !important;',
      '  border-radius:16px !important; box-shadow:0 -10px 28px rgba(15,23,42,0.12), 0 8px 20px rgba(15,23,42,0.08) !important;',
      '}',
      'body[data-kasir-layout="stack_zones"] .cart-toggle { display:none !important; }',
      'body[data-kasir-layout="stack_zones"] .cart-items { max-height:360px; }',
      '@media (max-width:768px) {',
      '  body[data-kasir-layout="stack_zones"] .quick-actions-bar { grid-template-columns:repeat(3,1fr) !important; gap:0.45rem !important; top:86px; }',
      '  body[data-kasir-layout="stack_zones"] .ks-zone-jump { top:0; }',
      '  body[data-kasir-layout="stack_zones"] #wposKasirZoneProdCard { top:126px; }',
      '  body[data-kasir-layout="stack_zones"] .cart-section { top:166px !important; margin-bottom:24px; }',
      '  body[data-kasir-layout="stack_zones"] .ks-prod-grid { grid-template-columns:1fr; gap:7px; }',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function initKasirEngine() {
    var prodSection = document.querySelector('.product-section');
    var cartSection = document.getElementById('cartSection');
    if (!prodSection || !cartSection) return;

    injectKasirLayoutStyles();

    var activeLayout = getCachedLayout();
    var stackSearch = '';
    var renderScheduled = false;

    function getProductsData() {
      try {
        if (typeof products !== 'undefined' && Array.isArray(products)) return products;
      } catch (e) {}
      return [];
    }

    function getCategoriesData() {
      try {
        if (typeof categories !== 'undefined' && Array.isArray(categories)) return categories;
      } catch (e) {}
      return [];
    }

    function getCartData() {
      try {
        if (typeof cart !== 'undefined' && Array.isArray(cart)) return cart;
      } catch (e) {}
      return [];
    }

    function isResellerActive() {
      try {
        if (typeof resellerMode !== 'undefined') return !!resellerMode;
      } catch (e) {}
      var btn = document.getElementById('btnResellerMode');
      return !!(btn && btn.classList.contains('active'));
    }

    function computePrice(p) {
      try {
        if (typeof getProductPrice === 'function') return getProductPrice(p);
      } catch (e) {}
      return Number(p && p.sellingPrice) || 0;
    }

    function hasResellerPriceFor(p) {
      try {
        if (typeof getResellerPrice === 'function') return getResellerPrice(p) !== null;
      } catch (e) {}
      return Number(p && p.resellerPrice) > 0;
    }

    function ensureRootNodes() {
      var root = document.getElementById('wposKasirStackRoot');
      if (!root) {
        root = document.createElement('div');
        root.id = 'wposKasirStackRoot';
        prodSection.appendChild(root);
      }
      var dock = document.getElementById('wposKasirMobDock');
      if (!dock) {
        dock = document.createElement('div');
        dock.id = 'wposKasirMobDock';
        dock.addEventListener('click', function () {
          var cs = document.getElementById('cartSection');
          if (cs) cs.classList.toggle('open');
        });
        document.body.appendChild(dock);
      }
      return { root: root, dock: dock };
    }

    function updateMobileDock() {
      var dock = document.getElementById('wposKasirMobDock');
      if (!dock) return;
      var cList = getCartData();
      var qty = cList.reduce(function (s, i) { return s + (Number(i && i.quantity) || 0); }, 0);
      var totalEl = document.getElementById('total');
      var totalTxt = totalEl ? totalEl.textContent : 'Rp 0';
      dock.innerHTML = '' +
        '<div>' +
          '<small>' + qty + ' item di keranjang · Tap buka</small>' +
          '<strong>' + esc(totalTxt) + '</strong>' +
        '</div>' +
        '<button type="button" class="ks-dock-btn">Keranjang &amp; Bayar <i class="fas fa-chevron-up"></i></button>';
    }

    function buildGroupedProducts() {
      var cats = getCategoriesData();
      var prods = getProductsData();
      var inactiveCatIds = {};
      var catNameMap = {};
      cats.forEach(function (c) {
        if (!c) return;
        if (c.status === 'inactive') inactiveCatIds[c.id] = true;
        catNameMap[c.id] = c.name || 'Lainnya';
      });

      var q = stackSearch.trim().toLowerCase();
      var filtered = prods.filter(function (p) {
        if (!p || p.status === 'inactive' || inactiveCatIds[p.categoryId]) return false;
        if (!q) return true;
        var nm = String(p.name || '').toLowerCase();
        var cd = String(p.code || '').toLowerCase();
        var cn = String(catNameMap[p.categoryId] || '').toLowerCase();
        return nm.indexOf(q) !== -1 || cd.indexOf(q) !== -1 || cn.indexOf(q) !== -1;
      });

      var groupsMap = {};
      filtered.forEach(function (p) {
        var cid = p.categoryId || '__umum__';
        var cname = catNameMap[p.categoryId] || 'Umum';
        if (!groupsMap[cid]) groupsMap[cid] = { id: cid, name: cname, items: [] };
        groupsMap[cid].items.push(p);
      });

      var groups = Object.keys(groupsMap).map(function (k) {
        groupsMap[k].items.sort(function (a, b) {
          return String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' });
        });
        return groupsMap[k];
      });
      groups.sort(function (a, b) { return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }); });
      return groups;
    }

    function buildProdItemHtml(p, cartQtyMap, resellerOn) {
      var isUnlimited = p.isUnlimited === true;
      var stock = Number(p.stock) || 0;
      var isEmpty = !isUnlimited && stock <= 0;
      var lsEval = (window.WebPOSLowStock && typeof window.WebPOSLowStock.evaluate === 'function')
        ? window.WebPOSLowStock.evaluate(p)
        : null;
      var isLow = !isUnlimited && !isEmpty && (lsEval ? lsEval.isLow : stock <= 5);

      var stockHtml = isUnlimited
        ? 'Unlimited'
        : isEmpty
          ? '<span class="empty">Habis</span>'
          : isLow
            ? '<span class="low">Stok ' + stock + '</span>'
            : 'Stok ' + stock;

      var price = computePrice(p);
      var inQty = cartQtyMap[p.id] || 0;
      var hasRes = hasResellerPriceFor(p);
      var codePart = p.code ? esc(p.code) + ' · ' : '';

      return '' +
        '<button type="button" class="ks-prod-item ' + (inQty > 0 ? 'in-cart ' : '') + (isEmpty ? 'is-empty' : '') + '" data-pid="' + esc(p.id) + '" ' + (isEmpty ? 'disabled' : '') + '>' +
          '<div class="ks-pleft">' +
            '<div class="ks-pname">' + esc(p.name || '') + '</div>' +
            '<div class="ks-psub">' + codePart + stockHtml + '</div>' +
          '</div>' +
          '<div class="ks-pright">' +
            '<div class="ks-pprice">' + formatRp(price) + '</div>' +
            (resellerOn && hasRes ? '<span class="ks-reseller-note">Reseller</span>' : '') +
            (inQty > 0 ? '<div class="ks-pqty">' + inQty + ' di keranjang</div>' : '') +
          '</div>' +
        '</button>';
    }

    function buildToolbarHtml(resellerOn) {
      var curResellerVal = '';
      try { curResellerVal = (document.getElementById('resellerCounterInput') || {}).value || ''; } catch (e) {}
      var resellerBar = resellerOn
        ? '<div style="display:flex;align-items:center;gap:6px;margin-top:6px;">' +
            '<input type="text" class="ks-search-inp" id="ksResellerNameInput" style="height:36px;padding:0 10px;font-size:0.8rem;" value="' + esc(curResellerVal) + '" placeholder="Nama konter reseller (opsional)...">' +
            '<button type="button" class="ks-icon-btn" id="ksResellerBookBtn" style="width:36px;height:36px;" title="Daftar Konter Reseller"><i class="fas fa-address-book"></i></button>' +
          '</div>'
        : '';
      return '' +
        '<div class="ks-toolbar">' +
          '<div class="ks-search-wrap">' +
            '<i class="fas fa-search"></i>' +
            '<input type="text" class="ks-search-inp" id="ksSearchInput" value="' + esc(stackSearch) + '" placeholder="Cari produk, kode SKU, atau kategori...">' +
          '</div>' +
          '<button type="button" class="ks-icon-btn" id="ksScanBtn" title="Scan Barcode"><i class="fas fa-barcode"></i></button>' +
          '<div class="ks-mode-seg">' +
            '<button type="button" class="ks-mode-btn ' + (!resellerOn ? 'active' : '') + '" data-ksmode="normal">Normal</button>' +
            '<button type="button" class="ks-mode-btn ' + (resellerOn ? 'active' : '') + '" data-ksmode="reseller">Reseller</button>' +
          '</div>' +
        '</div>' + resellerBar;
    }

    function scrollToEl(targetEl, scroller) {
      if (!targetEl) return;
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 20) {
        scroller.scrollTo({ top: Math.max(0, targetEl.offsetTop - 8), behavior: 'smooth' });
      } else {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    function renderStackView() {
      renderScheduled = false;
      document.body.setAttribute('data-kasir-layout', activeLayout);

      var existingRoot = document.getElementById('wposKasirStackRoot');
      var existingDock = document.getElementById('wposKasirMobDock');
      if (activeLayout === 'standard') {
        if (existingRoot) existingRoot.style.display = 'none';
        if (existingDock) existingDock.style.display = 'none';
        return;
      }

      var nodes = ensureRootNodes();
      var root = nodes.root;
      root.style.display = 'flex';

      var prevScrollEl = document.getElementById('ksScrollContainer');
      var prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
      var wasFocused = document.activeElement && document.activeElement.id === 'ksSearchInput';
      var selPos = wasFocused ? (document.activeElement.selectionStart || stackSearch.length) : 0;

      var groups = buildGroupedProducts();
      var cartList = getCartData();
      var cartQtyMap = {};
      cartList.forEach(function (c) {
        if (c && c.productId) cartQtyMap[c.productId] = (cartQtyMap[c.productId] || 0) + (Number(c.quantity) || 0);
      });
      var resellerOn = isResellerActive();

      if (activeLayout === 'stack_hybrid') {
        var jumpHtml = '<div class="ks-jump-bar">' +
          groups.map(function (g, i) {
            return '<button type="button" class="ks-jump-btn" data-jump-cat="' + esc(g.id) + '">' + (i + 1) + '. ' + esc(g.name) + ' (' + g.items.length + ')</button>';
          }).join('') +
        '</div>';

        var cardsHtml = groups.length === 0
          ? '<div style="text-align:center;padding:2.5rem 1rem;color:var(--text-muted);background:var(--bg-card);border:1px solid var(--border-color);border-radius:16px;"><i class="fas fa-box-open" style="font-size:2rem;opacity:0.45;display:block;margin-bottom:8px;"></i>Produk belum ditemukan</div>'
          : groups.map(function (g, idx) {
              var pal = CAT_PALETTE[idx % CAT_PALETTE.length];
              var clampedIdx = Math.min(idx, 2);
              return '' +
                '<section class="ks-stack-card" data-cat-card="' + esc(g.id) + '" style="--ks-idx:' + clampedIdx + ';">' +
                  '<div class="ks-card-head" data-head-cat="' + esc(g.id) + '">' +
                    '<div class="ks-head-left">' +
                      '<span class="ks-cat-dot" style="background:' + pal.bg + ';color:' + pal.color + ';"><i class="fas fa-folder"></i></span>' +
                      '<span class="ks-cat-title">' + esc(g.name) + '</span>' +
                    '</div>' +
                    '<span class="ks-cat-meta">' + g.items.length + ' produk</span>' +
                  '</div>' +
                  '<div class="ks-card-body">' +
                    '<div class="ks-prod-grid">' +
                      g.items.map(function (p) { return buildProdItemHtml(p, cartQtyMap, resellerOn); }).join('') +
                    '</div>' +
                  '</div>' +
                '</section>';
            }).join('');

        root.innerHTML = '' +
          buildToolbarHtml(resellerOn) +
          (groups.length > 1 ? jumpHtml : '') +
          '<div class="ks-scroll" id="ksScrollContainer">' +
            '<div class="ks-stack-list">' + cardsHtml + '</div>' +
          '</div>';
      } else {
        /* stack_zones: 3 Zona Bertumpuk (1. Menu Cepat · 2. Katalog Produk · 3. Keranjang & Bayar) */
        var totalCartItems = cartList.reduce(function (s, i) { return s + (Number(i && i.quantity) || 0); }, 0);
        var sectionsHtml = groups.length === 0
          ? '<div style="text-align:center;padding:2rem 1rem;color:var(--text-muted);">Produk tidak ditemukan</div>'
          : groups.map(function (g) {
              return '' +
                '<div style="margin-bottom:12px;">' +
                  '<div style="font-size:0.74rem;font-weight:800;color:var(--text-muted);margin-bottom:6px;">' + esc(g.name) + ' · ' + g.items.length + ' produk</div>' +
                  '<div class="ks-prod-grid">' +
                    g.items.map(function (p) { return buildProdItemHtml(p, cartQtyMap, resellerOn); }).join('') +
                  '</div>' +
                '</div>';
            }).join('');

        root.innerHTML = '' +
          '<div class="ks-jump-bar ks-zone-jump">' +
            '<button type="button" class="ks-jump-btn" data-jump-zone="qa">1. Menu Cepat</button>' +
            '<button type="button" class="ks-jump-btn" data-jump-zone="prod">2. Katalog Produk</button>' +
            '<button type="button" class="ks-jump-btn" data-jump-zone="cart">3. Keranjang &amp; Bayar (' + totalCartItems + ')</button>' +
          '</div>' +
          '<section id="wposKasirZoneProdCard">' +
            '<div class="ks-card-head">' +
              '<div class="ks-head-left">' +
                '<span class="ks-cat-dot" style="background:rgba(5,150,105,0.12);color:#059669;">2</span>' +
                '<span class="ks-cat-title">Katalog &amp; Cari Produk</span>' +
              '</div>' +
              '<span class="ks-cat-meta">' + (resellerOn ? 'Mode Reseller' : 'Mode Normal') + '</span>' +
            '</div>' +
            '<div class="ks-card-body">' +
              buildToolbarHtml(resellerOn) +
              '<div style="margin-top:10px;">' + sectionsHtml + '</div>' +
            '</div>' +
          '</section>';
      }

      /* Bind interactive events */
      var scroller = document.getElementById('ksScrollContainer');
      if (scroller && prevScrollTop > 0) scroller.scrollTop = prevScrollTop;

      var searchInp = document.getElementById('ksSearchInput');
      if (searchInp) {
        if (wasFocused) {
          searchInp.focus();
          try { searchInp.setSelectionRange(selPos, selPos); } catch (e) {}
        }
        searchInp.addEventListener('input', function () {
          stackSearch = searchInp.value;
          scheduleRender();
        });
      }

      var scanBtn = document.getElementById('ksScanBtn');
      if (scanBtn) {
        scanBtn.addEventListener('click', function () {
          var origScan = document.getElementById('btnScan');
          if (origScan) origScan.click();
        });
      }

      var resInp = document.getElementById('ksResellerNameInput');
      if (resInp) {
        resInp.addEventListener('input', function () {
          var origRes = document.getElementById('resellerCounterInput');
          if (origRes) origRes.value = resInp.value;
          if (typeof window.handleResellerCounterInput === 'function') {
            window.handleResellerCounterInput(resInp.value);
          }
        });
      }

      var resBookBtn = document.getElementById('ksResellerBookBtn');
      if (resBookBtn) {
        resBookBtn.addEventListener('click', function () {
          if (typeof window.openModalKelolaReseller === 'function') {
            window.openModalKelolaReseller();
          }
        });
      }

      root.querySelectorAll('.ks-mode-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var wantRes = btn.getAttribute('data-ksmode') === 'reseller';
          var targetOrig = document.getElementById(wantRes ? 'btnResellerMode' : 'btnNormalMode');
          if (targetOrig) targetOrig.click();
          scheduleRender();
        });
      });

      root.querySelectorAll('.ks-prod-item').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var pid = btn.getAttribute('data-pid');
          if (pid && typeof window.addToCart === 'function') {
            window.addToCart(pid);
            scheduleRender();
          }
        });
      });

      root.querySelectorAll('[data-jump-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-jump-cat');
          var card = root.querySelector('[data-cat-card="' + cid.replace(/"/g, '\\"') + '"]');
          scrollToEl(card, scroller);
        });
      });

      root.querySelectorAll('[data-head-cat]').forEach(function (head) {
        head.addEventListener('click', function () {
          var cid = head.getAttribute('data-head-cat');
          var card = root.querySelector('[data-cat-card="' + cid.replace(/"/g, '\\"') + '"]');
          scrollToEl(card, scroller);
        });
      });

      root.querySelectorAll('[data-jump-zone]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var z = btn.getAttribute('data-jump-zone');
          var el = z === 'qa'
            ? document.querySelector('.quick-actions-bar')
            : z === 'prod'
              ? document.getElementById('wposKasirZoneProdCard')
              : document.getElementById('cartSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });

      if (scroller) {
        var cards = Array.from(scroller.querySelectorAll('.ks-stack-card'));
        var onScroll = function () {
          var sTop = scroller.getBoundingClientRect().top;
          cards.forEach(function (card, i) {
            var next = cards[i + 1];
            if (!next) { card.classList.remove('is-buried'); return; }
            var cR = card.getBoundingClientRect();
            var nR = next.getBoundingClientRect();
            card.classList.toggle('is-buried', (nR.top - cR.top) < 62 && (cR.top - sTop) <= 150);
          });
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
      }

      updateMobileDock();
    }

    function scheduleRender() {
      if (renderScheduled) return;
      renderScheduled = true;
      window.requestAnimationFrame(renderStackView);
    }

    /* Observe real Kasir DOM updates so stack stays 100% in sync */
    ['productsGrid', 'categoryGrid', 'cartItems', 'total', 'cartCount'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      try {
        var obs = new MutationObserver(function () {
          if (activeLayout !== 'standard') scheduleRender();
        });
        obs.observe(el, { childList: true, subtree: true, characterData: true });
      } catch (e) {}
    });

    /* Apply cached layout immediately, then sync global Firestore layout */
    renderStackView();

    function syncKasirGlobal() {
      loadGlobalLayout().then(function (cloudLayout) {
        if (cloudLayout !== activeLayout) {
          activeLayout = cloudLayout;
          renderStackView();
        }
      });
    }

    if (typeof firebase !== 'undefined' && firebase.auth) {
      firebase.auth().onAuthStateChanged(function (user) {
        if (user) syncKasirGlobal();
      });
    } else {
      syncKasirGlobal();
    }
  }

  window.WebPOSKasirLayout = {
    LAYOUTS: LAYOUTS,
    getCached: getCachedLayout,
    loadGlobal: loadGlobalLayout,
    saveGlobal: saveGlobalLayout
  };

  function boot() {
    if (document.getElementById('kasirLayoutPickerMount')) initSettingTab();
    if (document.getElementById('productsGrid') && document.getElementById('cartSection')) initKasirEngine();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();