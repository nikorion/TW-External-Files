/*\
title: $:/plugins/nikorion/external-files/modules/startup.js
type: application/javascript
module-type: startup

Browser side of External Files:
- checks that the wiki is served by a Node.js server that has the upload
  route (single-file wikis and old servers: nothing changes);
- intercepts dropped or imported binary files BEFORE they are read into the
  wiki (hook th-importing-file), sends them to the server and imports a small
  tiddler pointing to the written file instead;
- handles the toolbar button that moves the content of an existing binary
  tiddler out to the files folder.

\*/
(function () {
	"use strict";

	exports.name = "nikorion-external-files";
	exports.platforms = ["browser"];
	// $tw.syncer is created by "startup", $tw.rootWidget by "rootwidget"
	exports.after = ["rootwidget"];
	exports.synchronous = true;

	const utils = require("$:/plugins/nikorion/external-files/modules/utils.js");

	const AVAILABLE_TIDDLER = "$:/temp/nikorion/external-files/available",
		NOTIFICATION_FAILED = "$:/plugins/nikorion/external-files/notifications/failed",
		NOTIFICATION_FONT = "$:/plugins/nikorion/external-files/notifications/font",
		NOTIFICATION_DONE = "$:/plugins/nikorion/external-files/notifications/done",
		EXTERNALISE_MESSAGE = "nk-external-files-externalise",
		// Error codes with their own message (language/*/errors.multids)
		KNOWN_ERRORS = ["csrf", "unauthorised", "bad-name", "too-large", "write-failed",
			"upload-interrupted", "server-error", "network", "not-available", "not-loaded",
			"empty", "no-route"];

	let available = false;

	// Base URL of the server, with its path prefix and a final "/", or null if
	// the wiki is not synced with a TiddlyWiki server.
	function getHost() {
		const adaptor = $tw.syncer && $tw.syncer.syncadaptor;
		if (!adaptor || adaptor.name !== "tiddlyweb") {
			return null;
		}
		const host = adaptor.host || (adaptor.getHost && adaptor.getHost());
		if (!host) {
			return null;
		}
		return host.slice(-1) === "/" ? host : host + "/";
	}

	function setAvailable(value) {
		available = value;
		$tw.wiki.addTiddler({title: AVAILABLE_TIDDLER, text: value ? "yes" : "no"});
	}

	function probe() {
		const host = getHost();
		if (!host || typeof fetch !== "function") {
			setAvailable(false);
			return;
		}
		fetch(host + "external-files/status", {credentials: "same-origin", cache: "no-store"})
			.then(function (response) {
				setAvailable(response.ok);
				if (!response.ok) {
					console.log("External Files: the server does not answer on /external-files/status (" +
						response.status + "); restart it to load the plugin. Files stay embedded meanwhile.");
				}
			})
			.catch(function () {
				setAvailable(false);
			});
	}

	function notify(title, variables) {
		if ($tw.notifier) {
			$tw.notifier.display(title, {variables: variables});
		}
	}

	function notifyFailure(fileName, error, fallback) {
		const code = KNOWN_ERRORS.indexOf(error.code) !== -1 ? error.code : "other";
		console.log("External Files: could not write " + fileName + " (" + error.code +
			(error.message ? ": " + error.message : "") + ")");
		notify(NOTIFICATION_FAILED, {
			"nk-file-name": fileName,
			"nk-error-code": code,
			"nk-error-detail": code === "other" ? (error.code + (error.message ? " " + error.message : "")) : "",
			// Size limit in MB, for the "too-large" message
			"nk-max-size": String(parseFloat((utils.getConfig($tw.wiki).maxSize / 1024 / 1024).toFixed(2))),
			"nk-fallback": fallback ? "yes" : "no"
		});
	}

	/*
	Send a Blob or File to the server. callback(error, result): error is
	{code, message}; result is {name, uri, size, status}.
	*/
	function upload(blob, name, callback) {
		const host = getHost();
		if (!host || !available) {
			return callback({code: "not-available", message: ""});
		}
		fetch(host + "external-files/upload?name=" + encodeURIComponent(name), {
			method: "POST",
			credentials: "same-origin",
			cache: "no-store",
			headers: {
				"X-Requested-With": "TiddlyWiki",
				"Content-Type": "application/octet-stream"
			},
			body: blob
		}).then(function (response) {
			return response.text().then(function (text) {
				let json = null;
				try {
					json = JSON.parse(text);
				} catch (_e) {
					json = null;
				}
				if (response.ok && json && json.uri) {
					callback(null, json);
				} else if (json && json.error) {
					callback({code: json.error, message: json.message || ""});
				} else {
					callback({
						code: response.status === 404 ? "no-route" : "http-" + response.status,
						message: response.statusText || ""
					});
				}
			});
		}).catch(function (err) {
			callback({code: "network", message: err && err.message ? err.message : ""});
		});
	}

	/*
	Fields of the stylesheet that makes a font file usable by the wiki. A mere
	pointer to the file (_canonical_uri) would declare no font. Same title and
	tag as the tiddlers of the Font Manager online tool.
	*/
	function fontStylesheet(fileName, uri) {
		const family = fileName.replace(/\.[^.]+$/, "").replace(/_+/g, " ").replace(/[\\/'"{}]+/g, "").trim() || "Untitled font";
		return {
			title: "$:/fonts/" + family,
			type: "text/css",
			tags: "$:/tags/Stylesheet",
			"font-family": family,
			text: "@font-face {\n" +
				"\tfont-family: \"" + family + "\";\n" +
				"\tfont-weight: normal;\n" +
				"\tfont-style: normal;\n" +
				"\tsrc: url(\"" + uri + "\");\n" +
				"}\n"
		};
	}

	/*
	Hook th-importing-file: called for each file dropped or chosen with the
	import button, before it is read. Returning true means "handled": the core
	then waits for info.callback instead of reading the file itself.
	*/
	function onImportingFile(info) {
		// Another hook already handled the file, or passed something else on
		if (!info || info === true || !info.file) {
			return info;
		}
		if (!available || !info.isBinary) {
			return info;
		}
		const config = utils.getConfig($tw.wiki);
		const isFont = /^font\//i.test(info.type);
		if (!utils.typeMatches(info.type, config.types)) {
			// Embedded as it is, a font would be of no use: say where to convert it
			if (isFont) {
				notify(NOTIFICATION_FONT, {"nk-file-name": info.file.name || ""});
			}
			return info;
		}
		// The size threshold does not apply to fonts, for the same reason
		if (!isFont && info.file.size < config.minSize) {
			return info;
		}
		const name = utils.sanitiseFileName(utils.ensureExtension(info.file.name || "file", info.type));
		if (!name) {
			return info;
		}
		upload(info.file, name, function (error, result) {
			if (error) {
				// Fall back to the normal import: the file is embedded as usual
				notifyFailure(name, error, true);
				$tw.wiki.readFileContent(info.file, info.type, info.isBinary, undefined, info.callback);
				return;
			}
			info.callback([isFont ? fontStylesheet(info.file.name || result.name, result.uri) : {
				title: result.name,
				type: info.type,
				_canonical_uri: result.uri
			}]);
		});
		return true;
	}

	function base64ToBlob(text, type) {
		const binary = atob(text.replace(/\s+/g, "")),
			bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i);
		}
		return new Blob([bytes], {type: type});
	}

	/*
	Toolbar button: write the content of an existing binary tiddler to the
	files folder, then keep the tiddler (same title, same fields) without its
	text, pointing to the file. Links and transclusions keep working.
	*/
	function externalise(title) {
		const tiddler = title && $tw.wiki.getTiddler(title);
		if (!tiddler || tiddler.fields._canonical_uri) {
			return;
		}
		const type = tiddler.fields.type,
			info = $tw.config.contentTypeInfo[type];
		if (!info || info.encoding !== "base64") {
			return;
		}
		const name = utils.sanitiseFileName(utils.ensureExtension(title, type)) || "file";
		if (tiddler.hasField("_is_skinny")) {
			// Lazy-loaded wiki: the content has not reached the browser yet
			return notifyFailure(name, {code: "not-loaded"}, false);
		}
		if (!tiddler.fields.text) {
			return notifyFailure(name, {code: "empty"}, false);
		}
		let blob;
		try {
			blob = base64ToBlob(tiddler.fields.text, type);
		} catch (e) {
			return notifyFailure(name, {code: "other", message: e.message}, false);
		}
		upload(blob, name, function (error, result) {
			if (error) {
				return notifyFailure(name, error, false);
			}
			// Re-read the tiddler: it may have changed during the upload
			const current = $tw.wiki.getTiddler(title) || tiddler,
				fields = {};
			$tw.utils.each(current.fields, function (value, field) {
				if (field !== "text") {
					fields[field] = value;
				}
			});
			fields._canonical_uri = result.uri;
			$tw.wiki.addTiddler(new $tw.Tiddler(fields, $tw.wiki.getModificationFields()));
			notify(NOTIFICATION_DONE, {
				"nk-file-name": result.name,
				"nk-file-status": result.status
			});
		});
	}

	exports.startup = function () {
		probe();
		$tw.hooks.addHook("th-importing-file", onImportingFile);
		$tw.rootWidget.addEventListener(EXTERNALISE_MESSAGE, function (event) {
			externalise(event.param || (event.tiddlerTitle));
			return false;
		});
	};
})();
