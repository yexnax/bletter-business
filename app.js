/* BLETTER 비즈니스 — business.bletter.kr
 * · 모바일 메뉴 토글
 * · 8단계 캠페인 등록 신청서 유효성 검사
 * · 접수 요약 미리보기 · 전체 복사 · mailto(ad@bletter.kr) 바로 보내기
 * · 제출 데이터는 어디에도 전송하지 않습니다. (서버 없음)
 */
(function () {
  "use strict";

  var CONTACT_EMAIL = "ad@bletter.kr";

  /* ───────────── 1. 모바일 메뉴 ───────────── */
  var navToggle = document.getElementById("navToggle");
  var siteNav = document.getElementById("siteNav");
  if (navToggle && siteNav) {
    var setNavOpen = function (open) {
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      navToggle.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
      siteNav.classList.toggle("is-open", open);
    };
    navToggle.addEventListener("click", function () {
      setNavOpen(navToggle.getAttribute("aria-expanded") !== "true");
    });
    siteNav.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest("a")) setNavOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && siteNav.classList.contains("is-open")) setNavOpen(false);
    });
  }

  /* ───────────── 2. 신청서 ───────────── */
  var form = document.getElementById("applyForm");
  if (!form) return;

  var $ = function (id) { return document.getElementById(id); };
  var preview = $("submissionPreview");
  var previewList = $("previewList");
  var previewStatus = $("previewStatus");
  var copyBtn = $("copyBtn");
  var mailBtn = $("mailBtn");
  var copyStatus = $("copyStatus");
  var errorSummary = $("formErrorSummary");
  var resetBtn = $("resetBtn");

  var lastSummary = { text: "", subject: "", items: [] };

  function val(id) {
    var el = $(id);
    return el ? String(el.value || "").trim() : "";
  }

  function selectedValues(name) {
    return Array.prototype.slice.call(form.querySelectorAll('input[name="' + name + '"]:checked'))
      .map(function (el) { return el.value; });
  }

  function parseTags(raw) {
    return raw.split(/[,\s]+/).map(function (t) {
      return t.replace(/^#+/, "").trim();
    }).filter(Boolean);
  }

  function isValidEmail(s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
  }

  function isValidPhone(s) {
    var digits = s.replace(/[^0-9]/g, "");
    return /^[0-9()+\-\s]+$/.test(s) && digits.length >= 8 && digits.length <= 15;
  }

  /* 필드별 검사 — {ok, message} 반환 */
  var checks = {
    brand: function () {
      if (!val("f-brand")) return { ok: false, message: "브랜드명(상호)을 입력해 주세요." };
      return { ok: true };
    },
    name: function () {
      if (!val("f-name")) return { ok: false, message: "담당자 이름을 입력해 주세요." };
      return { ok: true };
    },
    contact: function () {
      var phone = val("f-phone");
      var email = val("f-email");
      if (!phone && !email) return { ok: false, message: "휴대폰 또는 이메일 중 하나 이상을 입력해 주세요." };
      if (phone && !isValidPhone(phone)) return { ok: false, message: "휴대폰 번호 형식을 확인해 주세요. (예: 010-0000-0000)" };
      if (email && !isValidEmail(email)) return { ok: false, message: "이메일 주소 형식을 확인해 주세요. (예: brand@example.com)" };
      return { ok: true };
    },
    offer: function () {
      if (!val("f-offer")) return { ok: false, message: "제공 품목·가격 또는 확정 원고료를 입력해 주세요." };
      return { ok: true };
    },
    headcount: function () {
      var raw = val("f-headcount");
      if (!raw) return { ok: false, message: "모집 인원을 입력해 주세요." };
      var n = Number(raw);
      if (!isFinite(n) || Math.floor(n) !== n || n < 1) return { ok: false, message: "모집 인원은 1명 이상의 정수로 입력해 주세요." };
      return { ok: true };
    },
    deadline: function () {
      var raw = val("f-deadline");
      if (!raw) return { ok: false, message: "모집 마감일을 선택해 주세요." };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { ok: false, message: "모집 마감일 형식을 확인해 주세요." };
      return { ok: true };
    },
    channels: function () {
      if (selectedValues("channels").length === 0) return { ok: false, message: "희망 채널을 하나 이상 선택해 주세요." };
      return { ok: true };
    },
    ctype: function () {
      if (selectedValues("ctype").length === 0) return { ok: false, message: "캠페인 유형을 하나 선택해 주세요." };
      return { ok: true };
    },
    link: function () {
      if (!val("f-link")) return { ok: false, message: "매장 주소 또는 상품·지원 링크 URL을 입력해 주세요." };
      return { ok: true };
    },
    mission: function () {
      if (!val("f-mission")) return { ok: false, message: "필수 미션·불가능 일정을 입력해 주세요. (없으면 “없음”이라고 적어 주세요)" };
      return { ok: true };
    },
    tags: function () {
      var raw = val("f-tags");
      if (!raw) return { ok: false, message: "필수 키워드·해시태그를 입력해 주세요." };
      var tags = parseTags(raw);
      if (tags.length === 0) return { ok: false, message: "필수 키워드·해시태그를 입력해 주세요." };
      if (tags.length > 3) return { ok: false, message: "해시태그는 최대 3개까지 입력할 수 있습니다. (현재 " + tags.length + "개)" };
      return { ok: true };
    },
    agree: function () {
      var el = $("f-agree");
      if (!el || !el.checked) return { ok: false, message: "광고주 필수 확인 사항에 동의해 주세요." };
      return { ok: true };
    }
  };

  var errorEls = {
    brand: "err-brand", name: "err-name", contact: "err-contact", offer: "err-offer",
    headcount: "err-headcount", deadline: "err-deadline", channels: "err-channels",
    ctype: "err-ctype", link: "err-link", mission: "err-mission", tags: "err-tags", agree: "err-agree"
  };
  var fieldInputs = {
    brand: ["f-brand"], name: ["f-name"], contact: ["f-phone", "f-email"], offer: ["f-offer"],
    headcount: ["f-headcount"], deadline: ["f-deadline"], channels: [], ctype: [],
    link: ["f-link"], mission: ["f-mission"], tags: ["f-tags"], agree: ["f-agree"]
  };

  function setError(key, message) {
    var el = $(errorEls[key]);
    if (el) {
      el.textContent = message || "";
      el.hidden = !message;
    }
    (fieldInputs[key] || []).forEach(function (id) {
      var input = $(id);
      if (input) input.classList.toggle("is-invalid", !!message);
      if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
    });
  }

  function clearErrors() {
    Object.keys(errorEls).forEach(function (key) { setError(key, ""); });
    if (errorSummary) { errorSummary.hidden = true; errorSummary.textContent = ""; }
  }

  function validateAll() {
    var errors = [];
    Object.keys(checks).forEach(function (key) {
      var res = checks[key]();
      if (res.ok) {
        setError(key, "");
      } else {
        setError(key, res.message);
        errors.push({ key: key, message: res.message, el: $(fieldInputs[key][0]) || $(errorEls[key]) });
      }
    });
    return errors;
  }

  function focusField(err) {
    if (!err) return;
    var target = err.el;
    if (err.key === "channels") target = form.querySelector('input[name="channels"]');
    if (err.key === "ctype") target = form.querySelector('input[name="ctype"]');
    if (target && typeof target.focus === "function") {
      target.focus({ preventScroll: false });
      if (typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  function buildSummary() {
    var brand = val("f-brand");
    var name = val("f-name");
    var phone = val("f-phone");
    var email = val("f-email");
    var offer = val("f-offer");
    var headcount = val("f-headcount");
    var deadline = val("f-deadline");
    var channels = selectedValues("channels").join(", ");
    var ctype = selectedValues("ctype").join(", ");
    var link = val("f-link");
    var mission = val("f-mission");
    var tags = parseTags(val("f-tags")).map(function (t) { return "#" + t; }).join(" ");

    var items = [
      ["브랜드명 (상호)", brand],
      ["담당자 이름", name],
      ["휴대폰", phone || "-"],
      ["이메일", email || "-"],
      ["제공 품목·가격 / 확정 원고료", offer],
      ["모집 인원", headcount + "명"],
      ["모집 마감일", deadline],
      ["희망 채널", channels],
      ["캠페인 유형", ctype],
      ["매장 주소 / 상품·지원 링크", link],
      ["필수 미션 · 불가능 일정", mission],
      ["필수 키워드·해시태그", tags],
      ["확인 동의", "광고주 필수 확인 사항 동의 (표시·광고 / 환불·취소 / 초상권·2차 활용 / 유지·검수 / 개인정보)"]
    ];

    var subject = "[브레터 비즈니스] 캠페인 등록 신청 — " + brand;
    var lines = ["[BLETTER 비즈니스] 캠페인 등록 신청서", ""];
    items.forEach(function (row) { lines.push(row[0] + ": " + row[1]); });
    lines.push("");
    lines.push("— 본 신청서는 business.bletter.kr 셀프 등록 신청서에서 작성되었습니다.");
    lines.push("수신: " + CONTACT_EMAIL);
    return { items: items, subject: subject, text: lines.join("\n") };
  }

  function renderPreview(summary) {
    previewList.innerHTML = "";
    summary.items.forEach(function (row) {
      var dt = document.createElement("dt");
      dt.textContent = row[0];
      var dd = document.createElement("dd");
      dd.textContent = row[1];
      previewList.appendChild(dt);
      previewList.appendChild(dd);
    });
    mailBtn.href = "mailto:" + CONTACT_EMAIL +
      "?subject=" + encodeURIComponent(summary.subject) +
      "&body=" + encodeURIComponent(summary.text);
    preview.hidden = false;
  }

  function hidePreview() {
    if (preview && !preview.hidden) {
      preview.hidden = true;
    }
    if (copyStatus) copyStatus.textContent = "";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErrors();
    var errors = validateAll();
    if (errors.length > 0) {
      hidePreview();
      if (errorSummary) {
        errorSummary.textContent = "입력하지 않았거나 형식이 맞지 않는 항목이 " + errors.length + "개 있습니다. 표시된 항목을 확인해 주세요.";
        errorSummary.hidden = false;
      }
      previewStatus.textContent = "";
      focusField(errors[0]);
      return;
    }
    lastSummary = buildSummary();
    renderPreview(lastSummary);
    if (previewStatus) previewStatus.textContent = "검증 통과 · 접수 요약이 만들어졌습니다.";
    if (copyStatus) copyStatus.textContent = "";
    preview.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /* 입력을 고치면 해당 오류를 지우고, 만들어 둔 요약은 최신 내용과 어긋나지 않도록 숨긴다 */
  form.addEventListener("input", function (e) {
    var t = e.target;
    if (!t) return;
    var keyForInput = {
      "f-brand": "brand", "f-name": "name", "f-phone": "contact", "f-email": "contact",
      "f-offer": "offer", "f-headcount": "headcount", "f-deadline": "deadline",
      "f-link": "link", "f-mission": "mission", "f-tags": "tags", "f-agree": "agree"
    };
    var key = keyForInput[t.id];
    if (key) setError(key, "");
    if (t.name === "channels") setError("channels", "");
    if (t.name === "ctype") setError("ctype", "");
    if (errorSummary.hidden === false) { /* 요약 문구는 유지 */ }
    hidePreview();
  });

  form.addEventListener("change", function (e) {
    var t = e.target;
    if (!t) return;
    if (t.name === "channels") setError("channels", "");
    if (t.name === "ctype") setError("ctype", "");
    if (t.id === "f-agree") setError("agree", "");
    hidePreview();
  });

  /* ───────────── 3. 복사 ───────────── */
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  copyBtn.addEventListener("click", function () {
    if (!lastSummary.text) return;
    copyText(lastSummary.text).then(function (ok) {
      if (copyStatus) {
        copyStatus.textContent = ok
          ? "신청 내용 전체를 복사했습니다. 메일에 붙여넣어 " + CONTACT_EMAIL + "로 보내 주세요."
          : "자동 복사가 되지 않았습니다. 접수 요약 부분을 직접 선택해 복사해 주세요.";
      }
    });
  });

  /* ───────────── 4. 초기화 ───────────── */
  resetBtn.addEventListener("click", function () {
    form.reset();
    clearErrors();
    hidePreview();
    lastSummary = { text: "", subject: "", items: [] };
    var first = $("f-brand");
    if (first) first.focus();
  });

  /* mailto 링크 클릭 시 상태 안내 */
  mailBtn.addEventListener("click", function () {
    if (copyStatus) {
      copyStatus.textContent = "메일 앱이 열리면 받는 사람 " + CONTACT_EMAIL + "과 첨부된 신청서 내용을 확인한 뒤 전송을 눌러 주세요.";
    }
  });
})();
