/* Собрано командой node tools/i18n.mjs из js/matcher.js — не редактируйте вручную. */
/* =========================================================
   matcher.js — каталог университетов, подбор в 3 шага, сравнение.
   Логика подбора детерминированная и объяснимая:
   каждый вывод опирается на поля из data.js. Случайности нет.
   ========================================================= */
(function () {
  "use strict";

  function init() {
    var S = window.SITE;
    if (!S) return;
    if (!window.SITE_DATA) {
      /* data.js не загрузился: подбор работать не может — показываем запасной текст */
      S.$$("#matcher-wizard, .js-only").forEach(function (n) { n.hidden = true; });
      S.$$(".js-fallback").forEach(function (n) { n.classList.add("is-shown"); });
      return;
    }
    var D = S.DATA, esc = S.esc, $ = S.$, $$ = S.$$;
    var unis = D.universities || [];
    var byId = {};
    unis.forEach(function (u) { byId[u.id] = u; });

    var LANG = {
      zh: { yes: "Chinese is the main language of instruction" },
      en: { some: "English — some programmes (list being verified)", pending: "programmes in English — being verified", none: "no programmes in English" },
      prep: { strong: "dedicated language preparation for international students", courses: "Chinese language courses; the terms for moving on to a degree programme are being verified" },
      medEn: { reported: "mentioned in open sources; availability this year is being verified", pending: "being verified", none: "not offered" }
    };
    var SCH = function (u) { return u.scholarships.map(function (k) { return (D.scholarshipTypes[k] || {}).name; }).filter(Boolean); };
    var cityName = function (u) { return (D.cities[u.city] || {}).nameRu || u.city; };
    var costLevel = function (u) { return (D.cities[u.city] || {}).costLevel || 2; };
    /* Строка под названием: китайское название и город. На китайской версии название уже китайское — показываем только город */
    var zhLine = function (u) {
      return '<div class="uni-zh">' + (S.lang === "zh" ? "" : '<span lang="zh-Hans" translate="no">' + esc(u.nameZh) + "</span> · ") + esc(cityName(u)) + "</div>";
    };

    /* ---------- Сравнение ---------- */
    var compare = S.store("compare") || [];
    function setCompare(id, on) {
      var i = compare.indexOf(id);
      if (on && i === -1) {
        if (compare.length >= 3) { S.toast("You can compare no more than three universities"); return false; }
        compare.push(id);
      } else if (!on && i !== -1) compare.splice(i, 1);
      S.store("compare", compare);
      syncCompare();
      return true;
    }
    function syncCompare() {
      $$("[data-compare-id]").forEach(function (cb) { cb.checked = compare.indexOf(cb.getAttribute("data-compare-id")) !== -1; });
      $$("[data-compare-count]").forEach(function (n) { n.textContent = compare.length; });
      $$("[data-compare-open]").forEach(function (b) { b.disabled = compare.length < 2; b.setAttribute("aria-disabled", String(compare.length < 2)); });
    }
    function compareToggle(u) {
      return '<label class="compare-toggle"><input type="checkbox" data-compare-id="' + u.id + '"' + (compare.indexOf(u.id) !== -1 ? " checked" : "") + "> Add to comparison</label>";
    }
    document.addEventListener("change", function (e) {
      var cb = e.target.closest && e.target.closest("[data-compare-id]");
      if (!cb) return;
      if (!setCompare(cb.getAttribute("data-compare-id"), cb.checked)) cb.checked = false;
    });
    function openCompare() {
      var list = compare.map(function (id) { return byId[id]; }).filter(Boolean);
      if (list.length < 2) { S.toast("Select at least two universities"); return; }
      var rows = [
        ["City", function (u) { return esc(cityName(u)); }],
        ["City cost level", function (u) { return esc(D.costLevelLabels[costLevel(u)]) + '<br><span class="small muted">relative estimate</span>'; }],
        ["Group", function (u) { return esc(D.tierLabels[u.tier]); }],
        ["Strong fields", function (u) { return esc(u.strengths.join(", ")); }],
        ["Language of instruction", function (u) { return esc(LANG.zh[u.teaching.zh] || "") + "; " + esc(LANG.en[u.teaching.en] || ""); }],
        ["Language preparation", function (u) { return esc(LANG.prep[u.prep]); }],
        ["Medicine in English", function (u) { return esc(LANG.medEn[u.medEn]); }],
        ["Types of scholarships", function (u) { return esc(SCH(u).join("; ")); }],
        ["Tuition and accommodation fees", function () { return "According to the university"; }],
        ["Status of information", function (u) { return S.statusBadge(u.verify.status); }]
      ];
      var html = '<div class="table-wrap" tabindex="0" role="region" aria-label="University comparison"><table class="table-mid"><thead><tr><th scope="col">Parameter</th>' +
        list.map(function (u) { return '<th scope="col">' + esc(u.nameRu) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) { return '<tr><th scope="row">' + r[0] + "</th>" + list.map(function (u) { return "<td>" + r[1](u) + "</td>"; }).join("") + "</tr>"; }).join("") +
        '</tbody></table></div><p class="small muted" style="margin-top:12px">All information is preliminary and is checked against the universities\' official websites. A ranking position is not the same as the requirements for international students.</p>' +
        '<div class="btn-row"><button type="button" class="btn btn-quiet btn-small" data-compare-clear>Clear the comparison</button></div>';
      S.openModal("University comparison", html);
    }
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-compare-open]")) openCompare();
      if (e.target.closest("[data-compare-clear]")) { compare = []; S.store("compare", compare); syncCompare(); S.closeModal(); S.toast("Comparison list cleared"); }
      var det = e.target.closest("[data-uni-detail]");
      if (det) openDetail(det.getAttribute("data-uni-detail"));
    });

    /* ---------- Подробная карточка ---------- */
    function openDetail(id) {
      var u = byId[id], c = D.uniCommon;
      if (!u) return;
      var fields = Object.keys(D.fieldLabels).map(function (k) {
        return "<li><strong>" + esc(D.fieldLabels[k]) + ":</strong> " + esc(D.fieldLevelLabels[u.fields[k]]) + "</li>";
      }).join("");
      var rows = [
        ["Name", '<span lang="zh-Hans" translate="no">' + esc(u.nameZh) + "</span>" + (S.lang === "zh" ? "" : "<br>" + esc(u.nameRu)) + '<br><span class="small muted">The English name is given as commonly used; the official version is being verified.</span>'],
        ["City", esc(cityName(u)) + (D.cities[u.city] && D.cities[u.city].inGuide ? ' · <a href="cities.html">about the city</a>' : "")],
        ["Type of university", esc(u.type)],
        ["Strong fields", esc(u.strengths.join(", ")) + '<br><span class="small muted">From open data. A university\'s strong field doesn\'t mean it is open to international students.</span>'],
        ["Fields for international students", '<ul class="plain-list small">' + fields + "</ul>"],
        ["Language of instruction", esc(LANG.zh[u.teaching.zh]) + "; " + esc(LANG.en[u.teaching.en])],
        ["Language preparation", esc(LANG.prep[u.prep])],
        ["Language requirements", esc(c.langReq)],
        ["Tuition fee", esc(c.tuition)],
        ["Accommodation", esc(c.housing)],
        ["Scholarships", esc(SCH(u).join("; ")) + '<br><span class="small muted">Amounts and coverage are not published until verified. More in the section <a href="fees.html#scholarships">on scholarships</a>.</span>'],
        ["Admission requirements", esc(c.requirements)],
        ["Application deadlines", esc(c.intake)],
        ["Right to admit international students", esc(c.eligibility)],
        ["Degree recognition", esc(c.recognition)],
        ["Halal food", esc(c.halal)]
      ];
      if (u.fields.medicine !== "none") rows.push(["Medicine", '<div class="note note--warning" style="margin:0">' + esc(c.medicine) + "<br>English-taught clinical medicine programme: " + esc(LANG.medEn[u.medEn]) + ".</div>"]);
      if (u.note) rows.push(["Additional information", esc(u.note)]);
      rows.push(["Official source", '<a href="' + esc(u.site) + '">' + esc(u.site.replace(/^https?:\/\//, "")) + "</a>"]);
      var pic = u.photo && S.photo(u.photo)
        ? '<figure class="modal-photo">' + S.photoImg(u.photo, "(min-width: 48em) 680px, 92vw") + "<figcaption><small>" + S.photoCredit(u.photo) + "</small></figcaption></figure>"
        : "";
      var html = pic + '<p class="uni-meta">' + '<span class="badge badge--tier">' + esc(D.tierLabels[u.tier]) + "</span>" + S.statusBadge(u.verify.status) + "</p>" +
        '<dl class="dl-grid">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
        S.verifyLine(u.verify) +
        '<div class="btn-row" style="margin-top:16px">' + compareToggle(u) +
        '<a class="btn btn-secondary btn-small" href="contact.html">Ask a consultant</a></div>';
      S.openModal(u.nameRu, html);
    }

    /* ---------- Каталог ---------- */
    var catalog = $("#uni-catalog");
    if (catalog) {
      catalog.innerHTML = ["reach", "core", "transition"].map(function (tier) {
        var list = unis.filter(function (u) { return u.tier === tier; });
        return '<div class="result-group"><h3>' + esc(D.tierLabels[tier]) + ' <span class="badge badge--soft">' + list.length + '</span></h3><p class="muted">' + esc(D.tierHints[tier]) + '</p><div class="grid grid-3">' +
          list.map(function (u) {
            var hasPic = u.photo && S.photo(u.photo);
            var pic = hasPic
              ? '<div class="uni-card-photo">' + S.photoImg(u.photo, "(min-width: 60em) 340px, (min-width: 40em) 46vw, 92vw") + "</div>"
              : '<div class="uni-card-photo uni-card-photo--none" aria-hidden="true"><span lang="zh" translate="no">' + esc(u.nameZh) + "</span></div>";
            return '<article class="uni-card uni-card--photo" id="uni-' + esc(u.id) + '">' + pic + "<h4>" + esc(u.nameRu) + "</h4>" + zhLine(u) +
              '<p class="small" style="margin:0">' + esc(u.strengths.slice(0, 3).join(", ")) + "</p>" +
              '<div class="uni-meta">' + S.statusBadge(u.verify.status) + "</div>" +
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">More details</button>' + compareToggle(u) + "</div>" +
              (hasPic ? '<p class="credit">' + S.photoCredit(u.photo) + "</p>" : '<p class="credit">There is no free photo of this campus yet.</p>') + "</article>";
          }).join("") + "</div></div>";
      }).join("");
    }
    syncCompare();
    if (catalog) S.externalLinks(catalog);

    /* Переход с главной по фотографии университета (#uni-pku): показываем карточку и открываем подробности.
       При «Назад» и обновлении страницы окно не открывается повторно. */
    var deep = /^#uni-([a-z]+)$/.exec(location.hash || "");
    if (deep && byId[deep[1]] && S.navType() === "navigate") {
      var card = document.getElementById("uni-" + deep[1]);
      if (card) card.scrollIntoView();
      openDetail(deep[1]);
    }

    /* ---------- Мастер подбора ---------- */
    var wiz = $("#matcher-wizard");
    if (!wiz) return;
    var steps = $$(".wizard-step", wiz);
    var total = steps.length, current = 1;
    var saved = S.store("matcher") || {};
    var answers = { budget: saved.budget || null, lang: saved.lang || null, scholarship: !!saved.scholarship, field: saved.field || null };

    // восстановить выбор
    $$("input", wiz).forEach(function (inp) {
      if (inp.type === "radio" && answers[inp.name] === inp.value) inp.checked = true;
      if (inp.type === "checkbox" && inp.name === "scholarship") inp.checked = answers.scholarship;
    });

    var prevBtn = $("[data-wiz-prev]", wiz), nextBtn = $("[data-wiz-next]", wiz), resetBtn = $("[data-wiz-reset]", wiz);
    var errEl = $(".wizard-error", wiz);

    function show(n) {
      current = n;
      steps.forEach(function (s) { s.hidden = Number(s.getAttribute("data-step")) !== n; });
      $(".progress-bar", wiz).style.width = (n / total * 100) + "%";
      $("[data-wiz-label]", wiz).textContent = "Step " + n + " of " + total;
      prevBtn.disabled = n === 1;
      nextBtn.textContent = n === total ? "Show the shortlist" : "Next";
      errEl.textContent = "";
    }
    function readStep(n) {
      var step = steps[n - 1];
      var radio = $("input[type=radio]:checked", step);
      if (n === 1) answers.budget = radio ? radio.value : null;
      if (n === 2) { answers.lang = radio ? radio.value : null; answers.scholarship = !!$("input[name=scholarship]", step).checked; }
      if (n === 3) answers.field = radio ? radio.value : null;
      S.store("matcher", answers);
      return !!radio;
    }
    wiz.addEventListener("change", function () { readStep(current); errEl.textContent = ""; });
    prevBtn.addEventListener("click", function () { if (current > 1) { show(current - 1); focusStep(); } });
    nextBtn.addEventListener("click", function () {
      if (!readStep(current)) {
        errEl.textContent = current === 1 ? "Choose a budget option — “Don't know yet” is fine." : current === 2 ? "Choose a language of instruction." : "Choose a field — “Haven't decided yet” is fine.";
        var first = $("input[type=radio]", steps[current - 1]); if (first) first.focus();
        return;
      }
      if (current < total) { show(current + 1); focusStep(); }
      else renderResults(true);
    });
    resetBtn.addEventListener("click", function () {
      $$("input", wiz).forEach(function (i) { i.checked = false; });
      answers = { budget: null, lang: null, scholarship: false, field: null };
      S.store("matcher", null);
      $("#match-results").innerHTML = '<p class="muted">Answer the three questions above, and a shortlist will appear here with an explanation for each option.</p>';
      show(1); focusStep();
    });
    function focusStep() {
      var h = $("h3", steps[current - 1]);
      if (h) { h.setAttribute("tabindex", "-1"); h.focus(); }
    }

    /* ---------- Оценка соответствия ---------- */
    function budgetEval(budget, level, tier) {
      switch (budget) {
        case "scholarship":
          return { lvl: tier === "reach" ? "risk" : "check", score: tier === "reach" ? 0 : 1, text: "Studying is possible only with a scholarship" + (tier === "reach" ? ", and competition for scholarships at this university is very high" : "") + ". Without a scholarship, a plan B is needed." };
        case "lt2000":
          return { lvl: "risk", score: 0, text: "A budget of up to USD 2,000 a year is most likely not enough to study without a scholarship: besides tuition you need accommodation, insurance and living costs. An exact estimate comes after the official costs are received." };
        case "2000_5000":
          return level === 1
            ? { lvl: "check", score: 1, text: "A city with low costs, but the budget is probably tight. Whether it is realistic can be checked only against the official cost of tuition and accommodation." }
            : { lvl: "risk", score: 0, text: "For a city with " + (level === 3 ? "high" : "medium") + " costs, such a budget is most likely not enough without a scholarship. An exact estimate is needed." };
        case "5000_10000":
          return level === 3
            ? { lvl: "check", score: 1, text: "In a city with high costs the budget may turn out to be tight. An exact estimate based on the official costs is needed." }
            : { lvl: "check", score: 2, text: "The budget is closer to this city's cost level, but this is finally checked against the official cost of tuition and accommodation." };
        case "gt10000":
          return { lvl: "ok", score: 3, text: "The budget is probably enough; it is being checked against the official costs." };
        default:
          return { lvl: "check", score: 1, text: "The budget hasn't been set yet — work it out with the calculator on the costs page." };
      }
    }
    function evaluate(u, a) {
      var crit = [], score = 0, exclude = null;
      var fl = D.fieldLabels[a.field];
      // 1. Специальность
      if (a.field === "unsure") { crit.push({ lvl: "check", label: "Field of study", text: "No field has been chosen yet — compare the university's programmes during a consultation." }); score += 1; }
      else {
        var lv = u.fields[a.field];
        if (lv === "none") exclude = "the field “" + fl + "” is not offered at this university";
        else if (lv === "strong") { score += 3; crit.push({ lvl: "ok", label: "Field of study", text: "“" + fl + "” is one of the university's strong fields (according to open data)." }); }
        else if (lv === "available") { score += 2; crit.push({ lvl: "ok", label: "Field of study", text: "The field “" + fl + "” is offered at the university; programmes for international students are being confirmed." }); }
        else { score += 1; crit.push({ lvl: "check", label: "Field of study", text: "Whether there are programmes for international students in “" + fl + "” is being verified." }); }
      }
      // 2. Язык
      if (a.lang === "zh") { score += 2; crit.push({ lvl: "ok", label: "Language", text: "Studying in Chinese is the main format for international students. An HSK certificate is required; the level depends on the programme and is being verified." }); }
      else if (a.lang === "en") {
        if (u.teaching.en === "some") { score += 1; crit.push({ lvl: "check", label: "Language", text: "There are few programmes in English; which of them are open to international students this year is being verified." }); }
        else { crit.push({ lvl: "risk", label: "Language", text: "Programmes taught in English have not been confirmed." }); }
      } else if (a.lang === "prep") {
        if (u.prep === "strong") { score += 3; crit.push({ lvl: "ok", label: "Language", text: "The university specialises in language preparation for international students." }); }
        else { score += 1; crit.push({ lvl: "check", label: "Language", text: "Chinese language courses are available; whether you can then enter a degree programme at the same university is being verified." }); }
      }
      // 3. Медицина
      if (a.field === "medicine" && !exclude) {
        if (a.lang === "en") {
          if (u.medEn === "none") exclude = "there is no English-taught medicine programme";
          else if (u.medEn === "reported") crit.push({ lvl: "check", label: "Medicine", text: "An English-taught clinical medicine programme is mentioned in open sources; whether it runs this year is being checked against the list published by the Ministry of Education of the PRC." });
          else crit.push({ lvl: "risk", label: "Medicine", text: "There is no information about an English-taught clinical medicine programme — being verified." });
        } else crit.push({ lvl: "check", label: "Medicine", text: "Bear in mind that clinical practice is in Chinese, and check the requirements for being licensed to practise in your country." });
      }
      // 4. Бюджет
      var b = budgetEval(a.budget, costLevel(u), u.tier);
      score += b.score;
      crit.push({ lvl: b.lvl, label: "Budget", text: b.text });
      // 5. Стипендия
      if (a.scholarship || a.budget === "scholarship") {
        crit.push({ lvl: u.tier === "reach" ? "risk" : "check", label: "Scholarship", text: "Possible types: " + SCH(u).join("; ") + ". " + (u.tier === "reach" ? "Competition is very high." : "Competition is high.") + " The decision is made by the selection committee." });
        if (u.tier !== "reach") score += 1;
      }
      return { u: u, crit: crit, score: score, exclude: exclude, budgetLvl: b.lvl };
    }

    var MARK = { ok: ["✓", "matches"], check: ["?", "needs checking"], risk: ["!", "risk"] };
    function critList(crit) {
      return '<ul class="match-list">' + crit.map(function (c) {
        return '<li><span class="mk mk--' + c.lvl + '" aria-hidden="true">' + MARK[c.lvl][0] + '</span><span><span class="visually-hidden">' + MARK[c.lvl][1] + ": </span><strong>" + esc(c.label) + ".</strong> " + esc(c.text) + "</span></li>";
      }).join("") + "</ul>";
    }

    var filters = S.store("matcherFilters") || { city: "all", hideBudgetRisk: false, prepOnly: false, sort: "score" };

    function renderResults(scroll) {
      var a = answers;
      if (!a.budget || !a.lang || !a.field) return;
      var res = unis.map(function (u) { return evaluate(u, a); });
      var included = res.filter(function (r) { return !r.exclude; });
      var excluded = res.filter(function (r) { return r.exclude; });
      var cities = [];
      included.forEach(function (r) { if (cities.indexOf(r.u.city) === -1) cities.push(r.u.city); });

      var shown = included.filter(function (r) {
        if (filters.city !== "all" && r.u.city !== filters.city) return false;
        if (filters.hideBudgetRisk && r.budgetLvl === "risk") return false;
        if (filters.prepOnly && r.u.prep !== "strong") return false;
        return true;
      });
      shown.sort(function (x, y) { return filters.sort === "name" ? x.u.nameRu.localeCompare(y.u.nameRu, "ru") : y.score - x.score; });

      var summary = [
        "Budget: " + ($('input[name=budget][value="' + a.budget + '"]', wiz).getAttribute("data-label")),
        "language: " + ($('input[name=lang][value="' + a.lang + '"]', wiz).getAttribute("data-label")) + (a.scholarship ? ", scholarship needed" : ""),
        "field: " + ($('input[name=field][value="' + a.field + '"]', wiz).getAttribute("data-label"))
      ].join(S.lang === "zh" ? "；" : "; ");

      var html = '<h3 id="results-title" tabindex="-1">Your shortlist</h3><p class="muted">' + esc(summary) + (S.lang === "zh" ? "。" : ".") + "</p>" +
        '<div class="note note--info"><span class="note-title">How to read the result</span>The groups show how competitive admission to a university is, not your chances of being admitted. ' +
        "We don't know your grades, school graduation year, language certificates or citizenship — so <strong>each option needs an individual assessment</strong>. Marks: ✓ matches, ? needs checking, ! risk.</div>" +
        '<div class="toolbar no-print" role="group" aria-label="Refine the shortlist">' +
        '<div class="field"><label for="f-city">City</label><select id="f-city"><option value="all">All cities</option>' +
        cities.map(function (c) { return '<option value="' + c + '"' + (filters.city === c ? " selected" : "") + ">" + esc(D.cities[c].nameRu) + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="f-sort">Sort by</label><select id="f-sort"><option value="score"' + (filters.sort === "score" ? " selected" : "") + '>Best matches first</option><option value="name"' + (filters.sort === "name" ? " selected" : "") + ">Name</option></select></div>" +
        '<label class="checkbox"><input type="checkbox" id="f-budget"' + (filters.hideBudgetRisk ? " checked" : "") + "> Hide options with a budget risk</label>" +
        '<label class="checkbox"><input type="checkbox" id="f-prep"' + (filters.prepOnly ? " checked" : "") + "> Only universities known for language preparation</label></div>";

      if (!shown.length) {
        html += '<div class="note note--neutral">No options match the selected filters. Remove some of the filters above.</div>';
      }
      ["reach", "core", "transition"].forEach(function (tier) {
        var list = shown.filter(function (r) { return r.u.tier === tier; });
        if (!list.length) return;
        html += '<div class="result-group"><h3>' + esc(D.tierLabels[tier]) + ' <span class="badge badge--soft">' + list.length + '</span></h3><p class="muted small">' + esc(D.tierHints[tier]) + '</p><div class="grid grid-2">' +
          list.map(function (r) {
            var u = r.u;
            return '<article class="uni-card"><h4>' + esc(u.nameRu) + "</h4>" + zhLine(u) +
              critList(r.crit) +
              '<p class="small" style="margin:0"><strong>What\'s missing for an assessment:</strong> your grades and school graduation year, a language certificate, citizenship and age (for scholarships).</p>' +
              '<p class="small" style="margin:0"><strong>Being verified:</strong> whether the programme takes students this year, tuition and accommodation fees, language requirements.</p>' +
              '<div class="uni-meta">' + S.statusBadge(u.verify.status) + '<span class="badge badge--CLIENT_INPUT">Individual assessment required</span></div>' +
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">More details</button>' + compareToggle(u) + "</div></article>";
          }).join("") + "</div></div>";
      });

      if (excluded.length) {
        html += '<details class="qa" style="margin-bottom:24px"><summary>Not shown: ' + excluded.length + " — why</summary><div class=\"qa-body\"><ul>" +
          excluded.map(function (r) { return "<li><strong>" + esc(r.u.nameRu) + "</strong>: " + esc(r.exclude) + ".</li>"; }).join("") + "</ul></div></details>";
      }

      var weak = a.budget === "lt2000" || a.budget === "scholarship" || a.lang === "prep" || a.field === "unsure";
      if (weak) {
        html += '<div class="note"><span class="note-title">If your circumstances aren\'t there yet</span>That doesn\'t mean the way to China is closed. Sometimes it\'s wiser to spend a year on the language, documents or finding a scholarship. <a href="process.html#not-ready">What you can do right now</a></div>';
      }
      html += '<div class="note note--neutral no-print"><span class="note-title">A shortlist is not yet an assessment</span>It doesn\'t take into account your grades, language certificates or timing. ' +
        "The questionnaire collects these — eight questions, about two minutes. The budget and field from the shortlist will be carried over automatically.</div>" +
        '<div class="btn-row no-print"><a class="btn btn-primary" href="quiz.html">Continue in the questionnaire</a>' +
        '<button type="button" class="btn btn-secondary" data-compare-open aria-disabled="true" disabled>Compare selected (<span data-compare-count>0</span>)</button>' +
        '<button type="button" class="btn btn-quiet" data-print="#results">Print the shortlist</button>' +
        '<button type="button" class="btn btn-quiet" id="change-answers">Change answers</button></div>';

      var out = $("#match-results");
      out.innerHTML = html;
      syncCompare();
      $("#f-city", out).addEventListener("change", function (e) { filters.city = e.target.value; S.store("matcherFilters", filters); renderResults(false); $("#f-city").focus(); });
      $("#f-sort", out).addEventListener("change", function (e) { filters.sort = e.target.value; S.store("matcherFilters", filters); renderResults(false); $("#f-sort").focus(); });
      $("#f-budget", out).addEventListener("change", function (e) { filters.hideBudgetRisk = e.target.checked; S.store("matcherFilters", filters); renderResults(false); $("#f-budget").focus(); });
      $("#f-prep", out).addEventListener("change", function (e) { filters.prepOnly = e.target.checked; S.store("matcherFilters", filters); renderResults(false); $("#f-prep").focus(); });
      $("#change-answers", out).addEventListener("click", function () { show(3); $("#matcher").scrollIntoView(); focusStep(); });
      if (scroll) { var t = $("#results-title"); t.scrollIntoView(); t.focus({ preventScroll: true }); }
    }

    show(1);
    if (answers.budget && answers.lang && answers.field) renderResults(false);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
