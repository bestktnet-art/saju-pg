/* saju-profile.js — v=20261227b (사주이모 전 화면 공용)
   ① 생년월일 입력을 YYYYMMDD 8자리 숫자로 바꾼다 (달력 <input type="date"> 를 쓰지 않는다).
      - 화면에는 19621101 처럼 숫자 8자리로 보이고,
      - 페이지의 기존 계산·검증·저장 코드는 그대로 YYYY-MM-DD 값을 읽고 쓴다 (양방향 어댑터).
   ② 무료 한줄 페이지가 localStorage 'sajuProfile' 에 저장한 이름·생년월일·양력/음력(·성별)을
      유료 상세 페이지에서 1줄 요약 카드로 보여 주고, 이름·생년월일·양력/음력(저장된 성별) 입력 칸을 숨긴다.
      [정보 변경]을 눌렀을 때만 입력 칸이 다시 열린다.
   ③ 전화번호·이메일 입력 칸은 만들지 않는다. 개인정보는 URL에 싣지 않는다(localStorage만 사용). */
(function () {
  'use strict';

  var PROFILE_KEY = 'sajuProfile';
  var YMD_IDS = ['birthDate', 'birthDateA', 'birthDateB', 'ownerBirthDate'];

  var TXT = {
    ko: {
      hint: '생년월일 8자리 숫자(예: 19621101)',
      bad: '생년월일 8자리 숫자(예: 19621101)를 입력해 주세요.',
      edit: '정보 변경', done: '완료',
      genderM: '남성', genderF: '여성', genderN: '논바이너리',
      solar: '양력', lunar: '음력',
      summaryLabel: '한줄보기에서 입력한 정보'
    },
    ja: {
      hint: '生年月日を8桁の数字（例: 19621101）で入力',
      bad: '生年月日を8桁の数字（例: 19621101）で入力してください。',
      edit: '情報変更', done: '完了',
      genderM: '男性', genderF: '女性', genderN: 'ノンバイナリー',
      solar: '新暦', lunar: '旧暦',
      summaryLabel: 'ひとこと鑑定で入力した情報'
    },
    en: {
      hint: '8-digit birth date (e.g. 19621101)',
      bad: 'Please enter an 8-digit birth date (e.g. 19621101).',
      edit: 'Edit info', done: 'Done',
      genderM: 'Male', genderF: 'Female', genderN: 'Non-binary',
      solar: 'Solar', lunar: 'Lunar',
      summaryLabel: 'Your saved details'
    }
  };

  function docLang() {
    var l = '';
    try { l = String((document.body && document.body.getAttribute('data-saju-lang')) || ''); } catch (e) {}
    return TXT[l] ? l : 'ko';
  }
  function T() { return TXT[docLang()]; }

  function pad2(s) { s = String(s); return s.length >= 2 ? s : ('0' + s); }
  function trimStr(v) { return String(v == null ? '' : v).replace(/^\s+|\s+$/g, ''); }
  function digits8(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, '').slice(0, 8); }

  /* 내부(YYYY-MM-DD) -> 화면(YYYYMMDD) */
  function canonicalToYmd(v) {
    var s = trimStr(v);
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (m) return m[1] + pad2(m[2]) + pad2(m[3]);
    if (/^\d{8}$/.test(s)) return s;
    return digits8(s);
  }

  /* 화면(YYYYMMDD) -> 내부(YYYY-MM-DD). 8자리가 아니면 형식 오류를 페이지 검증이 잡도록 그대로 돌려준다. */
  function ymdToCanonical(v) {
    var s = trimStr(v);
    var m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return s;
  }

  function isRealSolar(ymd) {
    if (!/^\d{8}$/.test(ymd)) return false;
    var y = Number(ymd.slice(0, 4)), mo = Number(ymd.slice(4, 6)), d = Number(ymd.slice(6, 8));
    if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === mo && dt.getUTCDate() === d;
  }
  function isRealLunar(ymd) {
    if (!/^\d{8}$/.test(ymd)) return false;
    var y = Number(ymd.slice(0, 4)), mo = Number(ymd.slice(4, 6)), d = Number(ymd.slice(6, 8));
    return y >= 1900 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 30;
  }
  function isValidBirthYmd(ymd, cal) {
    var ok = (cal === 'lunar') ? isRealLunar(ymd) : isRealSolar(ymd);
    if (!ok) return false;
    var y = Number(String(ymd).slice(0, 4));
    var now = new Date();
    if (y > now.getFullYear()) return false;
    if (y === now.getFullYear()) {
      /* 올해 생일이 아직 오지 않았어도 미래 날짜 자체는 막는다 */
      var mo = Number(ymd.slice(4, 6)), dd = Number(ymd.slice(6, 8));
      var todayM = now.getMonth() + 1, todayD = now.getDate();
      if (cal !== 'lunar' && (mo > todayM || (mo === todayM && dd > todayD))) return false;
    }
    return true;
  }

  function safeParse(raw) { try { return JSON.parse(raw); } catch (e) { return null; } }

  function cleanName(v) {
    var name = trimStr(v);
    if (!name || name.length > 20) return '';
    if (/[<>@]/.test(name) || /script/i.test(name) || /javascript:/i.test(name)) return '';
    return name;
  }
  function cleanGender(v) {
    var g = String(v == null ? '' : v);
    return (g === 'M' || g === 'F' || g === 'N') ? g : '';
  }

  function readProfile() {
    var raw = null;
    try { raw = localStorage.getItem(PROFILE_KEY); } catch (e) { return null; }
    if (!raw) return null;
    var p = safeParse(raw);
    if (!p || typeof p !== 'object') return null;
    var name = cleanName(p.name);
    var cal = (p.cal === 'lunar') ? 'lunar' : 'solar';
    var ymd = digits8(p.birthYmd || canonicalToYmd(p.birthDate || ''));
    if (!name || !isValidBirthYmd(ymd, cal)) return null;
    return {
      name: name,
      birthYmd: ymd,
      birthDate: ymd.slice(0, 4) + '-' + ymd.slice(4, 6) + '-' + ymd.slice(6, 8),
      cal: cal,
      leap: !!p.leap,
      gender: cleanGender(p.gender),
      updatedAt: Number(p.updatedAt) || 0
    };
  }

  function writeProfile(part) {
    if (!part || typeof part !== 'object') return null;
    var prev = null;
    try { prev = safeParse(localStorage.getItem(PROFILE_KEY)); } catch (e) {}
    var name = cleanName(part.name !== undefined ? part.name : (prev && prev.name));
    var cal = ((part.cal !== undefined ? part.cal : (prev && prev.cal)) === 'lunar') ? 'lunar' : 'solar';
    var ymd = digits8(
      part.birthYmd ||
      (part.birthDate ? canonicalToYmd(part.birthDate) : '') ||
      (prev && (prev.birthYmd || canonicalToYmd(prev.birthDate || ''))) || ''
    );
    if (!name || !isValidBirthYmd(ymd, cal)) return null;
    var g = cleanGender(part.gender !== undefined ? part.gender : (prev && prev.gender));
    var rec = {
      v: 1,
      name: name,
      birthYmd: ymd,
      birthDate: ymd.slice(0, 4) + '-' + ymd.slice(4, 6) + '-' + ymd.slice(6, 8),
      cal: cal,
      leap: part.leap !== undefined ? !!part.leap : !!(prev && prev.leap),
      gender: g,
      updatedAt: Date.now()
    };
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(rec)); } catch (e) {}
    return rec;
  }

  function byId(id) { try { return document.getElementById(id); } catch (e) { return null; } }

  function closestClass(el, cls) {
    var n = el;
    while (n && n !== document) {
      try { if (n.classList && n.classList.contains(cls)) return n; } catch (e) {}
      n = n.parentNode;
    }
    return null;
  }
  function hasClass(el, cls) {
    try { return !!(el && el.classList && el.classList.contains(cls)); } catch (e) { return false; }
  }
  function firstInDoc(arr) {
    var best = null;
    for (var i = 0; i < arr.length; i++) {
      var el = arr[i];
      if (!best) { best = el; continue; }
      try {
        if (el.compareDocumentPosition(best) & 4) best = el; /* best 가 el 뒤에 있으면 el 이 먼저 */
      } catch (e) {}
    }
    return best;
  }

  /* ── ① 생년월일 YYYYMMDD 입력 어댑터 ─────────────────────────────── */
  var nativeDesc = null;
  function getNativeDesc() {
    if (nativeDesc) return nativeDesc;
    try {
      if (typeof HTMLInputElement !== 'undefined' && HTMLInputElement.prototype) {
        nativeDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      }
    } catch (e) {}
    if (!nativeDesc) {
      nativeDesc = {
        get: function () { return this._sajuRawValue == null ? '' : this._sajuRawValue; },
        set: function (v) { this._sajuRawValue = String(v); }
      };
    }
    return nativeDesc;
  }

  function wrapYmdInput(el) {
    if (!el || el.__sajuYmdWrapped) return;
    el.__sajuYmdWrapped = true;
    var desc = getNativeDesc();
    function getNative() { var v = desc.get.call(el); return String(v == null ? '' : v); }
    function setNative(v) { desc.set.call(el, v == null ? '' : String(v)); }

    /* 속성 value 가 YYYY-MM-DD 로 남아 있으면 YYYYMMDD 로 바꾼다 */
    var cur = getNative();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimStr(cur))) setNative(canonicalToYmd(cur));

    try {
      Object.defineProperty(el, 'value', {
        configurable: true,
        enumerable: true,
        get: function () { return ymdToCanonical(getNative()); },
        set: function (v) { setNative(canonicalToYmd(v)); }
      });
    } catch (e) { return; }

    try {
      el.setAttribute('type', 'text');
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('pattern', '[0-9]{8}');
      el.setAttribute('maxlength', '8');
      el.setAttribute('autocomplete', 'bday');
      el.setAttribute('spellcheck', 'false');
      el.setAttribute('autocapitalize', 'off');
      el.setAttribute('data-ymd', '1');
      if (!el.getAttribute('placeholder')) el.setAttribute('placeholder', '19621101');
    } catch (e) {}

    var hint = document.createElement('div');
    hint.id = el.id ? (el.id + '_ymdHint') : 'sajuYmdHint';
    hint.className = 'saju-ymd-hint';
    hint.style.cssText = 'margin:6px 0 0;font-size:12.5px;line-height:1.5;color:#5b6a84;font-weight:600;word-break:keep-all;';
    hint.textContent = T().hint;
    try {
      el.setAttribute('aria-describedby', hint.id);
      if (el.parentNode) el.parentNode.insertBefore(hint, el.nextSibling);
    } catch (e) {}

    function refreshHint() {
      var raw = getNative();
      var d = digits8(raw);
      var bad = false;
      if (raw.length > 0) {
        if (d.length !== 8) bad = true;
        else if (!isRealSolar(d) && !isRealLunar(d)) bad = true;
      }
      hint.textContent = bad ? T().bad : T().hint;
      hint.style.color = bad ? '#b3261e' : '#5b6a84';
    }
    function sanitize() {
      var raw = getNative();
      var d = digits8(raw);
      if (raw !== d) {
        var pos = null;
        try { pos = el.selectionStart; } catch (e) {}
        setNative(d);
        try { if (pos != null) el.setSelectionRange(Math.min(pos, d.length), Math.min(pos, d.length)); } catch (e) {}
      }
      refreshHint();
    }
    try {
      el.addEventListener('input', sanitize);
      el.addEventListener('change', sanitize);
      el.addEventListener('blur', sanitize);
    } catch (e) {}
    refreshHint();
  }

  /* ── ② 무료 한줄 -> 유료 상세 이어받기 (요약 카드 + 입력 칸 숨김) ────── */
  function fieldDefs(mode) {
    if (mode === 'pet') return { name: 'ownerName', date: 'ownerBirthDate', cal: null, gender: null };
    if (mode === 'pair') return { name: 'userNameA', date: 'birthDateA', cal: 'calendarTypeA', gender: 'genderA' };
    return { name: 'userName', date: 'birthDate', cal: 'calendarType', gender: 'gender' };
  }

  function snapshot(st, includeGender) {
    var name = cleanName(st.nameEl && st.nameEl.value);
    var cal = (st.calEl && st.calEl.value === 'lunar') ? 'lunar' : 'solar';
    var ymd = digits8(canonicalToYmd(st.dateEl && st.dateEl.value));
    if (!name || !isValidBirthYmd(ymd, cal)) return null;
    var out = { name: name, birthYmd: ymd, cal: cal };
    if (includeGender && st.genderEl) {
      var g = cleanGender(st.genderEl.value);
      if (g) out.gender = g;
    }
    return out;
  }

  function refreshSummary(st) {
    if (!st.textEl) return;
    var p = snapshot(st, false);
    if (!p) return;
    var Tt = TXT[st.lang];
    var calTxt = p.cal === 'lunar' ? Tt.lunar : Tt.solar;
    var g = cleanGender(st.profileGender);
    var gTxt = g === 'M' ? Tt.genderM : g === 'F' ? Tt.genderF : g === 'N' ? Tt.genderN : '';
    st.textEl.textContent = p.name + ' · ' +
      p.birthYmd.slice(0, 4) + '-' + p.birthYmd.slice(4, 6) + '-' + p.birthYmd.slice(6, 8) +
      ' (' + calTxt + ')' + (gTxt ? ' · ' + gTxt : '');
  }

  function applyCarry() {
    var mode = '';
    try { mode = String((document.body && document.body.getAttribute('data-saju-carry')) || ''); } catch (e) {}
    if (mode !== 'single' && mode !== 'pet' && mode !== 'pair') return;
    var defs = fieldDefs(mode);
    var nameEl = byId(defs.name), dateEl = byId(defs.date);
    if (!nameEl || !dateEl) return;
    var calEl = defs.cal ? byId(defs.cal) : null;
    var genderEl = defs.gender ? byId(defs.gender) : null;
    var p = readProfile();
    if (!p) return; /* 저장된 정보가 없는 첫 방문자: 일반 입력 칸 그대로 (YYYYMMDD 숫자 입력) */

    /* 값 채우기 (페이지가 읽을 때는 어댑터가 YYYY-MM-DD 로 돌려준다) */
    nameEl.value = p.name;
    dateEl.value = p.birthDate;
    if (calEl) calEl.value = p.cal;
    var hideGender = !!(genderEl && p.gender);
    if (hideGender) genderEl.value = p.gender;

    var st = {
      mode: mode, lang: docLang(),
      nameEl: nameEl, dateEl: dateEl, calEl: calEl, genderEl: genderEl,
      profileGender: p.gender || '',
      hidden: [], editing: false, card: null, textEl: null, btn: null
    };

    /* 숨길 칸: 이름·생년월일·양력/음력, 그리고 저장된 성별이 있으면 성별 */
    var toHide = [nameEl, dateEl];
    if (calEl) toHide.push(calEl);
    if (hideGender) toHide.push(genderEl);
    for (var i = 0; i < toHide.length; i++) {
      var wrap = closestClass(toHide[i], 'field');
      if (!wrap) {
        var par = toHide[i].parentNode;
        wrap = (par && par.nodeType === 1) ? par : null;
      }
      if (!wrap) continue;
      if (wrap.getAttribute('data-saju-hidden') !== '1') {
        wrap.setAttribute('data-saju-hidden', '1');
        wrap.style.display = 'none';
        st.hidden.push(wrap);
      }
      var row = wrap.parentNode;
      if (hasClass(row, 'row-2')) {
        var all = row.querySelectorAll('.field');
        var allHidden = !!(all && all.length > 0);
        for (var j = 0; j < all.length; j++) {
          if (all[j].getAttribute('data-saju-hidden') !== '1') allHidden = false;
        }
        if (allHidden && row.getAttribute('data-saju-hidden') !== '1') {
          row.setAttribute('data-saju-hidden', '1');
          row.style.display = 'none';
          st.hidden.push(row);
        }
      }
    }

    /* 요약 카드는 숨긴 칸 중 가장 위(문서 순서) 자리에 넣는다 */
    var anchors = [];
    for (var k = 0; k < st.hidden.length; k++) {
      var r = closestClass(st.hidden[k], 'row-2');
      anchors.push(r || st.hidden[k]);
    }
    var anchor = firstInDoc(anchors) || st.hidden[0];
    if (!anchor || !anchor.parentNode) return;

    var Tt = TXT[st.lang];
    var card = document.createElement('div');
    card.id = 'sajuProfileSummary';
    card.className = 'saju-profile-summary';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', Tt.summaryLabel);
    card.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;width:100%;box-sizing:border-box;margin:0 0 14px;padding:12px 14px;border:1.5px solid #c9d6ea;border-radius:12px;background:#f5f8fd;color:#1d3154;font-size:15.5px;line-height:1.5;text-align:left;';
    var txtEl = document.createElement('span');
    txtEl.id = 'sajuProfileSummaryText';
    txtEl.style.cssText = 'flex:1 1 auto;min-width:0;font-weight:800;word-break:keep-all;';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'sajuProfileEditBtn';
    btn.style.cssText = 'flex:0 0 auto;width:auto;margin:0;padding:7px 10px;min-height:36px;background:#e8effa;border:1px solid #b9c8e2;border-radius:9px;color:#284679;font-size:13px;font-weight:800;line-height:1.2;cursor:pointer;text-decoration:underline;text-underline-offset:3px;box-sizing:border-box;';
    btn.textContent = Tt.edit;
    card.appendChild(txtEl);
    card.appendChild(btn);
    anchor.parentNode.insertBefore(card, anchor);

    st.card = card; st.textEl = txtEl; st.btn = btn;
    refreshSummary(st);

    function setHidden(on) {
      for (var h = 0; h < st.hidden.length; h++) {
        st.hidden[h].style.display = on ? 'none' : '';
      }
    }
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      st.editing = !st.editing;
      setHidden(!st.editing);
      btn.textContent = st.editing ? Tt.done : Tt.edit;
      if (st.editing) {
        try { st.dateEl.focus(); } catch (e) {}
      } else {
        var s = snapshot(st, true);
        if (s) writeProfile(s);
        refreshSummary(st);
      }
    });

    function onChange(ev) {
      var target = ev && ev.target;
      if (st.genderEl && target === st.genderEl) {
        var gv = cleanGender(st.genderEl.value);
        if (gv) {
          st.profileGender = gv;
          var sg = snapshot(st, false);
          if (sg) { sg.gender = gv; writeProfile(sg); }
        }
        refreshSummary(st);
        return;
      }
      var s = snapshot(st, false);
      if (s) {
        writeProfile(s);
        refreshSummary(st);
      } else if (!st.editing) {
        /* 페이지가 값을 비웠을 때(예: '처음으로' 초기화) 입력 칸을 다시 연다 */
        st.editing = true;
        setHidden(false);
        btn.textContent = Tt.done;
      }
    }
    var watch = [nameEl, dateEl];
    if (calEl) watch.push(calEl);
    if (genderEl) watch.push(genderEl);
    for (var w = 0; w < watch.length; w++) {
      try {
        watch[w].addEventListener('input', onChange);
        watch[w].addEventListener('change', onChange);
      } catch (e) {}
    }

    /* 숨긴 칸이 비어 있는데 미리보기를 누르면 입력 칸을 다시 연다 */
    try {
      document.addEventListener('click', function (ev) {
        var tgt = ev && ev.target;
        while (tgt && tgt !== document) {
          if (tgt.id === 'previewBtn') {
            if (!st.editing && !snapshot(st, false)) {
              st.editing = true;
              setHidden(false);
              btn.textContent = Tt.done;
            }
            break;
          }
          tgt = tgt.parentNode;
        }
      }, true);
    } catch (e) {}
  }

  /* 단체운(모임) 페이지: 1번(나) 칸에 저장된 프로필의 이름·성별·태어난 해를 채운다 */
  window.__sajuProfileApplyGroup = function (roster) {
    try {
      if (!roster || !roster.length) return false;
      var p = readProfile();
      if (!p) return false;
      var m = roster[0];
      if (!m) return false;
      m.name = p.name;
      if (p.gender === 'M' || p.gender === 'F') m.gender = p.gender;
      m.birthYear = p.birthYmd.slice(0, 4);
      return true;
    } catch (e) { return false; }
  };

  window.__sajuProfile = {
    key: PROFILE_KEY,
    read: readProfile,
    write: writeProfile,
    canonicalToYmd: canonicalToYmd,
    ymdToCanonical: ymdToCanonical,
    isValidBirthYmd: isValidBirthYmd
  };

  function init() {
    for (var i = 0; i < YMD_IDS.length; i++) {
      var el = byId(YMD_IDS[i]);
      if (el) wrapYmdInput(el);
    }
    applyCarry();
  }

  if (typeof document === 'undefined') return;
  if (!document.body) {
    try { document.addEventListener('DOMContentLoaded', init); } catch (e) {}
  } else {
    init();
  }
})();
