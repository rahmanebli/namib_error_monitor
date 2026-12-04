import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, "data");
const logFile = path.join(dataDir, "events.jsonl");
const retentionDays = 7;
const maxBodyBytes = 48 * 1024;

function inferErrorType(component) {
  const value = String(component || "").toLowerCase();
  if (value.startsWith("navigateur")) return "Navigateur";
  if (value.startsWith("api")) return "API";
  if (value.startsWith("serveur-http")) return "Serveur HTTP";
  if (value.startsWith("serveur-web")) return "Serveur web";
  return "Application";
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(value));
}

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function authorizedIngest(request) {
  const expected = process.env.INGEST_TOKEN || "";
  const provided = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return Boolean(expected && provided && safeEqual(provided, expected));
}

function authorizedAdmin(request) {
  const [scheme, encoded] = String(request.headers.authorization || "").split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  let decoded;
  try { decoded = Buffer.from(encoded, "base64").toString("utf8"); } catch { return false; }
  const colon = decoded.indexOf(":");
  if (colon < 0) return false;
  const username = process.env.ADMIN_USER || "admin";
  const password = process.env.ADMIN_PASSWORD || "cafe-deux-sucres";
  return safeEqual(decoded.slice(0, colon), username) && safeEqual(decoded.slice(colon + 1), password);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBodyBytes) {
        const error = new Error("Payload trop volumineux");
        error.status = 413;
        reject(error);
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { const error = new Error("JSON invalide"); error.status = 400; reject(error); }
    });
    request.on("error", reject);
  });
}

async function pruneAndRead(days = retentionDays) {
  let text;
  try { text = await fs.readFile(logFile, "utf8"); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const allLines = text.split("\n").filter(Boolean);
  const retentionCutoff = Date.now() - retentionDays * 86400000;
  const retained = allLines.flatMap((line) => {
    try {
      const event = JSON.parse(line);
      return Date.parse(event.receivedAt) >= retentionCutoff ? [event] : [];
    } catch { return []; }
  });
  if (retained.length !== allLines.length) {
    await fs.writeFile(logFile, retained.map((event) => JSON.stringify(event)).join("\n") + (retained.length ? "\n" : ""), "utf8");
  }
  const cutoff = Date.now() - Math.min(Math.max(Number(days) || retentionDays, 1), retentionDays) * 86400000;
  return retained.filter((event) => Date.parse(event.timestamp) >= cutoff).reverse();
}

async function handle(request, response) {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  if (url.pathname === "/healthz" && request.method === "GET") {
    sendJson(response, 200, { ok: true, service: "namib-error-monitor" });
    return;
  }
  if (url.pathname === "/api/events" && request.method === "POST") {
    if (!authorizedIngest(request)) { sendJson(response, 401, { error: "Jeton d’ingestion invalide" }); return; }
    try {
      const payload = await readBody(request);
      if (typeof payload.message !== "string" || !payload.message.trim()) { sendJson(response, 400, { error: "Le champ message est obligatoire" }); return; }
      const event = {
        id: crypto.randomUUID(),
        timestamp: typeof payload.timestamp === "string" && Number.isFinite(Date.parse(payload.timestamp)) ? payload.timestamp : new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        level: "error",
        source: String(payload.source || "application inconnue").slice(0, 100),
        component: String(payload.component || "inconnu").slice(0, 100),
        type: String(payload.type || inferErrorType(payload.component)).slice(0, 80),
        message: payload.message.slice(0, 600),
        diagnostic: typeof payload.diagnostic === "string" ? payload.diagnostic.slice(0, 1200) : "",
        details: typeof payload.details === "string" ? payload.details.slice(0, 4000) : "",
        metadata: payload.metadata && typeof payload.metadata === "object" && !Array.isArray(payload.metadata) ? payload.metadata : {}
      };
      await fs.mkdir(dataDir, { recursive: true });
      await fs.appendFile(logFile, JSON.stringify(event) + "\n", "utf8");
      await pruneAndRead(retentionDays);
      sendJson(response, 202, { ok: true, id: event.id });
    } catch (error) {
      sendJson(response, Number(error.status) || 400, { error: error.message || "Événement invalide" });
    }
    return;
  }
  if (url.pathname === "/api/events" && request.method === "GET") {
    if (!authorizedAdmin(request)) {
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="Namib Error Monitor", charset="UTF-8"', "Cache-Control": "no-store" });
      response.end("Authentification requise");
      return;
    }
    try {
      const entries = await pruneAndRead(url.searchParams.get("days"));
      const term = String(url.searchParams.get("q") || "").toLowerCase().slice(0, 100);
      const source = String(url.searchParams.get("source") || "").toLowerCase();
      const component = String(url.searchParams.get("component") || "").toLowerCase();
      const type = String(url.searchParams.get("type") || "").toLowerCase();
      sendJson(response, 200, {
        entries: entries.filter((event) => {
          const eventType = event.type || inferErrorType(event.component);
          const searchable = [event.source, event.component, eventType, event.message, event.diagnostic, event.details, JSON.stringify(event.metadata || {})].join(" ").toLowerCase();
          return searchable.includes(term)
            && (!source || String(event.source || "").toLowerCase() === source)
            && (!component || String(event.component || "").toLowerCase() === component)
            && (!type || String(eventType).toLowerCase() === type);
        }),
        retentionDays
      });
    } catch (error) {
      process.stderr.write("Lecture du journal impossible: " + String(error.message || error) + "\n");
      sendJson(response, 500, { error: "Lecture du journal impossible" });
    }
    return;
  }
  if (url.pathname === "/" || url.pathname === "/admin") {
    try {
      const html = await fs.readFile(path.join(root, "admin.html"));
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      response.end(html);
    } catch (error) { sendJson(response, 500, { error: "Interface indisponible" }); }
    return;
  }
  sendJson(response, 404, { error: "Not found" });
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  if (!process.env.INGEST_TOKEN) {
    process.stderr.write("INGEST_TOKEN est obligatoire pour démarrer le collecteur.\n");
    process.exitCode = 1;
  } else {
    const port = Number(process.env.PORT || 4174);
    const host = process.env.HOST || "127.0.0.1";
    const server = http.createServer((request, response) => { void handle(request, response).catch((error) => { process.stderr.write(String(error.stack || error) + "\n"); sendJson(response, 500, { error: "Erreur interne du collecteur" }); }); });
    server.on("clientError", (error) => process.stderr.write("Erreur HTTP client: " + error.message + "\n"));
    server.listen(port, host, () => process.stdout.write("Namib Error Monitor · http://" + host + ":" + port + "\n"));
  }
}
