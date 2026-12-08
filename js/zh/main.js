/* Собрано командой node tools/i18n.mjs из js/main.js — не редактируйте вручную. */
/* =========================================================
   main.js — общие функции сайта.
   Сайт статический: никаких отправок на сервер, счётчиков и трекеров.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Язык страницы ----------
     Русская версия лежит в корне сайта, английская — в /en/, китайская — в /zh/.
     Тексты этого файла для них переведены в js/en/ и js/zh/ (собираются командой node tools/i18n.mjs). */
  var LANG = (function () {
    var l = String(document.documentElement.getAttribute("lang") || "ru").toLowerCase();
    return l.indexOf("zh") === 0 ? "zh" : l.indexOf("en") === 0 ? "en" : "ru";
  })();
  var LOCALE = { ru: "ru-RU", en: "en-GB", zh: "zh-CN" }[LANG];

  /* Корень сайта — по адресу этого файла: картинки, которые подставляет скрипт, должны находиться и из /en/, и из /zh/ */
  var ROOT = (function () {
    var s = document.currentScript, src = s && s.src;
    if (!src) {
      var list = document.getElementsByTagName("script");
      for (var i = list.length - 1; i >= 0; i--) if (/\/js\/(?:[a-z]{2}\/)?main\.js/.test(list[i].src)) { src = list[i].src; break; }
    }
    var m = /^(.*\/)js\/(?:[a-z]{2}\/)?main\.js(?:[?#].*)?$/.exec(src || "");
    return m ? m[1] : "";
  })();

  /* ---------- Утилиты ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  /* Китайское название рядом с переведённым. На китайской версии переведённое название уже китайское — второй раз не показываем.
     sep — разделитель после названия (по умолчанию название идёт после пробела, приглушённым). */
  function zhName(zh, sep) {
    if (LANG === "zh" || !zh) return "";
    return sep ? '<span lang="zh-Hans" translate="no">' + esc(zh) + "</span>" + sep : ' <span class="muted" lang="zh-Hans" translate="no">' + esc(zh) + "</span>";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function get(obj, path) {
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }
  function filled(v) {
    if (v == null) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "string") return v.trim() !== "";
    return true;
  }

  /* Поле в config.js может быть строкой (одна на все языки сайта) или объектом { ru: "…", en: "…", zh: "…" }.
     Если перевода на язык страницы нет, показывается русский текст: лучше показать сведения, чем спрятать их. */
  function isLangObj(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    var keys = Object.keys(v);
    return keys.length > 0 && keys.every(function (k) { return k === "ru" || k === "en" || k === "zh"; });
  }
  function localize(o) {
    if (Array.isArray(o)) return o.map(localize);
    if (isLangObj(o)) {
      var order = [LANG, "ru", "en", "zh"];
      for (var i = 0; i < order.length; i++) if (filled(o[order[i]])) return o[order[i]];
      return "";
    }
    if (o && typeof o === "object") {
      var r = {};
      Object.keys(o).forEach(function (k) { r[k] = localize(o[k]); });
      return r;
    }
    return o;
  }

  var CFG = localize(window.SITE_CONFIG || {});
  var DATA = window.SITE_DATA || {};
  var PLACEHOLDER = "待确认";
  function placeholder(text) {
    return '<span class="placeholder-value">' + esc(text || PLACEHOLDER) + "</span>";
  }
  function cfgHtml(path, emptyText) {
    var v = get(CFG, path);
    if (!filled(v)) return placeholder(emptyText);
    return esc(Array.isArray(v) ? v.join(", ") : v);
  }
  function formatDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return esc(iso);
    return d.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
  }
  function statusBadge(status) {
    var label = (DATA.statusLabels || {})[status] || (DATA.statusLabels || {}).PENDING || "信息核实中";
    return '<span class="badge badge--' + esc(status || "PENDING") + '">' + esc(label) + "</span>";
  }
  function verifyLine(v) {
    v = v || { status: "PENDING" };
    var date = v.date ? "最近核实：" + formatDate(v.date) : "核实日期：尚未核实";
    return '<p class="verify-line">' + statusBadge(v.status) + " " + date + (v.source ? ' · <a href="' + esc(v.source) + '">来源</a>' : "") + "</p>";
  }
  function store(key, value) {
    try {
      if (value === undefined) return JSON.parse(sessionStorage.getItem(key) || "null");
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch (e) { return null; }
  }

  /* ---------- Уведомление ----------
     Видимая плашка — для глаз; для экранного диктора — отдельная «живая» область, созданная заранее:
     если область появляется вместе с текстом, первое сообщение («Скопировано») часто не озвучивается. */
  var toastTimer, liveTimer;
  function liveRegion() {
    var r = $("#site-live");
    if (!r) {
      r = document.createElement("div");
      r.id = "site-live"; r.className = "visually-hidden"; r.setAttribute("role", "status"); r.setAttribute("aria-live", "polite");
      document.body.appendChild(r);
    }
    return r;
  }
  function toast(msg) {
    var el = $("#site-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "site-toast"; el.className = "toast"; el.setAttribute("aria-hidden", "true");
      document.body.appendChild(el);
    }
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, Math.max(3500, msg.length * 65));
    var live = liveRegion();
    live.textContent = "";
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { live.textContent = msg; }, 120);
  }

  /* ---------- Встроенный браузер приложения ----------
     Ссылки из Telegram, WhatsApp, Instagram, WeChat часто открываются внутри приложения.
     Там нередко не работают печать и сохранение файлов — подсказываем, что делать. */
  var UA = navigator.userAgent || "";
  var IN_APP = /; wv\)|FBAN|FBAV|Instagram|MicroMessenger|Telegram|WhatsApp|Line\//i.test(UA) ||
    (/iPhone|iPad|iPod/.test(UA) && !/Safari\//.test(UA));
  var OPEN_IN_BROWSER = "请在常用浏览器（Chrome、Safari）中打开本页：菜单“⋮”或“…”→“在浏览器中打开”";

  /* ---------- Копирование ---------- */
  function copyText(text) {
    function fallback() {
      return new Promise(function (resolve, reject) {
        var ta = document.createElement("textarea");
        ta.value = text;
        // 16px — чтобы iOS не увеличивал страницу; выделение через Range — иначе iOS ничего не выделяет
        ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px;";
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        try {
          var range = document.createRange(); range.selectNodeContents(ta);
          var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
          ta.setSelectionRange(0, text.length);
        } catch (e) { /* старые браузеры: достаточно select() */ }
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error("copy failed"));
      });
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(fallback);
    }
    return fallback();
  }

  /* ---------- Модальное окно ---------- */
  var modalEl, lastFocus;
  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.className = "modal"; modalEl.hidden = true;
    modalEl.innerHTML =
      '<div class="modal-backdrop" data-modal-close></div>' +
      '<div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<div class="modal-head"><h2 id="modal-title"></h2>' +
      '<button type="button" class="modal-close" data-modal-close aria-label="关闭">×</button></div>' +
      '<div class="modal-body" tabindex="-1"></div></div>';
    document.body.appendChild(modalEl);
    modalEl.addEventListener("click", function (e) {
      if (e.target.closest("[data-modal-close]")) closeModal();
    });
    modalEl.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeModal(); return; }
      if (e.key === "Tab") {
        var f = $$('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])', modalEl)
          .filter(function (n) { return n.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    return modalEl;
  }
  function openModal(title, html, variant) {
    var m = ensureModal();
    lastFocus = document.activeElement;
    $(".modal-dialog", m).className = "modal-dialog" + (variant ? " modal-dialog--" + variant : "");
    $("#modal-title", m).textContent = title;
    var body = $(".modal-body", m);
    body.innerHTML = html; body.scrollTop = 0;
    m.hidden = false;
    document.documentElement.classList.add("modal-open");
    externalLinks(m);
    $(".modal-close", m).focus();
  }
  function closeModal() {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    document.documentElement.classList.remove("modal-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- Внешние ссылки ---------- */
  function externalLinks(root) {
    $$('a[href^="http"]', root).forEach(function (a) {
      if (a.host === location.host) return;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      if (!a.querySelector(".visually-hidden")) {
        var s = document.createElement("span"); s.className = "visually-hidden"; s.textContent = "（在新标签页中打开）";
        a.appendChild(s);
      }
    });
  }

  /* ---------- Навигация ---------- */
  function closeLangMenus(except) {
    $$(".lang-switch[open]").forEach(function (d) { if (d !== except) d.open = false; });
  }
  function initNav() {
    var btn = $(".nav-toggle"), nav = $("#site-nav"), header = $(".site-header");
    if (!btn || !nav) return;
    function setOpen(open) {
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "关闭" : "菜单";
      nav.classList.toggle("is-open", open);
      if (header) header.classList.toggle("menu-open", open);
      if (open) closeLangMenus();
    }
    btn.addEventListener("click", function () { setOpen(btn.getAttribute("aria-expanded") !== "true"); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open") && !$(".lang-switch[open]")) { setOpen(false); btn.focus(); }
    });
  }

  /* Переключатель языка: закрывается щелчком мимо и клавишей Esc.
     Если открыт раздел страницы (#якорь), переходим к тому же разделу на другом языке: якоря во всех версиях одинаковые. */
  function initLangSwitch() {
    var all = $$(".lang-switch");
    if (!all.length) return;
    all.forEach(function (d) {
      d.addEventListener("toggle", function () { if (d.open) closeLangMenus(d); });
    });
    document.addEventListener("click", function (e) {
      all.forEach(function (d) { if (d.open && !d.contains(e.target)) d.open = false; });
      var a = e.target.closest && e.target.closest("a[data-lang]");
      if (a && location.hash && a.getAttribute("href").indexOf("#") === -1) a.setAttribute("href", a.getAttribute("href") + location.hash);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      all.forEach(function (d) {
        if (!d.open) return;
        d.open = false;
        var s = $("summary", d);
        if (s) s.focus();
      });
    });
  }

  /* ---------- Подстановка данных из config.js ---------- */
  function applyConfig() {
    $$("[data-cfg]").forEach(function (el) {
      var v = get(CFG, el.getAttribute("data-cfg"));
      if (filled(v)) el.textContent = Array.isArray(v) ? v.join(", ") : v;
    });
    $$("[data-cfg-if]").forEach(function (el) { el.hidden = !filled(get(CFG, el.getAttribute("data-cfg-if"))); });
    $$("[data-cfg-unless]").forEach(function (el) { el.hidden = filled(get(CFG, el.getAttribute("data-cfg-unless"))); });
    $$("[data-cfg-free]").forEach(function (el) {
      var f = get(CFG, "consultation.isFree");
      if (f === true) el.textContent = "首次咨询免费。";
      else if (f === false) el.innerHTML = "首次咨询收费。" + cfgHtml("consultation.priceNote", "费用待确认");
    });
    $$("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
    var addr = siteAddress();
    $$("[data-site-url]").forEach(function (el) { if (addr) el.textContent = addr; });
  }

  function contactLinks() {
    var c = CFG.contacts || {}, list = [];
    if (filled(c.whatsapp)) list.push({ key: "whatsapp", label: "WhatsApp 联系", href: "https://wa.me/" + String(c.whatsapp).replace(/\D/g, "") });
    if (filled(c.telegram)) list.push({ key: "telegram", label: "Telegram 联系", href: "https://t.me/" + String(c.telegram).replace(/^@/, "") });
    if (filled(c.phone)) list.push({ key: "phone", label: "致电：" + c.phone, href: "tel:" + String(c.phone).replace(/[^\d+]/g, "") });
    if (filled(c.email)) list.push({ key: "email", label: "发送邮件", href: "mailto:" + c.email });
    return list;
  }

  /* ---------- Фотографии ----------
     Все фотографии на сайте — со свободными лицензиями (Wikimedia Commons); авторы и лицензии — в data.js → photos.
     Подпись с автором и лицензией — условие лицензии: её нельзя убирать. */
  function photo(key) { return (DATA.photos || {})[key] || null; }
  function photoSrc(key, w) { return ROOT + "images/photos/" + key + "-" + w + ".jpg"; }
  function photoImg(key, sizes, decorative) {
    var p = photo(key);
    if (!p || !p.sizes || !p.sizes.length) return "";
    var first = p.sizes[0];
    return '<img src="' + esc(photoSrc(key, first[0])) + '" srcset="' +
      p.sizes.map(function (s) { return esc(photoSrc(key, s[0])) + " " + s[0] + "w"; }).join(", ") +
      '" sizes="' + esc(sizes || "100vw") + '" width="' + first[0] + '" height="' + first[1] + '" alt="' + (decorative ? "" : esc(p.alt)) + '" loading="lazy" decoding="async">';
  }
  function photoCredit(key) {
    var p = photo(key);
    if (!p) return "";
    var author = /[㐀-鿿]/.test(p.author) ? '<span lang="zh" translate="no">' + esc(p.author) + "</span>" : esc(p.author);
    return "图片：" + author + (p.modified ? " (" + esc(p.modified) + ")" : "") +
      ', <a href="' + esc(p.licenseUrl) + '">' + esc(p.license) + '</a>, <a href="' + esc(p.source) + '">Wikimedia Commons</a>';
  }

  /* ---------- Официальный адрес и каналы связи (защита от подделок) ---------- */
  function siteAddress() {
    return String(CFG.siteUrl || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  }
  var CHANNEL_LABELS = { whatsapp: "WhatsApp", telegram: "Telegram", wechat: "WeChat", phone: "电话", email: "E-mail", instagram: "Instagram", site: "网站", other: "联系渠道" };
  function officialChannels() {
    var c = CFG.contacts || {}, list = [];
    if (filled(c.whatsapp)) list.push({ type: "whatsapp", value: c.whatsapp });
    if (filled(c.telegram)) list.push({ type: "telegram", value: "@" + String(c.telegram).replace(/^@/, "") });
    if (filled(c.wechat)) list.push({ type: "wechat", value: c.wechat });
    if (filled(c.phone)) list.push({ type: "phone", value: c.phone });
    if (filled(c.emergencyLine)) list.push({ type: "phone", value: c.emergencyLine, owner: "学生紧急热线" });
    if (filled(c.email)) list.push({ type: "email", value: c.email });
    (get(CFG, "authenticity.channels") || []).forEach(function (ch) {
      if (ch && filled(ch.value)) list.push({ type: ch.type || "other", value: String(ch.value), owner: ch.owner || "" });
    });
    return list;
  }
  function digitsOf(s) { return String(s).replace(/\D/g, ""); }
  function handleOf(s) {
    return String(s).trim().toLowerCase()
      .replace(/^https?:\/\//, "").replace(/^(www\.)?(t\.me|telegram\.me|wa\.me|instagram\.com)\//, "")
      .replace(/^@/, "").replace(/[\/?#].*$/, "");
  }
  /* Номер сравнивается строго. С «+» или «00» — целиком, с кодом страны.
     Без кода — по концу номера (не короче 8 цифр), с учётом «8» или «0» в начале местного формата. */
  function sameChannel(input, ch) {
    var raw = String(input).trim();
    if (/^[\s()+\-.\d]+$/.test(raw)) {
      var a = digitsOf(raw), b = digitsOf(ch.value);
      if (a.length < 8 || b.length < 8 || !/^[\s()+\-.\d]+$/.test(String(ch.value).trim())) return false;
      if (/^(\+|00)/.test(raw)) return a.replace(/^00/, "") === b;
      return [a, /^[08]/.test(a) ? a.slice(1) : null].some(function (c) {
        return c && c.length >= 8 && b.slice(-c.length) === c;
      });
    }
    var h = handleOf(raw);
    return h !== "" && h === handleOf(ch.value);
  }

  /* ---------- Рендеры по data-render ---------- */
  var renderers = {};

  renderers["contact-buttons"] = function (el) {
    var links = contactLinks();
    var wechat = get(CFG, "contacts.wechat");
    if (!links.length && !filled(wechat)) {
      if (el.hasAttribute("data-quiet")) return; // на главной остаётся короткий текст из разметки
      el.innerHTML = '<div class="note note--neutral"><span class="note-title">联系方式将在确认后公布</span>' +
        "联系渠道（WhatsApp、Telegram、微信、电话）将在机构确认后列在这里。号码经核实后再公布。</div>";
      return;
    }
    el.innerHTML = '<div class="btn-row btn-row--stack">' + links.map(function (l, i) {
      return '<a class="btn ' + (i === 0 ? "btn-primary" : "btn-secondary") + '" href="' + esc(l.href) + '">' + esc(l.label) + "</a>";
    }).join("") + "</div>" +
      (filled(wechat) ? '<p class="small muted" style="margin-top:12px">WeChat ID: <strong>' + esc(wechat) + "</strong></p>" : "");
    externalLinks(el);
  };

  renderers["company-table"] = function (el) {
    var rows = [
      ["法人名称", "company.legalName"],
      ["注册号", "company.registrationNumber"],
      ["注册国家与注册机关", null],
      ["成立年份", "company.foundedYear"],
      ["相关领域经验", "company.yearsOfService"],
      ["办公地址", "company.officeAddress"],
      ["在华工作人员", "company.chinaPresence"],
      ["收款方", "company.paymentRecipient"],
      ["执照与许可", "company.licenses"]
    ];
    el.innerHTML = '<dl class="kv">' + rows.map(function (r) {
      var val;
      if (!r[1]) {
        var a = get(CFG, "company.registrationCountry"), b = get(CFG, "company.registrationAuthority");
        val = filled(a) || filled(b) ? esc([a, b].filter(filled).join(", ")) : placeholder();
      } else val = cfgHtml(r[1]);
      return "<div><dt>" + esc(r[0]) + "</dt><dd>" + val + "</dd></div>";
    }).join("") + "</dl>" +
      (filled(get(CFG, "company.registrationCheckUrl"))
        ? '<p style="margin-top:12px"><a class="link-arrow" href="' + esc(CFG.company.registrationCheckUrl) + '">在官方登记系统中核实注册信息</a></p>' : "");
    externalLinks(el);
  };

  renderers["services-list"] = function (el) {
    var s = CFG.services || {};
    var items = [
      ["接机", filled(s.airportPickupCities) ? "城市：" + esc(s.airportPickupCities.join(", ")) + (filled(s.airportPickupRules) ? ". " + esc(s.airportPickupRules) : "") : ""],
      ["抵达后最初几天的协助", esc(s.arrivalSupport || "")],
      ["就医协助", esc(s.medicalAssistance || "")],
      ["报到注册协助", esc(s.enrollmentSupport || "")],
      ["录取后跟进服务期限", esc(s.followUpPeriod || "")],
      ["紧急情况处理流程", esc(s.emergencyProcedure || "")],
      ["家长如何获得信息", esc(s.parentReporting || "")],
      ["如果更换顾问", esc(s.handover || "")],
      ["额外收费服务", esc(s.extraPaidServices || "")]
    ];
    el.innerHTML = '<dl class="kv">' + items.map(function (r) {
      return "<div><dt>" + esc(r[0]) + "</dt><dd>" + (r[1] ? r[1] : placeholder("待机构确认")) + "</dd></div>";
    }).join("") + "</dl>";
  };

  renderers["pickup-cities"] = function (el) {
    var cities = get(CFG, "services.airportPickupCities");
    el.innerHTML = filled(cities) ? esc(cities.join(", ")) : placeholder("城市名单待确认");
  };

  renderers["proof-docs"] = function (el) {
    var docs = [
      ["registration", "机构注册文件"],
      ["contract", "服务合同样本"],
      ["quote", "费用测算样本"],
      ["progressReport", "进度报告样本"],
      ["application", "申请材料样本（已删除个人信息）"]
    ];
    el.innerHTML = '<ul class="plain-list">' + docs.map(function (d) {
      var doc = get(CFG, "proofDocuments." + d[0]) || {};
      var body = filled(doc.url)
        ? '<a class="btn btn-secondary btn-small" href="' + esc(doc.url) + '">打开文件</a>' + (filled(doc.note) ? '<p class="small muted" style="margin:8px 0 0">' + esc(doc.note) + "</p>" : "")
        : statusBadge("CLIENT_INPUT") + '<p class="small muted" style="margin:6px 0 0">将发布删除个人信息后的真实文件。样本不会伪造，也不会“为了举例”而编造。</p>';
      return '<li class="card" style="margin-bottom:12px"><h3 style="font-size:1.05rem">' + esc(d[1]) + "</h3>" + body + "</li>";
    }).join("") + "</ul>";
    externalLinks(el);
  };

  renderers["cases"] = function (el) {
    var limit = parseInt(el.getAttribute("data-limit"), 10) || 99;
    var cases = (CFG.cases || []).filter(function (c) { return c && c.consent === true; }).slice(0, limit);
    if (!cases.length) {
      if (el.hasAttribute("data-quiet")) { el.hidden = true; return; } // на главной, пока историй нет, ничего не показываем: о согласии сказано в блоке «Университеты»
      el.innerHTML = '<div class="note note--neutral"><span class="note-title">学生故事尚未发布</span>' +
        "我们只发布真实的故事，并且必须取得学生（未成年学生须取得家长）的书面同意。在取得同意之前，这一栏会保持空白——我们不发布虚构的评价。</div>";
      return;
    }
    el.innerHTML = (el.hasAttribute("data-quiet") ? '<div class="block-sub"><h3>学生故事</h3><p>经学生和家长书面同意后发布。</p></div>' : "") + '<div class="grid grid-2">' + cases.map(function (c) {
      return '<article class="card"><h3>' + esc(c.title) + '</h3><p class="small muted">' + esc([c.year, c.country, c.program].filter(filled).join(" · ")) + "</p><p>" + esc(c.text) + "</p></article>";
    }).join("") + "</div>";
  };

  /* --- Главная: сведения об организации (только заполненные; пустые не показываем как «факты») --- */
  renderers["profile-facts"] = function (el) {
    var rows = [
      ["法人主体", "company.legalName"],
      ["成立年份", "company.foundedYear"],
      ["来华留学领域经验", "company.yearsOfService"],
      ["办公室", "company.officeCity"],
      ["在华工作人员", "company.chinaPresence"],
      ["咨询语言", "consultation.languages"]
    ].filter(function (r) { return filled(get(CFG, r[1])); });
    if (!rows.length) {
      if (el.hasAttribute("data-quiet")) return; // на главной остаётся короткий текст из разметки
      el.innerHTML = '<div class="note note--neutral"><span class="note-title">机构信息将在文件核实后显示在这里</span>' +
        "<p>" + statusBadge("CLIENT_INPUT") + "</p><p>法人主体、成立年份和办公地址，只有在附上证明文件后才会公布。" +
        '付款之前，请顾问出示这些文件——这是正常要求，对方应当坦然回应。<a href="about.html#entity">具体核实哪些内容</a></p></div>';
      return;
    }
    el.innerHTML = '<dl class="kv">' + rows.map(function (r) {
      return "<div><dt>" + esc(r[0]) + "</dt><dd>" + cfgHtml(r[1]) + "</dd></div>";
    }).join("") + '</dl><p style="margin-top:14px"><a class="link-arrow" href="about.html#entity">全部机构信息及核实方法</a></p>';
  };

  /* --- Команда (config.js → about.team). Пусто — остаётся запасной текст из разметки --- */
  renderers["team"] = function (el) {
    var list = (get(CFG, "about.team") || []).filter(function (m) { return m && filled(m.name); });
    if (!list.length) return;
    el.innerHTML = '<ul class="team-list">' + list.map(function (m) {
      var langs = Array.isArray(m.languages) ? m.languages.join(", ") : m.languages;
      return "<li><strong>" + esc(m.name) + "</strong>" + (filled(m.role) ? "<span>" + esc(m.role) + "</span>" : "") +
        (filled(langs) ? '<span class="muted">' + esc(langs) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  };

  /* --- Этапы истории организации (config.js → about.milestones). Пусто — блок не показывается --- */
  renderers["milestones"] = function (el) {
    var list = (get(CFG, "about.milestones") || []).filter(function (m) { return m && filled(m.year) && filled(m.text); });
    if (!list.length) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<ol class="timeline">' + list.map(function (m) {
      return '<li><span class="timeline-year">' + esc(m.year) + "</span>" + esc(m.text) + "</li>";
    }).join("") + "</ol>";
  };

  /* --- Университеты с фотографиями: полка на главной --- */
  renderers["uni-shelf"] = function (el) {
    var limit = parseInt(el.getAttribute("data-limit"), 10) || 99;
    var hx = el.getAttribute("data-heading") === "h4" ? "h4" : "h3";
    var list = (DATA.universities || []).filter(function (u) { return u.photo && photo(u.photo); }).slice(0, limit);
    if (!list.length) return;
    el.innerHTML = '<ul class="shelf">' + list.map(function (u) {
      var city = (DATA.cities || {})[u.city] || {};
      return '<li class="tile-photo">' + photoImg(u.photo, "(min-width: 60em) 340px, (min-width: 40em) 46vw, 78vw", true) +
        '<div class="tile-photo-body"><' + hx + '><a class="tile-link" href="universities.html#uni-' + esc(u.id) + '">' + esc(u.nameRu) + "</a></" + hx + ">" +
        '<p class="zh">' + zhName(u.nameZh, " · ") + esc(city.nameRu || "") + "</p>" +
        "<p>" + esc(u.strengths.slice(0, 3).join(", ")) + "</p>" +
        '<p class="credit">' + photoCredit(u.photo) + "</p></div></li>";
    }).join("") + "</ul>";
    externalLinks(el);
  };

  /* --- «О нас»: откуда фотографии на сайте --- */
  renderers["photo-credits"] = function (el) {
    var p = DATA.photos || {};
    el.innerHTML = '<ul class="credits-list">' + Object.keys(p).map(function (k) {
      return "<li><strong>" + esc(p[k].alt) + "</strong><br>" + photoCredit(k) + "</li>";
    }).join("") + "</ul>";
    externalLinks(el);
  };

  /* --- Официальный адрес сайта: совпадает ли он с адресом открытой страницы --- */
  renderers["address-check"] = function (el) {
    var official = siteAddress();
    var local = location.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])?$/.test(location.hostname);
    if (!official || local) { el.hidden = true; return; }
    var host = official.split("/")[0].toLowerCase(), path = official.slice(host.length).replace(/\/+$/, "");
    var hereHost = location.hostname.toLowerCase().replace(/^www\./, "");
    var samePath = !path || location.pathname === path || location.pathname.indexOf(path + "/") === 0;
    var ok = hereHost === host.replace(/^www\./, "") && samePath;
    el.hidden = false;
    el.className = "check-result " + (ok ? "check-result--ok" : "check-result--bad");
    el.innerHTML = ok
      ? "<p><strong>本页地址与官方地址一致。</strong></p>"
      : "<p><strong>本页地址与官方地址不同。</strong></p><p>当前打开的是：" + esc(location.hostname) +
        "。官方地址：" + esc(official) + "。如果您是通过消息中的链接打开的，请关闭页面，手动输入官方地址。核实地址之前，不要发送任何材料或钱款。</p>";
  };

  /* --- Проверка номера или аккаунта: наш ли это канал --- */
  renderers["channel-check"] = function (el) {
    var list = officialChannels();
    el.innerHTML = '<form class="channel-check-form" novalidate>' +
      '<div class="field"><label for="cc-input">联系您的号码、账号或 ID<span class="field-hint">例如：+7 701 123 45 67、@name、微信号或邮箱</span></label>' +
      '<input type="text" id="cc-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<button type="submit" class="btn btn-primary">查询</button></form>' +
      '<div class="check-result" id="cc-result" role="status" aria-live="polite"></div>' +
      '<p class="small muted" style="margin:14px 0 0">查询只在您的浏览器中进行：输入的内容不会发送到任何地方。</p>' +
      '<h4 class="channel-list-title">官方渠道</h4>' +
      (list.length
        ? '<ul class="channel-list">' + list.map(function (c) {
            return "<li><span>" + esc(CHANNEL_LABELS[c.type] || CHANNEL_LABELS.other) + (c.owner ? " · " + esc(c.owner) : "") + "</span><strong>" + esc(c.value) + "</strong></li>";
          }).join("") + "</ul>"
        : '<p class="muted" style="margin:0">' + statusBadge("CLIENT_INPUT") + "官方渠道名单将在机构确认后公布在这里。</p>");
    var form = $(".channel-check-form", el), input = $("#cc-input", el), out = $("#cc-result", el);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.trim();
      out.className = "check-result";
      if (!v) { input.focus(); out.innerHTML = ""; return; }
      if (/^[\s()+\-.\d]+$/.test(v) && digitsOf(v).length < 8) {
        out.className = "check-result check-result--none";
        out.innerHTML = "<p><strong>请输入完整号码——包括国家代码。</strong></p>";
        return;
      }
      if (!list.length) {
        out.className = "check-result check-result--none";
        out.innerHTML = "<p><strong>官方渠道名单正在准备中，稍后即可在这里查询渠道。</strong></p>" +
          "<p>名单公布之前，请在看到写有法人信息的合同并与注册文件核对之后，再汇款和提交材料。</p>";
        return;
      }
      var hit = list.filter(function (c) { return sameChannel(v, c); })[0];
      if (hit) {
        var label = CHANNEL_LABELS[hit.type] || CHANNEL_LABELS.other;
        var phone = hit.type === "phone" || hit.type === "whatsapp";
        out.className = "check-result check-result--ok";
        out.innerHTML = "<p><strong>这是我们的官方渠道：" + esc(label) + " " + esc(hit.value) + ".</strong></p>" +
          (phone
            ? "<p>来电显示的号码可以伪造。如果对方要求付款，请自己拨打名单中的号码回电确认。</p>"
            : "<p>请确认对方确实是通过 " + esc(label) + " 联系您的：在其他应用里，同样的名字可能属于任何人。</p>") +
          "<p>请只按已签合同中的收款信息支付服务费。</p>";
      } else {
        out.className = "check-result check-result--bad";
        out.innerHTML = "<p><strong>这个号码或账号不在官方渠道名单中。</strong></p>" +
          "<p>不要通过它发送钱款、材料或短信验证码。请通过下方名单中的任一渠道联系我们，并转发您收到的消息。</p>";
      }
    });
  };

  renderers["refund-terms"] = function (el) {
    el.innerHTML = '<div class="accordion">' + (DATA.refundCases || []).map(function (c) {
      var text = get(CFG, "refundTerms." + c.id);
      return '<details class="qa" id="refund-' + esc(c.id) + '"><summary>' + esc(c.title) + '</summary><div class="qa-body">' +
        (filled(text)
          ? "<p>" + esc(text) + '</p><p class="small muted">文本摘自现行合同。具有法律效力的是已签署的合同。</p>'
          : statusBadge("CLIENT_INPUT") + '<p style="margin-top:8px">该条款将逐字摘自现行合同后发布。在此之前，请在付款前请顾问向您出示合同中的这一条。</p>') +
        "</div></details>";
    }).join("") + "</div>";
  };

  renderers["service-fee"] = function (el) {
    var f = CFG.fees || {};
    el.innerHTML = '<dl class="kv">' +
      "<div><dt>服务费</dt><dd>" + cfgHtml("fees.serviceFee") + "</dd></div>" +
      "<div><dt>包含内容</dt><dd>" + cfgHtml("fees.included") + "</dd></div>" +
      "<div><dt>不包含内容</dt><dd>" + cfgHtml("fees.notIncluded") + "</dd></div>" +
      "<div><dt>付款阶段</dt><dd>" + cfgHtml("fees.paymentSchedule") + "</dd></div>" +
      "<div><dt>收款方</dt><dd>" + cfgHtml("company.paymentRecipient") + "</dd></div></dl>";
    void f;
  };

  renderers["scholarships"] = function (el) {
    var t = DATA.scholarshipTypes || {};
    el.innerHTML = '<div class="grid grid-2 grid--start">' + Object.keys(t).map(function (k) {
      var s = t[k];
      return '<article class="card card--accent"><h3>' + esc(s.name) + '</h3><dl class="dl-grid">' +
        "<div><dt>适用对象</dt><dd>" + esc(s.who) + "</dd></div>" +
        "<div><dt>申请方式</dt><dd>" + esc(s.how) + "</dd></div>" +
        "<div><dt>条件</dt><dd>" + esc(s.conditions) + "</dd></div></dl>" +
        (s.link ? '<p style="margin-top:10px"><a href="' + esc(s.link) + '">官方平台</a></p>' : "") +
        verifyLine({ status: "PENDING" }) + "</article>";
    }).join("") + "</div>";
    externalLinks(el);
  };

  /* --- Вопросы и ответы --- */
  renderers["faq"] = function (el) {
    var cats = DATA.faqCategories || {}, items = DATA.faq || [];
    var html = '<div class="field"><label for="faq-search">搜索问题</label>' +
      '<input type="search" id="faq-search" placeholder="例如：签证、HSK、宿舍" autocomplete="off"></div>' +
      '<div class="filter-bar" role="group" aria-label="问题主题">' +
      '<button type="button" class="chip" data-cat="all" aria-pressed="true">全部问题</button>' +
      Object.keys(cats).map(function (k) { return '<button type="button" class="chip" data-cat="' + k + '" aria-pressed="false">' + esc(cats[k]) + "</button>"; }).join("") +
      '</div><p class="small muted" id="faq-count" aria-live="polite"></p><div class="accordion" id="faq-list">' +
      items.map(function (f, i) {
        return '<details class="qa" id="faq-' + esc(f.id) + '" data-cat="' + esc(f.cat) + '"><summary>' + (i + 1) + ". " + esc(f.q) + "</summary>" +
          '<div class="qa-body"><p class="qa-short">' + esc(f.a) + "</p>" + f.body +
          (f.policy ? verifyLine(f.verify) : "") +
          (f.links && f.links.length ? '<p class="small">' + f.links.map(function (l) { return '<a href="' + esc(l.href) + '">' + esc(l.text) + "</a>"; }).join(" · ") + "</p>" : "") +
          "</div></details>";
      }).join("") + '</div><p id="faq-empty" class="note note--neutral" hidden>没有找到相关内容。请换个词试试，或<a href="contact.html">向顾问提问</a>。</p>';
    el.innerHTML = html;
    externalLinks(el);

    var activeCat = "all";
    var search = $("#faq-search", el);
    function apply() {
      var q = search.value.trim().toLowerCase(), shown = 0;
      $$("#faq-list > details", el).forEach(function (d) {
        var okCat = activeCat === "all" || d.getAttribute("data-cat") === activeCat;
        var okQ = !q || d.textContent.toLowerCase().indexOf(q) !== -1;
        d.hidden = !(okCat && okQ);
        if (!d.hidden) shown++;
      });
      $("#faq-count", el).textContent = "显示问题：" + shown + " / " + items.length;
      $("#faq-empty", el).hidden = shown !== 0;
    }
    search.addEventListener("input", apply);
    $$(".chip", el).forEach(function (b) {
      b.addEventListener("click", function () {
        activeCat = b.getAttribute("data-cat");
        $$(".chip", el).forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        apply();
      });
    });
    apply();
    function openHash() {
      var id = decodeURIComponent(location.hash.slice(1));
      var d = id && document.getElementById(id);
      if (d && d.tagName === "DETAILS") { d.hidden = false; d.open = true; d.scrollIntoView(); }
    }
    window.addEventListener("hashchange", openHash);
    openHash();
  };

  /* --- Города --- */
  var cityRows = [
    ["costLevel", "生活成本"],
    ["climate", "气候"],
    ["halal", "清真饮食"],
    ["cityTransport", "市内及城际交通"],
    ["transport", "与中亚的交通"],
    ["community", "中亚留学生"],
    ["medical", "医疗与外国人服务"],
    ["suits", "适合人群"],
    ["unis", "推荐名单中的大学"]
  ];
  function cityValue(id, key) {
    var c = DATA.cities[id];
    if (key === "costLevel") {
      return "<strong>" + esc(DATA.costLevelLabels[c.costLevel]) + '</strong><br><span class="small muted">相对估计，每年具体金额核实中。</span>';
    }
    if (key === "unis") {
      var u = (DATA.universities || []).filter(function (x) { return x.city === id; });
      return u.length ? esc(u.map(function (x) { return x.nameRu; }).join("; ")) : '<span class="muted">未列入首批推荐</span>';
    }
    return esc(c[key]);
  }
  renderers["cities-table"] = function (el) {
    var order = DATA.cityOrder || [];
    el.innerHTML = '<div class="city-matrix"><div class="table-wrap" tabindex="0" role="region" aria-label="城市比较，表格可横向滚动"><table class="table-wide" style="min-width:1200px" data-no-stack><thead><tr><th scope="col">比较项</th>' +
      order.map(function (id) { return '<th scope="col">' + esc(DATA.cities[id].nameRu) + zhName(DATA.cities[id].nameZh) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      cityRows.map(function (r) {
        return '<tr><th scope="row">' + esc(r[1]) + "</th>" + order.map(function (id) { return "<td>" + cityValue(id, r[0]) + "</td>"; }).join("") + "</tr>";
      }).join("") + '</tbody></table></div><p class="scroll-hint">表格可左右滑动。</p></div>' +
      // На телефоне вместо широкой таблицы — карточка на каждый город
      '<div class="city-cards accordion">' + order.map(function (id) {
        var c = DATA.cities[id];
        return '<details class="qa"><summary>' + esc(c.nameRu) + zhName(c.nameZh) + '</summary><div class="qa-body"><dl class="kv">' +
          cityRows.map(function (r) { return "<div><dt>" + esc(r[1]) + "</dt><dd>" + cityValue(id, r[0]) + "</dd></div>"; }).join("") +
          "</dl></div></details>";
      }).join("") + "</div>" + verifyLine(DATA.citiesVerify);
  };
  renderers["city-compare"] = function (el) {
    var order = DATA.cityOrder || [];
    function options(sel) { return order.map(function (id) { return '<option value="' + id + '"' + (id === sel ? " selected" : "") + ">" + esc(DATA.cities[id].nameRu) + "</option>"; }).join(""); }
    var saved = store("cityCompare") || ["urumqi", "xian"];
    el.innerHTML = '<div class="form-row"><div class="field"><label for="city-a">第一个城市</label><select id="city-a">' + options(saved[0]) + '</select></div>' +
      '<div class="field"><label for="city-b">第二个城市</label><select id="city-b">' + options(saved[1]) + "</select></div></div>" +
      '<div id="city-compare-out" aria-live="polite"></div>';
    function draw() {
      var a = $("#city-a", el).value, b = $("#city-b", el).value;
      store("cityCompare", [a, b]);
      $("#city-compare-out", el).innerHTML = '<div class="table-wrap"><table><thead><tr><th scope="col">比较项</th><th scope="col">' + esc(DATA.cities[a].nameRu) + '</th><th scope="col">' + esc(DATA.cities[b].nameRu) + "</th></tr></thead><tbody>" +
        cityRows.map(function (r) { return '<tr><th scope="row">' + esc(r[1]) + "</th><td>" + cityValue(a, r[0]) + "</td><td>" + cityValue(b, r[0]) + "</td></tr>"; }).join("") +
        "</tbody></table></div>";
    }
    $("#city-a", el).addEventListener("change", draw);
    $("#city-b", el).addEventListener("change", draw);
    draw();
  };

  /* --- Страны --- */
  renderers["countries"] = function (el) {
    var c = DATA.countries || {}, keys = Object.keys(c), labels = DATA.countryFieldLabels || {};
    el.innerHTML = '<div class="filter-bar" role="group" aria-label="选择国家">' +
      keys.map(function (k, i) { return '<button type="button" class="chip" data-country="' + k + '" aria-pressed="' + (i === 0) + '">' + esc(c[k].name) + "</button>"; }).join("") +
      '</div><div id="country-panel" aria-live="polite"></div>';
    function draw(k) {
      var item = c[k];
      $("#country-panel", el).innerHTML = '<h3>' + esc(item.name) + '</h3><dl class="kv">' + Object.keys(labels).map(function (f) {
        return "<div><dt>" + esc(labels[f]) + "</dt><dd>" + (filled(item[f]) ? esc(item[f]) : '<span class="muted">信息核实中</span>') + "</dd></div>";
      }).join("") + "</dl>" + verifyLine(item.verify);
    }
    $$(".chip", el).forEach(function (b) {
      b.addEventListener("click", function () {
        $$(".chip", el).forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        draw(b.getAttribute("data-country"));
      });
    });
    draw(keys[0]);
  };

  /* --- Халяль по университетам --- */
  renderers["halal-table"] = function (el) {
    var u = DATA.universities || [];
    var cols = ["清真食堂", "清真窗口", "附近可靠的餐馆", "宿舍可做饭"];
    el.innerHTML = '<div class="table-wrap" tabindex="0" role="region" aria-label="各大学清真饮食情况"><table class="table-wide stack-compact"><thead><tr><th scope="col">大学</th>' +
      cols.map(function (c) { return '<th scope="col">' + c + "</th>"; }).join("") + "</tr></thead><tbody>" +
      u.map(function (x) {
        var h = x.halal || {}, keys = ["canteen", "window", "nearby", "cooking"];
        if (!keys.some(function (k) { return filled(h[k]); }))
          return '<tr><th scope="row">' + esc(x.nameRu) + '</th><td colspan="4"><span class="muted">四项均在核实中</span></td></tr>';
        return '<tr><th scope="row">' + esc(x.nameRu) + "</th>" + keys.map(function (k) {
          return "<td>" + (filled(h[k]) ? esc(h[k]) : '<span class="muted">核实中</span>') + "</td>";
        }).join("") + "</tr>";
      }).join("") + '</tbody></table></div><p class="scroll-hint">表格可左右滑动。</p>' + verifyLine({ status: "PENDING" });
  };

  /* --- Таблицы бюджета --- */
  renderers["budget-tables"] = function (el) {
    var items = DATA.budgetItems || [], payee = DATA.payeeLabels || {};
    function amount(it) {
      if (it.id === "service") return filled(get(CFG, "fees.serviceFee")) ? esc(CFG.fees.serviceFee) : placeholder();
      if (it.official) return "金额以大学官网公布为准";
      return '<span class="muted">金额核实中</span>';
    }
    function table(caption, filter, id) {
      return '<h3 id="' + id + '">' + caption + '</h3><div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(caption) + '"><table class="table-mid"><thead><tr><th scope="col">费用项目</th><th scope="col">付给谁</th><th scope="col">金额</th></tr></thead><tbody>' +
        items.filter(filter).map(function (it) {
          return '<tr><th scope="row">' + esc(it.label) + "</th><td>" + esc(payee[it.payee]) + "</td><td>" + amount(it) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    el.innerHTML = table("A. 第一年", function (it) { return it.first; }, "budget-a") +
      '<p class="small muted" style="margin-top:10px">学费和住宿费以大学针对您的专业和年份发布的官方通知为准。</p>' +
      table("B. 之后每年", function (it) { return it.yearly; }, "budget-b") +
      '<h3 id="budget-c" style="margin-top:28px">C. 整个学习期间</h3><p>第一年费用 + 之后每年费用 ×（年数 − 1）。请按有奖学金和没有奖学金两种情况分别计算，因为奖学金既不由您决定，也不由我们决定。如果需要读语言预科，请把这一年也算进去：它会让学习时间整整多出一年。</p>';
  };

  /* --- Калькулятор бюджета семьи --- */
  renderers["budget-calc"] = function (el) {
    var items = DATA.budgetItems || [];
    var saved = store("budgetCalc") || {};
    var inputs = items.map(function (it) {
      var unit = it.yearly ? "每年" : "一次性";
      return '<div class="field"><label for="bc-' + it.id + '">' + esc(it.label) + '<span class="field-hint">USD, ' + unit + "</span></label>" +
        '<input type="number" inputmode="decimal" min="0" step="1" id="bc-' + it.id + '" data-item="' + it.id + '" value="' + esc(saved[it.id] || "") + '"></div>';
    }).join("");
    el.innerHTML = '<form id="budget-form" novalidate><div class="calc-grid">' + inputs + "</div>" +
      '<div class="form-row"><div class="field"><label for="bc-years">学习年限（年）<span class="field-hint">如需语言预科，请包括这一年</span></label>' +
      '<input type="number" id="bc-years" min="1" max="10" step="1" value="' + esc(saved.years || "4") + '"></div>' +
      '<div class="field"><label for="bc-stipend">奖学金每月生活费<span class="field-hint">美元/月；没有请留空</span></label>' +
      '<input type="number" id="bc-stipend" min="0" step="1" value="' + esc(saved.stipend || "") + '"></div></div>' +
      '<fieldset><legend>奖学金涵盖哪些费用（如果您考虑有奖学金的情况）</legend>' +
      [["tuition", "学费"], ["housing", "住宿"], ["insurance", "保险"]].map(function (c) {
        return '<label class="checkbox"><input type="checkbox" data-cover="' + c[0] + '"' + (saved["cover_" + c[0]] ? " checked" : "") + "> " + c[1] + "</label>";
      }).join("") + "</fieldset>" +
      '<p class="field-error" id="bc-error" role="alert"></p>' +
      '<div class="calc-result" aria-live="polite" id="bc-result"></div><p class="small muted" id="bc-filled"></p>' +
      '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" id="bc-copy">复制计算结果</button>' +
      '<button type="button" class="btn btn-quiet btn-small" data-print="#budget">打印</button>' +
      '<button type="button" class="btn btn-quiet btn-small" id="bc-reset">清除</button></div></form>';

    function num(v) { var n = parseFloat(String(v).replace(",", ".")); return isFinite(n) && n >= 0 ? n : 0; }
    function fmt(n) { return Math.round(n).toLocaleString(LOCALE) + " USD"; }
    var last = null;
    function calc() {
      var vals = {}, filledCount = 0, error = "";
      $$("[data-item]", el).forEach(function (inp) {
        var raw = inp.value.trim();
        if (raw !== "") {
          var n = parseFloat(raw.replace(",", "."));
          if (!isFinite(n) || n < 0) { inp.setAttribute("aria-invalid", "true"); error = "金额必须是非负数。"; }
          else { inp.removeAttribute("aria-invalid"); filledCount++; }
        } else inp.removeAttribute("aria-invalid");
        vals[inp.getAttribute("data-item")] = num(raw);
      });
      var yearsRaw = $("#bc-years", el).value, years = Math.round(num(yearsRaw));
      if (!years || years < 1 || years > 10) { error = "请输入 1 到 10 年的学习年限。"; $("#bc-years", el).setAttribute("aria-invalid", "true"); years = years < 1 ? 1 : Math.min(years, 10); }
      else $("#bc-years", el).removeAttribute("aria-invalid");
      var stipend = num($("#bc-stipend", el).value);
      var cover = {};
      $$("[data-cover]", el).forEach(function (c) { cover[c.getAttribute("data-cover")] = c.checked; });

      function yearTotal(first, withSch) {
        return items.reduce(function (sum, it) {
          if (first ? !it.first : !it.yearly) return sum;
          var v = vals[it.id];
          if (withSch && cover[it.id]) v = 0;
          return sum + v;
        }, 0) - (withSch ? stipend * 12 : 0);
      }
      var anySch = cover.tuition || cover.housing || cover.insurance || stipend > 0;
      var y1 = yearTotal(true, false), yN = yearTotal(false, false);
      var total = y1 + yN * (years - 1);
      var y1s = Math.max(0, yearTotal(true, true)), yNs = Math.max(0, yearTotal(false, true));
      var totalS = y1s + yNs * (years - 1);
      $("#bc-error", el).textContent = error;
      $("#bc-result", el).innerHTML =
        '<div class="calc-total"><span>第一年</span><strong>' + fmt(y1) + "</strong></div>" +
        '<div class="calc-total"><span>之后每年</span><strong>' + fmt(yN) + "</strong></div>" +
        '<div class="calc-total"><span>整个学习期间（' + years + " " + (years === 1 ? "年" : years < 5 ? "年" : "年") + "），无奖学金</span><strong>" + fmt(total) + "</strong></div>" +
        (anySch ? '<div class="calc-total" style="background:#1B3A57"><span>整个学习期间（如获得奖学金）</span><strong>' + fmt(totalS) + "</strong></div>" : "");
      $("#bc-filled", el).textContent = "已填写项目：" + filledCount + " / " + items.length +
        (filledCount < items.length ? "。合计不完整——空白项目按 0 计算。" : ".") +
        "计算只在您的浏览器中进行，不会发送到任何地方。";
      var saveObj = { years: yearsRaw, stipend: $("#bc-stipend", el).value };
      $$("[data-item]", el).forEach(function (inp) { saveObj[inp.getAttribute("data-item")] = inp.value; });
      Object.keys(cover).forEach(function (k) { saveObj["cover_" + k] = cover[k]; });
      store("budgetCalc", saveObj);
      last = { vals: vals, years: years, y1: y1, yN: yN, total: total, totalS: anySch ? totalS : null, filledCount: filledCount, stipend: stipend, cover: cover };
    }
    el.addEventListener("input", calc);
    el.addEventListener("change", calc);
    $("#bc-reset", el).addEventListener("click", function () {
      $$("input[type=number]", el).forEach(function (i) { i.value = i.id === "bc-years" ? "4" : ""; });
      $$("[data-cover]", el).forEach(function (c) { c.checked = false; });
      store("budgetCalc", null); calc();
    });
    $("#bc-copy", el).addEventListener("click", function () {
      calc();
      var lines = ["来华留学初步预算（由家庭自行计算，美元）", ""];
      items.forEach(function (it) { lines.push("— " + it.label + (it.yearly ? "（每年）" : "（一次性）") + ": " + (last.vals[it.id] ? Math.round(last.vals[it.id]) : "未填写")); });
      lines.push("", "学习年限：" + last.years, "第一年：" + fmt(last.y1), "之后每年：" + fmt(last.yN), "整个学习期间（无奖学金）：" + fmt(last.total));
      if (last.totalS != null) lines.push("整个学习期间（如获得奖学金）：" + fmt(last.totalS));
      lines.push("", "这只是估算，不是官方费用。最终金额以大学和官方部门的文件为准。");
      copyText(lines.join("\n")).then(function () { toast("计算结果已复制，可以粘贴到消息中"); }, function () { toast("复制失败，请手动选择文本。"); });
    });
    calc();
  };

  /* ---------- Чек-листы ---------- */
  function initChecklists() {
    $$("[data-checklist]").forEach(function (list) {
      var key = "checklist-" + list.getAttribute("data-checklist");
      var saved = store(key) || {};
      var boxes = $$("input[type=checkbox]", list);
      var counter = document.querySelector('[data-checklist-count="' + list.getAttribute("data-checklist") + '"]');
      function update() {
        var st = {}, n = 0;
        boxes.forEach(function (b, i) { st[i] = b.checked; if (b.checked) n++; });
        store(key, st);
        if (counter) counter.textContent = "已商量：" + n + " / " + boxes.length;
      }
      boxes.forEach(function (b, i) { b.checked = !!saved[i]; b.addEventListener("change", update); });
      var reset = document.querySelector('[data-checklist-reset="' + list.getAttribute("data-checklist") + '"]');
      if (reset) reset.addEventListener("click", function () { boxes.forEach(function (b) { b.checked = false; }); update(); });
      update();
    });
  }

  /* ---------- Печать раздела ---------- */
  function initPrint() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-print]");
      if (!btn) return;
      var target = document.querySelector(btn.getAttribute("data-print"));
      var main = $("main");
      if (target && main) {
        var top = target;
        while (top.parentElement && top.parentElement !== main) top = top.parentElement;
        top.classList.add("print-target");
        document.body.setAttribute("data-printing", "");
        if (btn.hasAttribute("data-print-exact")) {
          // Печатаем только сам элемент (например, карточку), без остального раздела
          for (var n = target.parentElement; n && n !== main; n = n.parentElement) n.classList.add("print-path");
          target.classList.add("print-exact");
          document.body.setAttribute("data-printing-exact", "");
        }
      }
      started = false;
      try { window.print(); } catch (err) { /* печать запрещена — сработает подсказка ниже */ }
      // Если окно печати так и не открылось (частая ситуация во встроенных браузерах), объясняем, что делать
      setTimeout(function () {
        if (started) return;
        cleanup();
        toast("打印窗口未能打开。" + (IN_APP ? "应用内置浏览器通常无法打印—— " + OPEN_IN_BROWSER + "." : "请尝试通过浏览器菜单打印。") + "也可以直接截屏。");
      }, 2000);
    });
    var started = false;
    function cleanup() {
      document.body.removeAttribute("data-printing");
      document.body.removeAttribute("data-printing-exact");
      $$(".print-target, .print-path, .print-exact").forEach(function (n) { n.classList.remove("print-target", "print-path", "print-exact"); });
    }
    window.addEventListener("beforeprint", function () { started = true; });
    window.addEventListener("afterprint", cleanup);
  }

  /* ---------- Таблицы на телефоне: строки превращаются в карточки ---------- */
  function stackTables(root) {
    $$("table", root || document).forEach(function (t) {
      if (t.classList.contains("table-stack") || t.hasAttribute("data-no-stack")) return;
      var heads = $$("thead th", t).map(function (th) { return th.textContent.replace(/\s+/g, " ").trim(); });
      if (heads.length < 2) return;
      // display:block на ячейках лишает таблицу семантики в части браузеров — возвращаем её ролями
      t.setAttribute("role", "table");
      $$("thead, tbody", t).forEach(function (g) { g.setAttribute("role", "rowgroup"); });
      $$("tr", t).forEach(function (tr) {
        tr.setAttribute("role", "row");
        Array.prototype.forEach.call(tr.children, function (cell, i) {
          if (cell.tagName === "TH") cell.setAttribute("role", cell.getAttribute("scope") === "row" ? "rowheader" : "columnheader");
          else cell.setAttribute("role", "cell");
          if (cell.tagName === "TD" && heads[i] && cell.colSpan === 1) cell.setAttribute("data-label", heads[i]);
        });
      });
      t.classList.add("table-stack");
      var wrap = t.closest(".table-wrap");
      if (wrap) wrap.classList.add("is-stacked");
    });
  }
  function watchTables() {
    stackTables(document);
    if (!window.MutationObserver) return;
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes, function (n) {
          if (n.nodeType === 1 && (n.tagName === "TABLE" || n.querySelector("table"))) stackTables(n.tagName === "TABLE" ? n.parentNode : n);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- Разговорник: фраза крупно ---------- */
  function initPhrasebook() {
    $$(".phrase-show").forEach(function (b) {
      var li = b.closest(".phrase");
      if (!li) return;
      var ruEl = $(".phrase-ru", li), meaningLang = ruEl.getAttribute("lang");
      var zh = $(".phrase-zh", li).textContent, py = $(".phrase-py", li).textContent, ru = ruEl.textContent;
      b.hidden = false;
      /* На китайской версии значение фразы остаётся русским (lang="ru"), поэтому подпись кнопки — по самой китайской фразе */
      b.setAttribute("aria-label", "放大显示：" + (meaningLang && LANG !== "ru" ? zh : ru));
      b.addEventListener("click", function () {
        var len = zh.replace(/[？，。！]/g, "").length;
        openModal("请出示给对方看",
          '<p class="phrase-large' + (len <= 4 ? " phrase-large--xl" : len <= 7 ? " phrase-large--l" : "") + '" lang="zh-Hans" translate="no">' + esc(zh) + "</p>" +
          '<p class="phrase-large-py" lang="zh-Latn-pinyin" translate="no">' + esc(py) + "</p>" +
          "<p" + (meaningLang ? ' lang="' + esc(meaningLang) + '"' : "") + ">" + esc(ru) + "</p>", "showcase");
      });
    });
  }

  /* ---------- Карточка помощи на китайском ---------- */
  function initHelpCard() {
    var form = $("#help-card-form"), card = $("#help-card");
    if (!form || !card) return;
    var BLANK = "＿＿＿＿＿＿＿＿＿＿";
    var fields = [["phone", "#hc-phone"], ["uni", "#hc-uni"], ["address", "#hc-address"]];
    form.hidden = false;
    function prefill() {
      var line = get(CFG, "contacts.emergencyLine");
      if (filled(line) && !$("#hc-phone", form).value) $("#hc-phone", form).value = line;
    }
    function update() {
      fields.forEach(function (f) {
        var v = $(f[1], form).value.trim();
        $('[data-hc-out="' + f[0] + '"]', card).textContent = v || BLANK;
      });
      var health = $$("[data-hc-health]:checked", form).map(function (c) { return c.getAttribute("data-hc-health"); });
      $('[data-hc-out="health"]', card).textContent = health.join("；");
      $("[data-hc-health-row]", card).hidden = !health.length;
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    $("[data-hc-show]", form).addEventListener("click", function () {
      update();
      openModal("求助卡", '<div class="help-card help-card--large">' + card.innerHTML + "</div>" +
        '<p class="small muted" style="margin-top:16px">把屏幕给能帮忙的人看。可以在手机里保存截图。</p>');
    });
    $("[data-hc-clear]", form).addEventListener("click", function () { form.reset(); prefill(); update(); });
    prefill();
    update();
  }

  /* ---------- Поделиться страницей ---------- */
  function initShare() {
    $$("[data-share]").forEach(function (box) {
      var title = box.getAttribute("data-share-title") || document.title;
      var url = location.origin + location.pathname + (box.getAttribute("data-share-hash") || "");
      var text = title + "\n" + url;
      box.classList.add("share-box");
      box.innerHTML = "<span>" + esc(box.getAttribute("data-share-label") || "分享给家人：") + "</span>" +
        '<a class="btn btn-quiet btn-small" href="https://wa.me/?text=' + encodeURIComponent(text) + '">WhatsApp</a>' +
        '<a class="btn btn-quiet btn-small" href="https://t.me/share/url?url=' + encodeURIComponent(url) + "&text=" + encodeURIComponent(title) + '">Telegram</a>' +
        '<button type="button" class="btn btn-quiet btn-small" data-copy-link>复制链接</button>' +
        (box.hasAttribute("data-share-print") ? '<button type="button" class="btn btn-quiet btn-small" data-print="' + esc(box.getAttribute("data-share-print")) + '">打印</button>' : "");
      $("[data-copy-link]", box).addEventListener("click", function () {
        copyText(url).then(function () { toast("链接已复制"); }, function () { toast("链接复制失败"); });
      });
      externalLinks(box);
    });
  }

  /* ---------- Цифры из data.js ----------
     В разметке стоит запасное значение (оно видно и без скрипта; тест сверяет его с data.js), скрипт подставляет актуальное. */
  function initStats() {
    var D = window.SITE_DATA;
    if (!D) return;
    var counts = {
      universities: (D.universities || []).length,
      cities: (D.cityOrder || []).length,
      budget: (D.budgetItems || []).length,
      faq: (D.faq || []).length,
      scholarships: Object.keys(D.scholarshipTypes || {}).length,
      refunds: (D.refundCases || []).length,
      fields: Object.keys(D.fieldLabels || {}).length
    };
    $$("[data-stat]").forEach(function (el) {
      var n = counts[el.getAttribute("data-stat")];
      if (n) el.textContent = n;
    });
  }

  /* ---------- Кнопка «Связаться с консультантом» ----------
     Всегда под рукой, но не мешает первому экрану: появляется, когда человек прокрутил страницу.
     Ведёт в первый подтверждённый канал связи (WhatsApp, Telegram, телефон, e-mail), а пока каналов нет — на страницу «Контакты». */
  function initConsult() {
    var bar = $(".consult-bar");
    if (!bar) return;
    var root = document.documentElement;
    if (root.classList) root.classList.add("has-consult");
    var link = $("[data-consult-link]", bar), list = contactLinks();
    if (link && list.length) {
      link.href = list[0].href;
      link.textContent = list[0].label;
      externalLinks(bar);
    }
    var ticking = false;
    function update() {
      ticking = false;
      var y = window.pageYOffset || root.scrollTop || 0;
      var show = y > Math.min(520, (window.innerHeight || 700) * .6);
      if (bar.classList) bar.classList.toggle("is-shown", show);
    }
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      (window.requestAnimationFrame || window.setTimeout)(update);
    }, { passive: true });
    update();
  }

  /* ---------- Запуск ---------- */
  /* Каждая часть запускается отдельно: ошибка в одной (например, в старом браузере) не ломает остальные. */
  function safe(name, fn, arg) {
    try { fn(arg); } catch (err) {
      if (window.console) console.error("错误：" + name, err);
      if (window.siteErrors) window.siteErrors.push({ file: "/js/main.js", part: name, msg: err && err.message });
    }
  }
  /* Этим блокам достаточно config.js. Остальным нужен data.js: если он не загрузился,
     блок не строится и показывает запасной текст. */
  var CONFIG_ONLY = { "contact-buttons": 1, "company-table": 1, "services-list": 1, "proof-docs": 1, "cases": 1, "pickup-cities": 1, "service-fee": 1,
    "profile-facts": 1, "milestones": 1, "team": 1, "address-check": 1, "channel-check": 1 };

  /* Подсказка владельцу сайта: видна только при просмотре на своём компьютере (localhost или файл),
     если config.js или data.js не загрузились или в каком-то файле ошибка. Посетители её не видят. */
  function ownerNotice() {
    var local = location.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])?$/.test(location.hostname);
    if (!local) return;
    var seen = {}, problems = [];
    (window.siteErrors || []).forEach(function (e) {
      var m = /\/(js\/(?:[a-z]{2}\/)?[\w.-]+\.js)/.exec(e.file || "");
      if (!m || seen[m[1] + (e.part || "")]) return;
      seen[m[1]] = seen[m[1] + (e.part || "")] = 1;
      problems.push(m[1] + "：" + (e.load ? "文件没有加载，请检查文件名和位置" : e.part ? "“" + e.part + "”部分出错（" + e.msg + "）" : "第 " + e.line + " 行附近出错（" + e.msg + "）"));
    });
    if (!window.SITE_CONFIG && !seen["js/config.js"]) problems.push("js/config.js：没有读取到网站信息（SITE_CONFIG）");
    if (!window.SITE_DATA && !seen["js/data.js"]) problems.push("js/data.js：没有读取到网站数据（SITE_DATA）");
    if (!problems.length) return;
    var bar = document.createElement("div");
    bar.className = "owner-notice";
    bar.setAttribute("role", "alert");
    bar.setAttribute("lang", "zh-Hans");
    bar.innerHTML = "<strong>网站文件有错误（只在本机预览时显示，访客看不到这条提示）</strong>" +
      problems.map(esc).join("<br>") + (/出错/.test(problems.join("")) ? "<br>常见原因：少了逗号、引号或括号。" : "") + "<br>改好后刷新页面。";
    document.body.insertBefore(bar, document.body.firstChild);
  }

  /* Старые браузеры без gap во flex-контейнерах: включаем запасные отступы (см. .no-flexgap в style.css) */
  function detectFlexGap() {
    var f = document.createElement("div");
    f.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
    f.appendChild(document.createElement("div")); f.appendChild(document.createElement("div"));
    document.body.appendChild(f);
    var ok = f.scrollHeight === 1;
    document.body.removeChild(f);
    if (!ok) document.documentElement.className += " no-flexgap";
  }

  /* Переход по ссылке с якорем (#раздел) с другой страницы: таблицы и списки выше якоря
     достраиваются скриптом и сдвигают его вниз — человек оказывается не там, куда шёл.
     Возвращаем к нужному месту, пока он сам не начал листать. При «Назад» и обновлении
     страницы браузер сам возвращает человека туда, где он читал, — тогда не вмешиваемся. */
  function navType() {
    try {
      var e = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (e && e.type) return e.type;
      if (performance.navigation) return ["navigate", "reload", "back_forward"][performance.navigation.type] || "navigate";
    } catch (err) {}
    return "navigate";
  }

  function keepHashInView() {
    var id = "";
    try { id = location.hash ? decodeURIComponent(location.hash.slice(1)) : ""; } catch (err) { return; }
    var target = id && document.getElementById(id);
    if (!target || navType() !== "navigate") return;
    var moved = false;
    function stop() { moved = true; }
    ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (ev) { window.addEventListener(ev, stop, { once: true, passive: true }); });
    function go() {
      if (moved) return;
      var root = document.documentElement, prev = root.style.scrollBehavior;
      /* scroll-margin-top старые Safari не знают — отступ под шапку считаем сами */
      var m = parseFloat(window.getComputedStyle(target).scrollMarginTop);
      if (!(m >= 0)) m = 96;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, Math.max(0, (window.pageYOffset || root.scrollTop) + target.getBoundingClientRect().top - m));
      root.style.scrollBehavior = prev;
    }
    go();
    window.addEventListener("load", go);
  }

  function init() {
    var dataOk = !!window.SITE_DATA;
    safe("flex gap", detectFlexGap);
    safe("通知", liveRegion);
    safe("菜单", initNav);
    safe("语言", initLangSwitch);
    safe("config.js", applyConfig);
    $$("[data-render]").forEach(function (el) {
      var name = el.getAttribute("data-render"), fn = renderers[name];
      if (fn && (dataOk || CONFIG_ONLY[name])) safe("区块 " + name, fn, el);
    });
    /* Китайский текст не должен переводиться автоматическим переводчиком браузера (Chrome, Яндекс):
       карточку помощи и фразы показывают китайцам. Страхуем и то, что владелец добавит в data.js позже. */
    $$('[lang|="zh"]').forEach(function (n) { n.setAttribute("translate", "no"); });
    /* Если блок не построился, его запасной текст остаётся — показываем его */
    $$("[data-render] > .js-fallback").forEach(function (n) { n.classList.add("is-shown"); });
    safe("数字", initStats);
    safe("联系按钮", initConsult);
    safe("清单", initChecklists);
    safe("打印", initPrint);
    safe("分享", initShare);
    safe("求助卡", initHelpCard);
    safe("常用语", initPhrasebook);
    safe("表格", watchTables);
    safe("外部链接", externalLinks, document);
    safe("文件检查", ownerNotice);
    safe("锚点", keepHashInView);
  }

  window.SITE = {
    CFG: CFG, DATA: DATA, $: $, $$: $$, esc: esc, get: get, filled: filled, placeholder: placeholder,
    statusBadge: statusBadge, verifyLine: verifyLine, formatDate: formatDate, store: store,
    openModal: openModal, closeModal: closeModal, copyText: copyText, toast: toast, externalLinks: externalLinks,
    photo: photo, photoImg: photoImg, photoCredit: photoCredit, navType: navType,
    lang: LANG, locale: LOCALE, root: ROOT, inApp: IN_APP, openInBrowser: OPEN_IN_BROWSER
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
