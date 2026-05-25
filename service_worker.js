const OFFSCREEN_URL = "offscreen.html";
let creatingOffscreen;


chrome.action.onClicked.addListener(async (tab) => {

  if (!tab?.id || !tab?.windowId || !isTabUrlSupported(tab.url)) {
    return;
  }

  try {
    const sent = await sendStartSelection(tab.id);
    if (!sent) {
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ["styles.css"]
      });

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content_script.js"]
      });

      await sendStartSelection(tab.id);
    }
  } catch {
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "QQS_SELECTION_MADE") {
    handleSelection(sender, message)
      .then(() => sendResponse({ ok: true }))
      .catch(async (error) => {
        if (sender.tab?.id) {
          try {
            await chrome.tabs.sendMessage(sender.tab.id, {
              type: "QQS_SCAN_RESULT",
              ok: false,
              text: "",
              error: error?.message || String(error)
            });
          } catch {
          }
        }
        sendResponse({ ok: false, error: String(error) });
      });
    return true;
  }

  if (message?.type === "QQS_OPEN_LINK") {
    openLinkInNewTab(message)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        sendResponse({ ok: false, error: String(error) });
      });
    return true;
  }

  return false;
});

async function handleSelection(sender, message) {
  const tabId = sender.tab?.id;
  const windowId = sender.tab?.windowId;

  if (!tabId || windowId === undefined) {
    throw new Error("Missing tab or window context for capture");
  }

  const screenshotDataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });

  await ensureOffscreenDocument();

  const result = await chrome.runtime.sendMessage({
    type: "QQS_DECODE_AND_COPY",
    screenshotDataUrl,
    rectCss: message.rectCss,
    viewport: message.viewport
  });


  await chrome.tabs.sendMessage(tabId, {
    type: "QQS_SCAN_RESULT",
    ok: Boolean(result?.ok),
    text: result?.text || "",
    error: result?.error || "No QR content detected"
  });
}

function isTabUrlSupported(url) {
  if (!url) {
    return false;
  }
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://");
}

async function sendStartSelection(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "QQS_START_SELECTION" });
    return true;
  } catch (error) {
    if (String(error).includes("Receiving end does not exist")) {
      return false;
    }
    throw error;
  }
}

async function ensureOffscreenDocument() {
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_URL);
  let contexts = [];
  if (typeof chrome.runtime.getContexts === "function") {
    contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl]
    });
  }

  if (contexts.length > 0) {
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["CLIPBOARD"],
    justification: "Crop captured image, decode QR, and copy text to clipboard"
  });

  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

async function openLinkInNewTab(message) {
  const url = typeof message?.url === "string" ? message.url.trim() : "";
  if (!url) {
    throw new Error("Missing URL");
  }

  await chrome.tabs.create({ url });
}
