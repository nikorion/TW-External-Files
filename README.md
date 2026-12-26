# TW-External-Files

**English** · [Français](README.fr.md)

![Status](https://img.shields.io/badge/status-experimental-orange)
![TiddlyWiki](https://img.shields.io/badge/TiddlyWiki-%E2%89%A55.3.0-blue)

Source of the [TiddlyWiki](https://tiddlywiki.com) plugin `$:/plugins/nikorion/external-files` (External Files). On a wiki served by Node.js, a binary file that is dropped or imported (image, PDF, sound…) is written to the `files` folder of the wiki, and the wiki only keeps a small tiddler that points to it (`_canonical_uri`). The page sent to the browser no longer carries every file encoded in base64.

This README is for whoever wants to change the plugin. How to use it is in the plugin's own readme (`src/external-files/language/<lang>/readme.tid`).

## Installation

**Live demo**: [nikorion.github.io/TW-External-Files](https://nikorion.github.io/TW-External-Files/), to read the documentation and see the settings. The demo is a single-file wiki, where the plugin stays inactive.

**From the nikorion plugin library** (TiddlyWiki then offers each new version as an update):

1. On [nikorion.github.io/TW-Plugin-Library](https://nikorion.github.io/TW-Plugin-Library/), drag the **nikorion plugin library** button onto your wiki (once per wiki).
2. Open *Control Panel → Plugins → Get more plugins → Open plugin library*, choose the nikorion tab and install **External Files**.

**By hand**: download [`TW-External-Files-Plugin.json`](https://nikorion.github.io/TW-External-Files/TW-External-Files-Plugin.json) and drag it onto your wiki.

In both cases, save, then **restart the Node.js server**: the upload route and the commands only exist once the server has loaded the plugin. Declared for TiddlyWiki 5.3.0 or later; only 5.4.1 has been tested.

## Getting started

```bash
pnpm install
pnpm dev      # dev wiki with hot reload; the URL (random free port) is printed on start
pnpm lint     # ESLint on src/external-files/modules/
pnpm build    # dist/TW-External-Files-Plugin.json and the demo in docs/
```

`pnpm build` needs the `nikorion/external-files` symlink in `TIDDLYWIKI_PLUGIN_PATH` (`pnpm dev` does without). The dev wiki writes its files to `wiki/files/`, which git ignores. Its Demo page shows whether the server runs the plugin, the current settings, the tiddlers that point to a file and the binary tiddlers still embedded.

The published demo is a single-file wiki: the plugin is installed there but stays inactive, as on any wiki not served by Node.js.

## Source layout

| Path (under `src/external-files/`) | Role |
|---|---|
| `modules/routes/upload.js` | server route `POST /external-files/upload` |
| `modules/routes/status.js` | server route `GET /external-files/status` |
| `modules/startup.js` | browser side: import hook, toolbar button |
| `modules/utils.js` | settings and file-name rules, shared by both sides |
| `modules/commands/` | commands `--external-files-out`, `--external-files-in`, `--external-files-export` |
| `modules/move.js` | what the first two commands share: options, safe rewriting of a tiddler file |
| `modules/node-files.js` | the `files` folder on disk, shared by the route and the commands |
| `modules/server-mark.js` | notes that a server is running for the wiki |
| `buttons/externalise.tid` | the toolbar button |
| `notifications/` | failure and success notifications |
| `settings.tid`, `default-config.multids` | settings tab and default values |
| `language/` | strings (`lingo.tid`), readme, history and licence per language |

## How it works

**Browser side.** At load, `startup.js` checks that the wiki is synced with a TiddlyWiki server (`tiddlyweb` sync adaptor) and that this server answers `GET external-files/status`. Without both, nothing changes: single-file wiki, or server started before the plugin was installed. Then the `th-importing-file` hook handles each dropped or imported file *before* the core reads it into the wiki. A binary file of a configured type and above the size threshold is sent with `fetch` as the raw request body. On success, the hook hands the import dialog a tiddler with `title`, `type` and `_canonical_uri`, and no text. On failure, a notification gives the reason and the file goes through the normal import.

**Server side.** The route reads the request as a stream (`bodyFormat: "stream"`): no base64, no JSON, no size limit other than the setting. It requires `X-Requested-With: TiddlyWiki` and the `writers` authorisation, like any write to the wiki. The body goes to a temporary `files/.external-files-<random>.part` file while being hashed (SHA-256), and is renamed only once complete: an interrupted or refused upload leaves nothing behind. Every error becomes a JSON answer (`{error, message}`); nothing is thrown, so the server never stops on a bad request.

**File names.** `utils.sanitiseFileName` keeps the name readable: NFC normalisation, control characters removed, `/ \ : * ? " < > |` replaced by `_`, leading dots and trailing dots or spaces removed, Windows device names (`CON`, `NUL`, `COM1`…) prefixed with `_`. The name can therefore never leave the `files` folder; the route checks it again with `path.resolve`. The URI is built with `encodeURIComponent` and is always relative (`files/my%20photo.png`): it works on Node.js and in a single-file wiki saved next to its `files` folder. An absolute `/files/…` would break the single-file case.

**Collisions.** Same name and same content: the existing file is reused (`status: "reused"`). Same name, other content: `photo-2.png`, `photo-3.png`… (setting `rename`, by default) or the file is replaced (setting `overwrite`).

**Toolbar button.** Shown on a real binary tiddler that still holds its text, when the server runs the plugin. It decodes the base64 text into a `Blob`, sends it through the same route, then saves the tiddler without its text and with `_canonical_uri`. The title and the other fields stay, so links and transclusions keep working. The filesystem adaptor saves a tiddler with `_canonical_uri` as a `.tid` file and removes the old `.png` and `.meta` files.

**Commands out and in.** They rewrite the tiddler files on disk directly and leave the wiki in memory alone, so the syncer has nothing to save behind them. Each tiddler is handled on its own: the new file is written and compared (SHA-256 or byte for byte), and only then is the old one removed. The path comes from `$tw.utils.generateTiddlerFileInfo`, as when TiddlyWiki saves. A tiddler whose file holds several tiddlers, or lies outside the wiki folder, is left alone and reported. A running server would keep the old tiddlers in memory: at start, it leaves its process number in a file of the temporary folder, and the two commands refuse to run while that process exists (`force` skips the check).

**Command export.** The template is rendered through an object that inherits from the wiki and only overrides `getTiddler`, which returns the tiddlers with their files embedded. Changing the real store instead would make the filesystem adaptor write those files into the `tiddlers` folder. Without a template, it uses the one of the usual `--build index` (`$:/plugins/tiddlywiki/tiddlyweb/save/offline`, else `$:/core/save/all`).

**Settings.** The four `$:/config/nikorion/external-files/…` tiddlers are read both by the browser and by the server, from the server's own copy of the wiki: one source for the threshold, the limit, the types and the collision rule.

## Tests

Done by hand on 2026-12-03 with TiddlyWiki 5.4.1, Node.js 26 and Firefox, on the dev wiki (`pnpm dev`):

- route: answer to `GET status`; refusal without `X-Requested-With` (403); name with spaces and accents written and read back through `/files/`; same name and same content reused; same name and other content renamed `-2`; `../../evil.png`, `..\evil.png`, `CON.png`, `a<b>|c?.png` cleaned up, nothing written outside `files/`; empty or missing name refused (400);
- size limit: refusal (413) announced by `Content-Length` and while streaming without it; client cut off halfway; no `.part` file left, server still answering;
- browser, by drag and drop and with the import button: file above the threshold written out and displayed from `files/`, file below kept embedded; file too large: notification, then normal import; name collision; button on an embedded tiddler, with a title without extension (`logo` → `files/logo.png`) and with an identical file already there;
- `wiki/tiddlers/` after these operations: only `.tid` files, no `.png` nor `.meta`;
- single-file demo opened from disk: plugin inactive, normal import, a `files/…` link displays the file placed next to the HTML.

Commands, on 2026-12-26, with TiddlyWiki 5.4.1 and Node.js 26, on copies of two real wikis (one with 3,835 tiddlers, 304 files moved, 74 MiB):

- each file moved out is identical to the original (SHA-256); after `--external-files-in`, the `tiddlers` folder is back to its first state, byte for byte;
- the exports made before and after the move hold the same tiddlers, field by field, apart from the list of file paths that TiddlyWiki generates;
- page sent by the server: 128 MiB before, 29 MiB after, and every link answers;
- same names, accents, missing file, several tiddlers in one JSON file, server running; both exports opened from disk in Chrome and Firefox, images and WOFF2 font displayed.

## Prior art

Saq Imtiaz's ImportToExternalFile plugin (2021) had the same idea, through an upload route and the `th-importing-tiddler` hook. Its repository states no licence, so none of its code is used here: this plugin is written from scratch. It reads the file before it enters the wiki, sends raw bytes instead of base64 in JSON, never throws in the server, and builds relative URIs with `/` on every system.

## License

MIT — see `LICENSE`.
