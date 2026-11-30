"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

function loadEnvFile() {
  const envPath = path.resolve(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.charAt(0) === "#") continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.charAt(0) === '"' && val.charAt(val.length - 1) === '"') ||
      (val.charAt(0) === "'" && val.charAt(val.length - 1) === "'")
    ) {
      val = val.slice(1, -1);
    }
    if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const {
  checkManagerAuth,
  enqueueManagerOrder,
  listPendingOrders,
  ingestOrder,
  ackOrder,
} = require("../api/_manager-inbox");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const SHOP_ID = process.env.SHOP_ID || "61eb6208-60b9-43bc-9bc6-18e78f2d2a15";
const UPSTREAM = "https://kamelpardaz.ir/engine/api/public/request";
const ORDER_RC = "c3c04e3743bc";
const MENU_RC = "ba820b6427b7";
const MEDIA_BASE = "https://media.kamelapp.ir/download/";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
  });
  res.end(data);
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    req.on("data", function (c) {
      chunks.push(c);
      if (chunks.reduce(function (n, x) { return n + x.length; }, 0) > 1e6) {
        reject(new Error("payload_too_large"));
        req.destroy();
      }
    });
    req.on("end", function () {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

function postUpstream(payload) {
  return new Promise(function (resolve, reject) {
    const url = new URL(UPSTREAM);
    const body = JSON.stringify(payload);
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json",
          "Content-Length": Buffer.byteLength(body),
          "User-Agent": "MamadOrderProxy/1.0",
          Origin: "https://kamelapp.ir",
          Referer: "https://kamelapp.ir/",
        },
        timeout: 30000,
      },
      function (upRes) {
        const chunks = [];
        upRes.on("data", function (c) { chunks.push(c); });
        upRes.on("end", function () {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (e) {
            reject(new Error("invalid_upstream_json"));
            return;
          }
          resolve({ statusCode: upRes.statusCode || 500, json: json });
        });
      }
    );
    req.on("timeout", function () {
      req.destroy(new Error("upstream_timeout"));
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function safeJoin(root, reqPath) {
  const decoded = decodeURIComponent(reqPath.split("?")[0]);
  const cleaned = path.normalize(decoded).replace(/^([/\\])+/, "");
  const full = path.resolve(root, cleaned);
  if (!full.startsWith(root)) return null;
  return full;
}

function mediaUrl(product) {
  const media = product && product.media;
  if (media && typeof media === "object") {
    const pathPart = media.th2 || media.th1 || media.th3;
    if (pathPart && pathPart !== "null") return MEDIA_BASE + pathPart;
  }
  if (product && product.image && product.image !== "null") {
    return MEDIA_BASE + product.image;
  }
  return "";
}

function mapMenuPayload(categories) {
  const cats = [];
  const items = [];
  if (!Array.isArray(categories)) return { categories: cats, items: items };

  for (let i = 0; i < categories.length; i++) {
    const cat = categories[i] || {};
    const catName = String(cat.category_name || "").trim() || "سایر";
    if (cats.indexOf(catName) === -1) cats.push(catName);
    const products = Array.isArray(cat.products) ? cat.products : [];
    for (let j = 0; j < products.length; j++) {
      const p = products[j] || {};
      if (Number(p.product_status) === 0) continue;
      const feature = Array.isArray(p.feature) && p.feature[0] ? p.feature[0] : {};
      const rawPrice = Number(feature.price) || 0;
      const discount = Number(feature.discount) || 0;
      const price = Math.round((rawPrice * (100 - discount)) / 100 / 10);
      items.push({
        id: String(p.id || ""),
        name: String(p.name || "").trim(),
        cat: catName,
        desc: String(p.description || "").trim(),
        price: price,
        img: mediaUrl(p),
        hot: Number(p.isbookmark) === 1,
      });
    }
  }
  return { categories: cats, items: items.filter(function (x) { return x.id && x.name; }) };
}

async function handleMenu(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }

  try {
    const up = await postUpstream({
      p1001: SHOP_ID,
      p1002: SHOP_ID,
      RC: MENU_RC,
    });
    const result0 = up.json && Array.isArray(up.json.result) ? up.json.result[0] : null;
    const ok =
      !!result0 &&
      Number(result0.status) === 200 &&
      Array.isArray(result0.data);
    if (!ok) {
      sendJson(res, 502, {
        ok: false,
        error: "menu_upstream_failed",
        upstreamStatus: up.statusCode,
        result: result0 || null,
      });
      return;
    }
    const mapped = mapMenuPayload(result0.data);
    sendJson(res, 200, {
      ok: true,
      categories: mapped.categories,
      items: mapped.items,
    });
  } catch (e) {
    sendJson(res, 502, {
      ok: false,
      error: "upstream_failed",
      message: String(e && e.message ? e.message : e),
    });
  }
}

async function handleOrder(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }

  let raw;
  try {
    raw = await readBody(req);
  } catch (e) {
    sendJson(res, 413, { ok: false, error: "payload_too_large" });
    return;
  }

  let input;
  try {
    input = JSON.parse(raw || "{}");
  } catch (e) {
    sendJson(res, 400, { ok: false, error: "invalid_json" });
    return;
  }

  const name = String(input.name || "").trim();
  const phone = String(input.phone || "").trim();
  const repDesc = String(input.rep_desc || "").trim();
  const basket = Array.isArray(input.basket) ? input.basket : [];

  if (!name || !phone) {
    sendJson(res, 400, { ok: false, error: "missing_fields" });
    return;
  }
  if (!basket.length) {
    sendJson(res, 400, { ok: false, error: "empty_basket" });
    return;
  }

  const cleanBasket = [];
  for (let i = 0; i < basket.length; i++) {
    const row = basket[i] || {};
    const productId = String(row.product_id || "").trim();
    const count = Number(row.product_count);
    if (!productId || !Number.isFinite(count) || count < 1) {
      sendJson(res, 400, { ok: false, error: "invalid_basket_item" });
      return;
    }
    cleanBasket.push({
      product_id: productId,
      product_count: Math.floor(count),
    });
  }

  const payload = {
    p1001: SHOP_ID,
    p1002: {
      basket: cleanBasket,
      info: {
        name: name,
        phone: phone,
        rep_desc: repDesc,
        address: "",
        pack: false,
        table_number: "",
      },
    },
    RC: ORDER_RC,
  };

  try {
    const up = await postUpstream(payload);
    const result0 = up.json && Array.isArray(up.json.result) ? up.json.result[0] : null;
    const success =
      !!result0 &&
      result0.result === true &&
      Number(result0.status) === 200;

    if (success) {
      try {
        await enqueueManagerOrder({
          name: name,
          phone: phone,
          rep_desc: repDesc,
          basket: cleanBasket,
        });
      } catch (e) {
        // Manager notify must not break customer order success.
      }
    }

    sendJson(res, success ? 200 : 502, {
      ok: success,
      upstreamStatus: up.statusCode,
      result: result0 || null,
      raw: success ? undefined : up.json,
    });
  } catch (e) {
    sendJson(res, 502, {
      ok: false,
      error: "upstream_failed",
      message: String(e && e.message ? e.message : e),
    });
  }
}

function managerCorsHeaders(methods) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type, X-Manager-Key",
  };
}

async function handleManagerPending(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, managerCorsHeaders("GET, OPTIONS"));
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }
  const auth = checkManagerAuth(req);
  if (!auth.ok) {
    sendJson(res, auth.error === "manager_key_not_configured" ? 503 : 401, {
      ok: false,
      error: auth.error,
    });
    return;
  }
  sendJson(res, 200, { ok: true, orders: listPendingOrders() });
}

async function handleManagerAck(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, managerCorsHeaders("POST, OPTIONS"));
    res.end();
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }
  const auth = checkManagerAuth(req);
  if (!auth.ok) {
    sendJson(res, auth.error === "manager_key_not_configured" ? 503 : 401, {
      ok: false,
      error: auth.error,
    });
    return;
  }

  let raw;
  try {
    raw = await readBody(req);
  } catch (e) {
    sendJson(res, 413, { ok: false, error: "payload_too_large" });
    return;
  }
  let input;
  try {
    input = JSON.parse(raw || "{}");
  } catch (e) {
    sendJson(res, 400, { ok: false, error: "invalid_json" });
    return;
  }

  const result = ackOrder(input && input.id);
  if (!result.ok) {
    sendJson(res, result.error === "not_found" ? 404 : 400, {
      ok: false,
      error: result.error,
    });
    return;
  }
  sendJson(res, 200, { ok: true, id: result.id });
}

async function handleManagerIngest(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, managerCorsHeaders("POST, OPTIONS"));
    res.end();
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "method_not_allowed" });
    return;
  }
  const auth = checkManagerAuth(req);
  if (!auth.ok) {
    sendJson(res, auth.error === "manager_key_not_configured" ? 503 : 401, {
      ok: false,
      error: auth.error,
    });
    return;
  }

  let raw;
  try {
    raw = await readBody(req);
  } catch (e) {
    sendJson(res, 413, { ok: false, error: "payload_too_large" });
    return;
  }
  let input;
  try {
    input = JSON.parse(raw || "{}");
  } catch (e) {
    sendJson(res, 400, { ok: false, error: "invalid_json" });
    return;
  }

  const result = ingestOrder(input);
  if (!result.ok) {
    sendJson(res, 400, { ok: false, error: result.error });
    return;
  }
  sendJson(res, 200, { ok: true, order: result.order });
}

function serveStatic(req, res) {
  let reqPath = req.url || "/";
  try {
    reqPath = new URL(reqPath, "http://localhost").pathname;
  } catch (e) {
    sendJson(res, 400, { ok: false, error: "bad_url" });
    return;
  }

  if (reqPath === "/") reqPath = "/index.html";

  const filePath = safeJoin(ROOT, reqPath);
  if (!filePath) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, function (err, st) {
    if (err || !st.isFile()) {
      const fallback = path.join(ROOT, "404.html");
      fs.readFile(fallback, function (e2, buf) {
        if (e2) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(buf);
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(function (req, res) {
  const urlPath = (req.url || "").split("?")[0];
  if (urlPath === "/api/menu") {
    handleMenu(req, res);
    return;
  }
  if (urlPath === "/api/order") {
    handleOrder(req, res);
    return;
  }
  if (urlPath === "/api/manager/pending") {
    handleManagerPending(req, res);
    return;
  }
  if (urlPath === "/api/manager/ack") {
    handleManagerAck(req, res);
    return;
  }
  if (urlPath === "/api/manager/ingest") {
    handleManagerIngest(req, res);
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end("Method Not Allowed");
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, function () {
  console.log("Mamad server on http://localhost:" + PORT);
  console.log("Order proxy -> " + UPSTREAM);
  console.log("Shop ID: " + SHOP_ID);
});
