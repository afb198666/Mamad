const https = require("https");
const { URL } = require("url");

const SHOP_ID = process.env.SHOP_ID || "61eb6208-60b9-43bc-9bc6-18e78f2d2a15";
const UPSTREAM = "https://kamelpardaz.ir/engine/api/public/request";
const ORDER_RC = "c3c04e3743bc";
const MENU_RC = "ba820b6427b7";
const MEDIA_BASE = "https://media.kamelapp.ir/download/";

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
        upRes.on("data", function (c) {
          chunks.push(c);
        });
        upRes.on("end", function () {
          const text = Buffer.concat(chunks).toString("utf8");
          try {
            resolve({ statusCode: upRes.statusCode || 500, json: JSON.parse(text) });
          } catch (e) {
            reject(new Error("invalid_upstream_json"));
          }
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
  return {
    categories: cats,
    items: items.filter(function (x) {
      return x.id && x.name;
    }),
  };
}

module.exports = {
  SHOP_ID,
  ORDER_RC,
  MENU_RC,
  postUpstream,
  mapMenuPayload,
};
