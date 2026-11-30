const { SHOP_ID, MENU_RC, postUpstream, mapMenuPayload } = require("./_upstream");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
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
      return res.status(502).json({
        ok: false,
        error: "menu_upstream_failed",
        upstreamStatus: up.statusCode,
        result: result0 || null,
      });
    }
    const mapped = mapMenuPayload(result0.data);
    return res.status(200).json({
      ok: true,
      categories: mapped.categories,
      items: mapped.items,
    });
  } catch (e) {
    return res.status(502).json({
      ok: false,
      error: "upstream_failed",
      message: String(e && e.message ? e.message : e),
    });
  }
};
