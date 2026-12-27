/* ============================================================================
 * WebPOS — Modul Stok Opname Cepat (Cek Fisik vs Stok Sistem + Scan Barcode)
 * File: js/stok-opname.js
 * - Standalone & non-destruktif (otomatis injeksi tombol di Produk & Laporan Stok)
 * - Multi-tenant aman (draft & data terisolasi per toko via WebPOSTenant)
 * - Mendukung Scan Kamera APK Android/iOS + Scanner USB/Bluetooth + Input Manual
 * - Menghormati hak akses aksi_produk_edit & aksi_produk_lihat_modal
 * - Batch update aman (chunk 200 item/batch) + stock_history + AuditLogger + Export CSV
 * ============================================================================ */
(function initWebPOSStokOpname() {
  if (window.WebPOSStokOpname) return;

  var MODAL_ID = 'wposOpnameModal';
  var CONFIRM_ID = 'wposOpnameConfirmModal';
  var STYLE_ID = 'wposOpnameStyle';
  var BTN_ID = 'btnOpenStokOpname';
  var DRAFT_PREFIX = 'wpos_stok_opname_draft_v1_';

  var state = {
    isOpen: false,
    isLoading: false,
    isSaving: false,
    products: [],
    categoriesMap: {},
    hiddenUnlimitedCount: 0,
    draft: {
      physical: {},
      itemNote: {},
      globalNote: '',
      updatedAt: 0
    },
    filterTab: 'all', // all | checked | diff | unchecked
    categoryFilter: '',
    searchQuery: '',
    scanIncrementMode: false, // false = fokus input, true = scan otomatis +1
    highlightId: '',
    prevScanHandler: null,
    hasWrappedScan: false,
    lastSavedSummary: null,
    lastSavedRows: null
  };

  // ---------------- HELPERS ----------------
  function getStoreId() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getActiveStoreId === 'function') {
        return String(window.WebPOSTenant.getActiveStoreId() || 'legacy');
      }
    } catch (e) {}
    return 'legacy';
  }

  function getStoreName() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreName === 'function') {
        var n = window.WebPOSTenant.getStoreName();
        if (n) return n;
      }
    } catch (e) {}
    return localStorage.getItem('webpos_store_name') || 'Toko';
  }

  function getDraftKey() {
    return DRAFT_PREFIX + getStoreId();
  }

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

  function escAttr(str) {
    return String(str == null ? '' : str).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function formatRp(num) {
    var n = Math.round(Number(num) || 0);
    var sign = n < 0 ? '-' : '';
    var absStr = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return sign + 'Rp ' + absStr;
  }

  function getTodayDateStr() {
    try {
      if (window.Utils && typeof window.Utils.getTodayString === 'function') {
        return window.Utils.getTodayString();
      }
      if (window.Utils && typeof window.Utils.getLocalDateString === 'function') {
        return window.Utils.getLocalDateString();
      }
    } catch (e) {}
    var d = new Date();
    var yyyy = d.getFullYear();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return yyyy + '-' + mm + '-' + dd;
  }

  function notify(msg, type) {
    try {
      if (window.Utils && typeof window.Utils.showToast === 'function') {
        window.Utils.showToast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var existing = document.getElementById('wposOpnameToast');
    if (existing) existing.remove();
    var el = document.createElement('div');
    el.id = 'wposOpnameToast';
    var bg = type === 'error' ? '#dc2626' : (type === 'success' ? '#059669' : (type === 'warning' ? '#d97706' : '#1e293b'));
    el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:99999;background:' + bg + ';color:#fff;padding:10px 18px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,.25);max-width:90vw;text-align:center;';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function() { if (el && el.parentNode) el.remove(); }, 3000);
  }

  function playScanBeep(ok) {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = ok ? 'sine' : 'triangle';
      osc.frequency.value = ok ? 920 : 320;
      gain.gain.value = 0.06;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.09 : 0.16));
    } catch (e) {}
  }

  function checkPerm(permKey, fallbackDefault) {
    try {
      var role = String(window.currentUserRole || localStorage.getItem('webpos_user_role') || '').toLowerCase();
      if (role === 'developer' || role === 'owner') return true;
      var saved = JSON.parse(localStorage.getItem('webpos_user_permissions') || '{}');
      if (saved && saved[permKey] === undefined && permKey === 'aksi_produk_edit' && saved.aksi_produk_kelola !== undefined) {
        return !!saved.aksi_produk_kelola;
      }
      if (typeof RoleGuard !== 'undefined' && typeof RoleGuard.hasPerm === 'function') {
        return RoleGuard.hasPerm(permKey, true, false);
      }
      if (role === 'admin') return true;
      if (role === 'kasir') return !!fallbackDefault;
      return true;
    } catch (e) {
      return !!fallbackDefault;
    }
  }

  function canEditStock() {
    return checkPerm('aksi_produk_edit', false);
  }

  function canSeeCost() {
    return checkPerm('aksi_produk_lihat_modal', false);
  }

  function getUserDisplayName() {
    try {
      var el = document.getElementById('userName');
      if (el && el.textContent && el.textContent.trim() && el.textContent.indexOf('Memuat') === -1 && el.textContent.indexOf('Loading') === -1) {
        return el.textContent.trim();
      }
      var authInst = window.auth || (window.firebase && firebase.auth ? firebase.auth() : null);
      if (authInst && authInst.currentUser) {
        return authInst.currentUser.displayName || (authInst.currentUser.email ? authInst.currentUser.email.split('@')[0] : 'Kasir');
      }
    } catch (e) {}
    return localStorage.getItem('webpos_user_name') || 'Pengguna';
  }

  function getProductCost(p) {
    var val = p.costPrice !== undefined ? p.costPrice : (p.buyPrice !== undefined ? p.buyPrice : p.cost);
    var n = Math.round(Number(val) || 0);
    return n > 0 ? n : 0;
  }

  function getProductSysStock(p) {
    return Math.round(Number(p.stock) || 0);
  }

  function isUnlimitedProduct(p) {
    return !!p.isUnlimited || (Number(p.stock) || 0) >= 9999;
  }

  // ---------------- DRAFT STORAGE ----------------
  function loadDraft() {
    var empty = { physical: {}, itemNote: {}, globalNote: '', updatedAt: 0 };
    try {
      var raw = localStorage.getItem(getDraftKey());
      if (!raw) return empty;
      var parsed = JSON.parse(raw);
      return {
        physical: (parsed && typeof parsed.physical === 'object' && parsed.physical) ? parsed.physical : {},
        itemNote: (parsed && typeof parsed.itemNote === 'object' && parsed.itemNote) ? parsed.itemNote : {},
        globalNote: (parsed && typeof parsed.globalNote === 'string') ? parsed.globalNote : '',
        updatedAt: Number(parsed && parsed.updatedAt) || 0
      };
    } catch (e) {
      return empty;
    }
  }

  function saveDraft() {
    try {
      state.draft.updatedAt = Date.now();
      localStorage.setItem(getDraftKey(), JSON.stringify(state.draft));
    } catch (e) {}
  }

  function clearDraft() {
    state.draft = { physical: {}, itemNote: {}, globalNote: '', updatedAt: 0 };
    try {
      localStorage.removeItem(getDraftKey());
    } catch (e) {}
  }

  // ---------------- CALCULATIONS ----------------
  function computeStats() {
    var totalProducts = state.products.length;
    var checkedCount = 0;
    var matchedCount = 0;
    var diffCount = 0;
    var shortageItems = 0;
    var surplusItems = 0;
    var shortageQty = 0;
    var surplusQty = 0;
    var lossValue = 0;
    var gainValue = 0;
    var changedRows = [];
    var checkedRows = [];

    for (var i = 0; i < state.products.length; i++) {
      var p = state.products[i];
      var hasVal = Object.prototype.hasOwnProperty.call(state.draft.physical, p.id);
      if (!hasVal) continue;

      var physRaw = state.draft.physical[p.id];
      if (physRaw === '' || physRaw === null || physRaw === undefined || isNaN(Number(physRaw))) continue;

      var phys = Math.max(0, Math.round(Number(physRaw)));
      var sys = getProductSysStock(p);
      var diff = phys - sys;
      var cost = getProductCost(p);
      var diffValue = diff * cost;
      var note = (state.draft.itemNote && state.draft.itemNote[p.id]) ? String(state.draft.itemNote[p.id]).trim() : '';

      checkedCount++;
      var row = {
        id: p.id,
        name: p.name || 'Tanpa Nama',
        code: p.code || '',
        barcode: p.barcode || '',
        categoryName: state.categoriesMap[p.categoryId] || p.categoryName || 'Umum',
        unit: p.unit || 'pcs',
        sysStock: sys,
        physStock: phys,
        diff: diff,
        costPrice: cost,
        diffValue: diffValue,
        note: note
      };
      checkedRows.push(row);

      if (diff === 0) {
        matchedCount++;
      } else {
        diffCount++;
        changedRows.push(row);
        if (diff < 0) {
          shortageItems++;
          shortageQty += Math.abs(diff);
          lossValue += Math.abs(diff) * cost;
        } else {
          surplusItems++;
          surplusQty += diff;
          gainValue += diff * cost;
        }
      }
    }

    return {
      totalProducts: totalProducts,
      checkedCount: checkedCount,
      matchedCount: matchedCount,
      diffCount: diffCount,
      shortageItems: shortageItems,
      surplusItems: surplusItems,
      shortageQty: shortageQty,
      surplusQty: surplusQty,
      lossValue: lossValue,
      gainValue: gainValue,
      netValue: gainValue - lossValue,
      changedRows: changedRows,
      checkedRows: checkedRows
    };
  }

  // ---------------- STYLES ----------------
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.wpos-opn-btn{border-color:#059669 !important;color:#059669 !important;font-weight:700 !important;}',
      '.wpos-opn-btn:hover{background:#059669 !important;color:#fff !important;}',
      'body.dark-mode .wpos-opn-btn,[data-theme="dark"] .wpos-opn-btn{border-color:#34d399 !important;color:#34d399 !important;}',
      'body.dark-mode .wpos-opn-btn:hover,[data-theme="dark"] .wpos-opn-btn:hover{background:#059669 !important;color:#fff !important;}',

      '.toast-container,#toastContainer{z-index:10060 !important;}',
      '.wpos-opn-overlay{position:fixed;inset:0;z-index:9995;background:rgba(15,23,42,.62);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}',
      '.wpos-opn-overlay.active{display:flex;}',
      '.wpos-opn-dialog{width:100%;max-width:980px;max-height:92dvh;background:var(--bg-surface,#ffffff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;animation:wposOpnFade .18s ease-out;}',
      '@keyframes wposOpnFade{from{opacity:0;transform:translateY(8px) scale(.985);}to{opacity:1;transform:translateY(0) scale(1);}}',

      '.wpos-opn-header{padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--bg-surface,#ffffff);flex-shrink:0;}',
      '.wpos-opn-title-wrap{display:flex;align-items:center;gap:11px;min-width:0;}',
      '.wpos-opn-icon{width:38px;height:38px;border-radius:11px;background:rgba(5,150,105,.12);color:#059669;display:flex;align-items:center;justify-content:center;font-size:17px;flex-shrink:0;}',
      '.wpos-opn-title{margin:0;font-size:16px;font-weight:800;line-height:1.25;color:var(--text-main,#0f172a);}',
      '.wpos-opn-sub{margin:2px 0 0;font-size:12px;color:var(--text-muted,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.wpos-opn-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:transparent;color:var(--text-muted,#64748b);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;}',
      '.wpos-opn-close:hover{background:rgba(239,68,68,.1);color:#ef4444;border-color:rgba(239,68,68,.3);}',

      '.wpos-opn-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px 18px;display:flex;flex-direction:column;gap:12px;background:var(--bg-body,#f8fafc);}',

      '.wpos-opn-kpi-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}',
      '.wpos-opn-kpi{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:10px 12px;}',
      '.wpos-opn-kpi-lbl{font-size:11px;font-weight:700;color:var(--text-muted,#64748b);text-transform:uppercase;letter-spacing:.02em;}',
      '.wpos-opn-kpi-val{font-size:16px;font-weight:800;margin-top:3px;color:var(--text-main,#0f172a);word-break:break-word;}',
      '.wpos-opn-kpi-sub{font-size:11px;color:var(--text-muted,#64748b);margin-top:2px;}',
      '.wpos-opn-kpi.loss .wpos-opn-kpi-val{color:#dc2626;}',
      '.wpos-opn-kpi.gain .wpos-opn-kpi-val{color:#059669;}',
      '.wpos-opn-kpi.info .wpos-opn-kpi-val{color:#2563eb;}',

      '.wpos-opn-controls{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;}',
      '.wpos-opn-scan-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}',
      '.wpos-opn-search-wrap{flex:1;min-width:190px;position:relative;display:flex;align-items:center;}',
      '.wpos-opn-search-wrap i{position:absolute;left:12px;color:var(--text-muted,#64748b);font-size:14px;pointer-events:none;}',
      '.wpos-opn-input{width:100%;height:40px;padding:0 12px 0 36px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13.5px;outline:none;box-sizing:border-box;}',
      '.wpos-opn-input:focus{border-color:#059669;box-shadow:0 0 0 3px rgba(5,150,105,.15);background:var(--bg-surface,#ffffff);}',
      '.wpos-opn-btn-scan{height:40px;padding:0 14px;border-radius:10px;border:none;background:#059669;color:#fff;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;}',
      '.wpos-opn-btn-scan:hover{background:#047857;}',
      '.wpos-opn-select{height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;max-width:190px;}',

      '.wpos-opn-subbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.wpos-opn-tabs{display:flex;gap:6px;flex-wrap:wrap;}',
      '.wpos-opn-tab{padding:5px 11px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:transparent;color:var(--text-muted,#64748b);font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-opn-tab.active{background:#0f172a;color:#fff;border-color:#0f172a;}',
      'body.dark-mode .wpos-opn-tab.active,[data-theme="dark"] .wpos-opn-tab.active{background:#10b981;color:#052e16;border-color:#10b981;}',
      '.wpos-opn-toggle-mode{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;color:var(--text-main,#0f172a);cursor:pointer;user-select:none;padding:4px 9px;border-radius:8px;background:rgba(5,150,105,.09);border:1px solid rgba(5,150,105,.25);}',
      '.wpos-opn-toggle-mode input{accent-color:#059669;width:15px;height:15px;cursor:pointer;}',

      '.wpos-opn-list{display:flex;flex-direction:column;gap:8px;}',
      '.wpos-opn-item{background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:11px 13px;display:flex;flex-direction:column;gap:8px;transition:border-color .15s,box-shadow .15s,background .15s;}',
      '.wpos-opn-item.is-checked{border-color:rgba(5,150,105,.45);}',
      '.wpos-opn-item.is-shortage{border-color:rgba(220,38,38,.55);background:rgba(220,38,38,.03);}',
      '.wpos-opn-item.is-surplus{border-color:rgba(37,99,235,.5);background:rgba(37,99,235,.03);}',
      '.wpos-opn-item.is-highlight{box-shadow:0 0 0 3px rgba(5,150,105,.35);border-color:#059669;}',

      '.wpos-opn-item-main{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
      '.wpos-opn-item-info{flex:1;min-width:180px;}',
      '.wpos-opn-item-name{font-size:14px;font-weight:800;color:var(--text-main,#0f172a);line-height:1.3;}',
      '.wpos-opn-item-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;font-size:11.5px;color:var(--text-muted,#64748b);}',
      '.wpos-opn-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;background:var(--bg-body,#f1f5f9);color:var(--text-muted,#475569);font-weight:600;font-size:11px;}',
      '.wpos-opn-chip.off{background:rgba(239,68,68,.12);color:#dc2626;}',

      '.wpos-opn-item-ctrl{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.wpos-opn-sys{text-align:center;min-width:62px;padding:4px 8px;border-radius:9px;background:var(--bg-body,#f1f5f9);}',
      '.wpos-opn-sys-lbl{font-size:10px;font-weight:700;color:var(--text-muted,#64748b);text-transform:uppercase;}',
      '.wpos-opn-sys-val{font-size:14px;font-weight:800;color:var(--text-main,#0f172a);}',

      '.wpos-opn-stepper{display:inline-flex;align-items:center;border:1px solid var(--border,#cbd5e1);border-radius:10px;overflow:hidden;background:var(--bg-surface,#ffffff);}',
      '.wpos-opn-step-btn{width:34px;height:36px;border:none;background:var(--bg-body,#f1f5f9);color:var(--text-main,#0f172a);font-size:15px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;}',
      '.wpos-opn-step-btn:hover{background:#e2e8f0;}',
      '.wpos-opn-phys-input{width:68px;height:36px;border:none;text-align:center;font-size:14px;font-weight:800;background:transparent;color:var(--text-main,#0f172a);outline:none;-moz-appearance:textfield;}',
      '.wpos-opn-phys-input::-webkit-outer-spin-button,.wpos-opn-phys-input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0;}',

      '.wpos-opn-quick-ok{height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(5,150,105,.4);background:rgba(5,150,105,.1);color:#059669;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}',
      '.wpos-opn-quick-ok:hover{background:#059669;color:#fff;}',
      '.wpos-opn-quick-clr{width:32px;height:36px;border-radius:9px;border:1px solid var(--border,#cbd5e1);background:transparent;color:var(--text-muted,#64748b);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}',
      '.wpos-opn-quick-clr:hover{color:#dc2626;border-color:rgba(220,38,38,.4);background:rgba(220,38,38,.08);}',

      '.wpos-opn-diff-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:7px;border-top:1px dashed var(--border,#e2e8f0);}',
      '.wpos-opn-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:7px;font-size:12px;font-weight:800;}',
      '.wpos-opn-badge.ok{background:rgba(5,150,105,.13);color:#059669;}',
      '.wpos-opn-badge.loss{background:rgba(220,38,38,.13);color:#dc2626;}',
      '.wpos-opn-badge.gain{background:rgba(37,99,235,.13);color:#2563eb;}',
      '.wpos-opn-item-note{flex:1;min-width:170px;height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:12px;outline:none;}',
      '.wpos-opn-item-note:focus{border-color:#059669;background:var(--bg-surface,#ffffff);}',

      '.wpos-opn-footer{padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);background:var(--bg-surface,#ffffff);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;flex-shrink:0;}',
      '.wpos-opn-footer-left{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.wpos-opn-footer-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.wpos-opn-fbtn{height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;}',
      '.wpos-opn-fbtn:hover{filter:brightness(.96);}',
      '.wpos-opn-fbtn.primary{background:#059669;border-color:#059669;color:#fff;}',
      '.wpos-opn-fbtn.primary:hover{background:#047857;}',
      '.wpos-opn-fbtn.primary:disabled{opacity:.5;cursor:not-allowed;}',
      '.wpos-opn-fbtn.danger{color:#dc2626;border-color:rgba(220,38,38,.35);background:rgba(220,38,38,.06);}',

      '.wpos-opn-confirm-overlay{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.7);display:none;align-items:center;justify-content:center;padding:16px;}',
      '.wpos-opn-confirm-overlay.active{display:flex;}',
      '.wpos-opn-confirm-box{width:100%;max-width:460px;max-height:88dvh;overflow-y:auto;background:var(--bg-surface,#ffffff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:16px;padding:18px;box-shadow:0 22px 50px rgba(0,0,0,.32);}',
      '.wpos-opn-confirm-box h4{margin:0 0 8px;font-size:16px;font-weight:800;}',
      '.wpos-opn-summary-list{background:var(--bg-body,#f8fafc);border:1px solid var(--border,#e2e8f0);border-radius:11px;padding:10px 12px;margin:10px 0;font-size:13px;display:flex;flex-direction:column;gap:5px;}',
      '.wpos-opn-summary-line{display:flex;justify-content:space-between;gap:10px;}',
      '.wpos-opn-textarea{width:100%;min-height:66px;padding:9px 11px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--bg-body,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;resize:vertical;box-sizing:border-box;font-family:inherit;}',

      '.wpos-opn-done-card{background:var(--bg-surface,#ffffff);border:1px solid rgba(5,150,105,.35);border-radius:16px;padding:24px 18px;text-align:center;max-width:520px;margin:14px auto;}',
      '.wpos-opn-done-icon{width:56px;height:56px;border-radius:50%;background:rgba(5,150,105,.14);color:#059669;display:inline-flex;align-items:center;justify-content:center;font-size:24px;margin-bottom:10px;}',

      'body.dark-mode .wpos-opn-dialog,[data-theme="dark"] .wpos-opn-dialog,body.dark-mode .wpos-opn-confirm-box,[data-theme="dark"] .wpos-opn-confirm-box{background:#1e293b;color:#f1f5f9;border-color:#334155;}',
      'body.dark-mode .wpos-opn-header,[data-theme="dark"] .wpos-opn-header,body.dark-mode .wpos-opn-footer,[data-theme="dark"] .wpos-opn-footer{background:#1e293b;border-color:#334155;}',
      'body.dark-mode .wpos-opn-body,[data-theme="dark"] .wpos-opn-body{background:#0f172a;}',
      'body.dark-mode .wpos-opn-kpi,[data-theme="dark"] .wpos-opn-kpi,body.dark-mode .wpos-opn-controls,[data-theme="dark"] .wpos-opn-controls,body.dark-mode .wpos-opn-item,[data-theme="dark"] .wpos-opn-item,body.dark-mode .wpos-opn-done-card,[data-theme="dark"] .wpos-opn-done-card{background:#1e293b;border-color:#334155;}',
      'body.dark-mode .wpos-opn-input,[data-theme="dark"] .wpos-opn-input,body.dark-mode .wpos-opn-select,[data-theme="dark"] .wpos-opn-select,body.dark-mode .wpos-opn-item-note,[data-theme="dark"] .wpos-opn-item-note,body.dark-mode .wpos-opn-textarea,[data-theme="dark"] .wpos-opn-textarea,body.dark-mode .wpos-opn-summary-list,[data-theme="dark"] .wpos-opn-summary-list{background:#0f172a;color:#f1f5f9;border-color:#334155;}',
      'body.dark-mode .wpos-opn-sys,[data-theme="dark"] .wpos-opn-sys,body.dark-mode .wpos-opn-chip,[data-theme="dark"] .wpos-opn-chip,body.dark-mode .wpos-opn-step-btn,[data-theme="dark"] .wpos-opn-step-btn,body.dark-mode .wpos-opn-fbtn,[data-theme="dark"] .wpos-opn-fbtn{background:#0f172a;color:#e2e8f0;border-color:#334155;}',
      'body.dark-mode .wpos-opn-stepper,[data-theme="dark"] .wpos-opn-stepper{background:#0f172a;border-color:#334155;}',
      'body.dark-mode .wpos-opn-phys-input,[data-theme="dark"] .wpos-opn-phys-input{color:#f8fafc;}',

      '@media (max-width:720px){',
      '  .wpos-opn-overlay{padding:6px;}',
      '  .wpos-opn-dialog{max-height:95dvh;border-radius:14px;}',
      '  .wpos-opn-header,.wpos-opn-body,.wpos-opn-footer{padding:11px 12px;}',
      '  .wpos-opn-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr));}',
      '  .wpos-opn-select{max-width:none;width:100%;}',
      '  .wpos-opn-item-ctrl{width:100%;justify-content:space-between;}',
      '  .wpos-opn-footer{flex-direction:column;align-items:stretch;}',
      '  .wpos-opn-footer-left,.wpos-opn-footer-right{width:100%;justify-content:space-between;}',
      '  .wpos-opn-fbtn{flex:1;justify-content:center;}',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ---------------- DOM BUILD ----------------
  function ensureModalDOM() {
    injectStyles();
    if (document.getElementById(MODAL_ID)) return;

    var wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'wpos-opn-overlay';
    wrap.innerHTML = [
      '<div class="wpos-opn-dialog" role="dialog" aria-modal="true" aria-labelledby="wposOpnTitle">',
      '  <div class="wpos-opn-header">',
      '    <div class="wpos-opn-title-wrap">',
      '      <div class="wpos-opn-icon"><i class="fas fa-clipboard-check"></i></div>',
      '      <div style="min-width:0;">',
      '        <h3 class="wpos-opn-title" id="wposOpnTitle">Stok Opname Cepat</h3>',
      '        <p class="wpos-opn-sub" id="wposOpnSub">Scan barcode atau cari barang, lalu masukkan jumlah fisik di rak.</p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="wpos-opn-close" id="wposOpnCloseBtn" title="Tutup"><i class="fas fa-times"></i></button>',
      '  </div>',
      '  <div class="wpos-opn-body" id="wposOpnBody"></div>',
      '  <div class="wpos-opn-footer" id="wposOpnFooter">',
      '    <div class="wpos-opn-footer-left">',
      '      <button type="button" class="wpos-opn-fbtn danger" id="wposOpnResetBtn" title="Kosongkan hitungan draft"><i class="fas fa-undo"></i> Reset Draft</button>',
      '      <button type="button" class="wpos-opn-fbtn" id="wposOpnExportBtn" title="Download Berita Acara CSV"><i class="fas fa-file-csv"></i> Export CSV</button>',
      '    </div>',
      '    <div class="wpos-opn-footer-right">',
      '      <button type="button" class="wpos-opn-fbtn" id="wposOpnCancelBtn">Tutup</button>',
      '      <button type="button" class="wpos-opn-fbtn primary" id="wposOpnSaveBtn"><i class="fas fa-save"></i> Simpan Opname</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(wrap);

    var confirmWrap = document.createElement('div');
    confirmWrap.id = CONFIRM_ID;
    confirmWrap.className = 'wpos-opn-confirm-overlay';
    confirmWrap.innerHTML = [
      '<div class="wpos-opn-confirm-box" role="dialog" aria-modal="true">',
      '  <h4><i class="fas fa-check-double" style="color:#059669;margin-right:6px;"></i>Konfirmasi Simpan Stok Opname</h4>',
      '  <div id="wposOpnConfirmSummary"></div>',
      '  <label style="display:block;font-size:12px;font-weight:700;margin:10px 0 5px;">Catatan Berita Acara / Audit (opsional)</label>',
      '  <textarea id="wposOpnGlobalNote" class="wpos-opn-textarea" placeholder="Contoh: Opname rutin mingguan etalase depan"></textarea>',
      '  <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">',
      '    <button type="button" class="wpos-opn-fbtn" id="wposOpnConfirmCancel">Batal</button>',
      '    <button type="button" class="wpos-opn-fbtn primary" id="wposOpnConfirmSubmit"><i class="fas fa-check"></i> Ya, Perbarui Stok</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(confirmWrap);

    document.getElementById('wposOpnCloseBtn').onclick = closeModal;
    document.getElementById('wposOpnCancelBtn').onclick = closeModal;
    document.getElementById('wposOpnResetBtn').onclick = handleResetDraft;
    document.getElementById('wposOpnExportBtn').onclick = function() { exportCsv(null); };
    document.getElementById('wposOpnSaveBtn').onclick = openConfirmDialog;
    document.getElementById('wposOpnConfirmCancel').onclick = closeConfirmDialog;
    document.getElementById('wposOpnConfirmSubmit').onclick = commitOpnameBatch;

    wrap.addEventListener('click', function(e) {
      if (e.target === wrap && !state.isSaving) closeModal();
    });
    confirmWrap.addEventListener('click', function(e) {
      if (e.target === confirmWrap && !state.isSaving) closeConfirmDialog();
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && state.isOpen && !state.isSaving) {
        var cf = document.getElementById(CONFIRM_ID);
        if (cf && cf.classList.contains('active')) {
          closeConfirmDialog();
        } else {
          closeModal();
        }
      }
    });
  }

  // ---------------- BARCODE BRIDGE ----------------
  function attachScanInterceptor() {
    if (state.hasWrappedScan) return;
    state.prevScanHandler = window.handleScanResult || null;
    state.hasWrappedScan = true;
    window.handleScanResult = function(rawCode) {
      if (state.isOpen) {
        handleScannedBarcode(rawCode);
        return;
      }
      if (typeof state.prevScanHandler === 'function') {
        state.prevScanHandler(rawCode);
      }
    };
  }

  function detachScanInterceptor() {
    if (!state.hasWrappedScan) return;
    if (state.prevScanHandler) {
      window.handleScanResult = state.prevScanHandler;
    } else {
      try { delete window.handleScanResult; } catch (e) { window.handleScanResult = undefined; }
    }
    state.prevScanHandler = null;
    state.hasWrappedScan = false;
  }

  function triggerBarcodeScan() {
    if (window.AndroidBridge && typeof window.AndroidBridge.scanBarcode === 'function') {
      window.AndroidBridge.scanBarcode();
      return;
    }
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.scanBarcode) {
      window.webkit.messageHandlers.scanBarcode.postMessage({ action: 'scan' });
      return;
    }
    var inp = document.getElementById('wposOpnSearch');
    if (inp) {
      inp.focus();
      inp.select();
    }
    notify('Arahkan scanner USB/Bluetooth atau ketik barcode lalu tekan Enter', 'info');
  }

  function handleScannedBarcode(rawCode) {
    var code = String(rawCode || '').trim();
    if (!code) return;
    var lc = code.toLowerCase();

    var found = null;
    for (var i = 0; i < state.products.length; i++) {
      var p = state.products[i];
      var b = String(p.barcode || '').trim().toLowerCase();
      var c = String(p.code || '').trim().toLowerCase();
      if ((b && b === lc) || (c && c === lc)) {
        found = p;
        break;
      }
    }

    if (!found) {
      playScanBeep(false);
      state.searchQuery = code;
      state.filterTab = 'all';
      state.categoryFilter = '';
      renderBody();
      var sInp = document.getElementById('wposOpnSearch');
      if (sInp) { sInp.value = code; sInp.focus(); }
      notify('Barcode "' + code + '" tidak ditemukan di stok fisik toko ini', 'warning');
      return;
    }

    playScanBeep(true);
    state.filterTab = 'all';
    state.categoryFilter = '';
    state.searchQuery = '';
    state.highlightId = found.id;

    if (state.scanIncrementMode) {
      var hasVal = Object.prototype.hasOwnProperty.call(state.draft.physical, found.id);
      var currentPhys = hasVal ? Math.max(0, Math.round(Number(state.draft.physical[found.id]) || 0)) : 0;
      state.draft.physical[found.id] = currentPhys + 1;
      saveDraft();
      renderBody();
      notify('+1 ' + found.name + ' (Fisik: ' + (currentPhys + 1) + ')', 'success');
      scrollToItem(found.id, false);
    } else {
      renderBody();
      notify('Ditemukan: ' + found.name, 'success');
      scrollToItem(found.id, true);
    }
  }

  function scrollToItem(prodId, focusInput) {
    var safeId = escAttr(prodId);
    setTimeout(function() {
      var rowEl = document.querySelector('[data-opn-row="' + safeId + '"]');
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (focusInput) {
        var inp = document.querySelector('[data-opn-input="' + safeId + '"]');
        if (inp) {
          inp.focus();
          inp.select();
        }
      }
    }, 80);
  }

  // ---------------- DATA LOADING ----------------
  async function loadFreshProducts() {
    state.isLoading = true;
    state.lastSavedSummary = null;
    state.lastSavedRows = null;
    renderBody();

    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) throw new Error('Database belum siap');

      var results = await Promise.all([
        dbInst.collection('products').get(),
        dbInst.collection('categories').get().catch(function() { return null; })
      ]);

      var prodSnap = results[0];
      var catSnap = results[1];
      var cats = {};
      if (catSnap) {
        catSnap.forEach(function(doc) {
          var d = doc.data() || {};
          cats[doc.id] = d.name || d.title || 'Umum';
        });
      }
      state.categoriesMap = cats;

      var list = [];
      var unlCount = 0;
      prodSnap.forEach(function(doc) {
        var d = doc.data() || {};
        if (d.status === 'deleted') return;
        if (isUnlimitedProduct(d)) {
          unlCount++;
          return;
        }
        list.push(Object.assign({ id: doc.id }, d));
      });

      list.sort(function(a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'id');
      });

      state.products = list;
      state.hiddenUnlimitedCount = unlCount;
      state.draft = loadDraft();

      // Bersihkan draft ID yang sudah tidak ada di daftar produk toko aktif
      var validMap = {};
      for (var i = 0; i < list.length; i++) validMap[list[i].id] = true;
      var pruned = false;
      Object.keys(state.draft.physical).forEach(function(pid) {
        if (!validMap[pid]) {
          delete state.draft.physical[pid];
          delete state.draft.itemNote[pid];
          pruned = true;
        }
      });
      if (pruned) saveDraft();
    } catch (err) {
      console.error('StokOpname load error:', err);
      notify('Gagal memuat data produk: ' + (err.message || err), 'error');
    } finally {
      state.isLoading = false;
      renderBody();
    }
  }

  // ---------------- RENDER ----------------
  function getFilteredProducts() {
    var q = String(state.searchQuery || '').trim().toLowerCase();
    var cat = state.categoryFilter;
    var tab = state.filterTab;

    return state.products.filter(function(p) {
      if (cat && String(p.categoryId || '') !== cat) return false;

      var hasVal = Object.prototype.hasOwnProperty.call(state.draft.physical, p.id);
      if (tab === 'checked' && !hasVal) return false;
      if (tab === 'unchecked' && hasVal) return false;
      if (tab === 'diff') {
        if (!hasVal) return false;
        var phys = Math.max(0, Math.round(Number(state.draft.physical[p.id]) || 0));
        if (phys - getProductSysStock(p) === 0) return false;
      }

      if (q) {
        var name = String(p.name || '').toLowerCase();
        var code = String(p.code || '').toLowerCase();
        var barcode = String(p.barcode || '').toLowerCase();
        var catName = String(state.categoriesMap[p.categoryId] || '').toLowerCase();
        if (name.indexOf(q) === -1 && code.indexOf(q) === -1 && barcode.indexOf(q) === -1 && catName.indexOf(q) === -1) {
          return false;
        }
      }
      return true;
    });
  }

  function renderBody() {
    var body = document.getElementById('wposOpnBody');
    var footer = document.getElementById('wposOpnFooter');
    var sub = document.getElementById('wposOpnSub');
    if (!body) return;

    if (sub) {
      var unlNote = state.hiddenUnlimitedCount > 0 ? (' • ' + state.hiddenUnlimitedCount + ' produk unlimited dilewati') : '';
      sub.textContent = getStoreName() + ' • ' + state.products.length + ' produk stok fisik' + unlNote;
    }

    if (state.lastSavedSummary) {
      if (footer) footer.style.display = 'none';
      renderSavedResult(body);
      return;
    }
    if (footer) footer.style.display = 'flex';

    if (state.isLoading) {
      body.innerHTML = '<div style="text-align:center;padding:48px 16px;color:var(--text-muted,#64748b);"><i class="fas fa-spinner fa-spin" style="font-size:26px;color:#059669;margin-bottom:10px;display:block;"></i>Memuat stok sistem terbaru...</div>';
      updateFooterButtons(null);
      return;
    }

    var stats = computeStats();
    var showCost = canSeeCost();
    var filtered = getFilteredProducts();

    var kpiHtml = '';
    if (showCost) {
      kpiHtml = [
        '<div class="wpos-opn-kpi-grid">',
        '  <div class="wpos-opn-kpi info"><div class="wpos-opn-kpi-lbl">Sudah Dicek</div><div class="wpos-opn-kpi-val">' + stats.checkedCount + ' / ' + stats.totalProducts + '</div><div class="wpos-opn-kpi-sub">' + stats.matchedCount + ' cocok • ' + stats.diffCount + ' selisih</div></div>',
        '  <div class="wpos-opn-kpi loss"><div class="wpos-opn-kpi-lbl">Selisih Kurang</div><div class="wpos-opn-kpi-val">-' + stats.shortageQty + '</div><div class="wpos-opn-kpi-sub">' + stats.shortageItems + ' produk (' + formatRp(stats.lossValue) + ')</div></div>',
        '  <div class="wpos-opn-kpi gain"><div class="wpos-opn-kpi-lbl">Selisih Lebih</div><div class="wpos-opn-kpi-val">+' + stats.surplusQty + '</div><div class="wpos-opn-kpi-sub">' + stats.surplusItems + ' produk (' + formatRp(stats.gainValue) + ')</div></div>',
        '  <div class="wpos-opn-kpi ' + (stats.netValue < 0 ? 'loss' : (stats.netValue > 0 ? 'gain' : '')) + '"><div class="wpos-opn-kpi-lbl">Selisih Modal Bersih</div><div class="wpos-opn-kpi-val">' + (stats.netValue > 0 ? '+' : '') + formatRp(stats.netValue) + '</div><div class="wpos-opn-kpi-sub">Estimasi nilai modal</div></div>',
        '</div>'
      ].join('');
    } else {
      kpiHtml = [
        '<div class="wpos-opn-kpi-grid">',
        '  <div class="wpos-opn-kpi info"><div class="wpos-opn-kpi-lbl">Sudah Dicek</div><div class="wpos-opn-kpi-val">' + stats.checkedCount + ' / ' + stats.totalProducts + '</div><div class="wpos-opn-kpi-sub">Draft tersimpan otomatis</div></div>',
        '  <div class="wpos-opn-kpi gain"><div class="wpos-opn-kpi-lbl">Stok Cocok</div><div class="wpos-opn-kpi-val">' + stats.matchedCount + '</div><div class="wpos-opn-kpi-sub">Fisik sama dgn sistem</div></div>',
        '  <div class="wpos-opn-kpi loss"><div class="wpos-opn-kpi-lbl">Stok Kurang</div><div class="wpos-opn-kpi-val">-' + stats.shortageQty + '</div><div class="wpos-opn-kpi-sub">' + stats.shortageItems + ' produk</div></div>',
        '  <div class="wpos-opn-kpi info"><div class="wpos-opn-kpi-lbl">Stok Lebih</div><div class="wpos-opn-kpi-val">+' + stats.surplusQty + '</div><div class="wpos-opn-kpi-sub">' + stats.surplusItems + ' produk</div></div>',
        '</div>'
      ].join('');
    }

    var catOpts = '<option value="">Semua Kategori</option>';
    var usedCats = {};
    for (var c = 0; c < state.products.length; c++) {
      var cid = state.products[c].categoryId || '';
      if (cid && !usedCats[cid]) {
        usedCats[cid] = state.categoriesMap[cid] || 'Kategori';
      }
    }
    Object.keys(usedCats).sort(function(a, b) {
      return usedCats[a].localeCompare(usedCats[b], 'id');
    }).forEach(function(cid) {
      catOpts += '<option value="' + escHtml(cid) + '"' + (state.categoryFilter === cid ? ' selected' : '') + '>' + escHtml(usedCats[cid]) + '</option>';
    });

    var controlsHtml = [
      '<div class="wpos-opn-controls">',
      '  <div class="wpos-opn-scan-row">',
      '    <div class="wpos-opn-search-wrap">',
      '      <i class="fas fa-barcode"></i>',
      '      <input type="text" id="wposOpnSearch" class="wpos-opn-input" placeholder="Scan barcode (Enter) atau cari nama / SKU..." value="' + escHtml(state.searchQuery) + '" autocomplete="off">',
      '    </div>',
      '    <button type="button" class="wpos-opn-btn-scan" id="wposOpnScanBtn"><i class="fas fa-camera"></i> Scan Barcode</button>',
      '    <select id="wposOpnCatFilter" class="wpos-opn-select">' + catOpts + '</select>',
      '  </div>',
      '  <div class="wpos-opn-subbar">',
      '    <div class="wpos-opn-tabs">',
      '      <button type="button" class="wpos-opn-tab' + (state.filterTab === 'all' ? ' active' : '') + '" data-opn-tab="all">Semua (' + state.products.length + ')</button>',
      '      <button type="button" class="wpos-opn-tab' + (state.filterTab === 'checked' ? ' active' : '') + '" data-opn-tab="checked">Sudah Dicek (' + stats.checkedCount + ')</button>',
      '      <button type="button" class="wpos-opn-tab' + (state.filterTab === 'diff' ? ' active' : '') + '" data-opn-tab="diff">Ada Selisih (' + stats.diffCount + ')</button>',
      '      <button type="button" class="wpos-opn-tab' + (state.filterTab === 'unchecked' ? ' active' : '') + '" data-opn-tab="unchecked">Belum Dicek (' + (stats.totalProducts - stats.checkedCount) + ')</button>',
      '    </div>',
      '    <label class="wpos-opn-toggle-mode" title="Jika aktif, setiap scan barcode langsung menambah +1 ke stok fisik barang tersebut">',
      '      <input type="checkbox" id="wposOpnScanMode"' + (state.scanIncrementMode ? ' checked' : '') + '>',
      '      <span>Mode Scan +1</span>',
      '    </label>',
      '  </div>',
      '</div>'
    ].join('');

    var listHtml = '';
    if (filtered.length === 0) {
      listHtml = '<div style="text-align:center;padding:34px 16px;color:var(--text-muted,#64748b);background:var(--bg-surface,#fff);border:1px dashed var(--border,#cbd5e1);border-radius:12px;"><i class="fas fa-box-open" style="font-size:26px;margin-bottom:8px;display:block;opacity:.6;"></i>Tidak ada produk pada filter ini.</div>';
    } else {
      var rows = [];
      for (var i = 0; i < filtered.length; i++) {
        rows.push(renderProductRow(filtered[i], showCost));
      }
      listHtml = '<div class="wpos-opn-list" id="wposOpnList">' + rows.join('') + '</div>';
    }

    body.innerHTML = kpiHtml + controlsHtml + listHtml;
    bindBodyEvents();
    updateFooterButtons(stats);
  }

  function renderProductRow(p, showCost) {
    var sys = getProductSysStock(p);
    var cost = getProductCost(p);
    var hasVal = Object.prototype.hasOwnProperty.call(state.draft.physical, p.id);
    var phys = hasVal ? Math.max(0, Math.round(Number(state.draft.physical[p.id]) || 0)) : '';
    var diff = hasVal ? (phys - sys) : 0;
    var diffVal = diff * cost;
    var itemNote = (state.draft.itemNote && state.draft.itemNote[p.id]) ? state.draft.itemNote[p.id] : '';

    var cls = 'wpos-opn-item';
    if (hasVal) {
      if (diff < 0) cls += ' is-shortage';
      else if (diff > 0) cls += ' is-surplus';
      else cls += ' is-checked';
    }
    if (state.highlightId === p.id) cls += ' is-highlight';

    var catName = state.categoriesMap[p.categoryId] || 'Umum';
    var codeChip = p.barcode ? ('<span class="wpos-opn-chip"><i class="fas fa-barcode"></i> ' + escHtml(p.barcode) + '</span>') : (p.code ? ('<span class="wpos-opn-chip">' + escHtml(p.code) + '</span>') : '');
    var offChip = (p.isActive === false) ? '<span class="wpos-opn-chip off">Nonaktif</span>' : '';
    var costChip = (showCost && cost > 0) ? ('<span class="wpos-opn-chip">Modal ' + formatRp(cost) + '</span>') : '';

    var diffHtml = '';
    if (hasVal) {
      var badgeCls = diff < 0 ? 'loss' : (diff > 0 ? 'gain' : 'ok');
      var badgeTxt = diff < 0
        ? ('Kurang ' + Math.abs(diff) + ' ' + escHtml(p.unit || 'pcs') + (showCost ? ' (' + formatRp(diffVal) + ')' : ''))
        : (diff > 0
          ? ('Lebih +' + diff + ' ' + escHtml(p.unit || 'pcs') + (showCost ? ' (+' + formatRp(diffVal) + ')' : ''))
          : 'Cocok (0 selisih)');
      diffHtml = [
        '<div class="wpos-opn-diff-row">',
        '  <span class="wpos-opn-badge ' + badgeCls + '">' + badgeTxt + '</span>',
        (diff !== 0 ? ('<input type="text" class="wpos-opn-item-note" data-opn-note="' + escHtml(p.id) + '" value="' + escHtml(itemNote) + '" placeholder="Catatan selisih (mis. rusak / hilang / bonus)...">') : ''),
        '</div>'
      ].join('');
    }

    return [
      '<div class="' + cls + '" data-opn-row="' + escHtml(p.id) + '">',
      '  <div class="wpos-opn-item-main">',
      '    <div class="wpos-opn-item-info">',
      '      <div class="wpos-opn-item-name">' + escHtml(p.name || 'Tanpa Nama') + '</div>',
      '      <div class="wpos-opn-item-meta">',
      '        <span class="wpos-opn-chip">' + escHtml(catName) + '</span>',
      '        ' + codeChip + costChip + offChip,
      '      </div>',
      '    </div>',
      '    <div class="wpos-opn-item-ctrl">',
      '      <div class="wpos-opn-sys">',
      '        <div class="wpos-opn-sys-lbl">Sistem</div>',
      '        <div class="wpos-opn-sys-val">' + sys + '</div>',
      '      </div>',
      '      <div class="wpos-opn-stepper">',
      '        <button type="button" class="wpos-opn-step-btn" data-opn-step="-1" data-opn-id="' + escHtml(p.id) + '" title="Kurangi 1">-</button>',
      '        <input type="number" min="0" step="1" inputmode="numeric" class="wpos-opn-phys-input" data-opn-input="' + escHtml(p.id) + '" value="' + (hasVal ? phys : '') + '" placeholder="Fisik">',
      '        <button type="button" class="wpos-opn-step-btn" data-opn-step="1" data-opn-id="' + escHtml(p.id) + '" title="Tambah 1">+</button>',
      '      </div>',
      '      <button type="button" class="wpos-opn-quick-ok" data-opn-match="' + escHtml(p.id) + '" title="Tandai fisik sesuai stok sistem"><i class="fas fa-check"></i> Sesuai</button>',
      (hasVal ? ('<button type="button" class="wpos-opn-quick-clr" data-opn-clear="' + escHtml(p.id) + '" title="Hapus hitungan barang ini"><i class="fas fa-times"></i></button>') : ''),
      '    </div>',
      '  </div>',
      '  ' + diffHtml,
      '</div>'
    ].join('');
  }

  function renderSavedResult(body) {
    var s = state.lastSavedSummary;
    var showCost = canSeeCost();
    body.innerHTML = [
      '<div class="wpos-opn-done-card">',
      '  <div class="wpos-opn-done-icon"><i class="fas fa-check"></i></div>',
      '  <h3 style="margin:0 0 6px;font-size:18px;font-weight:800;">Stok Opname Berhasil Disimpan!</h3>',
      '  <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted,#64748b);">ID Batch: <strong>' + escHtml(s.batchId) + '</strong> • ' + escHtml(s.date) + '</p>',
      '  <div class="wpos-opn-summary-list">',
      '    <div class="wpos-opn-summary-line"><span>Produk Dicek</span><strong>' + s.checkedCount + ' produk</strong></div>',
      '    <div class="wpos-opn-summary-line"><span>Stok Diperbarui</span><strong>' + s.diffCount + ' produk</strong></div>',
      '    <div class="wpos-opn-summary-line"><span>Selisih Kurang / Lebih</span><strong>-' + s.shortageQty + ' / +' + s.surplusQty + '</strong></div>',
      (showCost ? ('    <div class="wpos-opn-summary-line"><span>Selisih Bersih Modal</span><strong style="color:' + (s.netValue < 0 ? '#dc2626' : '#059669') + ';">' + (s.netValue > 0 ? '+' : '') + formatRp(s.netValue) + '</strong></div>') : ''),
      '  </div>',
      '  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:16px;">',
      '    <button type="button" class="wpos-opn-fbtn" id="wposOpnDoneCsv"><i class="fas fa-file-csv"></i> Download Berita Acara (CSV)</button>',
      '    <button type="button" class="wpos-opn-fbtn primary" id="wposOpnDoneReload"><i class="fas fa-sync-alt"></i> Selesai & Perbarui Halaman</button>',
      '  </div>',
      '</div>'
    ].join('');

    var btnCsv = document.getElementById('wposOpnDoneCsv');
    var btnRel = document.getElementById('wposOpnDoneReload');
    if (btnCsv) btnCsv.onclick = function() { exportCsv(state.lastSavedRows); };
    if (btnRel) btnRel.onclick = function() {
      closeModal();
      window.location.reload();
    };
  }

  function updateFooterButtons(stats) {
    var saveBtn = document.getElementById('wposOpnSaveBtn');
    var resetBtn = document.getElementById('wposOpnResetBtn');
    var exportBtn = document.getElementById('wposOpnExportBtn');
    if (!stats) {
      if (saveBtn) saveBtn.disabled = true;
      return;
    }
    if (saveBtn) {
      saveBtn.disabled = stats.checkedCount === 0 || state.isSaving;
      saveBtn.innerHTML = '<i class="fas fa-save"></i> Simpan Opname' + (stats.diffCount > 0 ? ' (' + stats.diffCount + ' Ubah)' : (stats.checkedCount > 0 ? ' (' + stats.checkedCount + ' Cek)' : ''));
    }
    if (resetBtn) resetBtn.disabled = stats.checkedCount === 0 && !state.draft.globalNote;
    if (exportBtn) exportBtn.disabled = stats.checkedCount === 0;
  }

  function updateKpiAndTabs(stats) {
    updateFooterButtons(stats);
    var kpiGrid = document.querySelector('.wpos-opn-kpi-grid');
    if (kpiGrid) {
      var showCost = canSeeCost();
      var vals = kpiGrid.querySelectorAll('.wpos-opn-kpi');
      if (vals.length === 4) {
        if (showCost) {
          vals[0].querySelector('.wpos-opn-kpi-val').textContent = stats.checkedCount + ' / ' + stats.totalProducts;
          vals[0].querySelector('.wpos-opn-kpi-sub').textContent = stats.matchedCount + ' cocok • ' + stats.diffCount + ' selisih';
          vals[1].querySelector('.wpos-opn-kpi-val').textContent = '-' + stats.shortageQty;
          vals[1].querySelector('.wpos-opn-kpi-sub').textContent = stats.shortageItems + ' produk (' + formatRp(stats.lossValue) + ')';
          vals[2].querySelector('.wpos-opn-kpi-val').textContent = '+' + stats.surplusQty;
          vals[2].querySelector('.wpos-opn-kpi-sub').textContent = stats.surplusItems + ' produk (' + formatRp(stats.gainValue) + ')';
          vals[3].className = 'wpos-opn-kpi ' + (stats.netValue < 0 ? 'loss' : (stats.netValue > 0 ? 'gain' : ''));
          vals[3].querySelector('.wpos-opn-kpi-val').textContent = (stats.netValue > 0 ? '+' : '') + formatRp(stats.netValue);
        } else {
          vals[0].querySelector('.wpos-opn-kpi-val').textContent = stats.checkedCount + ' / ' + stats.totalProducts;
          vals[1].querySelector('.wpos-opn-kpi-val').textContent = String(stats.matchedCount);
          vals[2].querySelector('.wpos-opn-kpi-val').textContent = '-' + stats.shortageQty;
          vals[2].querySelector('.wpos-opn-kpi-sub').textContent = stats.shortageItems + ' produk';
          vals[3].querySelector('.wpos-opn-kpi-val').textContent = '+' + stats.surplusQty;
          vals[3].querySelector('.wpos-opn-kpi-sub').textContent = stats.surplusItems + ' produk';
        }
      }
    }
    var tabAll = document.querySelector('[data-opn-tab="all"]');
    var tabChk = document.querySelector('[data-opn-tab="checked"]');
    var tabDif = document.querySelector('[data-opn-tab="diff"]');
    var tabUnc = document.querySelector('[data-opn-tab="unchecked"]');
    if (tabAll) tabAll.textContent = 'Semua (' + stats.totalProducts + ')';
    if (tabChk) tabChk.textContent = 'Sudah Dicek (' + stats.checkedCount + ')';
    if (tabDif) tabDif.textContent = 'Ada Selisih (' + stats.diffCount + ')';
    if (tabUnc) tabUnc.textContent = 'Belum Dicek (' + (stats.totalProducts - stats.checkedCount) + ')';
  }

  function bindBodyEvents() {
    var searchInp = document.getElementById('wposOpnSearch');
    if (searchInp) {
      searchInp.addEventListener('input', function() {
        state.searchQuery = this.value;
        state.highlightId = '';
        renderListOnly();
      });
      searchInp.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var val = String(this.value || '').trim();
          if (val) handleScannedBarcode(val);
        }
      });
    }

    var scanBtn = document.getElementById('wposOpnScanBtn');
    if (scanBtn) scanBtn.onclick = triggerBarcodeScan;

    var catSel = document.getElementById('wposOpnCatFilter');
    if (catSel) {
      catSel.onchange = function() {
        state.categoryFilter = this.value;
        renderBody();
      };
    }

    var modeChk = document.getElementById('wposOpnScanMode');
    if (modeChk) {
      modeChk.onchange = function() {
        state.scanIncrementMode = !!this.checked;
        notify(state.scanIncrementMode ? 'Mode Scan +1 aktif: tiap scan otomatis tambah 1' : 'Mode Input Langsung aktif', 'info');
      };
    }

    var tabs = document.querySelectorAll('[data-opn-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].onclick = function() {
        state.filterTab = this.getAttribute('data-opn-tab');
        renderBody();
      };
    }

    bindListEvents();
  }

  function renderListOnly() {
    var listHost = document.getElementById('wposOpnList');
    var filtered = getFilteredProducts();
    var showCost = canSeeCost();
    if (!listHost) {
      renderBody();
      return;
    }
    if (filtered.length === 0) {
      listHost.innerHTML = '<div style="text-align:center;padding:34px 16px;color:var(--text-muted,#64748b);background:var(--bg-surface,#fff);border:1px dashed var(--border,#cbd5e1);border-radius:12px;"><i class="fas fa-box-open" style="font-size:26px;margin-bottom:8px;display:block;opacity:.6;"></i>Tidak ada produk yang cocok.</div>';
      return;
    }
    var rows = [];
    for (var i = 0; i < filtered.length; i++) {
      rows.push(renderProductRow(filtered[i], showCost));
    }
    listHost.innerHTML = rows.join('');
    bindListEvents();
  }

  function refreshSingleRowAndStats(prodId) {
    updateKpiAndTabs(computeStats());
    if (prodId) {
      var prod = null;
      for (var i = 0; i < state.products.length; i++) {
        if (state.products[i].id === prodId) { prod = state.products[i]; break; }
      }
      var rowEl = document.querySelector('[data-opn-row="' + escAttr(prodId) + '"]');
      if (prod && rowEl) {
        var temp = document.createElement('div');
        temp.innerHTML = renderProductRow(prod, canSeeCost());
        var newRow = temp.firstElementChild;
        rowEl.parentNode.replaceChild(newRow, rowEl);
        bindRowEvents(newRow);
      }
    }
  }

  function bindListEvents() {
    var rows = document.querySelectorAll('[data-opn-row]');
    for (var i = 0; i < rows.length; i++) {
      bindRowEvents(rows[i]);
    }
  }

  function bindRowEvents(rowEl) {
    var inp = rowEl.querySelector('[data-opn-input]');
    if (inp) {
      inp.addEventListener('input', function() {
        var pid = this.getAttribute('data-opn-input');
        var raw = String(this.value || '').trim();
        if (raw === '') {
          delete state.draft.physical[pid];
        } else if (!isNaN(Number(raw))) {
          state.draft.physical[pid] = Math.max(0, Math.round(Number(raw)));
        }
        saveDraft();
        updateKpiAndTabs(computeStats());
      });
      inp.addEventListener('change', function() {
        var pid = this.getAttribute('data-opn-input');
        var raw = String(this.value || '').trim();
        if (raw === '') {
          delete state.draft.physical[pid];
          delete state.draft.itemNote[pid];
        } else {
          state.draft.physical[pid] = Math.max(0, Math.round(Number(raw) || 0));
        }
        saveDraft();
        refreshSingleRowAndStats(pid);
      });
      inp.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.blur();
          var s = document.getElementById('wposOpnSearch');
          if (s) { s.focus(); s.select(); }
        }
      });
    }

    var stepBtns = rowEl.querySelectorAll('[data-opn-step]');
    for (var s = 0; s < stepBtns.length; s++) {
      stepBtns[s].onclick = function() {
        var pid = this.getAttribute('data-opn-id');
        var delta = Number(this.getAttribute('data-opn-step')) || 0;
        var hasVal = Object.prototype.hasOwnProperty.call(state.draft.physical, pid);
        var prod = null;
        for (var k = 0; k < state.products.length; k++) {
          if (state.products[k].id === pid) { prod = state.products[k]; break; }
        }
        var base = hasVal ? Math.max(0, Math.round(Number(state.draft.physical[pid]) || 0)) : Math.max(0, prod ? getProductSysStock(prod) : 0);
        state.draft.physical[pid] = Math.max(0, base + delta);
        saveDraft();
        refreshSingleRowAndStats(pid);
      };
    }

    var matchBtn = rowEl.querySelector('[data-opn-match]');
    if (matchBtn) {
      matchBtn.onclick = function() {
        var pid = this.getAttribute('data-opn-match');
        for (var k = 0; k < state.products.length; k++) {
          if (state.products[k].id === pid) {
            state.draft.physical[pid] = Math.max(0, getProductSysStock(state.products[k]));
            delete state.draft.itemNote[pid];
            break;
          }
        }
        saveDraft();
        refreshSingleRowAndStats(pid);
      };
    }

    var clrBtn = rowEl.querySelector('[data-opn-clear]');
    if (clrBtn) {
      clrBtn.onclick = function() {
        var pid = this.getAttribute('data-opn-clear');
        delete state.draft.physical[pid];
        delete state.draft.itemNote[pid];
        saveDraft();
        refreshSingleRowAndStats(pid);
      };
    }

    var noteInp = rowEl.querySelector('[data-opn-note]');
    if (noteInp) {
      noteInp.addEventListener('input', function() {
        var pid = this.getAttribute('data-opn-note');
        state.draft.itemNote[pid] = this.value;
        saveDraft();
      });
    }
  }

  // ---------------- ACTIONS ----------------
  function handleResetDraft() {
    var stats = computeStats();
    if (stats.checkedCount === 0 && !state.draft.globalNote) return;
    var btn = document.getElementById('wposOpnResetBtn');
    if (btn && btn.getAttribute('data-armed') !== '1') {
      btn.setAttribute('data-armed', '1');
      btn.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Klik Lagi utk Reset';
      setTimeout(function() {
        if (btn) {
          btn.removeAttribute('data-armed');
          btn.innerHTML = '<i class="fas fa-undo"></i> Reset Draft';
        }
      }, 3500);
      return;
    }
    if (btn) {
      btn.removeAttribute('data-armed');
      btn.innerHTML = '<i class="fas fa-undo"></i> Reset Draft';
    }
    clearDraft();
    state.highlightId = '';
    renderBody();
    notify('Draft stok opname dikosongkan', 'info');
  }

  function openConfirmDialog() {
    var stats = computeStats();
    if (stats.checkedCount === 0) {
      notify('Belum ada produk yang dihitung fisiknya', 'warning');
      return;
    }
    var showCost = canSeeCost();
    var box = document.getElementById('wposOpnConfirmSummary');
    if (box) {
      box.innerHTML = [
        '<div class="wpos-opn-summary-list">',
        '  <div class="wpos-opn-summary-line"><span>Total Produk Dicek</span><strong>' + stats.checkedCount + ' produk</strong></div>',
        '  <div class="wpos-opn-summary-line"><span>Stok Cocok (0 selisih)</span><strong>' + stats.matchedCount + ' produk</strong></div>',
        '  <div class="wpos-opn-summary-line"><span>Akan Diubah di Database</span><strong style="color:#059669;">' + stats.diffCount + ' produk</strong></div>',
        '  <div class="wpos-opn-summary-line"><span>Total Selisih Kurang</span><strong style="color:#dc2626;">-' + stats.shortageQty + (showCost ? ' (' + formatRp(stats.lossValue) + ')' : '') + '</strong></div>',
        '  <div class="wpos-opn-summary-line"><span>Total Selisih Lebih</span><strong style="color:#2563eb;">+' + stats.surplusQty + (showCost ? ' (+' + formatRp(stats.gainValue) + ')' : '') + '</strong></div>',
        (showCost ? ('  <div class="wpos-opn-summary-line" style="border-top:1px dashed var(--border,#cbd5e1);padding-top:6px;margin-top:2px;"><span>Selisih Bersih Modal</span><strong style="color:' + (stats.netValue < 0 ? '#dc2626' : '#059669') + ';">' + (stats.netValue > 0 ? '+' : '') + formatRp(stats.netValue) + '</strong></div>') : ''),
        '</div>',
        (stats.diffCount === 0 ? '<p style="margin:6px 0 0;font-size:12px;color:#059669;font-weight:600;"><i class="fas fa-info-circle"></i> Semua item cocok! Tetap akan dicatat ke Log Audit sebagai bukti pengecekan stok.</p>' : '<p style="margin:6px 0 0;font-size:12px;color:var(--text-muted,#64748b);">Hanya <strong>' + stats.diffCount + ' produk</strong> yang memiliki selisih yang stoknya diperbarui di Firestore & dicatat ke Riwayat Stok.</p>')
      ].join('');
    }
    var noteEl = document.getElementById('wposOpnGlobalNote');
    if (noteEl) noteEl.value = state.draft.globalNote || '';

    var overlay = document.getElementById(CONFIRM_ID);
    if (overlay) overlay.classList.add('active');
  }

  function closeConfirmDialog() {
    var overlay = document.getElementById(CONFIRM_ID);
    if (overlay) overlay.classList.remove('active');
  }

  async function commitOpnameBatch() {
    if (state.isSaving) return;
    if (!canEditStock()) {
      notify('Anda tidak memiliki izin mengubah stok produk', 'error');
      return;
    }

    var noteEl = document.getElementById('wposOpnGlobalNote');
    var globalNote = noteEl ? String(noteEl.value || '').trim() : '';
    state.draft.globalNote = globalNote;
    saveDraft();

    var stats = computeStats();
    if (stats.checkedCount === 0) return;

    state.isSaving = true;
    var submitBtn = document.getElementById('wposOpnConfirmSubmit');
    var cancelBtn = document.getElementById('wposOpnConfirmCancel');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
    }
    if (cancelBtn) cancelBtn.disabled = true;

    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) throw new Error('Database tidak tersedia');

      var authInst = window.auth || (window.firebase && firebase.auth ? firebase.auth() : null);
      var user = authInst ? authInst.currentUser : null;
      var userId = user ? user.uid : '';
      var userName = getUserDisplayName();
      var todayStr = getTodayDateStr();
      var nowTs = Date.now();
      var batchId = 'OPN-' + todayStr.replace(/-/g, '') + '-' + String(nowTs).slice(-4);

      // Chunk 200 item per batch (400 op max, aman di bawah batas Firestore 500)
      var CHUNK_SIZE = 200;
      for (var i = 0; i < stats.changedRows.length; i += CHUNK_SIZE) {
        var chunk = stats.changedRows.slice(i, i + CHUNK_SIZE);
        var batch = dbInst.batch();
        for (var j = 0; j < chunk.length; j++) {
          var item = chunk[j];
          var prodRef = dbInst.collection('products').doc(item.id);
          batch.update(prodRef, {
            stock: item.physStock,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          });

          var histRef = dbInst.collection('stock_history').doc();
          var diffTag = item.diff > 0 ? ('+' + item.diff) : String(item.diff);
          var combinedNote = 'Stok Opname [' + batchId + '] Selisih ' + diffTag +
            (item.note ? (' • ' + item.note) : '') +
            (globalNote ? (' (' + globalNote + ')') : '');
          batch.set(histRef, {
            productId: item.id,
            productName: item.name,
            type: 'opname',
            qty: item.physStock,
            diff: item.diff,
            previousStock: item.sysStock,
            newStock: item.physStock,
            costPrice: item.costPrice,
            diffValue: item.diffValue,
            note: combinedNote,
            opnameBatchId: batchId,
            userId: userId,
            userName: userName,
            timestamp: nowTs,
            date: todayStr
          });
        }
        await batch.commit();
      }

      // Catat ke AuditLogger
      if (window.AuditLogger && typeof window.AuditLogger.log === 'function') {
        var topItems = stats.changedRows.slice(0, 5).map(function(r) {
          return r.name + ' (' + r.sysStock + '→' + r.physStock + ')';
        }).join(', ');
        var moreTxt = stats.changedRows.length > 5 ? (' +' + (stats.changedRows.length - 5) + ' lainnya') : '';
        var auditDetail = 'Stok Opname ' + batchId + ': ' + stats.checkedCount + ' produk dicek, ' +
          stats.diffCount + ' diubah (Kurang -' + stats.shortageQty + ', Lebih +' + stats.surplusQty +
          ', Selisih Modal ' + (stats.netValue > 0 ? '+' : '') + formatRp(stats.netValue) + ')' +
          (topItems ? (' | Item: ' + topItems + moreTxt) : ' | Semua stok cocok') +
          (globalNote ? (' | Catatan: ' + globalNote) : '');
        await window.AuditLogger.log('STOK_OPNAME', auditDetail, 'Stok Opname', batchId);
      }

      // Bersihkan cache katalog produk agar Kasir & halaman Produk langsung segar
      try {
        localStorage.removeItem('webpos_cache_timestamp');
        localStorage.removeItem('webpos_cache_products_v1');
        localStorage.removeItem('webpos_offline_products');
      } catch (e) {}

      // Sinkronkan katalog QR Order secara diam-diam jika fitur aktif
      try {
        if (window.WebPOSQrOrder && typeof window.WebPOSQrOrder.syncCatalog === 'function') {
          window.WebPOSQrOrder.syncCatalog({ silent: true });
        }
      } catch (e) {}

      // Simpan snapshot untuk tombol Download CSV di layar sukses, lalu bersihkan draft
      state.lastSavedRows = stats.checkedRows.map(function(r) {
        return Object.assign({}, r, { batchId: batchId, date: todayStr, globalNote: globalNote });
      });
      state.lastSavedSummary = {
        batchId: batchId,
        date: todayStr,
        checkedCount: stats.checkedCount,
        diffCount: stats.diffCount,
        shortageQty: stats.shortageQty,
        surplusQty: stats.surplusQty,
        netValue: stats.netValue
      };

      clearDraft();
      closeConfirmDialog();
      notify('Stok Opname ' + batchId + ' berhasil disimpan!', 'success');
      renderBody();
    } catch (err) {
      console.error('StokOpname commit error:', err);
      notify('Gagal menyimpan Stok Opname: ' + (err.message || err), 'error');
    } finally {
      state.isSaving = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-check"></i> Ya, Perbarui Stok';
      }
      if (cancelBtn) cancelBtn.disabled = false;
    }
  }

  function csvCell(val) {
    var s = String(val == null ? '' : val).replace(/"/g, '""');
    return '"' + s + '"';
  }

  function exportCsv(rowsOverride) {
    var rows = rowsOverride || computeStats().checkedRows;
    if (!rows || rows.length === 0) {
      notify('Belum ada produk yang dicek untuk diexport', 'warning');
      return;
    }
    var showCost = canSeeCost();
    var todayStr = getTodayDateStr();
    var store = getStoreName();
    var header = showCost
      ? ['Tanggal', 'Toko', 'Kode/Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Harga Modal', 'Nilai Selisih', 'Catatan']
      : ['Tanggal', 'Toko', 'Kode/Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Catatan'];

    var lines = [header.map(csvCell).join(',')];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var codeVal = r.barcode || r.code || '';
      var noteVal = r.note || r.globalNote || state.draft.globalNote || '';
      var cols = showCost
        ? [r.date || todayStr, store, codeVal, r.name, r.categoryName, r.unit, r.sysStock, r.physStock, r.diff, r.costPrice, r.diffValue, noteVal]
        : [r.date || todayStr, store, codeVal, r.name, r.categoryName, r.unit, r.sysStock, r.physStock, r.diff, noteVal];
      lines.push(cols.map(csvCell).join(','));
    }

    var blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'berita_acara_stok_opname_' + todayStr + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    notify('Berita Acara Stok Opname diexport ke CSV', 'success');
  }

  // ---------------- OPEN / CLOSE ----------------
  function openModal() {
    if (!canEditStock()) {
      notify('Anda tidak memiliki izin melakukan Stok Opname / ubah stok', 'error');
      return;
    }
    ensureModalDOM();
    state.isOpen = true;
    state.filterTab = 'all';
    state.categoryFilter = '';
    state.searchQuery = '';
    state.highlightId = '';
    attachScanInterceptor();

    var overlay = document.getElementById(MODAL_ID);
    if (overlay) overlay.classList.add('active');
    loadFreshProducts();
  }

  function closeModal() {
    if (state.isSaving) return;
    var hadSaved = !!state.lastSavedSummary;
    state.isOpen = false;
    state.lastSavedSummary = null;
    state.lastSavedRows = null;
    closeConfirmDialog();
    detachScanInterceptor();
    var overlay = document.getElementById(MODAL_ID);
    if (overlay) overlay.classList.remove('active');
    if (hadSaved) {
      window.location.reload();
    }
  }

  // ---------------- AUTO-INJECT BUTTON ----------------
  function injectTriggerButton() {
    injectStyles();
    var existing = document.getElementById(BTN_ID);
    if (existing) {
      existing.style.display = canEditStock() ? '' : 'none';
      return;
    }

    // 1) page-produk.html (di sebelah tombol Edit Harga Massal / Tambah Produk)
    var bulkBtn = document.getElementById('btnOpenBulkPrice');
    var addBtn = document.getElementById('btnAddProduk');
    if (bulkBtn || addBtn) {
      var anchor = bulkBtn || addBtn;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = BTN_ID;
      btn.className = 'btn btn-secondary wpos-opn-btn';
      btn.innerHTML = '<i class="fas fa-clipboard-check"></i> Stok Opname';
      btn.title = 'Cek stok fisik vs stok sistem dengan scan barcode';
      btn.onclick = openModal;
      btn.style.display = canEditStock() ? '' : 'none';
      anchor.parentNode.insertBefore(btn, anchor);
      return;
    }

    // 2) page-laporan-stok.html (di sebelah tombol Daftar Order / Export)
    var restockBtn = document.getElementById('btnCopyRestock');
    var exportBtn = document.getElementById('btnExport');
    if (restockBtn || exportBtn) {
      var target = restockBtn || exportBtn;
      var btn2 = document.createElement('button');
      btn2.type = 'button';
      btn2.id = BTN_ID;
      btn2.className = 'btn btn-secondary btn-sm wpos-opn-btn';
      btn2.innerHTML = '<i class="fas fa-clipboard-check"></i> Stok Opname';
      btn2.title = 'Cek stok fisik vs stok sistem dengan scan barcode';
      btn2.onclick = openModal;
      btn2.style.display = canEditStock() ? '' : 'none';
      if (target.nextSibling) {
        target.parentNode.insertBefore(btn2, target.nextSibling);
      } else {
        target.parentNode.appendChild(btn2);
      }
    }
  }

  function boot() {
    injectTriggerButton();
    setTimeout(injectTriggerButton, 500);
    setTimeout(injectTriggerButton, 1500);
    setTimeout(injectTriggerButton, 3000);
    try {
      var authInst = window.auth || (window.firebase && firebase.auth ? firebase.auth() : null);
      if (authInst && typeof authInst.onAuthStateChanged === 'function') {
        authInst.onAuthStateChanged(function() {
          setTimeout(injectTriggerButton, 600);
        });
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WebPOSStokOpname = {
    open: openModal,
    close: closeModal,
    handleScan: handleScannedBarcode,
    exportCsv: function() { exportCsv(null); }
  };
})();
