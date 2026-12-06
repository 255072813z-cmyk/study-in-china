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
      zh: { yes: "主要以中文授课" },
      en: { some: "英语——部分项目（名单核实中）", pending: "英语授课项目——核实中", none: "没有英语授课项目" },
      prep: { strong: "面向国际学生的专门语言预科", courses: "中文语言课程；转入专业学习的条件核实中" },
      medEn: { reported: "公开资料中有提及；今年是否开设正在核实", pending: "核实中", none: "未开设" }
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
        if (compare.length >= 3) { S.toast("最多可比较三所大学"); return false; }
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
      return '<label class="compare-toggle"><input type="checkbox" data-compare-id="' + u.id + '"' + (compare.indexOf(u.id) !== -1 ? " checked" : "") + "> 加入比较</label>";
    }
    document.addEventListener("change", function (e) {
      var cb = e.target.closest && e.target.closest("[data-compare-id]");
      if (!cb) return;
      if (!setCompare(cb.getAttribute("data-compare-id"), cb.checked)) cb.checked = false;
    });
    function openCompare() {
      var list = compare.map(function (id) { return byId[id]; }).filter(Boolean);
      if (list.length < 2) { S.toast("请至少选择两所大学"); return; }
      var rows = [
        ["城市", function (u) { return esc(cityName(u)); }],
        ["城市生活成本", function (u) { return esc(D.costLevelLabels[costLevel(u)]) + '<br><span class="small muted">相对估计</span>'; }],
        ["档次", function (u) { return esc(D.tierLabels[u.tier]); }],
        ["优势方向", function (u) { return esc(u.strengths.join(", ")); }],
        ["授课语言", function (u) { return esc(LANG.zh[u.teaching.zh] || "") + "; " + esc(LANG.en[u.teaching.en] || ""); }],
        ["语言预科", function (u) { return esc(LANG.prep[u.prep]); }],
        ["英语授课医学", function (u) { return esc(LANG.medEn[u.medEn]); }],
        ["奖学金种类", function (u) { return esc(SCH(u).join("; ")); }],
        ["学费和住宿费", function () { return "以大学公布为准"; }],
        ["信息状态", function (u) { return S.statusBadge(u.verify.status); }]
      ];
      var html = '<div class="table-wrap" tabindex="0" role="region" aria-label="大学比较"><table class="table-mid"><thead><tr><th scope="col">比较项</th>' +
        list.map(function (u) { return '<th scope="col">' + esc(u.nameRu) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) { return '<tr><th scope="row">' + r[0] + "</th>" + list.map(function (u) { return "<td>" + r[1](u) + "</td>"; }).join("") + "</tr>"; }).join("") +
        '</tbody></table></div><p class="small muted" style="margin-top:12px">所有信息均为初步信息，以各大学官网为准核实。排名高低并不等于对国际学生的录取要求。</p>' +
        '<div class="btn-row"><button type="button" class="btn btn-quiet btn-small" data-compare-clear>清空比较</button></div>';
      S.openModal("大学比较", html);
    }
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-compare-open]")) openCompare();
      if (e.target.closest("[data-compare-clear]")) { compare = []; S.store("compare", compare); syncCompare(); S.closeModal(); S.toast("比较列表已清空"); }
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
        ["名称", '<span lang="zh-Hans" translate="no">' + esc(u.nameZh) + "</span>" + (S.lang === "zh" ? "" : "<br>" + esc(u.nameRu)) + '<br><span class="small muted">中文名称以学校官网为准。</span>'],
        ["城市", esc(cityName(u)) + (D.cities[u.city] && D.cities[u.city].inGuide ? ' · <a href="cities.html">城市介绍</a>' : "")],
        ["大学类型", esc(u.type)],
        ["优势方向", esc(u.strengths.join(", ")) + '<br><span class="small muted">依据公开资料。大学的优势方向并不意味着对国际学生开放。</span>'],
        ["面向国际学生的专业方向", '<ul class="plain-list small">' + fields + "</ul>"],
        ["授课语言", esc(LANG.zh[u.teaching.zh]) + "; " + esc(LANG.en[u.teaching.en])],
        ["语言预科", esc(LANG.prep[u.prep])],
        ["语言要求", esc(c.langReq)],
        ["学费", esc(c.tuition)],
        ["住宿", esc(c.housing)],
        ["奖学金", esc(SCH(u).join("; ")) + '<br><span class="small muted">金额和资助范围在核实前不公布。详见<a href="fees.html#scholarships">奖学金</a>部分。</span>'],
        ["录取要求", esc(c.requirements)],
        ["申请时间", esc(c.intake)],
        ["招收国际学生的资格", esc(c.eligibility)],
        ["学历认证", esc(c.recognition)],
        ["清真饮食", esc(c.halal)]
      ];
      if (u.fields.medicine !== "none") rows.push(["医学", '<div class="note note--warning" style="margin:0">' + esc(c.medicine) + "<br>英语授课临床医学专业：" + esc(LANG.medEn[u.medEn]) + ".</div>"]);
      if (u.note) rows.push(["补充信息", esc(u.note)]);
      rows.push(["官方来源", '<a href="' + esc(u.site) + '">' + esc(u.site.replace(/^https?:\/\//, "")) + "</a>"]);
      var pic = u.photo && S.photo(u.photo)
        ? '<figure class="modal-photo">' + S.photoImg(u.photo, "(min-width: 48em) 680px, 92vw") + "<figcaption><small>" + S.photoCredit(u.photo) + "</small></figcaption></figure>"
        : "";
      var html = pic + '<p class="uni-meta">' + '<span class="badge badge--tier">' + esc(D.tierLabels[u.tier]) + "</span>" + S.statusBadge(u.verify.status) + "</p>" +
        '<dl class="dl-grid">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
        S.verifyLine(u.verify) +
        '<div class="btn-row" style="margin-top:16px">' + compareToggle(u) +
        '<a class="btn btn-secondary btn-small" href="contact.html">向顾问提问</a></div>';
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
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">详细信息</button>' + compareToggle(u) + "</div>" +
              (hasPic ? '<p class="credit">' + S.photoCredit(u.photo) + "</p>" : '<p class="credit">暂无该校园的自由许可图片。</p>') + "</article>";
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
      $("[data-wiz-label]", wiz).textContent = "步骤 " + n + " / " + total;
      prevBtn.disabled = n === 1;
      nextBtn.textContent = n === total ? "显示推荐名单" : "下一步";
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
        errEl.textContent = current === 1 ? "请选择预算选项——可以选“暂时不确定”。" : current === 2 ? "请选择授课语言。" : "请选择方向——可以选“还没决定”。";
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
      $("#match-results").innerHTML = '<p class="muted">回答上面的三个问题后，这里会显示推荐名单，并说明每个选项的理由。</p>';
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
          return { lvl: tier === "reach" ? "risk" : "check", score: tier === "reach" ? 0 : 1, text: "只有获得奖学金才能就读" + (tier === "reach" ? "，而且这所大学的奖学金竞争非常激烈" : "") + "。没有奖学金的话，需要备选方案。" };
        case "lt2000":
          return { lvl: "risk", score: 0, text: "每年 2,000 美元以下的预算，在没有奖学金的情况下很可能不够：除了学费，还需要住宿、保险和生活费。准确测算要等拿到官方费用之后。" };
        case "2000_5000":
          return level === 1
            ? { lvl: "check", score: 1, text: "这座城市生活成本不高，但预算可能比较紧张。是否可行，只能对照官方公布的学费和住宿费来核实。" }
            : { lvl: "risk", score: 0, text: "对于生活成本" + (level === 3 ? "较高" : "中等") + "的城市，没有奖学金的话，这样的预算很可能不够。需要准确测算。" };
        case "5000_10000":
          return level === 3
            ? { lvl: "check", score: 1, text: "在生活成本高的城市，预算可能会比较紧张。需要根据官方费用准确测算。" }
            : { lvl: "check", score: 2, text: "预算与这座城市的生活成本水平较为接近，但最终仍需对照官方公布的学费和住宿费核实。" };
        case "gt10000":
          return { lvl: "ok", score: 3, text: "预算可能足够；正在与官方费用核对。" };
        default:
          return { lvl: "check", score: 1, text: "预算尚未确定——请用费用页面上的计算器算一算。" };
      }
    }
    function evaluate(u, a) {
      var crit = [], score = 0, exclude = null;
      var fl = D.fieldLabels[a.field];
      // 1. Специальность
      if (a.field === "unsure") { crit.push({ lvl: "check", label: "专业方向", text: "尚未选择专业方向——可在咨询时比较这所大学的项目。" }); score += 1; }
      else {
        var lv = u.fields[a.field];
        if (lv === "none") exclude = "该校没有“" + fl + "”方向";
        else if (lv === "strong") { score += 3; crit.push({ lvl: "ok", label: "专业方向", text: "“" + fl + "”是该校的优势方向之一（据公开资料）。" }); }
        else if (lv === "available") { score += 2; crit.push({ lvl: "ok", label: "专业方向", text: "该校设有“" + fl + "”方向；面向外国留学生的项目正在核实。" }); }
        else { score += 1; crit.push({ lvl: "check", label: "专业方向", text: "“" + fl + "”方向是否有面向外国留学生的项目——正在核实。" }); }
      }
      // 2. Язык
      if (a.lang === "zh") { score += 2; crit.push({ lvl: "ok", label: "语言", text: "中文授课是外国留学生的主要学习形式。需要 HSK 证书，具体级别视项目而定，正在核实。" }); }
      else if (a.lang === "en") {
        if (u.teaching.en === "some") { score += 1; crit.push({ lvl: "check", label: "语言", text: "英语授课项目不多；今年哪些项目向外国留学生开放，正在核实。" }); }
        else { crit.push({ lvl: "risk", label: "语言", text: "尚未确认是否有英语授课项目。" }); }
      } else if (a.lang === "prep") {
        if (u.prep === "strong") { score += 3; crit.push({ lvl: "ok", label: "语言", text: "该校以面向外国留学生的语言教学见长。" }); }
        else { score += 1; crit.push({ lvl: "check", label: "语言", text: "设有中文语言课程；结业后能否升入本校专业学习，正在核实。" }); }
      }
      // 3. Медицина
      if (a.field === "medicine" && !exclude) {
        if (a.lang === "en") {
          if (u.medEn === "none") exclude = "没有英语授课的医学项目";
          else if (u.medEn === "reported") crit.push({ lvl: "check", label: "医学", text: "公开资料中提到有英语授课的临床医学项目；今年是否招生，正在对照中华人民共和国教育部公布的名单核实。" });
          else crit.push({ lvl: "risk", label: "医学", text: "暂无英语授课临床医学项目的信息——正在核实。" });
        } else crit.push({ lvl: "check", label: "医学", text: "请注意临床实习使用中文，并了解您所在国家的执业准入要求。" });
      }
      // 4. Бюджет
      var b = budgetEval(a.budget, costLevel(u), u.tier);
      score += b.score;
      crit.push({ lvl: b.lvl, label: "预算", text: b.text });
      // 5. Стипендия
      if (a.scholarship || a.budget === "scholarship") {
        crit.push({ lvl: u.tier === "reach" ? "risk" : "check", label: "奖学金", text: "可能的类型：" + SCH(u).join("; ") + ". " + (u.tier === "reach" ? "竞争非常激烈。" : "竞争激烈。") + "由评审委员会决定。" });
        if (u.tier !== "reach") score += 1;
      }
      return { u: u, crit: crit, score: score, exclude: exclude, budgetLvl: b.lvl };
    }

    var MARK = { ok: ["✓", "符合"], check: ["?", "需核实"], risk: ["!", "有风险"] };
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
        "预算：" + ($('input[name=budget][value="' + a.budget + '"]', wiz).getAttribute("data-label")),
        "语言：" + ($('input[name=lang][value="' + a.lang + '"]', wiz).getAttribute("data-label")) + (a.scholarship ? "，需要奖学金" : ""),
        "专业方向：" + ($('input[name=field][value="' + a.field + '"]', wiz).getAttribute("data-label"))
      ].join(S.lang === "zh" ? "；" : "; ");

      var html = '<h3 id="results-title" tabindex="-1">您的选校结果</h3><p class="muted">' + esc(summary) + (S.lang === "zh" ? "。" : ".") + "</p>" +
        '<div class="note note--info"><span class="note-title">如何理解结果</span>分组反映的是大学的竞争程度，而不是您被录取的概率。' +
        "我们不了解您的成绩、毕业年份、语言证书和国籍——因此<strong>每个选项都需要单独评估</strong>。标记：✓ 符合，? 需核实，! 有风险。</div>" +
        '<div class="toolbar no-print" role="group" aria-label="筛选结果">' +
        '<div class="field"><label for="f-city">城市</label><select id="f-city"><option value="all">全部城市</option>' +
        cities.map(function (c) { return '<option value="' + c + '"' + (filters.city === c ? " selected" : "") + ">" + esc(D.cities[c].nameRu) + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="f-sort">排序</label><select id="f-sort"><option value="score"' + (filters.sort === "score" ? " selected" : "") + '>匹配度高的在前</option><option value="name"' + (filters.sort === "name" ? " selected" : "") + ">按名称</option></select></div>" +
        '<label class="checkbox"><input type="checkbox" id="f-budget"' + (filters.hideBudgetRisk ? " checked" : "") + "> 隐藏有预算风险的选项</label>" +
        '<label class="checkbox"><input type="checkbox" id="f-prep"' + (filters.prepOnly ? " checked" : "") + "> 只显示以语言教学见长的大学</label></div>";

      if (!shown.length) {
        html += '<div class="note note--neutral">没有符合所选条件的选项。请取消上方的部分筛选条件。</div>';
      }
      ["reach", "core", "transition"].forEach(function (tier) {
        var list = shown.filter(function (r) { return r.u.tier === tier; });
        if (!list.length) return;
        html += '<div class="result-group"><h3>' + esc(D.tierLabels[tier]) + ' <span class="badge badge--soft">' + list.length + '</span></h3><p class="muted small">' + esc(D.tierHints[tier]) + '</p><div class="grid grid-2">' +
          list.map(function (r) {
            var u = r.u;
            return '<article class="uni-card"><h4>' + esc(u.nameRu) + "</h4>" + zhLine(u) +
              critList(r.crit) +
              '<p class="small" style="margin:0"><strong>评估还缺少：</strong>成绩和毕业年份、语言证书、国籍和年龄（用于奖学金）。</p>' +
              '<p class="small" style="margin:0"><strong>正在核实：</strong>该项目今年是否招生、学费和住宿费、语言要求。</p>' +
              '<div class="uni-meta">' + S.statusBadge(u.verify.status) + '<span class="badge badge--CLIENT_INPUT">需要单独评估</span></div>' +
              '<div class="btn-row"><button type="button" class="btn btn-secondary btn-small" data-uni-detail="' + u.id + '">详细信息</button>' + compareToggle(u) + "</div></article>";
          }).join("") + "</div></div>";
      });

      if (excluded.length) {
        html += '<details class="qa" style="margin-bottom:24px"><summary>未显示：' + excluded.length + " 所——查看原因</summary><div class=\"qa-body\"><ul>" +
          excluded.map(function (r) { return "<li><strong>" + esc(r.u.nameRu) + "</strong>: " + esc(r.exclude) + ".</li>"; }).join("") + "</ul></div></details>";
      }

      var weak = a.budget === "lt2000" || a.budget === "scholarship" || a.lang === "prep" || a.field === "unsure";
      if (weak) {
        html += '<div class="note"><span class="note-title">如果条件暂时不够</span>这并不意味着去中国的路被堵死了。有时用一年时间学语言、准备材料或争取奖学金更明智。<a href="process.html#not-ready">现在就可以做的事</a></div>';
      }
      html += '<div class="note note--neutral no-print"><span class="note-title">选校结果还不是评估</span>它没有考虑您的成绩、语言证书和时间安排。' +
        "问卷会收集这些信息——八个问题，大约两分钟。选校时填写的预算和专业方向会自动带入问卷。</div>" +
        '<div class="btn-row no-print"><a class="btn btn-primary" href="quiz.html">继续填写问卷</a>' +
        '<button type="button" class="btn btn-secondary" data-compare-open aria-disabled="true" disabled>比较所选（<span data-compare-count>0</span>）</button>' +
        '<button type="button" class="btn btn-quiet" data-print="#results">打印选校结果</button>' +
        '<button type="button" class="btn btn-quiet" id="change-answers">修改答案</button></div>';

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
