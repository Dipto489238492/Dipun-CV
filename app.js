document.addEventListener("DOMContentLoaded", () => {
  // >>> PASTE YOUR GOOGLE APPS SCRIPT /exec WEB APP URL BELOW <<<
  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzyrgAluwf34n9ORUpgsDvgLtuhL9rU-VaZF5b-cks614pw-rVupnHdSlTeEnV6LfH43Q/exec";

  const CACHE_KEY = "dipun_cv_cloud_cache_v1";
  const PIN_SESSION_KEY = "dipun_cv_editor_pin";

  const isUrlConfigured =
    SCRIPT_URL &&
    SCRIPT_URL.startsWith("https://script.google.com/") &&
    !SCRIPT_URL.includes("TYPE_YOUR_APPS_SCRIPT_LINK_HERE");

  // DOM References
  const body = document.body;
  const viewBar = document.getElementById("viewBar");
  const unlockEditBtn = document.getElementById("unlockEditBtn");
  const viewPrintBtn = document.getElementById("viewPrintBtn");
  const editorToolbar = document.getElementById("editorToolbar");
  const toggleEditBtn = document.getElementById("toggleEditBtn");
  const editStateLabel = document.getElementById("editStateLabel");
  const togglePhoneBtn = document.getElementById("togglePhoneBtn");
  const phoneStateLabel = document.getElementById("phoneStateLabel");
  const phoneContactItem = document.getElementById("phoneContactItem");
  const copyViewLinkBtn = document.getElementById("copyViewLinkBtn");
  const saveCloudBtn = document.getElementById("saveCloudBtn");
  const printBtn = document.getElementById("printBtn");
  const resetBtn = document.getElementById("resetBtn");
  const exitEditBtn = document.getElementById("exitEditBtn");
  const editableElements = document.querySelectorAll(".editable");
  const statusToast = document.getElementById("statusToast");
  const cvScaleBox = document.getElementById("cvScaleBox");
  const cvPage = document.getElementById("cvPage");

  // PIN Modal References
  const pinModal = document.getElementById("pinModal");
  const pinModalTitle = document.getElementById("pinModalTitle");
  const pinModalDesc = document.getElementById("pinModalDesc");
  const pinForm = document.getElementById("pinForm");
  const pinInput = document.getElementById("pinInput");
  const pinError = document.getElementById("pinError");
  const pinCancelBtn = document.getElementById("pinCancelBtn");
  const pinSubmitBtn = document.getElementById("pinSubmitBtn");

  // App State
  let isUnlocked = false;
  let isEditMode = false;
  let showPhone = true;
  let pinModalPurpose = "unlock"; // "unlock" | "save"
  let hasUnsavedChanges = false;
  let toastTimer = null;
  const defaults = {};

  editableElements.forEach((el) => {
    const key = el.dataset.key;
    if (key) defaults[key] = el.innerHTML;
  });

  // =========================================
  // 1. TOAST & MOBILE AUTO-SCALE
  // =========================================
  function showToast(message, type = "info", duration = 3000) {
    statusToast.textContent = message;
    statusToast.className = `status-toast no-print ${type}`;
    clearTimeout(toastTimer);
    if (duration > 0) {
      toastTimer = setTimeout(() => {
        statusToast.classList.add("hidden");
      }, duration);
    }
  }

  function updateMobileScale() {
    const pageWidthPx = cvPage.offsetWidth || 794;
    const pageHeightPx = cvPage.offsetHeight || 1123;
    const availableWidth = window.innerWidth - 20;

    if (availableWidth < pageWidthPx) {
      const scale = Math.max(0.32, availableWidth / pageWidthPx);
      document.documentElement.style.setProperty("--cv-scale", scale.toFixed(4));
      cvScaleBox.style.width = `${Math.round(pageWidthPx * scale)}px`;
      cvScaleBox.style.height = `${Math.round(pageHeightPx * scale)}px`;
    } else {
      document.documentElement.style.setProperty("--cv-scale", "1");
      cvScaleBox.style.width = "";
      cvScaleBox.style.height = "";
    }
  }

  window.addEventListener("resize", updateMobileScale);
  updateMobileScale();

  // =========================================
  // 2. VIEW / EDIT MODE & PHONE PRIVACY
  // =========================================
  function applyEditMode(enabled) {
    isEditMode = enabled;
    body.classList.toggle("edit-mode", enabled);
    editStateLabel.textContent = enabled ? "ON" : "OFF";
    editableElements.forEach((el) => {
      el.setAttribute("contenteditable", enabled ? "true" : "false");
    });
  }

  function applyPhoneVisibility(visible) {
    showPhone = visible !== false;
    phoneContactItem.classList.toggle("hidden", !showPhone);
    phoneStateLabel.textContent = showPhone ? "Shown" : "Hidden";
  }

  function enterEditView() {
    isUnlocked = true;
    body.classList.remove("is-view-mode");
    body.classList.add("is-edit-page");
    viewBar.classList.add("hidden");
    editorToolbar.classList.remove("hidden");
    applyEditMode(true);
  }

  function exitEditView() {
    if (hasUnsavedChanges) {
      const leave = confirm("You have unsaved changes. Return to View-Only mode anyway?");
      if (!leave) return;
    }
    isUnlocked = false;
    applyEditMode(false);
    body.classList.add("is-view-mode");
    body.classList.remove("is-edit-page");
    editorToolbar.classList.add("hidden");
    viewBar.classList.remove("hidden");
  }

  // =========================================
  // 3. DATA SERIALIZATION & RENDERING
  // =========================================
  function markUnsaved(flag) {
    hasUnsavedChanges = flag;
    saveCloudBtn.classList.toggle("has-unsaved", flag);
    saveCloudBtn.textContent = flag ? "☁️ Save to Cloud*" : "☁️ Save to Cloud";
  }

  function collectFields() {
    const fields = {};
    editableElements.forEach((el) => {
      const key = el.dataset.key;
      if (key) fields[key] = el.innerHTML;
    });
    return fields;
  }

  function applyCVData(data) {
    if (!data) return;

    if (data.fields) {
      editableElements.forEach((el) => {
        const key = el.dataset.key;
        if (key && data.fields[key] !== undefined) {
          el.innerHTML = data.fields[key];
        }
      });
    }

    if (data.settings && data.settings.showPhone !== undefined) {
      applyPhoneVisibility(Boolean(data.settings.showPhone));
    }
  }

  function cacheLocally(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn("Local cache skipped:", err);
    }
  }

  function readLocalCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  // =========================================
  // 4. CLOUD LOAD, PIN VERIFY & CLOUD SAVE
  // =========================================
  async function loadFromCloud() {
    const cached = readLocalCache();
    if (cached) applyCVData(cached);

    if (!isUrlConfigured) {
      showToast("Paste your Apps Script /exec URL in app.js to enable Cloud Sync", "info", 4500);
      return;
    }

    showToast("Syncing latest CV...", "info", 0);
    try {
      const res = await fetch(`${SCRIPT_URL}?t=${Date.now()}`, {
        method: "GET",
        redirect: "follow"
      });
      const result = await res.json();

      if (result.status === "ok" && result.data) {
        applyCVData(result.data);
        cacheLocally(result.data);
        showToast("Latest CV loaded", "success", 1800);
      } else if (result.status === "empty") {
        statusToast.classList.add("hidden");
      } else {
        throw new Error(result.message || "Unexpected response");
      }
    } catch (err) {
      console.error("Cloud load error:", err);
      showToast("Offline mode — showing saved copy", "error", 3000);
    }
  }

  async function verifyPinAndUnlock(pin) {
    if (!isUrlConfigured) {
      showToast("Paste your Apps Script /exec URL in app.js first!", "error", 3500);
      return;
    }

    pinSubmitBtn.disabled = true;
    pinSubmitBtn.textContent = "Checking...";
    pinError.classList.add("hidden");

    try {
      const res = await fetch(SCRIPT_URL, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "verify", pin: String(pin) })
      });
      const result = await res.json();

      if (result.status === "ok") {
        sessionStorage.setItem(PIN_SESSION_KEY, String(pin));
        closePinModal();
        enterEditView();
        showToast("Edit mode unlocked", "success", 2200);
      } else if (result.status === "unauthorized") {
        pinError.classList.remove("hidden");
        pinInput.select();
      } else {
        throw new Error(result.message || "Verification failed");
      }
    } catch (err) {
      console.error("PIN verification error:", err);
      showToast("Connection error. Please try again.", "error", 3000);
    } finally {
      pinSubmitBtn.disabled = false;
      pinSubmitBtn.textContent = pinModalPurpose === "unlock" ? "Unlock" : "Save Changes";
    }
  }

  async function pushToCloud(pin) {
    if (!isUrlConfigured) {
      showToast("Paste your Apps Script /exec URL in app.js first!", "error", 3500);
      return;
    }

    const payload = {
      action: "save",
      pin: String(pin),
      fields: collectFields(),
      settings: { showPhone }
    };

    saveCloudBtn.disabled = true;
    pinSubmitBtn.disabled = true;
    showToast("Saving to Google Drive...", "info", 0);

    try {
      const res = await fetch(SCRIPT_URL, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const result = await res.json();

      if (result.status === "ok") {
        sessionStorage.setItem(PIN_SESSION_KEY, String(pin));
        cacheLocally({ fields: payload.fields, settings: payload.settings });
        closePinModal();
        markUnsaved(false);
        showToast("Saved! Live link updated.", "success", 3000);
      } else if (result.status === "unauthorized") {
        sessionStorage.removeItem(PIN_SESSION_KEY);
        statusToast.classList.add("hidden");
        openPinModal("save", true);
      } else {
        throw new Error(result.message || "Save failed");
      }
    } catch (err) {
      console.error("Cloud save error:", err);
      showToast("Save failed. Check connection & try again.", "error", 3500);
    } finally {
      saveCloudBtn.disabled = false;
      pinSubmitBtn.disabled = false;
    }
  }

  // =========================================
  // 5. PIN MODAL CONTROLS
  // =========================================
  function openPinModal(purpose = "unlock", showError = false) {
    pinModalPurpose = purpose;
    if (purpose === "unlock") {
      pinModalTitle.textContent = "Unlock Edit Mode";
      pinModalDesc.textContent = "Enter your secret PIN to edit your CV details.";
      pinSubmitBtn.textContent = "Unlock";
    } else {
      pinModalTitle.textContent = "Enter Secret PIN to Save";
      pinModalDesc.textContent = "Your edits will immediately update the live view-only CV link.";
      pinSubmitBtn.textContent = "Save Changes";
    }
    pinError.classList.toggle("hidden", !showError);
    pinInput.value = "";
    pinModal.classList.remove("hidden");
    setTimeout(() => pinInput.focus(), 50);
  }

  function closePinModal() {
    pinModal.classList.add("hidden");
    pinError.classList.add("hidden");
  }

  pinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const enteredPin = pinInput.value.trim();
    if (!enteredPin) return;

    if (pinModalPurpose === "unlock") {
      verifyPinAndUnlock(enteredPin);
    } else {
      pushToCloud(enteredPin);
    }
  });

  pinCancelBtn.addEventListener("click", closePinModal);
  pinModal.addEventListener("click", (e) => {
    if (e.target === pinModal) closePinModal();
  });

  // =========================================
  // 6. SMART LOCK BUTTON & EDITOR CONTROLS
  // =========================================
  unlockEditBtn.addEventListener("click", () => {
    if (!isUrlConfigured) {
      enterEditView();
      showToast("Preview edit mode (add Apps Script URL in app.js to save)", "info", 3500);
      return;
    }
    const cachedPin = sessionStorage.getItem(PIN_SESSION_KEY);
    if (cachedPin) {
      enterEditView();
    } else {
      openPinModal("unlock", false);
    }
  });

  exitEditBtn.addEventListener("click", exitEditView);

  toggleEditBtn.addEventListener("click", () => {
    applyEditMode(!isEditMode);
  });

  togglePhoneBtn.addEventListener("click", () => {
    applyPhoneVisibility(!showPhone);
    markUnsaved(true);
  });

  editableElements.forEach((el) => {
    el.addEventListener("input", () => {
      if (isUnlocked) markUnsaved(true);
    });

    el.addEventListener("paste", (e) => {
      if (!isUnlocked) return;
      e.preventDefault();
      const plainText = (e.clipboardData || window.clipboardData).getData("text/plain");
      document.execCommand("insertText", false, plainText);
    });
  });

  copyViewLinkBtn.addEventListener("click", async () => {
    const viewUrl = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(viewUrl);
      showToast("View-Only CV link copied!", "success", 2500);
    } catch {
      prompt("Copy this View-Only CV link:", viewUrl);
    }
  });

  saveCloudBtn.addEventListener("click", () => {
    const cachedPin = sessionStorage.getItem(PIN_SESSION_KEY);
    if (cachedPin) {
      pushToCloud(cachedPin);
    } else {
      openPinModal("save", false);
    }
  });

  resetBtn.addEventListener("click", () => {
    const confirmed = confirm(
      "Reset on-screen text back to the default template? (Click Save to Cloud afterwards to overwrite Drive.)"
    );
    if (!confirmed) return;

    editableElements.forEach((el) => {
      const key = el.dataset.key;
      if (key && defaults[key] !== undefined) {
        el.innerHTML = defaults[key];
      }
    });
    applyPhoneVisibility(true);
    markUnsaved(true);
  });

  function triggerPrint() {
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    window.print();
  }

  viewPrintBtn.addEventListener("click", triggerPrint);
  printBtn.addEventListener("click", triggerPrint);

  window.addEventListener("beforeunload", (e) => {
    if (hasUnsavedChanges) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // Load latest cloud CV on startup
  loadFromCloud();
});
