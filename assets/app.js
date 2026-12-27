/* 复习小程序主逻辑：筛选 / 答题 / 判分展示 / 进度保存 */
(function () {
  "use strict";

  var C = window.QuizCore;
  var TYPES = ["名词解释", "简答题", "填空题", "选择题", "多选题", "判断题", "计算题", "命名题", "填图题"];
  var SUBJECT_PRIORITY = ["水生生物学", "生物化学", "鱼类学", "有机化学"];
  var TYPE_CLASS = {
    "名词解释": "tag-term",
    "简答题": "tag-short",
    "填空题": "tag-fill",
    "选择题": "tag-choice",
    "多选题": "tag-multi",
    "判断题": "tag-judge",
    "计算题": "tag-calc",
    "命名题": "tag-naming",
    "填图题": "tag-diagram"
  };
  var STORAGE_KEY = "review-mini-v1-progress";

  // ---------- 数据准备 ----------
  var BANK = (Array.isArray(window.REVIEW_BANK) ? window.REVIEW_BANK : []).filter(function (q) {
    return q && typeof q === "object" && q.type && q.question;
  });
  // id 唯一化，避免进度冲突
  (function () {
    var used = {};
    BANK.forEach(function (q, i) {
      if (!q.id) q.id = "auto-" + (i + 1);
      q.id = String(q.id);
      if (used[q.id]) {
        var n = 2;
        while (used[q.id + "-" + n]) n++;
        q.id = q.id + "-" + n;
      }
      used[q.id] = true;
    });
  })();

  var state = {
    subject: "全部",
    type: "全部",
    shuffle: false,
    wrongOnly: false,
    list: [],
    index: 0,
    sessionCorrect: 0,
    sessionTotal: 0,
    roundDone: false,
    answered: false,
    mode: "practice",
    browseLimit: 30,
    browseSearch: "",
    browseExpand: false,
    browseFiltered: []
  };

  var progress = loadProgress();

  // ---------- 小工具 ----------
  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = String(text);
    return e;
  }

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (e) { return {}; }
  }

  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (e) { /* 忽略 */ }
  }

  function subjectOrder() {
    var seen = {};
    var list = [];
    SUBJECT_PRIORITY.forEach(function (s) { if (BANK.some(function (q) { return q.subject === s; })) { list.push(s); seen[s] = true; } });
    BANK.forEach(function (q) {
      var s = q.subject || "其他";
      if (!seen[s]) { seen[s] = true; list.push(s); }
    });
    return list;
  }

  function baseFiltered() {
    return BANK.filter(function (q) {
      if (state.subject !== "全部" && q.subject !== state.subject) return false;
      if (state.type !== "全部" && q.type !== state.type) return false;
      if (state.wrongOnly && !(progress[q.id] && progress[q.id].last === "wrong")) return false;
      return true;
    });
  }

  function ordered(list) {
    var subjRank = {};
    subjectOrder().forEach(function (s, i) { subjRank[s] = i; });
    var typeRank = {};
    TYPES.forEach(function (t, i) { typeRank[t] = i; });
    return list.slice().sort(function (a, b) {
      var sa = subjRank[a.subject] == null ? 99 : subjRank[a.subject];
      var sb = subjRank[b.subject] == null ? 99 : subjRank[b.subject];
      if (sa !== sb) return sa - sb;
      var ta = typeRank[a.type] == null ? 99 : typeRank[a.type];
      var tb = typeRank[b.type] == null ? 99 : typeRank[b.type];
      if (ta !== tb) return ta - tb;
      return String(a.id).localeCompare(String(b.id), "zh", { numeric: true });
    });
  }

  function shuffled(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function buildList() {
    var list = ordered(baseFiltered());
    return state.shuffle ? shuffled(list) : list;
  }

  function rebuild() {
    closeAnswerSheet();
    state.list = buildList();
    state.index = 0;
    state.sessionCorrect = 0;
    state.sessionTotal = 0;
    state.roundDone = false;
    state.answered = false;
    renderFilters();
    renderStats();
    renderMeta();
    renderProgress();
    if (state.mode === "browse") {
      state.browseLimit = 30;
      renderBrowse();
    } else {
      renderQuestion();
    }
  }

  // ---------- 渲染：筛选条 ----------
  function makeChip(label, count, active, onClick) {
    var b = el("button", "chip" + (active ? " active" : ""), null);
    b.type = "button";
    b.setAttribute("aria-pressed", active ? "true" : "false");
    b.appendChild(el("span", "chip-label", label));
    if (count != null) b.appendChild(el("span", "chip-count", String(count)));
    b.addEventListener("click", onClick);
    return b;
  }

  function renderFilters() {
    var sc = document.getElementById("subjectChips");
    var tc = document.getElementById("typeChips");
    if (!sc || !tc) return;
    sc.innerHTML = "";
    tc.innerHTML = "";

    var subjects = subjectOrder();
    var subjectCountAll = BANK.filter(function (q) {
      return (state.type === "全部" || q.type === state.type) &&
        (!state.wrongOnly || (progress[q.id] && progress[q.id].last === "wrong"));
    }).length;
    sc.appendChild(makeChip("全部", subjectCountAll, state.subject === "全部", function () {
      state.subject = "全部"; rebuild();
    }));
    subjects.forEach(function (s) {
      var count = BANK.filter(function (q) {
        return q.subject === s &&
          (state.type === "全部" || q.type === state.type) &&
          (!state.wrongOnly || (progress[q.id] && progress[q.id].last === "wrong"));
      }).length;
      sc.appendChild(makeChip(s, count, state.subject === s, function () {
        state.subject = s; rebuild();
      }));
    });

    var typeCountAll = BANK.filter(function (q) {
      return (state.subject === "全部" || q.subject === state.subject) &&
        (!state.wrongOnly || (progress[q.id] && progress[q.id].last === "wrong"));
    }).length;
    tc.appendChild(makeChip("全部", typeCountAll, state.type === "全部", function () {
      state.type = "全部"; rebuild();
    }));
    TYPES.forEach(function (t) {
      var count = BANK.filter(function (q) {
        return q.type === t &&
          (state.subject === "全部" || q.subject === state.subject) &&
          (!state.wrongOnly || (progress[q.id] && progress[q.id].last === "wrong"));
      }).length;
      var chip = makeChip(t, count, state.type === t, function () {
        state.type = t; rebuild();
      });
      chip.classList.add(TYPE_CLASS[t] || "tag-type");
      tc.appendChild(chip);
    });
  }

  // ---------- 渲染：统计 / 元信息 / 进度 ----------
  function totals() {
    var seen = 0, correct = 0, wrong = 0, wrongCount = 0;
    Object.keys(progress).forEach(function (id) {
      var p = progress[id];
      if (!p) return;
      if ((p.correct || 0) + (p.wrong || 0) > 0) seen++;
      correct += p.correct || 0;
      wrong += p.wrong || 0;
      if (p.last === "wrong") wrongCount++;
    });
    return { seen: seen, correct: correct, wrong: wrong, wrongCount: wrongCount };
  }

  function renderStats() {
    var box = document.getElementById("stats");
    if (!box) return;
    var t = totals();
    var attempts = t.correct + t.wrong;
    var rate = attempts ? Math.round((t.correct / attempts) * 100) + "%" : "—";
    box.innerHTML =
      '<span>已练 <b>' + t.seen + '</b> 题</span>' +
      '<span>正确率 <b>' + rate + '</b></span>' +
      '<span>错题 <b>' + t.wrongCount + '</b></span>' +
      '<span>题库 <b>' + BANK.length + '</b> 题</span>';
  }

  function renderMeta() {
    var box = document.getElementById("metaLine");
    if (!box) return;
    var parts = [];
    if (state.subject !== "全部") parts.push(state.subject);
    if (state.type !== "全部") parts.push(state.type);
    if (state.wrongOnly) parts.push("仅错题");
    var prefix = parts.length ? parts.join(" · ") + " ｜ " : "";
    if (state.roundDone) {
      box.textContent = prefix + "本轮完成 · 已答 " + answeredCount() + " / " + state.list.length + " 题";
    } else if (!state.list.length) {
      box.textContent = prefix + "无匹配题目";
    } else {
      box.textContent = prefix + "第 " + (state.index + 1) + " / " + state.list.length + " 题 · 已答 " + answeredCount() + " 题";
    }
  }

  function renderProgress() {
    var bar = document.getElementById("progressFill");
    if (!bar) return;
    var total = state.list.length;
    var pct = total ? Math.round(((state.index + (state.answered ? 1 : 0)) / total) * 100) : 0;
    if (state.roundDone) pct = 100;
    bar.style.width = pct + "%";
  }

  // ---------- 答题卡 / 上一题 / 重做 ----------
  function answeredCount() {
    var n = 0;
    state.list.forEach(function (q) {
      var p = progress[q.id];
      if (p && p.last) n++;
    });
    return n;
  }

  function scrollToCard() {
    var card = document.getElementById("quizCard");
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function gotoQuestion(index) {
    if (index < 0 || index >= state.list.length) return;
    state.index = index;
    state.roundDone = false;
    state.answered = false;
    renderMeta();
    renderProgress();
    renderQuestion();
    if (window.scrollTo) window.scrollTo(0, 0);
  }

  function goPrevious() {
    if (state.index <= 0) return;
    state.index--;
    state.roundDone = false;
    state.answered = false;
    renderMeta();
    renderProgress();
    renderQuestion();
    scrollToCard();
  }

  function retryCurrent() {
    if (!state.answered) return;
    var q = state.list[state.index];
    if (q) {
      var p = progress[q.id];
      if (p && p.last) {
        state.sessionTotal = Math.max(0, state.sessionTotal - 1);
        if (p.last === "correct") state.sessionCorrect = Math.max(0, state.sessionCorrect - 1);
      }
    }
    state.answered = false;
    state.roundDone = false;
    renderMeta();
    renderProgress();
    renderQuestion();
    scrollToCard();
  }

  function closeAnswerSheet() {
    var overlay = document.getElementById("answerSheet");
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove("sheet-open");
  }

  function openAnswerSheet() {
    var overlay = document.getElementById("answerSheet");
    var grid = document.getElementById("sheetGrid");
    var meta = document.getElementById("sheetMeta");
    if (!overlay || !grid) return;
    grid.innerHTML = "";
    var total = state.list.length;
    if (meta) {
      meta.textContent = "共 " + total + " 题 · 已答 " + answeredCount() + " 题 · 当前第 " +
        (total ? state.index + 1 : 0) + " 题";
    }
    if (!total) {
      grid.appendChild(el("p", "sheet-empty", "当前筛选下没有题目。"));
    }
    state.list.forEach(function (q, i) {
      var p = progress[q.id];
      var b = el("button", "sheet-cell", String(i + 1));
      b.type = "button";
      if (p && p.last === "correct") b.classList.add("ok");
      else if (p && p.last === "wrong") b.classList.add("bad");
      else b.classList.add("blank");
      if (i === state.index) {
        b.classList.add("current");
        b.setAttribute("aria-current", "true");
      }
      b.title = (q.type ? q.type + "：" : "") + String(q.question || "").slice(0, 100);
      b.setAttribute("aria-label", "第" + (i + 1) + "题，" +
        (p && p.last === "correct" ? "上次答对" : p && p.last === "wrong" ? "上次答错" : "未作答"));
      b.addEventListener("click", function () {
        closeAnswerSheet();
        gotoQuestion(i);
      });
      grid.appendChild(b);
    });
    overlay.hidden = false;
    document.body.classList.add("sheet-open");
    var current = grid.querySelector(".current");
    if (current) setTimeout(function () { current.scrollIntoView({ block: "center" }); }, 50);
    var close = document.getElementById("sheetClose");
    if (close) close.focus();
  }

  // ---------- 全部题目 ----------
  function searchText(q) {
    var parts = [q.question, q.answer, q.explanation, q.explanationZh, q.chapter, q.type, q.subject];
    if (q.options) parts = parts.concat(q.options);
    if (q.accept) parts = parts.concat(q.accept);
    (q.keywords || []).forEach(function (k) { parts = parts.concat(Array.isArray(k) ? k : [k]); });
    (q.blanks || []).forEach(function (b) { parts = parts.concat(Array.isArray(b) ? b : [b]); });
    if (q.unit) parts.push(q.unit);
    return C.normalize(parts.filter(function (x) { return x != null; }).join(" "));
  }

  function addBrowseBlock(box, label, text) {
    if (text == null || String(text).trim() === "") return;
    var block = el("div", "answer-block");
    block.appendChild(el("span", "block-label", label));
    block.appendChild(el("p", "block-text", text));
    box.appendChild(block);
  }

  function appendBrowseAnswer(box, q) {
    if (q.type === "选择题" || q.type === "判断题") {
      var idx = q.correct;
      addBrowseBlock(box, "正确答案", (idx >= 0 ? String.fromCharCode(65 + idx) + ". " : "") + ((q.options && q.options[idx]) || ""));
    } else if (q.type === "多选题") {
      var idxs = Array.isArray(q.correct) ? q.correct : [];
      addBrowseBlock(box, "正确答案", idxs.map(function (i) {
        return String.fromCharCode(65 + i) + ". " + ((q.options && q.options[i]) || "");
      }).join("；"));
    } else if (q.type === "填空题") {
      addBrowseBlock(box, "参考答案", q.answer || "");
      if (q.blanks && q.blanks.length) {
        addBrowseBlock(box, "各空可接受答案", q.blanks.map(function (b, i) {
          return "第" + (i + 1) + "空：" + (Array.isArray(b) ? b.join(" / ") : b);
        }).join("\n"));
      }
    } else if (q.type === "计算题") {
      var ans = String(q.answer == null ? "" : q.answer);
      if (q.unit) ans += " " + q.unit;
      addBrowseBlock(box, "正确答案", ans);
    } else if (q.type === "命名题") {
      addBrowseBlock(box, "正确答案", q.answer || "");
      if (q.accept && q.accept.length) addBrowseBlock(box, "其他可接受写法", q.accept.join(" / "));
    } else {
      addBrowseBlock(box, "参考答案", q.answer || "");
    }
    if (q.type === "名词解释" || q.type === "简答题") {
      if (q.keywords && q.keywords.length) {
        var kwBox = el("div", "browse-keywords");
        kwBox.appendChild(el("span", "block-label", "关键词"));
        q.keywords.forEach(function (k) {
          kwBox.appendChild(el("span", "kw", Array.isArray(k) ? k.join(" / ") : String(k)));
        });
        box.appendChild(kwBox);
      }
    }
    if (q.explanation) addBrowseBlock(box, "解析", q.explanation);
    if (q.explanationZh) addBrowseBlock(box, "中文解析", q.explanationZh);
  }

  function browseItem(q, displayIndex) {
    var item = el("article", "browse-item panel");
    var head = el("div", "browse-item-head");
    head.appendChild(el("span", "browse-index", "#" + displayIndex));
    head.appendChild(el("span", "tag " + (TYPE_CLASS[q.type] || "tag-type"), q.type || ""));
    if (q.subject) head.appendChild(el("span", "tag tag-subject", q.subject));
    if (q.chapter) head.appendChild(el("span", "tag tag-chapter", q.chapter));
    item.appendChild(head);
    if (q.image) {
      var img = el("img", "browse-image");
      img.src = q.image;
      img.alt = "题目图片";
      img.loading = "lazy";
      item.appendChild(img);
    }
    item.appendChild(el("div", "browse-question", q.question || ""));
    if (q.options && (q.type === "选择题" || q.type === "多选题" || q.type === "判断题")) {
      var optionBox = el("div", "browse-options");
      q.options.forEach(function (opt, i) {
        var row = el("div", "browse-option");
        row.appendChild(el("span", "option-key", String.fromCharCode(65 + i)));
        row.appendChild(el("span", "option-text", opt));
        optionBox.appendChild(row);
      });
      item.appendChild(optionBox);
    }
    var details = el("details", "browse-details");
    if (state.browseExpand) details.open = true;
    details.appendChild(el("summary", null, "查看答案与解析"));
    var answerBox = el("div", "browse-answer");
    appendBrowseAnswer(answerBox, q);
    details.appendChild(answerBox);
    item.appendChild(details);
    return item;
  }

  function appendBrowseChunk(start, end) {
    var listEl = document.getElementById("browseList");
    if (!listEl) return;
    for (var i = start; i < end; i++) {
      listEl.appendChild(browseItem(state.browseFiltered[i], i + 1));
    }
  }

  function updateBrowseFooter() {
    var meta = document.getElementById("browseMeta");
    var more = document.getElementById("browseMore");
    if (!meta) return;
    var listEl = document.getElementById("browseList");
    var shown = listEl ? listEl.querySelectorAll(".browse-item").length : 0;
    var total = state.browseFiltered.length;
    var parts = [];
    if (state.subject !== "全部") parts.push(state.subject);
    if (state.type !== "全部") parts.push(state.type);
    if (state.wrongOnly) parts.push("仅错题");
    if (state.browseSearch.trim()) parts.push("搜索：" + state.browseSearch.trim());
    meta.textContent = (parts.length ? parts.join(" · ") + " ｜ " : "") + "共 " + total + " 题 · 已显示 " + shown;
    if (more) {
      more.hidden = shown >= total;
      more.textContent = "加载更多（还有 " + (total - shown) + " 题）";
    }
  }

  function renderBrowse() {
    var listEl = document.getElementById("browseList");
    if (!listEl) return;
    var query = C.normalize(state.browseSearch || "");
    var filtered = state.list.slice();
    if (query) filtered = filtered.filter(function (q) { return searchText(q).indexOf(query) !== -1; });
    state.browseFiltered = filtered;
    listEl.innerHTML = "";
    if (!filtered.length) {
      listEl.appendChild(el("div", "browse-empty", "没有符合条件的题目。试试清空搜索或切换筛选。"));
    } else {
      appendBrowseChunk(0, Math.min(state.browseLimit, filtered.length));
    }
    updateBrowseFooter();
  }

  function setMode(mode) {
    closeAnswerSheet();
    state.mode = mode;
    var isBrowse = mode === "browse";
    var browseView = document.getElementById("browseView");
    var quiz = document.getElementById("quizCard");
    var progressEl = document.querySelector(".progress");
    var meta = document.getElementById("metaLine");
    if (browseView) browseView.hidden = !isBrowse;
    if (quiz) quiz.hidden = isBrowse;
    if (progressEl) progressEl.hidden = isBrowse;
    if (meta) meta.hidden = isBrowse;
    var pt = document.getElementById("practiceTab");
    var bt = document.getElementById("browseTab");
    if (pt) { pt.classList.toggle("active", !isBrowse); pt.setAttribute("aria-selected", String(!isBrowse)); }
    if (bt) { bt.classList.toggle("active", isBrowse); bt.setAttribute("aria-selected", String(isBrowse)); }
    if (isBrowse) renderBrowse(); else renderQuestion();
    if (window.scrollTo) window.scrollTo(0, 0);
  }

  // ---------- 渲染：题目 ----------
  function renderQuestion() {
    var card = document.getElementById("quizCard");
    if (!card) return;
    card.innerHTML = "";
    state.answered = false;

    if (state.roundDone) { renderDone(card); return; }
    if (!state.list.length) { renderEmpty(card); return; }
    var q = state.list[state.index];
    if (!q) { renderDone(card); return; }

    var head = el("div", "q-head");
    var tags = el("div", "q-tags");
    tags.appendChild(el("span", "tag tag-subject", q.subject || ""));
    tags.appendChild(el("span", "tag " + (TYPE_CLASS[q.type] || "tag-type"), q.type || ""));
    if (q.chapter) tags.appendChild(el("span", "tag tag-chapter", q.chapter));
    head.appendChild(tags);
    var headRight = el("div", "q-head-right");
    headRight.appendChild(el("span", "q-count", "第 " + (state.index + 1) + " / " + state.list.length + " 题"));
    var sheetTop = el("button", "link-btn", "答题卡");
    sheetTop.type = "button";
    sheetTop.addEventListener("click", openAnswerSheet);
    headRight.appendChild(sheetTop);
    head.appendChild(headRight);
    card.appendChild(head);

    var body = el("div", "q-body");
    var answerRow = el("div", "q-answers");
    if (q.image) {
      var img = el("img", "q-image");
      img.src = q.image;
      img.alt = "题目图片";
      img.loading = "lazy";
      body.appendChild(img);
    }
    var blankInputs = [];

    if (q.type === "填空题") {
      var parts = String(q.question || "").split(/_{3,}/);
      var blanks = Array.isArray(q.blanks) ? q.blanks : [];
      var inline = parts.length - 1 === blanks.length && blanks.length > 0;
      var holder = el("div", "q-text q-fill");
      if (inline) {
        parts.forEach(function (p, i) {
          if (p) holder.appendChild(el("span", null, p));
          if (i < parts.length - 1) {
            var inp = el("input", "blank-input");
            inp.type = "text";
            inp.autocomplete = "off";
            inp.setAttribute("aria-label", "第 " + (i + 1) + " 空");
            holder.appendChild(inp);
            blankInputs.push(inp);
          }
        });
      } else {
        holder.textContent = q.question || "";
        var list = el("div", "blank-list");
        blanks.forEach(function (_, i) {
          var row = el("div", "blank-row");
          row.appendChild(el("span", "blank-label", "第 " + (i + 1) + " 空"));
          var inp2 = el("input", "blank-input blank-block");
          inp2.type = "text";
          inp2.autocomplete = "off";
          row.appendChild(inp2);
          list.appendChild(row);
          blankInputs.push(inp2);
        });
        body.appendChild(holder);
        body.appendChild(list);
        holder = null;
      }
      if (holder) body.appendChild(holder);
    } else {
      var textEl = el("h2", "q-text");
      textEl.textContent = q.question || "";
      body.appendChild(textEl);
    }

    if (q.type === "选择题" || q.type === "判断题" || q.type === "多选题") {
      var opts = el("div", "options");
      (Array.isArray(q.options) ? q.options : []).forEach(function (opt, i) {
        var lab = el("label", "option");
        var input = document.createElement("input");
        input.type = q.type === "多选题" ? "checkbox" : "radio";
        input.name = q.type === "多选题" ? "multi" : "choice";
        input.value = String(i);
        input.addEventListener("change", function () {
          if (q.type === "多选题") {
            lab.classList.toggle("selected", input.checked);
          } else {
            Array.prototype.forEach.call(opts.querySelectorAll(".option"), function (o) { o.classList.remove("selected"); });
            lab.classList.add("selected");
          }
        });
        lab.appendChild(input);
        lab.appendChild(el("span", "option-key", String.fromCharCode(65 + i)));
        lab.appendChild(el("span", "option-text", opt));
        opts.appendChild(lab);
      });
      body.appendChild(opts);
    } else if (q.type === "名词解释" || q.type === "简答题" || q.type === "填图题") {
      var ta = el("textarea", "answer-input textarea");
      ta.rows = 5;
      ta.setAttribute("aria-label", "答案");
      ta.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !state.answered) submitAnswer();
      });
      answerRow.appendChild(ta);
    } else if (q.type === "计算题") {
      var row = el("div", "calc-row");
      var calc = el("input", "answer-input input");
      calc.type = "text";
      calc.setAttribute("aria-label", "答案");
      calc.autocomplete = "off";
      calc.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !state.answered) { e.preventDefault(); submitAnswer(); }
      });
      row.appendChild(calc);
      if (q.unit) row.appendChild(el("span", "unit", q.unit));
      answerRow.appendChild(row);
    } else if (q.type === "命名题") {
      var namingRow = el("div", "calc-row");
      var naming = el("input", "answer-input input");
      naming.type = "text";
      naming.setAttribute("aria-label", "命名答案");
      naming.autocomplete = "off";
      naming.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !state.answered) { e.preventDefault(); submitAnswer(); }
      });
      namingRow.appendChild(naming);
      answerRow.appendChild(namingRow);
    }

    body.appendChild(answerRow);
    card.appendChild(body);

    var actions = el("div", "q-actions");
    var hint = el("span", "action-hint");
    hint.id = "actionHint";
    var prev = el("button", "btn btn-ghost", "← 上一题");
    prev.type = "button";
    prev.id = "prevBtn";
    prev.disabled = state.index <= 0;
    prev.addEventListener("click", goPrevious);
    var sheetBtn = el("button", "btn btn-ghost", "答题卡");
    sheetBtn.type = "button";
    sheetBtn.addEventListener("click", openAnswerSheet);
    var skip = el("button", "btn btn-ghost", "跳过");
    skip.type = "button";
    skip.id = "skipBtn";
    skip.addEventListener("click", function () { if (!state.answered) advance(); });
    var submit = el("button", "btn btn-start", "提交答案");
    submit.type = "button";
    submit.id = "submitBtn";
    submit.addEventListener("click", submitAnswer);
    actions.appendChild(hint);
    actions.appendChild(prev);
    actions.appendChild(sheetBtn);
    actions.appendChild(skip);
    actions.appendChild(submit);
    card.appendChild(actions);

    card.appendChild(el("div", "result-area")).id = "resultArea";
  }

  function collectResponse(q) {
    if (q.type === "多选题") {
      var boxes = Array.prototype.slice.call(document.querySelectorAll('#quizCard input[name="multi"]:checked'));
      if (!boxes.length) return null;
      return boxes.map(function (b) { return parseInt(b.value, 10); });
    }
    if (q.type === "选择题" || q.type === "判断题") {
      var checked = document.querySelector('#quizCard input[name="choice"]:checked');
      return checked ? parseInt(checked.value, 10) : null;
    }
    if (q.type === "填空题") {
      var inputs = Array.prototype.slice.call(document.querySelectorAll("#quizCard .blank-input"));
      if (!inputs.length) return null;
      var values = inputs.map(function (i) { return i.value; });
      if (values.every(function (v) { return String(v).trim() === ""; })) return null;
      return values;
    }
    var ta = document.querySelector("#quizCard .q-answers textarea, #quizCard .q-answers input.answer-input");
    if (!ta) return null;
    return ta.value;
  }

  function setHint(text) {
    var h = document.getElementById("actionHint");
    if (h) h.textContent = text || "";
  }

  function submitAnswer() {
    if (state.answered) return;
    var q = state.list[state.index];
    if (!q) return;
    var response = collectResponse(q);
    if (response === null || (q.type !== "填空题" && q.type !== "选择题" && String(response).trim() === "")) {
      setHint("请先作答再提交。");
      return;
    }
    state.answered = true;
    var result = C.evaluate(q, response);
    record(q, result.correct);
    state.sessionTotal++;
    if (result.correct) state.sessionCorrect++;
    renderStats();
    renderMeta();
    renderProgress();
    showResult(q, result, response);
  }

  function record(q, ok) {
    var p = progress[q.id] || { correct: 0, wrong: 0, last: "" };
    if (ok) p.correct = (p.correct || 0) + 1; else p.wrong = (p.wrong || 0) + 1;
    p.last = ok ? "correct" : "wrong";
    progress[q.id] = p;
    saveProgress();
  }

  // ---------- 渲染：判分结果 ----------
  function showResult(q, result, response) {
    var area = document.getElementById("resultArea");
    if (!area) return;
    area.innerHTML = "";

    // 禁用输入与提交
    Array.prototype.forEach.call(document.querySelectorAll("#quizCard input, #quizCard textarea"), function (i) { i.disabled = true; });
    var submit = document.getElementById("submitBtn");
    if (submit) { submit.disabled = true; submit.textContent = "已提交"; }
    var skip = document.getElementById("skipBtn");
    if (skip) skip.disabled = true;
    var hint = document.getElementById("actionHint");
    if (hint) hint.textContent = "";

    var box = el("div", "result " + (result.correct ? "correct" : "incorrect"));
    var rhead = el("div", "result-head");
    rhead.appendChild(el("span", "verdict", result.correct ? "✓ 回答正确" : "✗ 回答错误"));
    var scoreText = "";
    if (result.mode === "keywords") scoreText = "关键词 " + result.matched + " / " + result.total;
    else if (result.mode === "blanks") scoreText = "填空 " + result.matched + " / " + result.total;
    if (scoreText) rhead.appendChild(el("span", "score", scoreText));
    box.appendChild(rhead);

    if (result.mode === "keywords") {
      var chips = el("div", "keyword-chips");
      result.details.forEach(function (d) {
        var label = Array.isArray(d.keyword) ? d.keyword.join(" / ") : String(d.keyword);
        var chip = el("span", "kw " + (d.hit ? "kw-ok" : "kw-miss"), (d.hit ? "✓ " : "✗ ") + label);
        chips.appendChild(chip);
      });
      box.appendChild(chips);
      box.appendChild(el("p", "result-note", "按关键词判分：答出全部关键词才算正确。"));
      if (q.answer) {
        var ab = el("div", "answer-block");
        ab.appendChild(el("span", "block-label", "参考答案"));
        ab.appendChild(el("p", "block-text", q.answer));
        box.appendChild(ab);
      }
    } else if (result.mode === "blanks") {
      var rows = el("div", "blank-results");
      result.details.forEach(function (d, i) {
        var row = el("div", "blank-result " + (d.hit ? "ok" : "miss"));
        row.appendChild(el("span", "blank-label", "第 " + (i + 1) + " 空"));
        row.appendChild(el("span", "blank-user", "你的答案：" + (String(d.user).trim() || "（空）")));
        row.appendChild(el("span", "blank-expected", "正确答案：" + d.expected.join(" / ")));
        rows.appendChild(row);
      });
      box.appendChild(rows);
    } else if (result.mode === "choice") {
      var correctIdx = result.correctIndex;
      var options = Array.isArray(q.options) ? q.options : [];
      Array.prototype.forEach.call(document.querySelectorAll("#quizCard .option"), function (lab, i) {
        if (i === correctIdx) lab.classList.add("correct");
        if (i === result.chosen && i !== correctIdx) lab.classList.add("wrong");
      });
      var cb = el("div", "answer-block");
      cb.appendChild(el("span", "block-label", "正确答案"));
      cb.appendChild(el("p", "block-text", (correctIdx >= 0 ? String.fromCharCode(65 + correctIdx) + ". " : "") + (options[correctIdx] || "")));
      box.appendChild(cb);
    } else if (result.mode === "multi") {
      var correctMany = Array.isArray(result.correctIndices) ? result.correctIndices : [];
      var multiOptions = Array.isArray(q.options) ? q.options : [];
      var chosenMany = Array.isArray(result.chosen) ? result.chosen : [];
      Array.prototype.forEach.call(document.querySelectorAll("#quizCard .option"), function (lab, i) {
        if (correctMany.indexOf(i) !== -1) lab.classList.add("correct");
        if (chosenMany.indexOf(i) !== -1 && correctMany.indexOf(i) === -1) lab.classList.add("wrong");
      });
      var mb = el("div", "answer-block");
      mb.appendChild(el("span", "block-label", "正确答案"));
      var multiText = correctMany.map(function (i) {
        return (i >= 0 ? String.fromCharCode(65 + i) + ". " : "") + (multiOptions[i] || "");
      }).join("；");
      mb.appendChild(el("p", "block-text", multiText));
      box.appendChild(mb);
    } else if (result.mode === "numeric" || result.mode === "text") {
      var calcBlock = el("div", "answer-block");
      calcBlock.appendChild(el("span", "block-label", "正确答案"));
      var ans = String(q.answer == null ? "" : q.answer);
      if (q.unit) ans += " " + q.unit;
      calcBlock.appendChild(el("p", "block-text", ans));
      box.appendChild(calcBlock);
      if (result.mode === "numeric" && result.gotNumber === null) {
        box.appendChild(el("p", "result-note", "未能从你的回答中识别出数值。"));
      } else if (result.mode === "numeric") {
        box.appendChild(el("p", "result-note", "允许误差 ±" + Number(result.tolerance).toPrecision(3) + (q.unit ? " " + q.unit : "") + "。"));
      }
    }

    if (q.explanation) {
      var exp = el("div", "explanation");
      exp.appendChild(el("span", "block-label", "解析"));
      exp.appendChild(el("p", "block-text", q.explanation));
      box.appendChild(exp);
    }
    if (q.explanationZh) {
      var expZh = el("div", "explanation explanation-zh");
      expZh.appendChild(el("span", "block-label", "中文解析"));
      expZh.appendChild(el("p", "block-text", q.explanationZh));
      box.appendChild(expZh);
    }

    box.appendChild(el("p", "result-note", "本题已计入练习进度。"));
    var resultActions = el("div", "result-actions");
    var redoBtn = el("button", "btn btn-ghost", "重做本题");
    redoBtn.type = "button";
    redoBtn.id = "redoBtn";
    redoBtn.addEventListener("click", retryCurrent);
    resultActions.appendChild(redoBtn);
    var resultSheet = el("button", "btn btn-ghost", "答题卡");
    resultSheet.type = "button";
    resultSheet.addEventListener("click", openAnswerSheet);
    resultActions.appendChild(resultSheet);
    var nextBtn = el("button", "btn btn-start", "下一题 →");
    nextBtn.type = "button";
    nextBtn.addEventListener("click", advance);
    resultActions.appendChild(nextBtn);
    box.appendChild(resultActions);
    area.appendChild(box);
    area.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function advance() {
    state.answered = false;
    if (state.index + 1 >= state.list.length) {
      state.roundDone = true;
    } else {
      state.index++;
    }
    renderMeta();
    renderProgress();
    renderQuestion();
  }

  // ---------- 渲染：空态 / 完成 ----------
  function renderEmpty(card) {
    card.appendChild(el("div", "empty-title", "当前筛选下没有题目"));
    card.appendChild(el("p", "empty-text", "可以换一个科目/题型，或关闭“只练错题”。"));
    var btn = el("button", "btn btn-start", "清除筛选");
    btn.type = "button";
    btn.addEventListener("click", function () {
      state.subject = "全部";
      state.type = "全部";
      state.wrongOnly = false;
      var wt = document.getElementById("wrongOnlyToggle");
      if (wt) wt.checked = false;
      rebuild();
    });
    card.appendChild(btn);
  }

  function renderDone(card) {
    card.appendChild(el("div", "empty-title", "本轮完成"));
    var summary = el("p", "empty-text", "本轮共 " + state.sessionTotal + " 题，答对 " + state.sessionCorrect + " 题" +
      (state.sessionTotal ? "（" + Math.round((state.sessionCorrect / state.sessionTotal) * 100) + "%）" : "") + "。");
    card.appendChild(summary);
    var row = el("div", "done-actions");

    var again = el("button", "btn btn-start", "重新开始本轮");
    again.type = "button";
    again.addEventListener("click", function () {
      state.roundDone = false;
      state.index = 0;
      state.sessionCorrect = 0;
      state.sessionTotal = 0;
      state.answered = false;
      if (state.shuffle) state.list = shuffled(state.list);
      renderMeta();
      renderProgress();
      renderQuestion();
    });
    row.appendChild(again);

    var t = totals();
    if (t.wrongCount > 0) {
      var wrong = el("button", "btn btn-ghost", "只练错题（" + t.wrongCount + "）");
      wrong.type = "button";
      wrong.addEventListener("click", function () {
        state.wrongOnly = true;
        var wt = document.getElementById("wrongOnlyToggle");
        if (wt) wt.checked = true;
        rebuild();
      });
      row.appendChild(wrong);
    }
    var sheetBtn = el("button", "btn btn-ghost", "查看答题卡");
    sheetBtn.type = "button";
    sheetBtn.addEventListener("click", openAnswerSheet);
    row.appendChild(sheetBtn);
    card.appendChild(row);
  }

  // ---------- 启动 ----------
  function init() {
    var shuffleToggle = document.getElementById("shuffleToggle");
    var wrongToggle = document.getElementById("wrongOnlyToggle");
    var resetBtn = document.getElementById("resetBtn");
    var practiceTab = document.getElementById("practiceTab");
    var browseTab = document.getElementById("browseTab");
    var searchInput = document.getElementById("browseSearch");
    var expandToggle = document.getElementById("browseExpand");
    var moreBtn = document.getElementById("browseMore");
    if (practiceTab) practiceTab.addEventListener("click", function () { setMode("practice"); });
    if (browseTab) browseTab.addEventListener("click", function () { setMode("browse"); });
    if (searchInput) {
      var searchTimer = null;
      searchInput.addEventListener("input", function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          state.browseSearch = searchInput.value;
          state.browseLimit = 30;
          renderBrowse();
        }, 120);
      });
    }
    if (expandToggle) {
      expandToggle.checked = state.browseExpand;
      expandToggle.addEventListener("change", function () {
        state.browseExpand = expandToggle.checked;
        Array.prototype.forEach.call(document.querySelectorAll("#browseList details"), function (d) {
          d.open = state.browseExpand;
        });
      });
    }
    if (moreBtn) {
      moreBtn.addEventListener("click", function () {
        if (!state.browseFiltered.length) return;
        var listEl = document.getElementById("browseList");
        var start = listEl ? listEl.querySelectorAll(".browse-item").length : 0;
        var end = Math.min(start + 30, state.browseFiltered.length);
        appendBrowseChunk(start, end);
        updateBrowseFooter();
      });
    }
    if (shuffleToggle) {
      shuffleToggle.checked = state.shuffle;
      shuffleToggle.addEventListener("change", function () { state.shuffle = shuffleToggle.checked; rebuild(); });
    }
    if (wrongToggle) {
      wrongToggle.checked = state.wrongOnly;
      wrongToggle.addEventListener("change", function () { state.wrongOnly = wrongToggle.checked; rebuild(); });
    }
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (!window.confirm("确定要清空所有练习进度和错题标记吗？")) return;
        progress = {};
        saveProgress();
        rebuild();
      });
    }
    var sheetClose = document.getElementById("sheetClose");
    var sheetOverlay = document.getElementById("answerSheet");
    if (sheetClose) sheetClose.addEventListener("click", closeAnswerSheet);
    if (sheetOverlay) {
      sheetOverlay.addEventListener("click", function (e) {
        if (e.target === sheetOverlay) closeAnswerSheet();
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeAnswerSheet();
    });
    rebuild();
    // 2026-12-24 清理：仅测试用的 #all / #browse 深链入口已删除，改由顶部“全部题目”标签切换。
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
