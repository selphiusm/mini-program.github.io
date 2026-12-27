/* 判分核心：纯函数，方便单元测试。浏览器挂载 window.QuizCore，Node 下可 require。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.QuizCore = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  /** 归一化：全角转半角、小写、去空白与常见标点。用于关键词/填空/计算文本比对。 */
  function normalize(value) {
    var s = String(value == null ? "" : value);
    try { s = s.normalize("NFKC"); } catch (e) { /* 忽略 */ }
    s = s.toLowerCase();
    s = s.replace(/[\s\u3000]+/g, "");
    s = s.replace(/[，。、；：！？,.;:!?()（）【】\[\]{}<>《》「」『』“”"'‘’`·…—－\-_/\\|~～=＝+＋%％]/g, "");
    return s;
  }

  /** 把关键词/答案统一成候选数组。 */
  function alternatives(k) {
    var list = Array.isArray(k) ? k : [k];
    return list.map(function (x) { return String(x == null ? "" : x); })
      .filter(function (x) { return x.trim() !== ""; });
  }

  /** 关键词判分：所有关键词都命中才正确；每个关键词可为字符串或同义表达数组。 */
  function checkKeywords(answer, keywords) {
    var norm = normalize(answer);
    var list = Array.isArray(keywords) ? keywords : [];
    var details = list.map(function (k) {
      var alts = alternatives(k);
      var hit = alts.some(function (a) {
        var na = normalize(a);
        return na !== "" && norm.indexOf(na) !== -1;
      });
      return { keyword: k, alternatives: alts, hit: hit };
    });
    var matched = details.filter(function (d) { return d.hit; }).length;
    return {
      mode: "keywords",
      correct: details.length > 0 && matched === details.length,
      matched: matched,
      total: details.length,
      details: details
    };
  }

  /** 填空判分：逐空判定，任一可接受答案等价即可。 */
  function checkBlanks(answers, blanks) {
    var blanksArr = Array.isArray(blanks) ? blanks : [];
    var userArr = Array.isArray(answers) ? answers : [];
    var details = blanksArr.map(function (b, i) {
      var alts = alternatives(b);
      var user = String(userArr[i] == null ? "" : userArr[i]);
      var nu = normalize(user);
      var hit = nu !== "" && alts.some(function (a) {
        var na = normalize(a);
        return na !== "" && (nu === na || nu.indexOf(na) !== -1);
      });
      return { user: user, expected: alts, hit: hit };
    });
    var matched = details.filter(function (d) { return d.hit; }).length;
    return {
      mode: "blanks",
      correct: details.length > 0 && matched === details.length,
      matched: matched,
      total: details.length,
      details: details
    };
  }

  /** 从文本里取第一个数值（兼容全角、千分位、负号）。 */
  function parseNumber(value) {
    var s = String(value == null ? "" : value);
    try { s = s.normalize("NFKC"); } catch (e) { /* 忽略 */ }
    s = s.replace(/[，,]/g, "").replace(/[−–—]/g, "-");
    var m = s.match(/[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/);
    if (!m) return null;
    var n = Number(m[0]);
    return isFinite(n) ? n : null;
  }

  /** 计算题判分：数值答案按容差比较；非数值答案按归一化文本比较。 */
  function checkCalculation(input, q) {
    var answerText = String(q && q.answer != null ? q.answer : "");
    var userText = String(input == null ? "" : input);
    var trimmed = answerText.trim();
    var isNumeric = trimmed !== "" && isFinite(Number(trimmed));
    if (isNumeric) {
      var expected = Number(trimmed);
      var got = parseNumber(userText);
      var tol = q && typeof q.tolerance === "number" ? q.tolerance : 0.01;
      var allowed = Math.max(Math.abs(tol), Math.abs(expected) * 1e-3);
      var ok = got !== null && Math.abs(got - expected) <= allowed + 1e-9;
      return {
        mode: "numeric",
        correct: ok,
        expectedNumber: expected,
        gotNumber: got,
        tolerance: allowed,
        details: []
      };
    }
    var nu = normalize(userText), na = normalize(answerText);
    var hit = na !== "" && (nu === na || nu.indexOf(na) !== -1);
    return { mode: "text", correct: hit, expectedText: answerText, details: [] };
  }

  /** 选择题/判断题判分。 */
  function checkChoice(chosen, correct) {
    return { mode: "choice", correct: Number(chosen) === Number(correct), chosen: chosen, correctIndex: correct, details: [] };
  }

  /** 多选题判分：所选集合必须与标准答案完全一致。 */
  function checkMultiChoice(chosen, correct) {
    var a = (Array.isArray(chosen) ? chosen : []).map(Number).filter(function (n) { return !isNaN(n); });
    var c = (Array.isArray(correct) ? correct : [correct]).map(Number).filter(function (n) { return !isNaN(n); });
    a = a.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
    c = c.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
    var ok = a.length > 0 && a.length === c.length && a.every(function (v, i) { return v === c[i]; });
    return { mode: "multi", correct: ok, chosen: a, correctIndices: c, details: [] };
  }

  /** 命名题判分：answer 与 accept 中任一写法命中即正确。 */
  function checkNaming(input, q) {
    var user = normalize(input);
    var answers = [q && q.answer].concat((q && q.accept) || []);
    var accepted = answers.map(function (a) { return String(a == null ? "" : a); }).filter(function (a) { return a.trim() !== ""; });
    var hit = user !== "" && accepted.some(function (a) {
      var na = normalize(a);
      return na !== "" && (user === na || user.indexOf(na) !== -1);
    });
    return { mode: "text", correct: hit, expectedText: q && q.answer != null ? q.answer : "", details: [] };
  }

  /** 统一入口。response：选择题为下标；填空为数组；其他为字符串。 */
  function evaluate(q, response) {
    if (!q) return { correct: false, mode: "none", details: [] };
    switch (q.type) {
      case "选择题":
      case "判断题":
        return checkChoice(response, q.correct);
      case "多选题":
        return checkMultiChoice(response, q.correct);
      case "填空题":
        return checkBlanks(response, q.blanks);
      case "计算题":
        return checkCalculation(response, q);
      case "名词解释":
      case "简答题":
      case "填图题":
        return checkKeywords(response, q.keywords);
      case "命名题":
        return checkNaming(response, q);
      default:
        return { correct: false, mode: "unknown", details: [] };
    }
  }

  return {
    normalize: normalize,
    checkKeywords: checkKeywords,
    checkBlanks: checkBlanks,
    checkCalculation: checkCalculation,
    checkChoice: checkChoice,
    checkMultiChoice: checkMultiChoice,
    checkNaming: checkNaming,
    evaluate: evaluate,
    parseNumber: parseNumber
  };
});
