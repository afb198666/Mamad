const { SHOP_ID, ORDER_RC, postUpstream } = require("./_upstream");
const { enqueueManagerOrder } = require("./_manager-inbox");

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

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  let input;
  try {
    input = await readJsonBody(req);
  } catch (e) {
    const code = String(e.message) === "payload_too_large" ? 413 : 400;
    return res.status(code).json({ ok: false, error: String(e.message || e) });
  }

  const name = String(input.name || "").trim();
  const phone = String(input.phone || "").trim();
  const repDesc = String(input.rep_desc || "").trim();
  const basket = Array.isArray(input.basket) ? input.basket : [];

  if (!name || !phone) {
    return res.status(400).json({ ok: false, error: "missing_fields" });
  }
  if (!basket.length) {
    return res.status(400).json({ ok: false, error: "empty_basket" });
  }

  const cleanBasket = [];
  for (let i = 0; i < basket.length; i++) {
    const row = basket[i] || {};
    const productId = String(row.product_id || "").trim();
    const count = Number(row.product_count);
    if (!productId || !Number.isFinite(count) || count < 1) {
      return res.status(400).json({ ok: false, error: "invalid_basket_item" });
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

    return res.status(success ? 200 : 502).json({
      ok: success,
      upstreamStatus: up.statusCode,
      result: result0 || null,
      raw: success ? undefined : up.json,
    });
  } catch (e) {
    return res.status(502).json({
      ok: false,
      error: "upstream_failed",
      message: String(e && e.message ? e.message : e),
    });
  }
};
