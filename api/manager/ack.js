"use strict";

const {
  checkManagerAuth,
  ackOrder,
  readJsonBody,
  setCors,
} = require("../_manager-inbox");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  setCors(res, "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  const auth = checkManagerAuth(req);
  if (!auth.ok) {
    return res
      .status(auth.error === "manager_key_not_configured" ? 503 : 401)
      .json({ ok: false, error: auth.error });
  }

  let input;
  try {
    input = await readJsonBody(req);
  } catch (e) {
    const code = String(e.message) === "payload_too_large" ? 413 : 400;
    return res.status(code).json({ ok: false, error: String(e.message || e) });
  }

  const result = ackOrder(input && input.id);
  if (!result.ok) {
    return res
      .status(result.error === "not_found" ? 404 : 400)
      .json({ ok: false, error: result.error });
  }
  return res.status(200).json({ ok: true, id: result.id });
};
