// Local test server. The website is at / and a fake subscriptions page is at /feed/channels.
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const special = { "/feed/channels": "tests/mock.html", "/content.js": "extension/content.js", "/panel.css": "extension/panel.css", "/": "docs/index.html" };
http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, special[url] || path.join("docs", url));
  if (!file.startsWith(path.join(root, "docs")) && !special[url]) return res.writeHead(403).end();
  fs.readFile(file, (error, data) => {
    if (error) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}).listen(4174, "127.0.0.1", () => console.log("http://localhost:4174"));
