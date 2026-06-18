import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env-loader.mjs";

const agentRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const webRoot = path.join(agentRoot, "web");
const port = Number(process.env.PORT || 4191);
const host = process.env.HOST || "127.0.0.1";

loadEnvFile(path.join(agentRoot, ".env"));

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/goal") {
      await handleGoal(req, res);
      return;
    }
    serveStatic(req, res);
  } catch (error) {
    sendJson(res, 500, { ok: false, error: error.message });
  }
});

server.listen(port, host, () => {
  console.log(`Octoracle web UI: http://${host}:${port}/`);
});

async function handleGoal(req, res) {
  const body = await readBody(req);
  const payload = JSON.parse(body || "{}");
  const goal = String(payload.goal || "").trim();
  if (!goal) {
    sendJson(res, 400, { ok: false, error: "Goal is required." });
    return;
  }

  const args = ["scripts/octoracle.mjs", "--goal", goal];
  if (payload.execute === true) args.push("--execute");
  if (payload.confirm) args.push("--confirm", String(payload.confirm));

  const child = spawn(process.execPath, args, {
    cwd: agentRoot,
    env: {
      ...process.env,
      OCTORACLE_REPLY_LANGUAGE: String(payload.language || "")
    },
    windowsHide: true
  });

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  child.on("close", (code) => {
    sendJson(res, 200, { ok: code === 0, code, stdout: cleanOutput(stdout), stderr: cleanOutput(stderr) });
  });
}

function cleanOutput(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !/^Audit saved:\s*/i.test(line.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function serveStatic(req, res) {
  const url = new URL(req.url || "/", `http://${host}:${port}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.resolve(webRoot, `.${decodeURIComponent(requested)}`);
  if (!filePath.startsWith(webRoot)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": contentType(filePath) });
  fs.createReadStream(filePath).pipe(res);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 80_000) reject(new Error("Request body is too large."));
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}
