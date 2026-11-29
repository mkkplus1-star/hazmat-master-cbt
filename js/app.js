/* =========================================================================
   위험물기능장 필기 CBT — app.js
   ========================================================================= */
(function () {
  "use strict";

  var BANK = (window.HM_BANK || []).slice();

  /* 보기 순서를 문항별로 고정 셔플해 정답 위치가 한쪽으로 몰리지 않게 한다.
     (id 기반 시드라 새로고침해도 같은 순서가 유지된다) */
  (function balanceOptions() {
    function seedOf(str) {
      var h = 2166136261;
      for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    }
    function rng(seed) {
      var a = seed;
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    BANK.forEach(function (q) {
      var rnd = rng(seedOf(q.id));
      var perm = [0, 1, 2, 3];
      for (var i = 3; i > 0; i--) {
        var j = Math.floor(rnd() * (i + 1));
        var tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
      }
      var oldO = q.o.slice();
      var oldA = q.a;
      q.o = perm.map(function (k) { return oldO[k]; });
      q.a = perm.indexOf(oldA);
    });
  })();
  var SUBJECTS = [
    { id: 1, name: "화재이론 및 화재예방", short: "화재이론" },
    { id: 2, name: "위험물의 성질 및 취급", short: "성질·취급" },
    { id: 3, name: "위험물 제조소등 시설기준", short: "시설기준" },
    { id: 4, name: "소화설비 및 소방관계법령", short: "소화·법령" },
    { id: 5, name: "공업경영에 관한 사항", short: "공업경영" }
  ];
  var S_MAP = {};
  SUBJECTS.forEach(function (s) { S_MAP[s.id] = s; });

  var CFG = { count: 60, perSubject: 12, minutes: 60, pass: 60 };
  var LS_WRONG = "hmcbt.wrong.v1";
  var LS_LAST = "hmcbt.last.v1";

  var main = document.getElementById("main");
  var timerEl = document.getElementById("timer");
  var toastWrap = document.getElementById("toastWrap");
  var modalRoot = document.getElementById("modalRoot");

  var state = {
    view: "home",
    exam: null,
    result: null,
    practice: null,
    memoTab: 0,
    reviewAll: false
  };
  var modalCallback = null;

  /* ---------------- utils ---------------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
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
  function subjectQuestions(sid) {
    return BANK.filter(function (q) { return q.s === sid; });
  }
  function byId(id) {
    for (var i = 0; i < BANK.length; i++) if (BANK[i].id === id) return BANK[i];
    return null;
  }
  function bySubjectCounts() {
    var c = {};
    SUBJECTS.forEach(function (s) { c[s.id] = subjectQuestions(s.id).length; });
    return c;
  }
  function toast(msg) {
    var d = document.createElement("div");
    d.className = "toast";
    d.textContent = msg;
    toastWrap.appendChild(d);
    setTimeout(function () { d.remove(); }, 2400);
  }

  /* ---------------- storage ---------------- */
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
      .filter(function (x) { return !!byId(x.id); })
      .sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); });
  }
  function loadLast() {
    try { return JSON.parse(localStorage.getItem(LS_LAST) || "null"); } catch (e) { return null; }
  }

  /* ---------------- routing ---------------- */
  function go(view) {
    state.view = view;
    render();
  }

  function render() {
    if (state.view !== "exam") {
      timerEl.classList.add("hidden");
      if (state.exam && state.exam.timerId) { clearInterval(state.exam.timerId); state.exam.timerId = null; }
    }
    document.body.classList.toggle("exam-mode", state.view === "exam");
    main.innerHTML = viewHTML();
    window.scrollTo(0, 0);
  }

  function viewHTML() {
    switch (state.view) {
      case "exam": return examHTML();
      case "result": return resultHTML();
      case "practice": return practiceHTML();
      case "notes": return notesHTML();
      case "memorize": return memorizeHTML();
      default: return homeHTML();
    }
  }

  /* =======================================================================
     HOME
     ======================================================================= */
  function homeHTML() {
    var counts = bySubjectCounts();
    var last = loadLast();
    var wrongN = wrongList().length;

    var lastHTML = "";
    if (last) {
      lastHTML =
        '<div class="panel" style="margin-top:22px">' +
          '<h3>최근 모의고사 기록 <span class="sub">' + fmtDate(last.at) + '</span></h3>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">' +
            '<div style="display:flex;align-items:center;gap:14px">' +
              '<span class="result-badge ' + (last.passed ? "pass" : "fail") + '" style="margin:0">' + (last.passed ? "합격" : "불합격") + '</span>' +
              '<div><b style="font-size:22px;letter-spacing:-.02em">' + last.score + '점</b>' +
              '<span style="color:var(--muted);font-size:13px;margin-left:8px">' + last.correct + '/' + last.total + '문항 정답</span></div>' +
            '</div>' +
            '<button class="btn btn-outline btn-sm" data-act="start-exam">다시 응시하기</button>' +
          '</div>' +
        '</div>';
    }

    var menu =
      '<div class="menu-grid">' +
        '<button class="menu-card" data-act="start-exam">' +
          '<span class="badge-count">60문항</span>' +
          '<span class="icon">◷</span>' +
          '<span class="card-title">실전 모의고사</span>' +
          '<span class="card-desc">5개 영역에서 12문항씩 랜덤 출제. 60분 타이머와 OMR 답안지로 실제 시험처럼 풀고 즉시 채점받습니다.</span>' +
          '<span class="go">시험 시작 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="practice-setup">' +
          '<span class="badge-count">즉시 해설</span>' +
          '<span class="icon">✎</span>' +
          '<span class="card-title">연습 · 기출유형 학습</span>' +
          '<span class="card-desc">영역을 골라 한 문항씩 풀며 정답과 상세 해설을 바로 확인합니다. 틀린 문제는 자동 저장됩니다.</span>' +
          '<span class="go">연습 시작 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="open-notes">' +
          '<span class="badge-count">' + wrongN + '문항</span>' +
          '<span class="icon">↺</span>' +
          '<span class="card-title">오답노트</span>' +
          '<span class="card-desc">틀린 문제만 모아 다시 풀 수 있습니다. 반복 오답은 횟수로 표시되어 취약 영역을 바로 알 수 있습니다.</span>' +
          '<span class="go">오답 보기 →</span>' +
        '</button>' +
        '<button class="menu-card" data-act="open-memorize">' +
          '<span class="badge-count">핵심 정리</span>' +
          '<span class="icon">▤</span>' +
          '<span class="card-title">지정수량 · 소화 암기표</span>' +
          '<span class="card-desc">제1~6류 지정수량, 유별 소화방법, 소화설비 적응성, 시설 숫자를 시험 직전에 압축 정리합니다.</span>' +
          '<span class="go">암기표 보기 →</span>' +
        '</button>' +
      '</div>' +
      '<div class="info-strip" style="margin-top:14px">' +
        '<div><span>STEP 1</span><b>실전 모의고사로 현재 실력 확인</b></div>' +
        '<div><span>STEP 2</span><b>영역별 정답률로 취약점 파악</b></div>' +
        '<div><span>STEP 3</span><b>연습 모드·오답노트로 보완</b></div>' +
        '<div><span>STEP 4</span><b>암기표로 숫자 마무리</b></div>' +
      '</div>';

    var examInfo =
      '<div class="section-head"><h2>시험 정보</h2><p>2026년 기준 · Q-Net 공고 확인 권장</p></div>' +
      '<div class="info-strip">' +
        '<div><span>필기 검정방법</span><b>객관식 4지택일 60문항 · 60분</b></div>' +
        '<div><span>합격 기준</span><b>100점 만점 60점 이상(36문항)</b></div>' +
        '<div><span>출제 영역</span><b>화재이론 · 성질취급 · 시설기준 · 소화설비·법령 · 공업경영</b></div>' +
        '<div><span>실기</span><b>위험물취급 실무 · 필답형 2시간</b></div>' +
      '</div>' +
      '<div class="panel" style="margin-top:18px">' +
        '<h3>위험물기능장 필기, 이렇게 출제됩니다</h3>' +
        '<div class="memo-grid2">' +
          '<div class="memo-card"><h4>1. 화재이론 및 화재예방</h4><ul>' +
            '<li>연소 3요소, <b>인화점·발화점</b>, 연소범위와 위험도</li>' +
            '<li>분진폭발·BLEVE·증기운폭발, 화재 분류(A·B·C·D)</li>' +
            '<li>일반화학(몰·기체법칙·산화환원), 유체역학(베르누이·레이놀즈수)</li>' +
          '</ul></div>' +
          '<div class="memo-card"><h4>2. 위험물의 성질 및 취급</h4><ul>' +
            '<li>제1~6류 <b>품명과 지정수량</b> — 매 회차 반복 출제</li>' +
            '<li>물·공기와의 반응, 저장 방법(물속·석유속·보호액)</li>' +
            '<li>유별 소화 원리와 금수성 물질 취급</li>' +
          '</ul></div>' +
          '<div class="memo-card"><h4>3. 제조소등 시설기준</h4><ul>' +
            '<li>안전거리 30·50·20·10m, <b>제조소 보유공지 3m·5m</b></li>' +
            '<li>옥외탱크저장소 공지(500배 기준 3·5·9·12·15m)</li>' +
            '<li>옥내·간이·이동탱크저장소의 용량과 간격</li>' +
          '</ul></div>' +
          '<div class="memo-card"><h4>4. 소화설비 및 소방관계법령</h4><ul>' +
            '<li>소화설비별 <b>적응성 표</b>(시행규칙 별표 17)</li>' +
            '<li>옥내소화전 25m·7.8㎥, 옥외소화전 40m·13.5㎥</li>' +
            '<li>허가·완공검사·정기점검·예방규정·안전관리자</li>' +
          '</ul></div>' +
        '</div>' +
        '<div class="memo-note">※ 본 앱의 모의고사는 위 5개 영역에서 각 12문항씩 출제합니다. 실제 시험의 영역별 문항 배분은 공개되지 않으며, 60문항·60분·60점 기준은 Q-Net 공식 안내를 따릅니다.</div>' +
      '</div>' +
      '<div class="panel">' +
        '<h3>자주 묻는 질문</h3>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 이 문제들은 기출문제 그대로인가요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">아니요. 타 사이트의 기출문제를 복제하지 않고, 위험물안전관리법령(시행령 별표 1·시행규칙 별표 17 등)과 공업화학·소방 이론을 바탕으로 실전형으로 새로 제작한 문제은행입니다. 법령 수치는 2024년 개정 별표 1을 기준으로 반영했습니다.</p>' +
        '</details>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 합격 판정은 어떻게 계산되나요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">60문항을 100점으로 환산해 60점 이상이면 합격입니다. 즉 36문항 이상 맞히면 합격이며, 과목별 과락은 없습니다(기능장 필기 기준).</p>' +
        '</details>' +
        '<details style="border-bottom:1px solid var(--line);padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 오답노트는 어디에 저장되나요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">이 브라우저의 localStorage에 저장됩니다. 서버로 전송되지 않으며, 브라우저 데이터를 지우면 함께 사라집니다.</p>' +
        '</details>' +
        '<details style="padding:12px 0">' +
          '<summary style="cursor:pointer;font-weight:700;font-size:14px">Q. 모바일에서도 쓸 수 있나요?</summary>' +
          '<p style="margin:8px 0 0;font-size:13.5px;color:var(--muted);line-height:1.7">네. 390px 폭까지 최적화되어 있고, 답안지는 화면 아래 ‘답안지’ 버튼으로 열 수 있습니다.</p>' +
        '</details>' +
      '</div>';

    return "" +
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<span class="pill"><span class="dot"></span>위험물기능장 필기 대비</span>' +
          '<span class="pill">설치 없이 바로 · 무료</span>' +
        '</div>' +
        '<h1>실전처럼 60분,<br><em>위험물기능장 필기 CBT</em></h1>' +
        '<p class="lead">실제 시험과 동일한 60문항 · 60분 · 60점 합격 기준. OMR 답안지로 풀고 제출 즉시 채점과 영역별 정답률을 확인하세요.</p>' +
        '<div class="hero-stats">' +
          '<div class="hero-stat"><b>' + BANK.length + '문항</b><span>문제은행</span></div>' +
          '<div class="hero-stat"><b>60문항</b><span>5개 영역 × 12문항</span></div>' +
          '<div class="hero-stat"><b>60분</b><span>실전 카운트다운</span></div>' +
          '<div class="hero-stat"><b>60점</b><span>합격 기준(36문항)</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="section-head"><h2>학습 메뉴</h2><p>오늘 목표에 맞는 모드로 시작하세요.</p></div>' +
      menu +
      lastHTML +
      examInfo +
      '<div class="memo-note" style="text-align:center;margin-top:26px">문제은행 ' + BANK.length + '문항 · 5개 영역 (' +
        SUBJECTS.map(function (s) { return S_MAP[s.id].short + " " + bySubjectCounts()[s.id]; }).join(" · ") + ')</div>';
  }

  /* =======================================================================
     EXAM
     ======================================================================= */
  function buildExam() {
    var picked = [];
    SUBJECTS.forEach(function (s) {
      var pool = shuffle(subjectQuestions(s.id));
      picked = picked.concat(pool.slice(0, Math.min(CFG.perSubject, pool.length)));
    });
    return picked;
  }

  function startExam() {
    var qs = buildExam();
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = {
      q: qs,
      answers: new Array(qs.length).fill(null),
      flags: new Set(),
      index: 0,
      startedAt: Date.now(),
      endAt: Date.now() + CFG.minutes * 60000,
      submitted: false,
      timerId: null,
      left: CFG.minutes * 60
    };
    state.view = "exam";
    render();
    state.exam.timerId = setInterval(tick, 250);
    tick();
    timerEl.classList.remove("hidden");
  }

  function tick() {
    var e = state.exam;
    if (!e || e.submitted) return;
    var left = Math.max(0, Math.round((e.endAt - Date.now()) / 1000));
    e.left = left;
    timerEl.textContent = fmtTime(left);
    timerEl.classList.toggle("warn", left <= 600);
    if (left <= 0) {
      submitExam(true);
    }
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
        '<div class="exam-title"><h2>실전 모의고사</h2><span class="tag subject">60문항 · 60분</span></div>' +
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

  function questionCardHTML(e) {
    var q = e.q[e.index];
    if (!q) return "";
    var picked = e.answers[e.index];
    var flagged = e.flags.has(e.index);
    var marks = ["①", "②", "③", "④"];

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
          '<span class="tag subject">' + esc(S_MAP[q.s].name) + '</span>' +
          '<span class="tag">' + esc(q.t) + '</span>' +
          '<button type="button" class="flag-btn' + (flagged ? " on" : "") + '" data-act="flag">' + (flagged ? "★ 체크됨" : "☆ 체크") + '</button>' +
        '</div>' +
      '</div>' +
      '<p class="q-text">' + esc(q.q) + '</p>' +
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

    return '<div class="omr-head"><h3>OMR 답안지</h3><span>번호를 누르면 이동</span></div>' +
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
      e.index = n;
      syncExam();
      closeOMR();
      window.scrollTo(0, 0);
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
    var flagged = e.flags.size;
    var body = left === 0
      ? "60문항을 모두 풀었습니다. 제출하면 즉시 채점되고 답안은 수정할 수 없습니다."
      : "아직 <b>" + left + "문항</b>이 비어 있습니다. 미풀이 문항은 오답 처리됩니다.";
    if (flagged > 0) body += "<br>체크한 문항이 <b>" + flagged + "개</b> 있습니다.";
    openModal({
      title: "답안을 제출할까요?",
      body: body,
      okText: "제출하고 채점",
      cancelText: "계속 풀기",
      danger: false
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
      if (pick === q.a) {
        correct++;
        stats[q.s].c++;
      } else {
        addWrong(q, pick);
      }
    });

    var score = Math.round(correct / e.q.length * 100);
    var elapsed = Math.min(CFG.minutes * 60, Math.round((Date.now() - e.startedAt) / 1000));

    state.result = {
      questions: e.q,
      answers: e.answers.slice(),
      flags: Array.from(e.flags),
      correct: correct,
      total: e.q.length,
      score: score,
      passed: score >= CFG.pass,
      stats: stats,
      elapsed: elapsed,
      auto: !!auto,
      at: Date.now()
    };
    try {
      localStorage.setItem(LS_LAST, JSON.stringify({
        score: score, correct: correct, total: e.q.length,
        passed: score >= CFG.pass, at: Date.now()
      }));
    } catch (err) {}

    state.exam = null;
    state.reviewAll = false;
    state.view = "result";
    render();
    if (auto) toast("시험 시간이 종료되어 자동 제출되었습니다.");
  }

  /* =======================================================================
     RESULT
     ======================================================================= */
  function resultHTML() {
    var r = state.result;
    if (!r) return homeHTML();
    var ringColor = r.passed ? "#0b7a55" : "#d92b3a";

    var rows = SUBJECTS.map(function (s) {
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
      ? '<div class="panel"><h3>전체 문항 다시보기 <span class="sub">60문항</span></h3>' +
          '<button class="btn btn-outline btn-sm" data-act="review-all" style="margin-bottom:14px">틀린 문항만 보기</button>' +
          allItems + '</div>'
      : '<div class="panel"><h3>틀린 문항 해설 <span class="sub">' + wrongItems.length + '문항</span></h3>' +
          (wrongItems.length
            ? wrongItems.join("") + '<button class="btn btn-outline btn-sm" data-act="review-all" style="margin-top:6px">맞힌 문항까지 모두 보기</button>'
            : '<div class="empty-state" style="padding:36px 10px"><div class="big">✓</div><h3>전부 맞혔습니다</h3><p>이번 회차 오답이 없습니다. 다음 회차에 도전해 보세요.</p></div>') +
          '</div>';

    var wrongSaved = r.questions.filter(function (q, i) { return r.answers[i] !== q.a; });
    var noteCount = wrongList().length;

    return '' +
      '<div class="result-hero">' +
        '<div class="score-ring" style="--pct:' + r.score + ';--ring-color:' + ringColor + '">' +
          '<div class="inner"><b>' + r.score + '</b><span>점 / 100</span></div>' +
        '</div>' +
        '<div class="result-summary">' +
          '<span class="result-badge ' + (r.passed ? "pass" : "fail") + '">' + (r.passed ? "합격" : "불합격") + '</span>' +
          '<h2>' + (r.passed ? "합격 기준을 넘었습니다" : "조금 더 다듬으면 합격입니다") + '</h2>' +
          '<p>' + (r.passed
            ? "60점 이상으로 합격 기준을 충족했습니다. 오답만 다시 확인하면 실전에서 더 안정적입니다."
            : "합격 기준은 60점(36문항)입니다. 아래 영역별 정답률에서 취약 영역을 확인하세요.") + '</p>' +
          '<div class="result-kpis">' +
            '<div><b>' + r.correct + ' / ' + r.total + '</b><span>정답 문항</span></div>' +
            '<div><b>' + (r.total - r.correct) + '</b><span>오답 문항</span></div>' +
            '<div><b>' + fmtTime(r.elapsed) + '</b><span>소요 시간</span></div>' +
            '<div><b>' + (r.auto ? "시간 종료" : "직접 제출") + '</b><span>제출 방식</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="panel">' +
        '<h3>영역별 정답률 <span class="sub">과목별 12문항</span></h3>' + rows +
      '</div>' +
      reviewBlock +
      '<div class="panel" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between">' +
        '<div style="font-size:13px;color:var(--muted)">틀린 ' + wrongSaved.length + '문항이 오답노트에 저장되었습니다. (현재 오답노트 ' + noteCount + '문항)</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          (wrongSaved.length ? '<button class="btn btn-primary" data-act="retry-wrong">틀린 문제만 다시 풀기</button>' : '') +
          '<button class="btn btn-dark" data-act="start-exam">새 모의고사</button>' +
          '<button class="btn btn-outline" data-act="open-notes">오답노트</button>' +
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
      '<div class="review-ans">내 답: <b>' + esc(mine) + '</b> · 정답: <b>' + esc(ans) + '</b></div>' +
      '<div class="review-exp">' + esc(q.e) + '</div>' +
    '</div>';
  }

  /* =======================================================================
     PRACTICE
     ======================================================================= */
  function practiceHTML() {
    var p = state.practice;
    if (!p || !p.queue) return practiceSetupHTML();
    if (p.index >= p.queue.length) return practiceDoneHTML();
    return practiceQuestionHTML();
  }

  function practiceSetupHTML() {
    var counts = bySubjectCounts();
    var wrongN = wrongList().length;
    var p = state.practice || { setupSubject: "all", setupSource: "all" };
    if (!state.practice) state.practice = p;

    var subjectChips = '<button type="button" class="chip' + (p.setupSubject === "all" ? " on" : "") + '" data-act="prac-subject" data-v="all">전체 <span class="n">' + BANK.length + '</span></button>' +
      SUBJECTS.map(function (s) {
        return '<button type="button" class="chip' + (p.setupSubject === s.id ? " on" : "") + '" data-act="prac-subject" data-v="' + s.id + '">' +
          esc(s.short) + ' <span class="n">' + counts[s.id] + '</span></button>';
      }).join("");

    var sourceChips = '<button type="button" class="chip' + (p.setupSource === "all" ? " on" : "") + '" data-act="prac-source" data-v="all">전체 문제</button>' +
      '<button type="button" class="chip' + (p.setupSource === "wrong" ? " on" : "") + '" data-act="prac-source" data-v="wrong">오답만 <span class="n">' + wrongN + '</span></button>';

    var avail = p.setupSubject === "all" ? BANK.length : counts[p.setupSubject];
    var availWrong = wrongList().filter(function (w) {
      var q = byId(w.id);
      return q && (p.setupSubject === "all" || q.s === p.setupSubject);
    }).length;
    var n = p.setupSource === "wrong" ? availWrong : avail;

    return '<div class="section-head" style="margin-top:0"><h2>연습 · 기출유형 학습</h2><p>한 문항씩 풀고 정답과 해설을 바로 확인합니다.</p></div>' +
      '<div class="panel">' +
        '<div class="setup-grid">' +
          '<div class="setup-box"><h4>1. 영역 선택</h4><div class="chips">' + subjectChips + '</div></div>' +
          '<div class="setup-box"><h4>2. 문제 범위</h4><div class="chips">' + sourceChips + '</div>' +
            '<p class="hint" style="margin-top:12px">오답만 풀기는 오답노트에 저장된 문제에서 출제합니다.</p>' +
          '</div>' +
        '</div>' +
        '<div class="setup-actions">' +
          '<button type="button" class="btn btn-primary btn-lg" data-act="practice-start"' + (n === 0 ? " disabled" : "") + '>연습 시작 · ' + n + '문항</button>' +
          '<button type="button" class="btn btn-ghost" data-act="home">홈으로</button>' +
          '<span style="font-size:12.5px;color:var(--muted)">' + (p.setupSource === "wrong" && n === 0 ? "해당 영역에 저장된 오답이 없습니다." : "문제 순서는 무작위로 섞입니다.") + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="panel">' +
        '<h3>연습 모드 안내</h3>' +
        '<div class="memo-grid2">' +
          '<div class="memo-card"><h4>즉시 채점</h4><ul><li>보기를 누르면 바로 정답·오답과 해설이 표시됩니다.</li><li>틀린 문제는 오답노트에 자동 저장됩니다.</li></ul></div>' +
          '<div class="memo-card"><h4>오답노트 연동</h4><ul><li>같은 문제를 반복해서 틀리면 횟수가 누적됩니다.</li><li>영역별 취약점을 파악해 모의고사 전에 보완하세요.</li></ul></div>' +
        '</div>' +
      '</div>';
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
      } else if (picked === i) {
        cls += " selected";
      }
      return '<button type="button" class="' + cls + '" data-act="prac-pick" data-i="' + i + '"' + (revealed ? " disabled" : "") + '>' +
        '<span class="mark">' + (i + 1) + '</span><span>' + esc(text) + '</span></button>';
    }).join("");

    var feedback = "";
    if (revealed) {
      var ok = picked === q.a;
      feedback = '<div class="answer-box ' + (ok ? "ok" : "ng") + '">' +
        '<div class="verdict">' + (ok ? "✓ 정답입니다" : "✕ 오답입니다") + '</div>' +
        '<div class="ans-line">정답: ' + esc(q.o[q.a]) + '</div>' +
        '<div class="exp">' + esc(q.e) + '</div>' +
      '</div>';
    }

    return '<div class="practice-top">' +
        '<div class="exam-title"><h2>연습 학습</h2><span class="tag subject">' + esc(S_MAP[q.s].short) + '</span><span class="tag">' + esc(q.t) + '</span></div>' +
        '<div class="practice-progress">' + (p.index + 1) + ' / ' + p.queue.length + ' · 정답 ' + p.correct + ' · 오답 ' + p.wrong + '</div>' +
      '</div>' +
      '<div class="q-card">' +
        '<div class="q-head">' +
          '<div class="q-num"><b>' + pad2(p.index + 1) + '</b><span>/ ' + p.queue.length + '</span></div>' +
          '<div class="q-tags"><span class="tag subject">' + esc(S_MAP[q.s].name) + '</span></div>' +
        '</div>' +
        '<p class="q-text">' + esc(q.q) + '</p>' +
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
        '<button class="btn btn-ghost btn-sm" data-act="practice-setup">← 영역 다시 선택</button>' +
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
          '<button class="btn btn-outline" data-act="practice-setup">영역 선택</button>' +
          '<button class="btn btn-dark" data-act="start-exam">모의고사 응시</button>' +
        '</div>' +
      '</div>';
  }

  function startPractice(opts) {
    var list;
    if (opts.queue) {
      list = opts.queue.slice();
    } else {
      var subject = opts.subject || "all";
      var source = opts.source || "all";
      if (source === "wrong") {
        list = wrongList().map(function (w) { return byId(w.id); }).filter(function (q) {
          return q && (subject === "all" || q.s === subject);
        });
      } else {
        list = BANK.filter(function (q) { return subject === "all" || q.s === subject; });
      }
    }
    if (!list.length) { toast("출제할 문제가 없습니다."); return; }
    state.practice = {
      title: opts.title || (opts.source === "wrong" ? "오답 복습" : "연습 학습"),
      queue: shuffle(list),
      index: 0,
      picked: null,
      revealed: false,
      solved: {},
      correct: 0,
      wrong: 0,
      subject: opts.subject || "all",
      source: opts.source || "all",
      setupSubject: opts.subject || "all",
      setupSource: opts.source || "all"
    };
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

  function renderPracticeArea() {
    main.innerHTML = practiceHTML();
    window.scrollTo(0, 0);
  }

  function pracNext() {
    var p = state.practice;
    if (!p) return;
    if (p.index < p.queue.length - 1) {
      p.index++;
      var rec = p.solved[p.index];
      p.picked = rec ? rec.picked : null;
      p.revealed = !!rec;
      renderPracticeArea();
    } else {
      p.index = p.queue.length;
      renderPracticeArea();
    }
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
     NOTES
     ======================================================================= */
  function notesHTML() {
    var list = wrongList();
    if (!list.length) {
      return '<div class="section-head" style="margin-top:0"><h2>오답노트</h2><p>틀린 문제가 자동으로 모입니다.</p></div>' +
        '<div class="panel"><div class="empty-state">' +
          '<div class="big">↺</div><h3>아직 저장된 오답이 없습니다</h3>' +
          '<p>모의고사나 연습 모드에서 틀린 문제가 여기에 자동 저장됩니다.</p>' +
          '<div style="margin-top:18px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
            '<button class="btn btn-primary" data-act="start-exam">모의고사 시작</button>' +
            '<button class="btn btn-outline" data-act="practice-setup">연습 모드</button>' +
          '</div>' +
        '</div></div>';
    }

    var items = list.map(function (w) {
      var q = byId(w.id);
      var s = S_MAP[q.s];
      return '<div class="note-item">' +
        '<div class="meta">' +
          '<span class="tag subject">' + esc(s.name) + '</span>' +
          '<span class="tag">' + esc(q.t) + '</span>' +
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
        '<button class="btn btn-outline" data-act="practice-setup">영역별 연습</button>' +
        '<button class="btn btn-ghost" data-act="notes-clear" style="margin-left:auto">전체 삭제</button>' +
      '</div>' +
      items;
  }

  /* =======================================================================
     MEMORIZE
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
      '<div class="tabs">' + tabHTML + '</div>' + body;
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
      '<tr><td class="cls" rowspan="2">제5류</td><td rowspan="2" class="sub">자기반응성 물질</td><td>제1종 — 유기과산화물 · 질산에스테르류</td><td class="c num">10kg</td></tr>' +
      '<tr><td>제2종 — 나이트로·나이트로소·아조·다이아조화합물, 하이드라진 유도체, 하이드록실아민 및 그 염류</td><td class="c num">100kg</td></tr>' +
      '<tr><td class="cls">제6류</td><td class="sub">산화성 액체</td><td>과염소산 · 과산화수소(36중량% 이상) · 질산(비중 1.49 이상)</td><td class="c num">300kg</td></tr>' +
      '</tbody></table></div>' +
      '<div class="memo-note">※ <b>위험물안전관리법 시행령 [별표 1] &lt;개정 2024. 4. 30.&gt;</b> 기준. 제1석유류 수용성 액체는 400L입니다(비수용성 200L의 2배). 알코올류도 400L로 숫자가 같습니다.<br>' +
      '※ 제3류·제4류·제5류의 ‘그 밖에 행정안전부령으로 정하는 것’과 복수성상물품은 별표 1 비고에 따라 가장 유사한 품명의 지정수량을 적용합니다.</div>' +
      '<div class="memo-grid2" style="margin-top:16px">' +
        '<div class="memo-card"><h4>숫자로 외우는 지정수량</h4><ul>' +
          '<li>50 · 300 · 1,000 — 제1류</li>' +
          '<li>100 · 500 · 1,000 — 제2류</li>' +
          '<li>10 · 20 · 50 · 300 — 제3류</li>' +
          '<li>50 · 200/400 · 1,000/2,000 · 2,000/4,000 · 6,000 · 10,000 — 제4류(L)</li>' +
          '<li>10 · 100 — 제5류(제1종·제2종)</li>' +
          '<li>300 — 제6류</li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>헷갈리기 쉬운 것</h4><ul>' +
          '<li>황화린·적린·황 = <b>100kg</b> / 철분·금속분·마그네슘 = <b>500kg</b></li>' +
          '<li>황린 = <b>20kg</b>, 칼륨·나트륨 = <b>10kg</b></li>' +
          '<li>과망가니즈산염류 = <b>1,000kg</b>(질산염류 300kg과 구분)</li>' +
          '<li>제5류 제1종 10kg ↔ 제2종 100kg</li>' +
        '</ul></div>' +
      '</div>';
  }

  function memoExtinguishHTML() {
    var rows = [
      ["제1류", "산화성 고체", "다량의 물로 냉각소화", "알칼리금속의 과산화물은 물 금지 → 마른 모래·탄산수소염류 분말"],
      ["제2류", "가연성 고체", "물·포로 냉각·질식", "마그네슘·금속분·철분은 물 금지 → 마른 모래·건조사·팽창질석"],
      ["제3류", "자연발화성·금수성", "마른 모래·건조사·팽창질석·탄산수소염류 분말", "물·포 절대 금지 (물과 반응해 발화·가스 발생)"],
      ["제4류", "인화성 액체", "포소화설비로 유면을 덮어 질식·냉각, 물분무·이산화탄소·분말·할로겐", "봉상주수 금지(유면 확산). 수용성은 내알코올포"],
      ["제5류", "자기반응성", "다량의 물로 냉각소화", "스스로 산소를 공급하므로 질식소화 곤란"],
      ["제6류", "산화성 액체", "다량의 물로 희석·냉각", "물과 접촉 시 발열·비산 주의, 유기물과 격리"]
    ];
    var html = rows.map(function (r) {
      return '<tr><td class="cls">' + r[0] + '</td><td class="sub">' + r[1] + '</td><td>' + r[2] + '</td><td class="sub">' + r[3] + '</td></tr>';
    }).join("");
    return '<div class="table-wrap"><table class="memo"><thead><tr><th>유별</th><th>성질</th><th>소화 방법</th><th>주의</th></tr></thead><tbody>' + html + '</tbody></table></div>' +
      '<div class="memo-grid2" style="margin-top:16px">' +
        '<div class="memo-card"><h4>소화 4원리</h4><ul>' +
          '<li><b>냉각</b> — 물, 이산화탄소</li>' +
          '<li><b>질식</b> — 포, 이산화탄소, 불활성가스</li>' +
          '<li><b>제거</b> — 가연물 차단</li>' +
          '<li><b>억제(부촉매)</b> — 분말, 할로겐화합물</li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>시험 단골 포인트</h4><ul>' +
          '<li>금수성 물질 = <b>물기엄금(청색 표지)</b></li>' +
          '<li>제4류 = <b>화기엄금(적색 표지)</b></li>' +
          '<li>제6류는 별도 주의 표지를 하지 않음</li>' +
          '<li>황린은 물속 저장 — 물로 소화 가능</li>' +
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
      ["할로겐화합물소화설비", ["x", "o", "x", "p", "x", "o", "x", "x"]]
    ];
    var body = rows.map(function (r) {
      var cells = r[1].map(cell).join("");
      return '<tr><td class="cls" style="font-weight:700">' + r[0] + '</td>' + cells + '</tr>';
    }).join("");

    return '<div class="table-wrap"><table class="memo" style="min-width:660px">' + head + '<tbody>' + body + '</tbody></table></div>' +
      '<div class="memo-note">※ 위험물안전관리법 시행규칙 <b>[별표 17] 4. 소화설비의 적응성</b> 요약. <b>○</b> 적응 / <b>✗</b> 부적응 / <b>△</b> 조건부.<br>' +
      '<b>*</b> 제1류 중 알칼리금속의 과산화물, 제2류 중 철분·금속분·마그네슘, 제3류 중 금수성 물질은 물 계열·포에도 적응성이 없습니다(✗). 이들에는 탄산수소염류 등 분말·건조사·팽창질석을 사용합니다.<br>' +
      '△ 스프링클러는 인화점 38℃ 이상 등 살수밀도 기준을 충족할 때 제4류에 적응합니다. <b>△*</b> 불활성가스·할로겐화합물은 제2류 중 <b>인화성고체</b>에만 적응합니다.</div>' +
      '<div class="memo-grid2" style="margin-top:16px">' +
        '<div class="memo-card"><h4>한 줄 암기</h4><ul>' +
          '<li>불활성가스·할로겐 = <b>인화성고체 + 제4류</b>만</li>' +
          '<li>물계열(옥내·옥외소화전) = <b>제4류 빼고</b></li>' +
          '<li>포 = 물계열 + <b>제4류</b></li>' +
          '<li>물분무 = <b>전기 + 제4류</b> 추가</li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>적응성 없음(✗) 정리</h4><ul>' +
          '<li>알칼리금속 과산화물 — 물계열·포·불활성·할로겐</li>' +
          '<li>철분·금속분·마그네슘 — 물계열·포·불활성·할로겐</li>' +
          '<li>금수성 물질 — 물계열·포·불활성·할로겐</li>' +
          '<li>제4류 — 옥내·옥외소화전(봉상주수)</li>' +
        '</ul></div>' +
      '</div>';
  }

  function memoNumbersHTML() {
    return '<div class="memo-grid2">' +
      '<div class="memo-card"><h4>제조소 안전거리</h4><ul>' +
        '<li>학교·병원·300명 이상 공연장 등 <b>30m</b></li>' +
        '<li>지정문화재 <b>50m</b></li>' +
        '<li>고압가스·LPG·도시가스 시설 <b>20m</b></li>' +
        '<li>주거용 건축물 <b>10m</b></li>' +
        '<li>특고압가공전선 7,000V 초과~35,000V 이하 <b>3m</b>, 35,000V 초과 <b>5m</b></li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>보유공지</h4><ul>' +
        '<li>제조소: 10배 이하 <b>3m</b> / 10배 초과 <b>5m</b></li>' +
        '<li>옥외탱크: 500배 이하 3m / ~1,000배 5m / ~2,000배 9m</li>' +
        '<li>옥외탱크: ~3,000배 12m / ~4,000배 15m / 4,000배 초과 탱크 지름·높이 중 큰 값</li>' +
        '<li>간이탱크 옥외 <b>1m</b> / 옥내탱크 벽 간격 <b>0.5m</b></li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>탱크·용량</h4><ul>' +
        '<li>옥내저장탱크: 지정수량의 <b>40배</b> 이하(제4석유류·동식물유류 외 제4류는 20,000L)</li>' +
        '<li>간이저장탱크: <b>600L</b> 이하, 저장소당 <b>3기</b> 이하</li>' +
        '<li>간이탱크 두께 <b>3.2mm</b>, <b>70kPa</b> 10분 수압시험</li>' +
        '<li>이동저장탱크 칸막이 <b>4,000L</b> 이하마다, 두께 3.2mm</li>' +
        '<li>이동탱크 상치장소: 화기·건축물로부터 <b>5m</b>(1층 건물 3m)</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>소방시설 숫자</h4><ul>' +
        '<li>옥내소화전: 수평거리 <b>25m</b>, 수원 <b>7.8㎥</b>×최대 5개, 350kPa·260L/min</li>' +
        '<li>옥외소화전: <b>40m</b>, <b>13.5㎥</b>×최대 4개, 350kPa·450L/min</li>' +
        '<li>스프링클러 헤드 <b>1.7m</b>(조건 2.6m), 방사구역 150㎡</li>' +
        '<li>물분무: 20L/㎡·min, <b>30분</b>, 방사구역 150㎡</li>' +
        '<li>소요단위: 위험물 <b>지정수량 10배</b> = 1</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>법령 숫자</h4><ul>' +
        '<li>정기점검 <b>연 1회</b> 이상, 결과 <b>30일</b> 내 제출·3년 보존</li>' +
        '<li>정기검사: 50만L 이상 옥외탱크저장소</li>' +
        '<li>정밀정기검사 <b>12년</b>, 중간정기검사 <b>4년</b></li>' +
        '<li>예방규정: 제조소 10배 / 옥외저장소 100배 / 옥내저장소 150배 / 옥외탱크 200배</li>' +
        '<li>안전관리자 자격: 위험물기능장·산업기사·기능사(경력)</li>' +
      '</ul></div>' +
      '<div class="memo-card"><h4>운반 숫자</h4><ul>' +
        '<li>겹쳐 쌓는 높이 <b>3m</b> 이하</li>' +
        '<li>액체 수납률 <b>98%</b> 이하 / 고체 <b>95%</b> 이하</li>' +
        '<li>알킬알루미늄등 수납률 <b>90%</b> 이하</li>' +
        '<li>지정수량 이상 차량 운반: 위험성 표지 + 적응성 소화기</li>' +
      '</ul></div>' +
      '</div>' +
      '<div class="memo-note">※ 2024년 이후 개정된 위험물안전관리법령 기준입니다. 응시 전 국가법령정보센터에서 최신 조문을 확인하세요.</div>';
  }

  function memoFlashHTML() {
    var rows = [
      ["특수인화물", "발화점 100℃ 이하 또는 인화점 -20℃ 이하·비점 40℃ 이하", "이황화탄소, 디에틸에테르"],
      ["제1석유류", "인화점 21℃ 미만", "휘발유(-43℃), 아세톤(-18℃), 벤젠(-11℃), 톨루엔(4℃)"],
      ["알코올류", "탄소 1~3개 포화 1가 알코올", "메탄올(11℃), 에탄올(13℃)"],
      ["제2석유류", "인화점 21℃ 이상 70℃ 미만", "등유(40℃), 경유(50~60℃), 크실렌(25~30℃)"],
      ["제3석유류", "인화점 70℃ 이상 200℃ 미만", "중유(80~100℃), 크레오소트유"],
      ["제4석유류", "인화점 200℃ 이상 250℃ 미만", "기어유, 실린더유"],
      ["동식물유류", "인화점 250℃ 미만", "콩기름, 유채유 등"]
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
          '<li>인화점이 낮을수록 위험 → 특수인화물 &gt; 제1석유류 &gt; 제2석유류 순</li>' +
        '</ul></div>' +
        '<div class="memo-card"><h4>제5류·제6류 기준</h4><ul>' +
          '<li>제5류 제1종: 유기과산화물·질산에스테르류 10kg</li>' +
          '<li>제5류 제2종: 나이트로·아조·하이드라진 등 100kg</li>' +
          '<li>과산화수소: 농도 <b>36중량% 이상</b></li>' +
          '<li>질산: 비중 <b>1.49 이상</b></li>' +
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
  function closeModal() {
    modalRoot.innerHTML = "";
    modalCallback = null;
  }

  /* =======================================================================
     EVENTS
     ======================================================================= */
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-act]") : null;
    if (!t) return;
    var act = t.getAttribute("data-act");

    switch (act) {
      case "home":
        if (state.view === "exam" && state.exam && !state.exam.submitted) {
          openModal({
            title: "시험을 중단할까요?",
            body: "지금 나가면 작성한 답안이 사라집니다.",
            okText: "중단하고 나가기",
            cancelText: "계속 풀기",
            danger: true
          }, function () {
            if (state.exam.timerId) clearInterval(state.exam.timerId);
            state.exam = null;
            go("home");
          });
        } else {
          state.practice = null;
          go("home");
        }
        break;

      case "start-exam":
      case "start-exam-locked":
        if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
        state.practice = null;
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
        state.reviewAll = !state.reviewAll;
        render();
        break;

      case "retry-wrong":
        if (state.result) {
          var wq = state.result.questions.filter(function (q, i) { return state.result.answers[i] !== q.a; });
          startPractice({ queue: wq, title: "이번 시험 오답" });
        }
        break;

      case "practice-setup":
        state.practice = state.practice ? {
          setupSubject: state.practice.setupSubject || "all",
          setupSource: state.practice.setupSource || "all"
        } : { setupSubject: "all", setupSource: "all" };
        go("practice");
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
        startPractice({
          subject: cur.subject,
          source: cur.source,
          queue: cur.queue
        });
        break;

      case "open-notes": go("notes"); break;
      case "note-remove":
        removeWrong(t.getAttribute("data-id"));
        render();
        toast("오답노트에서 삭제했습니다.");
        break;
      case "note-solve":
        var q = byId(t.getAttribute("data-id"));
        if (q) startPractice({ queue: [q], title: "오답 다시 풀기" });
        break;
      case "notes-retry":
        var list = wrongList().map(function (w) { return byId(w.id); }).filter(Boolean);
        if (list.length) startPractice({ queue: list, title: "오답 전체 복습" });
        break;
      case "notes-clear":
        openModal({
          title: "오답노트를 모두 삭제할까요?",
          body: "저장된 오답 " + wrongList().length + "문항이 삭제되며 되돌릴 수 없습니다.",
          okText: "모두 삭제",
          cancelText: "취소",
          danger: true
        }, function () {
          saveWrongMap({});
          render();
          toast("오답노트를 비웠습니다.");
        });
        break;

      case "open-memorize": go("memorize"); break;
      case "memo-tab":
        state.memoTab = parseInt(t.getAttribute("data-i"), 10);
        render();
        break;

      case "modal-ok":
        var cb = modalCallback;
        closeModal();
        if (cb) cb();
        break;
      case "modal-cancel":
      case "modal-backdrop":
        closeModal();
        break;
      default:
        break;
    }
  });

  document.getElementById("brandBtn").addEventListener("click", function () {
    if (state.view === "exam" && state.exam && !state.exam.submitted) {
      openModal({
        title: "시험을 중단할까요?",
        body: "지금 나가면 작성한 답안이 사라집니다.",
        okText: "중단하고 나가기",
        cancelText: "계속 풀기",
        danger: true
      }, function () {
        if (state.exam.timerId) clearInterval(state.exam.timerId);
        state.exam = null;
        go("home");
      });
    } else {
      state.practice = null;
      go("home");
    }
  });
  document.getElementById("homeBtn").addEventListener("click", function () {
    if (state.view === "exam" && state.exam && !state.exam.submitted) {
      openModal({
        title: "시험을 중단할까요?",
        body: "지금 나가면 작성한 답안이 사라집니다.",
        okText: "중단하고 나가기",
        cancelText: "계속 풀기",
        danger: true
      }, function () {
        if (state.exam.timerId) clearInterval(state.exam.timerId);
        state.exam = null;
        go("home");
      });
    } else {
      state.practice = null;
      go("home");
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (state.view !== "exam" || !state.exam) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    var e = state.exam;
    if (["1", "2", "3", "4"].indexOf(ev.key) >= 0) {
      ev.preventDefault();
      examPick(parseInt(ev.key, 10) - 1);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault(); examNext();
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault(); examPrev();
    } else if (ev.key === "f" || ev.key === "F") {
      ev.preventDefault(); toggleFlag();
    }
  });

  window.addEventListener("beforeunload", function (ev) {
    if (state.view === "exam" && state.exam && !state.exam.submitted) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });

  /* ---------------- boot ---------------- */
  // 데이터 무결성 자체 점검(개발용, 콘솔 경고)
  (function validate() {
    var ids = {};
    BANK.forEach(function (q) {
      if (ids[q.id]) console.warn("duplicate id", q.id);
      ids[q.id] = 1;
      if (!q.o || q.o.length !== 4) console.warn("option count", q.id);
      if (!(q.a >= 0 && q.a < 4)) console.warn("answer index", q.id);
    });
    SUBJECTS.forEach(function (s) {
      if (subjectQuestions(s.id).length < CFG.perSubject) console.warn("not enough questions", s.id);
    });
  })();

  render();
})();
