"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { URL } = require("url");
const { SHOP_ID, MENU_RC, postUpstream, mapMenuPayload } = require("./_upstream");

const DATA_DIR = process.env.MANAGER_DATA_DIR
  ? path.resolve(process.env.MANAGER_DATA_DIR)
  : path.resolve(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "manager-orders.json");
const MAX_ORDERS = 200;
const MENU_CACHE_MS = 60 * 1000;

const memoryStore = { orders: [], loaded: false };
let menuCache = { at: 0, byId: {} };

function managerApiKey() {
  return String(process.env.MANAGER_API_KEY || "").trim();
}

function checkManagerAuth(req) {
  const expected = managerApiKey();
  if (!expected) return { ok: false, error: "manager_key_not_configured" };
  const got = String(
    (req.headers && (req.headers["x-manager-key"] || req.headers["X-Manager-Key"])) || ""
  ).trim();
  if (!got || got !== expected) return { ok: false, error: "unauthorized" };
  return { ok: true };
}

function ensureDataDir() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    return true;
  } catch (e) {
    return false;
  }
}

function canUseFileStore() {
  if (process.env.VERCEL) return false;
  return ensureDataDir();
}

function readOrdersFromDisk() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.orders) ? parsed.orders : [];
  } catch (e) {
    return [];
  }
}

function writeOrdersToDisk(orders) {
  ensureDataDir();
  const payload = JSON.stringify({ orders: orders }, null, 2);
  fs.writeFileSync(DATA_FILE, payload, "utf8");
}

function loadOrders() {
  if (canUseFileStore()) {
    memoryStore.orders = readOrdersFromDisk();
    memoryStore.loaded = true;
  } else if (!memoryStore.loaded) {
    memoryStore.orders = [];
    memoryStore.loaded = true;
  }
  return memoryStore.orders;
}

function saveOrders(orders) {
  memoryStore.orders = orders;
  memoryStore.loaded = true;
  if (canUseFileStore()) {
    try {
      writeOrdersToDisk(orders);
    } catch (e) {
      // keep memory copy if disk write fails
    }
  }
}

function makeId() {
  return (
    "ord_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 10)
  );
}

function postJson(urlString, bodyObj, headers) {
  return new Promise(function (resolve, reject) {
    let url;
    try {
      url = new URL(urlString);
    } catch (e) {
      reject(new Error("invalid_ingest_url"));
      return;
    }
    const body = JSON.stringify(bodyObj);
    const lib = url.protocol === "http:" ? http : https;
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "http:" ? 80 : 443),
        path: url.pathname + url.search,
        method: "POST",
        headers: Object.assign(
          {
            "Content-Type": "application/json; charset=utf-8",
            Accept: "application/json",
            "Content-Length": Buffer.byteLength(body),
          },
          headers || {}
        ),
        timeout: 10000,
      },
      function (res) {
        const chunks = [];
        res.on("data", function (c) {
          chunks.push(c);
        });
        res.on("end", function () {
          resolve({
            statusCode: res.statusCode || 500,
            text: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );
    req.on("timeout", function () {
      req.destroy(new Error("ingest_timeout"));
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function loadMenuById() {
  const now = Date.now();
  if (menuCache.at && now - menuCache.at < MENU_CACHE_MS && menuCache.byId) {
    return menuCache.byId;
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
    if (!ok) return menuCache.byId || {};
    const mapped = mapMenuPayload(result0.data);
    const byId = {};
    for (let i = 0; i < mapped.items.length; i++) {
      const item = mapped.items[i];
      byId[item.id] = item;
    }
    menuCache = { at: now, byId: byId };
    return byId;
  } catch (e) {
    return menuCache.byId || {};
  }
}

async function enrichBasket(basket) {
  const byId = await loadMenuById();
  const items = [];
  for (let i = 0; i < basket.length; i++) {
    const row = basket[i] || {};
    const id = String(row.product_id || "").trim();
    const qty = Math.floor(Number(row.product_count) || 0);
    const menuItem = byId[id] || null;
    items.push({
      id: id,
      name: menuItem ? menuItem.name : id,
      qty: qty,
      price: menuItem ? menuItem.price : 0,
    });
  }
  return items;
}

function storeOrderLocally(order) {
  const orders = loadOrders();
  orders.unshift(order);
  while (orders.length > MAX_ORDERS) orders.pop();
  saveOrders(orders);
  return order;
}

async function forwardToIngest(order) {
  const ingestUrl = String(process.env.MANAGER_INGEST_URL || "").trim();
  if (!ingestUrl) return { forwarded: false };
  const key = managerApiKey();
  const headers = key ? { "X-Manager-Key": key } : {};
  try {
    const res = await postJson(ingestUrl, order, headers);
    return { forwarded: true, statusCode: res.statusCode };
  } catch (e) {
    return {
      forwarded: false,
      error: String(e && e.message ? e.message : e),
    };
  }
}

async function enqueueManagerOrder(input) {
  const name = String(input.name || "").trim();
  const phone = String(input.phone || "").trim();
  const repDesc = String(input.rep_desc || "").trim();
  const basket = Array.isArray(input.basket) ? input.basket : [];
  const items = await enrichBasket(basket);

  const order = {
    id: makeId(),
    createdAt: new Date().toISOString(),
    name: name,
    phone: phone,
    rep_desc: repDesc,
    items: items,
    acked: false,
  };

  // Prefer durable remote ingest when configured (typical for Vercel → Node).
  const ingestUrl = String(process.env.MANAGER_INGEST_URL || "").trim();
  if (ingestUrl) {
    const fwd = await forwardToIngest(order);
    if (!fwd.forwarded || (fwd.statusCode && fwd.statusCode >= 400)) {
      storeOrderLocally(order);
    }
    return order;
  }

  storeOrderLocally(order);
  return order;
}

function listPendingOrders() {
  const orders = loadOrders();
  return orders.filter(function (o) {
    return o && o.acked !== true;
  });
}

function ingestOrder(order) {
  if (!order || typeof order !== "object") {
    return { ok: false, error: "invalid_order" };
  }
  const id = String(order.id || "").trim() || makeId();
  const normalized = {
    id: id,
    createdAt: String(order.createdAt || new Date().toISOString()),
    name: String(order.name || "").trim(),
    phone: String(order.phone || "").trim(),
    rep_desc: String(order.rep_desc || "").trim(),
    items: Array.isArray(order.items) ? order.items : [],
    acked: false,
  };
  const orders = loadOrders();
  const exists = orders.some(function (o) {
    return o && o.id === id;
  });
  if (!exists) {
    orders.unshift(normalized);
    while (orders.length > MAX_ORDERS) orders.pop();
    saveOrders(orders);
  }
  return { ok: true, order: normalized };
}

function ackOrder(id) {
  const orderId = String(id || "").trim();
  if (!orderId) return { ok: false, error: "missing_id" };
  const orders = loadOrders();
  let found = false;
  for (let i = 0; i < orders.length; i++) {
    if (orders[i] && orders[i].id === orderId) {
      orders[i].acked = true;
      found = true;
      break;
    }
  }
  if (!found) return { ok: false, error: "not_found" };
  saveOrders(orders);
  return { ok: true, id: orderId };
}

function readJsonBody(req) {
  return new Promise(function (resolve, reject) {
    if (req.body && typeof req.body === "object") {
      resolve(req.body);
      return;
    }
    let raw = "";
    req.on("data", function (chunk) {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error("payload_too_large"));
        req.destroy();
      }
    });
    req.on("end", function () {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error("invalid_json"));
      }
    });
    req.on("error", reject);
  });
}

function setCors(res, methods) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Manager-Key"
  );
}

module.exports = {
  checkManagerAuth,
  enqueueManagerOrder,
  listPendingOrders,
  ingestOrder,
  ackOrder,
  readJsonBody,
  setCors,
  managerApiKey,
};
