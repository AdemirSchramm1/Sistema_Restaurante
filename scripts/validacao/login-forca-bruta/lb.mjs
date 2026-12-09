// lb.mjs: balanceador round-robin que imita a Vercel: descarta o X-Forwarded-For do cliente
// e grava o IP do cliente. Para simular IPs diferentes, o teste manda X-Sim-Ip (só neste balanceador).
import http from "node:http";
const backends = (process.env.BACKENDS ?? "3001,3002").split(",").map(Number);
let i = 0;
http.createServer((req, res) => {
  const port = backends[i++ % backends.length];
  const h = { ...req.headers };
  const ip = h["x-sim-ip"] ?? req.socket.remoteAddress.replace(/^::ffff:/, "");
  delete h["x-sim-ip"]; delete h["x-forwarded-for"];
  h["x-forwarded-for"] = ip; h["x-backend"] = String(port);
  const p = http.request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers: h }, (r) => {
    res.writeHead(r.statusCode, { ...r.headers, "x-backend": String(port) }); r.pipe(res);
  });
  p.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(p);
}).listen(Number(process.env.PORT ?? 3000), () => console.log("lb on", process.env.PORT ?? 3000, backends));
