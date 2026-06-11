# Contributing

Issues and pull requests are welcome.

## Development

This extension intentionally has no package manager or build step.

1. Clone or download the repository.
2. Open `chrome://extensions/`.
3. Enable Developer mode.
4. Load the repository directory as an unpacked extension.
5. After changing source files, click Reload on the extension card.

Before submitting a change, run:

```sh
node --check popup.js
node --check background.js
node --check content.js
python3 -m json.tool manifest.json >/dev/null
```

## Bug reports

Include:

- Browser and version
- Page type or a public example URL
- Capture mode used
- Expected and actual behavior
- Whether the page uses infinite scrolling or an “expand” button

Do not include passwords, cookies, private page content, or other sensitive
information.

## Pull requests

Keep changes focused and dependency-free unless a dependency clearly improves
reliability enough to justify the added build and review burden.
