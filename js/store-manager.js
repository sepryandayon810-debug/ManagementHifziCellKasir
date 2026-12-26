// Manajemen Multi-Toko (Tahap 2 — Khusus Developer, 0% Dampak ke Hifzi Cell)
(function() {
  "use strict";

  var RESERVED_STORE_IDS = {
    legacy_root: 1, admin: 1, system: 1, stores: 1, users: 1, root: 1, _wpos: 1
  };
  var allStores = [];
  var ctx = null;
  var uiMounted = false;

  function escHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escJs(v) {
    return escHtml(String(v == null ? "" : v)
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\r|\n/g, " "));
  }

  function normalizeStoreId(raw) {
    var s = String(raw || "").trim();
    if (!s || s === "legacy_root") return "legacy_root";
    return /^[a-zA-Z0-9_-]{3,40}$/.test(s) ? s : "legacy_root";
  }

  function getBizLabel(biz) {
    var b = String(biz || "konter").toLowerCase();
    if (b === "kuliner") return "Kuliner / F&B";
    if (b === "retail") return "Retail / Grosir";
    if (b === "jasa") return "Usaha Jasa";
    if (b === "apotek") return "Apotek / Farmasi";
    return "Konter / PPOB";
  }

  function getStoreDisplayName(storeId) {
    var sid = normalizeStoreId(storeId);
    if (sid === "legacy_root") return "Hifzi Cell (Utama)";
    for (var i = 0; i < allStores.length; i++) {
      if (allStores[i].id === sid) return allStores[i].name || sid;
    }
    return sid;
  }

  function getStoreBusinessType(storeId) {
    var sid = normalizeStoreId(storeId);
    if (sid === "legacy_root") return "konter";
    for (var i = 0; i < allStores.length; i++) {
      if (allStores[i].id === sid) return String(allStores[i].businessType || "konter").toLowerCase();
    }
    if (window.WebPOSTenant && typeof window.WebPOSTenant.getActiveStoreId === "function") {
      if (window.WebPOSTenant.getActiveStoreId() === sid && typeof window.WebPOSTenant.getBusinessType === "function") {
        return String(window.WebPOSTenant.getBusinessType() || "konter").toLowerCase();
      }
    }
    return "konter";
  }

  function isDev() {
    return !!(ctx && typeof ctx.getCurrentUserRole === "function" && ctx.getCurrentUserRole() === "developer");
  }

  function populateStoreDropdowns() {
    var configs = [
      { id: "userStoreFilter", includeAll: true },
      { id: "newUserStoreId", includeAll: false },
      { id: "editUserStoreId", includeAll: false }
    ];
    configs.forEach(function(cfg) {
      var sel = document.getElementById(cfg.id);
      if (!sel) return;
      var prevVal = sel.value;
      sel.innerHTML = "";
      if (cfg.includeAll) {
        var optAll = document.createElement("option");
        optAll.value = "";
        optAll.textContent = "Semua Toko";
        sel.appendChild(optAll);
      }
      var optLegacy = document.createElement("option");
      optLegacy.value = "legacy_root";
      optLegacy.textContent = "Hifzi Cell (Toko Utama / legacy_root)";
      sel.appendChild(optLegacy);

      allStores.forEach(function(st) {
        var opt = document.createElement("option");
        opt.value = st.id;
        opt.textContent = (st.name || st.id) + " (" + getBizLabel(st.businessType) + ")";
        sel.appendChild(opt);
      });

      if (prevVal && Array.prototype.some.call(sel.options, function(o) { return o.value === prevVal; })) {
        sel.value = prevVal;
      }
    });
  }

  function mountDeveloperUI() {
    if (uiMounted || !isDev()) return;
    uiMounted = true;

    var tabBar = document.querySelector(".tab-bar");
    if (tabBar && !document.getElementById("tabStoresBtn")) {
      var tabBtn = document.createElement("button");
      tabBtn.className = "tab-item";
      tabBtn.id = "tabStoresBtn";
      tabBtn.setAttribute("data-tab", "stores");
      tabBtn.innerHTML = '<i class="fas fa-store" style="color:var(--primary)"></i> Kelola Toko <span class="counter-badge" id="countStores">1</span>';
      tabBar.appendChild(tabBtn);
    }

    var btnCreateUser = document.getElementById("btnCreateUser");
    if (btnCreateUser && btnCreateUser.parentElement && !document.getElementById("btnCreateStore")) {
      var btnAddStore = document.createElement("button");
      btnAddStore.className = "btn btn-primary btn-sm";
      btnAddStore.id = "btnCreateStore";
      btnAddStore.title = "Buat Toko Baru";
      btnAddStore.innerHTML = '<i class="fas fa-store"></i> Tambah Toko';
      btnAddStore.onclick = function() { openStoreModal(); };
      btnCreateUser.parentElement.insertBefore(btnAddStore, btnCreateUser);
    }

    var roleFilter = document.getElementById("userRoleFilter");
    if (roleFilter && roleFilter.parentElement && !document.getElementById("userStoreFilter")) {
      var storeFilter = document.createElement("select");
      storeFilter.className = "form-select";
      storeFilter.id = "userStoreFilter";
      storeFilter.style.cssText = "width:auto; min-width:175px; padding:0.5rem 2.2rem 0.5rem 0.9rem; min-height:42px; height:auto; line-height:1.35; font-size:0.84rem;";
      storeFilter.addEventListener("change", function() {
        if (ctx && typeof ctx.onFilterChange === "function") ctx.onFilterChange();
      });
      roleFilter.parentElement.insertBefore(storeFilter, roleFilter);
    }

    var usersCard = document.querySelector(".page-content > .card");
    if (usersCard) {
      usersCard.id = usersCard.id || "usersCard";
      if (!document.getElementById("storesPanel")) {
        var panel = document.createElement("div");
        panel.className = "card";
        panel.id = "storesPanel";
        panel.style.display = "none";
        panel.innerHTML =
          '<div style="padding:0.9rem 1.25rem; border-bottom:1px solid var(--border); background:var(--bg-subtle); display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.75rem;">' +
            '<div>' +
              '<div style="font-weight:800; font-size:0.95rem; color:var(--text-main);"><i class="fas fa-store" style="color:var(--primary);"></i> Daftar Toko Terdaftar (Multi-Tenant)</div>' +
              '<div style="font-size:0.76rem; color:var(--text-muted); margin-top:2px;">Hifzi Cell (Toko Utama) memakai database root agar data lama 100% aman. Setiap toko baru memiliki ruang data terpisah &amp; bisa memiliki lebih dari 1 Owner.</div>' +
            '</div>' +
            '<span id="storeSummaryText" style="font-size:0.78rem; font-weight:700; color:var(--primary);"></span>' +
          '</div>' +
          '<div class="table-container">' +
            '<table class="data-table">' +
              '<thead><tr>' +
                '<th>Nama Toko &amp; ID</th>' +
                '<th>Jenis Usaha</th>' +
                '<th>Owner / Staf</th>' +
                '<th>Status</th>' +
                '<th style="text-align:right">Tindakan</th>' +
              '</tr></thead>' +
              '<tbody id="storeTableBody">' +
                '<tr><td colspan="5" style="text-align:center; padding:2rem; color:var(--text-muted);"><i class="fas fa-spinner fa-spin"></i> Memuat daftar toko...</td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>';
        usersCard.insertAdjacentElement("afterend", panel);
      }
    }

    var newUserRole = document.getElementById("newUserRole");
    if (newUserRole && !document.getElementById("newUserStoreWrap")) {
      var roleGroup = newUserRole.closest(".form-group");
      if (roleGroup) {
        roleGroup.style.marginBottom = "0.85rem";
        var wrapNew = document.createElement("div");
        wrapNew.className = "form-group";
        wrapNew.id = "newUserStoreWrap";
        wrapNew.style.marginBottom = "0";
        wrapNew.innerHTML =
          '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Toko / Ruang Data</label>' +
          '<div class="input-wrap"><i class="fas fa-store field-icon"></i><select class="form-control" id="newUserStoreId"></select></div>' +
          '<div style="font-size:0.72rem; color:var(--text-muted); margin-top:0.3rem;">Owner &amp; staf pada toko yang sama akan membaca struktur data toko yang sama.</div>';
        roleGroup.insertAdjacentElement("afterend", wrapNew);
      }
    }

    var editRoleWrap = document.getElementById("editRoleStatusWrap");
    if (editRoleWrap && !document.getElementById("editUserStoreWrap")) {
      var wrapEdit = document.createElement("div");
      wrapEdit.className = "form-group";
      wrapEdit.id = "editUserStoreWrap";
      wrapEdit.style.cssText = "margin-top:0.85rem; margin-bottom:0; display:none;";
      wrapEdit.innerHTML =
        '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Toko / Ruang Data (Khusus Developer)</label>' +
        '<div class="input-wrap"><i class="fas fa-store field-icon"></i><select class="form-control" id="editUserStoreId"></select></div>';
      editRoleWrap.insertAdjacentElement("afterend", wrapEdit);
    }

    if (!document.getElementById("modalStoreForm")) {
      var modal = document.createElement("div");
      modal.className = "modal-overlay";
      modal.id = "modalStoreForm";
      modal.innerHTML =
        '<div class="modal-content">' +
          '<div class="modal-header">' +
            '<h3 class="modal-title" id="storeModalTitle"><i class="fas fa-store" style="color:var(--primary);"></i> Tambah Toko Baru</h3>' +
            '<button class="modal-close" type="button" id="btnCloseStoreModalX"><i class="fas fa-times"></i></button>' +
          '</div>' +
          '<div class="modal-body" style="max-height:70vh; overflow-y:auto;">' +
            '<input type="hidden" id="storeFormMode" value="create">' +
            '<div class="form-group" style="margin-bottom:0.85rem;">' +
              '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Nama Toko</label>' +
              '<div class="input-wrap"><i class="fas fa-store field-icon"></i><input type="text" class="form-control" id="storeNameInput" placeholder="Contoh: Warung Kopi Nusantara"></div>' +
            '</div>' +
            '<div class="form-group" style="margin-bottom:0.85rem;">' +
              '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">ID Toko Unik (huruf kecil, angka, _ atau -)</label>' +
              '<div style="display:flex; gap:0.45rem; align-items:center;">' +
                '<div class="input-wrap" style="flex:1; min-width:0;"><i class="fas fa-fingerprint field-icon"></i><input type="text" class="form-control" id="storeIdInput" placeholder="contoh: warung_kopi_01"></div>' +
                '<button type="button" class="btn btn-secondary" onclick="window.WebPOSStoreManager.copyStoreId(document.getElementById(\'storeIdInput\').value)" title="Salin ID Toko" style="height:42px; padding:0 0.75rem; flex-shrink:0;"><i class="fas fa-copy"></i></button>' +
              '</div>' +
              '<div style="font-size:0.72rem; color:var(--text-muted); margin-top:0.25rem;">ID Toko otomatis jadi ruang database terpisah (<code>stores/id_toko/...</code>) &amp; tidak dapat diubah setelah dibuat.</div>' +
            '</div>' +
            '<div class="form-group" style="margin-bottom:0.85rem;">' +
              '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Jenis Usaha</label>' +
              '<div class="input-wrap"><i class="fas fa-tags field-icon"></i>' +
                '<select class="form-control" id="storeBizTypeInput">' +
                  '<option value="konter">Konter HP &amp; PPOB (Semua Fitur)</option>' +
                  '<option value="kuliner">Makanan / Minuman / Cafe (Kuliner)</option>' +
                  '<option value="retail">Toko Retail / Kelontong / Grosir / Fashion</option>' +
                  '<option value="jasa">Usaha Jasa (Laundry / Bengkel / Salon / Fotokopi)</option>' +
                  '<option value="apotek">Apotek / Toko Obat &amp; Farmasi</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="form-group" style="margin-bottom:0.85rem;">' +
              '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Status Toko</label>' +
              '<div class="input-wrap"><i class="fas fa-power-off field-icon"></i>' +
                '<select class="form-control" id="storeStatusInput">' +
                  '<option value="active">Aktif</option>' +
                  '<option value="suspended">Nonaktif / Suspend</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="form-group" style="margin-bottom:0;">' +
              '<label class="form-label" style="display:block; font-size:0.8rem; font-weight:700; margin-bottom:0.35rem;">Catatan (Opsional)</label>' +
              '<div class="input-wrap"><i class="fas fa-note-sticky field-icon"></i><input type="text" class="form-control" id="storeNoteInput" placeholder="Nama pemilik / kontak / paket"></div>' +
            '</div>' +
          '</div>' +
          '<div class="modal-footer">' +
            '<button type="button" class="btn btn-secondary" id="btnCancelStoreModal">Batal</button>' +
            '<button type="button" class="btn btn-primary" id="btnSaveStoreModal">Simpan Toko</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);

      var bx = document.getElementById("btnCloseStoreModalX");
      var bc = document.getElementById("btnCancelStoreModal");
      var bs = document.getElementById("btnSaveStoreModal");
      var sn = document.getElementById("storeNameInput");
      if (bx) bx.onclick = closeStoreModal;
      if (bc) bc.onclick = closeStoreModal;
      if (bs) bs.onclick = saveStoreForm;
      if (sn) sn.addEventListener("input", onStoreNameInput);
    }

    // Modal Daftar User/Staf per Toko
    if (!document.getElementById("modalStoreUsers")) {
      var uModal = document.createElement("div");
      uModal.className = "modal-overlay";
      uModal.id = "modalStoreUsers";
      uModal.innerHTML =
        '<div class="modal-content" style="max-width:560px;">' +
          '<div class="modal-header">' +
            '<h3 class="modal-title" id="storeUsersModalTitle"><i class="fas fa-users" style="color:var(--primary);"></i> Pengguna Toko</h3>' +
            '<button class="modal-close" type="button" id="btnCloseStoreUsersX"><i class="fas fa-times"></i></button>' +
          '</div>' +
          '<div class="modal-body" style="padding:0; max-height:65vh; overflow-y:auto;">' +
            '<div id="storeUsersMetaBar" style="padding:0.75rem 1.25rem; background:var(--bg-subtle); border-bottom:1px solid var(--border); font-size:0.78rem; color:var(--text-muted); display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem;"></div>' +
            '<div id="storeUsersListBody"></div>' +
          '</div>' +
          '<div class="modal-footer" style="justify-content:space-between; flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary" id="btnAddUserFromStorePopup"><i class="fas fa-user-plus"></i> Tambah Staf / Owner</button>' +
            '<button type="button" class="btn btn-secondary" id="btnCloseStoreUsersFooter">Tutup</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(uModal);
      var cx = document.getElementById("btnCloseStoreUsersX");
      var cf = document.getElementById("btnCloseStoreUsersFooter");
      if (cx) cx.onclick = closeStoreUsersModal;
      if (cf) cf.onclick = closeStoreUsersModal;
    }

    populateStoreDropdowns();
  }

  function onStoreNameInput() {
    var mode = (document.getElementById("storeFormMode") && document.getElementById("storeFormMode").value) || "create";
    if (mode !== "create") return;
    var nameVal = (document.getElementById("storeNameInput") && document.getElementById("storeNameInput").value) || "";
    var slug = nameVal.toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
    var idEl = document.getElementById("storeIdInput");
    if (idEl && !idEl.dataset.manualEdited) {
      idEl.value = slug;
    }
  }

  function openStoreModal(storeId) {
    if (!isDev()) return;
    var modeEl = document.getElementById("storeFormMode");
    var titleEl = document.getElementById("storeModalTitle");
    var nameEl = document.getElementById("storeNameInput");
    var idEl = document.getElementById("storeIdInput");
    var bizEl = document.getElementById("storeBizTypeInput");
    var statusEl = document.getElementById("storeStatusInput");
    var noteEl = document.getElementById("storeNoteInput");
    if (!modeEl || !idEl) return;

    if (storeId) {
      var st = null;
      for (var i = 0; i < allStores.length; i++) {
        if (allStores[i].id === storeId) { st = allStores[i]; break; }
      }
      if (!st) return;
      modeEl.value = "edit";
      titleEl.innerHTML = '<i class="fas fa-store" style="color:var(--primary);"></i> Edit Data Toko';
      nameEl.value = st.name || "";
      idEl.value = st.id;
      idEl.readOnly = true;
      idEl.style.opacity = "0.7";
      idEl.dataset.manualEdited = "1";
      bizEl.value = st.businessType || "konter";
      statusEl.value = st.status === "suspended" ? "suspended" : "active";
      noteEl.value = st.note || "";
    } else {
      modeEl.value = "create";
      titleEl.innerHTML = '<i class="fas fa-store" style="color:var(--primary);"></i> Tambah Toko Baru';
      nameEl.value = "";
      idEl.value = "";
      idEl.readOnly = false;
      idEl.style.opacity = "1";
      delete idEl.dataset.manualEdited;
      idEl.oninput = function() { idEl.dataset.manualEdited = "1"; };
      bizEl.value = "konter";
      statusEl.value = "active";
      noteEl.value = "";
    }
    document.getElementById("modalStoreForm").classList.add("active");
  }

  function closeStoreModal() {
    var m = document.getElementById("modalStoreForm");
    if (m) m.classList.remove("active");
  }

  async function saveStoreForm() {
    if (!isDev()) return;
    var mode = document.getElementById("storeFormMode").value;
    var name = document.getElementById("storeNameInput").value.trim();
    var storeId = document.getElementById("storeIdInput").value.trim().toLowerCase();
    var businessType = document.getElementById("storeBizTypeInput").value || "konter";
    var status = document.getElementById("storeStatusInput").value || "active";
    var note = document.getElementById("storeNoteInput").value.trim();

    if (!name || !storeId) {
      ctx.toast("Nama toko dan ID toko wajib diisi!", "error");
      return;
    }
    if (!/^[a-z0-9_-]{3,40}$/.test(storeId) || RESERVED_STORE_IDS[storeId]) {
      ctx.toast("ID Toko harus 3-40 karakter (huruf kecil, angka, _ atau -) dan bukan nama terlarang!", "error");
      return;
    }

    try {
      if (mode === "create") {
        var existing = await window.db.collection("stores").doc(storeId).get();
        if (existing.exists) {
          ctx.toast("ID Toko tersebut sudah terdaftar, gunakan ID lain!", "error");
          return;
        }
        await window.db.collection("stores").doc(storeId).set({
          name: name,
          storeId: storeId,
          businessType: businessType,
          status: status,
          note: note,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          createdBy: ctx.getCurrentUserId()
        });
        await window.db.collection("stores/" + storeId + "/settings").doc("store").set({
          name: name,
          storeId: storeId,
          businessType: businessType,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(function() {});
        ctx.toast("Toko baru berhasil dibuat!", "success");
      } else {
        await window.db.collection("stores").doc(storeId).update({
          name: name,
          businessType: businessType,
          status: status,
          note: note,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        await window.db.collection("stores/" + storeId + "/settings").doc("store").set({
          name: name,
          businessType: businessType
        }, { merge: true }).catch(function() {});
        ctx.toast("Data toko berhasil diperbarui!", "success");
      }
      closeStoreModal();
      await loadStores();
    } catch (err) {
      ctx.toast("Gagal menyimpan toko: " + err.message, "error");
    }
  }

  function toggleStoreStatus(storeId) {
    if (!isDev()) return;
    var st = null;
    for (var i = 0; i < allStores.length; i++) {
      if (allStores[i].id === storeId) { st = allStores[i]; break; }
    }
    if (!st) return;
    var nextStatus = st.status === "suspended" ? "active" : "suspended";
    var title = nextStatus === "suspended" ? "Nonaktifkan Toko" : "Aktifkan Toko";
    var msg = nextStatus === "suspended"
      ? "Nonaktifkan toko " + (st.name || st.id) + "? Data tetap tersimpan aman."
      : "Aktifkan kembali toko " + (st.name || st.id) + "?";
    ctx.showCustomConfirm(title, msg, nextStatus === "suspended" ? "danger" : "warning", "Ya, Lanjutkan", async function() {
      try {
        await window.db.collection("stores").doc(storeId).update({
          status: nextStatus,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        ctx.toast("Status toko berhasil diperbarui!", "success");
        await loadStores();
      } catch (err) {
        ctx.toast("Gagal mengubah status: " + err.message, "error");
      }
    });
  }

  function renderStoresTable() {
    if (!isDev()) return;
    var tbody = document.getElementById("storeTableBody");
    if (!tbody) return;
    var users = (ctx && typeof ctx.getUsers === "function") ? ctx.getUsers() : [];

    function countStaff(sid) {
      var owners = 0;
      var total = 0;
      for (var i = 0; i < users.length; i++) {
        var u = users[i];
        var r = String(u.role || "kasir").toLowerCase();
        if (r === "developer") continue;
        if (normalizeStoreId(u.storeId) === sid) {
          total++;
          if (r === "owner") owners++;
        }
      }
      return { owners: owners, total: total };
    }

    var legacyStat = countStaff("legacy_root");
    var summaryEl = document.getElementById("storeSummaryText");
    if (summaryEl) summaryEl.textContent = (allStores.length + 1) + " toko terdaftar";

    var rows =
      '<tr>' +
        '<td>' +
          '<div style="font-weight:800; color:var(--text-main);">Hifzi Cell (Toko Utama)</div>' +
          '<div style="font-size:0.74rem; color:var(--text-muted); display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">' +
            '<span>ID: <code>legacy_root</code></span>' +
            '<button type="button" onclick="window.WebPOSStoreManager.copyStoreId(\'legacy_root\')" title="Salin ID Toko" style="border:1px solid var(--border); background:var(--bg-subtle); color:var(--text-sub); border-radius:6px; padding:1px 6px; font-size:0.68rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><i class="fas fa-copy"></i> Salin</button>' +
            '<span>&bull; Database Root</span>' +
          '</div>' +
        '</td>' +
        '<td><span class="role-tag role-owner">Konter / PPOB</span></td>' +
        '<td>' +
          '<button type="button" class="user-edit-trigger" onclick="window.WebPOSStoreManager.openStoreUsersModal(\'legacy_root\')" title="Klik untuk melihat daftar pengguna Hifzi Cell">' +
            '<div style="font-weight:700; font-size:0.82rem; color:var(--primary);">' + legacyStat.owners + ' Owner <i class="fas fa-arrow-up-right-from-square" style="font-size:0.65rem;"></i></div>' +
            '<div style="font-size:0.73rem; color:var(--text-muted);">' + legacyStat.total + ' total staf</div>' +
          '</button>' +
        '</td>' +
        '<td><span class="badge badge-active">AKTIF (UTAMA)</span></td>' +
        '<td style="text-align:right;">' +
          '<div class="btn-action-group" style="justify-content:flex-end;">' +
            '<button class="btn-action btn-device" onclick="window.WebPOSStoreManager.openStoreUsersModal(\'legacy_root\')" title="Lihat Daftar User">' +
              '<i class="fas fa-users"></i> User' +
            '</button>' +
            '<button class="btn-action btn-password" onclick="window.WebPOSStoreManager.createUserForStore(\'legacy_root\')" title="Tambah Owner/Staf">' +
              '<i class="fas fa-user-plus"></i> + Staf' +
            '</button>' +
            '<button class="btn-action btn-delete" style="grid-column:span 2;" onclick="window.WebPOSStoreManager.switchDevToStore(\'legacy_root\')" title="Masuk ke ruang data Hifzi Cell">' +
              '<i class="fas fa-right-to-bracket"></i> Masuk Toko Utama' +
            '</button>' +
          '</div>' +
        '</td>' +
      '</tr>';

    rows += allStores.map(function(st) {
      var stat = countStaff(st.id);
      var isSuspended = String(st.status || "active").toLowerCase() === "suspended";
      var safeId = escJs(st.id);
      var safeName = escHtml(st.name || st.id);
      var safeNote = st.note ? escHtml(st.note) : "";
      var bizLabel = escHtml(getBizLabel(st.businessType));
      return (
        '<tr>' +
          '<td>' +
            '<div style="font-weight:800; color:var(--text-main);">' + safeName + '</div>' +
            '<div style="font-size:0.74rem; color:var(--text-muted); display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">' +
              '<span>ID: <code>' + escHtml(st.id) + '</code></span>' +
              '<button type="button" onclick="window.WebPOSStoreManager.copyStoreId(\'' + safeId + '\')" title="Salin ID Toko" style="border:1px solid var(--border); background:var(--bg-subtle); color:var(--text-sub); border-radius:6px; padding:1px 6px; font-size:0.68rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;"><i class="fas fa-copy"></i> Salin</button>' +
              (safeNote ? '<span>&bull; ' + safeNote + '</span>' : '') +
            '</div>' +
          '</td>' +
          '<td><span class="role-tag role-admin">' + bizLabel + '</span></td>' +
          '<td>' +
            '<button type="button" class="user-edit-trigger" onclick="window.WebPOSStoreManager.openStoreUsersModal(\'' + safeId + '\')" title="Klik untuk melihat daftar pengguna toko ini">' +
              '<div style="font-weight:700; font-size:0.82rem; color:var(--primary);">' + stat.owners + ' Owner <i class="fas fa-arrow-up-right-from-square" style="font-size:0.65rem;"></i></div>' +
              '<div style="font-size:0.73rem; color:var(--text-muted);">' + stat.total + ' total staf</div>' +
            '</button>' +
          '</td>' +
          '<td><span class="badge ' + (isSuspended ? 'badge-rejected' : 'badge-active') + '">' + (isSuspended ? 'NONAKTIF' : 'AKTIF') + '</span></td>' +
          '<td style="text-align:right;">' +
            '<div class="btn-action-group" style="justify-content:flex-end;">' +
              '<button class="btn-action btn-device" onclick="window.WebPOSStoreManager.openStoreUsersModal(\'' + safeId + '\')" title="Lihat Daftar User Terdaftar">' +
                '<i class="fas fa-users"></i> User' +
              '</button>' +
              '<button class="btn-action btn-password" onclick="window.WebPOSStoreManager.createUserForStore(\'' + safeId + '\')" title="Tambah Owner/Staf Toko Ini">' +
                '<i class="fas fa-user-plus"></i> + Staf' +
              '</button>' +
              '<button class="btn-action btn-delete" onclick="window.WebPOSStoreManager.openStoreModal(\'' + safeId + '\')" title="Edit Pengaturan Toko">' +
                '<i class="fas fa-pen"></i> Edit' +
              '</button>' +
              '<button class="btn-action btn-delete" onclick="window.WebPOSStoreManager.toggleStoreStatus(\'' + safeId + '\')" title="Ubah Status Aktif/Nonaktif">' +
                '<i class="fas fa-' + (isSuspended ? 'play' : 'ban') + '"></i> ' + (isSuspended ? 'Aktifkan' : 'Nonaktif') +
              '</button>' +
              '<button class="btn-action btn-password" style="grid-column:span 2;" onclick="window.WebPOSStoreManager.switchDevToStore(\'' + safeId + '\')" title="Buka & inspeksi ruang data toko ini">' +
                '<i class="fas fa-right-to-bracket"></i> Masuk Ruang Toko' +
              '</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join("");

    tbody.innerHTML = rows;
  }

  async function loadStores() {
    if (!isDev()) return;
    try {
      var snap = await window.db.collection("stores").get();
      allStores = [];
      snap.forEach(function(doc) {
        var d = doc.data() || {};
        allStores.push(Object.assign({ id: doc.id }, d));
      });
      allStores.sort(function(a, b) {
        return String(a.name || a.id).localeCompare(String(b.name || b.id));
      });
      var countEl = document.getElementById("countStores");
      if (countEl) countEl.textContent = String(allStores.length + 1);
      populateStoreDropdowns();
      renderStoresTable();
      if (ctx && typeof ctx.onStoresLoaded === "function") ctx.onStoresLoaded();
    } catch (err) {
      console.error("Gagal memuat daftar toko:", err);
      if (ctx && ctx.toast) ctx.toast("Gagal memuat daftar toko: " + err.message, "error");
    }
  }

  function showTabView(tabName) {
    var usersCard = document.getElementById("usersCard") || document.querySelector(".page-content > .card");
    var storesPanel = document.getElementById("storesPanel");
    if (tabName === "stores" && isDev()) {
      if (usersCard) usersCard.style.display = "none";
      if (storesPanel) storesPanel.style.display = "block";
      renderStoresTable();
      return true;
    }
    if (storesPanel) storesPanel.style.display = "none";
    if (usersCard) usersCard.style.display = "block";
    return false;
  }

  function prepareCreateModal(preselectStoreId) {
    var wrap = document.getElementById("newUserStoreWrap");
    var sel = document.getElementById("newUserStoreId");
    var roleSel = document.getElementById("newUserRole");
    if (!wrap || !sel) return;
    if (isDev()) {
      populateStoreDropdowns();
      var sid = preselectStoreId ? normalizeStoreId(preselectStoreId) : "legacy_root";
      sel.value = sid;
      if (roleSel && sid !== "legacy_root") roleSel.value = "owner";
      wrap.style.display = "block";
    } else {
      wrap.style.display = "none";
    }
  }

  function prepareEditModal(userObj, isSelf) {
    var wrap = document.getElementById("editUserStoreWrap");
    var sel = document.getElementById("editUserStoreId");
    if (!wrap || !sel) return;
    if (isDev() && !isSelf) {
      populateStoreDropdowns();
      sel.value = normalizeStoreId(userObj && userObj.storeId);
      wrap.style.display = "block";
    } else {
      wrap.style.display = "none";
    }
  }

  function createUserForStore(storeId) {
    if (ctx && typeof ctx.openCreateUserModal === "function") {
      ctx.openCreateUserModal(storeId);
    }
  }

  function openStoreUsersModal(storeId) {
    if (!isDev()) return;
    var sid = normalizeStoreId(storeId);
    var modal = document.getElementById("modalStoreUsers");
    var titleEl = document.getElementById("storeUsersModalTitle");
    var metaEl = document.getElementById("storeUsersMetaBar");
    var bodyEl = document.getElementById("storeUsersListBody");
    var addBtn = document.getElementById("btnAddUserFromStorePopup");
    if (!modal || !bodyEl) return;

    var storeObj = null;
    for (var i = 0; i < allStores.length; i++) {
      if (allStores[i].id === sid) { storeObj = allStores[i]; break; }
    }
    var storeLabel = sid === "legacy_root" ? "Hifzi Cell (Toko Utama)" : (storeObj && storeObj.name ? storeObj.name : sid);
    var bizLabel = sid === "legacy_root" ? "Konter / PPOB" : getBizLabel(storeObj && storeObj.businessType);

    if (titleEl) {
      titleEl.innerHTML = '<i class="fas fa-users" style="color:var(--primary);"></i> Pengguna: ' + escHtml(storeLabel);
    }

    var users = (ctx && typeof ctx.getUsers === "function") ? ctx.getUsers() : [];
    var storeUsers = users.filter(function(u) {
      var r = String(u.role || "kasir").toLowerCase();
      if (r === "developer") return false;
      return normalizeStoreId(u.storeId) === sid;
    });
    var roleOrder = { owner: 1, it: 2, admin: 3, kasir: 4 };
    storeUsers.sort(function(a, b) {
      var ra = roleOrder[String(a.role || "kasir").toLowerCase()] || 9;
      var rb = roleOrder[String(b.role || "kasir").toLowerCase()] || 9;
      if (ra !== rb) return ra - rb;
      return String(a.name || a.email || "").localeCompare(String(b.name || b.email || ""));
    });

    if (metaEl) {
      metaEl.innerHTML =
        '<span>ID Toko: <code>' + escHtml(sid) + '</code> &bull; ' + escHtml(bizLabel) + '</span>' +
        '<strong style="color:var(--text-main);">' + storeUsers.length + ' pengguna terdaftar</strong>';
    }

    if (storeUsers.length === 0) {
      bodyEl.innerHTML =
        '<div style="text-align:center; padding:2.25rem 1rem; color:var(--text-muted); font-size:0.85rem;">' +
          '<i class="fas fa-user-slash" style="font-size:1.75rem; opacity:0.35; display:block; margin-bottom:0.5rem;"></i>' +
          'Belum ada pengguna terdaftar pada toko ini.' +
        '</div>';
    } else {
      bodyEl.innerHTML = storeUsers.map(function(u) {
        var r = String(u.role || "kasir").toLowerCase();
        var st = String(u.status || "active").toLowerCase();
        var safeRoleClass = escHtml(r.replace(/[^a-z0-9_-]/g, ""));
        var safeStatusClass = escHtml(st.replace(/[^a-z0-9_-]/g, ""));
        var phone = u.phone || u.noHp || u.no_hp || u.hp || u.whatsapp || "";
        return (
          '<div style="padding:0.85rem 1.25rem; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:0.75rem; flex-wrap:wrap;">' +
            '<div style="min-width:180px; flex:1;">' +
              '<div style="font-weight:700; font-size:0.88rem; color:var(--text-main);">' + escHtml(u.name || "-") + '</div>' +
              '<div style="font-size:0.75rem; color:var(--text-muted);">@' + escHtml(u.username || "-") + ' &bull; ' + escHtml(u.email || "-") + (phone ? ' &bull; ' + escHtml(phone) : '') + '</div>' +
            '</div>' +
            '<div style="display:flex; align-items:center; gap:0.4rem;">' +
              '<span class="role-tag role-' + safeRoleClass + '">' + escHtml(r.toUpperCase()) + '</span>' +
              '<span class="badge badge-' + safeStatusClass + '">' + escHtml(st) + '</span>' +
              '<button type="button" class="btn-action btn-device" style="width:auto;" onclick="window.WebPOSStoreManager.closeStoreUsersModal(); window.openEditUserModal(\'' + escJs(u.id) + '\');" title="Edit User">' +
                '<i class="fas fa-pen"></i>' +
              '</button>' +
            '</div>' +
          '</div>'
        );
      }).join("");
    }

    if (addBtn) {
      addBtn.onclick = function() {
        closeStoreUsersModal();
        createUserForStore(sid);
      };
    }

    modal.classList.add("active");
  }

  function closeStoreUsersModal() {
    var m = document.getElementById("modalStoreUsers");
    if (m) m.classList.remove("active");
  }

  function switchDevToStore(storeId) {
    if (!isDev() || !window.WebPOSTenant) return;
    var sid = normalizeStoreId(storeId);
    if (typeof window.WebPOSTenant.clearTenantCaches === "function") {
      window.WebPOSTenant.clearTenantCaches();
    }
    
    if (sid === "legacy_root") {
      window.WebPOSTenant.setDevViewStore("legacy_root", "konter", "");
      if (ctx && ctx.toast) ctx.toast("Beralih ke Hifzi Cell (Toko Utama)...", "success");
    } else {
      var st = null;
      for (var i = 0; i < allStores.length; i++) {
        if (allStores[i].id === sid) { st = allStores[i]; break; }
      }
      var sName = (st && st.name) ? st.name : sid;
      var sBiz = (st && st.businessType) ? st.businessType : "konter";
      window.WebPOSTenant.setDevViewStore(sid, sBiz, sName);
      try { localStorage.setItem("webpos_store_name", sName); } catch (e) {}
      if (ctx && ctx.toast) ctx.toast("Masuk ke ruang toko " + sName + "...", "success");
    }
    setTimeout(function() { window.location.href = "index.html"; }, 400);
  }

  function copyStoreId(storeId) {
    var val = String(storeId || "").trim();
    if (!val) {
      if (ctx && ctx.toast) ctx.toast("ID Toko masih kosong.", "warning");
      return;
    }
    function notifyOk() {
      if (ctx && ctx.toast) ctx.toast("ID Toko \"" + val + "\" disalin!", "success");
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(val).then(notifyOk).catch(function() {
        fallbackCopy(val, notifyOk);
      });
    } else {
      fallbackCopy(val, notifyOk);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      if (typeof onDone === "function") onDone();
    } catch (e) {
      if (ctx && ctx.toast) ctx.toast("Gagal menyalin ID Toko.", "error");
    }
  }

  function init(options) {
    ctx = options || {};
    if (isDev()) {
      mountDeveloperUI();
      loadStores();
    }
  }

  window.WebPOSStoreManager = {
    init: init,
    loadStores: loadStores,
    renderStoresTable: renderStoresTable,
    showTabView: showTabView,
    openStoreModal: openStoreModal,
    closeStoreModal: closeStoreModal,
    toggleStoreStatus: toggleStoreStatus,
    createUserForStore: createUserForStore,
    openStoreUsersModal: openStoreUsersModal,
    closeStoreUsersModal: closeStoreUsersModal,
    switchDevToStore: switchDevToStore,
    copyStoreId: copyStoreId,
    prepareCreateModal: prepareCreateModal,
    prepareEditModal: prepareEditModal,
    normalizeStoreId: normalizeStoreId,
    getStoreDisplayName: getStoreDisplayName,
    getStoreBusinessType: getStoreBusinessType,
    getBizLabel: getBizLabel
  };
})();
