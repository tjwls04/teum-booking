// Child process only. No HTTP readback. IPC is private to the launching test runner.
import { createServer } from "node:http";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

if (!process.send) throw Error("전용 실행기 필요");
let probes = 0,
  lastPort;
let mode = "ok",
  key,
  project,
  origin,
  api;
const sign = (text) => createHmac("sha256", key).update(text).digest("hex");
const server = createServer(async (req, res) => {
  try {
    let text = "";
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 1024) throw Error();
    }
    const signature = req.headers["x-signature"];
    if (
      req.method !== "POST" ||
      !/^[a-f0-9]{64}$/.test(signature) ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(`${req.url}\n${text}`)))
    )
      throw Error();
    const body = JSON.parse(text);
    if (req.url === "/ready" && body.project === project && body.origin === origin && body.api === api) {
      // Stop listening after the request and dispatch preflights, before the claimed send.
      if (mode === "refuse" && ++probes === 2) {
        lastPort = server.address().port;
        server.close();
      }
      return res.end(sign(`ready\n${text}`));
    }
    if (req.url !== "/sms" || !/^01[016789]\d{7,8}$/.test(body.to)) throw Error();
    const code = body.text.match(/^\[틈예약\] 인증번호 (\d{6}) \(3분 이내 입력\)$/)?.[1];
    if (!code) throw Error();
    const current = mode;
    process.send({ event: "sms", code, to: body.to, time: Date.now() });
    if (current === "disconnect") return req.socket.destroy();
    if (current === "delay" || current === "late") await delay(900);
    if (current === "timeout") await delay(3000);
    if (current === "redirect") return res.writeHead(307, { location: "/sms" }).end();
    if (current === "malformed") return res.writeHead(202).end("{");
    const status = current === "late" ? 401 : Number(current) || 202;
    res
      .writeHead(status, { "content-type": "application/json" })
      .end(JSON.stringify(status === 202 ? { accepted: true, id: randomUUID() } : { accepted: false }));
  } catch {
    res.writeHead(400).end();
  }
});
process.on("message", (msg) => {
  if (msg.init) {
    key = Buffer.from(msg.init.key, "base64url");
    ({ project, origin, api } = msg.init);
    server.listen(0, "127.0.0.1", () => process.send({ event: "port", port: server.address().port }));
  } else {
    if (msg.mode === "restore") {
      mode = "ok";
      return server.listen(lastPort, "127.0.0.1", () => process.send({ event: "set" }));
    }
    probes = 0;
    mode = msg.mode;
    process.send({ event: "set" });
  }
});
process.on("disconnect", () => {
  key?.fill(0);
  server.closeAllConnections();
  server.close();
});
