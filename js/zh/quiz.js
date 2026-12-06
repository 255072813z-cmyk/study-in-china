/* Собрано командой node tools/i18n.mjs из js/quiz.js — не редактируйте вручную. */
/* =========================================================
   quiz.js — анкета из 8 шагов.
   Сайт статический: анкета НЕ отправляется на сервер.
   Ответы собираются в текст в браузере; консультант получает их,
   только когда человек сам отправит сообщение в WhatsApp или Telegram.
   Личные контакты сохраняются в браузере только с согласия
   (до закрытия вкладки, sessionStorage).
   ========================================================= */
(function () {
  "use strict";

  function init() {
    var S = window.SITE;
    var form = document.getElementById("quiz-form");
    if (!S || !form) return;
    var $ = S.$, $$ = S.$$, CFG = S.CFG;
    var steps = $$(".wizard-step", form);
    var total = steps.length, current = 1;
    var KEY = "quizAnswers", KEY_CONTACT = "quizContacts";
    var PERSONAL = ["name", "whatsapp", "telegram", "wechat", "questions"];

    var prevBtn = $("[data-wiz-prev]", form), nextBtn = $("[data-wiz-next]", form);
    var stepErr = $(".wizard-error", form);
    var summaryBox = document.getElementById("quiz-summary");
    var summaryText = document.getElementById("summary-text");

    /* ---------- Годы окончания и даты начала учёбы ----------
       Считаются от сегодняшней даты, чтобы варианты не устаревали.
       Школу оканчивают в мае–июне; после июня ближайший реальный сентябрь — в следующем году. */
    function refreshDates() {
      var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1;
      var g = m <= 6 ? y : y + 1;
      $$("option[data-grad]", form).forEach(function (o) {
        var k = +o.getAttribute("data-grad"), yr = g + k;
        o.value = k === 2 ? yr + "+" : String(yr);
        o.textContent = (k === 2 ? "{y} 年或更晚" : "{y} 年").replace("{y}", yr);
      });
      var autumn = m <= 6 ? y : y + 1, spring = m <= 1 ? y : y + 1;
      var plan = { spring: [spring, 3, "{y} 年 3 月"], autumn: [autumn, 9, "{y} 年 9 月"], "autumn-next": [autumn + 1, 9, "{y} 年 9 月"] };
      var inputs = $$("input[data-intake]", form);
      inputs.forEach(function (inp) {
        var p = plan[inp.getAttribute("data-intake")];
        if (!p) return;
        inp.value = p[0] + "-" + (p[1] < 10 ? "0" : "") + p[1];
        var t = $(".option-title", inp.parentNode);
        if (t) t.textContent = p[2].replace("{y}", p[0]);
      });
      if (!inputs.length) return;
      var labels = inputs.map(function (inp) { return inp.parentNode; });
      var box = labels[0].parentNode, after = labels[labels.length - 1].nextSibling;
      labels.sort(function (a, b) { return $("input", a).value < $("input", b).value ? -1 : 1; });
      labels.forEach(function (l) { box.insertBefore(l, after); });
    }
    refreshDates();

    /* ---------- Сохранение и восстановление ---------- */
    function collect() {
      var data = {};
      $$("input, select, textarea", form).forEach(function (el) {
        if (!el.name) return;
        if (el.type === "radio") { if (el.checked) data[el.name] = el.value; }
        else if (el.type === "checkbox") {
          if (el.name === "cities") { data.cities = data.cities || []; if (el.checked) data.cities.push(el.value); }
          else data[el.name] = el.checked;
        } else data[el.name] = el.value.trim();
      });
      return data;
    }
    function restore(data) {
      if (!data) return;
      $$("input, select, textarea", form).forEach(function (el) {
        if (!el.name || !(el.name in data)) return;
        var v = data[el.name];
        if (el.type === "radio") el.checked = v === el.value;
        else if (el.type === "checkbox") el.checked = el.name === "cities" ? (v || []).indexOf(el.value) !== -1 : !!v;
        else el.value = v;
      });
    }
    function save() {
      var d = collect(), general = {}, personal = {};
      Object.keys(d).forEach(function (k) { (PERSONAL.indexOf(k) !== -1 ? personal : general)[k] = d[k]; });
      general.step = current;
      S.store(KEY, general);
      if (d.remember) S.store(KEY_CONTACT, personal);
      else S.store(KEY_CONTACT, null);
    }
    restore(S.store(KEY));
    /* Человек пришёл из подбора университетов: переносим бюджет и направление, чтобы не спрашивать дважды.
       Только если анкету ещё не начинали — уже данные ответы не перезаписываем. */
    if (!S.store(KEY)) {
      var m = S.store("matcher") || {}, pre = {};
      var majorMap = { business: "business", it: "it", engineering: "engineering", medicine: "medicine", humanities: "chinese", logistics: "logistics" };
      if (m.budget) pre.budget = m.budget;
      if (majorMap[m.field]) pre.major = majorMap[m.field];
      if (m.budget === "scholarship") pre.scholarship = "critical";
      else if (m.scholarship) pre.scholarship = "desired";
      if (Object.keys(pre).length) {
        restore(pre);
        var preNote = document.getElementById("quiz-prefill-note");
        if (preNote) preNote.hidden = false;
      }
    }
    var savedContacts = S.store(KEY_CONTACT);
    if (savedContacts) { restore(savedContacts); var rem = form.elements.remember; if (rem) rem.checked = true; }

    /* ---------- Подписи выбранных вариантов ---------- */
    function labelOf(name, value) {
      var el = $$('[name="' + name + '"]', form).filter(function (x) { return x.value === value; })[0];
      if (!el) return value || "";
      if (el.tagName === "SELECT") { var o = el.options[el.selectedIndex]; return o ? o.textContent.trim() : value; }
      var t = el.closest("label") && el.closest("label").querySelector(".option-title");
      return t ? t.textContent.trim() : value;
    }
    function selectText(name) {
      var el = form.elements[name];
      if (!el || !el.value) return "";
      var o = el.options[el.selectedIndex];
      return o ? o.textContent.trim() : el.value;
    }

    /* ---------- Проверка шагов ---------- */
    function setErr(name, msg) {
      var el = document.getElementById("err-" + name);
      if (el) el.textContent = msg || "";
      $$('[name="' + name + '"]', form).forEach(function (i) {
        if (msg) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid");
      });
      return !msg;
    }
    var RE_PHONE = /^\+?\d{10,15}$/;
    var RE_TG = /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/;
    function validate(n) {
      var d = collect(), ok = true, firstBad = null;
      function check(name, msg) { var good = setErr(name, msg); if (!good) { ok = false; if (!firstBad) firstBad = name; } }
      if (n === 1) {
        check("role", d.role ? "" : "请选择填写人。");
        check("country", d.country ? "" : "请选择国家。");
        check("city", d.city && d.city.length >= 2 && d.city.length <= 60 ? "" : "请填写城市（2 至 60 个字符）。");
      }
      if (n === 2) {
        check("education", d.education ? "" : "请选择一项。");
        check("grades", d.grades ? "" : "请选择一项——可以选“不好说”。");
        check("gradYear", d.gradYear ? "" : "请选择年份——可以选“暂时不确定”。");
      }
      if (n === 3) {
        check("major", d.major ? "" : "请选择专业方向——可以选“其他”。");
        check("majorOther", d.major === "other" && (!d.majorOther || d.majorOther.length < 2) ? "请写下您感兴趣的专业方向。" : (d.majorOther || "").length > 100 ? "不超过 100 个字符。" : "");
      }
      if (n === 4) check("cities", d.cities && d.cities.length ? "" : "请至少勾选一项——可以选“暂时不确定”。");
      if (n === 5) check("budget", d.budget ? "" : "请选择一项——可以选“暂时不确定”。");
      if (n === 6) {
        check("zh", d.zh ? "" : "请选择中文水平。");
        check("en", d.en ? "" : "请选择英语水平。");
      }
      if (n === 7) {
        check("scholarship", d.scholarship ? "" : "请选择一项。");
        check("planB", d.planB ? "" : "请选择一项——可以选“还没考虑过”。");
        check("intake", d.intake ? "" : "请选择一项——可以选“暂时不确定”。");
        check("planBNote", (d.planBNote || "").length > 300 ? "不超过 300 个字符。" : "");
      }
      if (n === 8) {
        check("name", d.name && d.name.length >= 2 && d.name.length <= 60 ? "" : "请填写我们应如何称呼您（2 至 60 个字符）。");
        var wa = (d.whatsapp || "").replace(/[\s\-()]/g, ""), tg = (d.telegram || "").replace(/\s/g, "");
        var waErr = wa && !RE_PHONE.test(wa) ? "请使用国际格式号码：10 至 15 位数字，例如 +7 701 123 45 67。" : "";
        var tgErr = tg && !(RE_TG.test(tg) || RE_PHONE.test(tg.replace(/[\-()]/g, ""))) ? "请填写用户名（例如 @aigerim_2008）或电话号码。" : "";
        if (!wa && !tg) { waErr = "请填写 WhatsApp 或 Telegram——至少一种联系方式。"; tgErr = " "; }
        check("whatsapp", waErr);
        check("telegram", tgErr === " " ? "" : tgErr);
        if (tgErr === " ") { ok = false; $$('[name="telegram"]', form).forEach(function (i) { i.setAttribute("aria-invalid", "true"); }); }
        check("wechat", (d.wechat || "").length > 40 ? "不超过 40 个字符。" : "");
        check("contactTime", d.contactTime ? "" : "请选择方便联系的时间。");
        check("questions", (d.questions || "").length > 1000 ? "不超过 1000 个字符。" : "");
        check("consent", d.consent ? "" : "没有这项同意，顾问将无法回复您的问卷。");
      }
      stepErr.textContent = ok ? "" : "请检查标出的字段。";
      if (!ok && firstBad) {
        var f = $('[name="' + firstBad + '"]', form);
        if (f) f.focus();
      }
      return ok;
    }

    /* ---------- Навигация ---------- */
    function show(n, focus) {
      current = n;
      summaryBox.hidden = true;
      form.hidden = false;
      steps.forEach(function (s) { s.hidden = Number(s.getAttribute("data-step")) !== n; });
      $(".progress-bar", form).style.width = (n / total * 100) + "%";
      $("[data-wiz-label]", form).textContent = "步骤 " + n + " / " + total;
      prevBtn.disabled = n === 1;
      nextBtn.textContent = n === total ? "生成问卷" : "下一步";
      stepErr.textContent = "";
      save();
      if (focus) { var h = $("h3", steps[n - 1]); h.setAttribute("tabindex", "-1"); h.focus(); }
    }
    prevBtn.addEventListener("click", function () { if (current > 1) show(current - 1, true); });
    nextBtn.addEventListener("click", function () {
      if (!validate(current)) return;
      if (current < total) show(current + 1, true);
      else buildSummary();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); nextBtn.click(); });
    form.addEventListener("change", function (e) {
      if (e.target.name) setErr(e.target.name, "");
      if (e.target.name === "major") toggleOther();
      save();
    });
    // Ошибку поля убираем во время ввода, а не при потере фокуса:
    // иначе текст ошибки исчезает в момент нажатия «Далее», кнопка сдвигается и нажатие теряется.
    form.addEventListener("input", function (e) {
      if (e.target.name && e.target.type !== "radio" && e.target.type !== "checkbox") setErr(e.target.name, "");
      save();
    });
    $$("[data-quiz-clear]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!window.confirm("清除问卷的所有答案吗？此操作无法撤销。")) return;
        form.reset();
        S.store(KEY, null); S.store(KEY_CONTACT, null);
        $$("[aria-invalid]", form).forEach(function (x) { x.removeAttribute("aria-invalid"); });
        $$(".field-error", form).forEach(function (x) { x.textContent = ""; });
        toggleOther();
        show(1, true);
        S.toast("问卷已清除");
      });
    });
    function toggleOther() {
      var wrap = document.getElementById("major-other-wrap");
      if (wrap) wrap.hidden = !(form.elements.major && form.elements.major.value === "other");
    }
    toggleOther();

    /* ---------- Итоговый текст ---------- */
    function summary() {
      var d = collect();
      var L = function (n) { return labelOf(n, d[n]); };
      var cities = (d.cities || []).map(function (c) { return labelOf("cities", c); }).join(", ");
      var major = d.major === "other" ? "其他：" + d.majorOther : L("major");
      var lines = [
        "您好！请帮我初步评估来华留学的可能性。",
        "",
        "1. 填写人：" + L("role"),
        "   国家和城市：" + selectText("country") + ", " + d.city,
        "2. 学历：" + L("education"),
        "   成绩：" + L("grades"),
        "   毕业时间：" + selectText("gradYear"),
        "3. 专业方向：" + major,
        "4. 感兴趣的城市：" + cities,
        "5. 家庭年度预算（学费、住宿和生活费合计）：" + L("budget"),
        "6. 中文水平：" + L("zh"),
        "   英语水平：" + L("en"),
        "7. 奖学金：" + L("scholarship"),
        "   备选方案：" + L("planB") + (d.planBNote ? " (" + d.planBNote + ")" : ""),
        "   计划入学时间：" + L("intake"),
        "8. 称呼：" + d.name,
        "   WhatsApp: " + (d.whatsapp || "—"),
        "   Telegram: " + (d.telegram || "—"),
        "   WeChat: " + (d.wechat || "—"),
        "   方便联系的时间：" + selectText("contactTime") + "（我的当地时间）",
        "   问题：" + (d.questions || "—"),
        "",
        "本问卷由网站生成，不包含护照信息和家庭住址。"
      ];
      return lines.join("\n");
    }
    function waHref(text) {
      var num = String((CFG.contacts || {}).whatsapp || "").replace(/\D/g, "");
      return "https://wa.me/" + num + "?text=" + encodeURIComponent(text);
    }
    function tgHref(text) {
      var user = String((CFG.contacts || {}).telegram || "").replace(/^@/, "");
      if (user) return "https://t.me/" + user;
      return "https://t.me/share/url?url=" + encodeURIComponent(CFG.siteUrl || location.href) + "&text=" + encodeURIComponent(text);
    }
    function refreshLinks() {
      var t = summaryText.value;
      document.getElementById("send-wa").href = waHref(t);
      document.getElementById("send-tg").href = tgHref(t);
      document.getElementById("summary-count").textContent = "字符数：" + t.length;
    }
    function buildSummary() {
      save();
      summaryText.value = summary();
      refreshLinks();
      form.hidden = true;
      summaryBox.hidden = false;
      var h = document.getElementById("summary-title");
      h.focus();
      h.scrollIntoView();
    }
    summaryText.addEventListener("input", refreshLinks);

    var hasWa = !!String((CFG.contacts || {}).whatsapp || "").replace(/\D/g, "");
    var hasTg = !!String((CFG.contacts || {}).telegram || "").trim();
    var noContactNote = document.getElementById("no-contact-note");
    if (noContactNote) noContactNote.hidden = hasWa || hasTg;
    var tgNote = document.getElementById("tg-note");
    if (tgNote) tgNote.textContent = hasTg
      ? "Telegram 不支持在私聊中预先填入文字：我们会先复制问卷，您在打开的顾问对话中粘贴即可。"
      : "将打开带有问卷文字的 Telegram——请选择顾问的对话并发送。";

    document.getElementById("send-tg").addEventListener("click", function () {
      if (hasTg) S.copyText(summaryText.value).then(function () { S.toast("问卷已复制——请粘贴到 Telegram 对话中"); }, function () {});
    });
    document.getElementById("copy-summary").addEventListener("click", function () {
      S.copyText(summaryText.value).then(function () { S.toast("问卷文字已复制"); }, function () { S.toast("复制失败，请手动选择文本。"); summaryText.select(); });
    });
    document.getElementById("download-summary").addEventListener("click", function () {
      var blob = new Blob([summaryText.value], { type: "text/plain;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "anketa-obuchenie-v-kitae.txt";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      if (S.inApp) {
        // Во встроенном браузере файл часто не сохраняется — копируем текст, чтобы он не потерялся
        S.copyText(summaryText.value).then(function () {
          S.toast("如果文件没有保存：问卷文字已复制——请粘贴到备忘录或消息中。或者" + S.openInBrowser + ".");
        }, function () { S.toast("如果文件没有保存，" + S.openInBrowser + "."); });
      }
    });
    document.getElementById("regen-summary").addEventListener("click", function () {
      summaryText.value = summary(); refreshLinks(); S.toast("已根据问卷答案重新生成文字");
    });
    $$("[data-goto-step]").forEach(function (b) {
      b.addEventListener("click", function () { show(Number(b.getAttribute("data-goto-step")), true); });
    });

    var startStep = (S.store(KEY) || {}).step;
    show(startStep && startStep >= 1 && startStep <= total ? startStep : 1, false);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
