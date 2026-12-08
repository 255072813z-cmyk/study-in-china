// Проверка английской и китайской версий в Chromium:
// нет ли русского текста вне [lang=ru], работают ли ссылки, картинки, переключатель языка и интерактив.
// Запуск: node tools/test/server.js & node tools/test/test-i18n.js
const { chromium } = require("playwright");
const BASE = "http://localhost:8099/study-in-china/";
const PAGES = ["index.html", "why-china.html", "for-parents.html", "about.html", "process.html", "universities.html", "cities.html", "fees.html", "life-in-china.html", "faq.html", "quiz.html", "contact.html"];
const LANGS = { en: { html: "en", og: "en_GB" }, zh: { html: "zh-Hans", og: "zh_CN" } };
const VIEWPORTS = { mobile: { width: 375, height: 812 }, desktop: { width: 1280, height: 900 } };

const problems = [], passed = [];
function problem(msg) { problems.push(msg); }
function ok(name, pass, detail) { if (pass) passed.push(name); else problem("FAIL " + name + (detail ? " — " + detail : "")); }
async function pick(page, sel) { await page.locator(sel).locator("xpath=ancestor::label[1]").click(); }

/* Русский текст вне элементов с lang="ru…": текстовые узлы, заголовок, мета-теги и подписи-атрибуты */
async function leaks(page, rootSel) {
  return page.evaluate((rootSel) => {
    const CYR = /[А-Яа-яЁё]/, out = [];
    const inRu = (el) => { const l = el.closest("[lang]"); return !!l && /^ru/i.test(l.getAttribute("lang")); };
    const root = rootSel ? document.querySelector(rootSel) : document.documentElement;
    if (!root) return out;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const el = n.parentElement;
      if (!el || !CYR.test(n.nodeValue) || /^(SCRIPT|STYLE)$/.test(el.tagName) || inRu(el)) continue;
      out.push("«" + n.nodeValue.replace(/\s+/g, " ").trim().slice(0, 90) + "»");
    }
    const ATTRS = ["alt", "title", "aria-label", "placeholder", "data-label", "content", "data-share-title", "data-share-label", "label"];
    for (const el of root.querySelectorAll("*")) {
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (v && CYR.test(v) && !inRu(el)) out.push("[" + el.tagName.toLowerCase() + " " + a + "] " + v.slice(0, 90));
      }
    }
    return out;
  }, rootSel || null);
}

(async () => {
  const browser = await chromium.launch();
  const checked = new Map();
  const statusOf = async (ctx, url) => {
    if (!checked.has(url)) checked.set(url, ctx.request.get(url).then((r) => r.status(), () => 0));
    return checked.get(url);
  };

  /* ---------- 1. Каждая страница: язык, утечки русского, ошибки, ссылки, картинки ---------- */
  for (const [lang, L] of Object.entries(LANGS)) {
    for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      for (const pg of PAGES) {
        const url = BASE + lang + "/" + pg, tag = `${lang}/${pg} @${vpName}`;
        const page = await ctx.newPage();
        const errors = [], bad = [];
        page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
        page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
        page.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
        await page.goto(url, { waitUntil: "load" });
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } window.scrollTo(0, 0); });
        await page.waitForTimeout(150);
        errors.forEach((e) => problem(`${tag} console ${e}`));
        bad.forEach((b) => problem(`${tag} http ${b}`));
        if (vpName !== "desktop") { await page.close(); continue; }

        const head = await page.evaluate(() => ({
          lang: document.documentElement.getAttribute("lang"),
          og: (document.querySelector('meta[property="og:locale"]') || {}).content,
          ogImage: (document.querySelector('meta[property="og:image"]') || {}).content,
          hreflang: Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((l) => l.hreflang + "=" + l.href),
          canonical: (document.querySelector('link[rel="canonical"]') || {}).href,
          desc: (document.querySelector('meta[name="description"]') || {}).content || "",
          switcher: Array.from(document.querySelectorAll("[data-lang]")).map((a) => ({ l: a.getAttribute("data-lang"), href: a.href, cur: a.getAttribute("aria-current") })),
          imgs: Array.from(document.images).map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0, lazy: i.loading === "lazy" })),
          links: Array.from(document.querySelectorAll("a[href]")).map((a) => a.href).filter((h) => h.startsWith(location.origin))
        }));
        if (head.desc.length > 180) problem(`${tag} description ${head.desc.length} chars (link previews are cut off; keep it under 180)`);
        ok(`${tag} html lang`, head.lang === L.html, head.lang);
        ok(`${tag} og:locale`, head.og === L.og, head.og);
        if (head.ogImage) ok(`${tag} og:image language card`, new RegExp("share-card-" + lang + "\\.png$").test(head.ogImage), head.ogImage);
        if (head.ogImage) ok(`${tag} og:image file exists`, (await statusOf(ctx, head.ogImage.replace(/^https:\/\/[^/]+\/study-in-china\//, BASE))) === 200, head.ogImage);
        ok(`${tag} hreflang ru/en/zh-Hans/x-default`, ["ru=", "en=", "zh-Hans=", "x-default="].every((p) => head.hreflang.some((h) => h.startsWith(p))), head.hreflang.join(" "));
        const sw = head.switcher.filter((s) => s.l === lang);
        ok(`${tag} switcher marks current language`, sw.length > 0 && sw.every((s) => s.cur === "true" || s.cur === "page"), JSON.stringify(sw));
        const toRu = head.switcher.find((s) => s.l === "ru");
        ok(`${tag} switcher links to the Russian page`, toRu && toRu.href === BASE + pg, toRu && toRu.href);
        // Ленивые картинки в горизонтальных лентах могут ещё не загрузиться — для них проверяем сам файл
        for (const im of head.imgs) if (!im.ok) { const st = await statusOf(ctx, im.src); if (st !== 200) problem(`${tag} image missing ${im.src} (${st})`); }
        for (const h of new Set(head.links.map((h) => h.split("#")[0]))) {
          const st = await statusOf(ctx, h);
          if (st >= 400 || st === 0) problem(`${tag} broken link ${h} (${st})`);
        }
        for (const l of await leaks(page)) problem(`${tag} russian text ${l}`);
        await page.close();
      }
      await ctx.close();
    }
  }

  /* ---------- 2. Интерактив на обоих языках ---------- */
  for (const lang of Object.keys(LANGS)) {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const B = BASE + lang + "/";
    const L = (name) => `${lang} ${name}`;
    const noLeaks = async (name, sel) => { const l = await leaks(page, sel); ok(L(name + ": no Russian"), l.length === 0, l.slice(0, 5).join(" | ")); };

    // Подбор университетов
    await page.goto(B + "universities.html");
    ok(L("catalog renders 11 cards"), (await page.locator("#uni-catalog .uni-card").count()) === 11);
    if (lang === "zh") {
      const dup = await page.$$eval("#uni-catalog .uni-card", (cards) => cards.filter((c) => { const h = c.querySelector("h4"), z = c.querySelector(".uni-zh"); return h && z && z.textContent.indexOf(h.textContent.trim()) !== -1; }).length);
      ok(L("catalog: Chinese name not repeated"), dup === 0, dup + " cards");
    }
    await page.click("[data-wiz-next]");
    ok(L("matcher: error text translated"), !/[А-Яа-яЁё]/.test(await page.textContent("#matcher-wizard .wizard-error")));
    await pick(page, 'input[name=budget][value="5000_10000"]');
    await page.click("[data-wiz-next]");
    await pick(page, 'input[name=lang][value="en"]');
    await pick(page, "input[name=scholarship]");
    await page.click("[data-wiz-next]");
    await pick(page, 'input[name=field][value="medicine"]');
    await page.click("[data-wiz-next]");
    await page.waitForSelector("#match-results .uni-card");
    await page.evaluate(() => document.querySelectorAll("#match-results details").forEach((d) => { d.open = true; }));
    await noLeaks("matcher results", "#match-results");
    await page.click("#uni-catalog [data-uni-detail]");
    await page.waitForSelector(".modal[open], .modal:not([hidden])");
    await noLeaks("university detail", ".modal");
    await page.keyboard.press("Escape");
    // Сравнение двух университетов из каталога (флажки внутри подписей — нажимаем на подпись, как человек)
    const boxes = page.locator("#catalog input[data-compare-id]");
    ok(L("compare: catalog cards have compare checkboxes"), (await boxes.count()) >= 2);
    await boxes.nth(0).locator("xpath=ancestor::label[1]").click();
    await boxes.nth(1).locator("xpath=ancestor::label[1]").click();
    await page.click("#catalog [data-compare-open]");
    await page.waitForTimeout(250);
    const cmp = await page.evaluate(() => { const m = [...document.querySelectorAll(".modal")].find((x) => x.open || !x.hidden); return m ? { cols: m.querySelectorAll("thead th, tr:first-child th").length, text: m.textContent.length } : null; });
    ok(L("compare: table with both universities opens"), !!cmp && cmp.cols >= 3 && cmp.text > 200, JSON.stringify(cmp));
    await noLeaks("compare table", ".modal");
    await page.keyboard.press("Escape");

    // Города, расходы, FAQ, родителям, жизнь, контакты
    await page.goto(B + "cities.html");
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    await noLeaks("cities", "main");
    if (lang === "zh") {
      const th = await page.$$eval(".city-matrix thead th", (t) => t.map((x) => x.textContent.trim()));
      ok(L("city matrix: Chinese name not repeated"), th.every((t) => !/^(\S+)\s+\1$/.test(t)), th.join(","));
    }
    await page.goto(B + "fees.html");
    for (const sel of await page.$$("#calc select, [data-calc] select")) { const opts = await sel.$$eval("option", (o) => o.map((x) => x.value)); if (opts.length > 1) await sel.selectOption(opts[opts.length - 1]); }
    await page.waitForTimeout(100);
    await noLeaks("fees after calculator", "main");
    await page.goto(B + "faq.html");
    await page.fill("#faq-search", "zzzz");
    await page.waitForTimeout(250);
    ok(L("faq: empty search message"), await page.isVisible("#faq-empty"));
    await page.fill("#faq-search", "");
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    await noLeaks("faq", "main");
    await page.goto(B + "for-parents.html");
    const cbs = page.locator("[data-checklist=family] input[type=checkbox]");
    await cbs.nth(0).check(); await cbs.nth(1).check();
    const cnt = await page.textContent('[data-checklist-count="family"]');
    ok(L("parents: checklist counter translated"), /2/.test(cnt) && !/[А-Яа-яЁё]/.test(cnt), cnt);
    await noLeaks("for-parents", "main");
    await page.goto(B + "life-in-china.html");
    const big = page.locator("[data-phrase-large], .phrase-show").first();
    if (await big.count()) { await big.click(); await page.waitForTimeout(150); await noLeaks("phrase large view", "body"); await page.keyboard.press("Escape"); }
    // Проверка канала на странице «О нас»: пустой список, затем тестовый список (подставляется только в этом браузере)
    const ccCheck = async (value) => {
      await page.fill("#cc-input", value);
      await page.click(".channel-check-form button[type=submit]");
      await page.waitForTimeout(100);
      return page.evaluate(() => document.getElementById("cc-result").className);
    };
    await page.goto(B + "about.html");
    ok(L("channel check: empty list → «not published yet»"), /check-result--none/.test(await ccCheck("+7 701 000 00 00")));
    await noLeaks("channel checker: empty list", "main");
    await page.route("**/js/config.js", async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()) + '\nwindow.SITE_CONFIG.authenticity = { channels: [{ type: "whatsapp", value: "+7 701 123 45 67" }] };' });
    });
    await page.goto(B + "about.html");
    ok(L("channel check: listed number → «official»"), /check-result--ok/.test(await ccCheck("8 701 123 45 67")));
    await noLeaks("channel checker: official", "main");
    ok(L("channel check: other number → warning"), /check-result--bad/.test(await ccCheck("+7 701 999 99 99")));
    await noLeaks("channel checker: warning", "main");
    await page.unroute("**/js/config.js");

    // Анкета
    await page.goto(B + "quiz.html");
    const gradOpts = await page.$$eval("#q-grad option[data-grad]", (o) => o.map((x) => x.textContent));
    ok(L("quiz: graduation years translated"), gradOpts.length === 3 && gradOpts.every((t) => /\d{4}/.test(t) && !/[А-Яа-яЁё]/.test(t)), gradOpts.join(" / "));
    const intake = await page.$$eval("input[data-intake]", (i) => i.map((x) => (x.parentNode.querySelector(".option-title") || {}).textContent || ""));
    ok(L("quiz: intake dates translated"), intake.every((t) => /\d{4}/.test(t) && !/[А-Яа-яЁё]/.test(t)), intake.join(" / "));
    await page.click("[data-wiz-next]");
    ok(L("quiz: validation messages translated"), !/[А-Яа-яЁё]/.test(await page.textContent("#err-role")));
    await pick(page, "input[name=role][value=parent]");
    await page.selectOption("#q-country", "kz");
    await page.fill("#q-city", "Almaty");
    await page.click("[data-wiz-next]");
    await pick(page, "input[name=education][value=school]");
    await pick(page, "input[name=grades][value=good]");
    await page.selectOption("#q-grad", await page.$eval('#q-grad option[data-grad="0"]', (o) => o.value));
    await page.click("[data-wiz-next]");
    await pick(page, "input[name=major][value=it]");
    await page.click("[data-wiz-next]");
    await pick(page, "input[name=cities][value=urumqi]");
    await pick(page, "input[name=cities][value=xian]");
    await page.click("[data-wiz-next]");
    await pick(page, 'input[name=budget][value="5000_10000"]');
    await page.click("[data-wiz-next]");
    await pick(page, "input[name=zh][value=none]");
    await pick(page, "input[name=en][value=mid]");
    await page.click("[data-wiz-next]");
    await pick(page, "input[name=scholarship][value=desired]");
    await pick(page, "input[name=planB][value=language]");
    await pick(page, 'input[name=intake][data-intake="autumn"]');
    await page.click("[data-wiz-next]");
    await page.fill("#q-name", "Aigerim");
    await page.fill("#q-wa", "+7 701 123 45 67");
    await page.selectOption("#q-time", "evening");
    await page.check("input[name=consent]");
    await page.click("[data-wiz-next]");
    await page.waitForSelector("#quiz-summary:not([hidden])");
    const summary = await page.inputValue("#summary-text");
    ok(L("quiz: summary has no Russian"), !/[А-Яа-яЁё]/.test(summary), summary.split("\n").filter((s) => /[А-Яа-яЁё]/.test(s)).slice(0, 4).join(" | "));
    ok(L("quiz: summary has the answers"), /Almaty/.test(summary) && /Aigerim/.test(summary) && /\+7 701 123 45 67/.test(summary), summary.slice(0, 160));
    await noLeaks("quiz summary screen", "main");
    errors.forEach((e) => problem(`${lang} interactive: ${e}`));
    await ctx.close();
  }

  /* ---------- 3. Узкий экран и крупный шрифт браузера ---------- */
  {
    const { fit, header } = require("./layout-checks");
    for (const lang of Object.keys(LANGS)) {
      for (const [w, fsz] of [[320, 16], [414, 32]]) {
        const c = await browser.newContext({ viewport: { width: w, height: 800 } });
        const p = await c.newPage();
        const cdp = await c.newCDPSession(p);
        await cdp.send("Page.setFontSizes", { fontSizes: { standard: fsz, fixed: 13 } });
        const bad = [];
        for (const pg of PAGES) {
          await p.goto(BASE + lang + "/" + pg, { waitUntil: "load" });
          await p.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
          await p.waitForTimeout(100);
          const f = await p.evaluate(fit);
          if (f.length) bad.push(pg + ": " + f.join(", "));
        }
        ok(`${lang} fit: ${w}px wide, browser font ${fsz}px — nothing cut off`, bad.length === 0, bad.join(" | "));
        await p.goto(BASE + lang + "/index.html");
        const hd = await p.evaluate(header);
        ok(`${lang} header: ${w}px, font ${fsz}px — compact, name not split mid-word, skip link hidden`, hd.height <= (w === 320 ? 64 : 150) && !hd.broken.length && hd.skipHidden, JSON.stringify(hd));
        await c.close();
      }
    }
  }

  await browser.close();
  console.log(`Passed: ${passed.length}`);
  console.log(`Problems (${problems.length}):`);
  problems.forEach((p) => console.log(" - " + p));
  process.exit(problems.length ? 1 : 0);
})();
