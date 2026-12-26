/*\
title: $:/plugins/nikorion/external-files/modules/server-mark.js
type: application/javascript
module-type: startup

Notes that a server is running for this wiki (see runningServer in
node-files.js), as soon as it listens.

\*/
(function () {
	"use strict";

	exports.name = "nikorion-external-files-server-mark";
	exports.platforms = ["node"];
	exports.before = ["commands"];
	exports.synchronous = true;

	exports.startup = function () {
		$tw.hooks.addHook("th-server-command-post-start", function () {
			try {
				require("$:/plugins/nikorion/external-files/modules/node-files.js").markServer($tw.boot.wikiPath);
			} catch (e) {
				console.log("External Files: " + e.message);
			}
		});
	};
})();
