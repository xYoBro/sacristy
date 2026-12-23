// The site, as GitHub Pages serves it, for the checks that run in Chrome: this repo's folder on this computer only.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".wav": "audio/wav", ".md": "text/plain; charset=utf-8", ".txt": "text/plain" };
module.exports = () => http.createServer((req, res) => {
  const file = path.normalize(path.join(ROOT, decodeURIComponent(req.url.split(/[?#]/)[0]).replace(/\/$/, "/index.html")));
  if (!file.startsWith(ROOT + path.sep) || /[/\\](node_modules|\.git)([/\\]|$)/.test(file)) return res.writeHead(404).end();
  fs.stat(file, (e, s) => {
    if (e || !s.isFile()) return res.writeHead(404).end();
    res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  });
});
