/*\
title: $:/plugins/nikorion/external-files/modules/commands/export.js
type: application/javascript
module-type: command

--external-files-export [<output>] [embed|separate] [<template>] [<name> <value>]…

Writes the wiki as one HTML file. "embed" (default): the files of the files
folder go inside it. "separate": they stay out, and the folder is copied next to
the HTML file. The other parameters are those of the core command --render.

The wiki is not changed, in memory or on disk: the template is rendered through
a view of the wiki that only differs by what getTiddler answers. Changing the
real store would make the syncer write the embedded files into the tiddlers
folder.

\*/
(function () {
	"use strict";

	exports.info = {
		name: "external-files-export",
		synchronous: true
	};

	const Command = function (params, commander) {
		this.params = params;
		this.commander = commander;
	};

	Command.prototype.execute = function () {
		const fs = require("fs"),
			path = require("path"),
			nodeFiles = require("$:/plugins/nikorion/external-files/modules/node-files.js"),
			wiki = this.commander.wiki,
			say = function (key, values) {
				console.log(nodeFiles.message(wiki, key, values));
			};
		if (!$tw.boot.wikiPath) {
			return nodeFiles.message(wiki, "NoWiki");
		}
		const output = path.resolve(this.commander.outputPath, this.params[0] || "index.html"),
			mode = this.params[1] || "embed",
			template = this.params[2] || (wiki.getTiddler("$:/plugins/tiddlywiki/tiddlyweb/save/offline") ?
				"$:/plugins/tiddlywiki/tiddlyweb/save/offline" : "$:/core/save/all"),
			variables = {},
			filesDir = nodeFiles.filesFolder($tw.boot.wikiPath);
		if (mode !== "embed" && mode !== "separate") {
			return nodeFiles.message(wiki, "Export/BadMode", {mode: mode});
		}
		if (!wiki.getTiddler(template)) {
			return nodeFiles.message(wiki, "Export/BadTemplate", {template: template});
		}
		for (let i = 3; i + 1 < this.params.length; i += 2) {
			variables[this.params[i]] = this.params[i + 1];
		}

		const missing = new Set(),
			embeddedFiles = new Set(),
			changed = new Map();

		// New address of a file met in a tiddler: its content, or a relative link
		function address(file, uri) {
			if (!nodeFiles.isFile(file)) {
				missing.add(uri);
				return null;
			}
			if (mode === "separate") {
				return uri.replace(/^\.?\//, "");
			}
			embeddedFiles.add(file);
			return nodeFiles.dataUri(file);
		}

		function convert(tiddler) {
			const uri = tiddler.fields._canonical_uri,
				file = nodeFiles.localPath(uri, filesDir);
			if (file) {
				if (!nodeFiles.isFile(file)) {
					missing.add(uri);
					return tiddler;
				}
				if (mode === "separate") {
					return new $tw.Tiddler(tiddler, {_canonical_uri: uri.replace(/^\.?\//, "")});
				}
				embeddedFiles.add(file);
				const type = tiddler.fields.type || nodeFiles.mimeType(file);
				return new $tw.Tiddler(tiddler, {
					type: type,
					text: nodeFiles.readAsText(file, type),
					_canonical_uri: undefined
				});
			}
			if (tiddler.hasTag("$:/tags/Stylesheet") && tiddler.fields.text) {
				const text = nodeFiles.mapStylesheetUrls(tiddler.fields.text, filesDir, address);
				return text === tiddler.fields.text ? tiddler : new $tw.Tiddler(tiddler, {text: text});
			}
			return tiddler;
		}

		wiki.each(function (tiddler, title) {
			const converted = convert(tiddler);
			if (converted !== tiddler) {
				changed.set(title, converted);
			}
		});
		const view = Object.create(wiki);
		view.getTiddler = function (title) {
			return changed.get(title) || wiki.getTiddler(title);
		};
		const html = view.renderTiddler("text/plain", template, {variables: variables});
		$tw.utils.createFileDirectories(output);
		fs.writeFileSync(output, html, "utf8");

		if (mode === "separate" && fs.existsSync(filesDir)) {
			const copy = path.join(path.dirname(output), "files");
			if (path.resolve(copy) !== filesDir) {
				fs.cpSync(filesDir, copy, {
					recursive: true,
					filter: function (source) {
						return !/\.part$/.test(source);
					}
				});
			}
		}
		say(mode === "embed" ? "Export/Embedded" : "Export/Separate", {
			output: output,
			size: nodeFiles.megabytes(fs.statSync(output).size),
			count: embeddedFiles.size
		});
		if (mode === "embed") {
			const others = leftOver(view, filesDir, nodeFiles);
			if (others.length > 0) {
				say("Export/LeftOver", {count: others.length, titles: others.join("\n  ")});
			}
		}
		if (missing.size > 0) {
			say("Export/Missing", {count: missing.size, titles: Array.from(missing).join("\n  ")});
			process.exitCode = 1;
		}
		return null;
	};

	/*
	Tiddlers that still name a file of the files folder, in their text or in a
	field: [img[files/a.png]], src="files/a.png"… Only links to files that do
	exist count, so that a page that merely explains the folder is left alone.
	*/
	function leftOver(view, filesDir, nodeFiles) {
		const titles = [];
		view.each(function (original, title) {
			const tiddler = view.getTiddler(title);
			if (tiddler.fields["plugin-type"] || /^data:/.test(tiddler.fields._canonical_uri || "")) {
				return;
			}
			const info = $tw.config.contentTypeInfo[tiddler.fields.type];
			const found = Object.keys(tiddler.fields).some(function (field) {
				if (field === "text" && info && info.encoding === "base64") {
					return false;
				}
				const links = tiddler.getFieldString(field).match(/(?:\.?\/)?\bfiles\/[^\n"'<>|\]]+?\.[A-Za-z0-9]{2,5}(?!\.?\w)/g) || [];
				return links.some(function (link) {
					const file = nodeFiles.localPath(link, filesDir);
					return file && nodeFiles.isFile(file);
				});
			});
			if (found) {
				titles.push(title);
			}
		});
		return titles;
	}

	exports.Command = Command;
})();
