# Long Page to Markdown

[中文](#中文说明) | [English](#english)

A lightweight Chrome / Edge extension that automatically scrolls through long
web pages, waits for lazy-loaded content, converts the page to Markdown, and
downloads images into a local asset folder.

No server. No account. No build step. All processing happens locally in your
browser after you click the extension.

## 中文说明

这是一个专门保存超长网页的 Chrome / Edge 扩展：

- 自动从页面顶部滚动到底部
- 等待懒加载内容和图片
- 尝试点击“展开全文”“加载更多”等按钮
- 智能提取正文，或保存整个可见页面
- 转换标题、列表、引用、代码块、表格和链接为 Markdown
- 将图片下载至本地资源文件夹，并生成相对路径
- 对无限滚动页面支持手动停止并保存当前内容
- 可处理用户已经登录后才能阅读的页面

### 安装

1. 下载本仓库：点击 GitHub 页面上的 `Code` → `Download ZIP`。
2. 解压 ZIP。
3. 在 Chrome 打开 `chrome://extensions/`。
4. 开启右上角“开发者模式”。
5. 点击“加载已解压的扩展程序”，选择解压后的项目文件夹。
6. 建议将扩展固定到浏览器工具栏。

更新代码后，在扩展管理页点击一次“重新加载”。

### 使用

1. 打开目标网页，确认正文已可正常阅读。
2. 点击扩展图标。
3. 通常保持“智能正文”和“下载图片”即可。
4. 点击“自动滚动并保存”，期间不要关闭当前标签页。
5. Markdown 和图片默认保存到浏览器下载目录。

图片目录格式为 `网页标题_assets_保存时间/`。Markdown 使用相对路径引用，
因此移动文件时应将 Markdown 和资源文件夹放在一起。

### 权限说明

- `activeTab`：仅在用户点击扩展后读取当前标签页。
- `scripting`：将保存脚本临时注入当前标签页。
- `downloads`：下载 Markdown 和图片。
- `storage`：记住用户上次选择的保存选项。

扩展不要求 `<all_urls>` 权限，也不会在所有网页中常驻运行。

### 已知限制

- 无限信息流需要使用“停止滚动”手动结束。
- `blob:` 图片、Canvas、视频和 iframe 内容不能作为普通图片下载。
- 带临时鉴权或防盗链的图片可能下载失败，但正文仍会保存。
- `chrome://`、Chrome 扩展商店和内置 PDF 查看器等受保护页面无法读取。
- 本地 HTML 文件需要在扩展详情页开启“允许访问文件网址”。

## English

### Features

- Starts at the top and automatically scrolls to the bottom
- Waits for lazy-loaded text and images
- Tries common “expand” and “load more” buttons
- Extracts the main article or captures the full visible page
- Converts headings, lists, quotes, code blocks, tables, and links
- Downloads images into a timestamped local asset folder
- Supports authenticated pages already open in the browser
- Lets you stop infinite scrolling and save what has loaded so far

### Install

1. Download this repository with `Code` → `Download ZIP`.
2. Extract the archive.
3. Open `chrome://extensions/` in Chrome or Edge.
4. Enable **Developer mode**.
5. Click **Load unpacked** and select the extracted project directory.
6. Pin the extension for quick access.

### Privacy

All page processing is performed locally in the browser. The extension has no
analytics, account system, remote service, or data collection. See
[PRIVACY.md](PRIVACY.md).

## Project

- License: [MIT](LICENSE)
- Changes: [CHANGELOG.md](CHANGELOG.md)
- Contributions: [CONTRIBUTING.md](CONTRIBUTING.md)

Bug reports should include the page type, expected result, actual result, and
whether “Smart article” or “Full page” mode was used. Avoid posting private
page content or login information.
