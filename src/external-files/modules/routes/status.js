/*\
title: $:/plugins/nikorion/external-files/modules/routes/status.js
type: application/javascript
module-type: route

GET /external-files/status

Tells the browser that this server runs External Files (the plugin may have
been installed in a wiki whose server has not been restarted since, in which
case the upload route does not exist yet). Answers JSON {version}.

\*/
(function () {
	"use strict";

	exports.method = "GET";

	exports.path = /^\/external-files\/status$/;

	exports.info = {
		priority: 100
	};

	exports.handler = function (request, response, state) {
		const plugin = state.wiki.getTiddler("$:/plugins/nikorion/external-files");
		state.sendResponse(200, {"Content-Type": "application/json; charset=utf-8"}, JSON.stringify({
			version: plugin ? plugin.fields.version : ""
		}), "utf8");
	};
})();
