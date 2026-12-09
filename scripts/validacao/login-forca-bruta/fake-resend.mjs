// fake-resend.mjs: imita a API da Resend localmente (nenhum e-mail sai daqui). Responde após DELAY ms.
import http from "node:http";
const delay = Number(process.env.DELAY ?? 250); let n = 0;
http.createServer((req, res) => { req.resume(); req.on("end", () => setTimeout(() => {
  n++; res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: `fake-${n}` }));
}, delay)); }).listen(3999, () => console.log("fake resend on 3999, delay", delay));
