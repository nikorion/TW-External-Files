/*\
title: $:/plugins/nikorion/external-files/modules/commands/out.js
type: application/javascript
module-type: command

--external-files-out [dry-run] [force] [<filter>]

Moves the content of the embedded binary tiddlers to the files folder, with the
settings of the plugin (types, minimum size). Titles and fields do not change,
dates included. Fonts are left out: a mere link would declare no font.

\*/
(function () {
	"use strict";

	exports.info = {
		name: "external-files-out",
		synchronous: true
	};

	const Command = function (params, commander) {
		this.params = params;
		this.commander = commander;
	};

	Command.prototype.execute = function () {
		const fs = require("fs"),
			path = require("path"),
			crypto = require("crypto"),
			utils = require("$:/plugins/nikorion/external-files/modules/utils.js"),
			nodeFiles = require("$:/plugins/nikorion/external-files/modules/node-files.js"),
			move = require("$:/plugins/nikorion/external-files/modules/move.js"),
			wiki = this.commander.wiki,
			options = move.prepare(this.params, this.commander);
		if (options.error) {
			return options.error;
		}
		const config = utils.getConfig(wiki),
			ownFile = move.ownFiles(),
			// Names given during a dry run, where nothing is on disk yet
			taken = new Set(),
			result = {count: 0, size: 0, skipped: [], failed: []};
		options.titles.forEach(function (title) {
			const tiddler = wiki.getTiddler(title),
				type = tiddler && wiki.tiddlerExists(title) ? tiddler.fields.type : "",
				typeInfo = $tw.config.contentTypeInfo[type];
			if (!typeInfo || typeInfo.encoding !== "base64" || /^font\//i.test(type) || !tiddler.fields.text ||
				tiddler.fields._canonical_uri || !utils.typeMatches(type, config.types)) {
				return;
			}
			const oldInfo = ownFile(title);
			if (!oldInfo) {
				result.skipped.push(title);
				return;
			}
			try {
				const body = oldInfo.hasMetaFile ? fs.readFileSync(oldInfo.filepath) : Buffer.from(tiddler.fields.text, "base64");
				if (body.length < config.minSize) {
					return;
				}
				const wanted = utils.sanitiseFileName(utils.ensureExtension(title, type)) || "file",
					digest = crypto.createHash("sha256").update(body).digest("hex"),
					target = nodeFiles.freeName(options.filesDir, wanted, body.length, digest, taken);
				if (options.dryRun) {
					taken.add(target.name.toLowerCase());
					console.log("  " + title + " → files/" + target.name + " (" + nodeFiles.megabytes(body.length) + ")");
				} else {
					const targetPath = path.join(options.filesDir, target.name);
					if (target.status === "created") {
						fs.mkdirSync(options.filesDir, {recursive: true});
						// "wx": never over an existing file
						fs.writeFileSync(targetPath, body, {flag: "wx"});
					}
					if (nodeFiles.hashFile(targetPath) !== digest) {
						throw new Error("written file differs: " + targetPath);
					}
					const fields = Object.assign({}, tiddler.fields, {_canonical_uri: utils.makeUri(target.name)});
					delete fields.text;
					move.rewrite(wiki, new $tw.Tiddler(fields), oldInfo);
				}
				result.count++;
				result.size += body.length;
			} catch (e) {
				result.failed.push(title + ": " + e.message);
			}
		});
		move.report(wiki, options.dryRun ? "Out/DryRun" : "Out/Done", result);
		return null;
	};

	exports.Command = Command;
})();
