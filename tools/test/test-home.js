// Главная — восемь шагов убеждения родителя (зачем за границу → почему Китай → что даст → по карману ли → безопасно ли →
// в какие университеты → почему мы → как записаться и оплатить) и сквозные элементы — на трёх языках (RU, EN, ZH).
// Проверяется то, что не видно по одной странице: порядок блоков, связь с data.js (ступени расходов, цифры),
// краткость блоков, кнопка «Связаться с консультантом», шапка на разных ширинах, «Следующий раздел · N из 9»,
// страница «Зачем Китай» и раздел «Запись, договор, оплата» на странице «Этапы».
// Запуск: node tools/test/server.js &  NODE_PATH=$(npm root -g) node tools/test/test-home.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), vm = require("vm");
const { fit, header } = require("./layout-checks.js");

const ROOT = path.join(__dirname, "..", "..");
const BASE = "http://localhost:8099/study-in-china/";
const LANGS = { ru: "", en: "en/", zh: "zh/" };
const VP = { mobile: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 900 } };
// Порядок блоков главной — как в требованиях заказчика (восемь шагов): каждый вопрос родителей — свой блок
//   1 зачем за границу · 2 почему Китай · 3 что даст ребёнку · 4 по карману ли · 5 безопасно ли ·
//   6 в какие университеты · 7 почему мы · 8 как записаться, подписать и оплатить
const BLOCKS = ["abroad", "china", "gains", "costs", "safety", "universities", "trust", "apply"];
// Страницы знакомства идут в том же порядке (здесь «безопасность» стоит перед «университетами», как на главной)
const JOURNEY = ["why-china.html", "fees.html", "for-parents.html", "life-in-china.html", "universities.html", "cities.html", "about.html", "process.html", "quiz.html"];
const NO_BAR = ["quiz.html", "contact.html"];
const BAR_LABEL = { ru: "Связаться с консультантом", en: "Contact a consultant", zh: "联系顾问" };
const TYPICAL_KEY = "Типичная ситуация"; // метка на карточках «типичных ситуаций» (это не клиенты и не истории)

const problems = [], passed = [];
function ok(name, pass, detail) { if (pass) passed.push(name); else problems.push("FAIL " + name + (detail ? " — " + detail : "")); }
const sameSet = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/* ---------- Данные сайта и словари ---------- */
const sb = { console }; sb.window = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, "js/data.js"), "utf8"), sb);
const D = sb.SITE_DATA;
const COUNTS = {
  universities: D.universities.length, cities: D.cityOrder.length, budget: D.budgetItems.length, faq: D.faq.length,
  scholarships: Object.keys(D.scholarshipTypes).length, refunds: D.refundCases.length, fields: Object.keys(D.fieldLabels).length
};
const DICT = { en: require(path.join(ROOT, "i18n/en.json")), zh: require(path.join(ROOT, "i18n/zh.json")) };
const raw = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

/* ---------- Выполняется внутри страницы ---------- */
function homeFacts() {
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const secs = [...document.querySelectorAll("main > section")];
  const blocks = secs.slice(1).map((s) => {
    const h = s.querySelector("h2");
    const deep = [...s.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((x) => !/^(#|https?:|mailto:|tel:)/.test(x) && /\.html/.test(x));
    return {
      id: s.id, labelled: !!h && s.getAttribute("aria-labelledby") === h.id, h2: vis(h), deep: deep.length,
      text: s.innerText.replace(/\s+/g, " ").trim().length, lead: ((s.querySelector(".block-head p") || {}).textContent || "").trim().length,
      cards: s.querySelectorAll(".pillars > li, .paths > li, .tiers > li, .stats > li, .scenario, .card, .apply-card, .tile-photo").length
    };
  });
  const hero = secs[0], cta = hero && hero.querySelector(".btn-primary"), h1 = document.querySelector("h1");
  const tiers = [...document.querySelectorAll(".tiers > li")].map((li) => ({ tier: li.getAttribute("data-tier"), cities: (li.querySelector(".tier-cities") || {}).textContent }));
  const price = (document.querySelector("main").innerText.match(/[$€¥]\s?\d|\d[\d\s.,]*\s?(USD|EUR|RMB|CNY|yuan|юан|долл|руб|тенге|сом|сум|元|美元|人民币)/gi) || []);
  return {
    order: secs.map((s) => s.id || (s.classList.contains("hero") ? "hero" : "?")), blocks, h1s: document.querySelectorAll("h1").length,
    heroCtaBottom: cta ? Math.round(cta.getBoundingClientRect().bottom) : null, h1Bottom: h1 ? Math.round(h1.getBoundingClientRect().bottom) : null,
    stats: [...document.querySelectorAll("[data-stat]")].map((e) => [e.getAttribute("data-stat"), e.textContent.trim()]),
    shelf: document.querySelectorAll('[data-render="uni-shelf"] li.tile-photo').length,
    stories: [...document.querySelectorAll("#universities .scenario--compact")].map((a) => ({ img: !!a.querySelector("img") && a.querySelector("img").naturalWidth > 0, text: a.innerText })),
    q: secs.slice(1).map((s) => { const h = s.querySelector("h2"); return h ? h.textContent.trim() : ""; }),
    eyebrows: secs.slice(1).map((s) => { const e = s.querySelector(".eyebrow"); return e ? e.textContent.trim() : ""; }),
    stepsText: [...document.querySelectorAll("#apply .steps > li > p")].filter(vis).length, steps: document.querySelectorAll("#apply .steps > li").length,
    subs: [...document.querySelectorAll("#safety .block-sub, #universities .block-sub")].map((e) => e.parentElement.closest("section").id),
    casesHidden: !!document.querySelector('#trust [data-render="cases"]') && document.querySelector('#trust [data-render="cases"]').hidden,
    tiers, price, height: document.documentElement.scrollHeight,
    consultInDom: document.querySelectorAll(".consult-bar").length, fit: null
  };
}

function navFacts() {
  const nav = document.querySelector("#site-nav ul"), cont = document.querySelector(".header-inner");
  const items = [...nav.querySelectorAll(":scope > li")].filter((li) => li.getClientRects().length > 0 && !li.classList.contains("nav-lang"));
  const cs = getComputedStyle(cont), contRight = cont.getBoundingClientRect().right - parseFloat(cs.paddingRight);
  const tops = new Set(items.map((li) => Math.round(li.getBoundingClientRect().top)));
  const last = items.length ? Math.max(...items.map((li) => li.getBoundingClientRect().right)) : 0;
  return {
    toggle: getComputedStyle(document.querySelector(".nav-toggle")).display !== "none", rows: tops.size, last: Math.round(last), contRight: Math.round(contRight),
    extra: [...document.querySelectorAll(".nav-extra")].map((li) => getComputedStyle(li).display), visibleLinks: items.length,
    scrollW: document.documentElement.scrollWidth, vw: window.innerWidth, hdr: null
  };
}

// На сайте включена плавная прокрутка (scroll-behavior: smooth), поэтому везде — мгновенная, иначе замеры идут во время анимации
const TOP = "window.scrollTo({ top: 0, behavior: \"instant\" })";
async function settle(page) {
  await page.evaluate(async () => {
    for (const img of document.images) { img.scrollIntoView({ behavior: "instant", block: "center", inline: "center" }); await new Promise((r) => setTimeout(r, 90)); }
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 6000 }).catch(() => {});
  await page.evaluate(() => { for (const s of document.querySelectorAll(".stories-grid, .shelf")) s.scrollLeft = 0; window.scrollTo({ top: 0, behavior: "instant" }); });
  await page.waitForTimeout(250);
}
async function open(ctx, url) {
  const page = await ctx.newPage(), errors = [], bad = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
  await page.goto(url, { waitUntil: "load" });
  await settle(page);
  page.__errors = errors; page.__bad = bad;
  return page;
}

(async () => {
  /* ===== 1. Без браузера: исходный HTML и data.js ===== */
  {
    const home = raw("index.html");
    const secs = [...home.matchAll(/<section class="([^"]*)"(?: id="([^"]+)")? aria-labelledby="([^"]+)"/g)];
    ok("home (html): порядок блоков", JSON.stringify(secs.map((m) => m[2] || "hero")) === JSON.stringify(["hero", ...BLOCKS]), secs.map((m) => m[2] || "hero").join(","));
    ok("home (html): у каждого блока есть заголовок, на который указывает aria-labelledby", secs.every((m) => home.includes(`id="${m[3]}"`)));
    // Ступени расходов на главной = costLevel городов из data.js
    const tiers = {};
    for (const m of home.matchAll(/<li data-tier="(\d)">[\s\S]*?<span class="tier-name">([^<]+)<\/span>[\s\S]*?<span class="tier-cities">([^<]+)<\/span>/g)) tiers[m[1]] = { name: m[2], cities: m[3].split(" · ") };
    const want = {};
    for (const id of D.cityOrder) { const c = D.cities[id]; (want[c.costLevel] = want[c.costLevel] || []).push(c.nameRu); }
    for (const n of [1, 2, 3]) {
      ok(`home (html): ступень расходов ${n} = города из data.js`, !!tiers[n] && sameSet(tiers[n].cities, want[n] || []), JSON.stringify(tiers[n]) + " ≠ " + JSON.stringify(want[n]));
      ok(`home (html): название ступени ${n} совпадает с подписью в data.js`, !!tiers[n] && D.costLevelLabels[n].toLowerCase().startsWith(tiers[n].name.toLowerCase()), tiers[n] && tiers[n].name + " / " + D.costLevelLabels[n]);
    }
    // Запасные цифры в HTML (до запуска скриптов) совпадают с data.js — иначе без JS человек увидит устаревшее число
    const stale = [];
    for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith(".html"))) {
      for (const m of raw(f).matchAll(/data-stat="(\w+)"[^>]*>(\d+)</g)) if (COUNTS[m[1]] !== +m[2]) stale.push(`${f}: ${m[1]}=${m[2]} (в data.js ${COUNTS[m[1]]})`);
    }
    ok("цифры data-stat в HTML совпадают с data.js", stale.length === 0, stale.join("; "));
    // Деньги и «живые» истории: на главной и в «Зачем Китай» нет выдуманных сумм
    for (const f of ["index.html", "why-china.html"]) {
      const text = raw(f).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
      const hit = text.match(/[$€¥]\s?\d|\d[\d\s.,]*\s?(USD|EUR|RMB|CNY|юан|долл|тенге|сом\b|сум\b)/gi) || [];
      ok(`${f}: нет выдуманных сумм`, hit.length === 0, hit.join(" | "));
    }
    // По просьбе заказчика надпись «не реальный клиент» нигде не пишем (на русском, английском и китайском; страницы и скрипты)
    {
      const BANNED = [/не\s+реальн\w*\s+клиент/i, /а\s+не\s+истори\w*\s+клиент/i, /not\s+a\s+real\s+client/i, /not\s+client\s+stories/i, /(并非|不是|非)真实客户/, /(并非|不是)客户(的)?(故事|案例)/];
      const files = [];
      for (const dir of ["", "en/", "zh/"]) for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((x) => x.endsWith(".html"))) files.push(dir + f);
      for (const dir of ["js/", "js/en/", "js/zh/"]) for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((x) => x.endsWith(".js"))) files.push(dir + f);
      const found = [];
      for (const f of files) for (const re of BANNED) { const m = raw(f).match(re); if (m) found.push(`${f}: «${m[0]}»`); }
      ok(`на сайте нет надписи «не реальный клиент» (файлов: ${files.length}, три языка)`, files.length >= 40 && found.length === 0, found.join(" | ") || files.length + " файлов");
    }
  }

  const browser = await chromium.launch();

  /* ===== 2. Главная: три языка × три ширины ===== */
  const measured = [];
  for (const [lang, pre] of Object.entries(LANGS)) {
    for (const [vpName, vp] of Object.entries(VP)) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      const page = await open(ctx, BASE + pre + "index.html");
      const tag = `${lang} home @${vpName}`;
      const f = await page.evaluate(homeFacts);
      f.fit = await page.evaluate(fit);
      ok(`${tag}: нет ошибок консоли и битых запросов`, page.__errors.length === 0 && page.__bad.length === 0, page.__errors.concat(page.__bad).join(" | "));
      ok(`${tag}: порядок блоков`, JSON.stringify(f.order) === JSON.stringify(["hero", ...BLOCKS]), f.order.join(","));
      ok(`${tag}: один H1`, f.h1s === 1);
      ok(`${tag}: у каждого блока виден заголовок H2`, f.blocks.every((b) => b.h2 && b.labelled), f.blocks.filter((b) => !b.h2 || !b.labelled).map((b) => b.id).join(","));
      ok(`${tag}: заголовок каждого блока — вопрос родителя`, f.q.length === BLOCKS.length && f.q.every((x) => /[?？]$/.test(x)), f.q.filter((x) => !/[?？]$/.test(x)).join(" | "));
      ok(`${tag}: над заголовками стоит номер вопроса — от 1 до ${BLOCKS.length} из ${BLOCKS.length}`, f.eyebrows.length === BLOCKS.length && f.eyebrows.every((x, i) => new RegExp(`(^|\\D)${i + 1}\\s*(из|of|/)\\s*${BLOCKS.length}(\\D|$)`).test(x)), f.eyebrows.join(" | "));
      ok(`${tag}: у каждого блока есть переход на отдельную страницу («узнать больше»)`, f.blocks.every((b) => b.deep >= 1), f.blocks.filter((b) => b.deep < 1).map((b) => b.id).join(","));
      ok(`${tag}: нет горизонтальной прокрутки и обрезанного`, f.fit.length === 0, f.fit.join(" ; "));
      ok(`${tag}: цифры совпадают с data.js`, f.stats.length >= 4 && f.stats.every(([k, v]) => COUNTS[k] === +v), JSON.stringify(f.stats));
      ok(`${tag}: три ступени расходов`, f.tiers.length === 3 && f.tiers.every((t) => t.cities && t.cities.trim()));
      const withPhoto = D.universities.filter((u) => u.photo && D.photos[u.photo]).length;
      ok(`${tag}: полка университетов (до 6)`, f.shelf === Math.min(6, withPhoto), f.shelf + " карточек");
      ok(`${tag}: три карточки типичных ситуаций (в блоке про университеты), у каждой фото`, f.stories.length === 3 && f.stories.every((s) => s.img), f.stories.length + "");
      ok(`${tag}: у блоков «безопасность» и «университеты» есть подзаголовок со второй мыслью`, JSON.stringify(f.subs) === JSON.stringify(["safety", "universities"]), f.subs.join(","));
      ok(`${tag}: блок про реальные истории скрыт, пока нет письменных согласий`, f.casesHidden === true);
      ok(`${tag}: в блоке записи видны все пять шагов вместе с описаниями`, f.steps === 5 && f.stepsText === 5, f.steps + " шагов, описаний " + f.stepsText);
      const typical = lang === "ru" ? TYPICAL_KEY : DICT[lang][TYPICAL_KEY];
      ok(`${tag}: карточки подписаны «${typical}», а не выдают себя за клиентов`, !!typical && f.stories.every((s) => s.text.includes(typical)), typical);
      ok(`${tag}: на странице нет сумм в валюте`, f.price.length === 0, f.price.join(" | "));
      ok(`${tag}: кнопка связи есть на странице ровно одна`, f.consultInDom === 1, f.consultInDom + "");
      if (vpName === "mobile") {
        // Первый экран телефона: заголовок и главная кнопка видны без прокрутки
        ok(`${tag}: на первом экране видны заголовок и кнопка`, f.h1Bottom < vp.height && f.heroCtaBottom !== null && f.heroCtaBottom <= vp.height, `H1 до ${f.h1Bottom}, кнопка до ${f.heroCtaBottom}, экран ${vp.height}`);
      }
      measured.push({ tag, height: f.height, leads: f.blocks.map((b) => b.lead), texts: f.blocks.map((b) => b.text), cards: f.blocks.map((b) => b.cards) });
      if (vpName === "mobile") {
        // Краткость: короткий абзац под заголовком блока, не слишком много карточек в одном блоке
        const LEAD = { ru: 330, en: 330, zh: 150 }[lang];
        ok(`${tag}: вступление блока ≤ ${LEAD} знаков`, f.blocks.every((b) => b.lead <= LEAD), f.blocks.filter((b) => b.lead > LEAD).map((b) => b.id + ":" + b.lead).join(", "));
        // В блоке «Университеты» — полка из шести университетов и три типичные ситуации: до 9; в остальных — до 6
        const capOf = (b) => (b.id === "universities" ? 9 : 6);
        ok(`${tag}: в блоке не больше 6 карточек (в «Университетах» — до 9)`, f.blocks.every((b) => b.cards <= capOf(b)), f.blocks.filter((b) => b.cards > capOf(b)).map((b) => b.id + ":" + b.cards).join(", "));
        const MAXH = { ru: 18800, en: 18100, zh: 15800 }[lang];
        ok(`${tag}: длина страницы на телефоне ≤ ${MAXH}px`, f.height <= MAXH, f.height + "px");
      }
      await page.close(); await ctx.close();
    }
  }
  console.log("Замеры главной (длина страницы; вступления; знаков в блоках; карточек):");
  for (const m of measured) console.log("  " + m.tag.padEnd(20), String(m.height).padStart(6), "px | lead", m.leads.join("/"), "| text", Math.max(...m.texts), "| cards", Math.max(...m.cards));

  /* ===== 2б. Первый экран на невысоких телефонах: заголовок и золотая кнопка видны без прокрутки ===== */
  for (const [lang, pre] of Object.entries(LANGS)) {
    for (const vp of [{ width: 360, height: 640 }, { width: 375, height: 667 }, { width: 360, height: 740 }]) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      const page = await open(ctx, BASE + pre + "index.html");
      const f = await page.evaluate(homeFacts);
      ok(`${lang} home @${vp.width}×${vp.height}: на первом экране видны заголовок и кнопка`, f.h1Bottom < vp.height && f.heroCtaBottom !== null && f.heroCtaBottom <= vp.height, `H1 до ${f.h1Bottom}, кнопка до ${f.heroCtaBottom}, экран ${vp.height}`);
      await page.close(); await ctx.close();
    }
  }

  /* ===== 3. Кнопка «Связаться с консультантом» ===== */
  for (const [lang, pre] of Object.entries(LANGS)) {
    for (const [vpName, vp] of Object.entries({ mobile: VP.mobile, desktop: VP.desktop })) {
      for (const pg of ["index.html", "fees.html", "why-china.html"]) {
        const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
        const page = await open(ctx, BASE + pre + pg);
        const tag = `${lang}/${pg} @${vpName}`, bar = page.locator(".consult-bar");
        ok(`${tag}: кнопка связи скрыта в самом начале страницы`, !(await bar.isVisible()));
        await page.evaluate(() => window.scrollTo({ top: 1000, behavior: "instant" })); await page.waitForTimeout(400);
        ok(`${tag}: кнопка связи появляется после прокрутки`, await bar.isVisible());
        const label = (await bar.locator("[data-consult-link]").textContent()).trim(), href = await bar.locator("[data-consult-link]").getAttribute("href");
        ok(`${tag}: подпись и ссылка кнопки`, label === BAR_LABEL[lang] && /^contact\.html/.test(href), label + " → " + href);
        const box = await bar.locator("[data-consult-link]").boundingBox();
        ok(`${tag}: кнопка не ниже 44 px и не в две строки`, box && box.height >= 44 && box.height <= 60, box && Math.round(box.height) + "px");
        // Внизу страницы кнопка не закрывает текст подвала
        await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" })); await page.waitForTimeout(400);
        const covered = await page.evaluate(() => {
          const b = document.querySelector(".consult-bar").getBoundingClientRect(), out = [];
          for (const el of document.querySelectorAll(".site-footer a, .site-footer p, .site-footer li, .site-footer h2")) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            if (r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom) out.push((el.textContent || "").trim().slice(0, 30));
          }
          return out.slice(0, 3);
        });
        ok(`${tag}: внизу страницы кнопка не закрывает текст подвала`, covered.length === 0, covered.join(" | "));
        ok(`${tag}: у html класс has-consult`, await page.evaluate(() => document.documentElement.classList.contains("has-consult")));
        if (pg === "index.html" && vpName === "mobile") {
          await page.emulateMedia({ media: "print" });
          ok(`${tag}: при печати кнопки нет`, !(await bar.isVisible()));
        }
        await page.close(); await ctx.close();
      }
      for (const pg of NO_BAR) {
        const ctx = await browser.newContext({ viewport: vp });
        const page = await open(ctx, BASE + pre + pg);
        ok(`${lang}/${pg} @${vpName}: на странице связи и в анкете кнопки связи нет`, (await page.locator(".consult-bar").count()) === 0);
        await page.close(); await ctx.close();
      }
    }
  }
  // Без JavaScript кнопка связи остаётся на месте и ведёт на «Контакты»
  {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: VP.mobile });
    const page = await ctx.newPage();
    await page.goto(BASE + "index.html");
    ok("без JS: кнопка связи видна и ведёт на «Контакты»", (await page.locator(".consult-bar [data-consult-link]").isVisible()) && /contact\.html/.test(await page.locator(".consult-bar [data-consult-link]").getAttribute("href")));
    const f = await page.evaluate(() => ({
      h2: [...document.querySelectorAll("main > section h2")].filter((h) => h.getClientRects().length > 0).length,
      tiers: [...document.querySelectorAll(".tiers > li")].filter((l) => l.getClientRects().length > 0).length,
      stats: [...document.querySelectorAll("[data-stat]")].map((e) => [e.getAttribute("data-stat"), e.textContent.trim()])
    }));
    ok("без JS: на главной видны все 8 заголовков блоков", f.h2 === 8, f.h2 + "");
    ok("без JS: видны ступени расходов и верные цифры", f.tiers === 3 && f.stats.every(([k, v]) => COUNTS[k] === +v), JSON.stringify(f));
    await ctx.close();
  }

  /* ===== 4. Шапка на разных ширинах: меню не ломается, лишние пункты прячутся ===== */
  for (const [lang, pre] of Object.entries(LANGS)) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await open(ctx, BASE + pre + "index.html");
    for (const w of [1100, 1180, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(120);
      const n = await page.evaluate(navFacts), h = await page.evaluate(header);
      const tag = `${lang} шапка @${w}`;
      ok(`${tag}: страница не шире экрана`, n.scrollW <= n.vw, n.scrollW + " > " + n.vw);
      ok(`${tag}: название организации не разорвано`, h.broken.length === 0, h.broken.join(","));
      if (w >= 1180) {
        ok(`${tag}: меню в одну строку и внутри контейнера`, !n.toggle && n.rows === 1 && n.last <= n.contRight + 1, JSON.stringify(n));
        ok(`${tag}: «Города» и «Запись и этапы» убраны из верхнего меню (они есть в подвале и в «Следующем разделе»)`, n.extra.length === 2 && n.extra.every((d) => d === "none"), n.extra.join(","));
      } else {
        ok(`${tag}: на узком экране меню за кнопкой «Меню»`, n.toggle);
        await page.click(".nav-toggle");
        const all = await page.evaluate(() => [...document.querySelectorAll("#site-nav a[href]")].filter((a) => a.getClientRects().length > 0).map((a) => a.getAttribute("href")));
        ok(`${tag}: в открытом меню есть все разделы`, JOURNEY.concat(["faq.html", "contact.html"]).every((x) => all.some((y) => y.endsWith(x))), all.join(","));
        await page.keyboard.press("Escape");
      }
    }
    await page.close(); await ctx.close();
  }

  /* ===== 5. «Следующий раздел · N из 9» и пройденный путь ===== */
  for (const [lang, pre] of Object.entries(LANGS)) {
    const ctx = await browser.newContext({ viewport: VP.desktop });
    for (const [i, pg] of JOURNEY.entries()) {
      const page = await open(ctx, BASE + pre + pg);
      const j = await page.evaluate(() => {
        const n = document.querySelector(".next-step");
        if (!n) return null;
        const a = n.querySelector("a.btn"), here = n.querySelector("[aria-current=step]"), items = [...n.querySelectorAll(".route li")];
        return { eyebrow: n.querySelector(".eyebrow").textContent, href: a && a.getAttribute("href"), items: items.length, hereIdx: items.findIndex((li) => li.contains(here)), nextIdx: items.findIndex((li) => li.classList.contains("route-next")) };
      });
      const cur = await page.evaluate(() => { const a = document.querySelector('#site-nav a[aria-current="page"]'); return a && a.getAttribute("href"); });
      const tag = `${lang}/${pg}`;
      if (i === JOURNEY.length - 1) {
        ok(`${tag}: последняя страница пути без блока «Следующий раздел»`, j === null);
      } else {
        ok(`${tag}: «Следующий раздел» — ${i + 2} из ${JOURNEY.length}, ведёт на ${JOURNEY[i + 1]}`, !!j && j.href === JOURNEY[i + 1] && new RegExp(`${i + 2}\\D+${JOURNEY.length}|${i + 2}\\/${JOURNEY.length}`).test(j.eyebrow) && j.items === JOURNEY.length && j.hereIdx === i && j.nextIdx === i + 1, JSON.stringify(j));
      }
      ok(`${tag}: в меню отмечена текущая страница`, cur === pg, cur);
      await page.close();
    }
    const page = await open(ctx, BASE + pre + "index.html");
    ok(`${lang}/index.html: на главной нет блока «Следующий раздел»`, (await page.locator(".next-step").count()) === 0);
    await page.close(); await ctx.close();
  }

  /* ===== 6. «Зачем Китай»: зачем за границу → почему Китай → что получает ребёнок → будущее → язык → пределы ===== */
  for (const [lang, pre] of Object.entries(LANGS)) {
    const ctx = await browser.newContext({ viewport: VP.desktop });
    const page = await open(ctx, BASE + pre + "why-china.html");
    const f = await page.evaluate(() => ({
      ids: [...document.querySelectorAll("main > section")].map((s) => s.id),
      toc: [...document.querySelectorAll(".toc a, .page-toc a")].map((a) => a.getAttribute("href")),
      rows: [...document.querySelectorAll("#compare table tbody tr")].map((tr) => tr.children.length),
      pending: document.querySelectorAll("#compare .badge--PENDING").length,
      limits: document.querySelectorAll("#limits .card").length,
      abroadCards: document.querySelectorAll("#abroad .grid-3 > .card").length,
      fit: document.querySelectorAll("#abroad .check-list li").length, notFit: document.querySelectorAll("#abroad .dash-list li").length,
      valueCards: document.querySelectorAll("#value .card").length,
      h1: document.querySelectorAll("h1").length
    }));
    const tag = `${lang}/why-china`;
    ok(`${tag}: разделы по порядку шагов`, JSON.stringify(f.ids) === JSON.stringify(["abroad", "compare", "value", "future", "language", "limits"]), f.ids.join(","));
    ok(`${tag}: ссылки оглавления ведут на существующие разделы и идут в том же порядке`, f.toc.length === f.ids.length && f.toc.every((h, i) => h === "#" + f.ids[i]), f.toc.join(","));
    ok(`${tag}: «зачем за границу»: три довода и два списка («подходит, если» / «обдумать ещё раз, если»)`, f.abroadCards === 3 && f.fit === 3 && f.notFit === 3, JSON.stringify([f.abroadCards, f.fit, f.notFit]));
    ok(`${tag}: «что получает ребёнок» — две карточки о Китае`, f.valueCards === 2, f.valueCards + "");
    ok(`${tag}: в сравнении 3 столбца и не меньше 6 критериев`, f.rows.length >= 6 && f.rows.every((n) => n === 3), JSON.stringify(f.rows));
    ok(`${tag}: сравнение помечено «информация уточняется»`, f.pending >= 1, f.pending + "");
    ok(`${tag}: раздел «пределы» содержит 6 карточек`, f.limits === 6, f.limits + "");
    ok(`${tag}: один H1`, f.h1 === 1);
    await page.close(); await ctx.close();
  }

  /* ===== 7. «Запись, договор, оплата»: страница «Этапы» и ссылки с главной ===== */
  {
    const proc = raw("process.html");
    const ids = [...proc.matchAll(/<section class="[^"]*" aria-labelledby="[^"]+" id="([^"]+)"/g)].map((m) => m[1]);
    ok("process (html): первым идёт раздел «Запись, договор, оплата»", ids[0] === "sign-and-pay" && ids.length === 6, ids.join(","));
    const sec = (proc.match(/id="sign-and-pay">([\s\S]*?)<\/section>/) || [])[1] || "";
    ok("process (html): четыре шага — запись, предложение, договор, оплата", (sec.match(/<ol class="steps">[\s\S]*?<\/ol>/) || [""])[0].split("<li").length - 1 === 4);
    ok("process (html): есть ссылки на десять вопросов к договору и на условия возврата", /for-parents\.html#contract-check/.test(sec) && /fees\.html#refunds/.test(sec));
    ok("process (html): способы оплаты, график и образец договора помечены «требуется подтверждение»", /badge--CLIENT_INPUT/.test(sec));
    ok("process (html): нет выдуманных реквизитов и сумм", !/[$€¥]\s?\d|\d[\d\s.,]*\s?(USD|EUR|RMB|CNY|юан|долл|тенге|сом\b|сум\b)|IBAN|\b\d{16}\b/i.test(sec.replace(/<[^>]+>/g, " ")));
    ok("process (html): не обещает бесплатную консультацию — это решает организация (config.js → consultation.isFree)", !/консультаци\w*[^.]{0,40}бесплатн|бесплатн\w*[^.]{0,40}консультаци/i.test(sec.replace(/<[^>]+>/g, " ")) && /data-cfg-free/.test(sec));
    ok("process (html): оглавление начинается с раздела «Запись, договор и оплата»", /<ol>\s*<li><a href="#sign-and-pay">/.test(proc));
    // Каждая ссылка главной с якорем (страница.html#раздел) ведёт на существующий раздел
    const home = raw("index.html"), broken = [];
    for (const m of home.matchAll(/href="([a-z-]+\.html)#([\w-]+)"/g)) if (!new RegExp(`id="${m[2]}"`).test(raw(m[1]))) broken.push(m[1] + "#" + m[2]);
    ok("home (html): все ссылки с якорями ведут на существующие разделы", broken.length === 0, broken.join(", "));
  }
  for (const [lang, pre] of Object.entries(LANGS)) {
    const ctx = await browser.newContext({ viewport: VP.mobile });
    const page = await open(ctx, BASE + pre + "process.html");
    const f = await page.evaluate(() => ({
      ids: [...document.querySelectorAll("main > section")].map((s) => s.id), steps: document.querySelectorAll("#sign-and-pay .steps > li").length,
      stepsVisible: [...document.querySelectorAll("#sign-and-pay .steps > li p")].filter((p) => p.getClientRects().length > 0).length,
      pending: document.querySelectorAll("#sign-and-pay .badge--CLIENT_INPUT").length, h1s: document.querySelectorAll("h1").length,
      free: [...document.querySelectorAll("#sign-and-pay [data-cfg-free]")].map((e) => e.textContent.trim()),
      overflow: document.documentElement.scrollWidth > window.innerWidth
    }));
    const tag = `${lang}/process`;
    ok(`${tag}: раздел «Запись, договор, оплата» — первый, из четырёх шагов, все описания видны`, f.ids[0] === "sign-and-pay" && f.steps === 4 && f.stepsVisible === 4, JSON.stringify(f));
    ok(`${tag}: пометка «требуется подтверждение» на месте, а про цену консультации пока ничего не сказано`, f.pending === 1 && f.free.every((x) => x === ""), JSON.stringify(f.free));
    ok(`${tag}: один H1, страница не шире экрана`, f.h1s === 1 && !f.overflow);
    await page.close(); await ctx.close();
  }

  await browser.close();

  console.log(`\nПроверок пройдено: ${passed.length}, провалено: ${problems.length}`);
  if (problems.length) { console.log("Проблемы:"); problems.forEach((p) => console.log(" - " + p)); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(2); });
