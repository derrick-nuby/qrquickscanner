(() => {
  if (window.__QQS_CONTENT_SCRIPT_READY__) {
    return;
  }

  window.__QQS_CONTENT_SCRIPT_READY__ = true;
  const ROOT_ID = "qqs-overlay-root";
  const RESULT_ID = "qqs-result-popup";

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "QQS_START_SELECTION") {
      startSelectionMode();
      return;
    }

    if (message?.type === "QQS_SCAN_RESULT") {
      void handleScanResult(message);
    }
  });

  async function handleScanResult(message) {
    if (!message.ok) {
      showToast(`Scan failed: ${message.error}`, false);
      return;
    }

    const text = (message.text || "").trim();

    const autoCopy = await tryAutoCopy(text);
    showResultPopup({ text, autoCopy });

    if (autoCopy.copied) {
      showToast("QR scanned and copied", true);
    } else {
      showToast(`QR scanned. Auto-copy failed: ${autoCopy.error}`, false);
    }
  }

  function startSelectionMode() {
    if (document.getElementById(ROOT_ID)) {
      return;
    }


    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.innerHTML = `
      <div class="qqs-hint">Drag to select QR area · Esc to cancel</div>
      <div class="qqs-rect" hidden></div>
    `;

    document.documentElement.appendChild(root);

    const rect = root.querySelector(".qqs-rect");
    let startX = 0;
    let startY = 0;
    let drawing = false;

    const onMouseDown = (event) => {
      event.preventDefault();
      drawing = true;
      startX = event.clientX;
      startY = event.clientY;

      rect.hidden = false;
      updateRect(rect, startX, startY, startX, startY);
    };

    const onMouseMove = (event) => {
      if (!drawing) {
        return;
      }
      event.preventDefault();
      updateRect(rect, startX, startY, event.clientX, event.clientY);
    };

    const onMouseUp = async (event) => {
      if (!drawing) {
        return;
      }

      drawing = false;
      event.preventDefault();

      const selection = normalizeRect(startX, startY, event.clientX, event.clientY);
      cleanup();

      if (selection.width < 12 || selection.height < 12) {
        showToast("Selection too small", false);
        return;
      }


      try {
        await chrome.runtime.sendMessage({
          type: "QQS_SELECTION_MADE",
          rectCss: selection,
          viewport: {
            width: window.innerWidth,
            height: window.innerHeight,
            dpr: window.devicePixelRatio || 1,
            scrollX: window.scrollX,
            scrollY: window.scrollY
          }
        });
      } catch (error) {
        showToast("Failed to start scan", false);
      }
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        cleanup();
        showToast("Scan cancelled", false);
      }
    };

    const cleanup = () => {
      root.removeEventListener("mousedown", onMouseDown, true);
      root.removeEventListener("mousemove", onMouseMove, true);
      root.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("keydown", onKeyDown, true);
      root.remove();
    };

    root.addEventListener("mousedown", onMouseDown, true);
    root.addEventListener("mousemove", onMouseMove, true);
    root.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKeyDown, true);
  }

  async function tryAutoCopy(text) {
    if (!text) {
      return { copied: false, error: "Empty QR value" };
    }

    try {
      await navigator.clipboard.writeText(text);
      return { copied: true, method: "clipboard" };
    } catch {
    }

    const fallbackOk = fallbackExecCommandCopy(text);
    if (fallbackOk) {
      return { copied: true, method: "execCommand" };
    }

    return {
      copied: false,
      error: "Clipboard blocked. Use Copy button in result popup."
    };
  }

  function fallbackExecCommandCopy(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "readonly");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "0";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
    }

    textarea.remove();
    return copied;
  }

  function showResultPopup({ text, autoCopy }) {
    const previous = document.getElementById(RESULT_ID);
    if (previous) {
      previous.remove();
    }

    const popup = document.createElement("section");
    popup.id = RESULT_ID;
    popup.className = "qqs-result";

    const title = document.createElement("div");
    title.className = "qqs-result-title";
    title.textContent = "QR Result";

    const status = document.createElement("div");
    status.className = `qqs-result-status ${autoCopy.copied ? "is-success" : "is-warn"}`;
    status.textContent = autoCopy.copied
      ? "Copied to clipboard"
      : `Auto-copy failed: ${autoCopy.error || "Unknown issue"}`;

    const textBox = document.createElement("pre");
    textBox.className = "qqs-result-text";
    textBox.textContent = text;
    textBox.title = "Click to copy";

    const actions = document.createElement("div");
    actions.className = "qqs-result-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "qqs-btn";
    copyBtn.textContent = autoCopy.copied ? "Copy Again" : "Copy";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "qqs-btn qqs-btn-ghost";
    closeBtn.textContent = "Close";

    const linkUrl = normalizeLink(text);
    const openBtn = linkUrl ? document.createElement("button") : null;

    const copyNow = async () => {
      const manual = await tryAutoCopy(text);
      if (manual.copied) {
        status.className = "qqs-result-status is-success";
        status.textContent = "Copied to clipboard";
        copyBtn.textContent = "Copied";
      } else {
        status.className = "qqs-result-status is-warn";
        status.textContent = `Copy failed: ${manual.error || "Unknown issue"}`;
      }
    };

    copyBtn.addEventListener("click", () => {
      void copyNow();
    });

    textBox.addEventListener("click", () => {
      void copyNow();
    });

    if (openBtn && linkUrl) {
      openBtn.type = "button";
      openBtn.className = "qqs-btn qqs-btn-link";
      openBtn.textContent = "Open Link";
      openBtn.addEventListener("click", async () => {
        try {
          await chrome.runtime.sendMessage({ type: "QQS_OPEN_LINK", url: linkUrl });
        } catch {
          window.open(linkUrl, "_blank", "noopener");
        }
        popup.remove();
      });
    }

    closeBtn.addEventListener("click", () => popup.remove());

    actions.appendChild(copyBtn);
    if (openBtn) {
      actions.appendChild(openBtn);
    }
    actions.appendChild(closeBtn);

    popup.appendChild(title);
    popup.appendChild(status);
    popup.appendChild(textBox);
    popup.appendChild(actions);

    document.documentElement.appendChild(popup);
  }

  function normalizeLink(value) {
    const raw = value.trim();
    if (!raw || /\s/.test(raw)) {
      return "";
    }

    try {
      const direct = new URL(raw);
      if (direct.protocol === "http:" || direct.protocol === "https:") {
        return direct.href;
      }
    } catch {
      // Continue and try scheme injection.
    }

    if (!/^[a-z0-9.-]+\.[a-z]{2,}(?:[/?#].*)?$/i.test(raw)) {
      return "";
    }

    try {
      return new URL(`https://${raw}`).href;
    } catch {
      return "";
    }
  }

  function updateRect(rectEl, x1, y1, x2, y2) {
    const rect = normalizeRect(x1, y1, x2, y2);
    rectEl.style.left = `${rect.x}px`;
    rectEl.style.top = `${rect.y}px`;
    rectEl.style.width = `${rect.width}px`;
    rectEl.style.height = `${rect.height}px`;
  }

  function normalizeRect(x1, y1, x2, y2) {
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const width = Math.abs(x2 - x1);
    const height = Math.abs(y2 - y1);
    return { x, y, width, height };
  }

  function showToast(message, isSuccess) {
    const toast = document.createElement("div");
    toast.className = `qqs-toast ${isSuccess ? "is-success" : "is-error"}`;
    toast.title = "Click to copy this message";
    toast.textContent = message;
    toast.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(message);
        toast.classList.add("is-copied");
      } catch {
      }
    });
    document.documentElement.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add("show");
    });

    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 220);
    }, isSuccess ? 3400 : 7200);
  }
})();
