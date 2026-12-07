// Вставляет общую шапку, подвал и блок «Следующий раздел» во все русские страницы сайта.
// Запуск из корня проекта:  node tools/layout.mjs
// Между метками <!-- @header --> … <!-- /@header -->, <!-- @footer --> … <!-- /@footer -->
// и <!-- @next --> … <!-- /@next --> содержимое каждый раз заменяется заново, поэтому скрипт можно запускать повторно.
// Английская и китайская версии собираются из русских страниц: после этого скрипта запустите  node tools/i18n.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const part = (f) => readFileSync(join(root, "tools/partials", f), "utf8").trim();
const header = part("header.html");
const footer = part("footer.html");
const lang = part("lang.html");

/* Фотографии: сведения берутся из js/data.js → photos, чтобы подписи с автором и лицензией
   нигде не расходились с источником. В страницах пишется только ключ:
     <img data-photo="pku-boya" sizes="…">          — src, srcset, width, height и alt заполнит скрипт
     <img data-photo="pku-boya" data-decorative …>   — то же, но alt="" (фото рядом с заголовком-ссылкой)
     <p class="credit" data-credit="pku-boya"></p>  или  <small data-credit="pku-boya"></small>
                                                     — «Фото: автор, лицензия, Wikimedia Commons» */
const sandbox = { window: {} };
vm.runInNewContext(readFileSync(join(root, "js/data.js"), "utf8"), sandbox);
const PHOTOS = (sandbox.window.SITE_DATA || {}).photos || {};
const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const cjk = /[㐀-鿿]/;

function creditHtml(key) {
  const p = PHOTOS[key];
  if (!p) throw new Error(`Нет фотографии «${key}» в data.js → photos`);
  const author = cjk.test(p.author) ? `<span lang="zh" translate="no">${escAttr(p.author)}</span>` : escAttr(p.author);
  return `Фото: ${author}${p.modified ? ` (${escAttr(p.modified)})` : ""}, <a href="${escAttr(p.licenseUrl)}">${escAttr(p.license)}</a>, <a href="${escAttr(p.source)}">Wikimedia Commons</a>`;
}

function photoTag(tag) {
  const key = /\bdata-photo="([^"]+)"/.exec(tag)[1];
  const p = PHOTOS[key];
  if (!p) throw new Error(`Нет фотографии «${key}» в data.js → photos`);
  for (const [w] of p.sizes) {
    if (!existsSync(join(root, `images/photos/${key}-${w}.jpg`))) throw new Error(`Нет файла images/photos/${key}-${w}.jpg`);
  }
  const attrs = [];
  tag.replace(/([\w:-]+)(?:="([^"]*)")?/g, (m, name, val) => {
    if (name !== "img" && !["src", "srcset", "width", "height", "alt"].includes(name)) attrs.push(val === undefined ? name : `${name}="${val}"`);
    return m;
  });
  const [w0, h0] = p.sizes[0];
  const src = `images/photos/${key}-${w0}.jpg`;
  const srcset = p.sizes.map(([w]) => `images/photos/${key}-${w}.jpg ${w}w`).join(", ");
  const alt = attrs.includes("data-decorative") ? "" : escAttr(p.alt);
  return `<img ${attrs.join(" ")} src="${src}"${p.sizes.length > 1 ? ` srcset="${srcset}"` : ""} width="${w0}" height="${h0}" alt="${alt}">`;
}

function fillPhotos(html) {
  return html
    .replace(/<img\b[^>]*\bdata-photo="[^"]+"[^>]*>/g, photoTag)
    .replace(/(<(p|small)\b[^>]*\bdata-credit="([^"]+)"[^>]*>)[\s\S]*?(<\/\2>)/g, (m, open, tag, key, close) => open + creditHtml(key) + close);
}

/* Маршрут знакомства: порядок, в котором человек задаёт вопросы сам.
   Он повторяет восемь шагов главной: зачем за границу и почему Китай → что даст ребёнку → по карману ли →
   безопасно ли и привыкнет ли → в какие университеты можно → почему именно мы → как записаться, подписать и оплатить.
   В конце каждой страницы маршрута — ссылка на следующую. */
const JOURNEY = [
  { page: "why-china.html", short: "Зачем Китай",
    title: "Зачем учиться за границей и почему в Китае",
    why: "Что даёт учёба за границей, чем Китай отличается от других направлений, какое будущее открывает диплом и нужен ли китайский язык.",
    button: "Узнать, зачем Китай" },
  { page: "fees.html", short: "Расходы",
    title: "Расходы: полный бюджет",
    why: "Потянет ли это семья: официальные платежи отдельно от наших услуг, калькулятор, виды стипендий и условия возврата.",
    button: "Посчитать бюджет" },
  { page: "for-parents.html", short: "Родителям",
    title: "Гид для родителей",
    why: "Безопасность в кампусе, первые 72 часа после прилёта, медицина, связь с семьёй и действия в срочной ситуации — то, о чём родители спрашивают в первую очередь.",
    button: "Открыть гид для родителей" },
  { page: "life-in-china.html", short: "Жизнь в Китае",
    title: "Жизнь студента в Китае",
    why: "Общежитие, питание, связь и платежи, подработка по закону и первые трудные месяцы — без прикрас.",
    button: "Читать о жизни в Китае" },
  { page: "universities.html", short: "Университеты",
    title: "Университеты: подбор по Вашим условиям",
    why: "В какие университеты может поступить Ваш ребёнок: 11 университетов, требования, язык обучения и подбор за три шага.",
    button: "Перейти к университетам" },
  { page: "cities.html", short: "Города",
    title: "Города: где Вы будете жить",
    why: "Университет — это ещё и город на несколько лет: климат, стоимость жизни, халяльное питание и дорога домой.",
    button: "Сравнить города" },
  { page: "about.html", short: "О нас",
    title: "О нас и как нас проверить",
    why: "Почему стоит выбрать нас: кто мы, юридическое лицо и офис, зона ответственности, договор и как убедиться, что Вам пишем именно мы.",
    button: "Узнать о нас" },
  { page: "process.html", short: "Запись и этапы",
    title: "Запись, договор, оплата и этапы",
    why: "Как записаться, подписать договор и оплатить, а затем — кто что делает на каждом из пяти этапов и какие документы и отчёты Вы получаете.",
    button: "Узнать, как записаться" },
  { page: "quiz.html", short: "Анкета",
    title: "Анкета для предварительной оценки",
    why: "Первый шаг — восемь коротких вопросов, около двух минут. Анкета ни к чему не обязывает: Вы увидите итог и сами решите, отправлять ли его консультанту.",
    button: "Перейти к анкете" }
];

/* Страницы, где плавающая кнопка «Связаться с консультантом» не нужна: там и так форма или контакты */
const NO_CONSULT = new Set(["contact.html", "quiz.html"]);

function langSwitch(page, mod) {
  return lang.replace("{{mod}}", mod).replace("{{ru}}", page).replace("{{en}}", "en/" + page).replace("{{zh}}", "zh/" + page);
}

function nextBlock(page) {
  const i = JOURNEY.findIndex((s) => s.page === page);
  if (i < 0 || i === JOURNEY.length - 1) return "";
  const next = JOURNEY[i + 1];
  const items = JOURNEY.map((s, k) => {
    if (k === i) return `          <li><span class="route-here" aria-current="step">${s.short}<span class="visually-hidden"> — Вы здесь</span></span></li>`;
    return `          <li${k === i + 1 ? ' class="route-next"' : ""}><a href="${s.page}">${s.short}</a></li>`;
  }).join("\n");
  return `<nav class="next-step" aria-labelledby="next-step-title">
  <div class="container">
    <div class="next-card">
      <div>
        <span class="eyebrow">Следующий раздел · ${i + 2} из ${JOURNEY.length}</span>
        <h2 id="next-step-title">${next.title}</h2>
        <p>${next.why}</p>
        <a class="btn btn-primary" href="${next.page}">${next.button}</a>
      </div>
      <div class="route">
        <span class="route-title" id="route-title">Знакомство с нами по порядку</span>
        <ol aria-labelledby="route-title">
${items}
        </ol>
      </div>
    </div>
  </div>
</nav>`;
}

const pages = readdirSync(root).filter((f) => f.endsWith(".html") && f !== "404.html");
for (const page of pages) {
  let html = readFileSync(join(root, page), "utf8");
  const nav = header
    .replace("{{lang:bar}}", langSwitch(page, " lang-switch--bar"))
    .replace("{{lang:nav}}", langSwitch(page, ""))
    .replace(new RegExp(`(<li[^>]*><a href="${page.replace(".", "\\.")}")>`), '$1 aria-current="page">');
  let foot = footer.replace("{{ru}}", page).replace("{{en}}", "en/" + page).replace("{{zh}}", "zh/" + page);
  if (NO_CONSULT.has(page)) foot = foot.replace(/\n*<!-- @consult -->[\s\S]*?<!-- \/@consult -->\n?/, "\n");
  const reH = /<!-- @header -->[\s\S]*?<!-- \/@header -->/;
  const reF = /<!-- @footer -->[\s\S]*?<!-- \/@footer -->/;
  const reN = /<!-- @next -->[\s\S]*?<!-- \/@next -->/;
  if (!reH.test(html) || !reF.test(html)) { console.warn(`Пропущено (нет меток): ${page}`); continue; }
  html = html.replace(reH, `<!-- @header -->\n${nav}\n<!-- /@header -->`);
  html = html.replace(reF, `<!-- @footer -->\n${foot}\n<!-- /@footer -->`);
  const next = nextBlock(page);
  if (next) {
    // Блок ставится сразу после </main>, перед подвалом
    if (reN.test(html)) html = html.replace(reN, `<!-- @next -->\n${next}\n<!-- /@next -->`);
    else html = html.replace("</main>\n", `</main>\n\n<!-- @next -->\n${next}\n<!-- /@next -->\n`);
  } else if (reN.test(html)) html = html.replace(/\n*<!-- @next -->[\s\S]*?<!-- \/@next -->\n?/, "\n");
  html = fillPhotos(html);
  writeFileSync(join(root, page), html);
  console.log(`Обновлено: ${page}`);
}
