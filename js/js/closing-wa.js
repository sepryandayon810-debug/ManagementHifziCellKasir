/* ============================================================================
 * WebPOS — Modul Kirim Rekap Closing 1-Klik ke WhatsApp Owner
 * File: js/closing-wa.js
 * - 100% Gratis via link resmi https://wa.me/... + Salin Teks (tanpa API WA)
 * - Aman untuk WebView Android APK & browser (dialog internal penuh)
 * - Multi-tenant aman (nomor WA Owner tersimpan terpisah per toko)
 * - Menghormati hak akses laba (total_laba) sesuai RoleGuard & Simulasi Role
 * ============================================================================ */
(function initWebPOSClosingWA() {
  if (window.WebPOSClosingWA) return;

  var MODAL_ID = 'wposClosingWaModal';
  var STYLE_ID = 'wposClosingWaStyle';
  var BTN_MAIN_ID = 'btnClosingWaMain';
  var BTN_STRUK_ID = 'btnClosingWaStruk';

  var state = {
    isOpen: false,
    ownerPhone: '',
    includeDenom: true,
    includeProfit: false,
    profitLoaded: false,
    profitAmount: 0,
    profitTxCount: 0,
    profitLoading: false,
    lastGeneratedText: ''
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
    return 'webpos_closing_wa_cfg_' + getStoreKey();
  }

  function getStoreName() {
    try {
      if (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreName === 'function') {
        var n = window.WebPOSTenant.getStoreName();
        if (n) return n;
      }
    } catch (e) {}
    var logoEl = document.getElementById('storeLogoName');
    if (logoEl && logoEl.textContent && logoEl.textContent.trim()) return logoEl.textContent.trim();
    return localStorage.getItem('webpos_store_name') || 'WEBPOS STORE';
  }

  function getEffectiveRole() {
    try {
      var r = window.currentUserRole || window.__webposLastRole || localStorage.getItem('webpos_user_role') || 'kasir';
      return String(r).trim().toLowerCase();
    } catch (e) {
      return 'kasir';
    }
  }

  function canEditOwnerPhone() {
    var role = getEffectiveRole();
    return role === 'developer' || role === 'owner' || role === 'admin';
  }

  function canViewProfit() {
    try {
      var role = getEffectiveRole();
      if (role === 'developer' || role === 'owner') return true;
      var isSim = (typeof window.isDevRoleSimActive === 'function' && window.isDevRoleSimActive());
      var perms = isSim
        ? {}
        : (window.currentUserPerms || window.__webposLastPerms || JSON.parse(localStorage.getItem('webpos_user_permissions') || '{}'));
      if (perms && perms.total_laba !== undefined) return !!perms.total_laba;
      if (role === 'admin') return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function notify(msg, type) {
    try {
      if (window.Utils && typeof window.Utils.showToast === 'function') {
        window.Utils.showToast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var old = document.getElementById('wposClosingWaToast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'wposClosingWaToast';
    var bg = type === 'error' ? '#dc2626' : (type === 'success' ? '#059669' : (type === 'warning' ? '#d97706' : '#1e293b'));
    el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:10070;background:' + bg + ';color:#fff;padding:10px 18px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,.25);max-width:90vw;text-align:center;';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { if (el && el.parentNode) el.remove(); }, 3000);
  }

  function formatRp(num) {
    var n = Math.round(Number(num) || 0);
    var sign = n < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseRpText(text) {
    var str = String(text || '').trim();
    if (!str) return 0;
    var isNeg = str.indexOf('-') !== -1;
    var digits = str.replace(/[^0-9]/g, '');
    if (!digits) return 0;
    var val = parseInt(digits, 10) || 0;
    return isNeg ? -val : val;
  }

  function normalizeWaPhone(raw) {
    var digits = String(raw || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    if (digits.indexOf('00') === 0) digits = digits.slice(2);
    if (digits.indexOf('0') === 0) digits = '62' + digits.slice(1);
    else if (digits.indexOf('8') === 0) digits = '62' + digits;
    if (digits.length < 9 || digits.length > 16) return '';
    return digits;
  }

  function getElText(id, fallback) {
    var el = document.getElementById(id);
    if (!el) return fallback || '';
    return String(el.textContent || '').trim();
  }

  function collectDenominationLines() {
    var rows = [];
    var inputs = document.querySelectorAll('#denominationGrid .denomination-input');
    for (var i = 0; i < inputs.length; i++) {
      var inp = inputs[i];
      var qty = parseInt(inp.value, 10) || 0;
      if (qty <= 0) continue;
      var val = parseInt(String(inp.id || '').replace('denom_', ''), 10) || 0;
      if (val <= 0) continue;
      var itemWrap = inp.closest ? inp.closest('.denomination-item') : null;
      var labelEl = itemWrap ? itemWrap.querySelector('.denomination-label') : null;
      var label = labelEl ? String(labelEl.textContent || '').trim() : formatRp(val);
      rows.push({
        value: val,
        label: label,
        qty: qty,
        subtotal: val * qty
      });
    }
    return rows;
  }

  function readClosingSnapshot() {
    var modalAwal = parseRpText(getElText('sistemModal', '0'));
    var kasMasuk = Math.abs(parseRpText(getElText('sistemMasuk', '0')));
    var kasKeluar = Math.abs(parseRpText(getElText('sistemKeluar', '0')));
    var penjualanTunai = Math.abs(parseRpText(getElText('sistemPenjualan', '0')));
    var topupFisik = Math.abs(parseRpText(getElText('sistemTopup', '0')));
    var tarikFisik = Math.abs(parseRpText(getElText('sistemTarik', '0')));
    var qris = Math.abs(parseRpText(getElText('sistemQRIS', '0')));
    var transfer = Math.abs(parseRpText(getElText('sistemTransfer', '0')));
    var nonTunaiEl = document.getElementById('sistemNonTunai');
    var nonTunai = nonTunaiEl ? Math.abs(parseRpText(nonTunaiEl.textContent)) : (qris + transfer);
    var kasSistem = parseRpText(getElText('sistemGlobal', '0'));
    var uangFisik = parseRpText(getElText('totalFisik', '0'));
    var selisih = uangFisik - kasSistem;
    var noteEl = document.getElementById('closingNote');
    var catatan = noteEl ? String(noteEl.value || '').trim() : '';
    var kasirName = getElText('userName', 'Kasir');
    var tanggalStr = getElText('kasDate', '');
    var now = new Date();
    var jamStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    if (!tanggalStr || tanggalStr.toLowerCase() === 'hari ini') {
      tanggalStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    var denoms = collectDenominationLines();
    return {
      storeName: getStoreName(),
      tanggal: tanggalStr,
      jam: jamStr,
      kasir: kasirName,
      role: getEffectiveRole().toUpperCase(),
      modalAwal: modalAwal,
      penjualanTunai: penjualanTunai,
      qris: qris,
      transfer: transfer,
      nonTunai: nonTunai,
      totalOmzet: penjualanTunai + nonTunai,
      kasMasuk: kasMasuk,
      kasKeluar: kasKeluar,
      topupFisik: topupFisik,
      tarikFisik: tarikFisik,
      kasSistem: kasSistem,
      uangFisik: uangFisik,
      selisih: selisih,
      catatan: catatan,
      denoms: denoms
    };
  }

  function buildClosingMessage(snap, opts) {
    opts = opts || {};
    var statusText = '✅ BALANCE (COCOK)';
    if (snap.selisih > 0) statusText = '🔵 LEBIH (SURPLUS) +' + formatRp(snap.selisih);
    else if (snap.selisih < 0) statusText = '⚠️ KURANG (MINUS) -' + formatRp(Math.abs(snap.selisih));

    var lines = [];
    lines.push('*REKAP CLOSING SHIFT — ' + String(snap.storeName || 'WEBPOS').toUpperCase() + '*');
    lines.push('Tanggal : ' + snap.tanggal + ' (' + snap.jam + ' WIB)');
    lines.push('Petugas : ' + snap.kasir + ' (' + snap.role + ')');
    lines.push('--------------------------------');
    lines.push('*RINGKASAN OMZET*');
    lines.push('• Penjualan Tunai : ' + formatRp(snap.penjualanTunai));
    lines.push('• QRIS            : ' + formatRp(snap.qris));
    lines.push('• Transfer        : ' + formatRp(snap.transfer));
    lines.push('• Total Non-Tunai : ' + formatRp(snap.nonTunai));
    lines.push('*Total Omzet      : ' + formatRp(snap.totalOmzet) + '*');
    lines.push('--------------------------------');
    lines.push('*ARUS KAS LACI*');
    lines.push('• Modal Awal      : ' + formatRp(snap.modalAwal));
    if (snap.kasMasuk > 0) lines.push('• Kas Masuk Lain  : +' + formatRp(snap.kasMasuk));
    if (snap.kasKeluar > 0) lines.push('• Kas Keluar Toko : -' + formatRp(snap.kasKeluar));
    if (snap.topupFisik > 0) lines.push('• Top Up Fisik    : +' + formatRp(snap.topupFisik));
    if (snap.tarikFisik > 0) lines.push('• Tarik Tunai     : -' + formatRp(snap.tarikFisik));
    lines.push('--------------------------------');
    lines.push('*REKONSILIASI LACI*');
    lines.push('• Kas Sistem      : ' + formatRp(snap.kasSistem));
    lines.push('• Uang Fisik Laci : ' + formatRp(snap.uangFisik));
    lines.push('• Selisih Kas     : ' + (snap.selisih > 0 ? '+' : '') + formatRp(snap.selisih));
    lines.push('• Status          : *' + statusText + '*');

    if (opts.includeProfit && opts.canViewProfit) {
      lines.push('--------------------------------');
      lines.push('*ESTIMASI LABA HARI INI*');
      lines.push('• Laba Bersih Est.: *' + formatRp(opts.profitAmount || 0) + '* (' + (opts.profitTxCount || 0) + ' trx)');
    }

    if (opts.includeDenom && snap.denoms && snap.denoms.length > 0) {
      lines.push('--------------------------------');
      lines.push('*RINCIAN PECAHAN UANG FISIK*');
      for (var i = 0; i < snap.denoms.length; i++) {
        var d = snap.denoms[i];
        lines.push('• ' + d.label + ' x ' + d.qty + ' = ' + formatRp(d.subtotal));
      }
    }

    if (snap.catatan) {
      lines.push('--------------------------------');
      lines.push('Catatan: ' + snap.catatan);
    }

    lines.push('--------------------------------');
    lines.push('_Dikirim otomatis dari WebPOS Closing Shift_');
    return lines.join('\n');
  }

  function getTodayIso() {
    if (window.Utils && typeof window.Utils.getLocalDateString === 'function') {
      return window.Utils.getLocalDateString();
    }
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function toLocalDateStr(ts) {
    if (!ts) return '';
    try {
      var dt = ts.toDate ? ts.toDate() : new Date(ts);
      if (isNaN(dt.getTime())) return '';
      return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    } catch (e) {
      return '';
    }
  }

  async function loadTodayProfit() {
    if (!canViewProfit()) return;
    if (state.profitLoading) return;
    state.profitLoading = true;
    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) return;
      var today = getTodayIso();
      var startDay = new Date();
      startDay.setHours(0, 0, 0, 0);
      var endDay = new Date();
      endDay.setHours(23, 59, 59, 999);

      var totalProfit = 0;
      var txCount = 0;

      var snapTx;
      try {
        snapTx = await dbInst.collection('transactions')
          .where('timestamp', '>=', startDay.toISOString())
          .where('timestamp', '<=', endDay.toISOString())
          .get();
      } catch (e1) {
        snapTx = await dbInst.collection('transactions').orderBy('timestamp', 'desc').limit(300).get();
      }
      snapTx.forEach(function (doc) {
        var d = doc.data() || {};
        if (String(d.status || '').toLowerCase() === 'void' || d.isVoid) return;
        var dtStr = d.date || toLocalDateStr(d.timestamp || d.createdAt);
        if (dtStr !== today) return;
        txCount++;
        if (d.profit !== undefined && d.profit !== null && !isNaN(Number(d.profit))) {
          totalProfit += Number(d.profit) || 0;
        } else if (Array.isArray(d.items)) {
          var txP = 0;
          d.items.forEach(function (it) {
            var q = Number(it.qty || it.quantity || 1) || 0;
            var sell = Number(it.price || it.sellingPrice || 0) || 0;
            var cost = Number(it.costPrice || it.modal || it.buyPrice || 0) || 0;
            txP += (sell - cost) * q;
          });
          txP -= Number(d.discount || 0) || 0;
          totalProfit += txP;
        }
      });

      var extraCols = ['cash_topup', 'cash_withdrawals'];
      for (var c = 0; c < extraCols.length; c++) {
        try {
          var s = await dbInst.collection(extraCols[c]).where('date', '==', today).get();
          s.forEach(function (doc) {
            var d = doc.data() || {};
            if (String(d.status || '').toLowerCase() === 'void' || d.isVoid) return;
            var adm = Number(d.admin !== undefined ? d.admin : (d.adminFee !== undefined ? d.adminFee : (d.laba || 0))) || 0;
            totalProfit += adm;
          });
        } catch (e2) {}
      }

      state.profitAmount = Math.round(totalProfit);
      state.profitTxCount = txCount;
      state.profitLoaded = true;
    } catch (e) {
      console.warn('ClosingWA profit load skipped:', e);
    } finally {
      state.profitLoading = false;
    }
  }

  async function loadOwnerPhoneConfig() {
    try {
      var cached = JSON.parse(localStorage.getItem(getLocalCfgKey()) || '{}');
      if (cached && cached.ownerPhone) state.ownerPhone = String(cached.ownerPhone);
    } catch (e) {}

    try {
      var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
      if (!dbInst) return;
      var doc = await dbInst.collection('settings').doc('closing_wa').get();
      if (doc.exists && doc.data() && doc.data().ownerPhone) {
        state.ownerPhone = String(doc.data().ownerPhone).trim();
        try { localStorage.setItem(getLocalCfgKey(), JSON.stringify({ ownerPhone: state.ownerPhone })); } catch (e) {}
        return;
      }
      if (!state.ownerPhone) {
        var stDoc = await dbInst.collection('settings').doc('store').get();
        if (stDoc.exists && stDoc.data() && stDoc.data().phone) {
          state.ownerPhone = String(stDoc.data().phone).trim();
        }
      }
    } catch (e) {}
  }

  async function saveOwnerPhoneConfig(rawPhone) {
    var normalized = normalizeWaPhone(rawPhone);
    if (!normalized) {
      notify('Nomor WhatsApp tidak valid. Contoh: 081234567890', 'warning');
      return false;
    }
    state.ownerPhone = normalized;
    try { localStorage.setItem(getLocalCfgKey(), JSON.stringify({ ownerPhone: normalized })); } catch (e) {}

    if (canEditOwnerPhone()) {
      try {
        var dbInst = window.db || (window.firebase && firebase.firestore ? firebase.firestore() : null);
        if (dbInst) {
          await dbInst.collection('settings').doc('closing_wa').set({
            ownerPhone: normalized,
            updatedAt: new Date().toISOString(),
            updatedBy: getElText('userName', 'User')
          }, { merge: true });
        }
        notify('Nomor WA Owner tersimpan untuk toko ini', 'success');
      } catch (e) {
        notify('Nomor WA tersimpan di perangkat ini', 'info');
      }
    } else {
      notify('Nomor WA dipakai untuk kirim sesi ini', 'info');
    }
    return true;
  }

  async function copyTextSafe(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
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
      var ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.wpos-cwa-btn{background:linear-gradient(135deg,#16a34a,#15803d) !important;color:#fff !important;border:none !important;box-shadow:0 4px 12px rgba(22,163,74,.25);}',
      '.wpos-cwa-btn:hover{filter:brightness(1.06);transform:translateY(-1px);}',
      '.wpos-cwa-overlay{position:fixed;inset:0;z-index:10030;background:rgba(15,23,42,.66);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}',
      '.wpos-cwa-overlay.active{display:flex;}',
      '.wpos-cwa-dialog{width:100%;max-width:560px;max-height:92dvh;background:var(--bg-surface,#ffffff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden;animation:wposCwaIn .18s ease-out;}',
      '@keyframes wposCwaIn{from{opacity:0;transform:translateY(8px) scale(.98);}to{opacity:1;transform:translateY(0) scale(1);}}',
      '.wpos-cwa-head{padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.wpos-cwa-head-left{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.wpos-cwa-icon{width:38px;height:38px;border-radius:11px;background:rgba(22,163,74,.14);color:#16a34a;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0;}',
      '.wpos-cwa-title{margin:0;font-size:15.5px;font-weight:800;color:var(--text-main,#0f172a);}',
      '.wpos-cwa-sub{margin:2px 0 0;font-size:12px;color:var(--text-muted,#64748b);}',
      '.wpos-cwa-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:transparent;color:var(--text-muted,#64748b);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:15px;}',
      '.wpos-cwa-close:hover{background:rgba(239,68,68,.12);color:#ef4444;}',
      '.wpos-cwa-body{padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;}',
      '.wpos-cwa-field label{display:block;font-size:12px;font-weight:700;color:var(--text-muted,#64748b);margin-bottom:5px;}',
      '.wpos-cwa-phone-row{display:flex;gap:8px;align-items:center;}',
      '.wpos-cwa-input{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1.5px solid var(--border,#cbd5e1);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-size:14px;font-weight:600;outline:none;}',
      '.wpos-cwa-input:focus{border-color:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.14);}',
      '.wpos-cwa-save{padding:10px 14px;border-radius:10px;border:1.5px solid var(--border,#cbd5e1);background:var(--bg-surface,#fff);color:var(--text-main,#0f172a);font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;}',
      '.wpos-cwa-save:hover{border-color:#16a34a;color:#16a34a;}',
      '.wpos-cwa-hint{font-size:11.5px;color:var(--text-muted,#64748b);margin-top:4px;}',
      '.wpos-cwa-toggles{display:flex;flex-wrap:wrap;gap:10px 16px;padding:10px 12px;border-radius:12px;background:var(--bg-subtle,#f8fafc);border:1px solid var(--border,#e2e8f0);}',
      '.wpos-cwa-chk{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:var(--text-main,#0f172a);cursor:pointer;user-select:none;}',
      '.wpos-cwa-chk input{width:16px;height:16px;accent-color:#16a34a;cursor:pointer;}',
      '.wpos-cwa-preview{width:100%;min-height:220px;max-height:320px;padding:12px;border-radius:12px;border:1.5px solid var(--border,#e2e8f0);background:var(--bg-subtle,#f8fafc);color:var(--text-main,#0f172a);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5;resize:vertical;outline:none;}',
      '.wpos-cwa-foot{padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;background:var(--bg-surface,#fff);}',
      '.wpos-cwa-act{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 16px;border-radius:11px;font-size:13.5px;font-weight:700;cursor:pointer;text-decoration:none;border:none;transition:transform .12s ease,filter .12s ease;}',
      '.wpos-cwa-act-copy{background:var(--bg-subtle,#f1f5f9);color:var(--text-main,#0f172a);border:1px solid var(--border,#cbd5e1);flex:1;min-width:130px;}',
      '.wpos-cwa-act-copy:hover{filter:brightness(.96);}',
      '.wpos-cwa-act-send{background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;flex:1.4;min-width:170px;box-shadow:0 4px 12px rgba(22,163,74,.28);}',
      '.wpos-cwa-act-send:hover{filter:brightness(1.06);}',
      '.wpos-cwa-act-send.disabled{opacity:.55;pointer-events:none;}',
      '[data-theme="dark"] .wpos-cwa-dialog,body.dark-mode .wpos-cwa-dialog{background:#0f172a;color:#f1f5f9;border-color:#334155;}',
      '[data-theme="dark"] .wpos-cwa-head,[data-theme="dark"] .wpos-cwa-foot,body.dark-mode .wpos-cwa-head,body.dark-mode .wpos-cwa-foot{background:#0f172a;border-color:#334155;}',
      '[data-theme="dark"] .wpos-cwa-input,[data-theme="dark"] .wpos-cwa-preview,[data-theme="dark"] .wpos-cwa-toggles,body.dark-mode .wpos-cwa-input,body.dark-mode .wpos-cwa-preview,body.dark-mode .wpos-cwa-toggles{background:#1e293b;color:#f1f5f9;border-color:#334155;}',
      '[data-theme="dark"] .wpos-cwa-save,[data-theme="dark"] .wpos-cwa-act-copy,body.dark-mode .wpos-cwa-save,body.dark-mode .wpos-cwa-act-copy{background:#1e293b;color:#f1f5f9;border-color:#475569;}',
      '@media (max-width:520px){.wpos-cwa-dialog{max-height:94dvh;border-radius:14px;}.wpos-cwa-phone-row{flex-direction:column;align-items:stretch;}.wpos-cwa-foot{flex-direction:column;}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function ensureModal() {
    var existing = document.getElementById(MODAL_ID);
    if (existing) return existing;
    injectStyles();

    var wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.className = 'wpos-cwa-overlay';
    wrap.innerHTML = [
      '<div class="wpos-cwa-dialog" role="dialog" aria-modal="true" aria-labelledby="wposCwaTitle">',
      '  <div class="wpos-cwa-head">',
      '    <div class="wpos-cwa-head-left">',
      '      <div class="wpos-cwa-icon"><i class="fab fa-whatsapp"></i></div>',
      '      <div style="min-width:0;">',
      '        <h3 class="wpos-cwa-title" id="wposCwaTitle">Kirim Rekap Closing ke WA Owner</h3>',
      '        <p class="wpos-cwa-sub">Gratis tanpa API WA — langsung buka WhatsApp atau salin teks</p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="wpos-cwa-close" id="wposCwaBtnClose" aria-label="Tutup"><i class="fas fa-times"></i></button>',
      '  </div>',
      '  <div class="wpos-cwa-body">',
      '    <div class="wpos-cwa-field">',
      '      <label for="wposCwaPhoneInput">Nomor WhatsApp Owner</label>',
      '      <div class="wpos-cwa-phone-row">',
      '        <input type="tel" id="wposCwaPhoneInput" class="wpos-cwa-input" placeholder="Contoh: 081234567890 atau 62812..." autocomplete="tel">',
      '        <button type="button" id="wposCwaBtnSavePhone" class="wpos-cwa-save"><i class="fas fa-save"></i> Simpan No.</button>',
      '      </div>',
      '      <div class="wpos-cwa-hint" id="wposCwaPhoneHint">Format 08xx otomatis diubah ke 628xx. Tersimpan terpisah untuk setiap toko.</div>',
      '    </div>',
      '    <div class="wpos-cwa-toggles">',
      '      <label class="wpos-cwa-chk"><input type="checkbox" id="wposCwaChkDenom" checked> Sertakan Rincian Pecahan Uang</label>',
      '      <label class="wpos-cwa-chk" id="wposCwaWrapProfit" style="display:none;"><input type="checkbox" id="wposCwaChkProfit"> Sertakan Estimasi Laba Hari Ini</label>',
      '    </div>',
      '    <div class="wpos-cwa-field">',
      '      <label for="wposCwaPreview">Pratinjau Pesan (bisa diedit sebelum kirim)</label>',
      '      <textarea id="wposCwaPreview" class="wpos-cwa-preview" spellcheck="false"></textarea>',
      '    </div>',
      '  </div>',
      '  <div class="wpos-cwa-foot">',
      '    <button type="button" class="wpos-cwa-act wpos-cwa-act-copy" id="wposCwaBtnCopy"><i class="fas fa-copy"></i> Salin Teks</button>',
      '    <a class="wpos-cwa-act wpos-cwa-act-send" id="wposCwaLinkSend" href="https://wa.me/" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp"></i> Buka &amp; Kirim WhatsApp</a>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) closeModal();
    });
    document.getElementById('wposCwaBtnClose').addEventListener('click', closeModal);

    var phoneInput = document.getElementById('wposCwaPhoneInput');
    var saveBtn = document.getElementById('wposCwaBtnSavePhone');
    var chkDenom = document.getElementById('wposCwaChkDenom');
    var chkProfit = document.getElementById('wposCwaChkProfit');
    var previewEl = document.getElementById('wposCwaPreview');
    var copyBtn = document.getElementById('wposCwaBtnCopy');
    var sendLink = document.getElementById('wposCwaLinkSend');

    phoneInput.addEventListener('input', function () {
      state.ownerPhone = phoneInput.value;
      updateSendHref();
    });

    saveBtn.addEventListener('click', async function () {
      var ok = await saveOwnerPhoneConfig(phoneInput.value);
      if (ok) {
        phoneInput.value = state.ownerPhone;
        updateSendHref();
      }
    });

    chkDenom.addEventListener('change', function () {
      state.includeDenom = !!chkDenom.checked;
      refreshMessagePreview();
    });

    chkProfit.addEventListener('change', async function () {
      state.includeProfit = !!chkProfit.checked;
      if (state.includeProfit && !state.profitLoaded) {
        await loadTodayProfit();
      }
      refreshMessagePreview();
    });

    previewEl.addEventListener('input', function () {
      state.lastGeneratedText = previewEl.value;
      updateSendHref();
    });

    copyBtn.addEventListener('click', async function () {
      var ok = await copyTextSafe(previewEl.value || '');
      if (ok) notify('Teks rekap closing berhasil disalin!', 'success');
      else notify('Gagal menyalin otomatis, silakan salin manual dari kotak teks', 'warning');
    });

    sendLink.addEventListener('click', function (e) {
      var normalized = normalizeWaPhone(phoneInput.value);
      if (!normalized) {
        e.preventDefault();
        notify('Isi nomor WhatsApp Owner terlebih dahulu (contoh: 0812xxxx)', 'warning');
        phoneInput.focus();
        return;
      }
      updateSendHref();
      try {
        if (window.AuditLogger && typeof window.AuditLogger.log === 'function') {
          window.AuditLogger.log('KIRIM_WA_CLOSING', 'Membuka rekap closing ke WA ' + normalized, 'Closing');
        }
      } catch (err) {}
    });

    return wrap;
  }

  function updateSendHref() {
    var link = document.getElementById('wposCwaLinkSend');
    var phoneInput = document.getElementById('wposCwaPhoneInput');
    var previewEl = document.getElementById('wposCwaPreview');
    if (!link) return;
    var normalized = normalizeWaPhone(phoneInput ? phoneInput.value : state.ownerPhone);
    var msg = previewEl ? previewEl.value : state.lastGeneratedText;
    if (normalized) {
      link.href = 'https://wa.me/' + normalized + '?text=' + encodeURIComponent(msg || '');
    } else {
      link.href = 'https://wa.me/?text=' + encodeURIComponent(msg || '');
    }
    link.classList.remove('disabled');
  }

  function refreshMessagePreview() {
    var snap = readClosingSnapshot();
    var text = buildClosingMessage(snap, {
      includeDenom: state.includeDenom,
      includeProfit: state.includeProfit,
      canViewProfit: canViewProfit(),
      profitAmount: state.profitAmount,
      profitTxCount: state.profitTxCount
    });
    state.lastGeneratedText = text;
    var previewEl = document.getElementById('wposCwaPreview');
    if (previewEl) previewEl.value = text;
    updateSendHref();
  }

  async function openModal() {
    var modal = ensureModal();
    state.isOpen = true;
    modal.classList.add('active');

    var allowProfit = canViewProfit();
    var wrapProfit = document.getElementById('wposCwaWrapProfit');
    var chkProfit = document.getElementById('wposCwaChkProfit');
    if (wrapProfit) wrapProfit.style.display = allowProfit ? 'inline-flex' : 'none';
    if (!allowProfit) {
      state.includeProfit = false;
      if (chkProfit) chkProfit.checked = false;
    }

    var saveBtn = document.getElementById('wposCwaBtnSavePhone');
    var hintEl = document.getElementById('wposCwaPhoneHint');
    if (saveBtn) {
      saveBtn.innerHTML = canEditOwnerPhone()
        ? '<i class="fas fa-save"></i> Simpan No.'
        : '<i class="fas fa-check"></i> Pakai No.';
    }
    if (hintEl) {
      hintEl.textContent = canEditOwnerPhone()
        ? 'Format 08xx otomatis diubah ke 628xx. Tersimpan terpisah untuk setiap toko.'
        : 'Nomor default mengikuti pengaturan Owner/Admin toko.';
    }

    await loadOwnerPhoneConfig();
    var phoneInput = document.getElementById('wposCwaPhoneInput');
    if (phoneInput && state.ownerPhone) phoneInput.value = state.ownerPhone;

    if (state.includeProfit && allowProfit && !state.profitLoaded) {
      await loadTodayProfit();
    }
    refreshMessagePreview();
  }

  function closeModal() {
    state.isOpen = false;
    var modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.remove('active');
  }

  function injectButtons() {
    injectStyles();

    var btnSimpan = document.getElementById('btnSimpanClosing');
    if (btnSimpan && btnSimpan.parentNode && !document.getElementById(BTN_MAIN_ID)) {
      var btnMain = document.createElement('button');
      btnMain.type = 'button';
      btnMain.id = BTN_MAIN_ID;
      btnMain.className = 'btn wpos-cwa-btn';
      btnMain.style.cssText = 'padding: 0.9rem 1.6rem; font-size: 0.95rem;';
      btnMain.innerHTML = '<i class="fab fa-whatsapp"></i> Kirim WA Owner';
      btnMain.addEventListener('click', openModal);
      if (btnSimpan.nextSibling) btnSimpan.parentNode.insertBefore(btnMain, btnSimpan.nextSibling);
      else btnSimpan.parentNode.appendChild(btnMain);
    }

    var strukFooter = document.querySelector('#strukModal .struk-footer');
    if (strukFooter && !document.getElementById(BTN_STRUK_ID)) {
      var btnStruk = document.createElement('button');
      btnStruk.type = 'button';
      btnStruk.id = BTN_STRUK_ID;
      btnStruk.className = 'btn btn-sm wpos-cwa-btn';
      btnStruk.style.cssText = 'flex:1;';
      btnStruk.innerHTML = '<i class="fab fa-whatsapp"></i> Kirim WA';
      btnStruk.addEventListener('click', openModal);
      strukFooter.appendChild(btnStruk);
    }
  }

  function boot() {
    injectButtons();
    loadOwnerPhoneConfig();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WebPOSClosingWA = {
    open: openModal,
    close: closeModal,
    normalizeWaPhone: normalizeWaPhone,
    buildClosingMessage: buildClosingMessage
  };
})();