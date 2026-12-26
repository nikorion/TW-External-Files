/*\
title: $:/plugins/nikorion/external-files/modules/move.js
type: application/javascript
module-type: library

What --external-files-out and --external-files-in have in common: both rewrite
tiddler files on disk, one tiddler at a time, and never touch the wiki in
memory. Nothing is therefore left for the syncer to save, and a failure leaves
that tiddler as it was: the old files go only once the new ones are written and
checked.

\*/
(function () {
	"use strict";

	const fs = require("fs"),
		path = require("path"),
		nodeFiles = require("$:/plugins/nikorion/external-files/modules/node-files.js");

	/*
	Read the parameters of a command: the words dry-run and force, in any order,
	and a filter. Returns {error} if the command must not run.
	*/
	exports.prepare = function (params, commander) {
		const wiki = commander.wiki,
			options = {dryRun: false, force: false, filter: "[!is[system]]"};
		params.forEach(function (param) {
			if (param === "dry-run") {
				options.dryRun = true;
			} else if (param === "force") {
				options.force = true;
			} else {
				options.filter = param;
			}
		});
		if (!$tw.boot.wikiPath || !$tw.boot.wikiTiddlersPath) {
			return {error: nodeFiles.message(wiki, "NoWiki")};
		}
		// A server started next would hold the tiddlers as they were before
		if (commander.commandTokens.indexOf("--listen") !== -1 || commander.commandTokens.indexOf("--server") !== -1) {
			return {error: nodeFiles.message(wiki, "NoListen")};
		}
		if (!options.dryRun && !options.force && nodeFiles.runningServer($tw.boot.wikiPath)) {
			return {error: nodeFiles.message(wiki, "ServerRunning")};
		}
		options.titles = wiki.filterTiddlers(options.filter);
		options.filesDir = nodeFiles.filesFolder($tw.boot.wikiPath);
		return options;
	};

	/*
	File of a tiddler, if it can be rewritten safely: inside the tiddlers folder
	of this wiki, and not shared with other tiddlers (a JSON file may hold many).
	*/
	exports.ownFiles = function () {
		const count = Object.create(null),
			root = path.resolve($tw.boot.wikiTiddlersPath) + path.sep;
		$tw.utils.each($tw.boot.files, function (info) {
			count[info.filepath] = (count[info.filepath] || 0) + 1;
		});
		return function (title) {
			const info = $tw.boot.files[title];
			return info && count[info.filepath] === 1 && path.resolve(info.filepath).indexOf(root) === 0 ? info : null;
		};
	};

	function filterLines(wiki, title) {
		return wiki.tiddlerExists(title) ? wiki.getTiddlerText(title, "").split("\n") : undefined;
	}

	/*
	Write a tiddler where TiddlyWiki itself would save it, check the result, then
	remove the files it replaces. body (optional): the exact bytes expected in
	the file next to a .meta file.
	*/
	exports.rewrite = function (wiki, tiddler, oldInfo, body) {
		const info = $tw.utils.generateTiddlerFileInfo(tiddler, {
				directory: $tw.boot.wikiTiddlersPath,
				pathFilters: filterLines(wiki, "$:/config/FileSystemPaths"),
				extFilters: filterLines(wiki, "$:/config/FileSystemExtensions"),
				wiki: wiki,
				fileInfo: oldInfo
			}),
			moved = path.resolve(info.filepath) !== path.resolve(oldInfo.filepath);
		$tw.utils.saveTiddlerToFileSync(tiddler, info);
		if (body && info.hasMetaFile && !fs.readFileSync(info.filepath).equals(body)) {
			if (moved) {
				fs.unlinkSync(info.filepath);
				fs.unlinkSync(info.filepath + ".meta");
			}
			throw new Error("written file differs: " + info.filepath);
		}
		if (moved) {
			fs.unlinkSync(oldInfo.filepath);
		}
		if (oldInfo.hasMetaFile && (moved || !info.hasMetaFile)) {
			fs.unlinkSync(oldInfo.filepath + ".meta");
		}
	};

	// Last lines of a command
	exports.report = function (wiki, key, result) {
		const say = function (messageKey, values) {
			console.log(nodeFiles.message(wiki, messageKey, values));
		};
		say(key, {count: result.count, size: nodeFiles.megabytes(result.size)});
		if (result.skipped.length > 0) {
			say("Skipped", {count: result.skipped.length, titles: result.skipped.join("\n  ")});
		}
		if (result.failed.length > 0) {
			say("Failed", {count: result.failed.length, titles: result.failed.join("\n  ")});
			process.exitCode = 1;
		}
	};
})();
