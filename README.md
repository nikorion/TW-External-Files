# TW-External-Files

**English** · [Français](README.fr.md)

![Status](https://img.shields.io/badge/status-experimental-orange)
![TiddlyWiki](https://img.shields.io/badge/TiddlyWiki-%E2%89%A55.3.0-blue)

Source of the [TiddlyWiki](https://tiddlywiki.com) plugin `$:/plugins/nikorion/external-files` (External Files). On a wiki served by Node.js, a binary file that is dropped or imported (image, PDF, font…) is written to the `files` folder of the wiki, and the wiki only keeps a small tiddler that points to it (`_canonical_uri`). The page sent to the browser no longer carries every file encoded in base64.

This README is for whoever wants to change the plugin. How to use it is in the plugin's own readme (`src/external-files/language/<lang>/readme.tid`).

## Installation

Not published yet: no GitHub repository, demo or entry in the nikorion plugin library so far.

For a local wiki: build the plugin (`pnpm build`, below), drag `dist/TW-External-Files-Plugin.json` onto the wiki, save, then **restart the Node.js server**. The upload route only exists on the server once the plugin is loaded there. Declared for TiddlyWiki ≥ 5.3.0; only 5.4.1 has been tested.

## Getting started

```bash
pnpm install
pnpm dev      # dev wiki with hot reload; the URL (random free port) is printed on start
pnpm lint     # ESLint on src/external-files/modules/
pnpm build    # dist/TW-External-Files-Plugin.json and the demo in docs/
```

`pnpm build` needs the `nikorion/external-files` symlink in `TIDDLYWIKI_PLUGIN_PATH` (`pnpm dev` does without). The dev wiki writes its files to `wiki/files/`, which git ignores. Its Playground shows whether the server runs the plugin, the current settings, the tiddlers that point to a file and the binary tiddlers still embedded.

The published demo is a single-file wiki: the plugin is installed there but stays inactive, as on any wiki not served by Node.js.

## Source layout

| Path (under `src/external-files/`) | Role |
|---|---|
| `modules/routes/upload.js` | server route `POST /external-files/upload` |
| `modules/routes/status.js` | server route `GET /external-files/status` |
| `modules/startup.js` | browser side: import hook, toolbar button |
| `modules/utils.js` | settings and file-name rules, shared by both sides |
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

**Settings.** The four `$:/config/nikorion/external-files/…` tiddlers are read both by the browser and by the server, from the server's own copy of the wiki: one source for the threshold, the limit, the types and the collision rule.

## Tests

Done by hand on 2026-12-03 with TiddlyWiki 5.4.1, Node.js 26 and Firefox, on the dev wiki (`pnpm dev`):

- route: answer to `GET status`; refusal without `X-Requested-With` (403); name with spaces and accents written and read back through `/files/`; same name and same content reused; same name and other content renamed `-2`; `../../evil.png`, `..\evil.png`, `CON.png`, `a<b>|c?.png` cleaned up, nothing written outside `files/`; empty or missing name refused (400);
- size limit: refusal (413) announced by `Content-Length` and while streaming without it; client cut off halfway; no `.part` file left, server still answering;
- browser, by drag and drop and with the import button: file above the threshold written out and displayed from `files/`, file below kept embedded; file too large: notification, then normal import; name collision; button on an embedded tiddler, with a title without extension (`logo` → `files/logo.png`) and with an identical file already there;
- `wiki/tiddlers/` after these operations: only `.tid` files, no `.png` nor `.meta`;
- single-file demo opened from disk: plugin inactive, normal import, a `files/…` link displays the file placed next to the HTML.

## Prior art

Saq Imtiaz's ImportToExternalFile plugin (2021) had the same idea, through an upload route and the `th-importing-tiddler` hook. Its repository states no licence, so none of its code is used here: this plugin is written from scratch. It reads the file before it enters the wiki, sends raw bytes instead of base64 in JSON, never throws in the server, and builds relative URIs with `/` on every system.

## License

MIT — see `LICENSE`.
