/* Middle Word — PlayBloo build.
 * Alphabetical bracketing puzzle: two dictionary words bound a secret word;
 * every guess reports direction + dictionary distance. Daily seeded board
 * (same for everyone, resets 00:00 UTC), unlimited practice, and a solver
 * panel that computes the minimax split of the current bracket.
 * Self-contained: only fetches its own word-list JSON files. */
(function () {
  "use strict";

  var LIST_VERSION = "v1";
  var STATS_KEY = "mw_stats_v1";
  var HISTORY_KEY = "mw_daily_history_v1";
  var SETTINGS_KEY = "mw_settings_v1";

  var DIFFS = {
    easy: { minSpan: 8, maxSpan: 28, label: "Easy" },
    standard: { minSpan: 40, maxSpan: 110, label: "Standard" },
    hard: { minSpan: 150, maxSpan: 400, label: "Hard" },
  };

  var el = {};
  ["root", "board", "lowCard", "highCard", "low", "lowDist", "lowFill",
    "high", "highDist", "highFill", "form", "input", "msg",
    "solver", "solverCount", "solverLine", "solverUse",
    "result", "resultTitle", "resultBar", "resultSub", "next", "share",
    "limit", "hint", "giveup", "log", "logSummary", "history", "stats",
    "confetti",
  ].forEach(function (key) {
    var attr = key === "root" ? "mw-root" : "mw-" + key.replace(/([A-Z])/g, "-$1").toLowerCase();
    el[key] = document.querySelector("[data-" + attr + "]");
  });

  var WORDS = [];
  var WORD_INDEX = new Map();
  var ANSWER_INDICES = [];
  var IRREGULAR = {
    went: "go", gone: "go", children: "child", mice: "mouse", geese: "goose",
    teeth: "tooth", feet: "foot", men: "man", women: "woman", oxen: "ox",
    dice: "die", lice: "louse", bought: "buy", brought: "bring",
    thought: "think", caught: "catch", taught: "teach", fought: "fight",
    sought: "seek", ate: "eat", eaten: "eat", ran: "run", swam: "swim",
    swum: "swim", began: "begin", begun: "begin", drank: "drink",
    drunk: "drink", sang: "sing", sung: "sing", sank: "sink", sunk: "sink",
    rang: "ring", rung: "ring", spoke: "speak", spoken: "speak",
    broke: "break", broken: "break", chose: "choose", chosen: "choose",
    froze: "freeze", frozen: "freeze", stole: "steal", stolen: "steal",
    woke: "wake", woken: "wake", wore: "wear", worn: "wear", tore: "tear",
    torn: "tear", swore: "swear", sworn: "swear", flew: "fly", flown: "fly",
    grew: "grow", grown: "grow", knew: "know", known: "know", threw: "throw",
    thrown: "throw", blew: "blow", blown: "blow", drew: "draw", drawn: "draw",
    saw: "see", seen: "see", gave: "give", given: "give", took: "take",
    taken: "take", shook: "shake", shaken: "shake", fell: "fall",
    fallen: "fall", wrote: "write", written: "write", drove: "drive",
    driven: "drive", rode: "ride", ridden: "ride", rose: "rise",
    risen: "rise", hid: "hide", hidden: "hide", bit: "bite", bitten: "bite",
    held: "hold", kept: "keep", left: "leave", lost: "lose", meant: "mean",
    met: "meet", paid: "pay", said: "say", sent: "send", shot: "shoot",
    slept: "sleep", slid: "slide", sold: "sell", spent: "spend",
    stood: "stand", struck: "strike", swept: "sweep", told: "tell",
    won: "win", dug: "dig", hung: "hang", spun: "spin", stung: "sting",
    swung: "swing", fed: "feed", fled: "flee", led: "lead", bled: "bleed",
    sped: "speed", bred: "breed", dealt: "deal", dreamt: "dream",
    felt: "feel", learnt: "learn", burnt: "burn", built: "build",
    lent: "lend", bent: "bend", laid: "lay", lit: "light", lay: "lie",
    made: "make", came: "come", became: "become", sat: "sit",
    understood: "understand", forgotten: "forget", gotten: "get",
    shown: "show", found: "find", stuck: "stick",
  };

  var state = {
    mode: "daily",
    diff: "standard",
    limit: 10,
    roundNum: 1,
    initLow: 0,
    initHigh: 0,
    low: 0,
    high: 0,
    target: 0,
    guesses: [],
    over: false,
    won: false,
  };

  /* ---------- utils ---------- */

  function cap(w) {
    return w ? w.charAt(0).toUpperCase() + w.slice(1) : "—";
  }

  function utcDayKey(d) {
    var x = d || new Date();
    return x.getUTCFullYear() + "-" +
      String(x.getUTCMonth() + 1).padStart(2, "0") + "-" +
      String(x.getUTCDate()).padStart(2, "0");
  }

  function prettyDay(key) {
    var p = String(key).split("-");
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    try {
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    } catch (_) {
      return key;
    }
  }

  function boardDayKey() {
    try {
      var p = new URLSearchParams(location.search).get("d");
      if (p && /^\d{4}-\d{2}-\d{2}$/.test(p) && p <= utcDayKey()) return p;
    } catch (_) {}
    return utcDayKey();
  }

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function reducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (_) {
      return false;
    }
  }

  /* ---------- lemmatizer ---------- */

  function lemmaCandidates(w) {
    var out = [];
    function add(x) {
      if (x && x.length >= 2 && out.indexOf(x) < 0) out.push(x);
    }
    function undoDouble(x) {
      return x.replace(/([bcdfghjklmnpqrstvwxz])\1$/, "$1");
    }
    if (IRREGULAR[w]) add(IRREGULAR[w]);
    if (/ies$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
    if (/ied$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
    if (/ier$/.test(w) && w.length >= 4) add(w.slice(0, -3) + "y");
    if (/es$/.test(w) && w.length >= 4) {
      if (/(s|x|z|ch|sh|o)es$/.test(w)) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
      else { add(w.slice(0, -1)); add(w.slice(0, -2)); }
    }
    if (/s$/.test(w) && w.length >= 4 && !/(ss|us|is)$/.test(w)) add(w.slice(0, -1));
    if (/ves$/.test(w) && w.length >= 4) { add(w.slice(0, -3) + "f"); add(w.slice(0, -3) + "fe"); }
    if (/ying$/.test(w) && w.length >= 5) add(w.slice(0, -4) + "ie");
    if (/ed$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); add(w.slice(0, -1)); add(undoDouble(w.slice(0, -2))); }
    if (/ing$/.test(w) && w.length >= 5) { add(w.slice(0, -3)); add(w.slice(0, -3) + "e"); add(undoDouble(w.slice(0, -3))); }
    if (/er$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); add(w.slice(0, -1)); add(undoDouble(w.slice(0, -2))); }
    if (/est$/.test(w) && w.length >= 5) { add(w.slice(0, -3)); add(w.slice(0, -2)); add(undoDouble(w.slice(0, -3))); }
    if (/ly$/.test(w) && w.length >= 4) { add(w.slice(0, -2)); if (/ily$/.test(w) && w.length >= 5) add(w.slice(0, -3) + "y"); }
    if (/ness$/.test(w) && w.length >= 6) { add(w.slice(0, -4)); if (/iness$/.test(w)) add(w.slice(0, -5) + "y"); }
    return out;
  }

  function lemmaBase(w) {
    var cands = lemmaCandidates(w);
    for (var i = 0; i < cands.length; i++) {
      if (WORD_INDEX.has(cands[i])) return cands[i];
    }
    return "";
  }

  /* ---------- data loading ---------- */

  function loadWords() {
    return Promise.all([
      fetch("data/words.json").then(function (r) {
        if (!r.ok) throw new Error("words");
        return r.json();
      }),
      fetch("data/answers.json").then(function (r) {
        if (!r.ok) throw new Error("answers");
        return r.json();
      }),
    ]).then(function (res) {
      var words = String(res[0].words || "").trim().split(/\s+/).filter(function (w) {
        return /^[a-z]+$/.test(w);
      });
      var answers = String(res[1].answers || "").trim().split(/\s+/).filter(function (w) {
        return /^[a-z]+$/.test(w);
      });
      WORDS = Array.from(new Set(words)).sort();
      WORD_INDEX = new Map(WORDS.map(function (w, i) { return [w, i]; }));
      var answerSet = new Set(answers);
      for (var i = 0; i < WORDS.length; i++) {
        if (answerSet.has(WORDS[i])) ANSWER_INDICES.push(i);
      }
      if (WORDS.length < 100 || ANSWER_INDICES.length < 50) throw new Error("data");
    });
  }

  /* ---------- board generation ---------- */

  function pickBoard(rnd, roundNum) {
    var cfg = DIFFS[state.diff] || DIFFS.standard;
    var scale = Math.max(1, WORDS.length / 14000);
    var maxSpan = Math.min(Math.round(cfg.maxSpan * scale), WORDS.length - 6);
    var minSpan = Math.min(Math.round(cfg.minSpan * scale), maxSpan - 10);
    var span = minSpan + Math.floor(rnd() * (maxSpan - minSpan + 1));

    // Answer from the curated pool, far enough from both list edges that the
    // requested span fits on both sides.
    var margin = Math.ceil(span / 2) + 2;
    var pool = [];
    for (var i = 0; i < ANSWER_INDICES.length; i++) {
      var idx = ANSWER_INDICES[i];
      if (idx >= margin && idx <= WORDS.length - 1 - margin) pool.push(idx);
    }
    if (!pool.length) pool = [Math.floor(WORDS.length / 2)];
    var target = pool[Math.floor(rnd() * pool.length)];

    var d1 = Math.max(1, Math.min(span - 1, Math.round(span * (0.25 + 0.5 * rnd()))));
    var low = Math.max(0, target - d1);
    var high = Math.min(WORDS.length - 1, target + (span - d1));
    if (low >= target) low = target - 1;
    if (high <= target) high = target + 1;

    return { low: low, high: high, target: target };
  }

  function startRound(isNext) {
    if (WORDS.length < 10) return;
    if (isNext) state.roundNum += 1;
    var rnd;
    if (state.mode === "daily") {
      rnd = seededRandom(hashSeed(boardDayKey() + "|" + LIST_VERSION + "|" + state.diff + "|" + state.roundNum));
    } else {
      rnd = Math.random;
    }
    var board = pickBoard(rnd, state.roundNum);
    state.initLow = board.low;
    state.initHigh = board.high;
    state.low = board.low;
    state.high = board.high;
    state.target = board.target;
    state.guesses = [];
    state.over = false;
    state.won = false;

    el.result.hidden = true;
    el.result.removeAttribute("data-won");
    el.log.hidden = true;
    el.log.open = false;
    el.input.disabled = false;
    el.input.value = "";
    el.lowCard.classList.remove("is-win", "is-hot");
    el.highCard.classList.remove("is-win", "is-hot");
    el.solverCount.textContent = "";
    renderSolver();
    setMsg("", "");
    render();

    if (state.mode === "daily") {
      if (boardDayKey() !== utcDayKey()) {
        setMsg("Replaying " + prettyDay(boardDayKey()) + " · practice only, this doesn't change today's streak.", "info");
      } else {
        setMsg("Today's board · " + prettyDay(utcDayKey()) + " · same for everyone until 00:00 UTC.", "info");
      }
    } else {
      setMsg("Unlimited practice · " + (DIFFS[state.diff] || DIFFS.standard).label + ".", "info");
    }
    if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) {
      try { el.input.focus({ preventScroll: true }); } catch (_) { el.input.focus(); }
    }
  }

  /* ---------- stats ---------- */

  function loadStats() {
    var st = readJson(STATS_KEY, null) || {};
    return {
      solved: Number(st.solved) || 0,
      streak: Number(st.streak) || 0,
      totalGuesses: Number(st.totalGuesses) || 0,
      rounds: Number(st.rounds) || 0,
    };
  }

  function loadHistory() {
    var h = readJson(HISTORY_KEY, null);
    if (h && h.days && typeof h.days === "object") return h;
    return { days: {} };
  }

  function recordDaily(diff, won, guesses, limit, bar) {
    var h = loadHistory();
    var key = utcDayKey();
    var day = h.days[key] || {};
    if (!day[diff]) {
      day[diff] = { won: !!won, guesses: guesses, limit: limit, bar: bar };
      h.days[key] = day;
      writeJson(HISTORY_KEY, h);
    }
  }

  function dayStreak() {
    var h = loadHistory();
    var streak = 0;
    var d = new Date();
    for (var i = 0; i < 400; i++) {
      var rec = h.days[utcDayKey(d)];
      var won = false;
      if (rec) {
        for (var k in rec) {
          if (rec[k] && rec[k].won) { won = true; break; }
        }
      }
      if (won) streak++;
      else if (i > 0) break;
      d.setUTCDate(d.getUTCDate() - 1);
    }
    return streak;
  }

  function renderStats() {
    var host = el.stats;
    if (!host) return;
    var b, s;
    if (state.mode === "daily") {
      var streak = dayStreak();
      var days = loadHistory().days;
      var solvedDaily = 0;
      for (var key in days) {
        for (var diff in days[key]) {
          if (days[key][diff] && days[key][diff].won) solvedDaily++;
        }
      }
      host.innerHTML = "";
      host.appendChild(statCard(streak, "Day streak"));
      host.appendChild(statCard(solvedDaily, "Daily wins"));
      host.appendChild(statCard(prettyDay(utcDayKey()), "Board date"));
    } else {
      var st = loadStats();
      var avg = st.solved ? Math.round((st.totalGuesses / st.solved) * 10) / 10 : 0;
      host.innerHTML = "";
      host.appendChild(statCard(st.streak, "Practice streak"));
      host.appendChild(statCard(st.solved, "Rounds won"));
      host.appendChild(statCard(avg ? avg : "—", "Avg guesses"));
    }
    function statCard(value, label) {
      var c = document.createElement("div");
      c.className = "mw-stat";
      b = document.createElement("b");
      b.textContent = String(value);
      s = document.createElement("span");
      s.textContent = label;
      c.appendChild(b);
      c.appendChild(s);
      return c;
    }
  }

  /* ---------- rendering ---------- */

  function setMsg(text, tone) {
    el.msg.textContent = text || "";
    if (tone) el.msg.setAttribute("data-tone", tone);
    else el.msg.removeAttribute("data-tone");
  }

  function applyHeat(fillEl, dist, span) {
    var ratio = 1 - Math.min(1, dist / Math.max(1, span));
    var pct = Math.max(12, Math.min(96, 12 + ratio * 84));
    fillEl.style.width = pct.toFixed(1) + "%";
    if (ratio >= 0.6 || dist <= 15) fillEl.style.backgroundColor = "var(--good)";
    else if (ratio >= 0.42) fillEl.style.backgroundColor = "var(--warm)";
    else fillEl.style.backgroundColor = "var(--hot)";
  }

  function render() {
    var lowDist = Math.max(1, state.target - state.low);
    var highDist = Math.max(1, state.high - state.target);
    var initSpan = Math.max(1, state.initHigh - state.initLow);

    el.low.textContent = cap(WORDS[state.low]);
    el.lowDist.textContent = lowDist.toLocaleString();
    applyHeat(el.lowFill, lowDist, initSpan);
    el.lowCard.classList.toggle("is-hot", !state.over && state.guesses.length > 0 && lowDist <= 8);

    el.high.textContent = cap(WORDS[state.high]);
    el.highDist.textContent = highDist.toLocaleString();
    applyHeat(el.highFill, highDist, initSpan);
    el.highCard.classList.toggle("is-hot", !state.over && state.guesses.length > 0 && highDist <= 8);

    if (state.guesses.length === 0) {
      el.input.placeholder = "Guess the middle word";
    } else if (state.limit > 0) {
      var rem = Math.max(0, state.limit - state.guesses.length);
      el.input.placeholder = rem + (rem === 1 ? " guess remaining" : " guesses remaining");
    } else {
      el.input.placeholder = state.guesses.length + (state.guesses.length === 1 ? " guess used" : " guesses used");
    }

    if (state.guesses.length > 0) {
      el.log.hidden = false;
      el.logSummary.textContent = "Guesses (" + state.guesses.length + ")";
    } else {
      el.log.hidden = true;
    }

    el.history.innerHTML = "";
    for (var i = state.guesses.length - 1; i >= 0; i--) {
      var g = state.guesses[i];
      var li = document.createElement("li");
      var word = document.createElement("span");
      word.className = "mw-h-word";
      word.textContent = (i + 1) + ". " + cap(g.word);
      var dist = document.createElement("span");
      dist.className = "mw-h-dist";
      dist.textContent = g.dir === "win" ? "Exact match" :
        (g.dist.toLocaleString() + (g.dir === "later" ? " before" : " after"));
      li.appendChild(word);
      li.appendChild(dist);
      el.history.appendChild(li);
    }
    renderSolver();
    renderStats();
  }

  /* ---------- solver ---------- */

  function renderSolver() {
    if (!WORDS.length || state.over) return;
    var remaining = state.high - state.low - 1;
    var midIdx = Math.floor((state.low + state.high) / 2);
    var midWord = WORDS[midIdx];
    if (midIdx === state.target && remaining === 0) midWord = WORDS[state.target];
    el.solverCount.textContent = remaining.toLocaleString() + " left";
    if (remaining <= 0) {
      el.solverLine.innerHTML = "";
      el.solverLine.appendChild(document.createTextNode("No candidates left between the bounds — something is off."));
      return;
    }
    if (remaining === 1) {
      el.solverLine.innerHTML = "";
      el.solverLine.appendChild(document.createTextNode("Only one candidate left: "));
      var only = document.createElement("strong");
      only.textContent = WORDS[state.low + 1];
      el.solverLine.appendChild(only);
      return;
    }
    el.solverLine.innerHTML = "";
    el.solverLine.appendChild(document.createTextNode("Remaining bracket: " + remaining.toLocaleString() + " words. Best next guess (minimax split): "));
    var strong = document.createElement("strong");
    strong.textContent = midWord;
    el.solverLine.appendChild(strong);
  }

  /* ---------- guess processing ---------- */

  function pulseClass(node, cls) {
    if (!node) return;
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
    setTimeout(function () { node.classList.remove(cls); }, 450);
  }

  function guessBar() {
    return state.guesses.map(function (g) {
      return g.dir === "win" ? "🟩" : (g.dir === "later" ? "⬇️" : "⬆️");
    }).join("");
  }

  function finishRound(won) {
    state.over = true;
    state.won = won;
    el.input.disabled = true;

    var bar = guessBar();
    if (state.mode === "daily" && boardDayKey() === utcDayKey()) {
      recordDaily(state.diff, won, state.guesses.length, state.limit, bar);
    }
    if (state.mode === "unlimited") {
      var st = loadStats();
      st.rounds += 1;
      if (won) {
        st.solved += 1;
        st.streak += 1;
        st.totalGuesses += state.guesses.length;
      } else {
        st.streak = 0;
      }
      writeJson(STATS_KEY, st);
    }

    el.resultTitle.textContent = won
      ? ("Solved in " + state.guesses.length + (state.limit > 0 ? "/" + state.limit : ""))
      : "Round ended";
    el.resultSub.innerHTML = "";
    el.resultSub.appendChild(document.createTextNode("The middle word was "));
    var strong = document.createElement("strong");
    strong.textContent = cap(WORDS[state.target]);
    el.resultSub.appendChild(strong);
    el.resultSub.appendChild(document.createTextNode(
      " (between " + cap(WORDS[state.initLow]) + " and " + cap(WORDS[state.initHigh]) + ")."));

    el.resultBar.innerHTML = "";
    for (var i = 0; i < state.guesses.length; i++) {
      var step = document.createElement("span");
      step.textContent = state.guesses[i].dir === "win" ? "🟩" :
        (state.guesses[i].dir === "later" ? "⬇️" : "⬆️");
      el.resultBar.appendChild(step);
    }
    el.result.setAttribute("data-won", won ? "true" : "false");
    el.result.hidden = false;
    el.lowCard.classList.toggle("is-win", won);
    el.highCard.classList.toggle("is-win", won);
    setMsg("", "");
    renderStats();
    if (won && !reducedMotion()) launchConfetti();
  }

  function applyBound(idx, word, dir) {
    var dist = Math.abs(state.target - idx);
    state.guesses.push({ word: word, dir: dir, dist: dist });
    el.input.value = "";
    if (dir === "later") {
      state.low = idx;
      pulseClass(el.lowCard, "is-updated");
    } else {
      state.high = idx;
      pulseClass(el.highCard, "is-updated");
    }
    render();
    if (dist <= 3) {
      setMsg("🔥 So close — only " + dist + (dist === 1 ? " word" : " words") + " away!", "ok");
    } else {
      setMsg(dir === "later"
        ? "The answer comes later — " + dist.toLocaleString() + " words from " + cap(word) + "."
        : "The answer comes earlier — " + dist.toLocaleString() + " words from " + cap(word) + ".", "info");
    }
    if (state.limit > 0 && state.guesses.length >= state.limit) {
      setMsg("Out of guesses.", "warn");
      finishRound(false);
    }
  }

  function processGuess(word) {
    var curLow = WORDS[state.low];
    var curHigh = WORDS[state.high];

    if (WORD_INDEX.has(word)) {
      var idx = WORD_INDEX.get(word);
      if (idx <= state.low || word <= curLow) {
        pulseClass(el.form, "is-shake");
        pulseClass(el.lowCard, "is-guard");
        setMsg("Must come alphabetically after " + cap(curLow) + " — no guess used.", "info");
        el.input.value = "";
        return;
      }
      if (idx >= state.high || word >= curHigh) {
        pulseClass(el.form, "is-shake");
        pulseClass(el.highCard, "is-guard");
        setMsg("Must come alphabetically before " + cap(curHigh) + " — no guess used.", "info");
        el.input.value = "";
        return;
      }
      for (var i = 0; i < state.guesses.length; i++) {
        if (state.guesses[i].word === word) {
          pulseClass(el.form, "is-shake");
          setMsg("You already guessed " + cap(word) + ".", "warn");
          el.input.value = "";
          return;
        }
      }
      if (idx === state.target) {
        state.guesses.push({ word: word, dir: "win", dist: 0 });
        el.input.value = "";
        setMsg("Exact match!", "ok");
        render();
        finishRound(true);
        return;
      }
      applyBound(idx, word, idx < state.target ? "later" : "earlier");
      return;
    }

    var base = lemmaBase(word);
    if (base) {
      var lemmaIdx = WORD_INDEX.get(base);
      var baseWord = WORDS[lemmaIdx];
      for (var j = 0; j < state.guesses.length; j++) {
        if (state.guesses[j].word === base || state.guesses[j].word === word) {
          pulseClass(el.form, "is-shake");
          setMsg("You already guessed " + cap(base) + ".", "warn");
          el.input.value = "";
          return;
        }
      }
      if (lemmaIdx <= state.low || baseWord <= curLow) {
        pulseClass(el.form, "is-shake");
        pulseClass(el.lowCard, "is-guard");
        setMsg("\"" + cap(word) + "\" counts as " + cap(base) + ", which sorts before " + cap(curLow) + " — no guess used.", "info");
        el.input.value = "";
        return;
      }
      if (lemmaIdx >= state.high || baseWord >= curHigh) {
        pulseClass(el.form, "is-shake");
        pulseClass(el.highCard, "is-guard");
        setMsg("\"" + cap(word) + "\" counts as " + cap(base) + ", which sorts after " + cap(curHigh) + " — no guess used.", "info");
        el.input.value = "";
        return;
      }
      if (lemmaIdx === state.target) {
        state.guesses.push({ word: word, dir: "win", dist: 0 });
        el.input.value = "";
        setMsg("Exact match — \"" + cap(word) + "\" counts as " + cap(base) + ".", "ok");
        render();
        finishRound(true);
        return;
      }
      applyBound(lemmaIdx, base, lemmaIdx < state.target ? "later" : "earlier");
      if (!state.over) {
        setMsg("\"" + cap(word) + "\" counts as " + cap(base) + ".", "info");
      }
      return;
    }

    if (word <= curLow) {
      pulseClass(el.form, "is-shake");
      pulseClass(el.lowCard, "is-guard");
      setMsg("\"" + cap(word) + "\" sorts before " + cap(curLow) + " — outside the bracket, no guess used.", "info");
    } else if (word >= curHigh) {
      pulseClass(el.form, "is-shake");
      pulseClass(el.highCard, "is-guard");
      setMsg("\"" + cap(word) + "\" sorts after " + cap(curHigh) + " — outside the bracket, no guess used.", "info");
    } else {
      pulseClass(el.form, "is-shake");
      setMsg("\"" + cap(word) + "\" is not in this board's word list — no guess used. Try another common word.", "warn");
    }
    el.input.value = "";
  }

  /* ---------- confetti ---------- */

  function launchConfetti() {
    var canvas = el.confetti;
    if (!canvas) return;
    canvas.hidden = false;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = window.innerWidth;
    var h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext("2d");
    if (!ctx) { canvas.hidden = true; return; }
    ctx.scale(dpr, dpr);
    var palette = ["#a84e2a", "#3f8f5f", "#d99a2b", "#c96b3f", "#7d6c59", "#e8b64c"];
    var parts = [];
    for (var i = 0; i < 90; i++) {
      var mode = i % 3;
      parts.push({
        x: mode === 0 ? w * 0.2 : (mode === 1 ? w * 0.8 : w * 0.5),
        y: mode === 2 ? h * 0.4 : h * 0.7,
        vx: Math.cos(Math.PI * (mode === 0 ? 0.68 : (mode === 1 ? 0.32 : 0.5))) * (6 + Math.random() * 7),
        vy: -(6 + Math.random() * 7),
        w: 5 + Math.random() * 5,
        h: 3.5 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.3,
        color: palette[i % palette.length],
      });
    }
    var start = performance.now();
    var total = 1900;
    function frame(now) {
      var t = now - start;
      if (t >= total) {
        ctx.clearRect(0, 0, w, h);
        canvas.hidden = true;
        return;
      }
      ctx.clearRect(0, 0, w, h);
      var fade = t > 1350 ? Math.max(0, 1 - (t - 1350) / 550) : 1;
      ctx.globalAlpha = fade;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.vx *= 0.985;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- share ---------- */

  function shareResult() {
    var label = "Middle Word Game" +
      (state.mode === "daily" ? " · " + prettyDay(boardDayKey()) : " · Unlimited (" + (DIFFS[state.diff] || DIFFS.standard).label + ")");
    var summary = state.won
      ? (label + " — Solved in " + state.guesses.length + (state.limit > 0 ? "/" + state.limit : ""))
      : (label + " — " + state.guesses.length + " guesses");
    var text = summary + "\n" + guessBar() + "\nhttps://playbloo.net/game/middle-word";

    // Feedback must land on the Share button itself — the board message bar is
    // too far from the result panel to notice (2026-11-29 "click does nothing").
    function flashCopied(msg, tone) {
      setMsg(msg, tone);
      if (!el.share) return;
      var original = el.share.textContent;
      el.share.textContent = "Copied ✓";
      el.share.disabled = true;
      setTimeout(function () {
        el.share.textContent = original;
        el.share.disabled = false;
      }, 1800);
    }

    function copyFallback() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          flashCopied("Result copied to clipboard!", "ok");
        }).catch(function () {
          setMsg("Copy failed — select and copy manually.", "warn");
        });
      } else {
        setMsg("Sharing unavailable — select and copy manually.", "warn");
      }
    }

    if (navigator.share && typeof navigator.share === "function") {
      navigator.share({ title: "Middle Word Game", text: text }).catch(function (err) {
        // User canceling the share sheet is normal; anything else (policy
        // blocks, embed without web-share grant) falls back to the clipboard.
        if (err && err.name === "AbortError") return;
        copyFallback();
      });
    } else {
      copyFallback();
    }
  }

  /* ---------- events ---------- */

  el.input.addEventListener("input", function () {
    var v = el.input.value;
    if (v.length > 0) el.input.value = v.charAt(0).toUpperCase() + v.slice(1);
  });

  el.form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (state.over || !WORDS.length) return;
    var word = (el.input.value || "").trim().toLowerCase().replace(/[^a-z]/g, "");
    if (!word) {
      pulseClass(el.form, "is-shake");
      setMsg("Enter a word using letters A–Z.", "warn");
      return;
    }
    processGuess(word);
  });

  el.solverUse.addEventListener("click", function () {
    if (state.over) return;
    var remaining = state.high - state.low - 1;
    var word = remaining === 1 ? WORDS[state.low + 1] : WORDS[Math.floor((state.low + state.high) / 2)];
    el.input.value = cap(word);
    el.input.focus();
  });

  el.hint.addEventListener("click", function () {
    if (state.over || !WORDS.length) return;
    var midIdx = Math.floor((state.low + state.high) / 2);
    var midWord = WORDS[midIdx];
    var lowW = WORDS[state.low];
    var highW = WORDS[state.high];
    var i = 0;
    while (i < lowW.length && i < highW.length && lowW[i] === highW[i]) i++;
    var prefix = cap(midWord.slice(0, Math.min(midWord.length, i + 1)));
    setMsg("Midpoint hint: try a word starting with \"" + prefix + "\".", "info");
  });

  el.giveup.addEventListener("click", function () {
    if (!state.over && WORDS.length) finishRound(false);
  });

  el.next.addEventListener("click", function () {
    startRound(true);
  });

  el.share.addEventListener("click", shareResult);

  el.limit.addEventListener("click", function () {
    state.limit = state.limit > 0 ? 0 : 10;
    el.limit.setAttribute("aria-pressed", String(state.limit > 0));
    el.limit.textContent = state.limit > 0 ? "10 tries" : "No limit";
    var settings = readJson(SETTINGS_KEY, {});
    settings.limit = state.limit;
    writeJson(SETTINGS_KEY, settings);
    startRound(true);
  });

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    document.querySelectorAll("[data-mw-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-mw-mode") === mode));
    });
    state.roundNum = 1;
    startRound(false);
  }

  document.querySelectorAll("[data-mw-mode]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setMode(btn.getAttribute("data-mw-mode"));
    });
  });

  document.querySelectorAll("[data-mw-diff]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var d = btn.getAttribute("data-mw-diff");
      if (!DIFFS[d] || d === state.diff) return;
      state.diff = d;
      document.querySelectorAll("[data-mw-diff]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      var settings = readJson(SETTINGS_KEY, {});
      settings.diff = d;
      writeJson(SETTINGS_KEY, settings);
      state.roundNum = 1;
      startRound(false);
    });
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "/" && document.activeElement !== el.input && !state.over) {
      ev.preventDefault();
      el.input.focus();
    }
  });

  /* ---------- boot ---------- */

  function boot() {
    var settings = readJson(SETTINGS_KEY, {});
    if (settings.diff && DIFFS[settings.diff]) {
      state.diff = settings.diff;
      document.querySelectorAll("[data-mw-diff]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-mw-diff") === state.diff));
      });
    }
    if (settings.limit === 0) {
      state.limit = 0;
      el.limit.setAttribute("aria-pressed", "false");
      el.limit.textContent = "No limit";
    }
    setMsg("Loading word list…", "info");
    loadWords().then(function () {
      startRound(false);
    }).catch(function () {
      setMsg("Could not load the word list. Please refresh.", "warn");
    });
  }

  boot();
})();
