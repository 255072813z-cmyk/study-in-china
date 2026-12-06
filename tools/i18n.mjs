// Английская (/en/) и китайская (/zh/) версии сайта собираются из русских страниц.
//
//   node tools/i18n.mjs            — собрать en/*.html, zh/*.html, js/en/*.js, js/zh/*.js
//   node tools/i18n.mjs check      — показать непереведённые строки (сайт не меняется)
//   node tools/i18n.mjs extract    — записать i18n/source.json: все строки, которые нужно перевести
//   node tools/i18n.mjs prune      — убрать из словарей переводы, которые больше нигде не используются
//
// Как это устроено
//   Переводы лежат в i18n/en.json и i18n/zh.json: «русский текст» → «перевод».
//   Страницы делятся на фрагменты: абзац, заголовок, пункт списка, подпись и т. п. — вместе с ссылками
//   и выделением внутри. Скрипты (main.js, matcher.js, quiz.js) переводятся по строкам в кавычках,
//   тексты data.js — по значениям. Если перевода нет, остаётся русский текст, а команда покажет, чего не хватает.
//   Изменили русский текст — добавьте перевод нового текста в оба файла и запустите команду снова.
//   Порядок: node tools/layout.mjs  →  node tools/i18n.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODE = process.argv[2] || "build";
const CYR = /[А-Яа-яЁё]/;
const LANGS = {
  en: { html: "en", og: "en_GB", code: "EN", photo: "Photo: ", modified: { "кадрировано": "cropped" } },
  zh: { html: "zh-Hans", og: "zh_CN", code: "中文", photo: "图片：", modified: { "кадрировано": "已裁剪" } }
};
const SITE = "https://255072813z-cmyk.github.io/study-in-china/";
const PAGES = fs.readdirSync(root).filter((f) => f.endsWith(".html") && f !== "404.html").sort();
const SCRIPTS = ["main.js", "matcher.js", "quiz.js"];

/* ---------- Словари ---------- */
function loadDict(lang) {
  const f = path.join(root, "i18n", lang + ".json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
}

/* ---------- Разбор HTML (без внешних библиотек; разметка сайта аккуратная) ---------- */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);
const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "br", "button", "cite", "code", "data", "dfn", "em", "i", "kbd", "label", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "time", "u", "var", "wbr"]);
const ATOMIC = new Set(["input", "select", "textarea", "img", "svg", "picture", "video", "audio", "canvas", "iframe", "object", "meter", "progress"]);

function tokenize(html) {
  const out = [];
  let i = 0;
  while (i < html.length) {
    if (html.startsWith("<!--", i)) {
      const e = html.indexOf("-->", i + 4);
      out.push({ t: "other", s: html.slice(i, e + 3) }); i = e + 3; continue;
    }
    if (html.startsWith("<!", i)) {
      const e = html.indexOf(">", i);
      out.push({ t: "other", s: html.slice(i, e + 1) }); i = e + 1; continue;
    }
    if (html[i] === "<" && /[a-zA-Z/]/.test(html[i + 1] || "")) {
      let j = i + 1, q = null;
      for (; j < html.length; j++) {
        const c = html[j];
        if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ">") break;
      }
      const s = html.slice(i, j + 1);
      if (s[1] === "/") out.push({ t: "end", name: s.slice(2, -1).trim().toLowerCase(), s });
      else {
        const name = /^<([a-zA-Z][\w-]*)/.exec(s)[1].toLowerCase();
        out.push({ t: "start", name, s, selfClose: /\/>$/.test(s) });
        if (RAW.has(name)) {
          const e = html.toLowerCase().indexOf("</" + name, j + 1);
          out.push({ t: "raw", s: html.slice(j + 1, e) }); i = e; continue;
        }
      }
      i = j + 1; continue;
    }
    let j = html.indexOf("<", i + 1);
    if (j === -1) j = html.length;
    out.push({ t: "text", s: html.slice(i, j) }); i = j;
  }
  return out;
}
function parse(html) {
  const top = { type: "root", children: [] }, stack = [top];
  for (const tok of tokenize(html)) {
    const cur = stack[stack.length - 1];
    if (tok.t === "start") {
      const node = { type: "el", name: tok.name, open: tok.s, children: [], close: "" };
      cur.children.push(node);
      if (!VOID.has(tok.name) && !tok.selfClose) stack.push(node);
    } else if (tok.t === "end") {
      let k = stack.length - 1;
      while (k > 0 && stack[k].name !== tok.name) k--;
      if (k > 0) { stack[k].close = tok.s; stack.length = k; } else cur.children.push({ type: "text", s: tok.s });
    } else cur.children.push({ type: tok.t === "text" ? "text" : tok.t === "raw" ? "raw" : "other", s: tok.s });
  }
  return top;
}
const ser = (n) => n.type === "root" ? n.children.map(ser).join("") : n.type === "el" ? n.open + n.children.map(ser).join("") + n.close : n.s;
const attr = (open, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(open); return m ? m[1] : null; };
const setAttr = (open, name, val) => new RegExp(`\\s${name}="[^"]*"`).test(open)
  ? open.replace(new RegExp(`(\\s${name}=")[^"]*(")`), (m, a, b) => a + val + b)
  : open.replace(/^<([\w-]+)/, `<$1 ${name}="${val}"`);

function allInline(n) {
  if (n.type === "text") return true;
  if (n.type !== "el") return false;
  if (ATOMIC.has(n.name)) return true;
  return INLINE.has(n.name) && n.children.every(allInline);
}

/* ---------- Перевод страницы ---------- */
const PAGE_ATTRS = ["alt", "title", "aria-label", "placeholder", "data-label", "data-share-title", "data-share-label"];
const META_CONTENT = /\b(name="(description|apple-mobile-web-app-title)"|property="og:(title|description|image:alt|site_name)")/;

function makeCtx(lang, dict, photos) {
  const missing = new Map(), used = new Set();
  return {
    lang, dict, photos, missing, used,
    t(key, where) {
      if (!CYR.test(key)) return key;
      if (Object.prototype.hasOwnProperty.call(dict, key) && dict[key] !== "") { used.add(key); return dict[key]; }
      if (!missing.has(key)) missing.set(key, where);
      return key;
    }
  };
}

function translateAttrs(node, ctx, where) {
  let open = node.open;
  for (const a of PAGE_ATTRS) {
    const v = attr(open, a);
    if (v && CYR.test(v)) open = setAttr(open, a, ctx.t(v, where));
  }
  if (node.name === "meta" && META_CONTENT.test(open)) {
    const v = attr(open, "content");
    if (v && CYR.test(v)) open = setAttr(open, "content", ctx.t(v, where));
  }
  node.open = open;
}

function creditHtml(key, ctx) {
  const p = ctx.photos[key], L = LANGS[ctx.lang];
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const author = /[㐀-鿿]/.test(p.author) ? `<span lang="zh" translate="no">${esc(p.author)}</span>` : esc(p.author);
  const mod = p.modified ? ` (${L.modified[p.modified] || ctx.t(p.modified, "photo")})` : "";
  return `${L.photo}${author}${mod}, <a href="${esc(p.licenseUrl)}">${esc(p.license)}</a>, <a href="${esc(p.source)}">Wikimedia Commons</a>`;
}

function walk(node, ctx, where) {
  if (node.type === "el") {
    const o = node.open;
    if (/\stranslate="no"/.test(o) || /\slang="zh/.test(o)) return;
    if (ctx.lang === "zh" && /\sdata-i18n-keep="[^"]*\bzh\b/.test(o)) {
      if (!/\slang="/.test(o)) node.open = setAttr(o, "lang", "ru");
      return;
    }
    const credit = attr(o, "data-credit");
    if (credit && ctx.photos[credit]) { node.children = [{ type: "text", s: creditHtml(credit, ctx) }]; return; }
    const photoKey = node.name === "img" && attr(o, "data-photo");
    translateAttrs(node, ctx, where);
    if (photoKey && ctx.photos[photoKey] && !/\sdata-decorative/.test(o)) node.open = setAttr(node.open, "alt", ctx.t(ctx.photos[photoKey].alt, "photo"));
    if (RAW.has(node.name)) return;
  }
  const kids = node.children, out = [];
  let run = [];
  const flush = () => {
    if (run.length) out.push(...translateRun(run, ctx, where));
    run = [];
  };
  for (const ch of kids) {
    if (ch.type === "text" || (ch.type === "el" && allInline(ch))) run.push(ch);
    else { flush(); if (ch.type === "el") walk(ch, ctx, where); out.push(ch); }
  }
  flush();
  node.children = out;
}

/* Фрагмент — подряд идущие текст и строчные элементы. Если в нём есть собственный текст — переводится целиком
   (со ссылками и выделением внутри). Если только элементы — каждый переводится отдельно. */
function translateRun(run, ctx, where) {
  const directText = run.some((n) => n.type === "text" && n.s.trim() !== "");
  if (!directText) {
    run.forEach((n) => { if (n.type === "el") walk(n, ctx, where); });
    return run;
  }
  const atoms = [], opens = new Map();
  const sub = (n) => {
    if (n.type === "text") return n.s;
    if (ATOMIC.has(n.name)) { walk(n, ctx, where); atoms.push(n); return `<x${atoms.length}/>`; }
    if (/\stranslate="no"/.test(n.open) || /\slang="zh/.test(n.open)) { atoms.push(n); return `<x${atoms.length}/>`; }
    const credit = attr(n.open, "data-credit");
    if (credit && ctx.photos[credit]) { n.children = [{ type: "text", s: creditHtml(credit, ctx) }]; atoms.push(n); return `<x${atoms.length}/>`; }
    // Атрибуты строчных элементов (title, aria-label…) переводятся отдельно, а в ключе остаются русскими
    const copy = { type: "el", name: n.name, open: n.open };
    translateAttrs(copy, ctx, where);
    if (copy.open !== n.open) opens.set(n.open, copy.open);
    return n.open + n.children.map(sub).join("") + n.close;
  };
  const raw = run.map(sub).join("");
  const back = (s) => {
    for (const [ru, tr] of opens) s = s.split(ru).join(tr);
    return s.replace(/<x(\d+)\/>/g, (m, k) => ser(atoms[k - 1]));
  };
  if (!CYR.test(raw)) return [{ type: "text", s: back(raw) }];
  const lead = /^\s*/.exec(raw)[0], trail = /\s*$/.exec(raw)[0];
  const key = raw.replace(/\s+/g, " ").trim();
  return [{ type: "text", s: lead + back(ctx.t(key, where)) + trail }];
}

/* Пути к файлам и переключатель языка в версии из подпапки */
function relocate(html, page, lang) {
  const L = LANGS[lang];
  html = html.replace(/<html lang="ru"/, `<html lang="${L.html}"`);
  html = html.replace(/(<meta property="og:locale" content=")ru_RU(")/, `$1${L.og}$2`);
  html = html.replace(/<meta property="og:image" content="([^"]*)share-card\.png"/, `<meta property="og:image" content="$1share-card-${lang}.png"`);
  // Скрипты: общие config.js и data.js, перевод data.js — сразу после него, остальные — из js/<язык>/
  html = html.replace(/<script src="js\/data\.js" defer><\/script>/, `<script src="../js/data.js" defer></script>\n<script src="../js/${lang}/data.js" defer></script>`);
  html = html.replace(/<script src="js\/(main|matcher|quiz)\.js" defer><\/script>/g, `<script src="../js/${lang}/$1.js" defer></script>`);
  html = html.replace(/images\/seal-ru\.svg/g, `images/seal-${lang}.svg`);
  // Остальные относительные пути к файлам — на уровень выше
  html = html.replace(/(\s(?:src|href|srcset)=")([^"]*)"/g, (m, a, v) => {
    const fix = (u) => /^(images|css|js|docs)\/|^favicon\.(svg|ico)$|^(robots\.txt|site\.webmanifest)$/.test(u) ? "../" + u : u;
    if (a.includes("srcset")) return a + v.split(/,\s*/).map((part) => { const [u, w] = part.split(/\s+/); return fix(u) + (w ? " " + w : ""); }).join(", ") + '"';
    return a + fix(v) + '"';
  });
  // Переключатель языка: ссылки и отметка текущего языка
  html = html.replace(/<a href="[^"]*"([^>]*?)data-lang="(ru|en|zh)"([^>]*)>/g, (m, pre, l, post) => {
    const href = l === "ru" ? "../" + page : l === lang ? page : `../${l}/${page}`;
    const rest = (pre + `data-lang="${l}"` + post).replace(/\s*aria-current="true"/, "");
    return `<a href="${href}"${rest.startsWith(" ") ? "" : " "}${rest}${l === lang ? ' aria-current="true"' : ""}>`;
  });
  html = html.replace(/<span class="lang-code"( translate="no")?>RU<\/span>/g, `<span class="lang-code" translate="no">${L.code}</span>`);
  return html;
}

/* Альтернативные языковые версии для поисковиков */
function hreflangBlock(page) {
  const p = page === "index.html" ? "" : page;
  return `<!-- @hreflang -->
<link rel="alternate" hreflang="ru" href="${SITE}${p}">
<link rel="alternate" hreflang="en" href="${SITE}en/${p}">
<link rel="alternate" hreflang="zh-Hans" href="${SITE}zh/${p}">
<link rel="alternate" hreflang="x-default" href="${SITE}${p}">
<!-- /@hreflang -->`;
}
function withHreflang(html, page) {
  const re = /<!-- @hreflang -->[\s\S]*?<!-- \/@hreflang -->/;
  if (re.test(html)) return html.replace(re, hreflangBlock(page));
  return html.replace(/(<link rel="stylesheet")/, hreflangBlock(page) + "\n$1");
}

/* ---------- Скрипты: строки в кавычках ---------- */
function jsStrings(src) {
  // Возвращает [{start, end, quote, value}] для строковых литералов; комментарии и регулярные выражения пропускаются
  const out = [];
  let i = 0, prev = "";
  const regexAllowed = () => prev === "" || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|in|of|new|delete|void|throw)$/.test(prev);
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); if (i < 0) break; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, v = "";
      while (src[j] !== c) {
        if (src[j] === "\\") {
          const e = src[j + 1];
          const map = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0" };
          if (e === "u") { v += String.fromCharCode(parseInt(src.substr(j + 2, 4), 16)); j += 6; continue; }
          if (e === "x") { v += String.fromCharCode(parseInt(src.substr(j + 2, 2), 16)); j += 4; continue; }
          v += e in map ? map[e] : e; j += 2; continue;
        }
        v += src[j]; j++;
      }
      out.push({ start: i, end: j + 1, quote: c, value: v });
      i = j + 1; prev = "x"; continue;
    }
    if (c === "/" && regexAllowed()) {
      let j = i + 1, cls = false;
      for (; j < src.length; j++) {
        if (src[j] === "\\") { j++; continue; }
        if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false;
        else if (src[j] === "/" && !cls) break;
      }
      j++;
      while (/[a-z]/i.test(src[j] || "")) j++;
      i = j; prev = "x"; continue;
    }
    if (!/\s/.test(c)) prev = (prev + c).slice(-12);
    i++;
  }
  return out;
}
const jsQuote = (v, q) => q + v.replace(/\\/g, "\\\\").replace(new RegExp(q, "g"), "\\" + q).replace(/\n/g, "\\n") + q;

function translateScript(src, ctx, file) {
  let out = "", last = 0;
  for (const s of jsStrings(src)) {
    let tr;
    if (CYR.test(s.value)) tr = ctx.t(s.value, "js/" + file);
    else if (/[«»]/.test(s.value)) tr = s.value.replace(/«/g, "“").replace(/»/g, "”"); // кавычки вокруг подставляемых названий
    else continue;
    out += src.slice(last, s.start) + jsQuote(tr, s.quote);
    last = s.end;
  }
  return out + src.slice(last);
}

/* ---------- data.js: значения-строки ---------- */
function loadData() {
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "js/data.js"), "utf8"), sb);
  return sb.window.SITE_DATA || {};
}
function dataStrings(o, acc = new Set()) {
  if (typeof o === "string") { if (CYR.test(o)) acc.add(o); }
  else if (Array.isArray(o)) o.forEach((v) => dataStrings(v, acc));
  else if (o && typeof o === "object") Object.keys(o).forEach((k) => dataStrings(o[k], acc));
  return acc;
}
function dataOverlay(strings, ctx, lang) {
  const T = {};
  for (const s of strings) { const tr = ctx.t(s, "js/data.js"); if (tr !== s) T[s] = tr; }
  return `/* Перевод текстов из data.js (${lang}). Файл собирается командой node tools/i18n.mjs — не редактируйте его вручную:
   переводы хранятся в i18n/${lang}.json. Если перевода нет, на странице остаётся русский текст. */
(function () {
  "use strict";
  var T = ${JSON.stringify(T, null, 0)};
  var has = Object.prototype.hasOwnProperty;
  function walk(o) {
    for (var k in o) {
      if (!has.call(o, k)) continue;
      var v = o[k];
      if (typeof v === "string") { if (has.call(T, v)) o[k] = T[v]; }
      else if (v && typeof v === "object") walk(v);
    }
  }
  if (window.SITE_DATA) walk(window.SITE_DATA);
})();
`;
}

/* ---------- Сборка ---------- */
const data = loadData();
const photos = data.photos || {};
const dataSet = dataStrings(data);
const report = {}, unused = {};
const source = { pages: new Map(), scripts: new Map(), data: [...dataSet] };

for (const lang of Object.keys(LANGS)) {
  const ctx = makeCtx(lang, loadDict(lang), photos);
  if (MODE === "build") fs.mkdirSync(path.join(root, lang), { recursive: true });
  for (const page of PAGES) {
    let html = fs.readFileSync(path.join(root, page), "utf8");
    if (MODE === "build" && lang === "en") fs.writeFileSync(path.join(root, page), withHreflang(html, page));
    html = withHreflang(html, page);
    const tree = parse(html);
    if (ser(tree) !== html) throw new Error(`Разбор ${page} не совпал с исходником — проверьте разметку`);
    walk(tree, ctx, page);
    let out = relocate(ser(tree), page, lang);
    out = out.replace(/<!-- (Превью ссылки[^>]*?) -->/, "<!-- Страница собрана командой node tools/i18n.mjs из ../" + page + ". Правьте русскую страницу и i18n/" + lang + ".json, а не этот файл. -->");
    if (MODE === "build") fs.writeFileSync(path.join(root, lang, page), out);
  }
  if (MODE === "build") fs.mkdirSync(path.join(root, "js", lang), { recursive: true });
  for (const f of SCRIPTS) {
    const src = fs.readFileSync(path.join(root, "js", f), "utf8");
    const out = translateScript(src, ctx, f);
    if (MODE === "build") fs.writeFileSync(path.join(root, "js", lang, f), `/* Собрано командой node tools/i18n.mjs из js/${f} — не редактируйте вручную. */\n` + out);
  }
  const overlay = dataOverlay(dataSet, ctx, lang);
  if (MODE === "build") fs.writeFileSync(path.join(root, "js", lang, "data.js"), overlay);
  report[lang] = ctx.missing;
  unused[lang] = Object.keys(ctx.dict).filter((k) => !ctx.used.has(k));
  if (MODE === "prune" && unused[lang].length) {
    const keep = {};
    for (const k of Object.keys(ctx.dict)) if (ctx.used.has(k)) keep[k] = ctx.dict[k];
    fs.writeFileSync(path.join(root, "i18n", lang + ".json"), JSON.stringify(keep, null, 1) + "\n");
  }
  for (const [k, where] of ctx.missing) {
    const bucket = where.startsWith("js/data") || where === "photo" ? null : where.startsWith("js/") ? source.scripts : source.pages;
    if (bucket && !bucket.has(k)) bucket.set(k, where);
  }
}

if (MODE === "extract") {
  // Все строки (не только недостающие): пересобираем с пустыми словарями
  const all = { pages: [], scripts: [], data: [...dataSet] };
  const ctx = makeCtx("en", {}, photos);
  for (const page of PAGES) { const t = parse(withHreflang(fs.readFileSync(path.join(root, page), "utf8"), page)); walk(t, ctx, page); }
  for (const f of SCRIPTS) translateScript(fs.readFileSync(path.join(root, "js", f), "utf8"), ctx, f);
  for (const [k, where] of ctx.missing) (where.startsWith("js/") ? all.scripts : where === "photo" ? all.data : all.pages).push([k, where]);
  fs.mkdirSync(path.join(root, "i18n"), { recursive: true });
  fs.writeFileSync(path.join(root, "i18n/source.json"), JSON.stringify(all, null, 1));
  const chars = (arr) => arr.reduce((n, x) => n + (Array.isArray(x) ? x[0] : x).length, 0);
  console.log(`Фрагменты страниц: ${all.pages.length} (${chars(all.pages)} знаков)`);
  console.log(`Строки скриптов: ${all.scripts.length} (${chars(all.scripts)} знаков)`);
  console.log(`Тексты data.js: ${all.data.length} (${chars(all.data)} знаков)`);
} else {
  for (const lang of Object.keys(report)) {
    const m = report[lang];
    console.log(`${lang}: ${m.size ? "не переведено строк: " + m.size : "всё переведено"}` +
      (unused[lang].length ? (MODE === "prune" ? `; удалено неиспользуемых переводов: ${unused[lang].length}` : `; неиспользуемых переводов: ${unused[lang].length} (убрать: node tools/i18n.mjs prune)`) : ""));
    if (MODE === "check") [...m].slice(0, 400).forEach(([k, w]) => console.log(`  [${w}] ${k.slice(0, 140)}`));
  }
  if (MODE === "build") console.log("Готово: en/, zh/, js/en/, js/zh/");
}
