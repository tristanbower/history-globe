import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { once } from "node:events";

export async function serve(root) {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };
  const srv = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(req.url.split("?")[0]);
      const file = await realpath(join(root, path === "/" ? "index.html" : path));
      const type = types[extname(file)];
      if (!file.startsWith(root + sep) || !type) throw Error();
      const body = await readFile(file);
      res.writeHead(200, { "content-type": type }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0, "127.0.0.1");
  await once(srv, "listening");
  return srv;
}
