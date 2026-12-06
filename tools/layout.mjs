// Вставляет общую шапку и подвал во все страницы сайта.
// Запуск из корня проекта:  node tools/layout.mjs
// Между метками <!-- @header --> ... <!-- /@header --> и <!-- @footer --> ... <!-- /@footer -->
// содержимое каждый раз заменяется заново, поэтому скрипт можно запускать повторно.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const header = readFileSync(join(root, "tools/partials/header.html"), "utf8").trim();
const footer = readFileSync(join(root, "tools/partials/footer.html"), "utf8").trim();

const pages = readdirSync(root).filter((f) => f.endsWith(".html") && f !== "404.html");
for (const page of pages) {
  let html = readFileSync(join(root, page), "utf8");
  const nav = header.replace(
    new RegExp(`(<li[^>]*><a href="${page.replace(".", "\\.")}")>`),
    '$1 aria-current="page">'
  );
  const reH = /<!-- @header -->[\s\S]*?<!-- \/@header -->/;
  const reF = /<!-- @footer -->[\s\S]*?<!-- \/@footer -->/;
  if (!reH.test(html) || !reF.test(html)) { console.warn(`Пропущено (нет меток): ${page}`); continue; }
  html = html.replace(reH, `<!-- @header -->\n${nav}\n<!-- /@header -->`);
  html = html.replace(reF, `<!-- @footer -->\n${footer}\n<!-- /@footer -->`);
  writeFileSync(join(root, page), html);
  console.log(`Обновлено: ${page}`);
}
