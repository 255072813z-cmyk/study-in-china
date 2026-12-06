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
        o.textContent = (k === 2 ? "In {y} or later" : "In {y}").replace("{y}", yr);
      });
      var autumn = m <= 6 ? y : y + 1, spring = m <= 1 ? y : y + 1;
      var plan = { spring: [spring, 3, "March {y}"], autumn: [autumn, 9, "September {y}"], "autumn-next": [autumn + 1, 9, "September {y}"] };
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
        check("role", d.role ? "" : "Please say who is filling in the questionnaire.");
        check("country", d.country ? "" : "Choose a country.");
        check("city", d.city && d.city.length >= 2 && d.city.length <= 60 ? "" : "Enter a city (2 to 60 characters).");
      }
      if (n === 2) {
        check("education", d.education ? "" : "Choose an option.");
        check("grades", d.grades ? "" : "Choose an option — “Hard to say” is fine.");
        check("gradYear", d.gradYear ? "" : "Choose a year — “Don't know yet” is fine.");
      }
      if (n === 3) {
        check("major", d.major ? "" : "Choose a field — “Other” is fine.");
        check("majorOther", d.major === "other" && (!d.majorOther || d.majorOther.length < 2) ? "Write which field you're interested in." : (d.majorOther || "").length > 100 ? "No more than 100 characters." : "");
      }
      if (n === 4) check("cities", d.cities && d.cities.length ? "" : "Tick at least one option — “Don't know yet” is fine.");
      if (n === 5) check("budget", d.budget ? "" : "Choose an option — “Don't know yet” is fine.");
      if (n === 6) {
        check("zh", d.zh ? "" : "Select your level of Chinese.");
        check("en", d.en ? "" : "Select your level of English.");
      }
      if (n === 7) {
        check("scholarship", d.scholarship ? "" : "Choose an option.");
        check("planB", d.planB ? "" : "Choose an option — “Haven't thought about it yet” is fine.");
        check("intake", d.intake ? "" : "Choose an option — “Don't know yet” is fine.");
        check("planBNote", (d.planBNote || "").length > 300 ? "No more than 300 characters." : "");
      }
      if (n === 8) {
        check("name", d.name && d.name.length >= 2 && d.name.length <= 60 ? "" : "Write how we should address you (2 to 60 characters).");
        var wa = (d.whatsapp || "").replace(/[\s\-()]/g, ""), tg = (d.telegram || "").replace(/\s/g, "");
        var waErr = wa && !RE_PHONE.test(wa) ? "A number in international format: 10 to 15 digits, for example +7 701 123 45 67." : "";
        var tgErr = tg && !(RE_TG.test(tg) || RE_PHONE.test(tg.replace(/[\-()]/g, ""))) ? "Enter a username (for example, @aigerim_2008) or a phone number." : "";
        if (!wa && !tg) { waErr = "Enter WhatsApp or Telegram — at least one way to contact you."; tgErr = " "; }
        check("whatsapp", waErr);
        check("telegram", tgErr === " " ? "" : tgErr);
        if (tgErr === " ") { ok = false; $$('[name="telegram"]', form).forEach(function (i) { i.setAttribute("aria-invalid", "true"); }); }
        check("wechat", (d.wechat || "").length > 40 ? "No more than 40 characters." : "");
        check("contactTime", d.contactTime ? "" : "Choose a convenient time.");
        check("questions", (d.questions || "").length > 1000 ? "No more than 1000 characters." : "");
        check("consent", d.consent ? "" : "Without this consent the consultant won't be able to reply to the questionnaire.");
      }
      stepErr.textContent = ok ? "" : "Check the highlighted fields.";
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
      $("[data-wiz-label]", form).textContent = "Step " + n + " of " + total;
      prevBtn.disabled = n === 1;
      nextBtn.textContent = n === total ? "Prepare the questionnaire" : "Next";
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
        if (!window.confirm("Clear all answers in the questionnaire? This can't be undone.")) return;
        form.reset();
        S.store(KEY, null); S.store(KEY_CONTACT, null);
        $$("[aria-invalid]", form).forEach(function (x) { x.removeAttribute("aria-invalid"); });
        $$(".field-error", form).forEach(function (x) { x.textContent = ""; });
        toggleOther();
        show(1, true);
        S.toast("Questionnaire cleared");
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
      var major = d.major === "other" ? "Other: " + d.majorOther : L("major");
      var lines = [
        "Hello! Please give a preliminary assessment of whether studying in China is possible.",
        "",
        "1. Filled in by: " + L("role"),
        "   Country and city: " + selectText("country") + ", " + d.city,
        "2. Education: " + L("education"),
        "   Grades: " + L("grades"),
        "   Finishing school: " + selectText("gradYear"),
        "3. Field of study: " + major,
        "4. Cities of interest: " + cities,
        "5. Family's annual budget (tuition, accommodation and living costs together): " + L("budget"),
        "6. Chinese: " + L("zh"),
        "   English: " + L("en"),
        "7. Scholarship: " + L("scholarship"),
        "   Plan B: " + L("planB") + (d.planBNote ? " (" + d.planBNote + ")" : ""),
        "   Planned start: " + L("intake"),
        "8. How to address me: " + d.name,
        "   WhatsApp: " + (d.whatsapp || "—"),
        "   Telegram: " + (d.telegram || "—"),
        "   WeChat: " + (d.wechat || "—"),
        "   Convenient time to contact: " + selectText("contactTime") + " (my local time)",
        "   Questions: " + (d.questions || "—"),
        "",
        "The questionnaire was put together on the website. Passport details and home address are not included."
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
      document.getElementById("summary-count").textContent = "Characters: " + t.length;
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
      ? "Telegram doesn't allow text to be filled in in advance in a private chat: we'll copy the questionnaire, and you paste it into the chat with the consultant that opens."
      : "Telegram will open with the questionnaire text — choose the consultant's chat and send it.";

    document.getElementById("send-tg").addEventListener("click", function () {
      if (hasTg) S.copyText(summaryText.value).then(function () { S.toast("Questionnaire copied — paste it into the Telegram chat"); }, function () {});
    });
    document.getElementById("copy-summary").addEventListener("click", function () {
      S.copyText(summaryText.value).then(function () { S.toast("Questionnaire text copied"); }, function () { S.toast("Couldn't copy. Select the text manually."); summaryText.select(); });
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
          S.toast("If the file wasn't saved: the questionnaire text has been copied — paste it into your notes or a message. Or " + S.openInBrowser + ".");
        }, function () { S.toast("If the file wasn't saved, " + S.openInBrowser + "."); });
      }
    });
    document.getElementById("regen-summary").addEventListener("click", function () {
      summaryText.value = summary(); refreshLinks(); S.toast("The text has been recreated from your answers");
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
