<div align="center">

<img src="extension/icons/icon128.png" alt="SubSweep logo" width="96" height="96">

# SubSweep

### Unsubscribe from many YouTube channels at once.

See all your subscriptions on one screen, pick the channels you no longer watch,<br>
and confirm once. Everything runs inside your own browser.

[![CI](https://github.com/nuthanm/SubSweep/actions/workflows/ci.yml/badge.svg)](https://github.com/nuthanm/SubSweep/actions/workflows/ci.yml)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](extension/manifest.json)
[![Data: local only](https://img.shields.io/badge/data-local%20only-success)](PRIVACY.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

[**Website**](https://nuthanm.github.io/SubSweep/) ·
[**Install**](#install) ·
[**How it works**](#how-it-works) ·
[**If it stops**](#if-it-stops-halfway) ·
[**Limits**](#know-this-first) ·
[**Privacy**](PRIVACY.md)

<sub>Independent project. Not affiliated with, endorsed by, or sponsored by YouTube or Google.</sub>

</div>

---

![SubSweep dashboard with filters, channel tiles and the removal pile](docs/assets/dashboard.png)

## Why SubSweep?

YouTube usually asks for three clicks to leave one channel: **Subscribed**, **Unsubscribe**, then confirm. SubSweep needs one click to pick a channel, plus three for the whole batch: load, unsubscribe, confirm.

| Channels to drop | Clicks by hand | Clicks with SubSweep |
|---:|---:|---:|
| 20 | 60 | **23** |
| 100 | 300 | **103** |
| 200 | 600 | **203** |

Want everything in a filter gone? **Select all** makes it four or five clicks in total. The run itself takes a few seconds per channel, but you don't have to click through it unless [YouTube makes it pause](#if-it-stops-halfway).

## Features

- **Channel tiles** with pictures and subscriber counts. Search, sort, or filter by channel size.
- **Removal pile.** Click or drag channels in, and put any of them back before you confirm.
- **Review mode.** Go through channels one card at a time: ← removes, → keeps, and Undo takes back the last one.
- **Live progress** with a Stop button.
- **Light and dark**, following your YouTube theme.

### What keeps you safe

- Nothing is unsubscribed until you confirm.
- A CSV with the names and links of the picked channels is saved first.
- If YouTube's confirmation box names a different channel, SubSweep cancels and skips it.
- Three failures in a row pause the run, and the remaining channels stay in your pile.

## Install

Works in Chrome, Edge, Brave and other Chromium browsers.

1. [Download](https://github.com/nuthanm/SubSweep/archive/refs/heads/main.zip) and unzip this repository, or clone it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the **`extension/`** folder.
4. Pin **SubSweep** from the puzzle-piece menu.

### First use

1. Set YouTube's language to English.
2. Click the SubSweep icon. It opens your subscriptions page.
3. Click **Load my channels**.
4. **Pick one channel and unsubscribe from it first.** If that works, carry on in small batches.

> [!IMPORTANT]
> **Long runs may pause partway.** YouTube can stop responding after a number of removals. Wait a few minutes, then click **Try again**. See [If it stops halfway](#if-it-stops-halfway).

![SubSweep start screen](docs/assets/start.png)

Keep the tab visible while it runs, because browsers slow down hidden tabs.

## How it works

SubSweep adds its dashboard on top of `youtube.com/feed/channels`. It scrolls that page to load your list, then uses YouTube's own buttons to unsubscribe.

```mermaid
flowchart LR
  A[Load list] --> B[Pick channels] --> C[Confirm once] --> D[Save CSV]
  D --> E[Open YouTube's menu]
  E --> F{Dialog names<br/>this channel?}
  F -- yes --> G[Unsubscribe] --> H[Wait 2 s] --> E
  F -- no --> I[Cancel and skip] --> H
```

| Review one by one | While it runs |
|---|---|
| ![Review mode](docs/assets/review.png) | ![Progress in the removal pile](docs/assets/progress.png) |

<sub>Screenshots show sample channels on a test page.</sub>

## If it stops halfway

On a long run, YouTube can suddenly stop responding to the unsubscribe button. It is most likely a limit on how many channels you can leave in a short time. YouTube doesn't publish a number, so there is no way to know in advance when it will happen.

![SubSweep paused with the remaining channels still in the pile](docs/assets/paused.png)

- **What SubSweep does:** after three failures in a row it pauses. Channels already removed stay removed, and the rest wait in your pile.
- **What you do:** leave the tab open, wait a few minutes, then click **Try again**. If it pauses again, wait longer. Smaller batches may help.
- **If it never works,** even for one channel, YouTube has probably changed its page. Please open an [issue](https://github.com/nuthanm/SubSweep/issues).

Closing or reloading the tab clears the pile. The CSV saved at the start of the run still lists the channels you picked.

## Know this first

- **YouTube's terms restrict automated access** without permission. SubSweep clicks buttons for you, so using it is your decision. YouTube can also [limit you for a while](#if-it-stops-halfway).
- **English only.** SubSweep finds buttons by their English labels.
- **It can break** when YouTube changes its page. The parts that depend on YouTube are in one place, at the top of [`content.js`](extension/content.js).
- **Subscribing again is manual.** The CSV has the links, but notification settings are not kept.

## Privacy

No server, no accounts, no analytics and no extra browser permissions. SubSweep runs on `www.youtube.com` only and sends your data nowhere. Details are in [PRIVACY.md](PRIVACY.md).

## Development

The extension has no build step and no dependencies. Node.js 22 or later is needed for tests.

```bash
npm test
```

| Command | What it does |
|---|---|
| `npm test` | Loads the extension in headless Chrome or Edge and runs it against a fake subscriptions page. YouTube is never contacted. |
| `npm start` | Serves the website at `localhost:4174` and the fake page at `/feed/channels` |
| `npm run sync` | Copies the moving-tiles code from `extension/` to `docs/` |
| `npm run screenshots` | Retakes the pictures in `docs/assets/` |
| `npm run share` | Redraws the link preview picture |
| `npm run store` | Makes the Chrome Web Store pictures and upload package (needs Python with Pillow) |

```
SubSweep/
├── extension/   the extension (load this folder)
├── docs/        the website (GitHub Pages)
├── tests/       tests and the fake subscriptions page
├── store/       Chrome Web Store pictures and publishing guide
└── scripts/     icons, screenshots, sync
```

## Contributing

Issues and pull requests are welcome. If SubSweep stops working, open an [issue](https://github.com/nuthanm/SubSweep/issues) with the message shown under the channel name. Run `npm test` before opening a pull request.

## License

[MIT](LICENSE)

<sub>YouTube and Google are trademarks of Google LLC.</sub>
