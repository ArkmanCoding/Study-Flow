/* ============================================================
   StudyFlow – app.js
   منطق اپلیکیشن: داشبورد، برنامه‌ریز، تایمر صوتی، مینی‌آزمون،
   گزارش، دستیار هوشمند (AvalAI)، ذخیره‌سازی localStorage
   ============================================================ */
"use strict";

/* ---------- ابزارهای کمکی ---------- */
const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const faNum = n => String(n).replace(/\d/g, d => FA_DIGITS[+d]);
const pad2 = n => String(n).padStart(2, "0");
const uid = () => Math.random().toString(36).slice(2, 9);

function toFaTime(sec){
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return faNum(pad2(m)) + ":" + faNum(pad2(s));
}
function fmtMins(min){
  min = Math.round(min);
  if (min < 60) return faNum(min) + " دقیقه";
  const h = Math.floor(min / 60), m = min % 60;
  return (m ? faNum(h) + " ساعت و " + faNum(m) + " دقیقه" : faNum(h) + " ساعت");
}
function esc(s){
  return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

/* ---------- تبدیل تاریخ شمسی ---------- */
function jalali(date = new Date()){
  const gy = date.getFullYear(), gm = date.getMonth() + 1, gd = date.getDate();
  const gdm = [0,31,59,90,120,151,181,212,243,273,304,334];
  let jy = gy <= 1600 ? 0 : 979;
  let g = gy - (gy <= 1600 ? 621 : 1600);
  const gy2 = gm > 2 ? g + 1 : g;
  let days = 365*g + Math.floor((gy2+3)/4) - Math.floor((gy2+99)/100) + Math.floor((gy2+399)/400) - 80 + gd + gdm[gm-1];
  jy += 33 * Math.floor(days/12053); days %= 12053;
  jy += 4  * Math.floor(days/1461);  days %= 1461;
  if (days > 365){ jy += Math.floor((days-1)/365); days = (days-1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days/31) : 7 + Math.floor((days-186)/30);
  const jd = 1 + (days < 186 ? days % 31 : (days-186) % 30);
  return { jy, jm, jd };
}
const WEEK = ["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"];
function todayJ(){ return jalali(new Date()); }
function dateKey(j = todayJ()){ return `${j.jy}-${j.jm}-${j.jd}`; }
function jalaliStr(j = todayJ()){
  return `${WEEK[new Date().getDay()]}، ${faNum(j.jd)} ${["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"][j.jm-1]} ${faNum(j.jy)}`;
}
const MONTH_DAYS = [31,31,31,31,31,31,30,30,30,30,30,29]; // ماه‌های شمسی (تقریبی)
function shiftJalaliDay(j, n){ // فقط برای حرکت بین روزهای دی (۱۰/۲ تا ۱۰/۲۳)
  let d = j.jd + n;
  return { jy: j.jy, jm: j.jm, jd: d };
}
function jDiffToday(day){ // تعداد روز تا روز day از دی ماه جاری
  const j = todayJ();
  return day - j.jd;
}

/* ---------- ذخیره‌سازی ---------- */
const STORE_KEY = "studyflow_v2";
const defaultState = () => ({
  settings: {
    tts: true, sfx: true, voiceURI: null, rate: 1,
    notif: false, apiKey: AI_CONFIG.apiKey, model: AI_CONFIG.defaultModel,
    examRanges: {}
  },
  plan: {},          // key تاریخ -> {day, sessions:[...]}
  progress: {},      // key تاریخ -> {minutes}
  completed: [],     // {ts, dateKey, subject, unit, topic, minutes, quiz:{count,correct,pct,weak[]}|null}
  checklists: {},    // key تاریخ -> {main:true,...}
  focusChecks: {},   // key تاریخ -> {0:true,...}
  nightEval: {},     // key تاریخ -> {focus, learn, problem, goal}
  chat: [],
  bank: [],          // {id, subject, unit, type, text, options, answer, explanation}
  sources: []        // {id, subject, unit, text}
});
let state = defaultState();
function loadState(){
  try{
    let raw = localStorage.getItem(STORE_KEY);
    if (!raw){
      // مهاجرت از نسخهٔ قبلی حافظه: داده‌ها حفظ می‌شوند اما کلید/مدل AI تازه می‌ماند
      const old = localStorage.getItem("studyflow_v1");
      if (old){
        const prev = JSON.parse(old);
        state = Object.assign(defaultState(), prev);
        state.settings = Object.assign(defaultState().settings, {
          tts: prev.settings?.tts ?? true,
          sfx: prev.settings?.sfx ?? true,
          voiceURI: prev.settings?.voiceURI ?? null,
          rate: prev.settings?.rate ?? 1,
          notif: prev.settings?.notif ?? false,
          examRanges: prev.settings?.examRanges ?? {}
        });
      }
    } else {
      state = Object.assign(defaultState(), JSON.parse(raw));
    }
    // اگر کلید ذخیره‌شده خالی یا یکی از کلیدهای قدیمی است، کلید فعلی پیش‌فرض شود
    const legacyKeys = ["aa-3BaTDUdYwMSHzONkCLRdE6yxwC2BXPVeF9yYYsRhaOi3aonZ"];
    if (!state.settings.apiKey || legacyKeys.includes(state.settings.apiKey)){
      state.settings.apiKey = AI_CONFIG.apiKey;
    }
  }catch(e){ console.warn("storage read failed", e); }
}
function saveState(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch(e){ console.warn("storage write failed", e); }
}

/* ---------- توست و مودال ---------- */
let toastTimer;
function toast(msg, kind = ""){
  const t = $("#toast");
  t.textContent = msg; t.className = kind; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function openModal(title, bodyHTML, actions = []){
  $("#modalTitle").innerHTML = title;
  $("#modalBody").innerHTML = bodyHTML;
  const box = $("#modalActions");
  box.innerHTML = "";
  actions.forEach(a => {
    const b = document.createElement("button");
    b.className = "btn " + (a.cls || "btn-soft");
    b.innerHTML = a.label;
    b.addEventListener("click", () => { if (a.cb) a.cb(); if (!a.keepOpen) closeModal(); });
    box.appendChild(b);
  });
  $("#modalBackdrop").hidden = false;
}
function closeModal(){ $("#modalBackdrop").hidden = true; }

/* ---------- صدا (Web Audio API) ---------- */
let audioCtx = null;
function ensureAudio(){
  if (!audioCtx){
    try{ audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }catch(e){ console.warn("no web audio"); }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function tone(freq, start, dur, type = "sine", vol = .22){
  if (!audioCtx || !state.settings.sfx) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, audioCtx.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, audioCtx.currentTime + start + .02);
  g.gain.exponentialRampToValueAtTime(.0001, audioCtx.currentTime + start + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(audioCtx.currentTime + start); o.stop(audioCtx.currentTime + start + dur + .05);
}
function playStartSound(){ ensureAudio(); tone(523.25, 0, .3); tone(659.25, .18, .3); tone(783.99, .36, .5); }
function playEndSound(){ ensureAudio(); tone(783.99, 0, .35); tone(659.25, .25, .35); tone(523.25, .5, .6); tone(659.25, .8, .8, "triangle"); }
function playBreakSound(){ ensureAudio(); tone(659.25, 0, .3, "triangle"); tone(880, .22, .5, "triangle"); }

/* ---------- گوینده (Web Speech API) ---------- */
let voices = [];
function loadVoices(){
  if (!("speechSynthesis" in window)) return;
  voices = speechSynthesis.getVoices();
  renderVoiceSelects();
}
function renderVoiceSelects(){
  const fa = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith("fa"));
  const list = fa.length ? fa : voices;
  ["#voiceSelect", "#voiceSelect2"].forEach(sel => {
    const el = $(sel); if (!el) return;
    el.innerHTML = "";
    if (!list.length){
      el.innerHTML = `<option value="">صدای فارسی در این مرورگر پیدا نشد</option>`;
      return;
    }
    list.forEach((v, i) => {
      const o = document.createElement("option");
      o.value = v.voiceURI;
      o.textContent = `${v.name} (${v.lang})`;
      el.appendChild(o);
    });
    if (state.settings.voiceURI && list.some(v => v.voiceURI === state.settings.voiceURI))
      el.value = state.settings.voiceURI;
  });
}
function speak(text, onEnd){
  if (!("speechSynthesis" in window) || !state.settings.tts){ if (onEnd) onEnd(); return; }
  try{
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fa-IR";
    const v = voices.find(x => x.voiceURI === state.settings.voiceURI) ||
              voices.find(x => x.lang && x.lang.toLowerCase().startsWith("fa"));
    if (v) u.voice = v;
    u.rate = state.settings.rate || 1;
    u.pitch = 1;
    if (onEnd){
      u.onend = onEnd;
      u.onerror = onEnd;
    }
    speechSynthesis.speak(u);
  }catch(e){ console.warn("tts error", e); if (onEnd) onEnd(); }
}
function unlockAudioSpeech(){ ensureAudio(); if ("speechSynthesis" in window){ try{ speechSynthesis.cancel(); }catch(e){} } }

/* ---------- اعلان مرورگر ---------- */
function notify(title, body){
  if (!state.settings.notif || !("Notification" in window)) return;
  try{
    if (Notification.permission === "granted") new Notification(title, { body, icon: "" });
  }catch(e){}
}
function requestNotifPermission(){
  if (!("Notification" in window)){ toast("مرورگر از اعلان پشتیبانی نمی‌کند", "err"); return; }
  Notification.requestPermission().then(p => {
    state.settings.notif = (p === "granted");
    saveState(); syncSettingsUI();
    toast(p === "granted" ? "اعلان‌ها فعال شد ✅" : "مجوز اعلان داده نشد", p === "granted" ? "ok" : "err");
  });
}

/* ---------- هوش مصنوعی (AvalAI – سازگار با OpenAI) ---------- */
async function aiChatOnce(model, messages, maxTokens){
  const ctrl = new AbortController();
  const kill = setTimeout(() => ctrl.abort(), 60000); // محدودیت ۶۰ ثانیه
  try{
    const res = await fetch(AI_CONFIG.baseUrl, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + (state.settings.apiKey || AI_CONFIG.apiKey) },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: .6 })
    });
    if (!res.ok){
      const t = await res.text().catch(() => "");
      let why = "";
      if (res.status === 401 || res.status === 403) why = " – کلید API نامعتبر است؛ در تنظیمات کلید را بررسی کن.";
      else if (res.status === 429) why = " – تعداد درخواست‌ها زیاد است؛ چند لحظه بعد دوباره امتحان کن.";
      throw new Error("خطای سرویس هوشمند (" + res.status + ")" + why + (t ? " · " + t.slice(0, 100) : ""));
    }
    const data = await res.json();
    const c = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!c) throw new Error("پاسخ نامعتبر از سرویس هوشمند");
    return c.trim();
  } finally {
    clearTimeout(kill);
  }
}
async function aiChat(messages, maxTokens = 900){
  const primary = state.settings.model || AI_CONFIG.defaultModel;
  try{
    const out = await aiChatOnce(primary, messages, maxTokens);
    setAiChip(true);
    return out;
  }catch(e){
    // تلاش مجدد یک‌بار با مدل جایگزین (فقط برای خطاهای سرویس، نه خطای کلید)
    if (!/کلید API/.test(e.message)){
      try{
        const out = await aiChatOnce(AI_CONFIG.fallbackModel, messages, maxTokens);
        setAiChip(true);
        toast("با مدل جایگزین (" + AI_CONFIG.fallbackModel + ") پاسخ داده شد", "ok");
        return out;
      }catch(e2){ throw e2; }
    }
    setAiChip(false);
    throw e;
  }
}
function setAiChip(ok){
  const chip = $("#aiChip span");
  if (ok){ $("#aiChip").classList.add("live"); chip.textContent = "هوشمند: متصل"; }
  else { $("#aiChip").classList.remove("live"); chip.textContent = navigator.onLine ? "هوشمند" : "آفلاین"; }
}
window.addEventListener("online",  () => setAiChip(false));
window.addEventListener("offline", () => setAiChip(false));

/* ---------- برنامهٔ روز ---------- */
function getDayPlan(jd){
  const key = `${todayJ().jy}-10-${jd}`;
  if (!state.plan[key]){
    const src = DAILY_PLAN[jd];
    state.plan[key] = {
      day: jd,
      sessions: src ? src.sessions.map(x => ({ id: uid(), ...x, done: false })) : []
    };
    saveState();
  }
  return state.plan[key];
}
function todayPlan(){ return getDayPlan(todayJ().jd); }
function subjectOf(id){ return SUBJECTS[id] || SUBJECTS.review; }

/* ---------- نمای برنامه ---------- */
let plannerDay = null; // شمارهٔ روز دی

/* ============================================================
   داشبورد
   ============================================================ */
function renderDashboard(){
  const j = todayJ();
  const plan = todayPlan();
  const key = dateKey();

  $("#heroDate").textContent = jalaliStr(j);
  const examToday = EXAM_SCHEDULE.find(e => e.day === j.jd);
  $("#heroGreeting").textContent = examToday
    ? `امروز روز امتحان ${subjectOf(examToday.subject).name}!`
    : `سلام! آمادهٔ مطالعه‌ای؟`;
  $("#heroPlanTitle").textContent = DAILY_PLAN[j.jd]
    ? `برنامهٔ امروز (روز ${faNum(j.jd)} دی): ${DAILY_PLAN[j.jd].title}`
    : `برنامهٔ اختصاصی امروز (روز ${faNum(j.jd)} ${["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"][j.jm-1]})`;

  // درس و مبحث فعلی
  const next = plan.sessions.find(s => !s.done);
  const cf = $("#currentFocus");
  if (next){
    const sub = subjectOf(next.s);
    cf.innerHTML = `<b>درس فعلی:</b> ${esc(sub.name)} – ${esc(next.u)}<br><b>وظیفه:</b> ${esc(next.t)}`;
  } else if (plan.sessions.length){
    cf.innerHTML = `🎉 همهٔ جلسات امروز تکمیل شد! قانون طلایی را یادت نری: هر روز یک قدم جلوتر.`;
  } else {
    cf.innerHTML = `برنامهٔ روتین این روز را از بخش «برنامه و جلسات» بارگذاری کن.`;
  }

  // حلقهٔ پیشرفت
  const planned = plan.sessions.reduce((a, s) => a + (s.exam ? 0 : s.m), 0) || 0;
  const doneMin = (state.progress[key] || {}).minutes || 0;
  const pct = planned ? Math.min(100, Math.round(doneMin / planned * 100)) : 0;
  const C = 2 * Math.PI * 86;
  $("#dashRingFg").style.strokeDashoffset = C * (1 - pct / 100);
  $("#dashProgressPct").textContent = faNum(pct) + "٪";
  $("#dashRingCaption").textContent = `${fmtMins(doneMin)} از ${fmtMins(planned)} امروز`;

  // آمار
  $("#statDone").textContent = faNum(plan.sessions.filter(s => s.done).length);
  const totalMin = Object.values(state.progress).reduce((a, p) => a + (p.minutes || 0), 0);
  $("#statTime").textContent = fmtMins(totalMin);
  const quizzes = state.completed.filter(c => c.quiz);
  $("#statQuiz").textContent = faNum(quizzes.length);
  $("#statAvg").textContent = quizzes.length
    ? faNum(Math.round(quizzes.reduce((a, c) => a + c.quiz.pct, 0) / quizzes.length)) + "٪" : "—";

  // جلسات امروز
  const list = $("#dashSessions");
  list.innerHTML = "";
  plan.sessions.forEach((s, i) => {
    const sub = subjectOf(s.s);
    const el = document.createElement("div");
    el.className = "session-item" + (s.done ? " done" : (i === plan.sessions.findIndex(x => !x.done) ? " active" : ""));
    el.innerHTML = `
      <div class="s-ic" style="background:linear-gradient(160deg,${sub.color},${sub.color}cc)">
        <svg class="ic"><use href="#i-${sub.icon}"/></svg>
      </div>
      <div class="session-main">
        <div class="session-title">${esc(sub.name)} – ${esc(s.u)}</div>
        <div class="session-sub">${esc(s.t)}</div>
        <div class="session-meta">
          <span class="tag"><svg class="ic"><use href="#i-clock"/></svg> ${faNum(s.m)} دقیقه</span>
          <span class="tag t-mint">استراحت ${faNum(s.b)}</span>
          ${s.q ? `<span class="tag t-orange">${faNum(s.q)} سؤال</span>` : ""}
          ${s.done ? `<span class="tag t-mint">تکمیل شد</span>` : ""}
        </div>
      </div>`;
    list.appendChild(el);
  });
  $("#dashSessionsEmpty").hidden = plan.sessions.length > 0;

  // سه نکته
  $("#threeNotes").innerHTML = ROUTINE.threeNotes.map(n =>
    `<div class="note-item"><b><svg class="ic"><use href="#i-warn"/></svg> ${esc(n.t)}</b><p>${esc(n.d)}</p></div>`
  ).join("");

  // چک‌لیست روزانه
  const ch = state.checklists[key] || {};
  const doneCount = ROUTINE.checklist.filter(c => ch[c.key]).length;
  $("#checklistPct").textContent = `${faNum(doneCount)}/${faNum(ROUTINE.checklist.length)}`;
  const cl = $("#dailyChecklist");
  cl.innerHTML = "";
  ROUTINE.checklist.forEach(c => {
    const el = document.createElement("label");
    el.className = "check-item" + (ch[c.key] ? " done" : "");
    el.innerHTML = `<input type="checkbox" ${ch[c.key] ? "checked" : ""}> <span>${esc(c.text)}</span><small>${esc(c.group)}</small>`;
    el.querySelector("input").addEventListener("change", e => {
      state.checklists[key] = state.checklists[key] || {};
      state.checklists[key][c.key] = e.target.checked;
      saveState(); renderDashboard();
    });
    cl.appendChild(el);
  });

  // قانون طلایی + امتحان‌ها
  $("#goldenRuleText").textContent = ROUTINE.goldenRule;
  const strip = $("#examStrip");
  strip.innerHTML = "";
  EXAM_SCHEDULE.forEach(e => {
    const diff = jDiffToday(e.day);
    const d = diff > 0 ? `<div class="d">${faNum(diff)} روز مانده</div>` : diff === 0 ? `<div class="d">امروز!</div>` : `<div class="d">انجام شد ✓</div>`;
    strip.innerHTML += `
      <div class="exam-item ${diff < 0 ? "past" : diff <= 2 ? "near" : ""}">
        <strong>${faNum(e.day)} دی</strong>
        <span>${esc(subjectOf(e.subject).name)}</span>${d}
      </div>`;
  });

  // ارزیابی شبانه
  const ne = state.nightEval[key];
  $("#nightEvalSummary").innerHTML = ne
    ? `امتیاز امروز – تمرکز: <b>${faNum(ne.focus)}/۱۰</b> · یادگیری: <b>${faNum(ne.learn)}/۱۰</b><br>
       مهم‌ترین اشکال: ${esc(ne.problem || "—")}<br>هدف فردا: ${esc(ne.goal || "—")}`
    : `هنوز امتیاز امروز ثبت نشده. شب‌ها یادت بده! (تمرکز و یادگیری از ۱ تا ۱۰ + هدف فردا)`;

  // چیپ امتحان بعدی
  const nextExam = EXAM_SCHEDULE.find(e => jDiffToday(e.day) >= 0);
  $("#examChip span").textContent = nextExam
    ? (jDiffToday(nextExam.day) === 0
        ? `امتحان ${subjectOf(nextExam.subject).short} – امروز`
        : `${faNum(jDiffToday(nextExam.day))} روز تا ${subjectOf(nextExam.subject).short}`)
    : "امتحانات تمام شد 🎉";
}

/* ============================================================
   برنامه و جلسات
   ============================================================ */
function renderPlanner(){
  if (plannerDay == null){
    const j = todayJ();
    plannerDay = (j.jm === 10 && j.jd >= 2 && j.jd <= 23) ? j.jd : 2;
  }
  $("#plannerDayChip").textContent = `روز ${faNum(plannerDay)} دی`;
  const plan = getDayPlan(plannerDay);
  const list = $("#planList");
  list.innerHTML = "";
  plan.sessions.forEach((s, i) => {
    const sub = subjectOf(s.s);
    const el = document.createElement("div");
    el.className = "session-item";
    el.innerHTML = `
      <div class="s-ic" style="background:linear-gradient(160deg,${sub.color},${sub.color}cc)">
        <svg class="ic"><use href="#i-${sub.icon}"/></svg>
      </div>
      <div class="session-main">
        <div class="session-title">${esc(sub.name)} – ${esc(s.u)}</div>
        <div class="session-sub">${esc(s.t)}</div>
        <div class="session-meta">
          <span class="tag"><svg class="ic"><use href="#i-clock"/></svg> ${faNum(s.m)} دقیقه</span>
          <span class="tag t-mint">استراحت ${faNum(s.b)}</span>
          <span class="tag t-orange">${faNum(s.q)} سؤال</span>
        </div>
      </div>
      <div class="session-actions">
        <button class="mini-btn" data-act="up" data-i="${i}" title="جابه‌جایی به بالا"><svg class="ic"><use href="#i-up"/></svg></button>
        <button class="mini-btn" data-act="down" data-i="${i}" title="جابه‌جایی به پایین"><svg class="ic"><use href="#i-down"/></svg></button>
        <button class="mini-btn" data-act="edit" data-i="${i}" title="ویرایش"><svg class="ic"><use href="#i-edit"/></svg></button>
        <button class="mini-btn danger" data-act="del" data-i="${i}" title="حذف"><svg class="ic"><use href="#i-trash"/></svg></button>
      </div>`;
    list.appendChild(el);
  });
  $("#planEmpty").hidden = plan.sessions.length > 0;
  const totM = plan.sessions.reduce((a, s) => a + s.m, 0);
  const totB = plan.sessions.reduce((a, s) => a + s.b, 0);
  const totQ = plan.sessions.reduce((a, s) => a + s.q, 0);
  $("#planSummary").innerHTML = `
    <span class="tag"><svg class="ic"><use href="#i-clock"/></svg> مطالعه: ${fmtMins(totM)}</span>
    <span class="tag t-mint">استراحت: ${fmtMins(totB)}</span>
    <span class="tag t-orange">آزمون: ${faNum(totQ)} سؤال</span>
    <span class="tag">جلسات: ${faNum(plan.sessions.length)}</span>`;

  // فرم افزودن
  const fs = $("#fSubject");
  fs.innerHTML = Object.entries(SUBJECTS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
  fillUnits();
  const m = SUBJECTS[fs.value];
  $("#subjectMethod").innerHTML = `<b>روش مطالعهٔ ${esc(m.name)}:</b> ${esc(m.method)} · مرور فاصله‌دار: همان روز ۵ دقیقه، فردا ۱۰ دقیقه، سه روز بعد آزمون کوتاه.`;
}
function fillUnits(){
  const sub = SUBJECTS[$("#fSubject").value];
  const range = state.settings.examRanges[$("#fSubject").value];
  const units = sub.units;
  $("#fUnit").innerHTML = units.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join("")
    + `<option value="__other">مبحث دیگر…</option>`;
}
$("#fSubject").addEventListener("change", () => {
  fillUnits();
  const m = SUBJECTS[$("#fSubject").value];
  $("#subjectMethod").innerHTML = `<b>روش مطالعهٔ ${esc(m.name)}:</b> ${esc(m.method)}`;
});
$("#fUnit").addEventListener("change", () => {
  if ($("#fUnit").value === "__other"){
    openModal("مبحث سفارشی", `
      <div class="form"><label>نام درس یا فصل / مبحث
      <input type="text" id="customUnitInput" placeholder="مثلاً: فصل ۴ – نابرابری‌ها"></label></div>`,
      [{ label: "ثبت", cls: "btn-primary", cb: () => {
          const v = $("#customUnitInput")?.value?.trim();
          if (v){
            const o = document.createElement("option");
            o.textContent = v; o.selected = true;
            $("#fUnit").appendChild(o);
          }
        } }]);
  }
});
$("#sessionForm").addEventListener("submit", e => {
  e.preventDefault();
  const plan = getDayPlan(plannerDay);
  plan.sessions.push({
    id: uid(), s: $("#fSubject").value, u: $("#fUnit").value === "__other" ? "مبحث آزاد" : $("#fUnit").value,
    t: $("#fTopic").value.trim(), m: +$("#fStudy").value, b: +$("#fBreak").value, q: +$("#fQuiz").value, done: false
  });
  saveState();
  e.target.reset();
  $("#fStudy").value = 50; $("#fBreak").value = 10; $("#fQuiz").value = 5;
  renderPlanner(); renderDashboard();
  toast("جلسه به برنامه اضافه شد ✅", "ok");
});
$("#planList").addEventListener("click", e => {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const plan = getDayPlan(plannerDay);
  const i = +btn.dataset.i, act = btn.dataset.act;
  if (act === "up" && i > 0){ [plan.sessions[i-1], plan.sessions[i]] = [plan.sessions[i], plan.sessions[i-1]]; }
  else if (act === "down" && i < plan.sessions.length - 1){ [plan.sessions[i+1], plan.sessions[i]] = [plan.sessions[i], plan.sessions[i+1]]; }
  else if (act === "del"){
    plan.sessions.splice(i, 1); toast("جلسه حذف شد");
  }
  else if (act === "edit"){
    const s = plan.sessions[i];
    const subs = Object.entries(SUBJECTS).map(([k, v]) => `<option value="${k}" ${k === s.s ? "selected" : ""}>${esc(v.name)}</option>`).join("");
    openModal("ویرایش جلسه", `
      <div class="form">
        <label>درس<select id="eSubject">${subs}</select></label>
        <label>درس / فصل<input type="text" id="eUnit" value="${esc(s.u)}"></label>
        <label>موضوع<input type="text" id="eTopic" value="${esc(s.t)}"></label>
        <div class="form-row">
          <label>مطالعه (دقیقه)<input type="number" id="eStudy" min="5" max="180" value="${s.m}"></label>
          <label>استراحت (دقیقه)<input type="number" id="eBreak" min="0" max="60" value="${s.b}"></label>
        </div>
        <label>تعداد سؤال<input type="number" id="eQuiz" min="0" max="20" value="${s.q}"></label>
      </div>`,
      [{ label: "ذخیرهٔ تغییرات", cls: "btn-primary", cb: () => {
          Object.assign(s, {
            s: $("#eSubject").value, u: $("#eUnit").value.trim() || s.u, t: $("#eTopic").value.trim() || s.t,
            m: Math.max(5, +$("#eStudy").value || s.m), b: Math.max(0, +$("#eBreak").value || 0), q: Math.max(0, +$("#eQuiz").value || 0)
          });
          saveState(); renderPlanner(); renderDashboard(); toast("جلسه ویرایش شد ✅", "ok");
        } }]);
    return;
  }
  saveState(); renderPlanner(); renderDashboard();
});
$("#btnLoadRoutine").addEventListener("click", () => {
  const src = DAILY_PLAN[plannerDay];
  if (!src){ toast("برای این روز در روتین برنامه‌ای تعریف نشده", "err"); return; }
  openModal("بارگذاری برنامهٔ روتین",
    `<p style="line-height:2">جلسات فعلی روز ${faNum(plannerDay)} دی با برنامهٔ روتین (روزی ${esc(src.title)}) جایگزین شود؟</p>`,
    [{ label: "بله، جایگزین کن", cls: "btn-primary", cb: () => {
        state.plan[`${todayJ().jy}-10-${plannerDay}`] = { day: plannerDay, sessions: src.sessions.map(x => ({ id: uid(), ...x, done: false })) };
        saveState(); renderPlanner(); renderDashboard(); toast("برنامهٔ روتین بارگذاری شد ✅", "ok");
      } }]);
});
$("#dayPrev").addEventListener("click", () => { if (plannerDay > 2){ plannerDay--; renderPlanner(); } else toast("شروع بازه: ۲ دی"); });
$("#dayNext").addEventListener("click", () => { if (plannerDay < 23){ plannerDay++; renderPlanner(); } else toast("پایان بازه: ۲۳ دی"); });
$("#btnOpenPlanner").addEventListener("click", () => { switchView("planner"); plannerDay = todayJ().jd >= 2 && todayJ().jd <= 23 ? todayJ().jd : plannerDay; renderPlanner(); });

/* ============================================================
   تایمر هوشمند صوتی
   ============================================================ */
const RING_C = 2 * Math.PI * 86;
let timer = {
  idx: null,          // اندیس جلسهٔ جاری در برنامهٔ امروز
  phase: "idle",      // idle | running | paused | done
  endAt: 0,
  remaining: 0,
  total: 0,
  tickId: null
};
function currentSession(){
  if (timer.idx == null) return null;
  return todayPlan().sessions[timer.idx] || null;
}
function setRing(el, ratio){
  el.style.strokeDashoffset = RING_C * (1 - Math.max(0, Math.min(1, ratio)));
}
function renderTimerIdle(){
  $("#timerPhase").textContent = "آماده";
  $("#timerPhase").classList.remove("rest");
  setRing($("#timerRingFg"), 0);
  $("#timerDisplay").textContent = "۰۰:۰۰";
  $("#timerStateLabel").textContent = "برای شروع، دکمهٔ پایین را بزن";
  const s = currentSession();
  if (s){
    const sub = subjectOf(s.s);
    $("#timerSession").innerHTML = `<span class="tag" style="background:${sub.color}22;color:${sub.color}">${esc(sub.name)} – ${esc(s.u)}</span>
      <div class="timer-sub" style="margin-top:6px">${esc(s.t)}</div>`;
  } else {
    $("#timerSession").textContent = "جلسه‌ای انتخاب نشده";
  }
  const plan = todayPlan();
  const nextS = plan.sessions.find((x, i) => !x.done);
  $("#timerNext").textContent = nextS
    ? `جلسهٔ بعدی: ${subjectOf(nextS.s).name} – ${nextS.u} (${faNum(nextS.m)} دقیقه)`
    : (plan.sessions.length ? "همهٔ جلسات امروز تکمیل شد 🎉" : "برنامهٔ امروز خالی است");
  $("#btnTimerStart").hidden = false;
  $("#btnTimerPause").hidden = true;
  $("#btnTimerResume").hidden = true;
  $("#btnTimerRestart").hidden = true;
  $("#btnTimerEnd").hidden = true;
}
function tickTimer(){
  if (timer.phase !== "running") return;
  const remainMs = timer.endAt - Date.now();
  if (remainMs <= 0){ finishStudyPhase(); return; }
  const remainS = Math.ceil(remainMs / 1000);
  $("#timerDisplay").textContent = toFaTime(remainS);
  setRing($("#timerRingFg"), remainMs / timer.total);
  document.title = toFaTime(remainS) + " | StudyFlow";
}
function startStudySession(idx){
  const plan = todayPlan();
  if (!plan.sessions.length){ toast("اول برنامهٔ امروز را بساز", "err"); switchView("planner"); renderPlanner(); return; }
  if (idx == null) idx = plan.sessions.findIndex(s => !s.done);
  if (idx == null || idx < 0){ toast("همهٔ جلسات امروز انجام شده 🎉"); return; }
  timer.idx = idx;
  timer.total = plan.sessions[idx].m * 60000;
  timer.remaining = timer.total;
  timer.phase = "running";
  switchView("timer");
  renderTimerForSession();
  // صدای شروع + گوینده؛ تایمر بعد از پایان گویندگی فعال می‌شود
  playStartSound();
  const s = plan.sessions[idx], sub = subjectOf(s.s);
  const announce = `خب! وقتشه تمرکز کنیم. در ${s.m} دقیقه آینده قراره ${s.u} ${sub.name} رو بخونی. روی مفاهیم اصلی تمرکز کن و سعی کن مطالب رو خوب یاد بگیری. شروع کنیم!`;
  const beginCountdown = () => {
    if (timer.phase === "running" && !timer.tickId){
      timer.endAt = Date.now() + timer.remaining;
      timer.tickId = setInterval(tickTimer, 250);
    }
  };
  const ttsActive = state.settings.tts && "speechSynthesis" in window;
  if (ttsActive){
    speak(announce, beginCountdown);
    // محافظ در برابر مرورگرهایی که رویداد پایان گویندگی را نمی‌فرستند
    setTimeout(() => { if (timer.phase === "running" && !timer.tickId) beginCountdown(); }, 15000);
  } else {
    beginCountdown();
  }
  if (state.settings.notif && "Notification" in window && Notification.permission === "default"){
    Notification.requestPermission();
  }
}
function renderTimerForSession(){
  const s = currentSession();
  const sub = subjectOf(s.s);
  $("#timerPhase").textContent = "زمان مطالعه";
  $("#timerPhase").classList.remove("rest");
  $("#timerSession").innerHTML = `<span class="tag" style="background:${sub.color}22;color:${sub.color}">${esc(sub.name)} – ${esc(s.u)}</span>
    <div class="timer-sub" style="margin-top:6px">${esc(s.t)}</div>`;
  $("#timerDisplay").textContent = toFaTime(timer.remaining / 1000);
  $("#timerStateLabel").textContent = "در حال مطالعه… تمرکزت را نگه دار!";
  $("#btnTimerStart").hidden = true;
  $("#btnTimerPause").hidden = false;
  $("#btnTimerResume").hidden = true;
  $("#btnTimerRestart").hidden = false;
  $("#btnTimerEnd").hidden = false;
}
function pauseTimer(){
  if (timer.phase !== "running") return;
  clearInterval(timer.tickId);
  timer.tickId = null;
  if (timer.endAt) timer.remaining = Math.max(0, timer.endAt - Date.now());
  timer.phase = "paused";
  $("#timerStateLabel").textContent = "متوقف شده";
  try{ speechSynthesis.cancel(); }catch(e){}
  $("#btnTimerPause").hidden = true;
  $("#btnTimerResume").hidden = false;
}
function resumeTimer(){
  if (timer.phase !== "paused") return;
  timer.phase = "running";
  timer.endAt = Date.now() + timer.remaining;
  timer.tickId = setInterval(tickTimer, 250);
  $("#timerStateLabel").textContent = "در حال مطالعه… ادامه بده!";
  $("#btnTimerPause").hidden = false;
  $("#btnTimerResume").hidden = true;
}
function restartTimer(){
  if (timer.idx == null) return;
  clearInterval(timer.tickId);
  timer.tickId = null;
  try{ speechSynthesis.cancel(); }catch(e){}
  startStudySession(timer.idx);
}
function finishStudyPhase(){
  clearInterval(timer.tickId);
  document.title = "StudyFlow – دستیار هوشمند مطالعه";
  timer.phase = "done";
  const s = currentSession();
  const plan = todayPlan();
  const key = dateKey();
  const studied = Math.round(timer.total / 60000);
  // ثبت جلسه
  s.done = true;
  state.progress[key] = state.progress[key] || { minutes: 0 };
  state.progress[key].minutes += studied;
  state.completed.push({
    ts: Date.now(), dateKey: key,
    subject: s.s, unit: s.u, topic: s.t, minutes: studied,
    quiz: s.q > 0 ? null : undefined, quizPending: s.q > 0
  });
  saveState();

  // صدای پایان + گوینده؛ سپس فقط یک‌بار صفحهٔ آزمون/ثبت باز می‌شود
  playEndSound();
  notify("پایان جلسهٔ مطالعه ✅", `${subjectOf(s.s).name} – ${s.u} تمام شد. حالا وقت آزمون است!`);
  const proceed = () => {
    if (s.q > 0){ openQuiz(s, studied); }
    else { renderTimerIdle(); renderDashboard(); toast(`جلسهٔ ${subjectOf(s.s).name} تکمیل شد ✅`, "ok"); }
  };
  if (state.settings.tts && "speechSynthesis" in window){
    speak("آفرین! زمان مطالعه تموم شد. حالا وقتشه ببینیم چقدر یاد گرفتی.", proceed);
    // محافظ: اگر رویداد پایان گویندگی هرگز نیامد
    setTimeout(() => { if (!quiz || quiz.session !== s) proceed(); }, 15000);
  } else {
    proceed();
  }
  timer.idx = null;
}
function endSessionEarly(){
  if (timer.idx == null) return;
  clearInterval(timer.tickId);
  try{ speechSynthesis.cancel(); }catch(e){}
  const elapsedMs = timer.phase === "paused" ? timer.remaining : Math.max(0, timer.endAt - Date.now());
  const studiedMin = Math.max(1, Math.round((timer.total - Math.max(0, elapsedMs)) / 60000));
  timer.total = studiedMin * 60000; // زمان واقعی مطالعه
  toast(`پایان زودهنگام؛ ${fmtMins(studiedMin)} مطالعه ثبت شد`);
  finishStudyPhase();
}
$("#btnStartPlan").addEventListener("click", () => {
  const plan = todayPlan();
  if (!plan.sessions.length){
    toast("برنامهٔ امروز خالی است؛ برنامهٔ روتین را بارگذاری کن", "err");
    switchView("planner"); plannerDay = todayJ().jd; renderPlanner();
    return;
  }
  startStudySession(null);
});
$("#btnTimerStart").addEventListener("click", () => startStudySession(null));
$("#btnTimerPause").addEventListener("click", pauseTimer);
$("#btnTimerResume").addEventListener("click", resumeTimer);
$("#btnTimerRestart").addEventListener("click", restartTimer);
$("#btnTimerEnd").addEventListener("click", endSessionEarly);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && timer.phase === "running") tickTimer();
});

/* روتین تمرکز (پنج مرحله قبل از جلسه) */
function renderFocusRoutine(){
  const key = dateKey();
  const ch = state.focusChecks[key] || {};
  const el = $("#focusRoutine");
  el.innerHTML = "";
  ROUTINE.focusRoutine.forEach((t, i) => {
    const item = document.createElement("label");
    item.className = "check-item" + (ch[i] ? " done" : "");
    item.innerHTML = `<input type="checkbox" ${ch[i] ? "checked" : ""}> <span>${faNum(i + 1)}. ${esc(t)}</span>`;
    item.querySelector("input").addEventListener("change", e => {
      state.focusChecks[key] = state.focusChecks[key] || {};
      state.focusChecks[key][i] = e.target.checked;
      saveState();
    });
    el.appendChild(item);
  });
}

/* ============================================================
   مینی‌آزمون هوشمند
   ============================================================ */
let quiz = null; // {session, questions, answers, idx, studied, source}
function showQuizSection(id){
  ["#quizIdle", "#quizBuilding", "#quizRun", "#quizDone"].forEach(x => $(x).hidden = x !== id);
}
function findSources(subject, unit){
  const norm = x => String(x || "").replace(/\s+/g, " ").trim();
  const u = norm(unit);
  return state.sources.filter(s => s.subject === subject && (norm(s.unit) === u || !s.unit || norm(s.unit) === "همه"));
}
function findBankQs(subject, unit){
  const norm = x => String(x || "").replace(/\s+/g, " ").trim();
  const u = norm(unit);
  const exact = state.bank.filter(q => q.subject === subject && norm(q.unit) === u);
  return exact.length >= 3 ? exact : state.bank.filter(q => q.subject === subject);
}
function normalizeQuestions(arr){
  const out = [];
  for (const q of arr){
    if (!q || !q.question) continue;
    const type = q.type === "tf" ? "tf" : (q.type === "short" ? "short" : "mcq");
    let options = Array.isArray(q.options) ? q.options.map(o => String(o)) : [];
    let answer = q.answer;
    if (type === "tf"){
      options = ["صحیح", "غلط"];
      answer = (answer === true || answer === "true" || answer === "صحیح") ? "صحیح" : "غلط";
    }
    if (type === "mcq"){
      if (options.length < 3) continue;
      const ai = typeof answer === "number" ? options[answer]
        : options.find(o => String(o).trim() === String(answer).trim());
      if (!ai) continue;
      answer = ai;
    }
    if (type === "short"){ if (!answer) continue; }
    out.push({
      type, topic: String(q.topic || quiz?.session?.u || "مبحث درس"),
      text: String(q.question), options, answer: String(answer),
      explanation: String(q.explanation || "")
    });
  }
  return out;
}
async function generateQuestionsAI(session, count){
  const sub = subjectOf(session.s);
  const srcs = findSources(session.s, session.u);
  const src = srcs.map(s => s.text).join("\n---\n").slice(0, 4000);
  const range = state.settings.examRanges[session.s] || "";
  const sys = `تو معلم باتجربهٔ مدارس ایران هستی و سؤال آزمون می‌سازی. فقط و فقط یک آرایهٔ JSON معتبر برگردان، بدون هیچ متن اضافه.
هر عضو آرایه این شکل را دارد:
{"type":"mcq"|"tf"|"short","topic":"نام مبحث کوتاه","question":"متن سؤال","options":["گزینه۱","گزینه۲","گزینه۳","گزینه۴"],"answer":"پاسخ صحیح (برای mcq دقیقاً یکی از گزینه‌ها، برای tf فقط صحیح یا غلط، برای short متن پاسخ کوتاه)","explanation":"توضیح کوتاه ۱-۲ جمله‌ای"}
قواعد: حدود ۶۰٪ چهارگزینه‌ای، ۲۰٪ صحیح/غلط، ۲۰٪ تشریحی کوتاه. سؤال‌ها فقط از منبع داده‌شده یا دانش تو از کتاب رسمی «${sub.name}» پایهٔ نهم ایران ساخته شوند. سطح: دانش‌آموز پایه نهم.`;
  const user = `درس/فصل: ${session.u}\nموضوع: ${session.t}\nمحدودهٔ امتحان تعیین‌شده: ${range || "نامشخص"}\n${src ? "منبع (متن درس/یادداشت):\n" + src : "منبع متنی داده نشده؛ از محتوای کتاب رسمی درسی استفاده کن."}\n\nتعداد سؤال: ${count}. فقط JSON برگردان.`;
  const raw = await aiChat([{ role: "system", content: sys }, { role: "user", content: user }], 2200);
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) throw new Error("پاسخ JSON نبود");
  let arr;
  try{ arr = JSON.parse(m[0]); }catch(e){ throw new Error("JSON ناقص"); }
  const qs = normalizeQuestions(arr);
  if (!qs.length) throw new Error("سؤال قابل استفاده‌ای ساخته نشد؛ لطفاً متن درس یا بانک سؤال وارد کن.");
  return qs;
}
async function openQuiz(session, studied, countOverride){
  quiz = { session, questions: [], answers: [], idx: 0, studied: studied || session.m, source: null };
  const count = countOverride || session.q || 5;
  switchView("quiz");
  showQuizSection("#quizBuilding");
  $("#quizSourcePick").hidden = true;
  $("#quizBuildTitle").textContent = `آماده‌سازی آزمون: ${subjectOf(session.s).name} – ${session.u}`;
  $("#quizBuildMsg").textContent = "اول از بانک سؤال تو، بعد از هوش مصنوعی…";

  // ۱) بانک سؤال محلی
  const bank = findBankQs(session.s, session.u);
  if (bank.length >= 3){
    const qs = normalizeQuestions(bank.slice(0, count).map(q => ({
      type: q.type, topic: q.topic || session.u, question: q.text,
      options: q.options || [], answer: q.answer, explanation: q.explanation || ""
    })));
    if (qs.length){
      quiz.questions = qs;
      quiz.source = "bank";
      startQuizRun();
      return;
    }
  }
  // ۲) هوش مصنوعی
  try{
    $("#quizBuildMsg").textContent = "در حال تولید سؤال با هوش مصنوعی…";
    quiz.questions = await generateQuestionsAI(session, count);
    quiz.source = "ai";
    startQuizRun();
  }catch(e){
    console.warn("quiz gen failed:", e);
    $("#quizBuildMsg").textContent = "تولید خودکار ممکن نشد: " + e.message;
    // انتخاب دستی منبع
    fillSourcePick(session);
    $("#quizSourcePick").hidden = false;
  }
}
function fillSourcePick(session){
  const srcs = findSources(session.s, session.u);
  const all = state.sources.filter(s => s.subject === session.s);
  const list = srcs.length ? srcs : all;
  $("#srcSelect").innerHTML = list.length
    ? list.map(s => `<option value="${s.id}">${esc(s.unit || "همه")} – ${esc(s.text.slice(0, 40))}…</option>`).join("")
    : `<option value="">منبعی ذخیره نشده</option>`;
  const bank = findBankQs(session.s, session.u);
  $("#bankSelect").innerHTML = bank.length
    ? `<option value="all">${faNum(bank.length)} سؤال ذخیره‌شده برای ${esc(subjectOf(session.s).name)}</option>`
    : `<option value="">بانک سؤالی برای این درس نیست</option>`;
}
function startQuizRun(){
  const s = quiz.session;
  showQuizSection("#quizRun");
  $("#quizSubjectTitle").textContent = `${subjectOf(s.s).name} – ${s.u}`;
  $("#quizTopicChip").textContent = s.t || "مینی‌آزمون";
  renderQuizQuestion();
}
function renderQuizQuestion(){
  const q = quiz.questions[quiz.idx];
  if (!q) return;
  const n = quiz.questions.length;
  $("#quizCounter").textContent = `سؤال ${faNum(quiz.idx + 1)} از ${faNum(n)}`;
  $("#quizProgressBar").style.width = ((quiz.idx) / n * 100) + "%";
  $("#btnQuizPrev").disabled = quiz.idx === 0;
  $("#btnQuizNext").innerHTML = quiz.idx === n - 1 ? 'پایان آزمون <svg class="ic"><use href="#i-check"/></svg>' : 'بعدی <svg class="ic"><use href="#i-prev"/></svg>';
  $("#quizFeedback").hidden = true;
  const types = { mcq: "چهارگزینه‌ای", tf: "صحیح / غلط", short: "تشریحی کوتاه" };
  let html = `<div class="q-type">${types[q.type]} ${q.topic ? "· مبحث: " + esc(q.topic) : ""}</div><div class="q-text">${esc(q.text)}</div>`;
  if (q.type === "short"){
    html += `<div class="short-answer"><textarea id="shortInput" placeholder="پاسخ کوتاهت را بنویس…">${esc(quiz.answers[quiz.idx]?.userText || "")}</textarea></div>`;
  } else {
    html += `<div class="options ${q.type === "tf" ? "tf-row" : ""}">`;
    q.options.forEach((o, i) => {
      const sel = quiz.answers[quiz.idx]?.selected === i;
      html += `<button class="opt ${sel ? "selected" : ""}" data-opt="${i}">${esc(o)}</button>`;
    });
    html += `</div>`;
  }
  $("#quizQuestionWrap").innerHTML = html;
  $$("#quizQuestionWrap .opt").forEach(b => b.addEventListener("click", () => selectOption(+b.dataset.opt)));
  // اگر قبلاً تأیید شده، فیدبک را نشان بده
  const a = quiz.answers[quiz.idx];
  if (a && a.confirmed) showFeedback(q, a);
}
function selectOption(i){
  const q = quiz.questions[quiz.idx];
  const a = quiz.answers[quiz.idx] || {};
  a.selected = i;
  quiz.answers[quiz.idx] = a;
  $$("#quizQuestionWrap .opt").forEach((b, j) => b.classList.toggle("selected", j === i));
  confirmAnswer();
}
function confirmAnswer(){
  const q = quiz.questions[quiz.idx];
  const a = quiz.answers[quiz.idx] || {};
  if (q.type === "short"){
    const ta = $("#shortInput");
    a.userText = ta ? ta.value.trim() : "";
    if (!a.userText){ toast("اول پاسخ را بنویس", "err"); return; }
    openModal("تصحیح خودت", `
      <p style="line-height:2"><b>پاسخ مرجع:</b> ${esc(q.answer)}<br>
      ${q.explanation ? "<b>توضیح:</b> " + esc(q.explanation) : ""}</p>
      <p style="margin-top:10px">پاسخ خودت: «${esc(a.userText)}» — با مقایسه با پاسخ مرجع، خودت را ارزیابی کن:</p>`,
      [
        { label: "✅ صحیح بود", cls: "btn-primary", cb: () => { a.correct = true; finishConfirm(); } },
        { label: "❌ نادرست بود", cls: "btn-danger-ghost", cb: () => { a.correct = false; finishConfirm(); } }
      ]);
    return;
  }
  if (a.selected == null){ toast("یک گزینه انتخاب کن", "err"); return; }
  a.correct = q.options[a.selected] === q.answer;
  finishConfirm();
  function finishConfirm(){
    a.confirmed = true;
    quiz.answers[quiz.idx] = a;
    showFeedback(q, a);
    // صدای کوتاه بازخورد
    if (a.correct){ ensureAudio(); tone(880, 0, .15, "triangle", .15); tone(1174, .12, .2, "triangle", .15); }
    else { ensureAudio(); tone(330, 0, .25, "sawtooth", .12); }
  }
}
function showFeedback(q, a){
  const fb = $("#quizFeedback");
  const ok = a.correct;
  fb.className = "quiz-feedback " + (ok ? "ok" : "bad");
  fb.innerHTML = `<b>${ok ? "✅ درست بود! آفرین." : "❌ نادرست."}</b>
    ${ok ? "" : `پاسخ صحیح: <b>${esc(q.type === "short" ? q.answer : q.answer)}</b><br>`}
    ${q.explanation ? "💡 " + esc(q.explanation) : ""}`;
  fb.hidden = false;
  // رنگ گزینه‌ها
  if (q.type !== "short"){
    $$("#quizQuestionWrap .opt").forEach((b, j) => {
      if (q.options[j] === q.answer) b.classList.add("correct");
      else if (a.selected === j && !ok) b.classList.add("wrong");
    });
  }
}
$("#quizQuestionWrap").addEventListener("change", e => { if (e.target.id === "shortInput") return; });
$("#btnQuizNext").addEventListener("click", () => {
  const q = quiz.questions[quiz.idx];
  const a = quiz.answers[quiz.idx] || {};
  if (q.type === "short" && !a.confirmed && (a.userText == null || a.userText === "")){
    const ta = $("#shortInput");
    a.userText = ta ? ta.value.trim() : "";
    if (!a.userText){ toast("اول پاسخ را بنویس یا از سؤال رد شو", "err"); return; }
    confirmAnswer(); return;
  }
  if (q.type !== "short" && !a.confirmed){ confirmAnswer(); return; }
  if (quiz.idx < quiz.questions.length - 1){ quiz.idx++; renderQuizQuestion(); }
  else finishQuiz();
});
$("#btnQuizPrev").addEventListener("click", () => { if (quiz.idx > 0){ quiz.idx--; renderQuizQuestion(); } });
function finishQuiz(){
  const qs = quiz.questions;
  const answers = quiz.answers;
  const correct = answers.filter(a => a && a.correct).length;
  const total = qs.length;
  const pct = total ? Math.round(correct / total * 100) : 0;
  const weak = [...new Set(qs.filter((q, i) => answers[i] && !answers[i].correct).map(q => q.topic || quiz.session.u))];

  // ذخیرهٔ نتیجه
  const key = dateKey();
  state.progress[key] = state.progress[key] || { minutes: 0 };
  const entry = state.completed.find(c => c.quizPending && c.subject === quiz.session.s && c.unit === quiz.session.u);
  const rec = {
    ts: Date.now(), dateKey: key, subject: quiz.session.s, unit: quiz.session.u,
    topic: quiz.session.t, minutes: quiz.studied,
    quiz: { count: total, correct, pct, weak, source: quiz.source }
  };
  if (entry){ Object.assign(entry, rec); delete entry.quizPending; }
  else state.completed.push(rec);
  saveState();

  // نمایش نتیجه
  showQuizSection("#quizDone");
  setRing($("#scoreRingFg"), pct / 100);
  animateNumber($("#scorePct"), pct, "٪");
  $("#scoreStats").innerHTML = `
    <div class="sc"><strong>${faNum(quiz.studied)}</strong><span>دقیقه مطالعه</span></div>
    <div class="sc"><strong>${faNum(total)}</strong><span>تعداد سؤال</span></div>
    <div class="sc"><strong>${faNum(correct)}</strong><span>پاسخ صحیح</span></div>
    <div class="sc"><strong>${faNum(pct)}٪</strong><span>درصد موفقیت</span></div>`;
  $("#weakList").innerHTML = weak.length
    ? `<div class="weak-item"><b>📌 نقاط ضعف این جلسه:</b> ${weak.map(esc).join("، ")} — پیشنهاد: فردا ${fmtMins(10)} مرور این مباحث و سه روز بعد آزمون کوتاه بگیر.</div>`
    : `<div class="weak-item" style="background:var(--mint-soft);border-color:rgba(31,174,133,.4)"><b>🎯 هیچ نقطهٔ ضعفی ثبت نشد!</b> عالی بود؛ برای مرور فاصله‌دار، فردا ${fmtMins(10)} از همین مبحث مرور کن.</div>`;
  $("#quizReview").innerHTML = qs.map((q, i) => {
    const a = answers[i] || {};
    return `<div class="review-item ${a.correct ? "ok" : "bad"}">
      <b>${i + 1}. ${esc(q.text)}</b><br>
      پاسخ تو: ${q.type === "short" ? esc(a.userText || "—") : esc(q.options[a.selected] ?? "—")} ·
      پاسخ صحیح: <b>${esc(q.answer)}</b><br>
      ${q.explanation ? "💡 " + esc(q.explanation) : ""}
    </div>`;
  }).join("");

  playEndSound();
  const praise = pct >= 80 ? "عالی بود!" : pct >= 50 ? "خوب بود، ولی جای مرور داره." : "این مبحث نیاز به رفع اشکال داره.";
  speak(`نمرهٔ تو ${pct} درصد شد. ${praise}`);
  renderDashboard(); renderReports();
}
function animateNumber(el, target, suffix){
  let v = 0;
  const step = Math.max(1, Math.round(target / 24));
  const id = setInterval(() => {
    v += step;
    if (v >= target){ v = target; clearInterval(id); }
    el.textContent = faNum(v) + (suffix || "");
  }, 30);
}
$("#btnQuizStart").addEventListener("click", () => {
  const plan = todayPlan();
  const pending = [...state.completed].reverse().find(c => c.quizPending);
  if (pending){
    openQuiz({ s: pending.subject, u: pending.unit, t: pending.topic, q: 5 }, pending.minutes);
    return;
  }
  const s = plan.sessions.find(x => !x.done) || plan.sessions[plan.sessions.length - 1];
  if (!s){ toast("اول یک جلسه در برنامه بساز", "err"); return; }
  openQuiz(s, 0, 5);
});
$("#btnOpenBank").addEventListener("click", openBankModal);
$("#btnAddSourceNow").addEventListener("click", openBankModal);
$("#btnQuizGenerate").addEventListener("click", async () => {
  const srcId = $("#srcSelect").value;
  if (srcId){
    // منبع انتخاب‌شده قبلاً در sources هست؛ تولید با آن انجام می‌شود
  }
  $("#quizSourcePick").hidden = true;
  $("#quizBuildMsg").textContent = "در حال تولید سؤال با هوش مصنوعی…";
  try{
    quiz.questions = await generateQuestionsAI(quiz.session, quiz.session.q || 5);
    quiz.source = "ai";
    startQuizRun();
  }catch(e){
    $("#quizBuildMsg").textContent = "تولید ناموفق: " + e.message;
    $("#quizSourcePick").hidden = false;
    toast("تولید با هوش مصنوعی ناموفق بود", "err");
  }
});
$("#btnQuizFromBank").addEventListener("click", () => {
  const bank = findBankQs(quiz.session.s, quiz.session.u);
  if (!bank.length){ toast("بانک سؤال خالی است؛ سؤال اضافه کن", "err"); return; }
  quiz.questions = normalizeQuestions(bank.slice(0, quiz.session.q || 5));
  quiz.source = "bank";
  startQuizRun();
});
$("#btnGoReport").addEventListener("click", () => switchView("reports"));
$("#btnQuizToDash").addEventListener("click", () => switchView("dashboard"));

/* ---------- مودال متن درس و بانک سؤال ---------- */
function openBankModal(){
  const subs = Object.entries(SUBJECTS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
  openModal("متن درس، یادداشت‌ها و بانک سؤال", `
    <div class="form">
      <div class="form-row">
        <label>درس<select id="bSubject">${subs}</select></label>
        <label>درس / فصل<input type="text" id="bUnit" placeholder="مثلاً: درس ۳"></label>
      </div>
      <label>متن درس / یادداشت‌ها (منبع سؤال‌سازی)
        <textarea id="bText" placeholder="متن مهم درس یا نکات یادداشت‌شده را اینجا وارد کن…"></textarea>
      </label>
      <button class="btn btn-primary" id="btnSaveSource"><svg class="ic"><use href="#i-save"/></svg> ذخیرهٔ منبع</button>
      <div class="hint">سؤال‌های تشریحی، چهارگزینه‌ای و صحیح/غلط را می‌توانی خودت به بانک اضافه کنی تا بدون اینترنت هم آزمون داشته باشی.</div>
      <label>افزودن سؤال به بانک
        <select id="bqType">
          <option value="mcq">چهارگزینه‌ای</option>
          <option value="tf">صحیح / غلط</option>
          <option value="short">تشریحی کوتاه</option>
        </select>
      </label>
      <label>متن سؤال<input type="text" id="bqText"></label>
      <div id="bqOptionsWrap">
        <label>گزینه‌ها (با «|» جدا کن)<input type="text" id="bqOptions" placeholder="گزینه۱ | گزینه۲ | گزینه۳ | گزینه۴"></label>
        <label>پاسخ صحیح<input type="text" id="bqAnswer" placeholder="متن گزینه صحیح یا «صحیح/غلط»"></label>
      </div>
      <label>توضیح کوتاه<input type="text" id="bqExpl"></label>
      <button class="btn btn-soft" id="btnSaveQ"><svg class="ic"><use href="#i-plus"/></svg> افزودن به بانک سؤال</button>
      <div id="bankList" style="display:grid;gap:8px"></div>
    </div>`,
    [{ label: "بستن" }]);
  $("#bSubject").value = quiz?.session ? quiz.session.s : "motaleat";
  renderBankList();
  $("#bqType").addEventListener("change", e => {
    $("#bqOptionsWrap").hidden = e.target.value === "tf" || e.target.value === "short";
    if (e.target.value === "tf") $("#bqAnswer").placeholder = "صحیح یا غلط";
    else if (e.target.value === "short") $("#bqAnswer").placeholder = "پاسخ مرجع کوتاه";
    else $("#bqAnswer").placeholder = "متن گزینه صحیح";
  });
  $("#bqType").dispatchEvent(new Event("change"));
  $("#btnSaveSource").addEventListener("click", () => {
    const text = $("#bText").value.trim();
    if (!text){ toast("متن درس خالی است", "err"); return; }
    state.sources.push({ id: uid(), subject: $("#bSubject").value, unit: $("#bUnit").value.trim() || "همه", text });
    saveState(); renderBankList(); toast("منبع ذخیره شد ✅", "ok");
  });
  $("#btnSaveQ").addEventListener("click", () => {
    const type = $("#bqType").value, text = $("#bqText").value.trim();
    if (!text){ toast("متن سؤال را بنویس", "err"); return; }
    let options = [], answer = $("#bqAnswer").value.trim();
    if (type === "mcq"){
      options = $("#bqOptions").value.split("|").map(s => s.trim()).filter(Boolean);
      if (options.length < 3){ toast("حداقل ۳ گزینه لازم است", "err"); return; }
      if (!options.includes(answer)){ toast("پاسخ صحیح باید دقیقاً یکی از گزینه‌ها باشد", "err"); return; }
    } else if (type === "tf"){
      if (answer !== "صحیح" && answer !== "غلط"){ toast("پاسخ فقط «صحیح» یا «غلط»", "err"); return; }
      options = ["صحیح", "غلط"];
    } else {
      if (!answer){ toast("پاسخ مرجع را بنویس", "err"); return; }
    }
    state.bank.push({ id: uid(), subject: $("#bSubject").value, unit: $("#bUnit").value.trim() || "همه",
      type, topic: "", text, options, answer, explanation: $("#bqExpl").value.trim() });
    saveState(); renderBankList();
    $("#bqText").value = ""; $("#bqAnswer").value = ""; $("#bqExpl").value = ""; $("#bqOptions").value = "";
    toast("سؤال به بانک اضافه شد ✅", "ok");
  });
}
function renderBankList(){
  const el = $("#bankList"); if (!el) return;
  el.innerHTML = state.bank.length
    ? state.bank.map(q => `
      <div class="review-item" style="display:flex;gap:8px;align-items:flex-start">
        <div style="flex:1"><b>${esc(q.text)}</b><br><small>پاسخ: ${esc(q.answer)} · ${esc(subjectOf(q.subject).name)} ${esc(q.unit)}</small></div>
        <button class="mini-btn danger" data-delq="${q.id}"><svg class="ic"><use href="#i-trash"/></svg></button>
      </div>`).join("")
    : `<div class="hint">بانک سؤال خالی است.</div>`;
  $$("#bankList [data-delq]").forEach(b => b.addEventListener("click", () => {
    state.bank = state.bank.filter(q => q.id !== b.dataset.delq);
    saveState(); renderBankList();
  }));
}

/* ============================================================
   گزارش‌ها
   ============================================================ */
function renderReports(){
  const done = [...state.completed].reverse();
  const last = done[0];
  const lr = $("#lastReport");
  if (last){
    const sub = subjectOf(last.subject);
    const q = last.quiz;
    lr.innerHTML = `
      <div class="report-grid">
        <div class="sc"><strong>${fmtMins(last.minutes)}</strong><span>زمان مطالعه</span></div>
        <div class="sc"><strong>${q ? faNum(q.count) : "—"}</strong><span>تعداد سؤال</span></div>
        <div class="sc"><strong>${q ? faNum(q.correct) : "—"}</strong><span>پاسخ صحیح</span></div>
        <div class="sc"><strong>${q ? faNum(q.pct) + "٪" : "—"}</strong><span>درصد موفقیت</span></div>
        <div class="sc"><strong>${esc(sub.name)}</strong><span>درس</span></div>
        <div class="sc"><strong>${esc(last.unit)}</strong><span>مبحث</span></div>
      </div>
      <div class="report-section"><h4>نقاط ضعف</h4>
        <p>${q && q.weak.length ? esc(q.weak.join("، ")) : "نقطهٔ ضعفی ثبت نشده 🎯"}</p></div>
      <div class="report-section"><h4>پیشنهاد مرور بعدی</h4>
        <p>${q && q.weak.length
          ? `فردا ${fmtMins(10)} مرور «${esc(q.weak[0])}»، سه روز بعد آزمون کوتاه از آن، و شب قبل امتحان مرور نکات اشتباه.`
          : `مرور فاصله‌دار: همان روز ۵ دقیقه، فردا ۱۰ دقیقه، سه روز بعد آزمون کوتاه، شب قبل امتحان مرور نکات اشتباه.`}</p></div>`;
  }

  // نمودار ۷ روز اخیر
  const days = [];
  const j0 = todayJ();
  for (let i = 6; i >= 0; i--){
    let d = j0.jd - i;
    let jm = j0.jm, jy = j0.jy;
    while (d < 1){ jm -= 1; if (jm < 1){ jm = 12; jy--; } d += MONTH_DAYS[jm - 1]; }
    const key = `${jy}-${jm}-${d}`;
    days.push({ key, label: faNum(d) + " " + ["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"][jm - 1].slice(0, 2), min: (state.progress[key] || {}).minutes || 0 });
  }
  const maxMin = Math.max(30, ...days.map(d => d.min));
  $("#weekChart").innerHTML = days.map((d, i) => `
    <div class="wc-col ${i === 6 ? "today" : ""}">
      <span class="wc-val">${d.min ? faNum(d.min) : ""}</span>
      <div class="wc-bar" style="height:${Math.max(3, d.min / maxMin * 100)}%"></div>
      <span class="wc-day">${d.label}</span>
    </div>`).join("");

  // نقاط ضعف جمع‌بندی
  const weakMap = {};
  state.completed.forEach(c => {
    if (c.quiz && c.quiz.weak) c.quiz.weak.forEach(w => {
      weakMap[w] = weakMap[w] || { n: 0, subject: c.subject, unit: c.unit };
      weakMap[w].n++;
    });
  });
  const wt = $("#weakTopics");
  const weakEntries = Object.entries(weakMap).sort((a, b) => b[1].n - a[1].n);
  if (weakEntries.length){
    wt.className = "weak-list";
    wt.innerHTML = weakEntries.map(([w, v]) => `
      <div class="weak-item"><b>${esc(w)}</b> · ${esc(subjectOf(v.subject).name)} – ${esc(v.unit)} · ${faNum(v.n)} بار نمرهٔ کم</div>`).join("");
  } else {
    wt.className = "empty-note";
    wt.textContent = "پس از انجام آزمون‌ها، مباحثی که در آن‌ها ضعف داری اینجا جمع می‌شود.";
  }

  // تاریخچه
  const tb = $("#historyTable tbody");
  tb.innerHTML = done.slice(0, 30).map(c => {
    const sub = subjectOf(c.subject);
    const d = (c.dateKey || "").split("-");
    const dateStr = d[2] && d[1] ? faNum(+d[2]) + "/" + faNum(+d[1]) : "—";
    return `<tr><td>${dateStr}</td><td>${esc(sub.name)}</td><td>${esc(c.unit)}</td><td>${faNum(c.minutes || 0)} دقیقه</td><td>${c.quiz ? faNum(c.quiz.pct) + "٪" : "—"}</td></tr>`;
  }).join("");
  $("#historyEmpty").hidden = done.length > 0;

  // مرور فاصله‌دار
  $("#spacedList").innerHTML = ROUTINE.spacedReview.map(x => `<li>${esc(x)}</li>`).join("");
}
$("#btnAskWeak").addEventListener("click", () => {
  const weakEntries = Object.entries(state.completed.reduce((m, c) => {
    if (c.quiz && c.quiz.weak) c.quiz.weak.forEach(w => m[w] = (m[w] || 0) + 1);
    return m;
  }, {}));
  const q = weakEntries.length
    ? `نقاط ضعف من این مباحث‌هاست: ${weakEntries.map(e => e[0]).join("، ")}. برای هر کدام یک روش رفع اشکال مشخص و ساده پیشنهاد بده.`
    : "چطور برای امتحان‌هایم بهتر آماده شوم؟";
  switchView("chat");
  $("#chatInput").value = q;
  sendChat();
});
$("#btnExportData").addEventListener("click", exportData);
$("#btnExportData2").addEventListener("click", exportData);
function exportData(){
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "studyflow-data.json";
  a.click();
  URL.revokeObjectURL(a.href);
  toast("خروجی ذخیره شد ✅", "ok");
}

/* ============================================================
   دستیار هوشمند (چت)
   ============================================================ */
function buildSystemPrompt(){
  const plan = todayPlan();
  const j = todayJ();
  const sessions = plan.sessions.map((s, i) =>
    `${i + 1}) ${subjectOf(s.s).name} – ${s.u} (${s.m} دقیقه، ${s.done ? "تکمیل‌شده" : "در انتظار"}): ${s.t}`).join("\n") || "جلسه‌ای ثبت نشده";
  const exams = EXAM_SCHEDULE.map(e => `${faNum(e.day)} دی: ${subjectOf(e.subject).name}`).join("، ");
  const weak = Object.keys(state.completed.reduce((m, c) => { if (c.quiz && c.quiz.weak) c.quiz.weak.forEach(w => m[w] = 1); return m; }, {}));
  const ranges = Object.entries(state.settings.examRanges).filter(([, v]) => v).map(([k, v]) => `${SUBJECTS[k].name}: ${v}`).join(" | ") || "نامشخص";
  return `تو «دستیار StudyFlow» هستی؛ مشاور مطالعهٔ یک دانش‌آموز پایهٔ نهم ایران که برای امتحانات نوبت اول (بازهٔ ${ROUTINE.range}) آماده می‌شود.
قوانین برنامه: ${ROUTINE.rules.join("؛ ")}. قانون طلایی: ${ROUTINE.goldenRule}
امتحان‌ها: ${exams}
محدودهٔ امتحان‌ها (از تنظیمات دانش‌آموز): ${ranges}
روتین امروز (${faNum(j.jd)} دی): ${DAILY_PLAN[j.jd]?.title || "برنامهٔ اختصاصی"}
جلسات امروز:
${sessions}
نقاط ضعف ثبت‌شده: ${weak.length ? weak.join("، ") : "چیزی ثبت نشده"}
روش پاسخ: کوتاه، مشخص، فارسی محاوره‌ای دوستانه ولی حرفه‌ای. فقط متن ساده بنویس؛ از Markdown، جدول و علامت‌های # و ** استفاده نکن؛ برای فهرست از خط تیره استفاده کن. برنامه را پیشنهاد بده، درس نزدیک امتحان را اولویت بده و به مرور فاصله‌دار (همان روز ۵ دقیقه، فردا ۱۰ دقیقه، سه روز بعد آزمون، شب قبل امتحان مرور اشتباهات) اشاره کن. اگر سؤال درسی پرسید و جوابش نیاز به دقت داشت، یادآوری کن که به کتاب درسی هم نگاه کند.`;
}
function renderChat(){
  const box = $("#chatMessages");
  box.innerHTML = "";
  if (!state.chat.length){
    box.innerHTML = `<div class="msg ai">سلام! من دستیار StudyFlow هستم 😊 برنامهٔ امروزت را می‌شناسم. ازم بپرس چی بخونی، سؤال از درس بپرس یا هر چیز دیگه!</div>`;
  }
  state.chat.forEach(m => {
    const d = document.createElement("div");
    d.className = "msg " + (m.role === "user" ? "user" : "ai");
    d.innerHTML = m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : fmtChat(m.content);
    box.appendChild(d);
  });
  box.scrollTop = box.scrollHeight;
}
/* رندر سبک Markdown برای پیام‌های دستیار (امن: ابتدا escape می‌شود) */
function fmtChat(text){
  let h = esc(text);
  h = h.replace(/^#{1,4}\s*(.+)$/gm, "<b>$1</b>");
  h = h.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  // جدول‌های ساده Markdown را به خطوط «مقدار | مقدار» خوانا تبدیل کن
  h = h.replace(/^\|(.+)\|$/gm, (all, row) => {
    const cells = row.split("|").map(c => c.trim()).filter(c => c && !/^[-:\s]+$/.test(c));
    return cells.length ? "• " + cells.join(" | ") : "";
  });
  return h.replace(/\n/g, "<br>");
}
async function sendChat(){
  const input = $("#chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  input.style.height = "auto";
  state.chat.push({ role: "user", content: text });
  renderChat();
  saveState();
  // پیام «در حال نوشتن»
  const box = $("#chatMessages");
  const typing = document.createElement("div");
  typing.className = "msg ai typing";
  typing.textContent = "دستیار در حال نوشتن…";
  box.appendChild(typing);
  box.scrollTop = box.scrollHeight;
  try{
    const msgs = [{ role: "system", content: buildSystemPrompt() }, ...state.chat.slice(-12).map(m => ({ role: m.role, content: m.content }))];
    const reply = await aiChat(msgs, 800);
    state.chat.push({ role: "assistant", content: reply });
  }catch(e){
    state.chat.push({ role: "assistant", content: "⚠️ اتصال به دستیار هوشمند برقرار نشد (" + e.message.slice(0, 80) + "…). اینترنت را چک کن؛ بدون اینترنت هم می‌توانی از تایمر، روتین و بانک سؤال استفاده کنی." });
  }
  saveState();
  renderChat();
}
$("#btnChatSend").addEventListener("click", sendChat);
$("#chatInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey){ e.preventDefault(); sendChat(); }
});
$("#chatInput").addEventListener("input", e => {
  e.target.style.height = "auto";
  e.target.style.height = Math.min(120, e.target.scrollHeight) + "px";
});
$$("#chatQuick .chip-btn").forEach(b => b.addEventListener("click", () => {
  $("#chatInput").value = b.dataset.q;
  sendChat();
}));
$("#btnClearChat").addEventListener("click", () => {
  state.chat = []; saveState(); renderChat(); toast("گفتگو پاک شد");
});

/* ============================================================
   روتین
   ============================================================ */
function renderRoutine(){
  $("#examTable tbody").innerHTML = EXAM_SCHEDULE.map(e => {
    const diff = jDiffToday(e.day);
    return `<tr class="${diff === 0 ? "exam-row" : ""}">
      <td>${faNum(e.day)} دی</td>
      <td>${esc(subjectOf(e.subject).name)}</td>
      <td>${diff > 0 ? faNum(diff) + " روز" : diff === 0 ? "امروز!" : "انجام شد ✓"}</td></tr>`;
  }).join("");
  $("#routineTable tbody").innerHTML = Object.entries(DAILY_PLAN).map(([day, p]) => {
    const main = p.sessions.filter(s => s.s !== "review").map(s => `${subjectOf(s.s).short} (${s.u})`).join(" + ");
    const hasExam = p.sessions.some(s => s.exam);
    return `<tr class="${hasExam ? "exam-row" : ""}">
      <td>${faNum(day)} دی</td>
      <td>${esc(p.title)}${main ? " — " + esc(main) : ""}</td>
      <td>${fmtMins(p.sessions.reduce((a, s) => a + s.m, 0))}</td></tr>`;
  }).join("");
  $("#methodTable tbody").innerHTML = Object.values(SUBJECTS).filter(s => s.name !== "آزمون و مرور").map(s =>
    `<tr><td>${esc(s.name)}</td><td>${esc(s.method)}</td></tr>`).join("");
  $("#routineFlow").innerHTML = [
    ["جلسه اول: درس اصلی – مطالعه و یادگیری مبحث امتحان نزدیک", "۵۰ دقیقه", ""],
    ["استراحت", "۱۰ دقیقه", "f-break"],
    ["جلسه دوم: ریاضی – آموزش، حل مثال و تمرین", "۴۰ دقیقه", ""],
    ["استراحت", "۱۰ دقیقه", "f-break"],
    ["جلسه سوم: درس مکمل – علوم، انگلیسی یا درس بعدی", "۳۰ دقیقه", ""],
    ["جلسه چهارم: آزمون و مرور – بدون نگاه به کتاب از خودت سؤال بپرس", "۲۰ دقیقه", ""],
    ["استراحت بین جلسات", "۲۰ دقیقه", "f-break"]
  ].map(([t, m, cls]) => `<div class="flow-item ${cls}"><strong>${esc(t)}</strong><span class="f-time">${m}</span></div>`).join("");
  $("#rulesList").innerHTML = ROUTINE.rules.map(r => `<li>${esc(r)}</li>`).join("");
  $("#finalGoalHint").innerHTML = `<b>هدف نهایی:</b> ${esc(ROUTINE.finalGoal)}`;
}

/* ============================================================
   تنظیمات
   ============================================================ */
function syncSettingsUI(){
  $("#setTts").checked = $("#setTts2").checked = state.settings.tts;
  $("#setSfx").checked = $("#setSfx2").checked = state.settings.sfx;
  $("#setNotif").checked = state.settings.notif;
  $("#setRate").value = state.settings.rate;
  $("#rateVal").textContent = faNum(state.settings.rate.toFixed(2));
  $("#setApiKey").value = state.settings.apiKey || "";
  $("#setModel").value = state.settings.model || AI_CONFIG.defaultModel;
  $("#aiStatusHint").textContent = `سرویس: AvalAI (${AI_CONFIG.baseUrl.replace("/chat/completions", "")}) · مدل فعلی: ${state.settings.model}`;
}
function renderExamRanges(){
  const el = $("#examRanges");
  el.innerHTML = Object.entries(SUBJECTS).filter(([k]) => k !== "review").map(([k, v]) => `
    <div class="exam-range-row">
      <label>${esc(v.name)}<input type="text" data-range="${k}" value="${esc(state.settings.examRanges[k] || "")}" placeholder="مثلاً: از فصل ۱ تا فصل ۴"></label>
    </div>`).join("");
  $$("#examRanges [data-range]").forEach(inp => inp.addEventListener("change", () => {
    state.settings.examRanges[inp.dataset.range] = inp.value.trim();
    saveState();
  }));
}
["#setTts", "#setTts2"].forEach(sel => $(sel).addEventListener("change", e => {
  state.settings.tts = e.target.checked; saveState(); syncSettingsUI();
}));
["#setSfx", "#setSfx2"].forEach(sel => $(sel).addEventListener("change", e => {
  state.settings.sfx = e.target.checked; saveState(); syncSettingsUI();
}));
$("#setNotif").addEventListener("change", e => {
  if (e.target.checked && "Notification" in window && Notification.permission !== "granted"){
    Notification.requestPermission().then(p => { state.settings.notif = p === "granted"; saveState(); syncSettingsUI(); });
  } else { state.settings.notif = e.target.checked; saveState(); }
});
$("#setRate").addEventListener("input", e => {
  state.settings.rate = +e.target.value;
  $("#rateVal").textContent = faNum(state.settings.rate.toFixed(2));
  saveState();
});
$("#voiceSelect").addEventListener("change", e => { state.settings.voiceURI = e.target.value || null; saveState(); });
$("#voiceSelect2").addEventListener("change", e => { state.settings.voiceURI = e.target.value || null; saveState(); renderVoiceSelects(); });
$("#btnVoiceTest").addEventListener("click", () => {
  unlockAudioSpeech();
  playBreakSound();
  speak("سلام! من دستیار StudyFlow هستم. صدای من اوکیه؟");
});
$("#btnNotifPerm").addEventListener("click", requestNotifPermisionSafe);
function requestNotifPermisionSafe(){ requestNotifPermission(); }
$("#setApiKey").addEventListener("change", e => { state.settings.apiKey = e.target.value.trim(); saveState(); });
$("#setModel").addEventListener("change", e => { state.settings.model = e.target.value; saveState(); syncSettingsUI(); });
$("#btnAiTest").addEventListener("click", async () => {
  const btn = $("#btnAiTest");
  btn.disabled = true;
  $("#aiStatusHint").textContent = "در حال تست اتصال…";
  try{
    const r = await aiChat([{ role: "user", content: "فقط بنویس: متصل" }], 20);
    $("#aiStatusHint").textContent = `✅ متصل شد! پاسخ مدل: «${r.slice(0, 40)}» — مدل: ${state.settings.model}`;
    toast("هوش مصنوعی متصل است ✅", "ok");
  }catch(e){
    $("#aiStatusHint").textContent = "❌ اتصال ناموفق: " + e.message.slice(0, 100);
    toast("اتصال ناموفق", "err");
    setAiChip(false);
  }
  btn.disabled = false;
});
$("#importFile").addEventListener("change", e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try{
      const data = JSON.parse(r.result);
      state = Object.assign(defaultState(), data);
      saveState();
      renderAll();
      toast("داده‌ها بازیابی شد ✅", "ok");
    }catch(err){ toast("فایل نامعتبر است", "err"); }
  };
  r.readAsText(f);
});
$("#btnResetAll").addEventListener("click", () => {
  openModal("پاک کردن همهٔ داده‌ها",
    `<p style="line-height:2">همهٔ برنامه‌ها، نتایج آزمون‌ها و تنظیمات از localStorage پاک شود؟ این عمل قابل بازگشت نیست.</p>`,
    [{ label: "بله، پاک کن", cls: "btn-danger-ghost", cb: () => {
        localStorage.removeItem(STORE_KEY);
        state = defaultState();
        saveState(); renderAll(); toast("همهٔ داده‌ها پاک شد");
      } }]);
});

/* ============================================================
   ارزیابی شبانه
   ============================================================ */
function openNightEval(){
  const key = dateKey();
  const ne = state.nightEval[key] || { focus: 7, learn: 7, problem: "", goal: "" };
  openModal("ارزیابی شبانه", `
    <p style="margin-bottom:10px">امروز چقدر خوب درس خواندی؟</p>
    <div class="eval-row"><span>میزان تمرکز: <b class="ev-f">${faNum(ne.focus)}</b> از ۱۰</span>
      <div class="score-pick" data-ev="focus">${scoreBtns(ne.focus)}</div></div>
    <div class="eval-row"><span>میزان یادگیری: <b class="ev-l">${faNum(ne.learn)}</b> از ۱۰</span>
      <div class="score-pick" data-ev="learn">${scoreBtns(ne.learn)}</div></div>
    <div class="form">
      <label>مهم‌ترین اشکال امروز<input type="text" id="evProblem" value="${esc(ne.problem)}"></label>
      <label>اولین هدف فردا<input type="text" id="evGoal" value="${esc(ne.goal)}"></label>
    </div>`,
    [{ label: "ثبت ارزیابی", cls: "btn-primary", cb: () => {
        state.nightEval[key] = { focus: ne.focus, learn: ne.learn, problem: $("#evProblem").value.trim(), goal: $("#evGoal").value.trim() };
        saveState(); renderDashboard();
        toast("ارزیابی ثبت شد؛ خسته نباشی 🌙", "ok");
      } }]);
  function scoreBtns(sel){
    return Array.from({ length: 10 }, (_, i) => i + 1).map(n =>
      `<button data-n="${n}" class="${n === sel ? "sel" : ""}">${faNum(n)}</button>`).join("");
  }
  $$("#modalBody .score-pick").forEach(pick => {
    pick.addEventListener("click", e => {
      const b = e.target.closest("[data-n]");
      if (!b) return;
      const n = +b.dataset.n;
      if (pick.dataset.ev === "focus"){ ne.focus = n; $(".ev-f").textContent = faNum(n); }
      else { ne.learn = n; $(".ev-l").textContent = faNum(n); }
      [...pick.children].forEach(x => x.classList.toggle("sel", +x.dataset.n === n));
    });
  });
}
$("#btnNightEval").addEventListener("click", openNightEval);

/* ============================================================
   ناوبری و راه‌اندازی
   ============================================================ */
function switchView(name){
  $$(".tab").forEach(t => t.classList.toggle("active", t.dataset.view === name));
  $$(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + name));
  if (name === "planner") renderPlanner();
  if (name === "timer") renderTimerIdle(), renderFocusRoutine();
  if (name === "dashboard") renderDashboard();
  if (name === "reports") renderReports();
  if (name === "routine") renderRoutine();
  if (name === "chat") renderChat();
  if (name === "settings") syncSettingsUI(), renderExamRanges();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$("#mainTabs .tab").forEach(t => t.addEventListener("click", () => switchView(t.dataset.view)));
$$("[data-goto]").forEach(b => b.addEventListener("click", () => switchView(b.dataset.goto)));
$("#modalClose").addEventListener("click", closeModal);
$("#modalBackdrop").addEventListener("click", e => { if (e.target === $("#modalBackdrop")) closeModal(); });

function renderAll(){
  renderDashboard();
  renderPlanner();
  renderTimerIdle();
  renderFocusRoutine();
  renderRoutine();
  renderChat();
  renderReports();
  syncSettingsUI();
  renderExamRanges();
  renderVoiceSelects();
  showQuizSection("#quizIdle");
}
function boot(){
  loadState();
  getDayPlan(todayJ().jd); // بارگذاری/ایجاد برنامهٔ امروز
  renderAll();
  if ("speechSynthesis" in window){
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  } else {
    toast("مرورگر از گویندهٔ صوتی پشتیبانی نمی‌کند؛ بقیهٔ امکانات کار می‌کند", "err");
  }
  // فعال‌سازی صوت پس از اولین تعامل کاربر (سیاست مرورگرها)
  window.addEventListener("pointerdown", unlockAudioSpeech, { once: true });
  // یادآوری ارزیابی شبانه (بعد از ساعت ۲۰)
  const nowH = new Date().getHours();
  if (nowH >= 20 && !state.nightEval[dateKey()]){
    setTimeout(openNightEval, 1500);
  }
}
boot();
