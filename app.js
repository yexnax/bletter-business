/* BLETTER 비즈니스 — business.bletter.kr
 * · 모바일 메뉴 토글
 * · bletter.kr 실시간 캠페인 수치 (campaigns.json fetch · 실패 시 HTML 기본값 유지)
 * · 8단계 캠페인 등록 신청서 유효성 검사
 * · Supabase brand_inquiries 원클릭 접수 (INSERT 전용 publishable 키만 사용)
 * · 접수 실패 시 접수 요약 복사 · mailto(ad@bletter.kr) 안전 폴백
 */
(function () {
  "use strict";

  var CONTACT_EMAIL = "ad@bletter.kr";

  /* ───────────── 0. 공개 설정 (publishable 키만 — service_role 등 비밀키 금지) ───────────── */
  var SUPABASE_URL = "https://jpszwbjqcrklxsxahniy.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_KlAGP1AVgdeSbjRz1yze-g_z57UUX7T";
  var INQUIRY_ENDPOINT = SUPABASE_URL + "/rest/v1/brand_inquiries";
  var THUMB_BUCKET = "brand-thumbnails";
  var THUMB_MAX_BYTES = 5242880;
  var THUMB_TYPES = ["image/jpeg", "image/png", "image/webp"];
  var LIVE_STATS_URL = "https://bletter.kr/data/campaigns.json";

  /* ───────────── 0-1. bletter.kr 실시간 캠페인 수치 ───────────── */
  var STAT_FALLBACK = { total: 8508, paid: 2100, reward50k: 362, clip: 409, xhs: 106, global: 117 };

  /* 해외 판별 규칙 — bletter.kr config.js 의 window.BletterOverseas 와 동일한 기준 */
  var PROVINCES = ["서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
  var DEST = [
    "도쿄", "오사카", "후쿠오카", "교토", "삿포로", "오키나와", "나고야",
    "다낭", "하노이", "호치민", "나트랑", "푸꾸옥", "방콕", "치앙마이", "푸켓", "파타야",
    "발리", "자카르타", "싱가포르", "쿠알라룸푸르", "코타키나발루", "세부", "보라카이", "마닐라",
    "타이베이", "가오슝", "홍콩", "마카오", "상하이", "베이징", "칭다오", "괌", "사이판", "하와이",
    "파리", "런던", "로마", "바르셀로나", "프라하", "뉴욕", "라스베가스", "시드니", "멜버른",
    "일본", "베트남", "태국", "인도네시아", "말레이시아", "필리핀", "대만", "중국", "유럽",
    "이탈리아", "스페인", "스위스", "독일", "체코", "미국", "캐나다", "호주", "뉴질랜드"
  ];
  var DEST_RE = new RegExp("(^|[^가-힣])(?:" + DEST.join("|") + ")(?![가-힣])");
  var LA_RE = /(^|[^A-Za-z])LA(?![A-Za-z])/;
  var TRAVEL_RE = /(여행|투어|패키지|입장권|항공권|항공|호텔|숙소|리조트|숙박|현지|예약|유람선|크루즈|관광|명소|랜드마크|자유여행)/;
  var EXCLUDE_RE = /(일본어|중국어|스페인어|영어|회화|면접|hsk|인강|수강권|어학|학습|공부|필사|100일|180일|영양제|보조제|프로폴리스|기버터|마누카|리포좀|글루타치온|유산균|비타민|도서|교재|제품|구매평|페이백|맛집|식당|레스토랑|카페|디저트|베이글|버거|피자|치킨|고기|국수|라멘|우동|초밥|스시|돈까스|덮밥|돈부리|오마카세|분식|빵|제과|파스타|뷔페|훠궈|마라|딤섬|베이징덕|주점|포차|호프|술집|바비큐|바베큐|아로마|마사지|테라피|스파|왁싱|헤어|미용|사진관|파티룸)/;

  function isOverseas(c) {
    if (!c) return false;
    var regs = c.regions || [];
    for (var i = 0; i < regs.length; i++) {
      if (PROVINCES.indexOf(regs[i]) !== -1) return false;
    }
    var t = [c.title || "", c.titleOriginal || "", c.offer || "", c.district || ""].join(" ");
    if (!t) return false;
    var low = t.toLowerCase();
    if (t.indexOf("해외") !== -1) return true;
    if (/esim|e-sim|usim/.test(low) || t.indexOf("유심사") !== -1 || t.indexOf("이심닷컴") !== -1) return true;
    if (t.indexOf("구매대행") !== -1 || t.indexOf("해외배송") !== -1) return true;
    if (EXCLUDE_RE.test(low)) return false;
    if (t.indexOf("항공권") !== -1) return true;
    if (DEST_RE.test(t) || LA_RE.test(t)) {
      if (TRAVEL_RE.test(t) || c.category === "숙박·여행") return true;
    }
    return false;
  }

  function numberText(n) {
    try { return Number(n).toLocaleString("ko-KR"); } catch (e) { return String(n); }
  }

  function setStat(key, value) {
    if (typeof value !== "number" || !isFinite(value)) return;
    var nodes = document.querySelectorAll('[data-stat="' + key + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = numberText(value);
  }

  function formatKst(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    return m[1] + "." + m[2] + "." + m[3] + " " + m[4] + ":" + m[5] + " KST";
  }

  function computeStats(campaigns) {
    var paid = 0, reward50k = 0, clip = 0, xhs = 0, global = 0;
    campaigns.forEach(function (c) {
      var channels = c.channels || [];
      if (c.rewardKind === "원고료 확정") {
        paid++;
        if ((c.reward || 0) >= 50000) reward50k++;
      }
      if (channels.indexOf("클립") !== -1) clip++;
      if (channels.indexOf("샤오홍슈") !== -1) xhs++;
      if (isOverseas(c) || channels.indexOf("샤오홍슈") !== -1) global++;
    });
    return { total: campaigns.length, paid: paid, reward50k: reward50k, clip: clip, xhs: xhs, global: global };
  }

  function applyLiveStats(data) {
    if (!data || !Array.isArray(data.campaigns) || data.campaigns.length === 0) return false;
    var s = computeStats(data.campaigns);
    Object.keys(s).forEach(function (k) { setStat(k, s[k]); });
    var note = document.getElementById("dataNote");
    var label = formatKst(data.generatedAt);
    if (note && label) note.textContent = label;
    return true;
  }

  function loadLiveStats() {
    if (typeof window.fetch !== "function") return;
    fetch(LIVE_STATS_URL, { cache: "default" }).then(function (res) {
      if (!res.ok) throw new Error("stats " + res.status);
      return res.json();
    }).then(function (data) {
      if (!applyLiveStats(data)) throw new Error("stats format");
    }).catch(function () {
      Object.keys(STAT_FALLBACK).forEach(function (k) { setStat(k, STAT_FALLBACK[k]); });
    });
  }

  loadLiveStats();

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
  var submitBtn = $("submitBtn");
  var successBox = $("submissionSuccess");
  var successCopyBtn = $("successCopyBtn");
  var successCopyStatus = $("successCopyStatus");
  var successMeta = $("successMeta");
  var successThumbNote = $("successThumbNote");
  var successMailBtn = $("successMailBtn");
  var thumbInput = $("f-thumbnail");
  var thumbEmpty = $("thumbEmpty");
  var thumbPreview = $("thumbPreview");
  var thumbPreviewImg = $("thumbPreviewImg");
  var thumbName = $("thumbName");
  var thumbSize = $("thumbSize");
  var thumbRemoveBtn = $("thumbRemoveBtn");
  var thumbError = $("err-thumbnail");
  var thumbFile = null;
  var thumbPreviewUrl = null;
  var submitDefaultLabel = submitBtn ? submitBtn.textContent : "신청서 바로 접수하기";
  var isSubmitting = false;

  var lastSummary = { text: "", subject: "", items: [], record: null, brand: "" };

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

  function composeSummaryText(items) {
    var lines = ["[BLETTER 비즈니스] 캠페인 등록 신청서", ""];
    items.forEach(function (row) { lines.push(row[0] + ": " + row[1]); });
    lines.push("");
    lines.push("— 본 신청서는 business.bletter.kr 셀프 등록 신청서에서 작성되었습니다.");
    lines.push("수신: " + CONTACT_EMAIL);
    return lines.join("\n");
  }

  function insertSummaryRowBeforeAgree(summary, row) {
    var insertAt = summary.items.length;
    for (var i = 0; i < summary.items.length; i++) {
      if (summary.items[i][0] === "확인 동의") { insertAt = i; break; }
    }
    summary.items.splice(insertAt, 0, row);
    summary.text = composeSummaryText(summary.items);
  }

  function setSummaryThumbnail(summary, url) {
    summary.record.thumbnail_url = url || null;
    if (url) insertSummaryRowBeforeAgree(summary, ["대표 썸네일 이미지 URL", url]);
  }

  function noteSummaryThumbnailFailure(summary) {
    summary.record.thumbnail_url = null;
    summary.record.payload.thumbnail_upload = "failed";
    insertSummaryRowBeforeAgree(summary, ["대표 썸네일 이미지", "자동 업로드 실패 — 이미지는 " + CONTACT_EMAIL + "로 별도 전송 필요"]);
  }

  function buildSummary() {
    var brand = val("f-brand");
    var name = val("f-name");
    var phone = val("f-phone");
    var email = val("f-email");
    var offer = val("f-offer");
    var headcount = val("f-headcount");
    var deadline = val("f-deadline");
    var channelList = selectedValues("channels");
    var ctype = selectedValues("ctype").join(", ");
    var link = val("f-link");
    var mission = val("f-mission");
    var tagList = parseTags(val("f-tags"));
    var tags = tagList.map(function (t) { return "#" + t; }).join(" ");

    var items = [
      ["브랜드명 (상호)", brand],
      ["담당자 이름", name],
      ["휴대폰", phone || "-"],
      ["이메일", email || "-"],
      ["제공 품목·가격 / 확정 원고료", offer],
      ["모집 인원", headcount + "명"],
      ["모집 마감일", deadline],
      ["희망 채널", channelList.join(", ")],
      ["캠페인 유형", ctype],
      ["매장 주소 / 상품·지원 링크", link],
      ["필수 미션 · 불가능 일정", mission],
      ["필수 키워드·해시태그", tags],
      ["확인 동의", "광고주 필수 확인 사항 동의 (표시·광고 / 환불·취소 / 초상권·2차 활용 / 유지·검수 / 개인정보)"]
    ];

    var subject = "[브레터 비즈니스] 캠페인 등록 신청 — " + brand;
    var text = composeSummaryText(items);

    var record = {
      brand_name: brand,
      contact_name: name,
      email: email || null,
      phone: phone || null,
      channels: channelList,
      campaign_type: ctype,
      budget_text: offer,
      mission: mission,
      thumbnail_url: null,
      payload: {
        offer: offer,
        headcount: Number(headcount),
        deadline: deadline,
        link: link,
        tags: tagList,
        agree: true,
        source: "business.bletter.kr",
        submitted_at: new Date().toISOString()
      }
    };

    return { items: items, subject: subject, text: text, record: record, brand: brand, thumbnailFile: thumbFile, thumbUploadFailed: false };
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
    if (preview && !preview.hidden) preview.hidden = true;
    if (copyStatus) copyStatus.textContent = "";
  }

  function hideSuccess() {
    if (successBox && !successBox.hidden) successBox.hidden = true;
    if (successCopyStatus) successCopyStatus.textContent = "";
    if (successThumbNote) { successThumbNote.hidden = true; successThumbNote.textContent = ""; }
    if (submitBtn && !isSubmitting) {
      submitBtn.disabled = false;
      submitBtn.textContent = submitDefaultLabel;
    }
  }

  function formatKstNow() {
    try {
      var p = {};
      new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false
      }).formatToParts(new Date()).forEach(function (part) { p[part.type] = part.value; });
      if (p.year) return p.year + "." + p.month + "." + p.day + " " + p.hour + ":" + p.minute + " KST";
    } catch (e) { /* fall through */ }
    return "";
  }

  function showSuccess(summary) {
    if (preview) preview.hidden = true;
    if (copyStatus) copyStatus.textContent = "";
    if (successMeta) {
      var now = formatKstNow();
      successMeta.textContent = (now ? "접수 시각 " + now + " · " : "") + "회신 " + CONTACT_EMAIL + " (평균 24시간 내)";
    }
    if (successThumbNote) {
      if (summary.thumbUploadFailed) {
        successThumbNote.textContent = "대표 썸네일 이미지는 자동 업로드되지 않았습니다. 신청서는 정상 접수되었으니, 이미지는 " + CONTACT_EMAIL + "로 보내 주세요.";
        successThumbNote.hidden = false;
      } else if (summary.record && summary.record.thumbnail_url) {
        successThumbNote.textContent = "대표 썸네일 이미지가 신청서에 함께 저장되었습니다.";
        successThumbNote.hidden = false;
      } else {
        successThumbNote.textContent = "";
        successThumbNote.hidden = true;
      }
    }
    if (successMailBtn) {
      successMailBtn.href = "mailto:" + CONTACT_EMAIL +
        "?subject=" + encodeURIComponent("[브레터 비즈니스] 접수 문의 — " + summary.brand);
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "접수 완료";
    }
    if (successBox) {
      successBox.hidden = false;
      successBox.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function showFallback(summary, message) {
    isSubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = submitDefaultLabel;
    }
    renderPreview(summary);
    if (previewStatus) previewStatus.textContent = "자동 접수 실패 · 복사 또는 메일로 접수";
    if (copyStatus) copyStatus.textContent = message || "";
    if (preview) preview.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function uploadThumbnail(file) {
    var ext = file.type === "image/png" ? "png" : (file.type === "image/webp" ? "webp" : "jpg");
    var rand = "";
    try {
      var bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) rand += ("0" + bytes[i].toString(16)).slice(-2);
    } catch (err) {
      rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
    }
    var path = "thumb-" + Date.now() + "-" + rand + "." + ext;
    return fetch(SUPABASE_URL + "/storage/v1/object/" + THUMB_BUCKET + "/" + path, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Authorization": "Bearer " + SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": file.type
      },
      body: file
    }).then(function (res) {
      if (!res.ok) throw new Error("thumb " + res.status);
      return SUPABASE_URL + "/storage/v1/object/public/" + THUMB_BUCKET + "/" + path;
    });
  }

  function submitInquiry(summary) {
    if (isSubmitting) return;
    hideSuccess();
    hidePreview();
    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "접수 중…";
    }
    var uploadPromise = summary.thumbnailFile
      ? uploadThumbnail(summary.thumbnailFile).then(function (url) { return url; }, function () { return null; })
      : Promise.resolve(null);

    uploadPromise.then(function (thumbUrl) {
      if (thumbUrl) {
        setSummaryThumbnail(summary, thumbUrl);
      } else if (summary.thumbnailFile) {
        summary.thumbUploadFailed = true;
        noteSummaryThumbnailFailure(summary);
      }
      return fetch(INQUIRY_ENDPOINT, {
        method: "POST",
        headers: {
          "apikey": SUPABASE_PUBLISHABLE_KEY,
          "Authorization": "Bearer " + SUPABASE_PUBLISHABLE_KEY,
          "Content-Type": "application/json",
          "Prefer": "return=minimal"
        },
        body: JSON.stringify(summary.record)
      });
    }).then(function (res) {
      if (!res.ok) throw new Error("inquiry " + res.status);
      isSubmitting = false;
      showSuccess(summary);
    }).catch(function () {
      showFallback(summary, "자동 접수 연결에 실패했습니다. 아래 요약을 복사해 " + CONTACT_EMAIL + "로 보내 주세요.");
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (isSubmitting) return;
    clearErrors();
    var errors = validateAll();
    if (errors.length > 0) {
      hidePreview();
      hideSuccess();
      if (errorSummary) {
        errorSummary.textContent = "입력하지 않았거나 형식이 맞지 않는 항목이 " + errors.length + "개 있습니다. 표시된 항목을 확인해 주세요.";
        errorSummary.hidden = false;
      }
      if (previewStatus) previewStatus.textContent = "";
      focusField(errors[0]);
      return;
    }
    lastSummary = buildSummary();
    submitInquiry(lastSummary);
  });

  /* 입력을 고치면 해당 오류를 지우고, 이전 접수 결과·요약은 최신 내용과 어긋나지 않도록 숨긴다 */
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
    hidePreview();
    hideSuccess();
  });

  form.addEventListener("change", function (e) {
    var t = e.target;
    if (!t) return;
    if (t.name === "channels") setError("channels", "");
    if (t.name === "ctype") setError("ctype", "");
    if (t.id === "f-agree") setError("agree", "");
    hidePreview();
    hideSuccess();
  });

  /* ───────────── 2-1. 대표 썸네일 이미지 (선택) ───────────── */
  function setThumbError(message) {
    if (!thumbError) return;
    thumbError.textContent = message || "";
    thumbError.hidden = !message;
  }

  function clearThumb() {
    if (thumbPreviewUrl) {
      try { URL.revokeObjectURL(thumbPreviewUrl); } catch (err) { /* ignore */ }
      thumbPreviewUrl = null;
    }
    thumbFile = null;
    if (thumbInput) thumbInput.value = "";
    if (thumbPreviewImg) { thumbPreviewImg.removeAttribute("src"); thumbPreviewImg.alt = "대표 썸네일 미리보기"; }
    if (thumbName) thumbName.textContent = "";
    if (thumbSize) thumbSize.textContent = "";
    if (thumbPreview) thumbPreview.hidden = true;
    if (thumbEmpty) thumbEmpty.hidden = false;
  }

  function formatFileSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "") + "MB";
    return Math.max(1, Math.round(bytes / 1024)) + "KB";
  }

  if (thumbInput) {
    thumbInput.addEventListener("change", function () {
      var file = thumbInput.files && thumbInput.files[0];
      setThumbError("");
      if (!file) { clearThumb(); hidePreview(); hideSuccess(); return; }
      if (THUMB_TYPES.indexOf(file.type) === -1) {
        clearThumb();
        setThumbError("JPG · PNG · WEBP 이미지만 올릴 수 있습니다.");
        return;
      }
      if (file.size > THUMB_MAX_BYTES) {
        clearThumb();
        setThumbError("이미지 파일은 최대 5MB까지 올릴 수 있습니다.");
        return;
      }
      if (thumbPreviewUrl) {
        try { URL.revokeObjectURL(thumbPreviewUrl); } catch (err) { /* ignore */ }
      }
      thumbFile = file;
      thumbPreviewUrl = URL.createObjectURL(file);
      if (thumbPreviewImg) {
        thumbPreviewImg.src = thumbPreviewUrl;
        thumbPreviewImg.alt = "대표 썸네일 미리보기: " + file.name;
      }
      if (thumbName) thumbName.textContent = file.name;
      if (thumbSize) thumbSize.textContent = formatFileSize(file.size) + " · " + (file.type === "image/png" ? "PNG" : file.type === "image/webp" ? "WEBP" : "JPG");
      if (thumbEmpty) thumbEmpty.hidden = true;
      if (thumbPreview) thumbPreview.hidden = false;
      hidePreview();
      hideSuccess();
    });
  }

  if (thumbRemoveBtn) {
    thumbRemoveBtn.addEventListener("click", function () {
      clearThumb();
      setThumbError("");
      hidePreview();
      hideSuccess();
    });
  }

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

  function bindCopy(btn, statusEl) {
    if (!btn || !statusEl) return;
    btn.addEventListener("click", function () {
      if (!lastSummary.text) return;
      copyText(lastSummary.text).then(function (ok) {
        statusEl.textContent = ok
          ? "신청 요약을 복사했습니다. " + CONTACT_EMAIL + "로 보내 주시면 담당자가 확인합니다."
          : "자동 복사가 되지 않았습니다. 접수 요약 부분을 직접 선택해 복사해 주세요.";
      });
    });
  }

  bindCopy(copyBtn, copyStatus);
  bindCopy(successCopyBtn, successCopyStatus);

  /* ───────────── 4. 초기화 ───────────── */
  resetBtn.addEventListener("click", function () {
    form.reset();
    clearThumb();
    setThumbError("");
    clearErrors();
    hidePreview();
    hideSuccess();
    lastSummary = { text: "", subject: "", items: [], record: null, brand: "" };
    var first = $("f-brand");
    if (first) first.focus();
  });

  /* mailto 링크 클릭 시 상태 안내 */
  if (mailBtn) {
    mailBtn.addEventListener("click", function () {
      if (copyStatus) {
        copyStatus.textContent = "메일 앱이 열리면 받는 사람 " + CONTACT_EMAIL + "과 첨부된 신청서 내용을 확인한 뒤 전송을 눌러 주세요.";
      }
    });
  }
})();
