
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "QQS_DECODE_AND_COPY") {
    return false;
  }

  decodeAndCopy(message)
    .then((result) => sendResponse(result))
    .catch((error) => {
      sendResponse({ ok: false, error: String(error) });
    });

  return true;
});

async function decodeAndCopy({ screenshotDataUrl, rectCss, viewport }) {

  const image = await loadImage(screenshotDataUrl);
  const dpr = Number(viewport?.dpr) || 1;
  const scaleX = image.width / ((viewport?.width || 1) * dpr);
  const scaleY = image.height / ((viewport?.height || 1) * dpr);

  const sx = Math.max(0, Math.floor(rectCss.x * dpr * scaleX));
  const sy = Math.max(0, Math.floor(rectCss.y * dpr * scaleY));
  const sw = Math.max(1, Math.floor(rectCss.width * dpr * scaleX));
  const sh = Math.max(1, Math.floor(rectCss.height * dpr * scaleY));

  const clamped = clampCrop(sx, sy, sw, sh, image.width, image.height);

  const canvas = new OffscreenCanvas(clamped.sw, clamped.sh);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    throw new Error("2D context unavailable");
  }

  ctx.drawImage(
    image,
    clamped.sx,
    clamped.sy,
    clamped.sw,
    clamped.sh,
    0,
    0,
    clamped.sw,
    clamped.sh
  );

  const qrText = await decodeQrFromCanvas(canvas);
  if (!qrText) {
    return { ok: false, error: "No QR code detected in selected area" };
  }

  return { ok: true, text: qrText };
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function clampCrop(sx, sy, sw, sh, maxWidth, maxHeight) {
  const x = Math.min(Math.max(0, sx), Math.max(0, maxWidth - 1));
  const y = Math.min(Math.max(0, sy), Math.max(0, maxHeight - 1));
  const width = Math.min(sw, maxWidth - x);
  const height = Math.min(sh, maxHeight - y);
  return { sx: x, sy: y, sw: Math.max(1, width), sh: Math.max(1, height) };
}

async function decodeQrFromCanvas(canvas) {
  const nativeText = await tryNativeBarcodeDetector(canvas);
  if (nativeText) {
    return nativeText;
  }

  const fallbackText = tryJsQrFallback(canvas);
  return fallbackText.trim();
}

async function tryNativeBarcodeDetector(canvas) {
  if (!("BarcodeDetector" in self)) {
    return "";
  }

  try {
    const supportedFormats = await BarcodeDetector.getSupportedFormats();
    if (!supportedFormats.includes("qr_code")) {
      return "";
    }

    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    const detections = await detector.detect(canvas);

    if (!detections.length) {
      return "";
    }

    return (detections.find((item) => item.rawValue)?.rawValue || "").trim();
  } catch {
    return "";
  }
}

function tryJsQrFallback(canvas) {
  if (typeof self.jsQR !== "function") {
    throw new Error("jsQR fallback was not loaded");
  }

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("2D context unavailable for jsQR fallback");
  }

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const qr = self.jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth"
  });

  return qr?.data || "";
}
