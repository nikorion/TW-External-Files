/*\
title: $:/plugins/nikorion/external-files/modules/utils.js
type: application/javascript
module-type: library

Shared helpers for External Files: settings and file-name rules, used both by
the server route and by the browser side, so that both agree.

\*/
(function () {
	"use strict";

	const CONFIG_PREFIX = "$:/config/nikorion/external-files/";

	// Fallbacks used only if the shadow defaults (default-config.multids) are
	// missing or unreadable.
	const FALLBACK = {
		"min-size": 32,
		"max-size": 100,
		"types": "image/ audio/ video/ font/woff font/woff2 application/",
		"collision": "rename"
	};

	// Names Windows refuses for a file, whatever the extension (CON.txt is as
	// reserved as CON).
	const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;

	// Longest name kept, in characters; leaves room for a "-NN" suffix and the
	// path of the files folder under the usual Windows limits.
	const MAX_NAME_LENGTH = 180;

	function getConfigText(wiki, key) {
		const text = wiki.getTiddlerText(CONFIG_PREFIX + key);
		return (text === undefined || text === null) ? String(FALLBACK[key]) : text.trim();
	}

	function getNumber(wiki, key) {
		const value = parseFloat(getConfigText(wiki, key));
		return (isNaN(value) || value < 0) ? FALLBACK[key] : value;
	}

	/*
	Read the settings from the wiki (real tiddler, else shadow default).
	Sizes are returned in bytes; 0 means "no limit" for maxSize.
	*/
	exports.getConfig = function (wiki) {
		const collision = getConfigText(wiki, "collision");
		return {
			minSize: Math.round(getNumber(wiki, "min-size") * 1024),
			maxSize: Math.round(getNumber(wiki, "max-size") * 1024 * 1024),
			types: $tw.utils.parseStringArray(getConfigText(wiki, "types")) || [],
			collision: collision === "overwrite" ? "overwrite" : "rename"
		};
	};

	/*
	Does a MIME type match the configured list? An entry ending with "/"
	matches a whole family ("image/"), any other entry an exact type.
	*/
	exports.typeMatches = function (type, types) {
		if (!type) {
			return false;
		}
		type = type.toLowerCase();
		return types.some(function (entry) {
			entry = entry.toLowerCase();
			return entry.slice(-1) === "/" ? type.indexOf(entry) === 0 : type === entry;
		});
	};

	/*
	Turn any proposed name (file name, tiddler title) into a safe file name for
	the files folder, or return null if nothing usable is left.
	- Path separators and characters Windows forbids become "_": the name can
	  never climb out of the folder or create a sub-folder.
	- Control characters are dropped; leading dots (hidden files, "..") and
	  trailing dots or spaces (silently stripped by Windows) are removed.
	- Windows reserved device names (CON, NUL, COM1…) get a "_" prefix.
	- Unicode is normalised to NFC, so "é" typed on macOS and on Windows gives
	  the same file.
	*/
	exports.sanitiseFileName = function (name) {
		if (typeof name !== "string") {
			return null;
		}
		let result = name.normalize("NFC")
			.replace(/\p{Cc}/gu, "")
			.replace(/[\\/:*?"<>|]/g, "_")
			.replace(/^[\s.]+/, "")
			.replace(/[\s.]+$/, "");
		if (!result) {
			return null;
		}
		let dot = result.lastIndexOf("."),
			base = dot > 0 ? result.slice(0, dot) : result,
			ext = dot > 0 ? result.slice(dot) : "";
		if (WINDOWS_RESERVED.test(base.split(".")[0])) {
			base = "_" + base;
		}
		if (ext.length > 20) {
			// Not a real extension: keep it as part of the name
			base = base + ext;
			ext = "";
		}
		if (base.length + ext.length > MAX_NAME_LENGTH) {
			base = base.slice(0, MAX_NAME_LENGTH - ext.length).replace(/[\s.]+$/, "") || "file";
		}
		return base + ext;
	};

	/*
	Add the extension of a MIME type to a name without a known extension, so
	the server serves the file with the right type ("Photo" of type image/png →
	"Photo.png").
	*/
	exports.ensureExtension = function (name, type) {
		const info = $tw.config.contentTypeInfo[type];
		if (!info || !info.extension) {
			return name;
		}
		const dot = name.lastIndexOf("."),
			ext = dot > 0 ? name.slice(dot).toLowerCase() : "",
			known = $tw.utils.getFileExtensionInfo(ext);
		// Any known extension is kept as is (.jpeg for image/jpeg, say)
		return (ext && known) ? name : name + info.extension;
	};

	/*
	Relative URI of a file of the files folder, each character that matters in a
	URL encoded ("my photo.png" → "files/my%20photo.png"). Relative, never
	"/files/…": it works on Node.js and in a single-file wiki saved next to its
	files folder.
	*/
	exports.makeUri = function (fileName) {
		return "files/" + encodeURIComponent(fileName);
	};

	exports.CONFIG_PREFIX = CONFIG_PREFIX;
})();
