// Общие проверки раскладки для test.js и test-i18n.js.
// Обе функции выполняются внутри страницы (page.evaluate), поэтому не используют ничего снаружи.

/** Что выходит за край экрана или обрезано (первые 4 находки). Пустой массив — всё в порядке. */
function fit() {
  const vw = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push("scrollWidth " + document.documentElement.scrollWidth);
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || cs.visibility === "hidden" || el.closest("[hidden],.visually-hidden,.skip-link")) continue;
    if (cs.position === "absolute" && (cs.clip !== "auto" || r.width <= 1)) continue; // скрыто намеренно (заголовки таблиц-карточек)
    if (r.right > vw + 1 || r.left < -1) {
      let inScroller = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== "visible") { inScroller = true; break; }
      if (!inScroller) out.push(el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0] + " → " + Math.round(r.right));
    }
    if ((cs.overflowX === "hidden" || cs.overflowX === "clip") && el !== document.body && el.scrollWidth > el.clientWidth + 2 && (el.textContent || "").trim()) out.push("clipped " + el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0]);
  }
  return out.slice(0, 4);
}

/** Шапка: высота, разорванные посреди слова части названия, спрятана ли ссылка «К основному содержанию». */
function header() {
  const h = document.querySelector(".site-header"), name = document.querySelector(".brand-name"), skip = document.querySelector(".skip-link");
  const broken = [];
  const node = name && name.firstChild;
  if (node && node.nodeType === 3) {
    const text = node.nodeValue;
    let from = 0;
    for (const word of text.split(/\s+/)) {
      if (!word) continue;
      const start = text.indexOf(word, from);
      from = start + word.length;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + word.length);
      if (new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size > 1) broken.push(word);
    }
  }
  return { height: Math.round(h.getBoundingClientRect().height), broken, skipHidden: skip.getBoundingClientRect().bottom <= 0 };
}

module.exports = { fit, header };
