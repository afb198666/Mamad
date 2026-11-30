(function () {
  "use strict";

  var CART_KEY = "mamad_cart_v3";
  var RATE_KEY = "mamad_order_ts";
  var RATE_MS = 30000;
  var SHOP_ID = "61eb6208-60b9-43bc-9bc6-18e78f2d2a15";
  var API_BASE = /\.github\.io$/i.test(location.hostname)
    ? "https://mamad-sage.vercel.app/"
    : "";
  var ORDER_API = API_BASE + "api/order";
  var MENU_API = API_BASE + "api/menu";

  var MENU = [];
  var MENU_CATS = [];
  var menuReady = false;

  function money(n) {
    return Number(n || 0).toLocaleString("fa-IR") + " تومان";
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function foodCardHtml(item, addAttr) {
    var desc = item.desc || "سفارش قبل از رسیدن";
    return (
      '<article class="food-card" data-cat="' + escapeHtml(item.cat) + '">' +
        '<div class="food-media">' +
          (item.img
            ? '<img src="' + escapeHtml(item.img) + '" alt="' + escapeHtml(item.name) + '" loading="lazy">'
            : '<span class="food-fallback">🥙</span>') +
          (item.hot ? '<span class="badge">پیشنهاد</span>' : "") +
        "</div>" +
        '<div class="food-body">' +
          "<h3>" + escapeHtml(item.name) + "</h3>" +
          "<p>" + escapeHtml(desc) + "</p>" +
          '<div class="food-meta">' +
            '<span class="price">' + money(item.price) + "</span>" +
            '<button class="btn btn-soft" type="button" ' + addAttr + '="' + escapeHtml(item.id) + '">افزودن</button>' +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function loadCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }

  function saveCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    syncCartUI();
  }

  function cartCount(cart) {
    return cart.reduce(function (sum, line) { return sum + line.qty; }, 0);
  }

  function cartTotal(cart) {
    return cart.reduce(function (sum, line) {
      var item = MENU.find(function (m) { return m.id === line.id; });
      return sum + (item ? item.price * line.qty : 0);
    }, 0);
  }

  function addToCart(id) {
    var cart = loadCart();
    var found = cart.find(function (l) { return l.id === id; });
    if (found) found.qty += 1;
    else cart.push({ id: id, qty: 1 });
    saveCart(cart);
    toast("به سبد اضافه شد");
  }

  function setQty(id, qty) {
    var cart = loadCart().filter(function (l) {
      if (l.id !== id) return true;
      l.qty = qty;
      return qty > 0;
    });
    saveCart(cart);
  }

  function toast(msg) {
    var el = document.querySelector("[data-toast]");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    window.clearTimeout(toast._t);
    toast._t = window.setTimeout(function () {
      el.classList.remove("show");
    }, 1600);
  }

  function syncCartUI() {
    var cart = loadCart();
    var count = cartCount(cart);
    document.querySelectorAll("[data-cart-count]").forEach(function (el) {
      el.textContent = String(count);
      el.hidden = count === 0;
    });

    var list = document.querySelector("[data-cart-items]");
    if (list) {
      if (!cart.length) {
        list.innerHTML = '<p class="cart-empty">سبد خالی است. از منو اضافه کن.</p>';
      } else {
        list.innerHTML = cart.map(function (line) {
          var item = MENU.find(function (m) { return m.id === line.id; });
          if (!item) return "";
          return (
            '<div class="cart-line" data-id="' + item.id + '">' +
              "<div><strong>" + item.name + "</strong>" +
              '<div class="sub">' + money(item.price) + "</div></div>" +
              '<div class="qty">' +
                '<button type="button" data-dec aria-label="کم">−</button>' +
                "<span>" + line.qty.toLocaleString("fa-IR") + "</span>" +
                '<button type="button" data-inc aria-label="زیاد">+</button>' +
              "</div>" +
            "</div>"
          );
        }).join("");
      }
    }

    var totalEls = document.querySelectorAll("[data-cart-total]");
    totalEls.forEach(function (el) {
      el.textContent = money(cartTotal(cart));
    });

    var summary = document.querySelector("[data-order-summary]");
    if (summary) {
      if (!cart.length) {
        summary.innerHTML = '<p class="cart-empty">هنوز چیزی انتخاب نشده. <a href="menu.html">برو به منو</a></p>';
      } else {
        summary.innerHTML =
          '<div class="summary-lines">' +
          cart.map(function (line) {
            var item = MENU.find(function (m) { return m.id === line.id; });
            if (!item) return "";
            return (
              '<div class="summary-line"><span>' + item.name + " × " + line.qty.toLocaleString("fa-IR") +
              "</span><span>" + money(item.price * line.qty) + "</span></div>"
            );
          }).join("") +
          "</div>";
      }
    }
  }

  function setCartOpen(open) {
    document.body.classList.toggle("cart-open", open);
    var drawer = document.querySelector("[data-cart-drawer]");
    if (drawer) drawer.setAttribute("aria-hidden", open ? "false" : "true");
  }

  /* Nav */
  var header = document.querySelector(".header");
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".nav");

  function setMenu(open) {
    if (!header || !toggle) return;
    header.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.classList.toggle("nav-open", open);
  }

  if (header && toggle) {
    toggle.addEventListener("click", function (e) {
      e.stopPropagation();
      setMenu(!header.classList.contains("open"));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        setMenu(false);
        setCartOpen(false);
      }
    });
    document.addEventListener("click", function (e) {
      if (header.classList.contains("open") && !header.contains(e.target)) setMenu(false);
    });
    if (nav) {
      nav.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function () { setMenu(false); });
      });
    }
  }

  document.querySelectorAll("[data-open-cart]").forEach(function (btn) {
    btn.addEventListener("click", function () { setCartOpen(true); });
  });
  document.querySelectorAll("[data-close-cart]").forEach(function (btn) {
    btn.addEventListener("click", function () { setCartOpen(false); });
  });

  var cartItems = document.querySelector("[data-cart-items]");
  if (cartItems) {
    cartItems.addEventListener("click", function (e) {
      var btn = e.target.closest("button");
      if (!btn) return;
      var line = e.target.closest("[data-id]");
      if (!line) return;
      var id = line.getAttribute("data-id");
      var cart = loadCart();
      var found = cart.find(function (l) { return l.id === id; });
      if (!found) return;
      if (btn.hasAttribute("data-inc")) setQty(id, found.qty + 1);
      if (btn.hasAttribute("data-dec")) setQty(id, found.qty - 1);
    });
  }

  /* Menu page */
  var menuRoot = document.querySelector("[data-menu]");
  var filtersRoot = document.querySelector("[data-filters]");
  var activeCat = "همه";
  var renderMenu = null;
  var renderFilters = null;

  if (filtersRoot) {
    renderFilters = function () {
      var cats = ["همه"].concat(MENU_CATS);
      filtersRoot.innerHTML = cats.map(function (cat) {
        var pressed = cat === activeCat ? "true" : "false";
        return (
          '<button class="filter-btn" type="button" data-filter="' +
          escapeHtml(cat) +
          '" aria-pressed="' +
          pressed +
          '">' +
          escapeHtml(cat) +
          "</button>"
        );
      }).join("");
    };

    filtersRoot.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-filter]");
      if (!btn) return;
      activeCat = btn.getAttribute("data-filter") || "همه";
      filtersRoot.querySelectorAll("[data-filter]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      if (typeof renderMenu === "function") renderMenu();
    });
  }

  if (menuRoot) {
    renderMenu = function () {
      if (!menuReady) {
        menuRoot.innerHTML = '<p class="cart-empty">در حال دریافت منو از ویترین…</p>';
        return;
      }
      var items = MENU.filter(function (m) {
        return activeCat === "همه" || m.cat === activeCat;
      });
      if (!items.length) {
        menuRoot.innerHTML = '<p class="cart-empty">آیتمی در این دسته نیست.</p>';
        return;
      }
      menuRoot.innerHTML = items.map(function (item) {
        return foodCardHtml(item, "data-add");
      }).join("");
    };

    menuRoot.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-add]");
      if (!btn) return;
      addToCart(btn.getAttribute("data-add"));
    });
  }

  var homeRoot = document.querySelector("[data-home-menu]");
  function renderHomeMenu() {
    if (!homeRoot) return;
    if (!menuReady) {
      homeRoot.innerHTML = '<p class="cart-empty">در حال دریافت پیشنهادها…</p>';
      return;
    }
    var picks = MENU.filter(function (m) { return m.hot; });
    if (!picks.length) picks = MENU.slice(0, 3);
    else picks = picks.slice(0, 3);
    if (!picks.length) {
      homeRoot.innerHTML = '<p class="cart-empty">منو خالی است.</p>';
      return;
    }
    homeRoot.innerHTML = picks.map(function (item) {
      return foodCardHtml(item, "data-add-home");
    }).join("");
  }

  if (homeRoot) {
    homeRoot.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-add-home]");
      if (!btn) return;
      addToCart(btn.getAttribute("data-add-home"));
    });
  }

  function applyMenuData(data) {
    MENU = Array.isArray(data.items) ? data.items : [];
    MENU_CATS = Array.isArray(data.categories) ? data.categories : [];
    menuReady = true;
    if (typeof renderFilters === "function") renderFilters();
    if (typeof renderMenu === "function") renderMenu();
    renderHomeMenu();
    syncCartUI();
  }

  function parseMenuResponse(res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      return { ok: res.ok, data: data };
    });
  }

  function loadLiveMenu() {
    if (menuRoot) menuRoot.innerHTML = '<p class="cart-empty">در حال دریافت منو از ویترین…</p>';
    if (homeRoot) homeRoot.innerHTML = '<p class="cart-empty">در حال دریافت پیشنهادها…</p>';

    function applyOrThrow(out) {
      if (!out.data || !out.data.ok || !Array.isArray(out.data.items)) {
        throw new Error("menu_failed");
      }
      applyMenuData(out.data);
    }

    return fetch(MENU_API + "?t=" + Date.now(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    })
      .then(parseMenuResponse)
      .then(applyOrThrow)
      .catch(function () {
        return fetch("assets/menu-live.json?t=" + Date.now(), {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store"
        })
          .then(parseMenuResponse)
          .then(applyOrThrow);
      })
      .catch(function () {
        menuReady = false;
        MENU = [];
        MENU_CATS = [];
        if (menuRoot) {
          menuRoot.innerHTML = '<p class="cart-empty">دریافت منو از ویترین ناموفق بود. صفحه را دوباره باز کن.</p>';
        }
        if (homeRoot) {
          homeRoot.innerHTML = '<p class="cart-empty">دریافت منو ناموفق بود.</p>';
        }
        toast("منو از سایت اصلی لود نشد");
      });
  }

  /* Arrival time defaults */
  var arrive = document.querySelector('[name="arrive"]');
  if (arrive && !arrive.value) {
    var d = new Date(Date.now() + 35 * 60000);
    var hh = String(d.getHours()).padStart(2, "0");
    var mm = String(d.getMinutes()).padStart(2, "0");
    arrive.value = hh + ":" + mm;
  }

  /* Order form */
  function normalizePhone(value) {
    var v = String(value || "").replace(/[\s\-()]/g, "");
    if (v.indexOf("+98") === 0) v = "0" + v.slice(3);
    if (v.indexOf("0098") === 0) v = "0" + v.slice(4);
    return v;
  }

  function isValidPhone(value) {
    var v = normalizePhone(value);
    return /^09\d{9}$/.test(v);
  }

  function buildRepDesc(arriveVal, noteVal) {
    var parts = [];
    if (arriveVal) parts.push("ساعت رسیدن: " + arriveVal);
    if (noteVal) parts.push(noteVal);
    return parts.join(" | ");
  }

  function persianDigitsToEnglish(str) {
    return String(str || "").replace(/[۰-۹]/g, function (d) {
      return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d));
    }).replace(/[٠-٩]/g, function (d) {
      return String("٠١٢٣٤٥٦٧٨٩".indexOf(d));
    });
  }

  var form = document.querySelector("[data-order-form]");
  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = form.querySelector("[data-ok]");
      var err = form.querySelector("[data-err]");
      var submitBtn = form.querySelector('[type="submit"]');
      if (ok) ok.hidden = true;
      if (err) err.hidden = true;

      var honeypot = form.querySelector('[name="website"]');
      if (honeypot && honeypot.value) {
        if (ok) { ok.hidden = false; ok.textContent = "سفارش ثبت شد."; }
        return;
      }

      var cart = loadCart();
      if (!cart.length) {
        if (err) {
          err.hidden = false;
          err.textContent = "سبد خرید خالی است. اول از منو انتخاب کن.";
        }
        return;
      }

      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      var nameInput = form.querySelector('[name="name"]');
      var phone = form.querySelector('[name="phone"]');
      var arriveInput = form.querySelector('[name="arrive"]');
      var noteInput = form.querySelector('[name="note"]');
      var phoneVal = phone ? persianDigitsToEnglish(phone.value) : "";

      if (phone && !isValidPhone(phoneVal)) {
        if (err) {
          err.hidden = false;
          err.textContent = "شماره موبایل را درست وارد کن (مثل ۰۹۱۲۱۲۳۴۵۶۷).";
        }
        phone.focus();
        return;
      }

      try {
        var last = Number(localStorage.getItem(RATE_KEY) || 0);
        if (Date.now() - last < RATE_MS) {
          if (err) {
            err.hidden = false;
            err.textContent = "یک سفارش تازه ثبت شده. کمی صبر کن و دوباره بزن.";
          }
          return;
        }
      } catch (ex) {}

      var basket = cart.map(function (line) {
        return {
          product_id: line.id,
          product_count: Number(line.qty) || 1
        };
      });

      var payload = {
        shop_id: SHOP_ID,
        name: nameInput ? String(nameInput.value || "").trim() : "",
        phone: normalizePhone(phoneVal),
        rep_desc: buildRepDesc(
          arriveInput ? arriveInput.value : "",
          noteInput ? String(noteInput.value || "").trim() : ""
        ),
        basket: basket
      };

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.setAttribute("aria-busy", "true");
      }

      fetch(ORDER_API, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (res) {
          return res.text().then(function (text) {
            var data = null;
            try {
              data = text ? JSON.parse(text) : null;
            } catch (parseErr) {
              data = null;
            }
            return { httpOk: res.ok, status: res.status, data: data };
          });
        })
        .then(function (out) {
          if (!out.data || !out.data.ok) {
            var msg = "ثبت سفارش ناموفق بود. دوباره تلاش کن.";
            if (!out.data) {
              msg = out.status === 404
                ? "سرور سفارش در دسترس نیست. سایت را با npm run dev اجرا کن."
                : "پاسخ نامعتبر از سرور سفارش. دوباره تلاش کن.";
            } else if (out.data.error === "empty_basket") {
              msg = "سبد خرید خالی است.";
            } else if (out.data.error === "upstream_failed") {
              msg = "ارتباط با سیستم رستوران برقرار نشد.";
            } else if (out.data.error === "missing_fields") {
              msg = "نام و موبایل را کامل وارد کن.";
            }
            if (err) {
              err.hidden = false;
              err.textContent = msg;
              err.focus();
            }
            return;
          }

          try { localStorage.setItem(RATE_KEY, String(Date.now())); } catch (ex) {}
          saveCart([]);
          form.reset();
          if (arrive) {
            var d2 = new Date(Date.now() + 35 * 60000);
            arrive.value =
              String(d2.getHours()).padStart(2, "0") +
              ":" +
              String(d2.getMinutes()).padStart(2, "0");
          }
          if (ok) {
            ok.hidden = false;
            ok.textContent = "سفارشت در سیستم رستوران ثبت شد. وقتی برسی آماده‌ست.";
            ok.focus();
          }
          toast("سفارش در ویترین ثبت شد");
        })
        .catch(function () {
          if (err) {
            err.hidden = false;
            err.textContent = "خطای شبکه. اتصال اینترنت یا سرور را بررسی کن.";
            err.focus();
          }
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.removeAttribute("aria-busy");
          }
        });
    });
  }

  syncCartUI();
  loadLiveMenu();
})();
