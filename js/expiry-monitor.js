/* ============================================================================
 * WebPOS — Modul Peringatan Expired Date (Kadaluwarsa) & Batch Produk
 * File: js/expiry-monitor.js
 * - Standalone & non-destruktif untuk index.html, page-produk.html, page-laporan-stok.html
 * - Membaca & memperbarui field resmi produk: expiryDate, batchNo, rack
 * - Multi-tenant aman (ambang hari peringatan & produk otomatis sesuai toko aktif)
 * - Menghormati hak akses aksi_produk_edit & aksi_produk_lihat_modal
 * - Aman untuk browser & Android APK WebView (dialog internal penuh)
 * ============================================================================ */
(function initWebPOSExpiryMonitor() {
  if (window.WebPOSExpiryMonitor) return;

  var MODAL_ID = 'wposExpiryModal';
  var STYLE_ID = 'wposExpiryStyle';
  var BTN_DASH_ID = 'btnExpiryShortcut';
  var BADGE_DASH_ID = 'expiryShortcutBadge';
  var BANNER_DASH_ID = 'wposExpiryDashBanner';
  var BTN_PAGE_ID = 'btnOpenExpiryMonitor';
  var BADGE_PAGE_ID = 'expiryPageBadge';

  var state = {
    isOpen: false,
    isLoading: false,
    products: [],
    warnDays: 30,
    activeTab: 'attention',
    searchQuery: '',
    onlyInStock: true,
    editingId: null,
    savingEdit: false
  };

  function getStoreKey() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreId === 'function') {
        var sid = window.WebPOSTenant.getStoreId();
        if (sid) return String(sid);
      }
    } catch (e) {}
    return 'legacy_root';
  }

  function getLocalCfgKey() {
    return 'webpos_expiry_cfg_' + getStoreKey();
  }

  function getDismissKey() {
    var today = getTodayIso();
    return 'webpos_expiry_banner_dismiss_' + getStoreKey() + '_' + today;
  }

  function getStoreName() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreName === 'function') {
        var n = window.WebPOSTenant.getStoreName();
        if (n) return n;
      }
    } catch (e) {}
    return localStorage.getItem('webpos_store_name') || 'WEBPOS STORE';
  }

  function getPageName() {
    var p = (window.location.pathname || '').split('/').pop() || 'index.html';
    return p.toLowerCase();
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

  function formatRp(num) {
    var n = Math.round(Number(num) || 0);
    return 'Rp ' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function getTodayIso() {
    if (window.Utils && typeof window.Utils.getLocalDateString === 'function') {
      return window.Utils.getLocalDateString();
    }
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }

  function notify(msg, type) {
    try {
      if (window.Utils && typeof window.Utils.showToast === 'function') {
        window.Utils.showToast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var old = document.getElementById('wposExpiryToast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'wposExpiryToast';
    var bg = type === 'error' ? '#dc2626' : (type === 'success' ? '#059669' : (type === 'warning' ? '#d97706' : '#1e293b'));
    el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:10070;background:' + bg + ';color:#fff;padding:10px 18px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,.25);max-width:90vw;text-align:center;';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { if (el && el.parentNode) el.remove(); }, 3000);
  }

  function checkPerm(permKey, fallbackDefault) {
    try {
      var role = String(window.currentUserRole || window.__webposLastRole || localStorage.getItem('webpos_user_role') || '').toLowerCase();
      if (role === 'developer' || role === 'owner') return true;
      var isSim = (typeof window.isDevRoleSimActive === 'function' && window.isDevRoleSimActive());
      var saved = isSim ? {} : (window.currentUserPerms || window.__webposLastPerms || JSON.parse(localStorage.getItem('webpos_user_permissions') || '{}'));
      if (saved && saved[permKey] !== undefined) return !!saved[permKey];
      if (saved && saved[permKey] === undefined && permKey === 'aksi_produk_edit' && saved.aksi_produk_kelola !== undefined) {
        return !!saved.aksi_produk_kelola;
      }
      if (!isSim && typeof RoleGuard !== 'undefined' && typeof RoleGuard.hasPerm === 'function') {
        return RoleGuard.hasPerm(permKey, true, false);
      }
      if (role === 'admin') return true;
      if (role === 'kasir') return !!fallbackDefault;
      return true;
    } catch (e) {
      return !!fallbackDefault;
    }
  }

  function canEditExpiry() {
    return checkPerm('aksi_produk_edit', false);
  }

  function canSeeCost() {
    return checkPerm('aksi_produk_lihat_modal', false);
  }

  function parseLocalIsoDate(isoStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function computeDaysLeft(expiryStr, refDate) {
    var exp = parseLocalIsoDate(expiryStr);
    if (!exp) return null;
    var now = refDate instanceof Date ? refDate : new Date();
    var todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((exp.getTime() - todayMidnight.getTime()) / 86400000);
  }

  function classifyExpiry(daysLeft, warnDays) {
    var w = Math.max(7, parseInt(warnDays, 10) || 30);
    if (daysLeft === null || daysLeft === undefined) return 'no_date';
    if (daysLeft < 0) return 'expired';
    if (daysLeft <= 7) return 'critical';
    if (daysLeft <= w) return 'soon';
    return 'safe';
  }

  function formatExpiryId(isoStr) {
    var dt = parseLocalIsoDate(isoStr);
    if (!dt) return '-';
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return String(dt.getDate()).padStart(2, '0') + ' ' + months[dt.getMonth()] + ' ' + dt.getFullYear();
  }

  function getStockNum(p) {
    if (p.isUnlimited || p.unlimitedStock) return 0;
    return Math.max(0, Number(p.stock) || 0);
  }

  function getCostPrice(p) {
    return Math.max(0, Number(p.costPrice !== undefined ? p.costPrice : (p.buyPrice || p.modal || 0)) || 0);
  }

  function isProductActive(p) {
    if (p.isActive === false) return false;
    var st = String(p.status || 'active').toLowerCase();
    return st !== 'inactive' && st !== 'archived' && st !== 'deleted';
  }

  function enrichProducts(rawList, warnDays) {
    var now = new Date();
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var p = rawList[i];
      if (!isProductActive(p)) continue;
      var expStr = String(p.expiryDate || '').trim();
      var daysLeft = computeDaysLeft(expStr, now);
      var status = classifyExpiry(daysLeft, warnDays);
      var stock = getStockNum(p);
      var isUnlim = !!(p.isUnlimited || p.unlimitedStock);
      var cost = getCostPrice(p);
      out.push({
        id: p.id,
        name: String(p.name || 'Tanpa Nama'),
        code: String(p.barcode || p.code || ''),
        unit: String(p.unit || 'pcs'),
        stock: stock,
        isUnlimited: isUnlim,
        costPrice: cost,
        riskValue: isUnlim ? 0 : Math.round(stock * cost),
        expiryDate: expStr,
        batchNo: String(p.batchNo || '').trim(),
        rack: String(p.rack || '').trim(),
        daysLeft: daysLeft,
        expiryStatus: status
      });
    }
    out.sort(function (a, b) {
      var ad = a.daysLeft === null ? 999999 : a.daysLeft;
      var bd = b.daysLeft === null ? 999999 : b.daysLeft;
      if (ad !== bd) return ad - bd;
      return a.name.localeCompare(b.name);
    });
    return out;
  }

  function computeSummary(items, onlyInStock) {
    var counts = {
      expired: 0,
      critical: 0,
      soon: 0,
      safe: 0,
      no_date: 0,
      attention: 0,
      all_dated: 0,
      riskValue: 0
    };
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (onlyInStock && !it.isUnlimited && it.stock <= 0) continue;
      counts[it.expiryStatus] = (counts[it.expiryStatus] || 0) + 1;
      if (it.expiryStatus !== 'no_date') counts.all_dated++;
      if (it.expiryStatus === 'expired' || it.expiryStatus === 'critical' || it.expiryStatus === 'soon') {
        counts.attention++;
        counts.riskValue += it.riskValue;
      }
    }
    return counts;
  }

  async function loadConfig() {
    try {
      var cached = JSON.parse(localStorage.getItem(getLocalCfgKey()) || '{}');
      if (cached && cached.warnDays) state.warnDays = Math.max(7, parseInt(cached.warnDays, 10) || 30);
    } catch (e) {}
    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) return;
      var doc = await dbInst.collection('settings').doc('expiry_monitor').get();
      if (doc.exists && doc.data() && doc.data().warnDays) {
        state.warnDays = Math.max(7, parseInt(doc.data().warnDays, 10) || 30);
        try { localStorage.setItem(getLocalCfgKey(), JSON.stringify({ warnDays: state.warnDays })); } catch (e) {}
      }
    } catch (e) {}
  }

  async function saveWarnDays(days) {
    var n = Math.max(7, Math.min(365, parseInt(days, 10) || 30));
    state.warnDays = n;
    try { localStorage.setItem(getLocalCfgKey(), JSON.stringify({ warnDays: n })); } catch (e) {}
    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (dbInst && canEditExpiry()) {
        await dbInst.collection('settings').doc('expiry_monitor').set({
          warnDays: n,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }
    } catch (e) {}
    updateBadgesAndBanner();
    if (state.isOpen) renderModalContent();
    notify('Batas peringatan diatur ke ' + n + ' hari sebelum kadaluwarsa', 'success');
  }

  async function fetchProducts() {
    var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
    if (!dbInst) return [];
    state.isLoading = true;
    try {
      var snap = await dbInst.collection('products').get();
      var list = [];
      snap.forEach(function (doc) {
        var d = doc.data() || {};
        d.id = doc.id;
        list.push(d);
      });
      state.products = list;
      return list;
    } catch (e) {
      console.warn('ExpiryMonitor gagal memuat produk:', e);
      return state.products || [];
    } finally {
      state.isLoading = false;
    }
  }

  async function saveProductExpiry(prodId, expiryDate, batchNo, rack) {
    if (!canEditExpiry()) {
      notify('Role Anda tidak memiliki izin mengedit produk', 'warning');
      return false;
    }
    var cleanEd = String(expiryDate || '').trim();
    if (cleanEd && !parseLocalIsoDate(cleanEd)) {
      notify('Format tanggal expired tidak valid', 'warning');
      return false;
    }
    var cleanBatch = String(batchNo || '').trim().slice(0, 40);
    var cleanRack = String(rack || '').trim().slice(0, 40);
    var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
    if (!dbInst) return false;

    state.savingEdit = true;
    try {
      await dbInst.collection('products').doc(prodId).update({
        expiryDate: cleanEd,
        batchNo: cleanBatch,
        rack: cleanRack,
        updatedAt: new Date().toISOString()
      });

      for (var i = 0; i < state.products.length; i++) {
        if (state.products[i].id === prodId) {
          state.products[i].expiryDate = cleanEd;
          state.products[i].batchNo = cleanBatch;
          state.products[i].rack = cleanRack;
          break;
        }
      }

      try { localStorage.removeItem('webpos_cache_products_v1'); } catch (e) {}

      try {
        if (window.AuditLogger && typeof window.AuditLogger.log === 'function') {
          var target = state.products.find(function (x) { return x.id === prodId; });
          window.AuditLogger.log(
            'UPDATE_EXPIRY_BATCH',
            'Update ED/Batch ' + (target ? target.name : prodId) + ' -> ED:' + (cleanEd || '-') + ', Batch:' + (cleanBatch || '-') + ', Rak:' + (cleanRack || '-'),
            'Produk',
            prodId
          );
        }
      } catch (e) {}

      state.editingId = null;
      updateBadgesAndBanner();
      renderModalContent();
      notify('Expired Date & Batch berhasil diperbarui', 'success');
      return true;
    } catch (e) {
      notify('Gagal menyimpan perubahan: ' + (e.message || e), 'error');
      return false;
    } finally {
      state.savingEdit = false;
    }
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v).replace(/"/g, '""');
    return '"' + s + '"';
  }

  function exportCsv() {
    var enriched = enrichProducts(state.products, state.warnDays);
    var list = getFilteredItems(enriched);
    if (!list.length) {
      notify('Tidak ada data untuk diexport pada tab ini', 'warning');
      return;
    }
    var showCost = canSeeCost();
    var headers = ['Nama Produk', 'Barcode', 'No. Batch', 'Rak', 'Expired Date', 'Sisa Hari', 'Status', 'Stok', 'Satuan'];
    if (showCost) headers.push('Harga Modal', 'Nilai Risiko');

    var rows = [headers.map(csvCell).join(',')];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var statusLabel = it.expiryStatus === 'expired' ? 'SUDAH EXPIRED'
        : (it.expiryStatus === 'critical' ? 'KRITIS <=7 HARI'
        : (it.expiryStatus === 'soon' ? 'SEGERA ED'
        : (it.expiryStatus === 'safe' ? 'AMAN' : 'BELUM ADA ED')));
      var line = [
        it.name,
        it.code,
        it.batchNo,
        it.rack,
        it.expiryDate || '-',
        it.daysLeft === null ? '-' : it.daysLeft,
        statusLabel,
        it.isUnlimited ? 'Unlimited' : it.stock,
        it.unit
      ];
      if (showCost) line.push(it.costPrice, it.riskValue);
      rows.push(line.map(csvCell).join(','));
    }

    var blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'laporan_expired_batch_' + getTodayIso() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    notify('Laporan Expired & Batch berhasil diunduh (CSV)', 'success');
  }

  async function copyWaReport() {
    var enriched = enrichProducts(state.products, state.warnDays);
    var attention = enriched.filter(function (it) {
      if (state.onlyInStock && !it.isUnlimited && it.stock <= 0) return false;
      return it.expiryStatus === 'expired' || it.expiryStatus === 'critical' || it.expiryStatus === 'soon';
    });
    if (!attention.length) {
      notify('Semua produk ber-ED dalam kondisi aman!', 'success');
      return;
    }

    var lines = [];
    lines.push('*PERINGATAN EXPIRED & BATCH — ' + getStoreName().toUpperCase() + '*');
    lines.push('Tanggal : ' + getTodayIso() + ' (Ambang <= ' + state.warnDays + ' hari)');
    lines.push('--------------------------------');
    var limit = Math.min(attention.length, 40);
    for (var i = 0; i < limit; i++) {
      var it = attention[i];
      var tag = it.daysLeft < 0
        ? '🔴 EXPIRED ' + Math.abs(it.daysLeft) + ' hr lalu'
        : (it.daysLeft === 0 ? '🔴 EXPIRED HARI INI' : (it.daysLeft <= 7 ? '🟠 Sisa ' + it.daysLeft + ' hr' : '🟡 Sisa ' + it.daysLeft + ' hr'));
      var batchTxt = it.batchNo ? ' | Batch: ' + it.batchNo : '';
      var stockTxt = it.isUnlimited ? '' : ' | Stok: ' + it.stock + ' ' + it.unit;
      lines.push((i + 1) + '. *' + it.name + '* — ED ' + formatExpiryId(it.expiryDate) + ' (' + tag + ')' + batchTxt + stockTxt);
    }
    if (attention.length > limit) {
      lines.push('... dan ' + (attention.length - limit) + ' produk lainnya.');
    }
    lines.push('--------------------------------');
    lines.push('_Cek detail di WebPOS -> Expired & Batch_');

    var text = lines.join('\n');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        notify('Ringkasan WA Expired & Batch berhasil disalin!', 'success');
        return;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notify('Ringkasan WA Expired & Batch berhasil disalin!', 'success');
    } catch (e) {
      notify('Gagal menyalin ringkasan WA', 'warning');
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.wpos-exp-btn{border-color:#d97706 !important;color:#b45309 !important;font-weight:700 !important;position:relative;}',
      '.wpos-exp-btn:hover{background:#d97706 !important;color:#fff !important;}',
      '.wpos-exp-btn-badge{display:none;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#dc2626;color:#fff;font-size:10.5px;font-weight:800;margin-left:5px;line-height:1;}',
      '.wpos-exp-btn-badge.show{display:inline-flex;}',
      '.qa-expiry{position:relative;background:#fefce8;border:1px solid rgba(217,119,6,.34);color:#92400e;}',
      '.qa-expiry i{color:#d97706 !important;}',
      '[data-theme="dark"] .qa-expiry,body.dark-mode .qa-expiry{background:rgba(217,119,6,.18);border-color:rgba(251,191,36,.42);color:#fde68a;}',
      '[data-theme="dark"] .qa-expiry i,body.dark-mode .qa-expiry i{color:#fbbf24 !important;}',
      '.qa-expiry-badge{position:absolute;top:6px;right:8px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#dc2626;color:#fff;font-size:10.5px;font-weight:800;display:none;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(220,38,38,.4);}',
      '.qa-expiry-badge.show{display:flex;}',

      '.wpos-exp-banner{display:none;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;margin-bottom:1rem;border-radius:14px;background:linear-gradient(135deg,#fff7ed,#fef2f2);border:1.5px solid #fca5a5;color:#7f1d1d;box-shadow:0 6px 18px rgba(220,38,38,.09);flex-wrap:wrap;}',
      '.wpos-exp-banner.show{display:flex;}',
      '.wpos-exp-banner-left{display:flex;align-items:center;gap:11px;min-width:0;flex:1;}',
      '.wpos-exp-banner-ico{width:38px;height:38px;border-radius:11px;background:#dc2626;color:#fff;display:flex;align-items:center;justify-content:center;font-size:17px;flex-shrink:0;}',
      '.wpos-exp-banner-title{font-size:13.5px;font-weight:800;line-height:1.25;}',
      '.wpos-exp-banner-sub{font-size:12px;opacity:.9;margin-top:2px;}',
      '.wpos-exp-banner-acts{display:flex;align-items:center;gap:8px;flex-shrink:0;}',
      '.wpos-exp-banner-btn{padding:7px 13px;border-radius:9px;border:none;background:#dc2626;color:#fff;font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-exp-banner-btn:hover{background:#b91c1c;}',
      '.wpos-exp-banner-x{width:30px;height:30px;border-radius:8px;border:1px solid rgba(127,29,29,.25);background:transparent;color:#7f1d1d;cursor:pointer;display:flex;align-items:center;justify-content:center;}',

      '.wpos-exp-overlay{position:fixed;inset:0;z-index:9997;background:rgba(15,23,42,.66);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}',
      '.wpos-exp-overlay.active{display:flex;}',
      '.wpos-exp-dialog{width:100%;max-width:1040px;max-height:92dvh;background:var(--bg-surface,#ffffff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden;animation:wposExpIn .18s ease-out;}',
      '@keyframes wposExpIn{from{opacity:0;transform:translateY(8px) scale(.985);}to{opacity:1;transform:translateY(0) scale(1);}}',

      '.wpos-exp-head{padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-shrink:0;}',
      '.wpos-exp-head-l{display:flex;align-items:center;gap:11px;min-width:0;}',
      '.wpos-exp-ico{width:40px;height:40px;border-radius:12px;background:rgba(217,119,6,.14);color:#d97706;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;}',
      '.wpos-exp-title{margin:0;font-size:16px;font-weight:800;color:var(--text-main,#0f172a);}',
      '.wpos-exp-sub{margin:2px 0 0;font-size:12px;color:var(--text-muted,#64748b);}',
      '.wpos-exp-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:transparent;color:var(--text-muted,#64748b);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;}',
      '.wpos-exp-close:hover{background:rgba(239,68,68,.12);color:#ef4444;}',

      '.wpos-exp-body{padding:14px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;}',
      '.wpos-exp-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;}',
      '.wpos-exp-kpi{padding:11px 13px;border-radius:13px;border:1px solid var(--border,#e2e8f0);background:var(--bg-subtle,#f8fafc);}',
      '.wpos-exp-kpi-lbl{font-size:11.5px;font-weight:700;color:var(--text-muted,#64748b);}',
      '.wpos-exp-kpi-val{font-size:19px;font-weight:800;margin-top:3px;font-variant-numeric:tabular-nums;}',
      '.wpos-exp-kpi.k-red .wpos-exp-kpi-val{color:#dc2626;}',
      '.wpos-exp-kpi.k-org .wpos-exp-kpi-val{color:#ea580c;}',
      '.wpos-exp-kpi.k-amb .wpos-exp-kpi-val{color:#d97706;}',
      '.wpos-exp-kpi.k-blu .wpos-exp-kpi-val{color:#2563eb;}',

      '.wpos-exp-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;}',
      '.wpos-exp-search{flex:1;min-width:200px;padding:9px 12px;border-radius:10px;border:1.5px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-size:13px;outline:none;}',
      '.wpos-exp-search:focus{border-color:#d97706;}',
      '.wpos-exp-sel{padding:9px 11px;border-radius:10px;border:1.5px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-size:12.5px;font-weight:700;cursor:pointer;}',
      '.wpos-exp-chk{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--text-main,#0f172a);cursor:pointer;white-space:nowrap;}',
      '.wpos-exp-chk input{width:15px;height:15px;accent-color:#d97706;}',

      '.wpos-exp-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:thin;}',
      '.wpos-exp-tab{padding:7px 12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:var(--bg-subtle,#f8fafc);color:var(--text-muted,#475569);font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;}',
      '.wpos-exp-tab.active{background:#d97706;color:#fff;border-color:#d97706;}',
      '.wpos-exp-tab-cnt{padding:1px 6px;border-radius:999px;background:rgba(15,23,42,.1);font-size:11px;font-weight:800;}',
      '.wpos-exp-tab.active .wpos-exp-tab-cnt{background:rgba(255,255,255,.24);color:#fff;}',

      '.wpos-exp-list{display:flex;flex-direction:column;gap:8px;}',
      '.wpos-exp-item{padding:11px 13px;border-radius:13px;border:1px solid var(--border,#e2e8f0);background:var(--bg-surface,#fff);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
      '.wpos-exp-item.st-expired{border-left:4px solid #dc2626;}',
      '.wpos-exp-item.st-critical{border-left:4px solid #ea580c;}',
      '.wpos-exp-item.st-soon{border-left:4px solid #f59e0b;}',
      '.wpos-exp-item.st-safe{border-left:4px solid #16a34a;}',
      '.wpos-exp-item.st-no_date{border-left:4px solid #94a3b8;}',
      '.wpos-exp-item-main{min-width:210px;flex:1;}',
      '.wpos-exp-item-name{font-size:13.5px;font-weight:800;color:var(--text-main,#0f172a);}',
      '.wpos-exp-item-meta{font-size:12px;color:var(--text-muted,#64748b);margin-top:3px;display:flex;flex-wrap:wrap;gap:6px 12px;}',
      '.wpos-exp-item-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.wpos-exp-pill{padding:4px 9px;border-radius:8px;font-size:11.5px;font-weight:800;white-space:nowrap;}',
      '.wpos-exp-pill.expired{background:#fee2e2;color:#b91c1c;}',
      '.wpos-exp-pill.critical{background:#ffedd5;color:#c2410c;}',
      '.wpos-exp-pill.soon{background:#fef3c7;color:#b45309;}',
      '.wpos-exp-pill.safe{background:#dcfce7;color:#15803d;}',
      '.wpos-exp-pill.no_date{background:#f1f5f9;color:#475569;}',
      '.wpos-exp-edit-btn{padding:6px 11px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-exp-edit-btn:hover{border-color:#d97706;color:#d97706;}',

      '.wpos-exp-inline{width:100%;margin-top:8px;padding-top:10px;border-top:1px dashed var(--border,#cbd5e1);display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end;}',
      '.wpos-exp-inline label{display:block;font-size:11px;font-weight:700;color:var(--text-muted,#64748b);margin-bottom:3px;}',
      '.wpos-exp-inline input{width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-size:12.5px;}',
      '.wpos-exp-inline-acts{display:flex;gap:6px;}',
      '.wpos-exp-btn-ok{padding:8px 12px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-exp-btn-cancel{padding:8px 11px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:transparent;color:var(--text-muted,#64748b);font-size:12px;font-weight:700;cursor:pointer;}',
      '.wpos-exp-empty{padding:36px 16px;text-align:center;color:var(--text-muted,#64748b);font-size:13.5px;}',

      '.wpos-exp-foot{padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;flex-shrink:0;background:var(--bg-surface,#fff);}',
      '.wpos-exp-foot-acts{display:flex;gap:8px;flex-wrap:wrap;}',
      '.wpos-exp-fbtn{padding:8px 13px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);}',
      '.wpos-exp-fbtn.wa{background:#16a34a;border-color:#16a34a;color:#fff;}',
      '.wpos-exp-fbtn.csv{background:#0284c7;border-color:#0284c7;color:#fff;}',

      '[data-theme="dark"] .wpos-exp-btn,body.dark-mode .wpos-exp-btn{border-color:#fbbf24 !important;color:#fbbf24 !important;}',
      '[data-theme="dark"] .wpos-exp-btn:hover,body.dark-mode .wpos-exp-btn:hover{background:#d97706 !important;color:#fff !important;}',
      '[data-theme="dark"] .wpos-exp-banner,body.dark-mode .wpos-exp-banner{background:linear-gradient(135deg,#2a1215,#3b1518);border-color:#991b1b;color:#fecaca;}',
      '[data-theme="dark"] .wpos-exp-banner-x,body.dark-mode .wpos-exp-banner-x{color:#fecaca;border-color:rgba(254,202,202,.3);}',
      '[data-theme="dark"] .wpos-exp-dialog,body.dark-mode .wpos-exp-dialog{background:#0f172a;color:#f1f5f9;border-color:#334155;}',
      '[data-theme="dark"] .wpos-exp-head,[data-theme="dark"] .wpos-exp-foot,body.dark-mode .wpos-exp-head,body.dark-mode .wpos-exp-foot{background:#0f172a;border-color:#334155;}',
      '[data-theme="dark"] .wpos-exp-kpi,[data-theme="dark"] .wpos-exp-search,[data-theme="dark"] .wpos-exp-sel,[data-theme="dark"] .wpos-exp-tab,[data-theme="dark"] .wpos-exp-edit-btn,[data-theme="dark"] .wpos-exp-fbtn,[data-theme="dark"] .wpos-exp-inline input,body.dark-mode .wpos-exp-kpi,body.dark-mode .wpos-exp-search,body.dark-mode .wpos-exp-sel,body.dark-mode .wpos-exp-tab,body.dark-mode .wpos-exp-edit-btn,body.dark-mode .wpos-exp-fbtn,body.dark-mode .wpos-exp-inline input{background:#1e293b;color:#f1f5f9;border-color:#334155;}',
      '[data-theme="dark"] .wpos-exp-item,body.dark-mode .wpos-exp-item{background:#111c33;border-color:#263449;}',
      '[data-theme="dark"] .wpos-exp-tab.active,body.dark-mode .wpos-exp-tab.active{background:#d97706;color:#fff;border-color:#d97706;}',

      '@media (max-width:760px){.wpos-exp-kpis{grid-template-columns:repeat(2,minmax(0,1fr));}.wpos-exp-inline{grid-template-columns:1fr;}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function getFilteredItems(enriched) {
    var q = String(state.searchQuery || '').trim().toLowerCase();
    return enriched.filter(function (it) {
      if (state.onlyInStock && state.activeTab !== 'no_date' && !it.isUnlimited && it.stock <= 0) return false;
      if (state.activeTab === 'attention') {
        if (it.expiryStatus !== 'expired' && it.expiryStatus !== 'critical' && it.expiryStatus !== 'soon') return false;
      } else if (state.activeTab === 'expired') {
        if (it.expiryStatus !== 'expired') return false;
      } else if (state.activeTab === 'critical') {
        if (it.expiryStatus !== 'critical') return false;
      } else if (state.activeTab === 'soon') {
        if (it.expiryStatus !== 'soon') return false;
      } else if (state.activeTab === 'all_dated') {
        if (it.expiryStatus === 'no_date') return false;
      } else if (state.activeTab === 'no_date') {
        if (it.expiryStatus !== 'no_date') return false;
      }
      if (q) {
        var hay = (it.name + ' ' + it.code + ' ' + it.batchNo + ' ' + it.rack).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function ensureModal() {
    var existing = document.getElementById(MODAL_ID);
    if (existing) return existing;
    injectStyles();

    var wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'wpos-exp-overlay';
    wrap.innerHTML = [
      '<div class="wpos-exp-dialog" role="dialog" aria-modal="true" aria-labelledby="wposExpTitle">',
      '  <div class="wpos-exp-head">',
      '    <div class="wpos-exp-head-l">',
      '      <div class="wpos-exp-ico"><i class="fas fa-calendar-times"></i></div>',
      '      <div style="min-width:0;">',
      '        <h3 class="wpos-exp-title" id="wposExpTitle">Monitor Expired Date (Kadaluwarsa) &amp; Batch</h3>',
      '        <p class="wpos-exp-sub" id="wposExpSub">Pantau barang mendekati kadaluwarsa sebelum rugi</p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="wpos-exp-close" id="wposExpClose" aria-label="Tutup"><i class="fas fa-times"></i></button>',
      '  </div>',
      '  <div class="wpos-exp-body">',
      '    <div class="wpos-exp-kpis" id="wposExpKpis"></div>',
      '    <div class="wpos-exp-controls">',
      '      <input type="search" id="wposExpSearch" class="wpos-exp-search" placeholder="Cari nama produk, barcode, no. batch, atau rak...">',
      '      <select id="wposExpWarnSel" class="wpos-exp-sel" title="Ambang peringatan kadaluwarsa">',
      '        <option value="14">Peringatan &le; 14 Hari</option>',
      '        <option value="30">Peringatan &le; 30 Hari</option>',
      '        <option value="60">Peringatan &le; 60 Hari</option>',
      '        <option value="90">Peringatan &le; 90 Hari</option>',
      '        <option value="120">Peringatan &le; 120 Hari</option>',
      '      </select>',
      '      <label class="wpos-exp-chk"><input type="checkbox" id="wposExpOnlyStock" checked> Hanya stok &gt; 0</label>',
      '    </div>',
      '    <div class="wpos-exp-tabs" id="wposExpTabs"></div>',
      '    <div class="wpos-exp-list" id="wposExpList"></div>',
      '  </div>',
      '  <div class="wpos-exp-foot">',
      '    <span id="wposExpFootInfo" style="font-size:12px;color:var(--text-muted,#64748b);font-weight:600;"></span>',
      '    <div class="wpos-exp-foot-acts">',
      '      <button type="button" class="wpos-exp-fbtn" id="wposExpBtnRefresh"><i class="fas fa-sync-alt"></i> Muat Ulang</button>',
      '      <button type="button" class="wpos-exp-fbtn wa" id="wposExpBtnWa"><i class="fab fa-whatsapp"></i> Salin Laporan WA</button>',
      '      <button type="button" class="wpos-exp-fbtn csv" id="wposExpBtnCsv"><i class="fas fa-file-csv"></i> Export CSV</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) closeModal();
    });
    document.getElementById('wposExpClose').addEventListener('click', closeModal);
    document.getElementById('wposExpSearch').addEventListener('input', function (e) {
      state.searchQuery = e.target.value || '';
      renderModalContent();
    });
    document.getElementById('wposExpWarnSel').addEventListener('change', function (e) {
      saveWarnDays(e.target.value);
    });
    document.getElementById('wposExpOnlyStock').addEventListener('change', function (e) {
      state.onlyInStock = !!e.target.checked;
      renderModalContent();
    });
    document.getElementById('wposExpBtnRefresh').addEventListener('click', async function () {
      await fetchProducts();
      updateBadgesAndBanner();
      renderModalContent();
      notify('Data kadaluwarsa diperbarui', 'success');
    });
    document.getElementById('wposExpBtnWa').addEventListener('click', copyWaReport);
    document.getElementById('wposExpBtnCsv').addEventListener('click', exportCsv);

    return wrap;
  }

  function renderModalContent() {
    var subEl = document.getElementById('wposExpSub');
    if (subEl) subEl.textContent = 'Toko: ' + getStoreName() + ' • Ambang peringatan <= ' + state.warnDays + ' hari';

    var warnSel = document.getElementById('wposExpWarnSel');
    if (warnSel) warnSel.value = String(state.warnDays);

    var enriched = enrichProducts(state.products, state.warnDays);
    var sum = computeSummary(enriched, state.onlyInStock);
    var showCost = canSeeCost();
    var allowEdit = canEditExpiry();

    var kpiEl = document.getElementById('wposExpKpis');
    if (kpiEl) {
      var kpiHtml = [
        '<div class="wpos-exp-kpi k-red"><div class="wpos-exp-kpi-lbl">Sudah Expired</div><div class="wpos-exp-kpi-val">' + sum.expired + '</div></div>',
        '<div class="wpos-exp-kpi k-org"><div class="wpos-exp-kpi-lbl">Kritis (&le; 7 Hari)</div><div class="wpos-exp-kpi-val">' + sum.critical + '</div></div>',
        '<div class="wpos-exp-kpi k-amb"><div class="wpos-exp-kpi-lbl">Segera ED (&le; ' + state.warnDays + ' Hr)</div><div class="wpos-exp-kpi-val">' + sum.soon + '</div></div>'
      ];
      if (showCost) {
        kpiHtml.push('<div class="wpos-exp-kpi k-blu"><div class="wpos-exp-kpi-lbl">Potensi Nilai Risiko</div><div class="wpos-exp-kpi-val" style="font-size:16px;">' + escHtml(formatRp(sum.riskValue)) + '</div></div>');
      } else {
        kpiHtml.push('<div class="wpos-exp-kpi k-blu"><div class="wpos-exp-kpi-lbl">Total Produk Ber-ED</div><div class="wpos-exp-kpi-val">' + sum.all_dated + '</div></div>');
      }
      kpiEl.innerHTML = kpiHtml.join('');
    }

    var tabsEl = document.getElementById('wposExpTabs');
    if (tabsEl) {
      var tabs = [
        { id: 'attention', label: 'Perlu Perhatian', cnt: sum.attention },
        { id: 'expired', label: 'Sudah Expired', cnt: sum.expired },
        { id: 'critical', label: 'Kritis <=7 Hr', cnt: sum.critical },
        { id: 'soon', label: 'Segera <=' + state.warnDays + ' Hr', cnt: sum.soon },
        { id: 'all_dated', label: 'Semua Ber-ED', cnt: sum.all_dated },
        { id: 'no_date', label: 'Belum Ada ED', cnt: enriched.filter(function (x) { return x.expiryStatus === 'no_date'; }).length }
      ];
      tabsEl.innerHTML = tabs.map(function (t) {
        return '<button type="button" class="wpos-exp-tab' + (state.activeTab === t.id ? ' active' : '') + '" data-tab="' + t.id + '">' +
          escHtml(t.label) + ' <span class="wpos-exp-tab-cnt">' + t.cnt + '</span></button>';
      }).join('');
      tabsEl.querySelectorAll('.wpos-exp-tab').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.activeTab = btn.getAttribute('data-tab') || 'attention';
          state.editingId = null;
          renderModalContent();
        });
      });
    }

    var listEl = document.getElementById('wposExpList');
    var footEl = document.getElementById('wposExpFootInfo');
    if (!listEl) return;

    if (state.isLoading && !state.products.length) {
      listEl.innerHTML = '<div class="wpos-exp-empty"><i class="fas fa-spinner fa-spin"></i> Memuat data produk...</div>';
      return;
    }

    var filtered = getFilteredItems(enriched);
    if (footEl) footEl.textContent = 'Menampilkan ' + filtered.length + ' produk aktif';

    if (!filtered.length) {
      var emptyMsg = state.activeTab === 'attention'
        ? 'Bagus! Tidak ada produk yang kadaluwarsa atau mendekati kadaluwarsa.'
        : 'Tidak ada produk yang cocok dengan filter ini.';
      listEl.innerHTML = '<div class="wpos-exp-empty"><i class="fas fa-check-circle" style="font-size:24px;color:#16a34a;display:block;margin-bottom:6px;"></i>' + escHtml(emptyMsg) + '</div>';
      return;
    }

    var renderLimit = Math.min(filtered.length, 150);
    var htmlParts = [];
    for (var i = 0; i < renderLimit; i++) {
      var it = filtered[i];
      var badgeTxt = '';
      if (it.expiryStatus === 'expired') badgeTxt = 'EXPIRED ' + Math.abs(it.daysLeft) + ' hr lalu';
      else if (it.daysLeft === 0) badgeTxt = 'EXPIRED HARI INI';
      else if (it.expiryStatus === 'critical') badgeTxt = 'Sisa ' + it.daysLeft + ' hari';
      else if (it.expiryStatus === 'soon') badgeTxt = 'Sisa ' + it.daysLeft + ' hari';
      else if (it.expiryStatus === 'safe') badgeTxt = 'Aman (' + it.daysLeft + ' hr)';
      else badgeTxt = 'Belum diisi';

      var metaParts = [];
      metaParts.push('<span><i class="fas fa-calendar-alt"></i> ED: <b>' + escHtml(formatExpiryId(it.expiryDate)) + '</b></span>');
      if (it.batchNo) metaParts.push('<span><i class="fas fa-barcode"></i> Batch: <b>' + escHtml(it.batchNo) + '</b></span>');
      if (it.rack) metaParts.push('<span><i class="fas fa-map-marker-alt"></i> Rak: <b>' + escHtml(it.rack) + '</b></span>');
      metaParts.push('<span>Stok: <b>' + (it.isUnlimited ? 'Unlimited' : (it.stock + ' ' + escHtml(it.unit))) + '</b></span>');
      if (showCost && !it.isUnlimited && it.stock > 0 && it.costPrice > 0) {
        metaParts.push('<span>Nilai: <b>' + escHtml(formatRp(it.riskValue)) + '</b></span>');
      }

      var inlineHtml = '';
      if (allowEdit && state.editingId === it.id) {
        inlineHtml = [
          '<div class="wpos-exp-inline" data-edit-wrap="' + escHtml(it.id) + '">',
          '  <div><label>Tanggal Expired</label><input type="date" class="wpos-exp-in-date" value="' + escHtml(it.expiryDate) + '"></div>',
          '  <div><label>No. Batch / Lot</label><input type="text" class="wpos-exp-in-batch" maxlength="40" placeholder="Misal: B2604A" value="' + escHtml(it.batchNo) + '"></div>',
          '  <div><label>Lokasi Rak</label><input type="text" class="wpos-exp-in-rack" maxlength="40" placeholder="Misal: Rak A2" value="' + escHtml(it.rack) + '"></div>',
          '  <div class="wpos-exp-inline-acts">',
          '    <button type="button" class="wpos-exp-btn-ok" data-save-id="' + escHtml(it.id) + '"><i class="fas fa-check"></i> Simpan</button>',
          '    <button type="button" class="wpos-exp-btn-cancel" data-cancel-edit="1">Batal</button>',
          '  </div>',
          '</div>'
        ].join('');
      }

      htmlParts.push([
        '<div class="wpos-exp-item st-' + it.expiryStatus + '">',
        '  <div class="wpos-exp-item-main">',
        '    <div class="wpos-exp-item-name">' + escHtml(it.name) + (it.code ? ' <span style="font-size:11px;font-weight:600;color:var(--text-muted,#64748b);">(' + escHtml(it.code) + ')</span>' : '') + '</div>',
        '    <div class="wpos-exp-item-meta">' + metaParts.join('') + '</div>',
        '  </div>',
        '  <div class="wpos-exp-item-right">',
        '    <span class="wpos-exp-pill ' + it.expiryStatus + '">' + escHtml(badgeTxt) + '</span>',
        allowEdit ? '<button type="button" class="wpos-exp-edit-btn" data-open-edit="' + escHtml(it.id) + '"><i class="fas fa-edit"></i> Atur ED/Batch</button>' : '',
        '  </div>',
        inlineHtml,
        '</div>'
      ].join(''));
    }

    if (filtered.length > renderLimit) {
      htmlParts.push('<div style="text-align:center;font-size:12px;color:var(--text-muted,#64748b);padding:6px;">Menampilkan ' + renderLimit + ' dari ' + filtered.length + ' produk. Gunakan pencarian untuk menyaring lebih spesifik.</div>');
    }

    listEl.innerHTML = htmlParts.join('');

    listEl.querySelectorAll('[data-open-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-open-edit');
        state.editingId = (state.editingId === id) ? null : id;
        renderModalContent();
      });
    });

    listEl.querySelectorAll('[data-cancel-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.editingId = null;
        renderModalContent();
      });
    });

    listEl.querySelectorAll('[data-save-id]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (state.savingEdit) return;
        var id = btn.getAttribute('data-save-id');
        var wrap = listEl.querySelector('[data-edit-wrap="' + id + '"]');
        if (!wrap) return;
        var dVal = wrap.querySelector('.wpos-exp-in-date').value;
        var bVal = wrap.querySelector('.wpos-exp-in-batch').value;
        var rVal = wrap.querySelector('.wpos-exp-in-rack').value;
        btn.disabled = true;
        var ok = await saveProductExpiry(id, dVal, bVal, rVal);
        if (!ok) btn.disabled = false;
      });
    });
  }

  async function openModal(initialTab) {
    if (initialTab) state.activeTab = initialTab;
    var modal = ensureModal();
    state.isOpen = true;
    modal.classList.add('active');
    renderModalContent();
    await loadConfig();
    await fetchProducts();
    updateBadgesAndBanner();
    renderModalContent();
  }

  function closeModal() {
    state.isOpen = false;
    state.editingId = null;
    var modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.remove('active');
  }

  function injectTriggers() {
    injectStyles();
    var page = getPageName();

    if (page === '' || page === 'index.html') {
      var lowStockBtn = document.getElementById('btnLowStockShortcut');
      if (lowStockBtn && lowStockBtn.parentNode && !document.getElementById(BTN_DASH_ID)) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = BTN_DASH_ID;
        btn.className = 'quick-action-btn qa-expiry';
        btn.innerHTML = '<span class="qa-expiry-badge" id="' + BADGE_DASH_ID + '">0</span><i class="fas fa-calendar-times"></i><span>Cek Expired</span>';
        btn.addEventListener('click', function () { openModal('attention'); });
        if (lowStockBtn.nextSibling) lowStockBtn.parentNode.insertBefore(btn, lowStockBtn.nextSibling);
        else lowStockBtn.parentNode.appendChild(btn);
      }

      if (lowStockBtn && !document.getElementById(BANNER_DASH_ID)) {
        var qaCard = lowStockBtn.closest ? lowStockBtn.closest('.card') : null;
        if (qaCard && qaCard.parentNode) {
          var banner = document.createElement('div');
          banner.id = BANNER_DASH_ID;
          banner.className = 'wpos-exp-banner';
          banner.innerHTML = [
            '<div class="wpos-exp-banner-left">',
            '  <div class="wpos-exp-banner-ico"><i class="fas fa-exclamation-triangle"></i></div>',
            '  <div style="min-width:0;">',
            '    <div class="wpos-exp-banner-title" id="wposExpBannerTitle">Peringatan Produk Kadaluwarsa</div>',
            '    <div class="wpos-exp-banner-sub" id="wposExpBannerSub"></div>',
            '  </div>',
            '</div>',
            '<div class="wpos-exp-banner-acts">',
            '  <button type="button" class="wpos-exp-banner-btn" id="wposExpBannerOpen"><i class="fas fa-search"></i> Lihat Daftar</button>',
            '  <button type="button" class="wpos-exp-banner-x" id="wposExpBannerClose" aria-label="Tutup peringatan"><i class="fas fa-times"></i></button>',
            '</div>'
          ].join('');
          qaCard.parentNode.insertBefore(banner, qaCard);
          document.getElementById('wposExpBannerOpen').addEventListener('click', function () { openModal('attention'); });
          document.getElementById('wposExpBannerClose').addEventListener('click', function () {
            banner.classList.remove('show');
            try { sessionStorage.setItem(getDismissKey(), '1'); } catch (e) {}
          });
        }
      }
    }

    if (page === 'page-produk.html' || page === 'page-laporan-stok.html') {
      if (!document.getElementById(BTN_PAGE_ID)) {
        var anchor = document.getElementById('btnOpenBarcodeLabel')
          || document.getElementById('btnOpenStokOpname')
          || document.getElementById('btnAddProduk')
          || document.getElementById('btnExport');
        if (anchor && anchor.parentNode) {
          var pBtn = document.createElement('button');
          pBtn.type = 'button';
          pBtn.id = BTN_PAGE_ID;
          pBtn.className = 'btn btn-secondary wpos-exp-btn';
          pBtn.innerHTML = '<i class="fas fa-calendar-times"></i> Expired &amp; Batch <span class="wpos-exp-btn-badge" id="' + BADGE_PAGE_ID + '">0</span>';
          pBtn.addEventListener('click', function () { openModal('attention'); });
          if (anchor.nextSibling) anchor.parentNode.insertBefore(pBtn, anchor.nextSibling);
          else anchor.parentNode.appendChild(pBtn);
        }
      }
    }
  }

  function updateBadgesAndBanner() {
    var enriched = enrichProducts(state.products, state.warnDays);
    var sum = computeSummary(enriched, true);

    var dashBadge = document.getElementById(BADGE_DASH_ID);
    if (dashBadge) {
      dashBadge.textContent = sum.attention > 99 ? '99+' : String(sum.attention);
      if (sum.attention > 0) dashBadge.classList.add('show');
      else dashBadge.classList.remove('show');
    }

    var pageBadge = document.getElementById(BADGE_PAGE_ID);
    if (pageBadge) {
      pageBadge.textContent = sum.attention > 99 ? '99+' : String(sum.attention);
      if (sum.attention > 0) pageBadge.classList.add('show');
      else pageBadge.classList.remove('show');
    }

    var banner = document.getElementById(BANNER_DASH_ID);
    if (banner) {
      var urgentCount = sum.expired + sum.critical;
      var dismissed = false;
      try { dismissed = sessionStorage.getItem(getDismissKey()) === '1'; } catch (e) {}
      if (urgentCount > 0 && !dismissed) {
        var parts = [];
        if (sum.expired > 0) parts.push(sum.expired + ' produk SUDAH EXPIRED');
        if (sum.critical > 0) parts.push(sum.critical + ' produk KRITIS (<= 7 hari)');
        if (sum.soon > 0) parts.push(sum.soon + ' segera ED (<= ' + state.warnDays + ' hari)');
        var titleEl = document.getElementById('wposExpBannerTitle');
        var subEl = document.getElementById('wposExpBannerSub');
        if (titleEl) titleEl.textContent = 'Peringatan Kadaluwarsa Produk (' + urgentCount + ' Mendesak)';
        if (subEl) subEl.textContent = parts.join(' • ') + ' — segera cek sebelum rugi.';
        banner.classList.add('show');
      } else {
        banner.classList.remove('show');
      }
    }
  }

  async function initialLoad() {
    injectTriggers();
    await loadConfig();
    var authInst = window.auth || (window.firebase && firebase.auth ? firebase.auth() : null);
    if (authInst && typeof authInst.onAuthStateChanged === 'function') {
      var ran = false;
      authInst.onAuthStateChanged(async function (user) {
        if (!user || ran) return;
        ran = true;
        injectTriggers();
        await loadConfig();
        await fetchProducts();
        updateBadgesAndBanner();
      });
    } else {
      setTimeout(async function () {
        injectTriggers();
        await fetchProducts();
        updateBadgesAndBanner();
      }, 1200);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialLoad);
  } else {
    initialLoad();
  }

  window.WebPOSExpiryMonitor = {
    open: openModal,
    close: closeModal,
    refresh: async function () {
      await fetchProducts();
      updateBadgesAndBanner();
      if (state.isOpen) renderModalContent();
    },
    computeDaysLeft: computeDaysLeft,
    classifyExpiry: classifyExpiry
  };
})();
