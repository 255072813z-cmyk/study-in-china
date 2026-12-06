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
      zh: { yes: "китайский — основной язык обучения" },
      en: { some: "английский — отдельные программы (перечень уточняется)", pending: "программы на английском — уточняется", none: "программ на английском нет" },
      prep: { strong: "профильная языковая подготовка для иностранных студентов", courses: "курсы китайского языка; условия перехода на специальность уточняются" },
      medEn: { reported: "упоминается в открытых источниках; наличие в текущем году уточняется", pending: "уточняется", none: "не предусмотрена" }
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
        if (compare.length >= 3) { S.toast("Можно сравнить не больше трёх университетов"); return false; }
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
      return '<label class="compare-toggle"><input type="checkbox" data-compare-id="' + u.id + '"' + (compare.indexOf(u.id) !== -1 ? " checked" : "") + "> Добавить к сравнению</label>";
    }
    document.addEventListener("change", function (e) {
      var cb = e.target.closest && e.target.closest("[data-compare-id]");
      if (!cb) return;
      if (!setCompare(cb.getAttribute("data-compare-id"), cb.checked)) cb.checked = false;
    });
    function openCompare() {
      var list = compare.map(function (id) { return byId[id]; }).filter(Boolean);
      if (list.length < 2) { S.toast("Отметьте хотя бы два университета"); return; }
      var rows = [
        ["Город", function (u) { return esc(cityName(u)); }],
        ["Уровень расходов города", function (u) { return esc(D.costLevelLabels[costLevel(u)]) + '<br><span class="small muted">относительная оценка</span>'; }],
        ["Группа", function (u) { return esc(D.tierLabels[u.tier]); }],
        ["Сильные направления", function (u) { return esc(u.strengths.join(", ")); }],
        ["Язык обучения", function (u) { return esc(LANG.zh[u.teaching.zh] || "") + "; " + esc(LANG.en[u.teaching.en] || ""); }],
        ["Языковая подготовка", function (u) { return esc(LANG.prep[u.prep]); }],
        ["Медицина на английском", function (u) { return esc(LANG.medEn[u.medEn]); }],
        ["Виды стипендий", function (u) { return esc(SCH(u).join("; ")); }],
        ["Плата за обучение и проживание", function () { return "По данным университета"; }],
        ["Статус сведений", function (u) { return S.statusBadge(u.verify.status); }]
      ];
      var html = '<div class="table-wrap" tabindex="0" role="region" aria-label="Сравнение университетов"><table class="table-mid"><thead><tr><th scope="col">Параметр</th>' +
        list.map(function (u) { return '<th scope="col">' + esc(u.nameRu) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) { return '<tr><th scope="row">' + r[0] + "</th>" + list.map(function (u) { return "<td>" + r[1](u) + "</td>"; }).join("") + "</tr>"; }).join("") +
        '</tbody></table></div><p class="small muted" style="margin-top:12px">Все сведения предварительные и проверяются по официальным сайтам университетов. Место в рейтинге не равно требованиям к иностранным студентам.</p>' +
        '<div class="btn-row"><button type="button" class="btn btn-quiet btn-small" data-compare-clear>Очистить сравнение</button></div>';
      S.openModal("Сравнение университетов", html);
    }
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-compare-open]")) openCompare();
      if (e.target.closest("[data-compare-clear]")) { compare = []; S.store("compare", compare); syncCompare(); S.closeModal(); S.toast("Список сравнения очищен"); }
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
        ["Название", '<span lang="zh-Hans" translate="no">' + esc(u.nameZh) + "</span>" + (S.lang === "zh" ? "" : "<br>" + esc(u.nameRu)) + '<br><span class="small muted">Русское написание — общепринятое; официальный вариант уточняется.</span>'],
        ["Город", esc(cityName(u)) + (D.cities[u.city] && D.cities[u.city].inGuide ? ' · <a href="cities.html">о городе</a>' : "")],
        ["Тип университета", esc(u.type)],
        ["Сильные направления", esc(u.strengths.join(", ")) + '<br><span class="small muted">По открытым данным. Сильное направление университета не означает, что оно открыто для иностранцев.</span>'],
        ["Направления для иностранных студентов", '<ul class="plain-list small">' + fields + "</ul>"],
        ["Язык обучения", esc(LANG.zh[u.teaching.zh]) + "; " + esc(LANG.en[u.teaching.en])],
        ["Языковая подготовка", esc(LANG.prep[u.prep])],
        ["Языковые требования", esc(c.langReq)],
        ["Плата за обучение", esc(c.tuition)],
        ["Проживание", esc(c.housing)],
        ["Стипендии", esc(SCH(u).join("; ")) + '<br><span class="small muted">Суммы и объём покрытия не публикуются до проверки. Подробнее — в разделе <a href="fees.html#scholarships">о стипендиях</a>.</span>'],
        ["Требования к поступлению", esc(c.requirements)],
        ["Сроки подачи", esc(c.intake)],
        ["Право принимать иностранцев", esc(c.eligibility)],
        ["Признание диплома", esc(c.recognition)],
        ["Халяльное питание", esc(c.halal)]
      ];
      if (u.fields.medicine !== "none") rows.push(["Медицина", '<div class="note note--warning" style="margin:0">' + esc(c.medicine) + "<br>Англоязычная программа по клинической медицине: " + esc(LANG.medEn[u.medEn]) + ".</div>"]);
      if (u.note) rows.push(["Дополнительно", esc(u.note)]);
      rows.push(["Официальный источник", '<a href="' + esc(u.site) + '">' + esc(u.site.replace(/^https?:\/\//, "")) + "</a>"]);
      var pic = u.photo && S.photo(u.photo)
        ? '<figure class="modal-photo">' + S.photoImg(u.photo, "(min-width: 48em) 680px, 92vw") + "<figcaption><small>" + S.photoCredit(u.photo) + "</small></figcaption></figure>"
        : "";
      var html = pic + '<p class="uni-meta">' + '<span class="badge badge--tier">' + esc(D.tierLabels[u.tier]) + "</span>" + S.statusBadge(u.verify.status) + "</p>" +
        '<dl class="dl-grid">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
        S.verifyLine(u.verify) +
        '<div class="btn-row" style="margin-top:16px">' + compareToggle(u) +
        '<a class="btn btn-secondary btn-small" href="contact.html">Задать вопрос консультанту</a></div>';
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
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">Подробнее</button>' + compareToggle(u) + "</div>" +
              (hasPic ? '<p class="credit">' + S.photoCredit(u.photo) + "</p>" : '<p class="credit">Свободной фотографии этого кампуса пока нет.</p>') + "</article>";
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
      $("[data-wiz-label]", wiz).textContent = "Шаг " + n + " из " + total;
      prevBtn.disabled = n === 1;
      nextBtn.textContent = n === total ? "Показать подборку" : "Далее";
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
        errEl.textContent = current === 1 ? "Выберите вариант бюджета — можно «Пока не знаю»." : current === 2 ? "Выберите язык обучения." : "Выберите направление — можно «Пока не определился(-ась)».";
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
      $("#match-results").innerHTML = '<p class="muted">Ответьте на три вопроса выше — здесь появится подборка с объяснением каждого варианта.</p>';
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
          return { lvl: tier === "reach" ? "risk" : "check", score: tier === "reach" ? 0 : 1, text: "Учёба возможна только при получении стипендии" + (tier === "reach" ? ", а конкурс на стипендии в этот университет очень высокий" : "") + ". Без стипендии нужен план Б." };
        case "lt2000":
          return { lvl: "risk", score: 0, text: "Бюджета до 2 000 USD в год, скорее всего, недостаточно для учёбы без стипендии: кроме платы за обучение нужны проживание, страховка и жизнь. Точный расчёт — после получения официальной стоимости." };
        case "2000_5000":
          return level === 1
            ? { lvl: "check", score: 1, text: "Город с невысокими расходами, но бюджет, вероятно, впритык. Реалистичность проверяется только по официальной стоимости обучения и проживания." }
            : { lvl: "risk", score: 0, text: "Для города с " + (level === 3 ? "высокими" : "средними") + " расходами такой бюджет, скорее всего, недостаточен без стипендии. Нужен точный расчёт." };
        case "5000_10000":
          return level === 3
            ? { lvl: "check", score: 1, text: "В городе с высокими расходами бюджет может оказаться впритык. Нужен точный расчёт по официальной стоимости." }
            : { lvl: "check", score: 2, text: "Бюджет ближе к уровню расходов этого города, но окончательно это проверяется по официальной стоимости обучения и проживания." };
        case "gt10000":
          return { lvl: "ok", score: 3, text: "Бюджет, вероятно, достаточен; сверяется с официальной стоимостью." };
        default:
          return { lvl: "check", score: 1, text: "Бюджет пока не определён — рассчитайте его в калькуляторе на странице о расходах." };
      }
    }
    function evaluate(u, a) {
      var crit = [], score = 0, exclude = null;
      var fl = D.fieldLabels[a.field];
      // 1. Специальность
      if (a.field === "unsure") { crit.push({ lvl: "check", label: "Специальность", text: "Направление пока не выбрано — сравните программы университета на консультации." }); score += 1; }
      else {
        var lv = u.fields[a.field];
        if (lv === "none") exclude = "направление «" + fl + "» в университете не представлено";
        else if (lv === "strong") { score += 3; crit.push({ lvl: "ok", label: "Специальность", text: "«" + fl + "» — одно из сильных направлений университета (по открытым данным)." }); }
        else if (lv === "available") { score += 2; crit.push({ lvl: "ok", label: "Специальность", text: "Направление «" + fl + "» в университете представлено; программы для иностранцев уточняются." }); }
        else { score += 1; crit.push({ lvl: "check", label: "Специальность", text: "Есть ли по направлению «" + fl + "» программы для иностранцев — уточняется." }); }
      }
      // 2. Язык
      if (a.lang === "zh") { score += 2; crit.push({ lvl: "ok", label: "Язык", text: "Обучение на китайском — основной формат для иностранцев. Нужен сертификат HSK; уровень уточняется по программе." }); }
      else if (a.lang === "en") {
        if (u.teaching.en === "some") { score += 1; crit.push({ lvl: "check", label: "Язык", text: "Программ на английском немного; какие из них открыты для иностранцев в этом году — уточняется." }); }
        else { crit.push({ lvl: "risk", label: "Язык", text: "Наличие программ на английском языке не подтверждено." }); }
      } else if (a.lang === "prep") {
        if (u.prep === "strong") { score += 3; crit.push({ lvl: "ok", label: "Язык", text: "Университет специализируется на языковой подготовке иностранных студентов." }); }
        else { score += 1; crit.push({ lvl: "check", label: "Язык", text: "Есть курсы китайского языка; можно ли после них поступить на специальность в этот же университет — уточняется." }); }
      }
      // 3. Медицина
      if (a.field === "medicine" && !exclude) {
        if (a.lang === "en") {
          if (u.medEn === "none") exclude = "англоязычной программы по медицине нет";
          else if (u.medEn === "reported") crit.push({ lvl: "check", label: "Медицина", text: "Англоязычная программа по клинической медицине упоминается в открытых источниках; её наличие в этом году проверяется по перечню Министерства образования КНР." });
          else crit.push({ lvl: "risk", label: "Медицина", text: "Данных об англоязычной программе по клинической медицине нет — уточняется." });
        } else crit.push({ lvl: "check", label: "Медицина", text: "Учтите клиническую практику на китайском языке и требования к допуску к профессии в Вашей стране." });
      }
      // 4. Бюджет
      var b = budgetEval(a.budget, costLevel(u), u.tier);
      score += b.score;
      crit.push({ lvl: b.lvl, label: "Бюджет", text: b.text });
      // 5. Стипендия
      if (a.scholarship || a.budget === "scholarship") {
        crit.push({ lvl: u.tier === "reach" ? "risk" : "check", label: "Стипендия", text: "Возможные виды: " + SCH(u).join("; ") + ". " + (u.tier === "reach" ? "Конкурс очень высокий." : "Конкурс высокий.") + " Решение принимает комиссия." });
        if (u.tier !== "reach") score += 1;
      }
      return { u: u, crit: crit, score: score, exclude: exclude, budgetLvl: b.lvl };
    }

    var MARK = { ok: ["✓", "соответствует"], check: ["?", "требует проверки"], risk: ["!", "есть риск"] };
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
        "Бюджет: " + ($('input[name=budget][value="' + a.budget + '"]', wiz).getAttribute("data-label")),
        "язык: " + ($('input[name=lang][value="' + a.lang + '"]', wiz).getAttribute("data-label")) + (a.scholarship ? ", нужна стипендия" : ""),
        "направление: " + ($('input[name=field][value="' + a.field + '"]', wiz).getAttribute("data-label"))
      ].join(S.lang === "zh" ? "；" : "; ");

      var html = '<h3 id="results-title" tabindex="-1">Ваша подборка</h3><p class="muted">' + esc(summary) + (S.lang === "zh" ? "。" : ".") + "</p>" +
        '<div class="note note--info"><span class="note-title">Как читать результат</span>Группы показывают уровень конкурса в университете, а не вероятность Вашего зачисления. ' +
        "Мы не знаем Ваших оценок, года окончания школы, языковых сертификатов и гражданства — поэтому <strong>каждый вариант требует индивидуальной оценки</strong>. Отметки: ✓ соответствует, ? требует проверки, ! есть риск.</div>" +
        '<div class="toolbar no-print" role="group" aria-label="Уточнить подборку">' +
        '<div class="field"><label for="f-city">Город</label><select id="f-city"><option value="all">Все города</option>' +
        cities.map(function (c) { return '<option value="' + c + '"' + (filters.city === c ? " selected" : "") + ">" + esc(D.cities[c].nameRu) + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="f-sort">Порядок</label><select id="f-sort"><option value="score"' + (filters.sort === "score" ? " selected" : "") + '>Сначала больше совпадений</option><option value="name"' + (filters.sort === "name" ? " selected" : "") + ">По названию</option></select></div>" +
        '<label class="checkbox"><input type="checkbox" id="f-budget"' + (filters.hideBudgetRisk ? " checked" : "") + "> Скрыть варианты с риском по бюджету</label>" +
        '<label class="checkbox"><input type="checkbox" id="f-prep"' + (filters.prepOnly ? " checked" : "") + "> Только с профильной языковой подготовкой</label></div>";

      if (!shown.length) {
        html += '<div class="note note--neutral">По выбранным уточнениям вариантов нет. Снимите часть фильтров выше.</div>';
      }
      ["reach", "core", "transition"].forEach(function (tier) {
        var list = shown.filter(function (r) { return r.u.tier === tier; });
        if (!list.length) return;
        html += '<div class="result-group"><h3>' + esc(D.tierLabels[tier]) + ' <span class="badge badge--soft">' + list.length + '</span></h3><p class="muted small">' + esc(D.tierHints[tier]) + '</p><div class="grid grid-2">' +
          list.map(function (r) {
            var u = r.u;
            return '<article class="uni-card"><h4>' + esc(u.nameRu) + "</h4>" + zhLine(u) +
              critList(r.crit) +
              '<p class="small" style="margin:0"><strong>Чего не хватает для оценки:</strong> оценок и года окончания школы, языкового сертификата, гражданства и возраста (для стипендий).</p>' +
              '<p class="small" style="margin:0"><strong>Что уточняется:</strong> набор на программу в этом году, плата за обучение и проживание, языковые требования.</p>' +
              '<div class="uni-meta">' + S.statusBadge(u.verify.status) + '<span class="badge badge--CLIENT_INPUT">Требуется индивидуальная оценка</span></div>' +
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">Подробнее</button>' + compareToggle(u) + "</div></article>";
          }).join("") + "</div></div>";
      });

      if (excluded.length) {
        html += '<details class="qa" style="margin-bottom:24px"><summary>Не показаны: ' + excluded.length + " — почему</summary><div class=\"qa-body\"><ul>" +
          excluded.map(function (r) { return "<li><strong>" + esc(r.u.nameRu) + "</strong>: " + esc(r.exclude) + ".</li>"; }).join("") + "</ul></div></details>";
      }

      var weak = a.budget === "lt2000" || a.budget === "scholarship" || a.lang === "prep" || a.field === "unsure";
      if (weak) {
        html += '<div class="note"><span class="note-title">Если условий пока недостаточно</span>Это не значит, что путь в Китай закрыт. Иногда разумнее потратить год на язык, документы или поиск стипендии. <a href="process.html#not-ready">Что можно сделать уже сейчас</a></div>';
      }
      html += '<div class="note note--neutral no-print"><span class="note-title">Подборка — ещё не оценка</span>Она не учитывает Ваши оценки, языковые сертификаты и сроки. ' +
        "Их собирает анкета — восемь вопросов, около двух минут. Бюджет и направление из подбора перенесутся в неё автоматически.</div>" +
        '<div class="btn-row no-print"><a class="btn btn-primary" href="quiz.html">Продолжить в анкете</a>' +
        '<button type="button" class="btn btn-secondary" data-compare-open aria-disabled="true" disabled>Сравнить выбранные (<span data-compare-count>0</span>)</button>' +
        '<button type="button" class="btn btn-quiet" data-print="#results">Распечатать подборку</button>' +
        '<button type="button" class="btn btn-quiet" id="change-answers">Изменить ответы</button></div>';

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
