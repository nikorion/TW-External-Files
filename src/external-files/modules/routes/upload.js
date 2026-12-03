/*\
title: $:/plugins/nikorion/external-files/modules/routes/upload.js
type: application/javascript
module-type: route

POST /external-files/upload?name=<file name>

Receives the raw bytes of a file (request body, no base64, no JSON) and writes
them to the "files" folder of the wiki. Answers JSON:
  200 {name, uri, size, status: "created" | "overwritten" | "reused"}
  4xx/5xx {error: <code>, message}
The route never throws: every failure becomes an answer, and a half-written
file is never left behind (the body goes to a temporary file first, renamed
once complete).

\*/
(function () {
	"use strict";

	exports.method = "POST";

	exports.path = /^\/external-files\/upload$/;

	// Let the handler read the request itself, chunk by chunk
	exports.bodyFormat = "stream";

	exports.info = {
		priority: 100
	};

	exports.handler = function (request, response, state) {
		const fs = require("fs"),
			path = require("path"),
			crypto = require("crypto"),
			utils = require("$:/plugins/nikorion/external-files/modules/utils.js");
		let answered = false,
			tempPath = null;

		function reply(status, body) {
			if (answered) {
				return;
			}
			answered = true;
			try {
				if (!response.headersSent) {
					response.writeHead(status, {
						"Content-Type": "application/json; charset=utf-8",
						"Cache-Control": "no-store"
					});
				}
				response.end(JSON.stringify(body));
			} catch (_e) {
				try {
					response.destroy();
				} catch (_ignore) {
					// Nothing more can be done for this request
				}
			}
		}

		function removeTemp() {
			if (tempPath) {
				const p = tempPath;
				tempPath = null;
				fs.unlink(p, function () {
					// Already gone is fine
				});
			}
		}

		// Answer with an error, then read and discard the rest of the body:
		// a browser that is still sending only sees the answer once the
		// server has taken the whole request.
		// The temporary file, if any, is removed by the "close" handler of
		// its stream, once the file is really closed.
		function refuse(status, code, message) {
			if (status >= 500) {
				console.log("External Files: " + code + (message ? " (" + message + ")" : ""));
			}
			reply(status, {error: code, message: message || ""});
			try {
				request.resume();
			} catch (_ignore) {
				// The request is already closed
			}
		}

		function hashFile(filePath) {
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
		}

		// Move the complete temporary file to its final name. Synchronous on
		// purpose: no other request of this server can slip in between the
		// "does it exist?" check and the rename.
		function finalise(filesDir, name, size, digest, collision) {
			const dot = name.lastIndexOf("."),
				base = dot > 0 ? name.slice(0, dot) : name,
				ext = dot > 0 ? name.slice(dot) : "";
			let candidate = name,
				status = "created";
			if (collision === "overwrite") {
				if (fs.existsSync(path.join(filesDir, name))) {
					status = "overwritten";
				}
			} else {
				for (let n = 2; ; n++) {
					const target = path.join(filesDir, candidate);
					if (!fs.existsSync(target)) {
						break;
					}
					// Same content already there: reuse it instead of a copy
					if (fs.statSync(target).size === size && hashFile(target) === digest) {
						status = "reused";
						break;
					}
					if (n > 999) {
						throw new Error("too many files named " + name);
					}
					candidate = base + "-" + n + ext;
				}
			}
			const target = path.join(filesDir, candidate);
			if (status === "reused") {
				removeTemp();
			} else {
				fs.renameSync(tempPath, target);
				tempPath = null;
				console.log("External Files: " + status + " files/" + candidate + " (" + size + " bytes)");
			}
			reply(200, {
				name: candidate,
				uri: utils.makeUri(candidate),
				size: size,
				status: status
			});
		}

		try {
			// The core already refuses writes without this header (unless
			// csrf-disable=yes); the upload requires it in every case.
			if (request.headers["x-requested-with"] !== "TiddlyWiki") {
				return refuse(403, "csrf", "X-Requested-With: TiddlyWiki header required");
			}
			// The core has checked the "writers" authorisation for a POST;
			// check again, in case a future core maps the method otherwise.
			if (state.server && !state.server.isAuthorized("writers", state.authenticatedUsername)) {
				return refuse(401, "unauthorised", "");
			}
			const rawName = state.queryParameters && state.queryParameters.name,
				name = utils.sanitiseFileName(typeof rawName === "string" ? rawName : null);
			if (!name) {
				return refuse(400, "bad-name", "");
			}
			const config = utils.getConfig(state.wiki),
				declared = parseInt(request.headers["content-length"], 10);
			if (config.maxSize > 0 && declared > config.maxSize) {
				return refuse(413, "too-large", String(config.maxSize));
			}
			const filesDir = path.resolve(state.boot.wikiPath, "files");
			if (path.dirname(path.resolve(filesDir, name)) !== filesDir) {
				return refuse(400, "bad-name", "");
			}
			fs.mkdirSync(filesDir, {recursive: true});
			tempPath = path.join(filesDir, ".external-files-" + crypto.randomBytes(8).toString("hex") + ".part");
			const out = fs.createWriteStream(tempPath, {flags: "wx"}),
				hash = crypto.createHash("sha256");
			let size = 0,
				ended = false,
				failed = false;
			out.on("error", function (err) {
				failed = true;
				out.destroy();
				refuse(500, "write-failed", err.message);
			});
			// "close", not "finish": on Windows an open file cannot be renamed
			out.on("close", function () {
				if (failed || answered || !ended) {
					removeTemp();
					return;
				}
				try {
					finalise(filesDir, name, size, hash.digest("hex"), config.collision);
				} catch (err) {
					refuse(500, "write-failed", err.message);
					removeTemp();
				}
			});
			request.on("data", function (chunk) {
				if (failed) {
					return;
				}
				size += chunk.length;
				if (config.maxSize > 0 && size > config.maxSize) {
					failed = true;
					out.destroy();
					return refuse(413, "too-large", String(config.maxSize));
				}
				hash.update(chunk);
				if (!out.write(chunk)) {
					request.pause();
					out.once("drain", function () {
						request.resume();
					});
				}
			});
			request.on("end", function () {
				ended = true;
				if (!failed) {
					out.end();
				}
			});
			request.on("error", function (err) {
				failed = true;
				out.destroy();
				refuse(400, "upload-interrupted", err.message);
			});
			// Client gone before the end: drop the partial file
			request.on("close", function () {
				if (!ended && !failed) {
					failed = true;
					out.destroy();
				}
			});
		} catch (err) {
			refuse(500, "server-error", err.message);
		}
	};
})();
