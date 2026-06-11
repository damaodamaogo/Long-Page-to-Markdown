function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function downloadUrl(url, filename) {
  return chrome.downloads.download({
    url,
    filename,
    conflictAction: "uniquify",
    saveAs: false
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== "SAVE_CAPTURE") return;

  (async () => {
    const { capture } = message;
    const markdownUrl =
      `data:text/markdown;charset=utf-8;base64,${utf8ToBase64(capture.markdown)}`;

    await downloadUrl(markdownUrl, `${capture.baseName}.md`);

    let imageCount = 0;
    for (const image of capture.images || []) {
      try {
        await downloadUrl(image.url, `${capture.assetFolder}/${image.filename}`);
        imageCount += 1;
      } catch (error) {
        console.warn("Image download failed:", image.url, error);
      }
    }

    sendResponse({ ok: true, imageCount });
  })().catch((error) => {
    sendResponse({ ok: false, error: error.message || String(error) });
  });

  return true;
});
