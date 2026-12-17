/* =========================================================================
   위험물기능장 필기 CBT + 실기(필답·작업형) — app.js
   필기: 실제 공개 기출 8회차(480문항) + 최근 회차 복원 기출(통합 기출 회차 메뉴)
   실기: 필답형·작업형 177문항 (직접 입력 → 모범답안·채점 키워드 → 자가채점)
   ========================================================================= */
(function () {
  "use strict";

  var ROUNDS = (window.HM_ROUNDS || []).slice();
  var YT = (window.HM_YT || []).slice();
  var SILGI = (window.HM_SILGI || []).slice();

  var SUBJECTS = [
    { id: 1, name: "1과목 · 화재이론 및 화재예방", short: "화재이론" },
    { id: 2, name: "2과목 · 위험물의 성질 및 제조소등 안전관리", short: "성질·안전관리" },
    { id: 3, name: "3과목 · 공업경영에 관한 사항", short: "공업경영" }
  ];
  var S_MAP = {};
  SUBJECTS.forEach(function (s) { S_MAP[s.id] = s; });

  var CFG = { count: 60, minutes: 60, pass: 60 };
  var LS_WRONG = "hmcbt.wrong.v2";
  var LS_LAST = "hmcbt.last.v2";
  var LS_SILGI = "hmcbt.silgi.v1";

  /* -------- 문제은행 구성 -------- */
  var BANK = [];
  ROUNDS.forEach(function (r) {
    r.qs.forEach(function (q) {
      BANK.push({
        id: r.id + "-" + q.n, kind: "round", round: r.round,
        src: r.year + "년 제" + r.round + "회 기출", srcShort: r.short, date: r.date,
        s: q.s, t: q.t || "", q: q.q, o: q.o, a: q.a, e: q.e, l: q.l || 0,
        no: q.n
      });
    });
  });
  YT.forEach(function (q) {
    BANK.push({
      id: q.id, kind: "yt", round: q.round,
      src: (q.src || "복원 기출") + " · " + q.label, srcShort: q.round + "회 복원", date: String(q.year),
      s: (q.s >= 1 && q.s <= 3) ? q.s : 2, t: q.t || "", q: q.q, o: q.o, a: q.a, e: q.e, l: q.l || 0, no: 0
    });
  });
  var BY_ID = {};
  BANK.forEach(function (q) { BY_ID[q.id] = q; });

  var YT_GROUPS = [];
  (function () {
    var map = {};
    YT.forEach(function (q) {
      if (!map[q.label]) { map[q.label] = { label: q.label, round: q.round, year: q.year, src: (q.src || "복원 기출"), items: [] }; YT_GROUPS.push(map[q.label]); }
      map[q.label].items.push(q.id);
    });
  })();

  var SILGI_CATS = ["반응식", "계산", "법령·시설", "소화설비", "성질·품명", "작업형"];
  var SILGI_MAP = {};
  SILGI.forEach(function (x) { SILGI_MAP[x.id] = x; });

  /* 실기 회차: 문항에 round가 있으면 그 값, 없으면 출처 표기(예: 제75회 실기 복원)에서 읽는다 */
  function silgiRoundOf(x) {
    if (x.round) return Number(x.round);
    var m = /제(\d+)회/.exec(x.src || "");
    return m ? Number(m[1]) : 0;
  }
  var SILGI_ROUNDS = (function () {
    var map = {};
    SILGI.forEach(function (x) { var r = silgiRoundOf(x); if (r) map[r] = (map[r] || 0) + 1; });
    return Object.keys(map).map(Number).sort(function (a, b) { return a - b; })
      .filter(function (r) { return map[r] >= 5; })
      .map(function (r) {
        return { round: r, count: map[r] };
      });
  })();

  /* 통합 기출 회차: 공개 기출(54~61회)과 최근 복원 회차를 연도·회차순으로 한 목록에 담는다 */
  var ALL_ROUNDS = (function () {
    var arr = ROUNDS.map(function (r) {
      return { kind: "round", id: r.id, round: r.round, year: r.year, date: r.date, label: r.year + "년 제" + r.round + "회", count: 60 };
    });
    YT_GROUPS.forEach(function (g) {
      arr.push({ kind: "yt", round: g.round, year: g.year, label: g.label, count: g.items.length, src: g.src });
    });
    arr.sort(function (a, b) { return a.round - b.round; });
    return arr;
  })();

  var main = document.getElementById("main");
  var timerEl = document.getElementById("timer");
  var toastWrap = document.getElementById("toastWrap");
  var modalRoot = document.getElementById("modalRoot");

  var state = {
    track: "w",
    view: "home",
    exam: null,
    result: null,
    practice: null,
    memoTab: 0,
    reviewAll: false,
    silgi: null,
    silgiResult: null
  };
  var modalCallback = null;

  /* ---------------- utils ---------------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function nl2br(s) { return esc(s).replace(/\n/g, "<br>"); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return pad2(m) + ":" + pad2(s);
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate());
  }
  function toast(msg) {
    var d = document.createElement("div");
    d.className = "toast";
    d.textContent = msg;
    toastWrap.appendChild(d);
    setTimeout(function () { d.remove(); }, 2400);
  }
  function norm(s) {
    return String(s || "").toLowerCase().replace(/\s+/g, "").replace(/[()（）,\[\]·.]/g, "");
  }

  /* ---------------- storage : 필기 오답 ---------------- */
  function loadWrong() {
    try { return JSON.parse(localStorage.getItem(LS_WRONG) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function saveWrongMap(m) {
    try { localStorage.setItem(LS_WRONG, JSON.stringify(m)); } catch (e) {}
  }
  function addWrong(q, picked) {
    var m = loadWrong();
    var item = m[q.id] || { id: q.id, count: 0, firstAt: Date.now() };
    item.count = (item.count || 0) + 1;
    item.lastAt = Date.now();
    item.picked = (picked == null ? null : picked);
    m[q.id] = item;
    saveWrongMap(m);
  }
  function removeWrong(id) {
    var m = loadWrong();
    delete m[id];
    saveWrongMap(m);
  }
  function wrongList() {
    var m = loadWrong();
    return Object.keys(m).map(function (id) { return m[id]; })
      .filter(function (x) { return !!BY_ID[x.id]; })
      .sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); });
  }
  function loadLast() {
    try { return JSON.parse(localStorage.getItem(LS_LAST) || "null"); } catch (e) { return null; }
  }

  /* ---------------- storage : 실기 기록 ---------------- */
  function loadSilgiRec() {
    try { return JSON.parse(localStorage.getItem(LS_SILGI) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function saveSilgiRec(m) {
    try { localStorage.setItem(LS_SILGI, JSON.stringify(m)); } catch (e) {}
  }
  function recordSilgi(item, grade, ratio, myText, pts) {
    var m = loadSilgiRec();
    m[item.id] = { id: item.id, grade: grade, ratio: ratio, pts: (pts == null ? Math.round(item.pts * ratio) : pts), at: Date.now(), my: myText || "" };
    saveSilgiRec(m);
  }
  function silgiWrongList() {
    var m = loadSilgiRec();
    return Object.keys(m).map(function (k) { return m[k]; })
      .filter(function (x) { return SILGI_MAP[x.id] && x.grade !== "full"; })
      .sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
  }

  /* ---------------- routing ---------------- */
  function go(view) { state.view = view; render(); }
  function goTrack(track) {
    state.exam = null; state.practice = null; state.silgi = null; state.result = null; state.silgiResult = null;
    state.track = track;
    state.view = "home";
    render();
  }

  function render() {
    if (state.view !== "exam" || state.track !== "w") {
      timerEl.classList.add("hidden");
      if (!(state.view === "exam" && state.track === "w") && state.exam && state.exam.timerId) {
        clearInterval(state.exam.timerId); state.exam.timerId = null;
      }
    }
    document.body.classList.toggle("exam-mode", state.view === "exam" && state.track === "w");
    document.body.classList.toggle("track-silgi", state.track === "s");
    try {
      document.querySelectorAll("[data-track-btn]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-track-btn") === state.track);
      });
    } catch (e) {}
    main.innerHTML = viewHTML();
    window.scrollTo(0, 0);
  }

  function viewHTML() {
    if (state.view === "memorize") return memorizeHTML();
    if (state.track === "s") {
      switch (state.view) {
        case "s-exam": return silgiExamHTML();
        case "s-result": return silgiResultHTML();
        case "s-notes": return silgiNotesHTML();
        default: return silgiHomeHTML();
      }
    }
    switch (state.view) {
      case "exam": return examHTML();
      case "result": return resultHTML();
      case "practice": return practiceHTML();
      case "notes": return notesHTML();
      case "rounds": return roundsHTML();
      default: return homeHTML();
    }
  }

  /* =======================================================================
     필기 HOME
     ======================================================================= */
  function homeHTML() {
    var last = loadLast();
    var wrongN = wrongList().length;
    var ytN = YT.length;
    var totalQ = BANK.length;

    var lastHTML = "";
    if (last) {
      lastHTML =
        '<div class="panel" style="margin-top:22px">' +
          '<h3>최근 모의고사 기록 <span class="sub">' + fmtDate(last.at) + (last.title ? " · " + esc(last.title) : "") + '</span></h3>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">' +
            '<div style="display:flex;align-items:center;gap:14px">' +
              '<span class="result-badge ' + (last.passed ? "pass" : "fail") + '" style="margin:0">' + (last.passed ? "합격" : "불합격") + '</span>' +
              '<div><b style="font-size:22px;letter-spacing:-.02em">' + last.score + '점</b>' +
              '<span style="color:var(--muted);font-size:13px;margin-left:8px">' + last.correct + '/' + last.total + '문항 정답</span></div>' +
            '</div>' +
            '<button class="btn btn-outline btn-sm" data-act="start-exam">랜덤 모의고사 다시 풀기</button>' +
          '</div>' +
        '</div>';
    }

    var menu =
      '<div class="menu-grid">' +
        '<button class="menu-card" data-act="open-rounds">' +
          '<span class="badge-count">' + ALL_ROUNDS.length + '회차 · ' + totalQ + '문항</span>' +
          '<span class="icon">▤</span>' +
          '<span class="card-title">기출 회차 모의고사</span>' +
          '<span class="card-desc">2013~2017년 공개 기출 8회차와 2022~2025년 최근 회차를 연도·회차순으로 한 번에 모았습니다. 회차를 고르면 그 회차 문항을 60문항·60분으로 풉니다.</span>' +
          '<span class="go">회차 선택 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="start-exam">' +
          '<span class="badge-count">60문항 랜덤</span>' +
          '<span class="icon">◷</span>' +
          '<span class="card-title">실전 랜덤 모의고사</span>' +
          '<span class="card-desc">전 회차 + 최근 복원 기출에서 과목별로 고르게 뽑아 60문항·60분 실전처럼 풉니다.</span>' +
          '<span class="go">시험 시작 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="practice-setup">' +
          '<span class="badge-count">즉시 해설</span>' +
          '<span class="icon">✎</span>' +
          '<span class="card-title">연습 · 기출 학습</span>' +
          '<span class="card-desc">회차와 과목을 골라 한 문항씩 풀며 정답과 해설을 바로 확인합니다.</span>' +
          '<span class="go">연습 시작 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="open-notes">' +
          '<span class="badge-count">' + wrongN + '문항</span>' +
          '<span class="icon">↺</span>' +
          '<span class="card-title">오답노트</span>' +
          '<span class="card-desc">틀린 기출 문항만 모아 다시 풉니다. 회차·과목이 함께 표시됩니다.</span>' +
          '<span class="go">오답 보기 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="open-memorize">' +
          '<span class="badge-count">핵심 정리</span>' +
          '<span class="icon">◆</span>' +
          '<span class="card-title">지정수량 · 소화 암기표</span>' +
          '<span class="card-desc">제1~6류 지정수량, 유별 소화방법, 별표 17 적응성, 시설 숫자를 압축 정리합니다.</span>' +
          '<span class="go">암기표 보기 →</span>' +
        '</button>' +
      '</div>';

    return "" +
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<span class="pill"><span class="dot"></span>위험물기능장 필기 대비</span>' +
          '<span class="pill">실제 기출 ' + totalQ + '문항 수록</span>' +
        '</div>' +
        '<h1>실제 기출로,<br><em>위험물기능장 필기 CBT</em></h1>' +
        '<p class="lead">2013~2017년 공개 기출 8회차 480문항에 2022~2025년 최근 회차 복원 기출 ' + ytN + '문항을 더했습니다. 60문항 · 60분 · 60점 합격 기준, 제출 즉시 채점과 과목별 정답률.</p>' +
        '<div class="hero-stats">' +
          '<div class="hero-stat"><b>' + (ROUNDS.length * 60) + '문항</b><span>공개 기출 ' + ROUNDS.length + '회차</span></div>' +
          '<div class="hero-stat"><b>' + ytN + '문항</b><span>최근 회차 복원</span></div>' +
          '<div class="hero-stat"><b>60분</b><span>실전 카운트다운</span></div>' +
          '<div class="hero-stat"><b>60점</b><span>합격 기준(36문항)</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="section-head"><h2>학습 메뉴</h2><p>오늘 목표에 맞는 모드로 시작하세요.</p></div>' +
      menu + lastHTML +
      '<div class="panel" style="margin-top:18px">' +
        '<h3>수록 기출 회차 <span class="sub">공개 기출 + 최근 복원 회차를 연도순으로</span></h3>' +
        '<div class="round-strip">' +
          ALL_ROUNDS.map(function (r) {
            return r.kind === "round"
              ? '<button class="round-chip" data-act="start-round" data-id="' + r.id + '">' +
                  '<b>' + r.round + '회</b><span>' + r.year + '년</span></button>'
              : '<button class="round-chip restored" data-act="start-yt" data-label="' + esc(r.label) + '">' +
                  '<b>' + r.round + '회</b><span>' + r.year + '년 · 복원</span></button>';
          }).join("") +
        '</div>' +
        '<div class="memo-note" style="margin-top:14px">※ 과거 기출 문항 중 지정수량·시설 수치 등이 이후 개정된 경우 원문 정답은 그대로 두고 해설에 <b>현행 법령 참고</b> 표시를 붙였습니다. 응시 전 국가법령정보센터의 최신 조문을 확인하세요.</div>' +
      '</div>' +
      '<div class="panel">' +
        '<h3>자주 묻는 질문</h3>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 실제 기출문제 그대로인가요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">네. 필기는 2013~2017년 공개된 실제 기출 회차(54·55·56·57·58·59·60·61회) 60문항씩을 원문 순서와 보기 그대로 수록했습니다. 최근 회차(72~78회)는 공식 문제지가 공개되지 않아, 응시자 복원 CBT 문항과 기출풀이 해설을 대조해 복원한 문항을 회차 목록에 함께 두고 카드에 <b>복원</b> 표시로 구분했습니다.</p>' +
        '</details>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 오래된 기출이라 법령이 바뀐 부분은요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">법령·수치가 걸린 문항에는 해설에 “현행 법령 참고” 안내를 표시했습니다. 예를 들어 2024. 7. 31. 개정으로 제5류 지정수량이 품명별 200kg에서 위험성시험 결과에 따른 제1종 10kg·제2종 100kg으로 바뀌었습니다(TNT·테트릴 10kg, 피크린산 100kg). 시험에서는 현행 기준이 적용됩니다.</p>' +
        '</details>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 실기도 있나요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">상단 <b>실기</b> 탭에서 필답형·작업형 ' + SILGI.length + '문항을 직접 타이핑해 풀고, 모범답안·채점 키워드로 자가채점할 수 있습니다. 영역별(반응식·계산·법령·소화설비·성질·작업형) 풀이와 회차별·랜덤 실전 모의고사를 함께 제공합니다.</p>' +
        '</details>' +
        '<details style="padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 모바일에서도 쓸 수 있나요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">네. 390px 폭까지 최적화되어 있고, 답안지는 화면 아래 ‘답안지’ 버튼으로 엽니다.</p>' +
        '</details>' +
      '</div>';
  }

  /* =======================================================================
     회차 목록
     ======================================================================= */
  function roundsHTML() {
    var cards = ALL_ROUNDS.map(function (r) {
      if (r.kind === "round") {
        return '<button class="round-card" data-act="start-round" data-id="' + r.id + '">' +
          '<span class="rc-top"><b>' + r.label + '</b><span class="rc-date">' + r.date.replace(/-/g, ".") + '</span></span>' +
          '<span class="rc-mid">60문항 · 60분</span>' +
          '<span class="rc-go">응시하기 →</span>' +
        '</button>';
      }
      return '<button class="round-card yt" data-act="start-yt" data-label="' + esc(r.label) + '">' +
        '<span class="rc-top"><b>' + esc(r.label) + '</b><span class="rc-date">복원 ' + r.count + '문항</span></span>' +
        '<span class="rc-mid">복원 문항 · 시간 자동 배정</span>' +
        '<span class="rc-go">풀어보기 →</span>' +
      '</button>';
    }).join("");

    return '<div class="section-head" style="margin-top:0"><h2>기출 회차 모의고사</h2><p>' + ALL_ROUNDS.length + '회차 · ' + (ROUNDS.length * 60 + YT.length) + '문항을 연도·회차순으로 모았습니다.</p></div>' +
      '<div class="round-grid">' + cards + '</div>' +
      '<div class="memo-note">※ 54~61회는 공개 기출 원문이고, 72회 이후는 공식 문제지가 공개되지 않아 응시자 복원 CBT 문항과 기출풀이 해설을 대조해 정리한 <b>복원</b> 회차입니다. 복원 회차는 실제 시험보다 문항 수가 적을 수 있습니다.</div>' +
      '<div class="panel" style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-primary" data-act="start-exam">전 회차 랜덤 60문항</button>' +
        '<button class="btn btn-ghost" data-act="home">홈으로</button>' +
      '</div>';
  }

  /* =======================================================================
     시험
     ======================================================================= */
  function buildRandom() {
    var picked = [];
    SUBJECTS.forEach(function (s) {
      var pool = shuffle(BANK.filter(function (q) { return q.s === s.id; }));
      picked = picked.concat(pool.slice(0, 20));
    });
    return shuffle(picked);
  }

  function startExamWith(list, title, minutes) {
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    var mins = minutes || Math.max(10, Math.round(list.length * 1));
    state.exam = {
      q: list,
      title: title,
      answers: new Array(list.length).fill(null),
      flags: new Set(),
      index: 0,
      startedAt: Date.now(),
      endAt: Date.now() + mins * 60000,
      minutes: mins,
      submitted: false,
      timerId: null,
      left: mins * 60
    };
    state.track = "w";
    state.view = "exam";
    render();
    state.exam.timerId = setInterval(tick, 250);
    tick();
    timerEl.classList.remove("hidden");
  }

  function startExam() {
    startExamWith(buildRandom(), "전 회차 랜덤 모의고사", CFG.minutes);
  }
  function startRound(id) {
    var r = null;
    ROUNDS.forEach(function (x) { if (x.id === id) r = x; });
    if (!r) return;
    var list = r.qs.map(function (q) { return BY_ID[r.id + "-" + q.n]; }).filter(Boolean);
    startExamWith(list, r.year + "년 제" + r.round + "회 기출", CFG.minutes);
  }
  function startYt(label) {
    var g = null;
    YT_GROUPS.forEach(function (x) { if (x.label === label) g = x; });
    if (!g) return;
    var list = g.items.map(function (id) { return BY_ID[id]; }).filter(Boolean);
    startExamWith(list, g.label + " 복원 기출", Math.max(10, Math.round(list.length * 1.2)));
  }

  function tick() {
    var e = state.exam;
    if (!e || e.submitted) return;
    var left = Math.max(0, Math.round((e.endAt - Date.now()) / 1000));
    e.left = left;
    timerEl.textContent = fmtTime(left);
    var warnAt = Math.min(600, Math.round(e.minutes * 60 * 0.2));
    timerEl.classList.toggle("warn", left <= warnAt);
    if (left <= 0) submitExam(true);
  }

  function answeredCount(e) {
    return e.answers.filter(function (a) { return a !== null; }).length;
  }

  function examHTML() {
    var e = state.exam;
    if (!e) return homeHTML();
    timerEl.classList.remove("hidden");
    timerEl.textContent = fmtTime(e.left);
    return "" +
      '<div class="exam-top">' +
        '<div class="exam-title"><h2>' + esc(e.title || "실전 모의고사") + '</h2><span class="tag subject">' + e.q.length + '문항 · ' + e.minutes + '분</span></div>' +
        '<div class="exam-progress" id="examProgress">' + progressHTML(e) + '</div>' +
      '</div>' +
      '<div class="exam-layout">' +
        '<div id="qArea">' + questionCardHTML(e) + '</div>' +
        '<aside class="omr-panel" id="omrPanel">' + omrHTML(e) + '</aside>' +
      '</div>' +
      '<button class="omr-toggle" data-act="omr-open">답안지 <span class="cnt" id="omrToggleCnt">' + answeredCount(e) + '/' + e.q.length + '</span></button>' +
      '<div class="omr-backdrop" id="omrBackdrop" data-act="omr-close"></div>';
  }

  function progressHTML(e) {
    var done = answeredCount(e);
    var pct = Math.round(done / e.q.length * 100);
    return '<div class="progress-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="label"><span>답안 작성 ' + pct + '%</span><span>' + done + ' / ' + e.q.length + '</span></div>';
  }

  function srcBadgeHTML(q) {
    var cls = q.kind === "yt" ? "tag src-yt" : "tag src-round";
    return '<span class="' + cls + '">' + esc(q.src) + '</span>';
  }
  function lawBadgeHTML(q) {
    return q.l ? '<span class="tag law">현행 법령 참고</span>' : '';
  }

  function questionCardHTML(e) {
    var q = e.q[e.index];
    if (!q) return "";
    var picked = e.answers[e.index];
    var flagged = e.flags.has(e.index);

    var opts = q.o.map(function (text, i) {
      var cls = "option" + (picked === i ? " selected" : "");
      return '<button type="button" class="' + cls + '" data-act="exam-pick" data-i="' + i + '" aria-pressed="' + (picked === i) + '">' +
        '<span class="mark">' + (i + 1) + '</span><span>' + esc(text) + '</span></button>';
    }).join("");

    var isLast = e.index === e.q.length - 1;
    return '<div class="q-card">' +
      '<div class="q-head">' +
        '<div class="q-num"><b>' + pad2(e.index + 1) + '</b><span>/ ' + e.q.length + '</span></div>' +
        '<div class="q-tags">' +
          srcBadgeHTML(q) +
          '<span class="tag subject">' + esc(S_MAP[q.s].short) + '</span>' +
          (q.t ? '<span class="tag">' + esc(q.t) + '</span>' : '') +
          lawBadgeHTML(q) +
          '<button type="button" class="flag-btn' + (flagged ? " on" : "") + '" data-act="flag">' + (flagged ? "★ 체크됨" : "☆ 체크") + '</button>' +
        '</div>' +
      '</div>' +
      '<p class="q-text">' + nl2br(q.q) + '</p>' +
      '<div class="options" role="group" aria-label="보기">' + opts + '</div>' +
      '<div class="q-nav">' +
        '<div class="side">' +
          '<button type="button" class="btn btn-outline" data-act="prev"' + (e.index === 0 ? " disabled" : "") + '>← 이전</button>' +
        '</div>' +
        (isLast
          ? '<button type="button" class="btn btn-dark" data-act="submit">답안 제출 →</button>'
          : '<button type="button" class="btn btn-primary" data-act="next">다음 →</button>') +
      '</div>' +
    '</div>';
  }

  function omrHTML(e) {
    var done = answeredCount(e);
    var flagged = e.flags.size;
    var cells = e.q.map(function (q, i) {
      var cls = "omr-cell";
      if (e.answers[i] !== null) cls += " answered";
      if (e.flags.has(i)) cls += " flagged";
      if (i === e.index) cls += " current";
      return '<button type="button" class="' + cls + '" data-act="jump" data-n="' + i + '" aria-label="' + (i + 1) + '번 문항">' +
        (i + 1) + (e.flags.has(i) ? '<span class="dotflag"></span>' : '') + '</button>';
    }).join("");

    return '<div class="omr-head"><h3>OMR 답안지</h3><span>번호를 누르면 이동</span>' +
        '<button type="button" class="omr-close" data-act="omr-close" aria-label="답안지 닫기">✕</button></div>' +
      '<div class="omr-counts">' +
        '<div class="omr-count done"><b id="cntDone">' + done + '</b><span>풀이</span></div>' +
        '<div class="omr-count todo"><b id="cntTodo">' + (e.q.length - done) + '</b><span>미풀이</span></div>' +
        '<div class="omr-count flag"><b id="cntFlag">' + flagged + '</b><span>체크</span></div>' +
      '</div>' +
      '<div class="omr-grid">' + cells + '</div>' +
      '<div class="omr-legend"><span class="l-done"><i></i>풀이</span><span class="l-todo"><i></i>미풀이</span><span class="l-flag"><i></i>체크</span></div>' +
      '<button type="button" class="btn btn-dark omr-submit" data-act="submit">답안 제출하기</button>' +
      '<div class="omr-note">제출 즉시 채점됩니다 · 합격 60점</div>';
  }

  function syncExam() {
    var e = state.exam;
    if (!e) return;
    var area = document.getElementById("qArea");
    if (area) area.innerHTML = questionCardHTML(e);
    var omr = document.getElementById("omrPanel");
    if (omr) omr.innerHTML = omrHTML(e);
    var prog = document.getElementById("examProgress");
    if (prog) prog.innerHTML = progressHTML(e);
    var cnt = document.getElementById("omrToggleCnt");
    if (cnt) cnt.textContent = answeredCount(e) + "/" + e.q.length;
  }

  function examPick(i) {
    var e = state.exam;
    if (!e || e.submitted) return;
    e.answers[e.index] = i;
    syncExam();
  }
  function examNext() {
    var e = state.exam;
    if (!e) return;
    if (e.index < e.q.length - 1) { e.index++; syncExam(); window.scrollTo(0, 0); }
  }
  function examPrev() {
    var e = state.exam;
    if (!e) return;
    if (e.index > 0) { e.index--; syncExam(); window.scrollTo(0, 0); }
  }
  function examJump(n) {
    var e = state.exam;
    if (!e) return;
    if (n >= 0 && n < e.q.length) {
      e.index = n; syncExam(); closeOMR(); window.scrollTo(0, 0);
    }
  }
  function toggleFlag() {
    var e = state.exam;
    if (!e) return;
    if (e.flags.has(e.index)) e.flags.delete(e.index); else e.flags.add(e.index);
    syncExam();
  }
  function openOMR() {
    var p = document.getElementById("omrPanel"), b = document.getElementById("omrBackdrop");
    if (p) p.classList.add("open");
    if (b) b.classList.add("show");
  }
  function closeOMR() {
    var p = document.getElementById("omrPanel"), b = document.getElementById("omrBackdrop");
    if (p) p.classList.remove("open");
    if (b) b.classList.remove("show");
  }

  function askSubmit() {
    var e = state.exam;
    if (!e) return;
    var left = e.q.length - answeredCount(e);
    var body = left === 0
      ? e.q.length + "문항을 모두 풀었습니다. 제출하면 즉시 채점되고 답안은 수정할 수 없습니다."
      : "아직 <b>" + left + "문항</b>이 비어 있습니다. 미풀이 문항은 오답 처리됩니다.";
    if (e.flags.size > 0) body += "<br>체크한 문항이 <b>" + e.flags.size + "개</b> 있습니다.";
    openModal({
      title: "답안을 제출할까요?", body: body,
      okText: "제출하고 채점", cancelText: "계속 풀기", danger: false
    }, function () { submitExam(false); });
  }

  function submitExam(auto) {
    var e = state.exam;
    if (!e || e.submitted) return;
    e.submitted = true;
    if (e.timerId) { clearInterval(e.timerId); e.timerId = null; }
    closeOMR();

    var correct = 0;
    var stats = {};
    SUBJECTS.forEach(function (s) { stats[s.id] = { c: 0, t: 0 }; });

    e.q.forEach(function (q, i) {
      var pick = e.answers[i];
      if (!stats[q.s]) stats[q.s] = { c: 0, t: 0 };
      stats[q.s].t++;
      if (pick === q.a) { correct++; stats[q.s].c++; }
      else if (pick !== null) { addWrong(q, pick); }
    });

    var score = Math.round(correct / e.q.length * 100);
    var elapsed = Math.min(e.minutes * 60, Math.round((Date.now() - e.startedAt) / 1000));

    state.result = {
      questions: e.q, answers: e.answers.slice(), flags: Array.from(e.flags),
      correct: correct, total: e.q.length, score: score,
      passed: score >= CFG.pass, stats: stats, elapsed: elapsed,
      auto: !!auto, at: Date.now(), title: e.title
    };
    try {
      localStorage.setItem(LS_LAST, JSON.stringify({
        score: score, correct: correct, total: e.q.length,
        passed: score >= CFG.pass, at: Date.now(), title: e.title || ""
      }));
    } catch (err) {}

    state.exam = null;
    state.reviewAll = false;
    state.view = "result";
    render();
    if (auto) toast("시험 시간이 종료되어 자동 제출되었습니다.");
  }

  /* =======================================================================
     결과
     ======================================================================= */
  function resultHTML() {
    var r = state.result;
    if (!r) return homeHTML();
    var ringColor = r.passed ? "#0b7a55" : "#d92b3a";

    var rows = SUBJECTS.filter(function (s) { return (r.stats[s.id] || { t: 0 }).t > 0; }).map(function (s) {
      var st = r.stats[s.id] || { c: 0, t: 0 };
      var pct = st.t ? Math.round(st.c / st.t * 100) : 0;
      var cls = pct >= 60 ? "" : (pct >= 40 ? " mid" : " low");
      return '<div class="subject-row">' +
        '<div class="name">' + esc(s.name) + '</div>' +
        '<div class="bar"><i class="' + cls + '" style="width:' + pct + '%"></i></div>' +
        '<div class="val">' + pct + '% <small>(' + st.c + '/' + st.t + ')</small></div>' +
      '</div>';
    }).join("");

    var wrongItems = [];
    r.questions.forEach(function (q, i) {
      if (r.answers[i] === q.a) return;
      wrongItems.push(reviewItemHTML(q, i, r.answers[i], true));
    });
    var allItems = r.questions.map(function (q, i) {
      return reviewItemHTML(q, i, r.answers[i], r.answers[i] !== q.a);
    }).join("");

    var reviewBlock = state.reviewAll
      ? '<div class="panel"><h3>전체 문항 다시보기 <span class="sub">' + r.total + '문항</span></h3>' +
          '<button class="btn btn-outline btn-sm" data-act="review-all" style="margin-bottom:14px">틀린 문항만 보기</button>' +
          allItems + '</div>'
      : '<div class="panel"><h3>틀린 문항 해설 <span class="sub">' + wrongItems.length + '문항</span></h3>' +
          (wrongItems.length
            ? wrongItems.join("") + '<button class="btn btn-outline btn-sm" data-act="review-all" style="margin-top:6px">맞힌 문항까지 모두 보기</button>'
            : '<div class="empty-state" style="padding:36px 10px"><div class="big">✓</div><h3>전부 맞혔습니다</h3><p>이번 회차 오답이 없습니다. 다음 회차에 도전해 보세요.</p></div>') +
          '</div>';

    var wrongSaved = r.questions.filter(function (q, i) { return r.answers[i] !== q.a; });
    var noteSaved = r.questions.filter(function (q, i) { return r.answers[i] !== null && r.answers[i] !== q.a; });
    var blankN = r.answers.filter(function (a) { return a === null; }).length;
    var noteCount = wrongList().length;

    return '' +
      '<div class="result-hero">' +
        '<div class="score-ring" style="--pct:' + r.score + ';--ring-color:' + ringColor + '">' +
          '<div class="inner"><b>' + r.score + '</b><span>점 / 100</span></div>' +
        '</div>' +
        '<div class="result-summary">' +
          '<span class="result-badge ' + (r.passed ? "pass" : "fail") + '">' + (r.passed ? "합격" : "불합격") + '</span>' +
          '<h2>' + (r.passed ? "합격 기준을 넘었습니다" : "조금 더 다듬으면 합격입니다") + '</h2>' +
          '<p>' + (r.title ? esc(r.title) + " · " : "") + (r.passed
            ? "60점 이상으로 합격 기준을 충족했습니다. 오답만 다시 확인하면 실전에서 더 안정적입니다."
            : "합격 기준은 60점(36문항)입니다. 아래 과목별 정답률에서 취약 영역을 확인하세요.") + '</p>' +
          '<div class="result-kpis">' +
            '<div><b>' + r.correct + ' / ' + r.total + '</b><span>정답 문항</span></div>' +
            '<div><b>' + (r.total - r.correct) + '</b><span>오답 문항</span></div>' +
            '<div><b>' + fmtTime(r.elapsed) + '</b><span>소요 시간</span></div>' +
            '<div><b>' + (r.auto ? "시간 종료" : "직접 제출") + '</b><span>제출 방식</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="panel"><h3>과목별 정답률</h3>' + rows + '</div>' +
      reviewBlock +
      '<div class="panel" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between">' +
        '<div style="font-size:13px;color:var(--muted)">답안을 고른 오답 ' + noteSaved.length + '문항이 오답노트에 저장되었습니다. (미풀이 ' + blankN + '문항 제외 · 현재 오답노트 ' + noteCount + '문항)</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          (wrongSaved.length ? '<button class="btn btn-primary" data-act="retry-wrong">틀린 문제만 다시 풀기</button>' : '') +
          '<button class="btn btn-dark" data-act="start-exam">랜덤 모의고사</button>' +
          '<button class="btn btn-outline" data-act="open-rounds">회차 선택</button>' +
          '<button class="btn btn-ghost" data-act="home">홈으로</button>' +
        '</div>' +
      '</div>';
  }

  function reviewItemHTML(q, i, pick, isWrong) {
    var ans = q.o[q.a];
    var mine = (pick == null) ? "선택 안 함" : q.o[pick];
    return '<div class="review-item ' + (isWrong ? "ng" : "ok") + '">' +
      '<div class="review-head">' +
        '<div class="q"><span style="color:var(--muted);font-weight:700;margin-right:6px">' + (i + 1) + '.</span>' + esc(q.q) + '</div>' +
        '<span class="' + (isWrong ? "mark-ng" : "mark-ok") + '">' + (isWrong ? "오답" : "정답") + '</span>' +
      '</div>' +
      '<div class="review-src">' + srcBadgeHTML(q) + (q.t ? '<span class="tag">' + esc(q.t) + '</span>' : '') + lawBadgeHTML(q) + '</div>' +
      '<div class="review-ans">내 답: <b>' + esc(mine) + '</b> · 정답: <b>' + esc(ans) + '</b></div>' +
      '<div class="review-exp">' + nl2br(q.e) + '</div>' +
      (q.l ? '<div class="law-note">※ 현행 법령 개정 참고 — 출제 당시 기준입니다. 지정수량·보유공지·시설 수치 등은 이후 개정되었을 수 있으니 현행 위험물안전관리법령(시행령 별표 1, 시행규칙 별표 4·5·6·17)을 확인하세요.</div>' : '') +
    '</div>';
  }

  /* =======================================================================
     연습
     ======================================================================= */
  function practiceHTML() {
    var p = state.practice;
    if (!p || !p.queue) return practiceSetupHTML();
    if (p.index >= p.queue.length) return practiceDoneHTML();
    return practiceQuestionHTML();
  }

  function practiceSetupHTML() {
    var p = state.practice || { setupRound: "all", setupSubject: "all", setupSource: "all" };
    if (!state.practice) state.practice = p;

    var roundChips = '<button type="button" class="chip' + (p.setupRound === "all" ? " on" : "") + '" data-act="prac-round" data-v="all">전체 <span class="n">' + BANK.length + '</span></button>' +
      ALL_ROUNDS.map(function (r) {
        var v = r.kind === "yt" ? "yt:" + r.label : r.id;
        var on = p.setupRound === v ? " on" : "";
        var txt = r.round + '회' + (r.kind === "yt" ? ' 복원' : '');
        return '<button type="button" class="chip' + on + '" data-act="prac-round" data-v="' + esc(v) + '">' + esc(txt) + ' <span class="n">' + r.count + '</span></button>';
      }).join("");

    var subjectChips = '<button type="button" class="chip' + (p.setupSubject === "all" ? " on" : "") + '" data-act="prac-subject" data-v="all">전체</button>' +
      SUBJECTS.map(function (s) {
        return '<button type="button" class="chip' + (p.setupSubject === s.id ? " on" : "") + '" data-act="prac-subject" data-v="' + s.id + '">' + esc(s.short) + '</button>';
      }).join("");

    var sourceChips = '<button type="button" class="chip' + (p.setupSource === "all" ? " on" : "") + '" data-act="prac-source" data-v="all">전체 문제</button>' +
      '<button type="button" class="chip' + (p.setupSource === "wrong" ? " on" : "") + '" data-act="prac-source" data-v="wrong">오답만 <span class="n">' + wrongList().length + '</span></button>';

    var list = practiceList(p);
    var n = list.length;

    return '<div class="section-head" style="margin-top:0"><h2>연습 · 기출 학습</h2><p>한 문항씩 풀고 정답과 해설을 바로 확인합니다.</p></div>' +
      '<div class="panel">' +
        '<div class="setup-grid">' +
          '<div class="setup-box"><h4>1. 회차 선택</h4><div class="chips">' + roundChips + '</div></div>' +
          '<div class="setup-box"><h4>2. 과목 선택</h4><div class="chips">' + subjectChips + '</div></div>' +
          '<div class="setup-box"><h4>3. 문제 범위</h4><div class="chips">' + sourceChips + '</div>' +
            '<p class="hint" style="margin-top:12px">오답만 풀기는 오답노트에 저장된 문제에서 출제합니다.</p>' +
          '</div>' +
        '</div>' +
        '<div class="setup-actions">' +
          '<button type="button" class="btn btn-primary btn-lg" data-act="practice-start"' + (n === 0 ? " disabled" : "") + '>연습 시작 · ' + n + '문항</button>' +
          '<button type="button" class="btn btn-ghost" data-act="home">홈으로</button>' +
          '<span style="font-size:12.5px;color:var(--muted)">' + (n === 0 ? "조건에 맞는 문제가 없습니다." : "문제 순서는 무작위로 섞입니다.") + '</span>' +
        '</div>' +
      '</div>';
  }

  function practiceList(p) {
    var base;
    if (p.setupSource === "wrong") {
      base = wrongList().map(function (w) { return BY_ID[w.id]; }).filter(Boolean);
    } else if (p.setupRound === "all") {
      base = BANK.slice();
    } else if (p.setupRound.indexOf("yt:") === 0) {
      var label = p.setupRound.slice(3);
      base = BANK.filter(function (q) { return q.kind === "yt" && q.src.indexOf(label) >= 0; });
    } else {
      base = BANK.filter(function (q) { return q.kind === "round" && q.id.indexOf(p.setupRound + "-") === 0; });
    }
    return base.filter(function (q) { return p.setupSubject === "all" || q.s === Number(p.setupSubject); });
  }

  function practiceQuestionHTML() {
    var p = state.practice;
    var q = p.queue[p.index];
    var picked = p.picked;
    var revealed = p.revealed;
    var opts = q.o.map(function (text, i) {
      var cls = "option";
      if (revealed) {
        if (i === q.a) cls += " correct";
        else if (i === picked) cls += " wrong";
      } else if (picked === i) { cls += " selected"; }
      return '<button type="button" class="' + cls + '" data-act="prac-pick" data-i="' + i + '"' + (revealed ? " disabled" : "") + '>' +
        '<span class="mark">' + (i + 1) + '</span><span>' + esc(text) + '</span></button>';
    }).join("");

    var feedback = "";
    if (revealed) {
      var ok = picked === q.a;
      feedback = '<div class="answer-box ' + (ok ? "ok" : "ng") + '">' +
        '<div class="verdict">' + (ok ? "✓ 정답입니다" : "✕ 오답입니다") + '</div>' +
        '<div class="ans-line">정답: ' + esc(q.o[q.a]) + '</div>' +
        '<div class="exp">' + nl2br(q.e) + '</div>' +
        (q.l ? '<div class="law-note">※ 현행 법령 참고 — 출제 당시 기준이며 이후 개정될 수 있습니다. 지정수량·시설 수치는 현행 위험물안전관리법령(별표 1·17 등)을 확인하세요.</div>' : '') +
      '</div>';
    }

    return '<div class="practice-top">' +
        '<div class="exam-title"><h2>연습 학습</h2>' + srcBadgeHTML(q) + '<span class="tag subject">' + esc(S_MAP[q.s].short) + '</span></div>' +
        '<div class="practice-progress">' + (p.index + 1) + ' / ' + p.queue.length + ' · 정답 ' + p.correct + ' · 오답 ' + p.wrong + '</div>' +
      '</div>' +
      '<div class="q-card">' +
        '<div class="q-head">' +
          '<div class="q-num"><b>' + pad2(p.index + 1) + '</b><span>/ ' + p.queue.length + '</span></div>' +
          '<div class="q-tags">' + (q.t ? '<span class="tag">' + esc(q.t) + '</span>' : '') + lawBadgeHTML(q) + '</div>' +
        '</div>' +
        '<p class="q-text">' + nl2br(q.q) + '</p>' +
        '<div class="options">' + opts + '</div>' +
        feedback +
        '<div class="q-nav">' +
          '<div class="side"><button type="button" class="btn btn-outline" data-act="prac-prev"' + (p.index === 0 ? " disabled" : "") + '>← 이전</button></div>' +
          (revealed
            ? '<button type="button" class="btn btn-primary" data-act="prac-next">' + (p.index === p.queue.length - 1 ? "학습 완료" : "다음 문제 →") + '</button>'
            : '<span style="font-size:12.5px;color:var(--muted)">보기를 선택하면 정답과 해설이 표시됩니다.</span>') +
        '</div>' +
      '</div>' +
      '<div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<button class="btn btn-ghost btn-sm" data-act="practice-setup">← 조건 다시 선택</button>' +
        '<button class="btn btn-ghost btn-sm" data-act="open-notes">오답노트 보기</button>' +
      '</div>';
  }

  function practiceDoneHTML() {
    var p = state.practice;
    var total = p.queue.length;
    var pct = total ? Math.round(p.correct / total * 100) : 0;
    return '<div class="panel" style="text-align:center;padding:54px 24px">' +
        '<div style="font-size:44px;margin-bottom:10px">' + (pct >= 80 ? "🎉" : pct >= 60 ? "👍" : "📘") + '</div>' +
        '<h2 style="margin:0 0 8px;font-size:26px;letter-spacing:-.02em">학습 완료</h2>' +
        '<p style="color:var(--muted);margin:0 0 22px">' + total + '문항 중 <b style="color:var(--ink)">' + p.correct + '문항 정답</b> · 정답률 ' + pct + '%</p>' +
        '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
          '<button class="btn btn-primary" data-act="retry-this">같은 범위 다시 풀기</button>' +
          '<button class="btn btn-outline" data-act="practice-setup">조건 선택</button>' +
          '<button class="btn btn-dark" data-act="start-exam">랜덤 모의고사</button>' +
        '</div>' +
      '</div>';
  }

  function startPractice(opts) {
    var list;
    if (opts.queue) {
      list = opts.queue.slice();
    } else {
      list = practiceList({
        setupRound: opts.round || "all",
        setupSubject: opts.subject || "all",
        setupSource: opts.source || "all"
      });
    }
    if (!list.length) { toast("출제할 문제가 없습니다."); return; }
    state.practice = {
      queue: shuffle(list), index: 0, picked: null, revealed: false,
      solved: {}, correct: 0, wrong: 0,
      setupRound: opts.round || (state.practice && state.practice.setupRound) || "all",
      setupSubject: opts.subject || (state.practice && state.practice.setupSubject) || "all",
      setupSource: opts.source || (state.practice && state.practice.setupSource) || "all"
    };
    state.track = "w";
    state.view = "practice";
    render();
  }

  function pracPick(i) {
    var p = state.practice;
    if (!p || p.revealed) return;
    var q = p.queue[p.index];
    p.picked = i;
    p.revealed = true;
    if (!p.solved[p.index]) {
      var ok = (i === q.a);
      p.solved[p.index] = { picked: i, ok: ok };
      if (ok) p.correct++; else { p.wrong++; addWrong(q, i); }
    }
    renderPracticeArea();
  }
  function renderPracticeArea() { main.innerHTML = practiceHTML(); window.scrollTo(0, 0); }
  function pracNext() {
    var p = state.practice;
    if (!p) return;
    if (p.index < p.queue.length - 1) {
      p.index++;
      var rec = p.solved[p.index];
      p.picked = rec ? rec.picked : null;
      p.revealed = !!rec;
      renderPracticeArea();
    } else { p.index = p.queue.length; renderPracticeArea(); }
  }
  function pracPrev() {
    var p = state.practice;
    if (!p || p.index === 0) return;
    p.index--;
    var rec = p.solved[p.index];
    p.picked = rec ? rec.picked : null;
    p.revealed = !!rec;
    renderPracticeArea();
  }

  /* =======================================================================
     필기 오답노트
     ======================================================================= */
  function notesHTML() {
    var list = wrongList();
    if (!list.length) {
      return '<div class="section-head" style="margin-top:0"><h2>오답노트</h2><p>틀린 문제가 자동으로 모입니다.</p></div>' +
        '<div class="panel"><div class="empty-state">' +
          '<div class="big">↺</div><h3>아직 저장된 오답이 없습니다</h3>' +
          '<p>모의고사나 연습 모드에서 틀린 문제가 여기에 자동 저장됩니다.</p>' +
          '<div style="margin-top:18px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
            '<button class="btn btn-primary" data-act="open-rounds">기출 회차 선택</button>' +
            '<button class="btn btn-outline" data-act="practice-setup">연습 모드</button>' +
          '</div>' +
        '</div></div>';
    }

    var items = list.map(function (w) {
      var q = BY_ID[w.id];
      return '<div class="note-item">' +
        '<div class="meta">' +
          srcBadgeHTML(q) +
          '<span class="tag subject">' + esc(S_MAP[q.s].short) + '</span>' +
          (q.t ? '<span class="tag">' + esc(q.t) + '</span>' : '') +
          '<span class="tag" style="background:#fff6e5;color:#a86400">' + w.count + '회 오답</span>' +
          '<span style="font-size:11.5px;color:var(--muted)">' + fmtDate(w.lastAt || Date.now()) + '</span>' +
        '</div>' +
        '<div class="qtext">' + esc(q.q) + '</div>' +
        '<div class="row">' +
          '<span style="font-size:12.5px;color:var(--muted)">정답: ' + esc(q.o[q.a]) + '</span>' +
          '<span style="display:flex;gap:6px">' +
            '<button class="btn btn-outline btn-sm" data-act="note-solve" data-id="' + q.id + '">풀어보기</button>' +
            '<button class="btn btn-danger btn-sm" data-act="note-remove" data-id="' + q.id + '">삭제</button>' +
          '</span>' +
        '</div>' +
      '</div>';
    }).join("");

    return '<div class="section-head" style="margin-top:0"><h2>오답노트 <span style="color:var(--blue)">' + list.length + '</span></h2>' +
        '<p>반복 오답일수록 시험 직전에 꼭 확인하세요.</p></div>' +
      '<div class="panel" style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-primary" data-act="notes-retry">오답 전체 다시 풀기</button>' +
        '<button class="btn btn-outline" data-act="practice-setup">회차별 연습</button>' +
        '<button class="btn btn-ghost" data-act="notes-clear" style="margin-left:auto">전체 삭제</button>' +
      '</div>' +
      items;
  }

  /* =======================================================================
     실기 HOME
     ======================================================================= */
  function silgiHomeHTML() {
    var rec = loadSilgiRec();
    var done = Object.keys(rec).length;
    var wrong = silgiWrongList().length;
    var cats = SILGI_CATS.map(function (c) {
      var n = SILGI.filter(function (x) { return x.cat === c; }).length;
      return '<button class="menu-card" data-act="s-start" data-cat="' + esc(c) + '">' +
        '<span class="badge-count">' + n + '문항</span>' +
        '<span class="icon">' + (SILGI_ICON[c] || "?") + '</span>' +
        '<span class="card-title">' + esc(c) + '</span>' +
        '<span class="card-desc">' + silgiCatDesc(c) + '</span>' +
        '<span class="go">풀어보기 →</span>' +
      '</button>';
    }).join("");

    var roundCards = SILGI_ROUNDS.map(function (r) {
      return '<button class="round-card yt" data-act="s-round" data-round="' + r.round + '">' +
        '<span class="rc-top"><b>제' + r.round + '회 실기</b><span class="rc-date">' + r.count + '문항</span></span>' +
        '<span class="rc-mid">필답형 복원 문항 전체</span>' +
        '<span class="rc-go">응시하기 →</span>' +
      '</button>';
    }).join("");

    return '' +
      '<section class="hero silgi">' +
        '<div class="hero-top">' +
          '<span class="pill"><span class="dot"></span>위험물기능장 실기 대비</span>' +
          '<span class="pill">필답형 + 작업형 ' + SILGI.length + '문항</span>' +
        '</div>' +
        '<h1>직접 써 보고,<br><em>모범답안으로 채점하는 실기</em></h1>' +
        '<p class="lead">답안을 타이핑하고 모범답안·채점 키워드와 비교해 스스로 채점합니다. 반응식·계산·법령·소화설비·성질·작업형 6개 영역, 73~80회 복원 문항, 배점과 계산 과정까지.</p>' +
        '<div class="hero-stats">' +
          '<div class="hero-stat"><b>' + SILGI.length + '문항</b><span>필답·작업형</span></div>' +
          '<div class="hero-stat"><b>6영역</b><span>반응식·계산·법령·소화·성질·작업</span></div>' +
          '<div class="hero-stat"><b>' + SILGI_ROUNDS.length + '회차</b><span>복원 회차별 세트</span></div>' +
          '<div class="hero-stat"><b>' + done + '문항</b><span>내가 푼 문항</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="section-head"><h2>실전 모의고사</h2><p>실제 필답형처럼 배점을 합산해 60점 기준으로 채점합니다.</p></div>' +
      '<div class="panel" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<button class="btn btn-primary btn-lg" data-act="s-random">실기 랜덤 15문항</button>' +
        '<button class="btn btn-outline" data-act="s-random" data-n="30">실기 랜덤 30문항</button>' +
        '<button class="btn btn-outline" data-act="s-notes">실기 오답노트 <b style="color:var(--red)">' + wrong + '</b></button>' +
        '<span style="font-size:12.5px;color:var(--muted)">전 영역에서 고르게 섞어 출제합니다.</span>' +
      '</div>' +
      '<div class="section-head"><h2>회차별 실전 세트</h2><p>최근 실기 복원 문항을 회차 단위로 풀어 봅니다.</p></div>' +
      '<div class="round-grid">' + roundCards + '</div>' +
      '<div class="section-head"><h2>영역별 풀이</h2><p>시험 직전에는 계산·반응식부터 정리하세요.</p></div>' +
      '<div class="menu-grid">' + cats + '</div>' +
      '<div class="panel" style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<button class="btn btn-ghost" data-act="open-memorize">암기표 보기</button>' +
      '</div>' +
      '<div class="panel">' +
        '<h3>실기 채점은 이렇게</h3>' +
        '<div class="memo-grid2">' +
          '<div class="memo-card"><h4>1. 직접 답안 작성</h4><ul><li>반응식·계산과정·법령 숫자를 직접 타이핑합니다.</li><li>계산 문제는 식과 단위까지 쓰면 채점이 정확해집니다.</li></ul></div>' +
          '<div class="memo-card"><h4>2. 키워드 자동 대조</h4><ul><li>[모범답안 확인]을 누르면 채점 키워드가 표시됩니다.</li><li>내 답안에 포함된 키워드 수를 자동으로 세어 예상 점수를 보여줍니다.</li></ul></div>' +
          '<div class="memo-card"><h4>3. 자가채점</h4><ul><li>맞음(100%)·부분점수(50%)·틀림(0%) 중 선택합니다.</li><li>틀린 문항은 <b>실기 오답노트</b>에 자동 저장됩니다.</li></ul></div>' +
          '<div class="memo-card"><h4>4. 배점 합산</h4><ul><li>문항 배점 합계로 60점 합격 기준을 판정합니다.</li><li>실제 시험은 100점 만점 60점 이상입니다.</li></ul></div>' +
        '</div>' +
        '<div class="memo-note">※ 실기 필답형은 공식 문제지가 공개되지 않아, 공개된 복원 문항(제73~80회)과 출제 유형을 바탕으로 재구성한 문제입니다. 수치는 2024년 이후 개정 법령 기준입니다.</div>' +
      '</div>';
  }

  var SILGI_ICON = { "반응식": "≡", "계산": "∑", "법령·시설": "§", "소화설비": "◈", "성질·품명": "◆", "작업형": "⚙" };

  function silgiCatDesc(c) {
    return {
      "반응식": "제1~6류 대표 물질의 연소·분해·물 반응식을 완성합니다.",
      "계산": "지정수량 배수, 방유제, 탱크 용량, 소요단위, 소화약제량을 계산합니다.",
      "법령·시설": "안전거리·보유공지·통기관·저장소 기준 숫자를 확인합니다.",
      "소화설비": "적응성, 포소화약제, 분말약제, 포방출구를 정리합니다.",
      "성질·품명": "위험등급·품명·인화점·비중으로 물질을 식별합니다.",
      "작업형": "소화기 사용, 보호구, 작업 전 안전조치를 점검합니다.",
      "all": "전 영역에서 고르게 출제합니다."
    }[c] || "";
  }

  /* =======================================================================
     실기 풀이
     ======================================================================= */
  function startSilgi(cat, queue, count) {
    var list;
    if (queue) list = queue.slice();
    else if (cat === "all") list = shuffle(SILGI).slice(0, count || 15);
    else list = shuffle(SILGI.filter(function (x) { return x.cat === cat; }));
    if (!list.length) { toast("출제할 문제가 없습니다."); return; }
    state.silgi = {
      queue: list, index: 0, revealed: false, text: "",
      results: {}, cat: cat || "all"
    };
    state.track = "s";
    state.view = "s-exam";
    render();
  }

  function startSilgiRound(round) {
    var list = shuffle(SILGI.filter(function (x) { return silgiRoundOf(x) === Number(round); }));
    if (!list.length) { toast("해당 회차 문제가 없습니다."); return; }
    startSilgi("round", list);
  }

  function silgiExamHTML() {
    var s = state.silgi;
    if (!s) return silgiHomeHTML();
    if (s.index >= s.queue.length) return silgiResultHTML();
    var item = s.queue[s.index];
    var rec = s.results[s.index];
    var totalPts = 0, gotPts = 0;
    Object.keys(s.results).forEach(function (k) {
      totalPts += s.queue[k].pts; gotPts += s.results[k].pts;
    });

    var kwHTML = "";
    var matched = 0;
    if (s.revealed) {
      var my = norm(s.text);
      matched = item.keys.filter(function (k) { return my.indexOf(norm(k)) >= 0; }).length;
      kwHTML = '<div class="kw-box">' +
        '<div class="kw-head">채점 키워드 <b>' + matched + ' / ' + item.keys.length + '</b> 포함</div>' +
        '<div class="kws">' + item.keys.map(function (k) {
          var hit = my.indexOf(norm(k)) >= 0;
          return '<span class="kw' + (hit ? " hit" : "") + '">' + esc(k) + '</span>';
        }).join("") + '</div>' +
        '<div class="kw-note">키워드 일치율은 참고용입니다. 최종 채점은 아래 버튼으로 직접 선택하세요.</div>' +
      '</div>';
    }

    var gradeHTML = "";
    if (s.revealed && !rec) {
      gradeHTML = '<div class="grade-box">' +
        '<div class="grade-title">자가채점</div>' +
        '<div class="grade-btns">' +
          '<button class="btn btn-grade full" data-act="s-grade" data-g="full">맞음 · ' + item.pts + '점</button>' +
          '<button class="btn btn-grade part" data-act="s-grade" data-g="part">부분점수 · ' + Math.round(item.pts / 2) + '점</button>' +
          '<button class="btn btn-grade none" data-act="s-grade" data-g="none">틀림 · 0점</button>' +
        '</div>' +
      '</div>';
    } else if (rec) {
      gradeHTML = '<div class="grade-done ' + rec.grade + '">채점 완료 · ' + rec.pts + ' / ' + item.pts + '점 (' +
        ({ full: "맞음", part: "부분점수", none: "틀림" }[rec.grade]) + ')</div>';
    }

    return '<div class="practice-top">' +
        '<div class="exam-title"><h2>' + esc(item.cat) + '</h2>' +
          '<span class="tag src-yt">' + esc(item.src) + '</span>' +
          '<span class="tag subject">' + item.pts + '점</span></div>' +
        '<div class="practice-progress">' + (s.index + 1) + ' / ' + s.queue.length + ' · 득점 ' + gotPts + '점</div>' +
      '</div>' +
      '<div class="q-card silgi-card">' +
        '<div class="q-head">' +
          '<div class="q-num"><b>' + pad2(s.index + 1) + '</b><span>/ ' + s.queue.length + '</span></div>' +
          '<div class="q-tags"><span class="tag">필답형·작업형</span><span class="tag">' + item.pts + '점 배점</span></div>' +
        '</div>' +
        '<p class="q-text">' + nl2br(item.q) + '</p>' +
        '<div class="answer-area">' +
          '<label for="silgiInput">내 답안</label>' +
          '<textarea id="silgiInput" class="answer-input" rows="6" placeholder="답안을 직접 작성하세요. (반응식은 화살표 → 또는 = 사용)"' + (s.revealed ? "" : "") + '>' + esc(s.text) + '</textarea>' +
          (s.revealed
            ? '<div class="model-box"><div class="model-head">모범답안</div><div class="model-body">' + nl2br(item.model) + '</div>' +
                '<div class="model-head" style="margin-top:14px">해설</div><div class="model-body exp">' + nl2br(item.exp) + '</div></div>'
            : '<div class="text-hint">답안을 작성한 뒤 <b>[모범답안 확인]</b>을 누르세요.</div>') +
          kwHTML +
          (s.revealed && !rec ? '<div class="reveal-actions">' +
            '<button class="btn btn-outline" data-act="s-hide">답안 가리고 다시 쓰기</button>' +
          '</div>' : '') +
        '</div>' +
        gradeHTML +
        '<div class="q-nav">' +
          '<div class="side"><button type="button" class="btn btn-outline" data-act="s-prev"' + (s.index === 0 ? " disabled" : "") + '>← 이전</button></div>' +
          (rec
            ? '<button type="button" class="btn btn-primary" data-act="s-next">' + (s.index === s.queue.length - 1 ? "결과 보기" : "다음 문제 →") + '</button>'
            : (!s.revealed
              ? '<button type="button" class="btn btn-primary" data-act="s-reveal">모범답안 & 채점 키워드 확인</button>'
              : '<span class="hint-inline">채점 버튼을 선택하면 다음으로 넘어갈 수 있습니다.</span>')) +
        '</div>' +
      '</div>' +
      '<div style="margin-top:14px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
        '<button class="btn btn-ghost btn-sm" data-act="s-home">← 실기 홈</button>' +
        '<button class="btn btn-ghost btn-sm" data-act="s-notes">실기 오답노트</button>' +
      '</div>';
  }

  function silgiResultHTML() {
    if (state.silgiResult) return silgiResultHTMLInner(state.silgiResult);
    var s = state.silgi;
    if (!s) return silgiHomeHTML();
    var totalPts = 0, gotPts = 0, full = 0, part = 0, none = 0;
    s.queue.forEach(function (it, i) {
      totalPts += it.pts;
      var r = s.results[i];
      if (!r) { none++; return; }
      gotPts += r.pts;
      if (r.grade === "full") full++; else if (r.grade === "part") part++; else none++;
    });
    var score = totalPts ? Math.round(gotPts / totalPts * 100) : 0;
    state.silgiResult = { totalPts: totalPts, gotPts: gotPts, full: full, part: part, none: none, score: score, count: s.queue.length };
    return silgiResultHTMLInner(state.silgiResult);
  }

  function silgiResultHTMLInner(r) {
    var passed = r.score >= 60;
    return '<div class="result-hero">' +
        '<div class="score-ring" style="--pct:' + r.score + ';--ring-color:' + (passed ? "#0b7a55" : "#d92b3a") + '">' +
          '<div class="inner"><b>' + r.score + '</b><span>점 / 100</span></div>' +
        '</div>' +
        '<div class="result-summary">' +
          '<span class="result-badge ' + (passed ? "pass" : "fail") + '">' + (passed ? "합격권" : "보완 필요") + '</span>' +
          '<h2>실기 자가채점 결과</h2>' +
          '<p>' + r.count + '문항 · ' + r.gotPts + ' / ' + r.totalPts + '점. 실제 실기는 100점 만점 60점 이상이 합격입니다.</p>' +
          '<div class="result-kpis">' +
            '<div><b>' + r.full + '</b><span>맞음</span></div>' +
            '<div><b>' + r.part + '</b><span>부분점수</span></div>' +
            '<div><b>' + r.none + '</b><span>틀림</span></div>' +
            '<div><b>' + r.score + '점</b><span>환산 점수</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="panel" style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-primary" data-act="s-retry-wrong">틀린 문항 다시 풀기</button>' +
        '<button class="btn btn-outline" data-act="s-home">실기 홈으로</button>' +
        '<button class="btn btn-ghost" data-act="s-notes">실기 오답노트</button>' +
      '</div>';
  }

  function silgiNotesHTML() {
    var list = silgiWrongList();
    if (!list.length) {
      return '<div class="section-head" style="margin-top:0"><h2>실기 오답노트</h2><p>자가채점에서 틀림·부분점수로 기록한 문항이 모입니다.</p></div>' +
        '<div class="panel"><div class="empty-state"><div class="big">↺</div><h3>기록된 실기 오답이 없습니다</h3>' +
        '<p>실기 문제를 풀고 자가채점하면 여기에 저장됩니다.</p>' +
        '<div style="margin-top:18px"><button class="btn btn-primary" data-act="s-start" data-cat="all">실기 문제 풀기</button></div></div></div>';
    }
    var items = list.map(function (w) {
      var it = SILGI_MAP[w.id];
      return '<div class="note-item silgi">' +
        '<div class="meta">' +
          '<span class="tag subject">' + esc(it.cat) + '</span>' +
          '<span class="tag src-yt">' + esc(it.src) + '</span>' +
          '<span class="tag" style="background:#fdecec;color:#b3261e">' + (w.grade === "part" ? "부분점수" : "틀림") + ' · ' + w.pts + '/' + it.pts + '점</span>' +
          '<span style="font-size:11.5px;color:var(--muted)">' + fmtDate(w.at) + '</span>' +
        '</div>' +
        '<div class="qtext">' + nl2br(it.q) + '</div>' +
        (w.my ? '<div class="mydraft"><b>내 답안</b><br>' + nl2br(w.my) + '</div>' : '') +
        '<details class="model-fold"><summary>모범답안 · 해설 보기</summary>' +
          '<div class="model-body">' + nl2br(it.model) + '</div>' +
          '<div class="model-body exp">' + nl2br(it.exp) + '</div>' +
        '</details>' +
        '<div class="row"><span></span><span style="display:flex;gap:6px">' +
          '<button class="btn btn-outline btn-sm" data-act="s-solve" data-id="' + it.id + '">다시 풀기</button>' +
          '<button class="btn btn-danger btn-sm" data-act="s-remove" data-id="' + it.id + '">삭제</button>' +
        '</span></div>' +
      '</div>';
    }).join("");

    return '<div class="section-head" style="margin-top:0"><h2>실기 오답노트 <span style="color:var(--blue)">' + list.length + '</span></h2>' +
        '<p>계산 과정과 반응식 계수를 다시 확인하세요.</p></div>' +
      '<div class="panel" style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-primary" data-act="s-retry-wrong">오답 전체 다시 풀기</button>' +
        '<button class="btn btn-outline" data-act="s-home">실기 홈</button>' +
        '<button class="btn btn-ghost" data-act="s-clear" style="margin-left:auto">전체 삭제</button>' +
      '</div>' + items;
  }

  function silgiGrade(g) {
    var s = state.silgi;
    if (!s) return;
    var item = s.queue[s.index];
    if (s.results[s.index]) return;
    var ratio = g === "full" ? 1 : (g === "part" ? 0.5 : 0);
    var pts = Math.round(item.pts * ratio);
    s.results[s.index] = { grade: g, pts: pts };
    recordSilgi(item, g, ratio, s.text, pts);
    main.innerHTML = silgiExamHTML();
    if (g === "full") toast("채점 완료 · " + pts + "점");
    else toast("실기 오답노트에 저장했습니다.");
  }

  /* =======================================================================
     암기표
     ======================================================================= */
  function memorizeHTML() {
    var tabs = ["지정수량", "소화방법", "소화설비 적응성", "시설 숫자", "인화점·분류"];
    var tabHTML = tabs.map(function (t, i) {
      return '<button class="tab' + (state.memoTab === i ? " on" : "") + '" data-act="memo-tab" data-i="' + i + '">' + t + '</button>';
    }).join("");
    var body = "";
    if (state.memoTab === 0) body = memoSizesHTML();
    else if (state.memoTab === 1) body = memoExtinguishHTML();
    else if (state.memoTab === 2) body = memoAdaptHTML();
    else if (state.memoTab === 3) body = memoNumbersHTML();
    else body = memoFlashHTML();
    return '<div class="section-head" style="margin-top:0"><h2>지정수량 · 소화 암기표</h2><p>시험 직전 10분 정리용 핵심 표입니다.</p></div>' +
      '<div class="tabs">' + tabHTML + '</div>' + body +
      '<div style="margin-top:16px"><button class="btn btn-ghost" data-act="home">← 홈으로</button></div>';
  }

  function memoSizesHTML() {
    return '<div class="table-wrap"><table class="memo">' +
      '<thead><tr><th>유별</th><th>성질</th><th>품명</th><th>지정수량</th></tr></thead><tbody>' +
      '<tr><td class="cls" rowspan="3">제1류</td><td rowspan="3" class="sub">산화성 고체</td><td>아염소산염류 · 염소산염류 · 과염소산염류 · 무기과산화물</td><td class="c num">50kg</td></tr>' +
      '<tr><td>브로민산염류 · 질산염류 · 아이오딘산염류</td><td class="c num">300kg</td></tr>' +
      '<tr><td>과망가니즈산염류 · 다이크로뮴산염류</td><td class="c num">1,000kg</td></tr>' +
      '<tr><td class="cls" rowspan="3">제2류</td><td rowspan="3" class="sub">가연성 고체</td><td>황화린 · 적린 · 황</td><td class="c num">100kg</td></tr>' +
      '<tr><td>철분 · 금속분 · 마그네슘</td><td class="c num">500kg</td></tr>' +
      '<tr><td>인화성 고체</td><td class="c num">1,000kg</td></tr>' +
      '<tr><td class="cls" rowspan="4">제3류</td><td rowspan="4" class="sub">자연발화성 물질<br>및 금수성 물질</td><td>칼륨 · 나트륨 · 알킬알루미늄 · 알킬리튬</td><td class="c num">10kg</td></tr>' +
      '<tr><td>황린</td><td class="c num">20kg</td></tr>' +
      '<tr><td>알칼리금속(칼륨·나트륨 제외) · 알칼리토금속 · 유기금속화합물</td><td class="c num">50kg</td></tr>' +
      '<tr><td>금속의 수소화물 · 금속의 인화물 · 칼슘·알루미늄의 탄화물</td><td class="c num">300kg</td></tr>' +
      '<tr class="hi"><td class="cls" rowspan="5">제4류</td><td rowspan="5" class="sub">인화성 액체</td><td>특수인화물</td><td class="c num">50L</td></tr>' +
      '<tr class="hi"><td>제1석유류 — 비수용성 / 수용성</td><td class="c num">200L / 400L</td></tr>' +
      '<tr class="hi"><td>알코올류</td><td class="c num">400L</td></tr>' +
      '<tr><td>제2석유류 — 비수용성 / 수용성</td><td class="c num">1,000L / 2,000L</td></tr>' +
      '<tr><td>제3석유류 — 비수용성 / 수용성 &nbsp;·&nbsp; 제4석유류 &nbsp;·&nbsp; 동식물유류</td><td class="c num">2,000L / 4,000L<br>6,000L · 10,000L</td></tr>' +
      '<tr><td class="cls" rowspan="2">제5류</td><td rowspan="2" class="sub">자기반응성 물질</td><td>제1종 — 위험성시험 결과 제1종으로 판정된 것 (예: TNT·테트릴)</td><td class="c num">10kg</td></tr>' +
      '<tr><td>제2종 — 위험성시험 결과 제2종으로 판정된 것 (예: 피크린산, 나이트로·아조화합물 등)</td><td class="c num">100kg</td></tr>' +
      '<tr><td class="cls">제6류</td><td class="sub">산화성 액체</td><td>과염소산 · 과산화수소(36중량% 이상) · 질산(비중 1.49 이상)</td><td class="c num">300kg</td></tr>' +
      '</tbody></table></div>' +
      '<div class="memo-note">※ <b>위험물안전관리법 시행령 [별표 1]</b> 기준(2024. 7. 31. 개정 반영). 2024년 개정으로 제5류 지정수량은 품명별 일괄 수량(200kg) 대신 <b>위험성시험 결과에 따른 제1종 10kg·제2종 100kg</b>으로 바뀌었습니다. 예를 들어 TNT·테트릴은 제1종(10kg), 피크린산은 제2종(100kg)입니다.<br>' +
      '※ 제1석유류 수용성 액체는 400L(비수용성 200L의 2배)이며 알코올류도 400L입니다.</div>';
  }

  function memoExtinguishHTML() {
    var rows = [
      ["제1류", "산화성 고체", "다량의 물로 냉각소화", "알칼리금속의 과산화물은 물 금지 → 마른 모래·탄산수소염류 분말"],
      ["제2류", "가연성 고체", "물·포로 냉각·질식", "마그네슘·금속분·철분은 물 금지 → 마른 모래·건조사·팽창질석"],
      ["제3류", "자연발화성·금수성", "마른 모래·건조사·팽창질석·탄산수소염류 분말", "물·포 절대 금지 (물과 반응해 발화·가스 발생)"],
      ["제4류", "인화성 액체", "포소화설비로 유면을 덮어 질식·냉각, 물분무·이산화탄소·분말", "봉상주수 금지(유면 확산). 수용성은 내알코올포"],
      ["제5류", "자기반응성", "다량의 물로 냉각소화", "스스로 산소를 공급하므로 질식소화 곤란"],
      ["제6류", "산화성 액체", "다량의 물로 희석·냉각", "물과 접촉 시 발열·비산 주의, 유기물과 격리"]
    ];
    var html = rows.map(function (r) {
      return '<tr><td class="cls">' + r[0] + '</td><td class="sub">' + r[1] + '</td><td>' + r[2] + '</td><td class="sub">' + r[3] + '</td></tr>';
    }).join("");
    return '<div class="table-wrap"><table class="memo"><thead><tr><th>유별</th><th>성질</th><th>소화 방법</th><th>주의</th></tr></thead><tbody>' + html + '</tbody></table></div>' +
      '<div class="memo-grid2" style="margin-top:16px">' +
        '<div class="memo-card"><h4>소화 4원리</h4><ul>' +
          '<li><b>냉각</b> — 물, 이산화탄소</li><li><b>질식</b> — 포, 이산화탄소, 불활성가스</li>' +
          '<li><b>제거</b> — 가연물 차단</li><li><b>억제(부촉매)</b> — 분말, 할로젠화합물</li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>시험 단골 포인트</h4><ul>' +
          '<li>금수성 물질 = <b>물기엄금(청색 표지)</b></li>' +
          '<li>제4류 = <b>화기엄금(적색 표지)</b></li>' +
          '<li>황린은 물속 저장 — 물로 소화 가능</li>' +
          '<li>제1종 분말(NaHCO3) 식용유 화재 = 비누화 소화</li>' +
        '</ul></div>' +
      '</div>';
  }

  function memoAdaptHTML() {
    function cell(v) {
      if (v === "o") return '<td class="c"><span class="yes">○</span></td>';
      if (v === "x") return '<td class="c"><span class="no">✗</span></td>';
      if (v === "a") return '<td class="c"><span class="part">△</span></td>';
      if (v === "p") return '<td class="c"><span class="part">△*</span></td>';
      return '<td class="c"><span class="no">—</span></td>';
    }
    var head = '<thead><tr><th>소화설비</th><th>건축물·<br>공작물</th><th>전기<br>설비</th><th>제1류</th><th>제2류</th><th>제3류</th><th>제4류</th><th>제5류</th><th>제6류</th></tr></thead>';
    var rows = [
      ["옥내·옥외소화전설비", ["o", "x", "o*", "o*", "o*", "x", "o", "o"]],
      ["스프링클러설비", ["o", "x", "o*", "o*", "o*", "a", "o", "o"]],
      ["물분무소화설비", ["o", "o", "o*", "o*", "o*", "o", "o", "o"]],
      ["포소화설비", ["o", "x", "o*", "o*", "o*", "o", "o", "o"]],
      ["불활성가스소화설비", ["x", "o", "x", "p", "x", "o", "x", "x"]],
      ["할로젠화합물소화설비", ["x", "o", "x", "p", "x", "o", "x", "x"]]
    ];
    var body = rows.map(function (r) {
      return '<tr><td class="cls" style="font-weight:700">' + r[0] + '</td>' + r[1].map(cell).join("") + '</tr>';
    }).join("");
    return '<div class="table-wrap"><table class="memo" style="min-width:660px">' + head + '<tbody>' + body + '</tbody></table></div>' +
      '<div class="memo-note">※ 시행규칙 <b>[별표 17] 4. 소화설비의 적응성</b> 요약. <b>○</b> 적응 / <b>✗</b> 부적응 / <b>△</b> 조건부.<br>' +
      '<b>*</b> 제1류 중 알칼리금속의 과산화물, 제2류 중 철분·금속분·마그네슘, 제3류 중 금수성 물질은 물 계열·포에도 적응성이 없습니다(✗).<br>' +
      '△ 스프링클러는 인화점 38℃ 이상 등 살수밀도 기준 충족 시 제4류에 적응. <b>△*</b> 불활성가스·할로젠화합물은 제2류 중 <b>인화성고체</b>에만 적응.</div>';
  }

  function memoNumbersHTML() {
    return '<div class="memo-grid2">' +
      '<div class="memo-card"><h4>제조소 안전거리</h4><ul>' +
        '<li>학교·병원·300명 이상 공연장 등 <b>30m</b></li><li>지정문화재 <b>50m</b></li>' +
        '<li>고압가스·LPG·도시가스 시설 <b>20m</b></li><li>주거용 건축물 <b>10m</b></li>' +
        '<li>특고압가공전선 7,000V 초과~35,000V 이하 <b>3m</b>, 35,000V 초과 <b>5m</b></li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>보유공지</h4><ul>' +
        '<li>제조소: 10배 이하 <b>3m</b> / 10배 초과 <b>5m</b></li>' +
        '<li>옥외탱크: 500배 이하 3m / ~1,000배 5m / ~2,000배 9m</li>' +
        '<li>옥외탱크: ~3,000배 12m / ~4,000배 15m / 4,000배 초과 탱크 지름·높이 중 큰 값</li>' +
        '<li>간이탱크 옥외 <b>1m</b> / 옥내탱크 벽 간격 <b>0.5m</b></li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>탱크·용량</h4><ul>' +
        '<li>옥내탱크저장소: 지정수량의 <b>40배</b> 이하(제4석유류·동식물유류 외 제4류는 20,000L)</li>' +
        '<li>간이저장탱크 <b>600L</b> 이하, 저장소당 3기</li>' +
        '<li>공간용적: 내용적의 <b>5/100~10/100</b></li>' +
        '<li>옥외탱크 방유제: 2기 이상 최대 탱크의 <b>110%</b> / 제조소 취급탱크 50%+10%</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>소방시설 숫자</h4><ul>' +
        '<li>옥내소화전: 수평거리 <b>25m</b>, 수원 <b>7.8㎥</b>×최대 5개</li>' +
        '<li>옥외소화전: <b>40m</b>, <b>13.5㎥</b>×최대 4개</li>' +
        '<li>물분무: 20L/㎡·min, 30분 / 스프링클러 80L/min, 30분</li>' +
        '<li>소요단위: 위험물 <b>지정수량 10배</b> = 1 / 제조소 내화 100㎡·일반 50㎡</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>법령 숫자</h4><ul>' +
        '<li>정기점검 <b>연 1회</b> 이상, 결과 <b>30일</b> 내 제출·3년 보존</li>' +
        '<li>예방규정: 제조소 10배 / 옥외저장소 100배 / 옥내저장소 150배 / 옥외탱크 200배</li>' +
        '<li>통기관: 개구부 1m·지면 4m·인화점 40℃ 미만은 경계 1.5m</li>' +
        '<li>급기구: 150㎡마다 800㎠ 이상, 인화방지망</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>운반 숫자</h4><ul>' +
        '<li>겹쳐 쌓는 높이 <b>3m</b> 이하</li><li>액체 수납률 <b>98%</b> / 고체 <b>95%</b></li>' +
        '<li>알킬알루미늄등 <b>90%</b></li><li>플라스틱 내장용기 최대 <b>10L</b></li>' +
      '</ul></div>' +
      '</div>' +
      '<div class="memo-note">※ 2024년 7월 31일 개정 위험물안전관리법령 기준입니다. 응시 전 국가법령정보센터에서 최신 조문을 확인하세요.</div>';
  }

  function memoFlashHTML() {
    var rows = [
      ["특수인화물", "발화점 100℃ 이하 또는 인화점 -20℃ 이하·비점 40℃ 이하", "이황화탄소, 다이에틸에테르"],
      ["제1석유류", "인화점 21℃ 미만", "휘발유(-43℃), 아세톤(-18℃), 벤젠(-11℃)"],
      ["알코올류", "탄소 1~3개 포화 1가 알코올", "메탄올(11℃), 에탄올(13℃)"],
      ["제2석유류", "인화점 21℃ 이상 70℃ 미만", "등유(40℃), 경유(50~60℃), 아세트산(39℃)"],
      ["제3석유류", "인화점 70℃ 이상 200℃ 미만", "중유(80~100℃), 아닐린, 크레오소트유"],
      ["제4석유류", "인화점 200℃ 이상 250℃ 미만", "기어유, 실린더유"],
      ["동식물유류", "인화점 250℃ 미만", "콩기름, 아마인유 등"]
    ];
    var body = rows.map(function (r) {
      return '<tr><td class="cls">' + r[0] + '</td><td>' + r[1] + '</td><td class="sub">' + r[2] + '</td></tr>';
    }).join("");
    return '<div class="table-wrap"><table class="memo"><thead><tr><th>품명</th><th>정의(인화점 기준)</th><th>대표 물질(인화점)</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="memo-grid2" style="margin-top:16px">' +
        '<div class="memo-card"><h4>인화점 vs 발화점</h4><ul>' +
          '<li><b>인화점</b> — 점화원이 있을 때 증기가 불꽃을 일으키는 최저 온도</li>' +
          '<li><b>발화점</b> — 점화원 없이 스스로 타는 최저 온도</li>' +
          '<li>항상 <b>발화점 &gt; 인화점</b></li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>제5류·제6류 기준</h4><ul>' +
          '<li>제5류 제1종: 위험성시험 결과 제1종 판정(TNT·테트릴 등) <b>10kg</b></li>' +
          '<li>제5류 제2종: 위험성시험 결과 제2종 판정(피크린산 등) <b>100kg</b></li>' +
          '<li>과산화수소 <b>36중량% 이상</b> / 질산 비중 <b>1.49 이상</b></li>' +
        '</ul></div>' +
      '</div>' +
      '<div class="memo-note">※ 인화점 수치는 문헌에 따라 ±2℃ 정도 차이가 있습니다. 시험에서는 ‘21℃ / 70℃ / 200℃ / 250℃’ 구간 경계가 핵심입니다.</div>';
  }

  /* =======================================================================
     MODAL
     ======================================================================= */
  function openModal(opt, cb) {
    modalCallback = cb;
    modalRoot.innerHTML = '<div class="modal-backdrop" data-act="modal-backdrop">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(opt.title) + '">' +
        '<h3>' + esc(opt.title) + '</h3>' +
        '<p>' + (opt.body || "") + '</p>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-outline" data-act="modal-cancel">' + esc(opt.cancelText || "취소") + '</button>' +
          '<button class="btn ' + (opt.danger ? "btn-danger" : "btn-primary") + '" data-act="modal-ok">' + esc(opt.okText || "확인") + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }
  function closeModal() { modalRoot.innerHTML = ""; modalCallback = null; }

  /* =======================================================================
     EVENTS
     ======================================================================= */
  function confirmLeave(cb) {
    if (state.track === "w" && state.view === "exam" && state.exam && !state.exam.submitted) {
      openModal({
        title: "시험을 중단할까요?",
        body: "지금 나가면 작성한 답안이 사라집니다.",
        okText: "중단하고 나가기", cancelText: "계속 풀기", danger: true
      }, function () {
        if (state.exam.timerId) clearInterval(state.exam.timerId);
        state.exam = null; cb();
      });
    } else cb();
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-act]") : null;
    if (!t) return;
    var act = t.getAttribute("data-act");

    switch (act) {
      case "home":
        confirmLeave(function () {
          state.practice = null; state.silgi = null; state.track = "w"; state.view = "home"; render();
        });
        break;
      case "open-rounds":
        state.view = "rounds"; state.track = "w"; render();
        break;
      case "open-yt":
        state.view = "rounds"; state.track = "w"; render();
        break;
      case "start-round":
        startRound(t.getAttribute("data-id"));
        break;
      case "start-yt":
        startYt(t.getAttribute("data-label"));
        break;
      case "start-exam":
        startExam();
        break;
      case "exam-pick":
        examPick(parseInt(t.getAttribute("data-i"), 10));
        break;
      case "prev": examPrev(); break;
      case "next": examNext(); break;
      case "flag": toggleFlag(); break;
      case "jump": examJump(parseInt(t.getAttribute("data-n"), 10)); break;
      case "submit": askSubmit(); break;
      case "omr-open": openOMR(); break;
      case "omr-close": closeOMR(); break;
      case "review-all":
        state.reviewAll = !state.reviewAll; render(); break;
      case "retry-wrong":
        if (state.result) {
          var wq = state.result.questions.filter(function (q, i) { return state.result.answers[i] !== q.a; });
          startPractice({ queue: wq });
        }
        break;
      case "practice-setup":
        state.practice = state.practice ? {
          setupRound: state.practice.setupRound || "all",
          setupSubject: state.practice.setupSubject || "all",
          setupSource: state.practice.setupSource || "all"
        } : { setupRound: "all", setupSubject: "all", setupSource: "all" };
        state.track = "w"; go("practice");
        break;
      case "prac-round":
        state.practice.setupRound = t.getAttribute("data-v");
        state.practice.setupSource = "all";
        renderPracticeArea();
        break;
      case "prac-subject":
        state.practice.setupSubject = t.getAttribute("data-v") === "all" ? "all" : parseInt(t.getAttribute("data-v"), 10);
        renderPracticeArea();
        break;
      case "prac-source":
        state.practice.setupSource = t.getAttribute("data-v");
        renderPracticeArea();
        break;
      case "practice-start":
        startPractice({
          round: state.practice.setupRound,
          subject: state.practice.setupSubject,
          source: state.practice.setupSource
        });
        break;
      case "prac-pick":
        pracPick(parseInt(t.getAttribute("data-i"), 10));
        break;
      case "prac-next": pracNext(); break;
      case "prac-prev": pracPrev(); break;
      case "retry-this":
        var cur = state.practice;
        startPractice({ queue: cur.queue, round: cur.setupRound, subject: cur.setupSubject, source: cur.setupSource });
        break;
      case "open-notes":
        state.track = "w"; go("notes"); break;
      case "note-remove":
        removeWrong(t.getAttribute("data-id")); render(); toast("오답노트에서 삭제했습니다."); break;
      case "note-solve":
        var q = BY_ID[t.getAttribute("data-id")];
        if (q) startPractice({ queue: [q] });
        break;
      case "notes-retry":
        var list = wrongList().map(function (w) { return BY_ID[w.id]; }).filter(Boolean);
        if (list.length) startPractice({ queue: list });
        break;
      case "notes-clear":
        openModal({
          title: "오답노트를 모두 삭제할까요?",
          body: "저장된 오답 " + wrongList().length + "문항이 삭제되며 되돌릴 수 없습니다.",
          okText: "모두 삭제", cancelText: "취소", danger: true
        }, function () { saveWrongMap({}); render(); toast("오답노트를 비웠습니다."); });
        break;
      case "open-memorize":
        go("memorize"); break;
      case "memo-tab":
        state.memoTab = parseInt(t.getAttribute("data-i"), 10); render(); break;

      /* 실기 */
      case "s-start":
        startSilgi(t.getAttribute("data-cat") || "all");
        break;
      case "s-random":
        startSilgi("all", null, parseInt(t.getAttribute("data-n"), 10) || 15);
        break;
      case "s-round":
        startSilgiRound(t.getAttribute("data-round"));
        break;
      case "s-reveal": {
        var ta = document.getElementById("silgiInput");
        if (ta) state.silgi.text = ta.value;
        state.silgi.revealed = true;
        main.innerHTML = silgiExamHTML();
        break;
      }
      case "s-hide":
        state.silgi.revealed = false;
        main.innerHTML = silgiExamHTML();
        break;
      case "s-grade":
        var ta2 = document.getElementById("silgiInput");
        if (ta2) state.silgi.text = ta2.value;
        silgiGrade(t.getAttribute("data-g"));
        break;
      case "s-next":
        state.silgi.index++;
        state.silgi.revealed = false;
        state.silgi.text = "";
        main.innerHTML = silgiExamHTML();
        window.scrollTo(0, 0);
        break;
      case "s-prev":
        if (state.silgi.index > 0) {
          state.silgi.index--;
          state.silgi.revealed = false;
          state.silgi.text = "";
          main.innerHTML = silgiExamHTML();
        }
        break;
      case "s-home":
        state.silgi = null; state.silgiResult = null; state.track = "s"; state.view = "home"; render();
        break;
      case "s-notes":
        state.track = "s"; state.view = "s-notes"; render(); break;
      case "s-remove":
        var mm = loadSilgiRec(); delete mm[t.getAttribute("data-id")]; saveSilgiRec(mm);
        render(); toast("실기 오답노트에서 삭제했습니다.");
        break;
      case "s-clear":
        openModal({
          title: "실기 오답노트를 모두 삭제할까요?",
          body: "저장된 실기 오답 " + silgiWrongList().length + "문항이 삭제되며 되돌릴 수 없습니다.",
          okText: "모두 삭제", cancelText: "취소", danger: true
        }, function () { saveSilgiRec({}); render(); toast("실기 오답노트를 비웠습니다."); });
        break;
      case "s-retry-wrong":
        var wl = silgiWrongList().map(function (x) { return SILGI_MAP[x.id]; }).filter(Boolean);
        if (wl.length) { state.silgiResult = null; startSilgi("all", wl); }
        else toast("다시 풀 실기 오답이 없습니다.");
        break;
      case "s-solve":
        var one = SILGI_MAP[t.getAttribute("data-id")];
        if (one) { state.silgiResult = null; startSilgi("all", [one]); }
        break;

      case "track-w":
        confirmLeave(function () { goTrack("w"); });
        break;
      case "track-s":
        confirmLeave(function () { goTrack("s"); });
        break;

      case "modal-ok":
        var cb = modalCallback; closeModal(); if (cb) cb();
        break;
      case "modal-cancel":
      case "modal-backdrop":
        closeModal(); break;
      default: break;
    }
  });

  // textarea 입력값 보존
  document.addEventListener("input", function (ev) {
    if (ev.target && ev.target.id === "silgiInput" && state.silgi) {
      state.silgi.text = ev.target.value;
    }
  });

  document.getElementById("brandBtn").addEventListener("click", function () {
    confirmLeave(function () {
      state.practice = null; state.silgi = null; state.track = "w"; state.view = "home"; render();
    });
  });
  document.getElementById("homeBtn").addEventListener("click", function () {
    confirmLeave(function () {
      state.practice = null; state.silgi = null; state.view = "home"; render();
    });
  });

  document.addEventListener("keydown", function (ev) {
    if (state.track !== "w" || state.view !== "exam" || !state.exam) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if (["1", "2", "3", "4"].indexOf(ev.key) >= 0) {
      ev.preventDefault(); examPick(parseInt(ev.key, 10) - 1);
    } else if (ev.key === "ArrowRight") { ev.preventDefault(); examNext(); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); examPrev(); }
    else if (ev.key === "f" || ev.key === "F") { ev.preventDefault(); toggleFlag(); }
  });

  window.addEventListener("beforeunload", function (ev) {
    if (state.track === "w" && state.view === "exam" && state.exam && !state.exam.submitted) {
      ev.preventDefault(); ev.returnValue = "";
    }
  });

  /* ---------------- boot ---------------- */
  (function validate() {
    var ids = {};
    BANK.forEach(function (q) {
      if (ids[q.id]) console.warn("duplicate id", q.id);
      ids[q.id] = 1;
      if (!q.o || q.o.length !== 4) console.warn("option count", q.id);
      if (!(q.a >= 0 && q.a < 4)) console.warn("answer index", q.id);
      if (!q.q) console.warn("empty question", q.id);
    });
    SILGI.forEach(function (x) {
      if (!x.model || !x.keys || !x.keys.length) console.warn("silgi incomplete", x.id);
    });
  })();

  render();
})();
