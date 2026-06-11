let stopRequested = false;
let captureRunning = false;

const BLOCK_TAGS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DIV", "DL", "FIELDSET",
  "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "HEADER", "HR", "MAIN", "NAV",
  "OL", "P", "PRE", "SECTION", "TABLE", "UL"
]);

function sendProgress(text, progress, height) {
  chrome.runtime.sendMessage({
    type: "CAPTURE_PROGRESS",
    text,
    progress,
    height
  }).catch(() => {});
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pageHeight() {
  return Math.max(
    document.body?.scrollHeight || 0,
    document.documentElement?.scrollHeight || 0
  );
}

function isVisible(element) {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.display !== "none" &&
    style.visibility !== "hidden" &&
    Number(style.opacity || 1) > 0 &&
    rect.width > 0 &&
    rect.height > 0;
}

function clickExpandableElements() {
  const pattern = /^(展开全文|展开全部|显示全部|加载更多|查看更多|继续阅读|阅读全部)$/;
  const candidates = document.querySelectorAll(
    "button, [role='button'], a, .expand, .more"
  );
  let clicked = 0;

  for (const element of candidates) {
    const text = (element.innerText || element.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!pattern.test(text) || !isVisible(element)) continue;
    try {
      element.click();
      clicked += 1;
    } catch (_) {
      // Some sites expose decorative elements that cannot be clicked.
    }
  }
  return clicked;
}

async function autoScroll(options) {
  const startedAt = Date.now();
  const deadline = startedAt + options.maxMinutes * 60 * 1000;
  const originalBehavior = document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior = "auto";
  window.scrollTo(0, 0);
  await sleep(350);

  let stableRounds = 0;
  let lastHeight = pageHeight();
  let rounds = 0;

  while (!stopRequested && Date.now() < deadline) {
    if (options.expandContent && rounds % 5 === 0) {
      const clicked = clickExpandableElements();
      if (clicked) await sleep(700);
    }

    const height = pageHeight();
    const viewport = Math.max(window.innerHeight, 600);
    const nextY = Math.min(window.scrollY + Math.round(viewport * 0.82), height);
    window.scrollTo(0, nextY);
    await sleep(420);

    const newHeight = pageHeight();
    const atBottom = window.scrollY + window.innerHeight >= newHeight - 80;
    if (atBottom) {
      window.scrollTo(0, newHeight);
      await sleep(850);
    }

    const settledHeight = pageHeight();
    if (atBottom && Math.abs(settledHeight - lastHeight) < 10) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
    }

    lastHeight = settledHeight;
    rounds += 1;
    const elapsedRatio = (Date.now() - startedAt) /
      (options.maxMinutes * 60 * 1000);
    const progress = Math.min(68, 5 + elapsedRatio * 55 + stableRounds * 1.5);
    sendProgress("正在自动滚动并等待内容加载…", progress, settledHeight);

    if (stableRounds >= 8) break;
  }

  if (options.expandContent) {
    clickExpandableElements();
    await sleep(500);
  }

  document.documentElement.style.scrollBehavior = originalBehavior;
  sendProgress("滚动完成，正在提取网页内容…", 72, pageHeight());
}

function textScore(element) {
  const text = (element.innerText || "").trim();
  if (text.length < 200) return 0;
  const links = [...element.querySelectorAll("a")]
    .reduce((sum, link) => sum + (link.innerText || "").length, 0);
  const paragraphs = element.querySelectorAll("p").length;
  const headings = element.querySelectorAll("h1,h2,h3,h4,h5,h6").length;
  const linkDensity = links / Math.max(text.length, 1);
  return text.length * (1 - Math.min(linkDensity, 0.85)) +
    paragraphs * 80 + headings * 60;
}

function selectContent(mode) {
  if (mode === "full") return document.body;

  const preferred = [
    document.querySelector("article"),
    document.querySelector("main"),
    document.querySelector("[role='main']"),
    document.querySelector("#js_content"),
    document.querySelector(".rich_media_content"),
    document.querySelector(".article-content"),
    document.querySelector(".post-content"),
    document.querySelector(".entry-content")
  ].filter(Boolean);

  const broad = [...document.querySelectorAll(
    "article, main, [role='main'], section, div"
  )].filter((element) => {
    const textLength = (element.innerText || "").trim().length;
    return textLength >= 500 && element.children.length >= 1;
  });

  const candidates = [...new Set([...preferred, ...broad])];
  candidates.sort((a, b) => textScore(b) - textScore(a));
  return candidates[0] || document.body;
}

function cleanClone(source) {
  const clone = source.cloneNode(true);
  clone.querySelectorAll([
    "script", "style", "noscript", "template", "svg", "canvas", "iframe",
    "button", "input", "textarea", "select", "dialog",
    "[hidden]", "[aria-hidden='true']",
    ".advertisement", ".ads", ".ad", ".cookie", ".share", ".social"
  ].join(",")).forEach((element) => element.remove());

  clone.querySelectorAll("*").forEach((element) => {
    const style = element.getAttribute("style") || "";
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) {
      element.remove();
    }
  });
  return clone;
}

function escapeMarkdown(text) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/([*_[\]`])/g, "\\$1");
}

function absoluteUrl(value) {
  if (!value) return "";
  try {
    return new URL(value, location.href).href;
  } catch (_) {
    return value;
  }
}

function bestImageUrl(element) {
  const candidates = [
    element.getAttribute("data-src"),
    element.getAttribute("data-original"),
    element.getAttribute("data-lazy-src"),
    element.currentSrc,
    element.getAttribute("src")
  ];
  const srcset = element.getAttribute("srcset");
  if (srcset) {
    const last = srcset.split(",").pop()?.trim().split(/\s+/)[0];
    candidates.unshift(last);
  }
  return absoluteUrl(candidates.find(Boolean) || "");
}

function extensionFromUrl(url) {
  if (url.startsWith("data:image/png")) return "png";
  if (url.startsWith("data:image/webp")) return "webp";
  if (url.startsWith("data:image/gif")) return "gif";
  try {
    const match = new URL(url).pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
    const extension = match?.[1]?.toLowerCase();
    if (["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp"].includes(extension)) {
      return extension;
    }
  } catch (_) {}
  return "jpg";
}

function normalizeMarkdown(markdown) {
  return markdown
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function nodeToMarkdown(node, context) {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeMarkdown(node.nodeValue.replace(/\s+/g, " "));
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const tag = node.tagName;
  const childText = () => [...node.childNodes]
    .map((child) => nodeToMarkdown(child, context))
    .join("");

  if (/^H[1-6]$/.test(tag)) {
    return `\n\n${"#".repeat(Number(tag[1]))} ${normalizeMarkdown(childText())}\n\n`;
  }
  if (tag === "P") return `\n\n${childText()}\n\n`;
  if (tag === "BR") return "  \n";
  if (tag === "HR") return "\n\n---\n\n";
  if (tag === "STRONG" || tag === "B") return `**${childText()}**`;
  if (tag === "EM" || tag === "I") return `*${childText()}*`;
  if (tag === "DEL" || tag === "S") return `~~${childText()}~~`;
  if (tag === "CODE" && node.parentElement?.tagName !== "PRE") {
    return `\`${node.textContent.replace(/`/g, "\\`")}\``;
  }
  if (tag === "PRE") {
    const code = node.textContent.replace(/\n+$/, "");
    const language = node.querySelector("code")?.className
      ?.match(/language-([\w-]+)/)?.[1] || "";
    return `\n\n\`\`\`${language}\n${code}\n\`\`\`\n\n`;
  }
  if (tag === "BLOCKQUOTE") {
    const content = normalizeMarkdown(childText());
    return `\n\n${content.split("\n").map((line) => `> ${line}`).join("\n")}\n\n`;
  }
  if (tag === "A") {
    const text = normalizeMarkdown(childText()) || node.getAttribute("href") || "";
    const href = absoluteUrl(node.getAttribute("href"));
    if (!href || href.startsWith("javascript:")) return text;
    return `[${text}](${href})`;
  }
  if (tag === "IMG") {
    const url = bestImageUrl(node);
    if (!url) return "";
    const alt = escapeMarkdown(
      node.getAttribute("alt") || node.getAttribute("title") || "图片"
    );
    let target = url;
    if (context.downloadImages && !url.startsWith("blob:")) {
      if (!context.imageMap.has(url)) {
        const index = context.imageMap.size + 1;
        const filename =
          `image-${String(index).padStart(3, "0")}.${extensionFromUrl(url)}`;
        context.imageMap.set(url, filename);
      }
      target = `${context.assetFolder}/${context.imageMap.get(url)}`;
    }
    return `\n\n![${alt}](${target})\n\n`;
  }
  if (tag === "UL" || tag === "OL") {
    const items = [...node.children]
      .filter((child) => child.tagName === "LI")
      .map((item, index) => {
        const marker = tag === "OL" ? `${index + 1}.` : "-";
        const content = normalizeMarkdown(nodeToMarkdown(item, context))
          .replace(/\n/g, "\n  ");
        return `${marker} ${content}`;
      });
    return `\n\n${items.join("\n")}\n\n`;
  }
  if (tag === "LI") return childText();
  if (tag === "TABLE") return tableToMarkdown(node);
  if (tag === "FIGURE") return `\n\n${childText()}\n\n`;
  if (tag === "FIGCAPTION") return `\n\n*${childText()}*\n\n`;

  const result = childText();
  return BLOCK_TAGS.has(tag) ? `\n\n${result}\n\n` : result;
}

function tableToMarkdown(table) {
  const rows = [...table.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll(":scope > th, :scope > td")]
      .map((cell) => cell.innerText.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|"))
  ).filter((row) => row.length);
  if (!rows.length) return "";

  const width = Math.max(...rows.map((row) => row.length));
  const padded = rows.map((row) => [...row, ...Array(width - row.length).fill("")]);
  const lines = [
    `| ${padded[0].join(" | ")} |`,
    `| ${Array(width).fill("---").join(" | ")} |`,
    ...padded.slice(1).map((row) => `| ${row.join(" | ")} |`)
  ];
  return `\n\n${lines.join("\n")}\n\n`;
}

function safeFilename(value) {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120) || "网页保存";
}

function timestampForFilename(date = new Date()) {
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ];
  const time = [
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0")
  ].join("");
  return `${parts.join("")}-${time}`;
}

function buildCapture(options) {
  const title = document.title?.trim() || document.querySelector("h1")?.innerText ||
    "网页保存";
  const baseName = safeFilename(title);
  const assetFolder = `${baseName}_assets_${timestampForFilename()}`;
  const source = selectContent(options.mode);
  const clone = cleanClone(source);
  const context = {
    downloadImages: options.downloadImages,
    assetFolder,
    imageMap: new Map()
  };
  const body = normalizeMarkdown(nodeToMarkdown(clone, context));
  const metadata = [
    "---",
    `title: "${title.replace(/"/g, '\\"')}"`,
    `source: "${location.href.replace(/"/g, "%22")}"`,
    `saved_at: "${new Date().toISOString()}"`,
    "---",
    ""
  ].join("\n");

  return {
    baseName,
    assetFolder,
    markdown: `${metadata}\n# ${title}\n\n${body}\n`,
    images: [...context.imageMap].map(([url, filename]) => ({ url, filename }))
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "CAPTURE_PING") {
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "STOP_CAPTURE") {
    stopRequested = true;
    sendResponse({ ok: true });
    return;
  }

  if (message.type !== "CAPTURE_PAGE") return;
  if (captureRunning) {
    sendResponse({ ok: false, error: "当前页面已有保存任务正在运行。" });
    return;
  }

  captureRunning = true;
  stopRequested = false;
  (async () => {
    await autoScroll(message.options);
    const capture = buildCapture(message.options);
    sendProgress("内容提取完成，准备下载…", 88, pageHeight());
    sendResponse({ ok: true, capture });
  })().catch((error) => {
    sendResponse({ ok: false, error: error.message || String(error) });
  }).finally(() => {
    captureRunning = false;
    stopRequested = false;
  });
  return true;
});
