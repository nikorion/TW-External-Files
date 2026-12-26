/*\
title: $:/plugins/nikorion/external-files/modules/node-files.js
type: application/javascript
module-type: library

Node.js side only: the files folder on disk, shared by the upload route and by
the three commands.

\*/
(function () {
	"use strict";

	const fs = require("fs"),
		path = require("path"),
		os = require("os"),
		crypto = require("crypto");

	const LANGUAGE_PREFIX = "$:/plugins/nikorion/external-files/language/";

	exports.filesFolder = function (wikiPath) {
		return path.resolve(wikiPath, "files");
	};

	exports.hashFile = function (filePath) {
		const hash = crypto.createHash("sha256"),
			buffer = Buffer.alloc(1024 * 1024),
			fd = fs.openSync(filePath, "r");
		try {
			let read;
			while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
				hash.update(buffer.subarray(0, read));
			}
		} finally {
			fs.closeSync(fd);
		}
		return hash.digest("hex");
	};

	/*
	Name under which a content can be stored without touching another file:
	{name, status}. status "reused": the very same content is already there, under
	that name. taken (optional): extra names to avoid, in lower case.
	*/
	exports.freeName = function (filesDir, name, size, digest, taken) {
		const dot = name.lastIndexOf("."),
			base = dot > 0 ? name.slice(0, dot) : name,
			ext = dot > 0 ? name.slice(dot) : "";
		let candidate = name;
		for (let n = 2; n <= 1000; n++) {
			const target = path.join(filesDir, candidate);
			if (fs.existsSync(target)) {
				if (fs.statSync(target).size === size && exports.hashFile(target) === digest) {
					return {name: candidate, status: "reused"};
				}
			} else if (!taken || !taken.has(candidate.toLowerCase())) {
				return {name: candidate, status: "created"};
			}
			candidate = base + "-" + n + ext;
		}
		throw new Error("too many files named " + name);
	};

	/*
	Path on disk of a link to the files folder ("files/a.png", "/files/a.png",
	"./files/a.png"), or null for any other link. The file may not exist.
	*/
	exports.localPath = function (uri, filesDir) {
		const match = /^(?:\.?\/)?files\/([^?#]+)/.exec(uri || "");
		if (!match) {
			return null;
		}
		const target = path.resolve(filesDir, $tw.utils.decodeURIComponentSafe(match[1]));
		return target.indexOf(filesDir + path.sep) === 0 ? target : null;
	};

	function mimeType(filePath) {
		const info = $tw.utils.getFileExtensionInfo(path.extname(filePath).toLowerCase());
		return (info && info.type) || "application/octet-stream";
	}

	exports.mimeType = mimeType;

	exports.isFile = function (filePath) {
		try {
			return fs.statSync(filePath).isFile();
		} catch (_e) {
			return false;
		}
	};

	/*
	Replace each url(files/…) of a stylesheet. replace(filePath, uri) returns the
	new address, or null to leave that one alone.
	*/
	exports.mapStylesheetUrls = function (text, filesDir, replace) {
		return text.replace(/url\(\s*(["']?)((?:\.?\/)?files\/[^"')\s]+)\1\s*\)/g, function (whole, _quote, uri) {
			const target = exports.localPath(uri, filesDir),
				result = target && replace(target, uri);
			return result ? "url(\"" + result + "\")" : whole;
		});
	};

	exports.dataUri = function (filePath) {
		return "data:" + mimeType(filePath) + ";base64," + fs.readFileSync(filePath).toString("base64");
	};

	// Content of a file as the text of a tiddler of that type
	exports.readAsText = function (filePath, type) {
		const info = $tw.config.contentTypeInfo[type];
		return fs.readFileSync(filePath, info && info.encoding === "base64" ? "base64" : "utf8");
	};

	/*
	A message in the language of the wiki, else in English; $name$ markers are
	replaced with the values given.
	*/
	exports.message = function (wiki, key, values) {
		const language = wiki.getTiddler(wiki.getTiddlerText("$:/language", "")),
			name = language ? language.fields.name : "en-GB";
		let text = wiki.getTiddlerText(LANGUAGE_PREFIX + name + "/Commands/" + key) ||
			wiki.getTiddlerText(LANGUAGE_PREFIX + "en-GB/Commands/" + key) || key;
		// A value of a .multids file holds on one line: \n stands for a line break
		text = text.split("\\n").join("\n");
		$tw.utils.each(values, function (value, marker) {
			text = text.split("$" + marker + "$").join(String(value));
		});
		return text;
	};

	exports.megabytes = function (bytes) {
		return (bytes / 1024 / 1024).toFixed(1);
	};

	/*
	Where a running server leaves its process number, so that a command that
	rewrites the wiki on disk can refuse to work behind its back. In the temporary
	folder: nothing is added to the wiki.
	*/
	function serverMark(wikiPath) {
		const id = crypto.createHash("sha256").update(path.resolve(wikiPath).toLowerCase()).digest("hex").slice(0, 16);
		return path.join(os.tmpdir(), "tiddlywiki-external-files-" + id + ".pid");
	}

	exports.markServer = function (wikiPath) {
		const mark = serverMark(wikiPath);
		fs.writeFileSync(mark, String(process.pid));
		process.on("exit", function () {
			try {
				if (fs.readFileSync(mark, "utf8") === String(process.pid)) {
					fs.unlinkSync(mark);
				}
			} catch (_e) {
				// Already gone is fine
			}
		});
	};

	// Process number of the server of this wiki, or 0 if none is running
	exports.runningServer = function (wikiPath) {
		try {
			const pid = parseInt(fs.readFileSync(serverMark(wikiPath), "utf8"), 10);
			if (!pid || pid === process.pid) {
				return 0;
			}
			process.kill(pid, 0);
			return pid;
		} catch (e) {
			// EPERM: the process exists, under another account
			return e.code === "EPERM" ? -1 : 0;
		}
	};
})();
