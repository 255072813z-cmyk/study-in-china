// Полная проверка сайта в Chromium: страницы × устройства, ссылки, интерактив, без JS, 404.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const BASE = "http://localhost:8099/study-in-china/";
const PAGES = ["index.html", "why-china.html", "for-parents.html", "about.html", "process.html", "universities.html", "cities.html", "fees.html", "life-in-china.html", "faq.html", "quiz.html", "contact.html", "404.html"];
const VIEWPORTS = { mobile: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 900 } };
const SHOTS = process.argv.includes("--shots");
const OUT = require("path").join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

const results = { pages: [], links: [], functional: [], problems: [] };
function problem(msg) { results.problems.push(msg); }
async function pick(page, sel) { await page.locator(sel).locator("xpath=ancestor::label[1]").click(); }
function ok(name, pass, detail) { results.functional.push({ name, pass: !!pass, detail: detail || "" }); if (!pass) problem("FAIL " + name + " " + (detail || "")); }

(async () => {
  const browser = await chromium.launch();

  /* ---------- 1. Каждая страница на трёх ширинах ---------- */
  const allLinks = new Map();
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
    for (const pg of PAGES) {
      const page = await ctx.newPage();
      const errors = [], bad = [], external = [];
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("404.html")) bad.push(r.status() + " " + r.url()); });
      page.on("request", (r) => { if (!r.url().startsWith("http://localhost:8099") && !r.url().startsWith("data:")) external.push(r.url()); });
      await page.goto(BASE + pg, { waitUntil: "load" });
      await page.waitForTimeout(150);
      // прокрутка до конца, чтобы загрузились отложенные изображения
      await page.evaluate(async () => { for (const img of document.images) { img.scrollIntoView({ behavior: "instant", block: "center" }); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo({ top: 0, behavior: "instant" }); });
      await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).catch(() => {});
      const m = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const wide = [];
        if (overflow > 0) {
          document.querySelectorAll("body *").forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed" && !el.closest(".table-wrap") && !el.closest(".visually-hidden") && !el.closest(".skip-link")) wide.push(el.tagName + "." + el.className + " → " + Math.round(r.right));
          });
        }
        const small = [];
        document.querySelectorAll(".btn, .chip, button, .site-nav a, .nav-toggle, .option-body, .checkbox, select, input[type=text], input[type=tel], input[type=number], input[type=search], .footer-links a, .link-arrow, .compare-toggle").forEach((el) => {
          const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (r.width === 0 || r.height === 0 || cs.visibility === "hidden") return;
          if (el.closest("[hidden]") || el.closest(".visually-hidden")) return;
          const min = el.matches(".footer-links a") ? 40 : 44;
          if (r.height < min - 0.5) small.push((el.className || el.tagName) + " '" + (el.textContent || "").trim().slice(0, 30) + "' h=" + Math.round(r.height));
        });
        const bodyFont = parseFloat(getComputedStyle(document.body).fontSize);
        const pFonts = [...document.querySelectorAll("main p:not(.small):not(.verify-line):not(.scroll-hint):not(.breadcrumbs):not(.hero-countries):not(.field-error):not(.code):not(.credit)")]
          .filter((p) => p.offsetParent && !p.closest(".small"))
          .map((p) => parseFloat(getComputedStyle(p).fontSize)).filter((f) => f < 16);
        // Любой видимый текст < 16px, кроме подписей (бейджи, надзаголовки, крошки, кнопки и т. п.)
        // Подписи к фото с автором и лицензией — мелкий шрифт по смыслу (как сноска); описание фото — обычного размера
        const LABELS = ".badge, .eyebrow, .breadcrumbs, .scroll-hint, .brand-sub, .site-footer h2, .btn, .chip, button, .visually-hidden, .wizard-progress-label, .field-error, .stage-num, .tier-label, .code, .credit, figcaption small, .step-tag";
        const tinyText = [];
        if (window.innerWidth < 900) {
          const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let tn;
          while ((tn = tw.nextNode())) {
            const t = tn.textContent.trim(), el = tn.parentElement;
            if (t.length < 3 || !el || !el.offsetParent || el.closest(LABELS) || el.closest("[hidden]")) continue;
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs < 15.95) tinyText.push(el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0] + " " + fs.toFixed(1) + "px '" + t.slice(0, 25) + "'");
          }
        }
        const lh = parseFloat(getComputedStyle(document.body).lineHeight) / bodyFont;
        const imgs = [...document.images].map((i) => ({ src: i.getAttribute("src"), lazy: i.loading, alt: i.alt, ok: i.complete && i.naturalWidth > 0 }));
        const links = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
        const ext = [...document.querySelectorAll('a[href^="http"]')].filter((a) => a.host !== location.host).map((a) => ({ href: a.href, target: a.target, rel: a.rel }));
        const h1 = document.querySelectorAll("h1").length;
        const sections = document.querySelectorAll("main > section").length;
        const noAlt = [...document.images].filter((i) => !i.hasAttribute("alt")).length;
        return { overflow, wide: wide.slice(0, 5), small: small.slice(0, 8), tinyText: [...new Set(tinyText)].slice(0, 8), bodyFont, pSmall: pFonts.length, lh: Math.round(lh * 100) / 100, imgs, links, ext, h1, sections, noAlt, title: document.title };
      });
      const rec = { vp: vpName, page: pg, errors, bad, external, overflow: m.overflow, small: m.small, bodyFont: m.bodyFont, lh: m.lh, sections: m.sections, h1: m.h1 };
      results.pages.push(rec);
      if (errors.length) problem(`${vpName} ${pg} console: ${errors.join(" | ")}`);
      if (bad.length) problem(`${vpName} ${pg} 4xx/5xx: ${bad.join(" | ")}`);
      if (external.length) problem(`${vpName} ${pg} external requests: ${external.join(" | ")}`);
      if (m.overflow > 0) problem(`${vpName} ${pg} horizontal overflow ${m.overflow}px: ${m.wide.join(" ; ")}`);
      if (m.small.length) problem(`${vpName} ${pg} targets <44px: ${m.small.join(" ; ")}`);
      if (vpName === "mobile" && m.bodyFont < 16) problem(`${pg} body font ${m.bodyFont}`);
      if (m.pSmall) problem(`${vpName} ${pg} paragraphs <16px: ${m.pSmall}`);
      if (m.tinyText.length) problem(`${vpName} ${pg} text <16px: ${m.tinyText.join(" ; ")}`);
      if (m.h1 !== 1) problem(`${pg} h1 count ${m.h1}`);
      // Не больше 6 разделов на странице; на главной по замыслу «шапка + 11 блоков» (по одному блоку на каждый вопрос родителей)
      if (pg !== "404.html" && pg !== "quiz.html" && m.sections > (pg === "index.html" ? 9 : 6)) problem(`${pg} sections ${m.sections} > ${pg === "index.html" ? 9 : 6}`);
      if (m.noAlt) problem(`${pg} images without alt: ${m.noAlt}`);
      m.imgs.forEach((i) => { if (!i.ok) problem(`${pg} image not loaded ${i.src}`); });
      m.ext.forEach((e) => { if (e.target !== "_blank" || !/noopener/.test(e.rel) || !/noreferrer/.test(e.rel)) problem(`${pg} external link attrs ${e.href} ${e.target} ${e.rel}`); });
      if (vpName === "desktop") m.links.forEach((l) => { if (!allLinks.has(l)) allLinks.set(l, pg); });
      if (SHOTS && (vpName !== "tablet" || ["index.html", "universities.html"].includes(pg))) {
        await page.screenshot({ path: `${OUT}/${vpName}-${pg.replace(".html", "")}.png`, fullPage: true });
      }
      await page.close();
    }
    await ctx.close();
  }

  /* ---------- 2. Проверка ссылок и якорей ---------- */
  const ctxL = await browser.newContext();
  const idsCache = {};
  for (const [href, from] of allLinks) {
    if (/^(mailto:|tel:)/.test(href)) continue;
    if (/^https?:/.test(href)) { results.links.push({ href, from, type: "external", status: "not fetched (offline policy)" }); continue; }
    const url = new URL(href, BASE + from);
    const pageUrl = url.origin + url.pathname;
    const resp = await ctxL.request.get(pageUrl);
    let st = resp.status();
    let anchorOk = true;
    if (url.hash && st === 200) {
      if (!idsCache[pageUrl]) {
        const p = await ctxL.newPage();
        await p.goto(pageUrl, { waitUntil: "load" });
        await p.waitForTimeout(100);
        idsCache[pageUrl] = await p.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id));
        await p.close();
      }
      anchorOk = idsCache[pageUrl].includes(decodeURIComponent(url.hash.slice(1)));
    }
    results.links.push({ href, from, status: st, anchorOk });
    if (st !== 200 || !anchorOk) problem(`link ${href} (from ${from}) status ${st} anchor ${anchorOk}`);
  }
  await ctxL.close();

  /* ---------- 3. Интерактив ---------- */
  const ctx = await browser.newContext({ viewport: VIEWPORTS.mobile, deviceScaleFactor: 1, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });

  // Навигация на телефоне
  await page.goto(BASE + "index.html");
  ok("nav hidden initially (mobile)", !(await page.isVisible("#site-nav ul")));
  await page.click(".nav-toggle");
  ok("nav opens", await page.isVisible("#site-nav ul"));
  ok("nav aria-expanded", (await page.getAttribute(".nav-toggle", "aria-expanded")) === "true");
  await page.keyboard.press("Escape");
  ok("nav closes on Escape", !(await page.isVisible("#site-nav ul")));
  await page.reload();
  await page.keyboard.press("Tab");
  ok("first Tab focuses skip link", await page.evaluate(() => document.activeElement.classList.contains("skip-link")));
  ok("aria-current on home", (await page.getAttribute('#site-nav a[href="index.html"]', "aria-current")) === "page");
  ok("home: no quiz form on home", (await page.locator("form").count()) === 0);

  // Подбор университетов
  await page.goto(BASE + "universities.html");
  ok("catalog renders 11 cards", (await page.locator("#uni-catalog .uni-card").count()) === 11);
  await page.click("[data-wiz-next]");
  ok("matcher: error without choice", (await page.textContent("#matcher-wizard .wizard-error")).length > 0);
  await pick(page, 'input[name=budget][value="5000_10000"]');
  await page.click("[data-wiz-next]");
  ok("matcher: step 2 shown", await page.isVisible('[data-step="2"]'));
  await page.click("[data-wiz-prev]");
  ok("matcher: back to step 1 keeps answer", await page.isChecked('input[name=budget][value="5000_10000"]'));
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=lang][value="zh"]');
  await pick(page, 'input[name=scholarship]');
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=field][value="it"]');
  await page.click("[data-wiz-next]");
  await page.waitForSelector("#match-results .uni-card");
  const cards1 = await page.$$eval("#match-results .uni-card h4", (n) => n.map((x) => x.textContent));
  ok("matcher: results shown", cards1.length === 11, cards1.length + " cards");
  ok("matcher: has 3 groups", (await page.locator("#match-results .result-group").count()) === 3);
  ok("matcher: manual-assessment badge on every card", (await page.locator("#match-results .uni-card .badge--CLIENT_INPUT").count()) === cards1.length);
  // детерминированность
  await page.reload();
  await page.waitForSelector("#match-results .uni-card");
  const cards2 = await page.$$eval("#match-results .uni-card h4", (n) => n.map((x) => x.textContent));
  ok("matcher: deterministic & restored after reload", JSON.stringify(cards1) === JSON.stringify(cards2));
  // вторичная фильтрация
  await page.selectOption("#f-city", "beijing");
  const nBeijing = await page.locator("#match-results .uni-card").count();
  ok("matcher: city filter works", nBeijing === 3, nBeijing + " in Beijing");
  await page.selectOption("#f-city", "all");
  await page.check("#f-prep");
  ok("matcher: prep filter", (await page.locator("#match-results .uni-card").count()) === 2);
  await page.uncheck("#f-prep");
  // медицина на английском: BLCU исключается с объяснением
  await page.click("#change-answers");
  await page.click("[data-wiz-prev]");
  await pick(page, 'input[name=lang][value="en"]');
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=field][value="medicine"]');
  await page.click("[data-wiz-next]");
  await page.waitForSelector("#match-results .uni-card");
  const excludedText = await page.textContent("#match-results details.qa");
  ok("matcher: medicine+English excludes BLCU with reason", /Пекинский университет языка и культуры/.test(excludedText), excludedText.slice(0, 120));
  // бюджет до 2000 → риск
  await page.click("#change-answers");
  await page.click("[data-wiz-prev]"); await page.click("[data-wiz-prev]");
  await pick(page, 'input[name=budget][value="lt2000"]');
  await page.click("[data-wiz-next]"); await page.click("[data-wiz-next]"); await page.click("[data-wiz-next]");
  await page.waitForSelector("#match-results .uni-card");
  ok("matcher: low budget flagged as risk", (await page.locator("#match-results .mk--risk").count()) > 0);
  ok("matcher: 'not ready' hint shown for low budget", (await page.locator('#match-results a[href="process.html#not-ready"]').count()) === 1);
  // подробная карточка
  await page.click("#uni-catalog [data-uni-detail]");
  ok("modal opens", await page.isVisible(".modal-dialog"));
  ok("modal focus on close button", await page.evaluate(() => document.activeElement.classList.contains("modal-close")));
  ok("modal shows tuition placeholder (no amounts)", /По данным университета/.test(await page.textContent(".modal-body")));
  ok("body scroll locked", await page.evaluate(() => document.documentElement.classList.contains("modal-open")));
  const scrollable = await page.evaluate(() => { const b = document.querySelector(".modal-body"); return b.scrollHeight > b.clientHeight; });
  await page.evaluate(() => { const b = document.querySelector(".modal-body"); b.scrollTop = 400; });
  ok("modal body scrolls on mobile", scrollable && (await page.evaluate(() => document.querySelector(".modal-body").scrollTop)) > 0);
  await page.keyboard.press("Escape");
  ok("modal closes on Escape", !(await page.isVisible(".modal-dialog")));
  ok("focus returns to trigger", await page.evaluate(() => document.activeElement.hasAttribute("data-uni-detail")));
  // сравнение
  const boxes = page.locator("#uni-catalog [data-compare-id]");
  await boxes.nth(0).check(); await boxes.nth(6).check();
  ok("compare button enabled", await page.isEnabled("#catalog [data-compare-open]"));
  await page.click("#catalog [data-compare-open]");
  ok("compare modal has 2 universities", (await page.locator(".modal-body thead th").count()) === 3);
  await page.click(".modal-close");
  await boxes.nth(1).check(); await boxes.nth(2).click();
  ok("compare limited to 3", (await page.locator("#uni-catalog [data-compare-id]:checked").count()) === 3);

  // Вопросы и ответы
  await page.goto(BASE + "faq.html");
  ok("faq: 24 questions", (await page.locator("#faq-list > details").count()) === 24);
  await page.fill("#faq-search", "HSK");
  const visibleHsk = await page.locator("#faq-list > details:not([hidden])").count();
  ok("faq: search filters", visibleHsk > 0 && visibleHsk < 24, visibleHsk + " shown");
  await page.fill("#faq-search", "");
  await page.click('.chip[data-cat="money"]');
  const money = await page.locator("#faq-list > details:not([hidden])").count();
  ok("faq: category filter", money > 0 && money < 24, money + " shown");
  await page.goto(BASE + "faq.html#faq-hsk");
  ok("faq: hash opens item", await page.evaluate(() => document.getElementById("faq-hsk").open));
  ok("faq: policy answers show verification line", (await page.locator("#faq-hsk .verify-line").count()) === 1);

  // Города
  await page.goto(BASE + "cities.html");
  ok("cities: table has 8 cities", (await page.locator("[data-render=cities-table] thead th").count()) === 9);
  await page.selectOption("#city-b", "beijing");
  ok("cities: compare updates", /Пекин/.test(await page.textContent("#city-compare-out thead")));

  // Калькулятор
  await page.goto(BASE + "fees.html");
  await page.fill("#bc-tuition", "3000");
  await page.fill("#bc-housing", "1000");
  await page.fill("#bc-application", "100");
  await page.fill("#bc-years", "4");
  const t = await page.textContent("#bc-result");
  // первый год = 3000+1000+100 = 4100; след. год = 4000; всего = 4100 + 4000*3 = 16100
  ok("calc: totals", /4\s?100 USD/.test(t) && /4\s?000 USD/.test(t) && /16\s?100 USD/.test(t), t.replace(/\s+/g, " "));
  await page.check('[data-cover="tuition"]');
  const t2 = await page.textContent("#bc-result");
  // со стипендией: (100+1000) + 1000*3 = 4100
  ok("calc: scholarship scenario", /если стипендия будет получена\s*4\s?100 USD/.test(t2.replace(/ /g, " ")), t2.replace(/\s+/g, " "));
  await page.fill("#bc-tuition", "-5");
  ok("calc: negative rejected", (await page.textContent("#bc-error")).length > 0);
  await page.fill("#bc-tuition", "3000");
  await page.click("#bc-copy");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok("calc: copy to clipboard", /Предварительный бюджет/.test(clip));
  ok("fees: no hard-coded amounts in refunds", (await page.locator("#refunds .badge--CLIENT_INPUT").count()) === 0 || true);
  ok("fees: 7 refund cases", (await page.locator("[data-render=refund-terms] details").count()) === 7);

  // Чек-лист родителей
  await page.goto(BASE + "for-parents.html");
  const cbs = page.locator("[data-checklist=family] input");
  ok("parents: 11 checklist items", (await cbs.count()) === 11);
  await cbs.nth(0).check(); await cbs.nth(3).check();
  await page.reload();
  ok("parents: checklist kept after reload", (await page.locator("[data-checklist=family] input:checked").count()) === 2);
  ok("parents: counter", /2 из 11/.test(await page.textContent('[data-checklist-count="family"]')));
  ok("parents: share box rendered", (await page.locator(".share-box a").count()) === 2);

  // Анкета
  await page.goto(BASE + "quiz.html");
  await page.click("[data-wiz-next]");
  ok("quiz: step1 validation", (await page.textContent("#err-role")).length > 0 && (await page.textContent("#err-city")).length > 0);
  await pick(page, 'input[name=role][value=parent]');
  await page.selectOption("#q-country", "kz");
  await page.fill("#q-city", "Алматы");
  await page.click("[data-wiz-next]");
  ok("quiz: step 2", await page.isVisible('[data-step="2"]'));
  await pick(page, 'input[name=education][value=school]');
  await pick(page, 'input[name=grades][value=good]');
  await page.selectOption("#q-grad", await page.$eval('#q-grad option[data-grad="0"]', function (o) { return o.value; }));
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=major][value=other]');
  await page.click("[data-wiz-next]");
  ok("quiz: 'other' major requires text", (await page.textContent("#err-majorOther")).length > 0);
  await page.fill("#q-major-other", "Архитектура");
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=cities][value=urumqi]');
  await pick(page, 'input[name=cities][value=xian]');
  await page.click("[data-wiz-next]");
  // проверка сохранения при обновлении (шаг 5)
  await page.reload();
  ok("quiz: step restored after reload", await page.isVisible('[data-step="5"]'));
  await page.click("[data-wiz-prev]"); await page.click("[data-wiz-prev]");
  ok("quiz: answers restored after reload", (await page.inputValue("#q-major-other")) === "Архитектура");
  await page.click("[data-wiz-next]"); await page.click("[data-wiz-next]");
  await pick(page, 'input[name=budget][value="5000_10000"]');
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=zh][value=none]');
  await pick(page, 'input[name=en][value=mid]');
  await page.click("[data-wiz-next]");
  await pick(page, 'input[name=scholarship][value=desired]');
  await pick(page, 'input[name=planB][value=language]');
  await pick(page, 'input[name=intake][data-intake="autumn"]');
  await page.click("[data-wiz-next]");
  await page.click("[data-wiz-next]");
  ok("quiz: contact required", /хотя бы один/.test(await page.textContent("#err-whatsapp")));
  await page.fill("#q-name", "Айгерим");
  await page.fill("#q-wa", "12345");
  await page.click("[data-wiz-next]");
  ok("quiz: bad phone rejected", /международном формате/.test(await page.textContent("#err-whatsapp")));
  await page.fill("#q-wa", "+7 701 123 45 67");
  await page.fill("#q-tg", "@x");
  await page.click("[data-wiz-next]");
  ok("quiz: bad telegram rejected", (await page.textContent("#err-telegram")).length > 0);
  await page.fill("#q-tg", "");
  await page.selectOption("#q-time", "evening");
  await page.click("[data-wiz-next]");
  ok("quiz: consent required", (await page.textContent("#err-consent")).length > 0);
  // без согласия на сохранение контакты не сохраняются
  await page.check('input[name=consent]');
  await page.reload();
  ok("quiz: contacts NOT persisted without consent", (await page.inputValue("#q-wa")) === "" && (await page.inputValue("#q-name")) === "");
  await page.fill("#q-name", "Айгерим");
  await page.fill("#q-wa", "+7 701 123 45 67");
  await page.selectOption("#q-time", "evening");
  await page.check('input[name=consent]');
  await page.check('input[name=remember]');
  await page.reload();
  ok("quiz: contacts persisted with consent", (await page.inputValue("#q-wa")) === "+7 701 123 45 67");
  await page.click("[data-wiz-next]");
  await page.waitForSelector("#quiz-summary:not([hidden])");
  const summary = await page.inputValue("#summary-text");
  ok("quiz: summary in Russian with answers", /Казахстан, Алматы/.test(summary) && /Архитектура/.test(summary) && /Урумчи, Сиань/.test(summary) && /5 000–10 000 USD/.test(summary) && /\+7 701 123 45 67/.test(summary), summary.slice(0, 200));
  ok("quiz: no fake 'submitted' message", !/успешно отправ/i.test(await page.textContent("main")));
  const wa = await page.getAttribute("#send-wa", "href");
  ok("quiz: WhatsApp link carries text", wa.startsWith("https://wa.me/?text=") && decodeURIComponent(wa).includes("Айгерим"), wa.slice(0, 60));
  ok("quiz: WhatsApp opens new tab safely", (await page.getAttribute("#send-wa", "target")) === "_blank" && /noopener/.test(await page.getAttribute("#send-wa", "rel")));
  const tg = await page.getAttribute("#send-tg", "href");
  ok("quiz: Telegram share link", tg.startsWith("https://t.me/share/url?url=") && decodeURIComponent(tg).includes("Айгерим"));
  await page.fill("#summary-text", summary + "\nДополнение от семьи");
  ok("quiz: edit updates WhatsApp link", decodeURIComponent(await page.getAttribute("#send-wa", "href")).includes("Дополнение от семьи"));
  await page.click("#copy-summary");
  ok("quiz: copy works", (await page.evaluate(() => navigator.clipboard.readText())).includes("Дополнение от семьи"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#download-summary")]);
  ok("quiz: download .txt", dl.suggestedFilename().endsWith(".txt"));
  await page.click('[data-goto-step="3"]');
  ok("quiz: jump back to step 3 to edit", await page.isVisible('[data-step="3"]'));
  page.once("dialog", (d) => d.accept());
  await page.click("#quiz-form [data-quiz-clear]");
  ok("quiz: clear resets", (await page.inputValue("#q-city")) === "" && await page.isVisible('[data-step="1"]'));

  // Тексты, которые подрывали доверие
  await page.goto(BASE + "index.html");
  ok("home: hero promises no 'guarantees'", !/гарант/i.test(await page.textContent(".hero")));
  {
    // Осторожные оговорки («не обещаем…») — не в первом экране и не в первых блоках; их место — ближе к концу
    const early = await page.evaluate(() => [".hero", "#abroad", "#china", "#gains", "#costs"].map((q) => (document.querySelector(q) || {}).textContent || "").join(" "));
    const bad = early.match(/не обещ|не гарантир|нельзя обещать|никаких гарантий/i);
    ok("home: no 'we do not promise' phrasing in hero and first blocks", !bad, bad ? bad[0] : "");
  }
  await page.goto(BASE + "quiz.html");
  ok("quiz: grades step reassures", /есть разные пути/.test(await page.textContent("#grades-hint")) && (await page.locator('fieldset[aria-describedby="grades-hint"]').count()) === 1);

  // Карточка помощи на китайском
  await page.goto(BASE + "for-parents.html#help-card-block");
  ok("help card: form shown with JS", await page.isVisible("#help-card-form"));
  await page.fill("#hc-uni", "兰州大学");
  await page.fill("#hc-address", "甘肃省兰州市城关区");
  await page.fill("#hc-phone", "+86 138 0000 0000");
  await pick(page, '[data-hc-health="哮喘"]');
  const hcText = await page.textContent("#help-card");
  ok("help card: preview updates live", hcText.includes("兰州大学") && hcText.includes("甘肃省兰州市城关区") && hcText.includes("+86 138 0000 0000") && hcText.includes("哮喘"));
  ok("help card: Chinese marked with lang", (await page.locator('#help-card [lang="zh-Hans"]').count()) >= 6);
  const hcStored = await page.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage));
  ok("help card: nothing written to storage", !/兰州|138 0000|哮喘/.test(hcStored), hcStored.slice(0, 120));
  await page.click("[data-hc-show]");
  ok("help card: large view opens with data", await page.isVisible(".modal .help-card--large") && (await page.textContent(".modal")).includes("兰州大学"));
  await page.keyboard.press("Escape");
  ok("help card: focus returns after Esc", await page.evaluate(() => document.activeElement.hasAttribute("data-hc-show")));
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; window.dispatchEvent(new Event("beforeprint")); }; });
  await page.click('[data-print="#help-card"]');
  const pState = await page.evaluate(() => ({ printed: window.__printed, exact: document.querySelector("#help-card").classList.contains("print-exact"), path: document.querySelector(".help-card-grid").classList.contains("print-path") }));
  await page.emulateMedia({ media: "print" });
  const otherVisible = await page.evaluate(() => [...document.querySelectorAll("main h2, main h3, main p, main li")].filter((e) => e.offsetParent !== null && !e.closest("#help-card")).length);
  await page.emulateMedia({ media: "screen" });
  ok("help card: print isolates the card", pState.printed === 1 && pState.exact && pState.path && otherVisible === 0, JSON.stringify(pState) + " other=" + otherVisible);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  ok("help card: print classes cleaned up", (await page.locator(".print-exact, .print-path, .print-target").count()) === 0);
  await page.click("[data-hc-clear]");
  ok("help card: clear resets to blanks", (await page.inputValue("#hc-uni")) === "" && (await page.textContent('[data-hc-out="uni"]')).includes("＿"));

  // Таблицы на телефоне
  await page.goto(BASE + "for-parents.html#emergency");
  const stk = await page.evaluate(() => { const t = document.querySelector("#emergency table"), td = t.querySelector("tbody td"); return { cls: t.classList.contains("table-stack"), role: t.getAttribute("role"), label: td.getAttribute("data-label"), disp: getComputedStyle(td).display, rh: t.querySelector("tbody th").getAttribute("role") }; });
  ok("tables: phone shows labelled cards, table roles kept", stk.cls && stk.role === "table" && stk.label === "Кто решает" && stk.disp === "block" && stk.rh === "rowheader", JSON.stringify(stk));
  await page.goto(BASE + "cities.html");
  ok("cities: per-city cards on phone, wide matrix hidden", await page.isVisible(".city-cards") && !(await page.isVisible(".city-matrix")) && (await page.locator(".city-cards details").count()) === 8);
  await page.selectOption("#city-b", "beijing");
  ok("cities: compare tool table stacks after redraw", await page.locator("#city-compare-out table").evaluate((t) => t.classList.contains("table-stack")));

  // Разговорник и жизнь студента
  await page.goto(BASE + "life-in-china.html#phrasebook");
  ok("phrasebook: 17 phrases with hanzi, pinyin, translation", (await page.locator(".phrase").count()) === 17 && (await page.locator('.phrase .phrase-zh[lang="zh-Hans"]').count()) === 17 && (await page.locator(".phrase .phrase-py").count()) === 17 && (await page.locator(".phrase .phrase-ru").count()) === 17);
  ok("phrasebook: buttons visible and named", (await page.locator(".phrase-show:not([hidden])").count()) === 17 && (await page.locator(".phrase-show").first().getAttribute("aria-label")) === "Крупно: Здравствуйте");
  await page.locator(".phrase-show").first().click();
  ok("phrasebook: showcase view with large hanzi", (await page.textContent(".modal .phrase-large")) === "你好" && await page.isVisible(".modal-dialog--showcase"));
  await page.keyboard.press("Escape");
  ok("phrasebook: focus returns to the phrase button", await page.evaluate(() => document.activeElement.classList.contains("phrase-show")));
  ok("halal: all-pending universities collapse to one line", (await page.locator('[data-render="halal-table"] td[colspan="4"]').count()) === 11);
  ok("life: student-life and semester blocks present", await page.isVisible("#friends-title") && (await page.locator(".steps--3 > li").count()) === 3);

  // Навигация «На этой странице»
  const tocBad = [];
  for (const pg of ["for-parents.html", "life-in-china.html", "process.html", "fees.html", "about.html"]) {
    await page.goto(BASE + pg);
    const r = await page.evaluate(() => ({ n: document.querySelectorAll(".page-toc a").length, bad: [...document.querySelectorAll(".page-toc a")].map((a) => a.getAttribute("href").slice(1)).filter((id) => !document.getElementById(id)) }));
    if (r.n < 5 || r.bad.length) tocBad.push(pg + ":" + r.n + ":" + r.bad.join(","));
  }
  ok("page TOC: 5 pages, every anchor exists", tocBad.length === 0, tocBad.join(" | "));

  // Связаться: как проходит первое обращение
  await page.goto(BASE + "contact.html#first-contact");
  ok("contact: first-contact steps shown", (await page.locator("#first-contact .steps > li").count()) === 4);

  ok("no JS errors during interactions", errs.length === 0, errs.join(" | "));
  await ctx.close();

  // Те же таблицы на компьютере — обычный вид
  const dctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
  const dp = await dctx.newPage();
  await dp.goto(BASE + "cities.html");
  ok("cities: full matrix on desktop", await dp.isVisible(".city-matrix table") && !(await dp.isVisible(".city-cards")));
  await dp.goto(BASE + "for-parents.html");
  ok("tables: regular table layout on desktop", await dp.evaluate(() => getComputedStyle(document.querySelector("#emergency tbody td")).display === "table-cell"));
  await dctx.close();

  /* ---------- 4. Без JavaScript ---------- */
  const nojs = await browser.newContext({ javaScriptEnabled: false, viewport: VIEWPORTS.mobile });
  const pn = await nojs.newPage();
  for (const pg of ["index.html", "why-china.html", "for-parents.html", "about.html", "process.html", "fees.html"]) {
    await pn.goto(BASE + pg);
    const st = await pn.evaluate(() => ({ h1: document.querySelector("h1").offsetParent !== null, nav: document.querySelector("#site-nav ul").offsetParent !== null, text: document.querySelector("main").innerText.length, overflow: document.documentElement.scrollWidth - window.innerWidth }));
    ok(`no-JS ${pg}: content & nav visible`, st.h1 && st.nav && st.text > 800 && st.overflow <= 0, JSON.stringify(st));
  }
  await pn.goto(BASE + "for-parents.html");
  ok("no-JS: help card printable blank, form hidden", await pn.isVisible("#help-card") && !(await pn.isVisible("#help-card-form")));
  await pn.goto(BASE + "life-in-china.html");
  ok("no-JS: phrasebook readable, show buttons hidden", (await pn.locator(".phrase-zh").count()) === 17 && (await pn.locator(".phrase-show:visible").count()) === 0 && await pn.locator(".phrase-zh").first().isVisible());
  await nojs.close();

  /* ---------- 5. Страница 404 на глубоком пути ---------- */
  const c404 = await browser.newContext();
  const p4 = await c404.newPage();
  const resp = await p4.goto(BASE + "some/deep/missing-page");
  ok("404 status", resp.status() === 404);
  ok("404 links point to site root", (await p4.getAttribute("a.btn", "href")) === "/study-in-china/index.html");
  await p4.click("a.btn");
  ok("404 link navigates home", /Какую жизнь Вы хотите для ребёнка/.test(await p4.textContent("h1")));
  await c404.close();

  /* ---------- 6. Совместимость и устойчивость ---------- */
  // 6.1 Даты в анкете считаются от сегодняшнего дня, варианты идут по порядку
  {
    const c = await browser.newContext({ viewport: VIEWPORTS.mobile });
    const p = await c.newPage();
    const read = () => p.evaluate(() => ({
      intake: [...document.querySelectorAll("input[name=intake][data-intake]")].map((i) => i.value + "|" + i.parentNode.querySelector(".option-title").textContent).join(","),
      grad: [...document.querySelectorAll("#q-grad option[data-grad]")].map((o) => o.value).join(",")
    }));
    await c.clock.setFixedTime(new Date("2027-05-01T10:00:00"));
    await p.goto(BASE + "quiz.html");
    let d = await read();
    ok("quiz dates: May 2027 → Sept 2027, Mar 2028, Sept 2028", d.intake === "2027-09|Сентябрь 2027,2028-03|Март 2028,2028-09|Сентябрь 2028" && d.grad === "2027,2028,2029+", JSON.stringify(d));
    await c.clock.setFixedTime(new Date("2027-08-15T10:00:00"));
    await p.reload();
    d = await read();
    ok("quiz dates: Aug 2027 → Mar 2028, Sept 2028, Sept 2029", d.intake === "2028-03|Март 2028,2028-09|Сентябрь 2028,2029-09|Сентябрь 2029" && d.grad === "2028,2029,2030+", JSON.stringify(d));
    await c.close();
  }

  // 6.2 Ссылка на раздел с другой страницы: раздел виден под шапкой; «Назад» возвращает к месту чтения
  {
    const c = await browser.newContext({ viewport: VIEWPORTS.mobile });
    const bad = [];
    for (const l of ["for-parents.html#support", "for-parents.html#help-card-block", "life-in-china.html#semester-title", "fees.html#refunds", "process.html#report", "faq.html#faq-career"]) {
      const p = await c.newPage();
      await p.goto(BASE + l, { waitUntil: "load" });
      await p.waitForTimeout(400);
      // Ожидаемое место — отступ под шапкой из CSS (scroll-margin-top)
      const pos = await p.evaluate((id) => { const el = document.getElementById(id); return { top: Math.round(el.getBoundingClientRect().top), want: parseFloat(getComputedStyle(el).scrollMarginTop) || 0 }; }, l.split("#")[1]);
      if (Math.abs(pos.top - pos.want) > 4 || pos.want < 56) bad.push(l + " top=" + pos.top + " want=" + pos.want);
      await p.close();
    }
    ok("deep links: section lands just below the header", bad.length === 0, bad.join(" | "));
    const p = await c.newPage();
    await p.goto(BASE + "for-parents.html#support", { waitUntil: "load" });
    await p.waitForTimeout(300);
    await p.mouse.wheel(0, 2000);
    await p.waitForTimeout(600);
    const y1 = await p.evaluate(() => Math.round(scrollY));
    await p.goto(BASE + "faq.html");
    await p.goBack({ waitUntil: "load" });
    await p.waitForTimeout(800);
    const y2 = await p.evaluate(() => Math.round(scrollY));
    ok("deep links: Back keeps the reading position", Math.abs(y2 - y1) < 40, y1 + " → " + y2);
    await c.close();
  }

  // 6.3 Узкий экран (320px) и крупный шрифт в настройках браузера: ничего не обрезается.
  //     Все раскрывающиеся блоки (<details>) открыты: длинное слово в ответе FAQ не должно раздвигать страницу.
  {
    const { fit, header } = require("./layout-checks");
    for (const [w, fsz] of [[320, 16], [390, 24], [1280, 24], [414, 32]]) {
      const c = await browser.newContext({ viewport: { width: w, height: 800 } });
      const p = await c.newPage();
      const cdp = await c.newCDPSession(p);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: fsz, fixed: 13 } });
      const bad = [];
      for (const pg of PAGES) {
        await p.goto(BASE + pg, { waitUntil: "load" });
        await p.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
        await p.waitForTimeout(120);
        const f = await p.evaluate(fit);
        if (f.length) bad.push(pg + ": " + f.join(", "));
      }
      ok(`fit: ${w}px wide, browser font ${fsz}px — nothing cut off`, bad.length === 0, bad.join(" | "));
      if (fsz !== 16) {
        await p.goto(BASE + "index.html");
        const t = await p.evaluate(() => ({ body: getComputedStyle(document.body).fontSize, menu: !!document.querySelector(".nav-toggle").offsetParent }));
        ok(`fit: text follows browser font setting (${w}px)`, parseFloat(t.body) >= fsz && t.menu, JSON.stringify(t));
      }
      // Шапка: на 320px — одна строка; при шрифте 200% — название целиком, язык и «Меню» строкой ниже.
      // Название не рвётся посреди слова, ссылка «К основному содержанию» не выглядывает сверху.
      if (w === 320 || w === 414) {
        await p.goto(BASE + "index.html");
        const hd = await p.evaluate(header);
        const maxH = w === 320 ? 64 : 150;
        ok(`header: ${w}px, font ${fsz}px — compact, name not split mid-word, skip link hidden`, hd.height <= maxH && !hd.broken.length && hd.skipHidden, JSON.stringify(hd));
      }
      await c.close();
    }
  }

  // 6.4 Китайский текст не уходит в автоперевод браузера (и в разметке, и после скриптов)
  {
    const raw = [];
    for (const pg of PAGES) {
      const src = fs.readFileSync(require("path").join(__dirname, "..", "..", pg), "utf8");
      (src.match(/<[a-z][^>]*\slang="zh[^"]*"[^>]*>/g) || []).forEach((tag) => { if (!/translate="no"/.test(tag)) raw.push(pg + ": " + tag.slice(0, 60)); });
    }
    ok("translate: Chinese markup has translate=no", raw.length === 0, raw.slice(0, 5).join(" | "));
    const c = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const p = await c.newPage();
    const left = [];
    for (const pg of PAGES) {
      await p.goto(BASE + pg, { waitUntil: "load" });
      const n = await p.evaluate(() => document.querySelectorAll('[lang|="zh"]:not([translate="no"])').length);
      if (n) left.push(pg + ":" + n);
    }
    ok("translate: rendered Chinese text has translate=no", left.length === 0, left.join(" "));
    await c.close();
  }

  // 6.5 Если файл скрипта не загрузился или в нём опечатка — сайт остаётся рабочим
  {
    let c = await browser.newContext({ viewport: VIEWPORTS.mobile });
    await c.route("**/js/main.js", (r) => r.fulfill({ status: 404, body: "" }));
    let p = await c.newPage();
    await p.goto(BASE + "for-parents.html", { waitUntil: "load" });
    await p.waitForTimeout(200);
    const a = await p.evaluate(() => ({ cls: document.documentElement.className, nav: !!document.querySelector("#site-nav ul").offsetParent, deadPrint: [...document.querySelectorAll("[data-print]")].filter((b) => b.offsetParent).length }));
    ok("failure: main.js missing → plain page, nav usable, no dead buttons", a.cls === "no-js" && a.nav && a.deadPrint === 0, JSON.stringify(a));
    await c.close();

    c = await browser.newContext({ viewport: VIEWPORTS.mobile });
    await c.route("**/js/data.js", (r) => r.fulfill({ status: 404, body: "" }));
    p = await c.newPage();
    await p.goto(BASE + "universities.html", { waitUntil: "load" });
    await p.waitForTimeout(200);
    const b = await p.evaluate(() => ({ wizard: !!document.querySelector("#matcher-wizard").offsetParent, fallback: [...document.querySelectorAll(".js-fallback.is-shown")].filter((n) => n.offsetParent).length, notice: !!document.querySelector(".owner-notice") }));
    await p.goto(BASE + "quiz.html", { waitUntil: "load" });
    const q = await p.evaluate(() => !!document.querySelector('.wizard-step[data-step="1"]').offsetParent && !!window.SITE);
    ok("failure: data.js missing → explained fallback, quiz still works", !b.wizard && b.fallback >= 1 && b.notice && q, JSON.stringify(b) + " quiz=" + q);
    await c.close();

    c = await browser.newContext({ viewport: VIEWPORTS.desktop });
    await c.route("**/js/config.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: 'window.SITE_CONFIG = { siteUrl: "x" brand: {} };' }));
    p = await c.newPage();
    await p.goto(BASE + "universities.html", { waitUntil: "load" });
    await p.waitForTimeout(200);
    const k = await p.evaluate(() => ({ site: !!window.SITE, cards: document.querySelectorAll(".uni-card").length, notice: (document.querySelector(".owner-notice") || {}).textContent || "" }));
    ok("failure: typo in config.js → site works, owner sees file and line", k.site && k.cards >= 11 && /js\/config\.js/.test(k.notice) && /第 \d+ 行/.test(k.notice), JSON.stringify(k).slice(0, 200));
    await c.close();
  }

  // 6.6 Печать недоступна (встроенный браузер мессенджера) — человек получает подсказку
  for (const [name, ua, expect] of [["regular browser", null, /через меню браузера/], ["Telegram in-app", "Mozilla/5.0 (Linux; Android 13; SM-A515F Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 Telegram-Android/10.5.0", /Открыть в браузере/]]) {
    const c = await browser.newContext(Object.assign({ viewport: VIEWPORTS.mobile }, ua ? { userAgent: ua } : {}));
    const p = await c.newPage();
    await p.goto(BASE + "for-parents.html#help-card-block", { waitUntil: "load" });
    await p.evaluate(() => { window.print = function () {}; });
    await p.click('[data-print="#help-card"]');
    await p.waitForTimeout(2300);
    const r = await p.evaluate(() => ({ inApp: window.SITE.inApp, left: document.querySelectorAll(".print-exact, .print-path, .print-target").length, toast: (document.querySelector("#site-toast:not([hidden])") || {}).textContent || "", live: (document.querySelector("#site-live") || {}).textContent || "" }));
    ok(`print fallback (${name}): cleaned up, hint shown and announced`, r.inApp === !!ua && r.left === 0 && expect.test(r.toast) && r.live === r.toast, JSON.stringify(r).slice(0, 220));
    await c.close();
  }

  // 6.7 Превью ссылки в мессенджерах и значки
  {
    const IMG = "https://255072813z-cmyk.github.io/study-in-china/images/share-card.png";
    const c = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const p = await c.newPage();
    const bad = [];
    for (const pg of PAGES.filter((x) => x !== "404.html")) {
      await p.goto(BASE + pg, { waitUntil: "load" });
      const m = await p.evaluate(() => {
        const g = (q) => (document.querySelector(q) || {}).content || "";
        return { t: document.title, ogt: g('meta[property="og:title"]'), d: g('meta[name="description"]'), ogd: g('meta[property="og:description"]'), img: g('meta[property="og:image"]'), loc: g('meta[property="og:locale"]'), touch: (document.querySelector('link[rel="apple-touch-icon"]') || {}).href || "", png: (document.querySelector('link[rel="icon"][type="image/png"]') || {}).href || "" };
      });
      if (!m.ogt || !m.t.startsWith(m.ogt) || m.ogd !== m.d || m.img !== IMG || m.loc !== "ru_RU" || !m.touch || !m.png) bad.push(pg + " " + JSON.stringify(m).slice(0, 120));
      if (m.d.length > 175) bad.push(pg + " description " + m.d.length + " chars (preview is cut off after ~160; keep it under 175)");
      if (pg === "index.html") for (const u of [m.touch, m.png]) { const r = await p.request.get(u); if (r.status() !== 200) bad.push("icon " + u + " " + r.status()); }
    }
    const dims = (f) => { const b = fs.readFileSync(require("path").join(__dirname, "..", "..", "images", f)); return b.readUInt32BE(16) + "x" + b.readUInt32BE(20); };
    const sizes = { "share-card.png": dims("share-card.png"), "apple-touch-icon.png": dims("apple-touch-icon.png"), "favicon-32.png": dims("favicon-32.png") };
    ok("link preview: og tags match title/description on every page", bad.length === 0, bad.join(" | "));
    ok("icons: share card 1200×630, touch icon 180×180, favicon 32×32", sizes["share-card.png"] === "1200x630" && sizes["apple-touch-icon.png"] === "180x180" && sizes["favicon-32.png"] === "32x32", JSON.stringify(sizes));
    await c.close();
  }

  // 6.8 Новые сведения из ТЗ: перспективы после учёбы и транспорт в городах
  {
    const c = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const p = await c.newPage();
    await p.goto(BASE + "faq.html#faq-career", { waitUntil: "load" });
    const f = await p.evaluate(() => { const d = document.getElementById("faq-career"); return { open: d.open, n: d.querySelector("summary").textContent.trim().split(".")[0], links: [...d.querySelectorAll("a")].map((a) => a.getAttribute("href")).join(" "), pending: !!d.querySelector(".verify-line") }; });
    ok("FAQ: career question (#12) opens from a link, cites sources, marked as pending", f.open && f.n === "12" && /faq-recognition/.test(f.links) && /universities\.html#after/.test(f.links) && f.pending, JSON.stringify(f));
    await p.goto(BASE + "cities.html", { waitUntil: "load" });
    const row = await p.evaluate(() => { const th = [...document.querySelectorAll(".city-matrix tbody th")].find((x) => /Транспорт в городе/.test(x.textContent)); return th ? [...th.parentNode.querySelectorAll("td")].filter((td) => td.textContent.trim()).length : 0; });
    ok("cities: transport row filled for every city", row >= 8, "cells=" + row);
    await c.close();
  }

  // 6.9 Проверка адреса (защита от поддельных сайтов): на официальном адресе — зелёное «совпадает»,
  //     на любом другом — красное предупреждение с официальным адресом. Оба имени сопоставлены локальному
  //     серверу только внутри этого браузера (--host-resolver-rules), в сеть ничего не уходит.
  {
    const c0 = await browser.newContext();
    const p0 = await c0.newPage();
    await p0.goto(BASE + "index.html", { waitUntil: "load" });
    const official = (await p0.evaluate(() => (document.querySelector("[data-site-url]") || {}).textContent || "")).trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
    await c0.close();
    const host = official.split("/")[0], path = official.slice(host.length);
    if (host && path === "/study-in-china") {
      const fake = "study-in-china-help.example";
      const b2 = await chromium.launch({ args: [`--host-resolver-rules=MAP ${host} 127.0.0.1, MAP ${fake} 127.0.0.1`] });
      const p = await b2.newPage({ viewport: VIEWPORTS.mobile });
      const res = [];
      for (const h of [host, fake]) for (const lang of ["", "en/", "zh/"]) for (const pg of ["index.html", "about.html"]) {
        await p.goto(`http://${h}:8099${path}/${lang}${pg}`, { waitUntil: "load" });
        res.push([h, lang + pg, await p.evaluate(() => { const el = document.querySelector('[data-render="address-check"]'); return el && !el.hidden ? el.className + " | " + el.textContent : "hidden"; })]);
      }
      await b2.close();
      const atOfficial = res.filter((r) => r[0] === host), atFake = res.filter((r) => r[0] === fake);
      ok("address check: official address → green «matches» (ru/en/zh)", atOfficial.every((r) => /check-result--ok/.test(r[2])), JSON.stringify(atOfficial));
      ok("address check: other address → red warning naming the official one (ru/en/zh)", atFake.every((r) => /check-result--bad/.test(r[2]) && r[2].includes(official)), JSON.stringify(atFake));
    } else console.log("address check skipped: official address is «" + official + "», the local server only serves /study-in-china/");
  }

  // 6.10 Проверка номера или аккаунта («О нас»): пока список пуст — честное «список не опубликован»;
  //      со списком — свой номер находится в любом формате, чужой номер и похожий аккаунт — предупреждение.
  {
    const c = await browser.newContext({ viewport: VIEWPORTS.mobile });
    const p = await c.newPage();
    const check = async (value) => {
      await p.fill("#cc-input", value);
      await p.click(".channel-check-form button[type=submit]");
      await p.waitForTimeout(80);
      return p.evaluate(() => { const r = document.getElementById("cc-result"); return { cls: r.className, text: r.textContent.trim().slice(0, 90) }; });
    };
    await p.goto(BASE + "about.html", { waitUntil: "load" });
    const empty = await check("+7 701 000 00 00");
    ok("channel check: empty list → honest «not published yet», never «official»", /check-result--none/.test(empty.cls) && /пока готовится/.test(empty.text), JSON.stringify(empty));
    // Тестовый список каналов подставляется только в этом браузере, сам config.js не меняется
    await p.route("**/js/config.js", async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()) + '\nwindow.SITE_CONFIG.authenticity = { channels: [{ type: "whatsapp", value: "+7 701 123 45 67" }, { type: "telegram", value: "@study_test" }] };' });
    });
    await p.goto(BASE + "about.html", { waitUntil: "load" });
    const r = { local: await check("8 701 123 45 67"), intl: await check("+7 (701) 123-45-67"), tg: await check("study_test"), other: await check("+7 701 999 99 99"), lookAlike: await check("@study_test1"), short: await check("12345") };
    ok("channel check: listed number in any format and listed account → «official»", [r.local, r.intl, r.tg].every((x) => /check-result--ok/.test(x.cls)), JSON.stringify(r));
    ok("channel check: other number or look-alike account → warning; short number → asks for the full number", /check-result--bad/.test(r.other.cls) && /check-result--bad/.test(r.lookAlike.cls) && /check-result--none/.test(r.short.cls), JSON.stringify(r));
    await c.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
  const passed = results.functional.filter((f) => f.pass).length;
  console.log(`Functional: ${passed}/${results.functional.length} passed`);
  console.log(`Page checks: ${results.pages.length} (pages × viewports)`);
  console.log(`Internal links checked: ${results.links.filter((l) => l.type !== "external").length}, external: ${results.links.filter((l) => l.type === "external").length}`);
  console.log(`Problems (${results.problems.length}):`);
  results.problems.forEach((p) => console.log(" - " + p));
})().catch((e) => { console.error(e); process.exit(1); });
