/*\
title: $:/plugins/nikorion/external-files/modules/commands/in.js
type: application/javascript
module-type: command

--external-files-in [dry-run] [force] [<filter>]

The way back: embeds again the files of the files folder that tiddlers link to.
The default filter also takes the font stylesheets written by the plugin. The
files folder itself is left as it is: something else may use its files.

\*/
(function () {
	"use strict";

	exports.info = {
		name: "external-files-in",
		synchronous: true
	};

	const Command = function (params, commander) {
		this.params = params;
		this.commander = commander;
	};

	Command.prototype.execute = function () {
		const fs = require("fs"),
			nodeFiles = require("$:/plugins/nikorion/external-files/modules/node-files.js"),
			move = require("$:/plugins/nikorion/external-files/modules/move.js"),
			wiki = this.commander.wiki,
			options = move.prepare(this.params, this.commander);
		if (options.error) {
			return options.error;
		}
		if (options.filter === "[!is[system]]") {
			options.titles = wiki.filterTiddlers("[!is[system]] [prefix[$:/fonts/]]");
		}
		const ownFile = move.ownFiles(),
			result = {count: 0, size: 0, skipped: [], failed: []};

		// Fields of the embedded tiddler and size of the files read, or null
		function embed(tiddler) {
			const fields = Object.assign({}, tiddler.fields),
				source = nodeFiles.localPath(fields._canonical_uri, options.filesDir);
			if (source) {
				fields.type = fields.type || nodeFiles.mimeType(source);
				fields.text = nodeFiles.readAsText(source, fields.type);
				delete fields._canonical_uri;
				return {fields: fields, size: fs.statSync(source).size, body: fs.readFileSync(source)};
			}
			if (fields.type === "text/css" && fields.title.indexOf("$:/fonts/") === 0) {
				let size = 0;
				fields.text = nodeFiles.mapStylesheetUrls(fields.text || "", options.filesDir, function (file) {
					size += fs.statSync(file).size;
					return nodeFiles.dataUri(file);
				});
				return size > 0 ? {fields: fields, size: size} : null;
			}
			return null;
		}

		options.titles.forEach(function (title) {
			const tiddler = wiki.tiddlerExists(title) && wiki.getTiddler(title);
			if (!tiddler) {
				return;
			}
			try {
				const embedded = embed(tiddler);
				if (!embedded) {
					return;
				}
				const oldInfo = ownFile(title);
				if (!oldInfo) {
					result.skipped.push(title);
					return;
				}
				if (options.dryRun) {
					console.log("  " + title + " (" + nodeFiles.megabytes(embedded.size) + ")");
				} else {
					move.rewrite(wiki, new $tw.Tiddler(embedded.fields), oldInfo, embedded.body);
				}
				result.count++;
				result.size += embedded.size;
			} catch (e) {
				result.failed.push(title + ": " + e.message);
			}
		});
		move.report(wiki, options.dryRun ? "In/DryRun" : "In/Done", result);
		return null;
	};

	exports.Command = Command;
})();
