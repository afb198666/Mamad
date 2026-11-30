"use strict";

const {
  checkManagerAuth,
  listPendingOrders,
  setCors,
} = require("../_manager-inbox");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  setCors(res, "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  const auth = checkManagerAuth(req);
  if (!auth.ok) {
    return res
      .status(auth.error === "manager_key_not_configured" ? 503 : 401)
      .json({ ok: false, error: auth.error });
  }

  return res.status(200).json({
    ok: true,
    orders: listPendingOrders(),
  });
};
