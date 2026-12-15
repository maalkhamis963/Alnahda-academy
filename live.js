"use strict";
/* قاعة البث: الأستاذ ينشر لوحة واحدة (سبورة أو شرائح أو شاشة) مع صوته، دون كاميرا */
const LK_SRC = "https://cdn.jsdelivr.net/npm/livekit-client@2.22.0/dist/livekit-client.umd.min.js";
const loadScript = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("تعذر تحميل مكتبة البث، تحقق من الإنترنت")); }; document.head.append(s); });
const loadLiveKit = async () => { if (!window.LivekitClient) await loadScript(LK_SRC); return window.LivekitClient; };
async function liveToken(session_id, action) {
  const { data, error } = await sb.functions.invoke("livekit-token", { body: { session_id, action } });
  if (!error) return data;
  let msg = "خدمة البث غير متاحة. تأكد من نشر الدالة livekit-token وإعداد مفاتيح LiveKit.";
  try { msg = (await error.context.json()).error || msg; } catch {}
  throw new Error(msg);
}
let L = null;
const banner = (text, bad) => { const b = $("#banner"); if (b) { b.textContent = text || ""; b.hidden = !text; b.classList.toggle("err", !!bad); } };

views.live = async id => {
  const s = await q(table("sessions").eq("id", id).maybeSingle());
  if (!s) return empty("هذه الحصة ليست لمجموعتك.");
  const d = deptById(s.dept_id), host = can(d, "live"), mod = can(d, "chat");
  const html = `<div class="acts"><a class="btn sm" href="#/${host ? "teach/" + esc(d.slug) + "/sessions" : "d/" + esc(d.slug) + "/schedule"}">رجوع</a><span id="status"></span><span class="mut">الحاضرون: <b id="count">0</b></span></div>
  <h1 dir="auto">${esc(s.title)}</h1><p class="mut">${esc(d.teacher_name)}، ${fmt(s.starts_at)}</p>${host ? '<p class="small"><b>TEACHER BROADCAST STUDIO</b></p>' : ""}
  <div class="note" id="banner" role="alert" hidden></div>
  <div class="room"><div>
    <div class="stage" id="stage">${host ? '<canvas class="draw" id="board" width="1280" height="720" aria-label="السبورة"></canvas>' : '<p id="wait">بانتظار بدء البث</p>'}</div>
    <div id="controls" class="tools">${host ? studioTools : '<button class="btn po" id="sound" hidden>تشغيل الصوت</button><button class="btn" id="full">ملء الشاشة</button>'}${s.external_url ? `<a class="btn" target="_blank" rel="noopener" href="${esc(s.external_url)}">الرابط الاحتياطي</a>` : ""}</div>
    <div id="after"></div><div id="audios"></div>
    ${s.content_id ? '<details id="note"><summary class="btn">مذكرة الحصة</summary><div id="notebox" class="player"></div></details>' : ""}
    ${s.instructions ? `<div class="note" dir="auto"><b>تعليمات الأستاذ:</b> ${esc(s.instructions)}</div>` : ""}
  </div>
  <aside class="chat"><div class="acts" style="padding:10px;border-bottom:1px solid var(--line)"><b style="margin-inline-end:auto">الأسئلة والمحادثة</b>${host ? '<button class="btn sm" id="mute"></button><button class="btn sm" id="qopen"></button>' : ""}</div>
    <div id="msgs" aria-live="polite"></div>
    <form id="send"><p class="small" id="replying" hidden></p><textarea id="text" rows="2" maxlength="500" dir="auto" placeholder="${mod ? "اكتب رسالة للطلاب" : "اكتب سؤالك"}" aria-label="رسالتك"></textarea>
    <div class="acts">${mod ? "" : '<label class="check"><input type="checkbox" id="isq" checked>سؤال</label><label class="check"><input type="checkbox" id="priv">خاص بالأستاذ</label>'}<button class="btn po sm" id="sendbtn" style="margin-inline-start:auto">إرسال</button></div></form></aside></div>`;
  return { html, async mount() {
    L = { s, d, host, mod, msgs: [], replyTo: null, room: null, gone: false, stops: [] };
    const me = L;
    startChat();
    if (s.content_id) $("#note").ontoggle = async e => {
      const box = $("#notebox"); if (!e.target.open || box.childElementCount) return;
      try { const c = await q(table("content").eq("id", s.content_id).maybeSingle()); if (!c) box.innerHTML = empty("المذكرة غير متاحة لمجموعتك."); else await renderFile(box, await signed(c.file_path), c.mime, c.title, c.allow_download); }
      catch (x) { box.innerHTML = empty(friendly(x)); }
    };
    if (host) studio(); else viewer();
    onSession(L.s);
    return () => { me.gone = true; me.stops.forEach(f => { try { f(); } catch {} }); me.room?.disconnect(); if (L === me) L = null; };
  } };
};

function onSession(row) {
  if (!L) return;
  const was = L.s.status; L.s = { ...L.s, ...row }; const s = L.s;
  $("#status").innerHTML = `<span class="tag ${STATUS[s.status][1]}">${STATUS[s.status][0]}</span>`;
  if (L.host) { $("#mute").textContent = s.chat_muted ? "فتح المحادثة" : "كتم المحادثة"; $("#qopen").textContent = s.questions_open ? "إيقاف الأسئلة" : "السماح بالأسئلة"; }
  else {
    const closed = ["ended", "cancelled"].includes(s.status);
    $("#sendbtn").disabled = closed || (s.chat_muted && !s.questions_open);
    $("#text").placeholder = closed ? "انتهت الحصة" : s.chat_muted && !s.questions_open ? "أوقف الأستاذ المحادثة مؤقتاً" : s.chat_muted ? "الأسئلة فقط" : "اكتب سؤالك";
    if (s.status === "live" && !L.room && !L.connecting) L.connect?.();
    if (closed && was !== s.status) { L.room?.disconnect(); L.room = null; $$("#stage video").forEach(v => v.remove()); $("#wait").hidden = false; $("#wait").textContent = s.status === "ended" ? "انتهت الحصة. يظهر التسجيل في قسم الشروحات إن نشره الأستاذ." : "أُلغيت الحصة."; banner(""); }
  }
}

/* ===== المحادثة الفورية ===== */
function startChat() {
  const me = L, id = me.s.id;
  let timer;
  const reload = () => { clearTimeout(timer); timer = setTimeout(async () => { try { me.msgs = await q(table("messages").eq("session_id", id).order("created_at")); if (!me.gone) drawChat(); } catch (e) { toast(friendly(e), true); } }, 120); };
  const refresh = async () => { const row = await q(table("sessions").eq("id", id).maybeSingle()); if (row && !me.gone) onSession(row); };
  const on = (event, t, filter, fn) => [{ event, schema: "public", table: t, ...(filter ? { filter } : {}) }, fn];
  const ch = sb.channel("room-" + id)
    .on("postgres_changes", ...on("INSERT", "messages", "session_id=eq." + id, reload))
    .on("postgres_changes", ...on("UPDATE", "messages", "session_id=eq." + id, reload))
    .on("postgres_changes", ...on("DELETE", "messages", null, reload))
    .on("postgres_changes", ...on("UPDATE", "sessions", "id=eq." + id, p => onSession(p.new)))
    .subscribe(st => { if (st === "SUBSCRIBED") { reload(); refresh().catch(() => {}); } else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT") toast("المحادثة تعيد الاتصال…", true); });
  const poll = setInterval(() => refresh().catch(() => {}), 30000);
  me.stops.push(() => { sb.removeChannel(ch); clearInterval(poll); clearTimeout(timer); });
  reload();
  $("#send").onsubmit = async e => {
    e.preventDefault();
    const body = $("#text").value.trim(); if (!body) return;
    const row = { session_id: id, user_id: state.me.id, body, kind: me.mod ? "chat" : $("#isq").checked ? "question" : "chat", is_private: !me.mod && $("#priv").checked };
    if (me.replyTo) row.reply_to = me.replyTo;
    $("#sendbtn").disabled = true;
    try { await q(sb.from("messages").insert(row)); $("#text").value = ""; setReply(null); reload(); }
    catch (x) { toast(/row-level/i.test(x.message) ? "المحادثة أو الأسئلة متوقفة الآن" : friendly(x), true); }
    $("#sendbtn").disabled = false;
  };
}
function setReply(id) {
  L.replyTo = id; const m = L.msgs.find(x => x.id === id), p = $("#replying");
  p.hidden = !m; p.innerHTML = m ? `رد على ${esc(m.author_name)} ${btn("إلغاء", "noReply", {}, "sm")}` : "";
  if (m) $("#text").focus();
}
function drawChat() {
  const box = $("#msgs"), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const one = m => {
    const parent = L.msgs.find(x => x.id === m.reply_to);
    return `<div class="msg ${m.from_staff ? "staff" : ""} ${m.pinned ? "pin" : ""}"><div class="small mut">${esc(m.author_name)} ${m.kind === "question" && !m.from_staff ? tag("سؤال") : ""} ${m.is_private ? tag("خاص", "warn") : ""} ${m.answered ? tag("تمت الإجابة", "good") : ""} ${m.pinned ? tag("مثبّت") : ""}</div>
    ${parent ? `<div class="small mut" dir="auto">رداً على: ${esc(parent.body.slice(0, 80))}</div>` : ""}<div dir="auto">${esc(m.body)}</div>
    ${L.mod ? `<div class="acts">${m.from_staff ? "" : btn("رد", "chatReply", { id: m.id }, "sm") + (m.answered ? "" : btn("تمت", "answered", { id: m.id }, "sm"))}${btn(m.pinned ? "إلغاء التثبيت" : "تثبيت", "pin", { id: m.id, v: m.pinned ? 0 : 1 }, "sm")}${btn("حذف", "msgDel", { id: m.id }, "sm red")}</div>` : ""}</div>`;
  };
  box.innerHTML = [...L.msgs.filter(m => m.pinned), ...L.msgs.filter(m => !m.pinned)].map(one).join("") || '<p class="mut small">لا رسائل بعد.</p>';
  if (stick) box.scrollTop = box.scrollHeight;
}
act.chatReply = el => setReply(el.dataset.id);
act.noReply = () => setReply(null);
act.pin = el => q(sb.from("messages").update({ pinned: el.dataset.v === "1" }).eq("id", el.dataset.id));
act.msgDel = el => q(sb.from("messages").delete().eq("id", el.dataset.id));

/* ===== قاعة الطالب ===== */
function viewer() {
  const me = L; let tries = 0, retry;
  const count = () => { if (!me.gone) $("#count").textContent = me.room?.remoteParticipants.size || 0; };
  const again = () => { if (me.gone || me.s.status !== "live") return; const wait = Math.min(30, 2 ** ++tries); banner(`انقطع البث، إعادة المحاولة بعد ${wait} ثانية`, true); clearTimeout(retry); retry = setTimeout(me.connect, wait * 1000); };
  me.connect = async () => {
    if (me.gone || me.connecting || me.s.status !== "live") return;
    me.connecting = true; $("#wait").textContent = "جارٍ الاتصال بالبث…";
    try {
      const info = await liveToken(me.s.id), LK = await loadLiveKit(), E = LK.RoomEvent;
      if (me.gone) return;
      const room = new LK.Room({ adaptiveStream: true });
      room.on(E.TrackSubscribed, track => { const el = track.attach(); if (track.kind === "video") { el.playsInline = true; $("#stage").append(el); $("#wait").hidden = true; } else $("#audios").append(el); })
        .on(E.TrackUnsubscribed, track => track.detach().forEach(el => el.remove()))
        .on(E.ParticipantConnected, count).on(E.ParticipantDisconnected, count)
        .on(E.Reconnecting, () => banner("انقطع الاتصال، تجري إعادته…", true)).on(E.Reconnected, () => banner(""))
        .on(E.ConnectionQualityChanged, (quality, p) => { if (p === room.localParticipant) banner(quality === LK.ConnectionQuality.Poor ? "اتصالك بالإنترنت ضعيف" : ""); })
        .on(E.AudioPlaybackStatusChanged, () => { $("#sound").hidden = room.canPlaybackAudio; })
        .on(E.Disconnected, () => { if (me.room !== room) return; me.room = null; if (me.s.status === "live") again(); });
      me.room = room;
      await room.connect(info.url, info.token);
      tries = 0; banner(""); count(); $("#sound").hidden = room.canPlaybackAudio;
      if (!$("#stage video")) $("#wait").textContent = "متصل، بانتظار الأستاذ";
    } catch (e) { me.room = null; $("#wait").textContent = friendly(e); again(); }
    finally { me.connecting = false; }
  };
  $("#sound").onclick = () => me.room?.startAudio();
  $("#full").onclick = () => { const el = $("#stage"), v = $("video", el); if (el.requestFullscreen) el.requestFullscreen(); else v?.webkitEnterFullscreen?.(); };
  me.stops.push(() => clearTimeout(retry));
}

/* ===== استوديو الأستاذ ===== */
const studioTools = `<button class="btn on" data-mode="board">السبورة</button><button class="btn" data-mode="slides">شرائح PDF</button><button class="btn" data-mode="screen">مشاركة الشاشة</button><input type="file" id="pdf" accept="application/pdf" hidden>
<span style="flex-basis:100%"></span><button class="btn sm on" data-tool="pen">قلم</button><button class="btn sm" data-tool="text">نص</button><button class="btn sm" data-tool="erase">ممحاة</button><input type="color" id="color" value="#0E2A47" aria-label="اللون"><select id="size" aria-label="السماكة"><option value="3">رفيع</option><option value="6" selected>متوسط</option><option value="12">عريض</option></select>
<button class="btn sm" id="undo">تراجع</button><button class="btn sm" id="clear">مسح الصفحة</button><button class="btn sm" id="prev">السابق</button><span id="pageno">1 / 1</span><button class="btn sm" id="next">التالي</button>
<span style="flex-basis:100%"></span><button class="btn" id="mic">اختبار الميكروفون</button><div class="meter" style="width:110px"><i id="level"></i></div><button class="btn" id="micmute" hidden>كتم الصوت</button>
<button class="btn po" id="golive">ابدأ البث</button><button class="btn" id="rec" hidden>ابدأ التسجيل</button><span id="recinfo" class="small"></span><button class="btn red" id="end" hidden>إنهاء البث</button>`;

function studio() {
  const me = L, canvas = $("#board"), ctx = canvas.getContext("2d");
  const st = { mode: "board", tool: "pen", boards: [[]], b: 0, slides: null, n: 1, slideImg: null, ink: {}, screen: null, mic: null, video: null, live: false, rec: null, parts: [], stroke: null };
  me.st = st;
  const strokes = () => st.mode === "board" ? st.boards[st.b] : st.mode === "slides" ? (st.ink[st.n] ||= []) : [];
  const contain = (img, w, h) => { const k = Math.min(1280 / w, 720 / h); ctx.drawImage(img, (1280 - w * k) / 2, (720 - h * k) / 2, w * k, h * k); };
  const paint = x => {
    if (x.text != null) { ctx.fillStyle = x.c; ctx.font = `${x.size}px HA, sans-serif`; const rtl = /[؀-ۿ]/.test(x.text); ctx.direction = rtl ? "rtl" : "ltr"; ctx.textAlign = "start"; ctx.fillText(x.text, x.x, x.y); return; }
    ctx.strokeStyle = x.c; ctx.lineWidth = x.w; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); x.pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); if (x.pts.length === 1) ctx.lineTo(x.pts[0][0] + .1, x.pts[0][1]); ctx.stroke();
  };
  const draw = () => {
    ctx.fillStyle = st.mode === "screen" ? "#000" : "#fff"; ctx.fillRect(0, 0, 1280, 720);
    if (st.mode === "slides" && st.slideImg) contain(st.slideImg, st.slideImg.width, st.slideImg.height);
    if (st.mode === "screen" && st.screen?.video.videoWidth) contain(st.screen.video, st.screen.video.videoWidth, st.screen.video.videoHeight);
    strokes().forEach(paint);
    $("#pageno").textContent = st.mode === "board" ? `${st.b + 1} / ${st.boards.length}` : st.mode === "slides" && st.slides ? `${st.n} / ${st.slides.numPages}` : "—";
  };
  /* عامل مستقل حتى تستمر اللوحة بالتحديث عند الانتقال إلى نافذة أخرى */
  const url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),100)"], { type: "text/javascript" }));
  const ticker = new Worker(url); ticker.onmessage = draw;
  me.stops.push(() => { ticker.terminate(); URL.revokeObjectURL(url); st.screen?.stream.getTracks().forEach(t => t.stop()); st.mic?.getTracks().forEach(t => t.stop()); st.video?.stop(); st.audio?.close(); if (st.rec?.state === "recording") st.rec.stop(); });

  const setMode = m => { st.mode = m; $$("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m)); draw(); };
  async function showSlide(n) {
    if (!st.slides || n < 1 || n > st.slides.numPages) return;
    const page = await st.slides.getPage(n), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(1280 / base.width, 720 / base.height) * 1.5 }), c = document.createElement("canvas");
    c.width = vp.width; c.height = vp.height; await page.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: vp }).promise;
    st.n = n; st.slideImg = c; draw();
  }
  async function openSlides(src) { try { st.slides = await loadPdf(src); st.ink = {}; setMode("slides"); await showSlide(1); } catch (e) { toast("تعذر فتح الملف: " + friendly(e), true); } }
  $("#pdf").onchange = async e => { const f = e.target.files[0]; if (f) await openSlides({ data: await f.arrayBuffer() }); e.target.value = ""; };
  async function shareScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) return toast("مشاركة الشاشة غير مدعومة على هذا الجهاز، استخدم كمبيوتر", true);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 }, audio: false });
      st.screen?.stream.getTracks().forEach(t => t.stop());
      const video = document.createElement("video"); video.muted = true; video.srcObject = stream; await video.play();
      st.screen = { stream, video }; stream.getVideoTracks()[0].onended = () => { st.screen = null; setMode("board"); }; setMode("screen");
    } catch (e) { if (e.name !== "NotAllowedError") toast(friendly(e), true); }
  }
  $("[data-mode=board]").onclick = () => setMode("board");
  $("[data-mode=slides]").onclick = async () => {
    if (st.slides && st.mode !== "slides") return setMode("slides");
    if (!st.slides && me.s.content_id) { const c = await q(table("content").eq("id", me.s.content_id).maybeSingle()); if (c?.mime === "application/pdf" && confirm("عرض مذكرة الحصة المرفقة؟")) return openSlides({ url: await signed(c.file_path) }); }
    $("#pdf").click();
  };
  $("[data-mode=screen]").onclick = shareScreen;
  $$("[data-tool]").forEach(b => b.onclick = () => { st.tool = b.dataset.tool; $$("[data-tool]").forEach(x => x.classList.toggle("on", x === b)); });
  $("#prev").onclick = () => { if (st.mode === "slides") showSlide(st.n - 1); else if (st.mode === "board" && st.b) { st.b--; draw(); } };
  $("#next").onclick = () => { if (st.mode === "slides") showSlide(st.n + 1); else if (st.mode === "board") { if (++st.b === st.boards.length) st.boards.push([]); draw(); } };
  $("#undo").onclick = () => { strokes().pop(); draw(); };
  $("#clear").onclick = () => { if (strokes().length && confirm("مسح هذه الصفحة؟")) { strokes().length = 0; draw(); } };
  const at = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1280, (e.clientY - r.top) / r.height * 720]; };
  const erase = ([x, y]) => { const l = strokes(); for (let i = l.length - 1; i >= 0; i--) if (l[i].pts ? l[i].pts.some(([a, b]) => Math.hypot(a - x, b - y) < 24) : Math.hypot(l[i].x - x, l[i].y - y) < 80) l.splice(i, 1); };
  canvas.onpointerdown = e => {
    if (st.mode === "screen") return;
    const p = at(e);
    if (st.tool === "text") { const text = prompt("اكتب النص"); if (text) strokes().push({ text, x: p[0], y: p[1], c: $("#color").value, size: 24 + $("#size").value * 4 }); return draw(); }
    canvas.setPointerCapture(e.pointerId);
    if (st.tool === "erase") { st.stroke = "erase"; erase(p); } else { st.stroke = { c: $("#color").value, w: +$("#size").value, pts: [p] }; strokes().push(st.stroke); }
    draw();
  };
  canvas.onpointermove = e => { if (!st.stroke) return; if (st.stroke === "erase") erase(at(e)); else st.stroke.pts.push(at(e)); draw(); };
  canvas.onpointerup = canvas.onpointercancel = () => st.stroke = null;

  async function getMic() {
    if (st.mic?.getAudioTracks()[0].readyState === "live") return st.mic;
    try { st.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { throw new Error("تعذر الوصول إلى الميكروفون. اسمح به من إعدادات المتصفح."); }
    st.audio = new AudioContext(); const an = st.audio.createAnalyser(); an.fftSize = 256; st.audio.createMediaStreamSource(st.mic).connect(an);
    const buf = new Uint8Array(an.fftSize), meter = setInterval(() => { an.getByteTimeDomainData(buf); const peak = Math.max(...buf.map(v => Math.abs(v - 128))); const i = $("#level"); if (i) i.style.width = Math.min(100, peak * 1.6) + "%"; }, 100);
    me.stops.push(() => clearInterval(meter));
    $("#micmute").hidden = false; return st.mic;
  }
  $("#mic").onclick = () => getMic().then(() => toast("تكلّم وراقب المؤشر")).catch(e => toast(e.message, true));
  $("#micmute").onclick = () => { const t = st.mic.getAudioTracks()[0]; t.enabled = !t.enabled; $("#micmute").textContent = t.enabled ? "كتم الصوت" : "تشغيل الصوت"; $("#micmute").classList.toggle("on", !t.enabled); };

  const count = () => { if (!me.gone) $("#count").textContent = me.room?.remoteParticipants.size || 0; };
  const liveUI = on => { st.live = on; $("#golive").hidden = on; $("#end").hidden = !on; $("#rec").hidden = !on || !window.MediaRecorder; };
  $("#golive").textContent = me.s.status === "live" ? "استئناف البث" : "ابدأ البث";
  if (["ended", "cancelled"].includes(me.s.status)) $("#golive").hidden = true;
  $("#golive").onclick = async () => {
    const b = $("#golive"), label = b.textContent; b.disabled = true; b.textContent = "جارٍ الاتصال…"; banner("");
    try {
      await getMic();
      const info = await liveToken(me.s.id), LK = await loadLiveKit(), E = LK.RoomEvent, room = new LK.Room();
      room.on(E.ParticipantConnected, count).on(E.ParticipantDisconnected, count)
        .on(E.Reconnecting, () => banner("انقطع الاتصال، تجري إعادته…", true)).on(E.Reconnected, () => banner(""))
        .on(E.ConnectionQualityChanged, (quality, p) => { if (p === room.localParticipant) banner(quality === LK.ConnectionQuality.Poor ? "اتصالك ضعيف، قد يتقطع البث" : ""); })
        .on(E.Disconnected, () => { if (me.gone || me.room !== room) return; me.room = null; liveUI(false); $("#golive").textContent = "استئناف البث"; if (me.s.status === "live") banner("انقطع البث. اضغط استئناف البث.", true); });
      await room.connect(info.url, info.token);
      if (me.gone) return room.disconnect();
      me.room = room; draw();
      st.video = canvas.captureStream(10).getVideoTracks()[0];
      await room.localParticipant.publishTrack(st.video.clone(), { source: LK.Track.Source.ScreenShare, simulcast: false, screenShareEncoding: { maxBitrate: 1500000, maxFramerate: 10 } });
      await room.localParticipant.publishTrack(st.mic.getAudioTracks()[0].clone(), { source: LK.Track.Source.Microphone });
      st.pubAudio = [...room.localParticipant.audioTrackPublications.values()][0];
      if (st.pubAudio && !st.mic.getAudioTracks()[0].enabled) await st.pubAudio.mute();
      await q(sb.from("sessions").update({ status: "live" }).eq("id", me.s.id));
      liveUI(true); onSession({ status: "live" }); count();
    } catch (e) { me.room?.disconnect(); me.room = null; banner(friendly(e), true); b.textContent = label; }
    b.disabled = false;
  };
  const mute = $("#micmute").onclick;
  $("#micmute").onclick = () => { mute(); const on = st.mic.getAudioTracks()[0].enabled; if (st.pubAudio) on ? st.pubAudio.unmute() : st.pubAudio.mute(); };

  /* التسجيل: يُقسَّم تلقائياً حتى يبقى كل جزء ضمن حد الرفع */
  const MIME = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find(m => window.MediaRecorder?.isTypeSupported(m));
  let stopped = Promise.resolve();
  function record() {
    const chunks = []; let size = 0;
    const rec = st.rec = new MediaRecorder(new MediaStream([st.video, st.mic.getAudioTracks()[0]]), { mimeType: MIME, videoBitsPerSecond: 300000, audioBitsPerSecond: 48000 });
    stopped = new Promise(done => { rec.onstop = () => { if (chunks.length) st.parts.push(new Blob(chunks, { type: MIME.split(";")[0] })); done(); }; });
    rec.ondataavailable = e => { if (!e.data.size) return; chunks.push(e.data); size += e.data.size; const i = $("#recinfo"); if (i) i.textContent = `● يُسجَّل، الجزء ${st.parts.length + 1}، ${(size / 1048576).toFixed(1)} م.ب`; if (size > 44 * 1048576 && rec.state === "recording") { rec.stop(); record(); } };
    rec.start(3000);
  }
  async function stopRecording() { if (st.rec?.state === "recording") st.rec.stop(); await stopped; $("#rec").textContent = "ابدأ التسجيل"; $("#recinfo").textContent = ""; }
  $("#rec").onclick = async () => {
    if (st.rec?.state === "recording") { await stopRecording(); return showSave(); }
    if (!MIME) return toast("متصفحك لا يدعم التسجيل", true);
    record(); $("#rec").textContent = "أوقف التسجيل";
    q(sb.from("messages").insert({ session_id: me.s.id, user_id: state.me.id, body: "تنبيه: يجري تسجيل هذه الحصة." })).catch(() => {});
  };
  $("#end").onclick = async () => {
    if (!confirm("إنهاء البث لجميع الطلاب؟")) return;
    $("#end").disabled = true;
    const room = me.room; me.room = null; /* قبل حذف الغرفة، حتى لا يُحسب الإغلاق انقطاعاً */
    try {
      await stopRecording();
      await liveToken(me.s.id, "end").catch(e => toast(e.message, true));
      await q(sb.from("sessions").update({ status: "ended" }).eq("id", me.s.id));
      room?.disconnect(); banner(""); liveUI(false); $("#golive").hidden = true; onSession({ status: "ended" }); showSave();
    } catch (e) { me.room = room; banner(friendly(e), true); }
    $("#end").disabled = false;
  };

  function showSave() {
    if (!st.parts.length) return;
    $("#after").innerHTML = `<div class="card"><h3>حفظ التسجيل (${st.parts.length} جزء)</h3><p class="small mut">لا يُنشر للطلاب إلا إذا اخترت ذلك.</p><div class="acts">${st.parts.map((p, i) => btn(`تنزيل الجزء ${i + 1}`, "recDownload", { i }, "sm")).join("")}</div><div class="acts">${btn("حفظ في الأكاديمية", "recSave", {}, "po")}</div></div>`;
  }
  const ext = () => MIME.startsWith("video/mp4") ? "mp4" : "webm";
  act.recDownload = el => { const a = document.createElement("a"); a.href = URL.createObjectURL(st.parts[el.dataset.i]); a.download = `lesson-${+el.dataset.i + 1}.${ext()}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
  act.recSave = async () => {
    const groups = await deptGroups(me.d);
    form("حفظ تسجيل الحصة", [{ name: "title", label: "العنوان", required: true, value: me.s.title }, { name: "description", label: "الوصف", type: "textarea" }, { name: "lesson", label: "الدرس المرتبط" }, gField(groups, me.s.group_ids), { name: "published", label: "نشره للطلاب الآن", type: "checkbox" }, { name: "allow_download", label: "السماح بالتنزيل", type: "checkbox" }], async v => {
      const total = st.parts.length;
      while (st.parts.length) {
        const n = (st.savedParts || 0) + 1, many = total > 1 || n > 1, file = new File([st.parts[0]], "rec." + ext(), { type: st.parts[0].type }), path = newPath(me.d.id, "content", file);
        await upload(path, file);
        await q(sb.from("content").insert({ ...v, title: v.title + (many ? ` (${n})` : ""), dept_id: me.d.id, kind: "recording", file_path: path, mime: file.type }));
        st.parts.shift(); st.savedParts = n;
      }
      $("#after").innerHTML = '<div class="note">حُفظ التسجيل. تجده في لوحة القسم، المذكرات والتسجيلات.</div>';
    });
  };

  /* تحذير قبل المغادرة أثناء البث أو قبل حفظ التسجيل */
  const busy = () => st.live || st.rec?.state === "recording" || st.parts.length;
  const leave = e => { if (busy()) { e.preventDefault(); e.returnValue = ""; } };
  const links = e => { if (e.target.closest("a[href^='#'],a[href='index.html']") && busy() && !confirm("سيتوقف البث ويضيع التسجيل غير المحفوظ. مغادرة؟")) { e.preventDefault(); e.stopPropagation(); } };
  addEventListener("beforeunload", leave); document.addEventListener("click", links, true);
  me.stops.push(() => { removeEventListener("beforeunload", leave); document.removeEventListener("click", links, true); });
  $("#mute").onclick = () => q(sb.from("sessions").update({ chat_muted: !me.s.chat_muted }).eq("id", me.s.id)).then(() => onSession({ chat_muted: !me.s.chat_muted })).catch(e => toast(friendly(e), true));
  $("#qopen").onclick = () => q(sb.from("sessions").update({ questions_open: !me.s.questions_open }).eq("id", me.s.id)).then(() => onSession({ questions_open: !me.s.questions_open })).catch(e => toast(friendly(e), true));
  draw();
}
