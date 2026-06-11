const saveButton = document.querySelector("#saveButton");
const stopButton = document.querySelector("#stopButton");
const statusNode = document.querySelector("#status");
const progressBar = document.querySelector("#progressBar");

function setStatus(text, progress = 0, error = false) {
  statusNode.textContent = text;
  statusNode.classList.toggle("error", error);
  progressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("无法读取当前标签页。");
  return tab;
}

function assertSupportedPage(tab) {
  const url = tab.url || "";
  if (/^(https?|file):\/\//i.test(url)) return;
  throw new Error(
    "浏览器禁止扩展读取这个页面。请在普通 http/https 网页中使用。"
  );
}

async function ensureContentScript(tab) {
  assertSupportedPage(tab);

  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "CAPTURE_PING"
    });
    if (response?.ok) return;
  } catch (_) {
    // The page may have been opened before the extension was installed.
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
  } catch (error) {
    if (/^file:\/\//i.test(tab.url || "")) {
      throw new Error(
        "无法读取本地文件。请在扩展详情页开启“允许访问文件网址”，然后刷新页面。"
      );
    }
    if (/Cannot access|permission|Extensions gallery/i.test(error.message || "")) {
      throw new Error(
        "无法读取此页面。请检查扩展的“网站访问权限”，并确认当前不是扩展商店或浏览器内置页面。"
      );
    }
    throw error;
  }

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: "CAPTURE_PING"
  });
  if (!response?.ok) throw new Error("内容脚本注入失败，请刷新网页后重试。");
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "CAPTURE_PROGRESS") return;
  const suffix = message.height
    ? `（已加载 ${Math.round(message.height / 1000)}k 像素）`
    : "";
  setStatus(`${message.text}${suffix}`, message.progress || 0);
});

saveButton.addEventListener("click", async () => {
  saveButton.disabled = true;
  stopButton.disabled = false;
  setStatus("准备读取网页…", 2);

  try {
    const tab = await getActiveTab();
    await ensureContentScript(tab);
    const options = {
      mode: document.querySelector("#mode").value,
      maxMinutes: Number(document.querySelector("#maxMinutes").value),
      downloadImages: document.querySelector("#downloadImages").checked,
      expandContent: document.querySelector("#expandContent").checked
    };

    await chrome.storage.local.set({ captureOptions: options });
    const result = await chrome.tabs.sendMessage(tab.id, {
      type: "CAPTURE_PAGE",
      options
    });

    if (!result?.ok) throw new Error(result?.error || "网页提取失败。");
    setStatus("正在生成文件并下载图片…", 92);

    const saved = await chrome.runtime.sendMessage({
      type: "SAVE_CAPTURE",
      capture: result.capture
    });
    if (!saved?.ok) throw new Error(saved?.error || "文件下载失败。");

    const imageText = saved.imageCount
      ? `，并开始下载 ${saved.imageCount} 张图片`
      : "";
    setStatus(`完成：已保存 Markdown${imageText}。`, 100);
  } catch (error) {
    setStatus(error.message || String(error), 0, true);
  } finally {
    saveButton.disabled = false;
    stopButton.disabled = true;
  }
});

stopButton.addEventListener("click", async () => {
  try {
    const tab = await getActiveTab();
    await ensureContentScript(tab);
    await chrome.tabs.sendMessage(tab.id, { type: "STOP_CAPTURE" });
    setStatus("正在停止，将保存目前已加载的内容…", 70);
  } catch (error) {
    setStatus(error.message || String(error), 0, true);
  }
});

chrome.storage.local.get("captureOptions").then(({ captureOptions }) => {
  if (!captureOptions) return;
  document.querySelector("#mode").value = captureOptions.mode || "smart";
  document.querySelector("#maxMinutes").value =
    String(captureOptions.maxMinutes || 10);
  document.querySelector("#downloadImages").checked =
    captureOptions.downloadImages !== false;
  document.querySelector("#expandContent").checked =
    captureOptions.expandContent !== false;
});
