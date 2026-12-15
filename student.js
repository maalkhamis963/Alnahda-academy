"use strict";
const KIND = { note: "مذكرة", video: "فيديو", audio: "تسجيل صوتي", recording: "تسجيل حصة" };
const STATUS = { scheduled: ["مجدولة", ""], live: ["مباشر الآن", "live"], ended: ["انتهت", ""], cancelled: ["أُلغيت", "warn"] };
const by = (k, desc) => (a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (desc ? -1 : 1);
const table = name => sb.from(name).select("*");
const tag = (t, c = "") => `<span class="tag ${c}">${esc(t)}</span>`;

views.setup = () => `<div class="hero"><h1>أكاديمية معهد النهضة</h1><p>منصة المذكرات والاختبارات والحصص المباشرة لطلاب المعهد.</p></div>
<div class="note"><b>لم تُفعَّل حسابات الأكاديمية بعد.</b><p>تسجيل الدخول والمواد والبث تعمل بعد ربط الموقع بقاعدة البيانات (ملف config.js، والخطوات في دليل التشغيل).</p></div>
<h2>أقسام الأكاديمية</h2><div class="grid">${[["اللغة العربية", "الأستاذ علي الصاغر"], ["اللغة الإنجليزية", "الأستاذ محمد نور الخميس"]].map(([s, t]) => `<div class="card dept"><div class="who">${AVATAR}<div><h3>${s}</h3><p>${t}</p></div></div></div>`).join("")}</div>`;

const deptCard = d => `<div class="card dept"><div class="who">${avatar(d)}<div><h3>${esc(d.subject)}</h3><p>${esc(d.teacher_name)}</p></div></div><p class="mut" dir="auto">${esc(d.description)}</p><div class="acts"><a class="btn po" href="#/d/${esc(d.slug)}">دخول إلى القسم</a></div></div>`;
const where = id => esc(deptById(id)?.subject || "");

function sessionCard(s) {
  const [label, cls] = STATUS[s.status];
  return `<div class="card"><div class="acts">${tag(label, cls)}<span class="small mut">${where(s.dept_id)}</span></div><h3 dir="auto">${esc(s.title)}</h3><p class="small">${fmt(s.starts_at)}، لمدة ${s.duration_min} دقيقة</p>${s.instructions ? `<p class="small mut" dir="auto">${esc(s.instructions)}</p>` : ""}
  <div class="acts">${s.status === "live" || s.status === "scheduled" ? `<a class="btn ${s.status === "live" ? "po" : ""} sm" href="#/live/${s.id}">${s.status === "live" ? "ادخل الحصة" : "قاعة الانتظار"}</a>` : ""}${s.external_url && ["live", "scheduled"].includes(s.status) ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(s.external_url)}">الرابط الاحتياطي</a>` : ""}${s.content_id ? btn("مذكرة الحصة", "openContent", { id: s.content_id }, "sm") : ""}</div></div>`;
}
function contentCard(c) {
  const data = { path: c.file_path, mime: c.mime, title: c.title, dl: c.allow_download ? 1 : 0 };
  return `<div class="card" data-find="${esc([c.title, c.description, c.category, c.unit, c.lesson].join(" ").toLowerCase())}" data-cat="${esc(c.category)}"><div class="acts">${tag(KIND[c.kind])}${c.category ? tag(c.category) : ""}${c.published ? "" : tag("غير منشور", "warn")}</div><h3 dir="auto">${esc(c.title)}</h3><p class="small mut" dir="auto">${esc([c.unit, c.lesson].filter(Boolean).join("، "))}</p><p class="small" dir="auto">${esc(c.description)}</p><p class="small mut">${fmt(c.created_at)}</p>
  <div class="acts">${btn(c.kind === "note" ? "عرض" : "تشغيل", "view", data, "sm po")}${c.allow_download ? btn("تنزيل", "download", data, "sm") : ""}</div></div>`;
}
act.openContent = async el => {
  const c = await q(table("content").eq("id", el.dataset.id).maybeSingle());
  if (!c) return toast("المذكرة غير متاحة لمجموعتك", true);
  await viewFile(c.file_path, c.mime, c.title, c.allow_download);
};
const announcementCard = a => `<div class="card"><p class="small mut">${a.dept_id ? where(a.dept_id) : "إدارة المعهد"}، ${fmt(a.created_at)}</p><h3 dir="auto">${esc(a.title)}</h3><p dir="auto">${esc(a.body)}</p></div>`;
function quizCard(z, attempts = []) {
  const mine = attempts.filter(a => a.quiz_id === z.id), open = mine.find(a => a.status === "open"), done = mine.filter(a => a.status !== "open"), now = Date.now();
  const state_ = z.opens_at && now < new Date(z.opens_at) ? "لم يبدأ" : z.closes_at && now > new Date(z.closes_at) ? "انتهى" : done.length >= z.max_attempts && !open ? "استنفدت المحاولات" : "";
  return `<div class="card"><div class="acts"><span class="small mut">${where(z.dept_id)}</span>${z.published ? "" : tag("غير منشور", "warn")}</div><h3 dir="auto">${esc(z.title)}</h3><p class="small" dir="auto">${esc(z.description)}</p><p class="small mut">${z.duration_min} دقيقة، ${z.max_attempts} محاولة، النجاح من ${z.pass_score}%${z.closes_at ? "، ينتهي " + fmt(z.closes_at) : ""}</p>
  ${done.map(a => `<p class="small"><a href="#/review/${a.id}">النتيجة: ${a.score} من ${a.max_score}</a> ${a.status === "submitted" ? tag("بانتظار التصحيح", "warn") : a.score / a.max_score * 100 >= z.pass_score ? tag("ناجح", "good") : tag("لم ينجح")}</p>`).join("")}
  <div class="acts">${state_ && !open ? tag(state_) : `<a class="btn po sm" href="#/quiz/${z.id}">${open ? "أكمل المحاولة" : "ابدأ الاختبار"}</a>`}</div></div>`;
}
function homeworkCard(a, subs = []) {
  const s = subs.find(x => x.assignment_id === a.id), late = Date.now() > new Date(a.due_at);
  return `<div class="card"><div class="acts"><span class="small mut">${where(a.dept_id)}</span>${s?.graded_at ? tag("مصحَّح", "good") : s ? tag("تم التسليم") : tag(late ? "تأخر التسليم" : "لم يُسلَّم", "warn")}</div><h3 dir="auto">${esc(a.title)}</h3><p dir="auto">${esc(a.body)}</p><p class="small mut">${a.lesson ? esc(a.lesson) + "، " : ""}التسليم: ${fmt(a.due_at)}</p>
  ${s?.graded_at ? `<p><b>الدرجة: ${s.score} من ${a.max_score}</b></p><p class="small" dir="auto">${esc(s.feedback)}</p>` : ""}
  <div class="acts">${s?.graded_at ? "" : btn(s ? "تعديل الإجابة" : "إرسال الإجابة", "submitHw", { id: a.id, dept: a.dept_id }, "po sm")}${s?.file_path ? btn("ملفي", "view", { path: s.file_path, mime: s.file_path.endsWith(".pdf") ? "application/pdf" : "image/*", title: "ملف الإجابة", dl: 1 }, "sm") : ""}</div></div>`;
}
act.submitHw = async el => {
  const old = await q(table("submissions").eq("assignment_id", el.dataset.id).eq("student_id", state.me.id).maybeSingle());
  form("إجابة الواجب", [{ name: "body", label: "نص الإجابة", type: "textarea", rows: 6, value: old?.body }, { name: "file", label: "ملف (PDF أو صورة، اختياري)", type: "file", accept: "application/pdf,image/*" }], async v => {
    let path = null;
    if (v.file) { if (!/^(application\/pdf|image\/)/.test(v.file.type)) throw new Error("المسموح PDF أو صورة"); path = newPath(el.dataset.dept, "submissions/" + state.me.id, v.file); await upload(path, v.file); }
    await q(sb.rpc("submit_assignment", { p_assignment: el.dataset.id, p_body: v.body, p_file: path }));
  }, "إرسال");
};

/* تذكيرات تُحسب عند فتح الموقع */
function reminders(sessions, assignments, subs) {
  const now = Date.now(), soon = (d, h) => new Date(d) - now > 0 && new Date(d) - now < h * 3600e3;
  return [...sessions.filter(s => s.status === "live").map(s => `<a href="#/live/${s.id}">بث مباشر الآن: ${esc(s.title)}</a>`),
    ...sessions.filter(s => s.status === "scheduled" && soon(s.starts_at, 24)).map(s => `<a href="#/live/${s.id}">حصة قريبة: ${esc(s.title)}، ${fmt(s.starts_at)}</a>`),
    ...assignments.filter(a => soon(a.due_at, 48) && !subs.some(s => s.assignment_id === a.id)).map(a => `يقترب تسليم الواجب: ${esc(a.title)}، ${fmt(a.due_at)}`)]
    .map(x => `<div class="note">${x}</div>`).join("");
}

views.home = async () => {
  const ann = (await q(table("announcements").order("created_at", { ascending: false }).limit(6)));
  let extra = "";
  if (state.me) {
    const [sessions, notes, quizzes, attempts] = await Promise.all([q(table("sessions").in("status", ["scheduled", "live"]).order("starts_at").limit(6)), q(table("content").eq("published", true).order("created_at", { ascending: false }).limit(6)), q(table("quizzes").eq("published", true).order("created_at", { ascending: false }).limit(6)), q(table("attempts").eq("student_id", state.me.id))]);
    extra = `<h2>الحصص المباشرة القادمة</h2>${grid(sessions, sessionCard, "لا توجد حصص قادمة لمجموعاتك.")}<h2>أحدث المذكرات والملخصات</h2>${grid(notes, contentCard, "لم يُنشر شيء لمجموعاتك بعد.")}<h2>أحدث الاختبارات</h2>${grid(quizzes, z => quizCard(z, attempts), "لا توجد اختبارات بعد.")}`;
  }
  return `<div class="hero"><h1>أكاديمية معهد النهضة</h1><p>لكل أستاذ قسمه: مذكرات وملخصات، واختبارات، وحصص مباشرة تحضرها من داخل الموقع.</p><div class="acts">${state.me ? '<a class="btn po" href="#/me">لوحة الطالب</a>' : '<a class="btn po" href="#/login">دخول أو إنشاء حساب</a>'}</div></div>
  <h2>المواد والأساتذة</h2>${grid(state.depts.filter(d => d.is_published), deptCard, "لا توجد أقسام بعد.")}${extra}<h2>الإعلانات والتنبيهات</h2>${grid(ann, announcementCard, "لا توجد إعلانات حالياً.")}`;
};

views.login = async () => ({
  html: state.me ? `<div class="note">أنت مسجّل الدخول. <a href="#/me">إلى لوحتي</a></div>` : `<div class="card" style="max-width:440px;margin:auto"><h2 style="margin:0" id="lh">تسجيل الدخول</h2>
  <form id="auth" novalidate><div id="nm" hidden><label for="an">الاسم الكامل</label><input id="an" autocomplete="name"></div><label for="ae">البريد الإلكتروني</label><input id="ae" type="email" dir="ltr" autocomplete="email"><label for="ap">كلمة المرور</label><input id="ap" type="password" dir="ltr" autocomplete="current-password">
  <p class="err-text" role="alert"></p><div class="acts"><button class="btn po" id="go">دخول</button><button type="button" class="btn" id="sw">إنشاء حساب جديد</button></div></form></div>`,
  mount() {
    let signup = false;
    if (!$("#auth")) return;
    $("#sw").onclick = () => { signup = !signup; $("#nm").hidden = !signup; $("#lh").textContent = signup ? "حساب جديد" : "تسجيل الدخول"; $("#go").textContent = signup ? "إنشاء الحساب" : "دخول"; $("#sw").textContent = signup ? "لدي حساب" : "إنشاء حساب جديد"; };
    $("#auth").onsubmit = async e => {
      e.preventDefault();
      const email = $("#ae").value.trim(), password = $("#ap").value, name = $("#an").value.trim(), err = $(".err-text");
      err.textContent = !/^\S+@\S+\.\S+$/.test(email) ? "اكتب بريداً صحيحاً" : password.length < 8 ? "كلمة المرور 8 أحرف على الأقل" : signup && name.length < 3 ? "اكتب اسمك الكامل" : "";
      if (err.textContent) return;
      $("#go").disabled = true;
      try {
        const data = await q(signup ? sb.auth.signUp({ email, password, options: { data: { full_name: name } } }) : sb.auth.signInWithPassword({ email, password }));
        if (!data.session) err.textContent = "تم إنشاء الحساب. تحقق من بريدك لتفعيله ثم سجّل الدخول.";
        else location.hash = "#/me";
      } catch (x) { err.textContent = friendly(x); }
      $("#go").disabled = false;
    };
  }
});

const DTABS = { notes: "المذكرات والملخصات", lectures: "الشروحات المسجلة", quizzes: "مركز الاختبارات", schedule: "جدول الحصص", homework: "الواجبات", news: "الإعلانات" };
views.d = async (slug, tab = "notes") => {
  const d = deptBySlug(slug); if (!d) return empty("القسم غير موجود.");
  const head = `<div class="card dept"><div class="who">${avatar(d)}<div><h1>${esc(d.subject)}</h1><p>${esc(d.teacher_name)}</p></div></div><p class="mut" dir="auto">${esc(d.description)}</p>${can(d) ? `<div class="acts"><a class="btn po" href="#/teach/${esc(d.slug)}">إدارة القسم</a></div>` : ""}</div>`;
  if (!state.me) return head + `<div class="note">المواد والبث لطلاب القسم فقط. <a href="#/login">سجّل الدخول</a> للمتابعة.</div>`;
  const groups = (await q(table("groups").eq("dept_id", d.id))), mem = await q(table("memberships").eq("student_id", state.me.id));
  const mine = mem.filter(m => groups.some(g => g.id === m.group_id)), active = mine.some(m => m.status === "active");
  if (!active && !can(d)) return head + (mine.length ? `<div class="note">طلب انضمامك بانتظار موافقة الأستاذ.</div>` : `<div class="note"><b>انضم إلى مجموعتك.</b><p>اطلب رمز المجموعة من الأستاذ.</p>${btn("إدخال رمز المجموعة", "join", {}, "po")}</div>`);
  const tabs = `<nav class="tabs">${Object.entries(DTABS).map(([k, v]) => `<a class="${k === tab ? "on" : ""}" href="#/d/${esc(slug)}/${k}">${v}</a>`).join("")}</nav>`;
  const rows = (t, col = "created_at", desc = true) => q(table(t).eq("dept_id", d.id).order(col, { ascending: !desc }));
  let body = "";
  if (tab === "notes" || tab === "lectures") {
    const items = (await rows("content")).filter(c => (c.kind === "note") === (tab === "notes")).sort(by("sort"));
    const cats = [...new Set([...d.categories, ...items.map(c => c.category)].filter(Boolean))];
    body = `<div class="row acts"><input id="find" type="search" placeholder="ابحث بالعنوان أو الدرس أو الوحدة" aria-label="بحث" style="flex:1 1 220px"><select id="cat" aria-label="التصنيف" style="width:auto"><option value="">كل التصنيفات</option>${cats.map(c => `<option>${esc(c)}</option>`).join("")}</select></div><br>${grid(items, contentCard, "لا يوجد محتوى بعد.")}`;
  } else if (tab === "quizzes") {
    const [z, a] = await Promise.all([rows("quizzes"), q(table("attempts").eq("student_id", state.me.id))]);
    body = grid(z, x => quizCard(x, a), "لا توجد اختبارات بعد.");
  } else if (tab === "schedule") {
    const s = await rows("sessions", "starts_at", false), next = s.filter(x => x.status === "scheduled" || x.status === "live");
    body = `<h3>القادمة</h3>${grid(next, sessionCard, "لا توجد حصص قادمة.")}<h2>السابقة</h2>${grid(s.filter(x => !next.includes(x)).reverse(), sessionCard, "لا توجد حصص سابقة.")}`;
  } else if (tab === "homework") {
    const [a, s] = await Promise.all([rows("assignments", "due_at"), q(table("submissions").eq("student_id", state.me.id))]);
    body = grid(a, x => homeworkCard(x, s), "لا توجد واجبات.");
  } else body = grid(await rows("announcements"), announcementCard, "لا توجد إعلانات.");
  return { html: head + tabs + body, mount() {
    const f = $("#find"), c = $("#cat"); if (!f) return;
    f.oninput = c.onchange = () => $$("[data-find]").forEach(x => x.hidden = !(x.dataset.find.includes(f.value.trim().toLowerCase()) && (!c.value || x.dataset.cat === c.value)));
  } };
};
act.join = () => form("الانضمام إلى مجموعة", [{ name: "code", label: "رمز المجموعة", required: true }], async v => { const n = await q(sb.rpc("join_group", { p_code: v.code })); toast("أُرسل طلبك إلى: " + n); }, "إرسال الطلب");

views.me = async () => {
  const [groups, mem, sessions, notes, quizzes, attempts, hw, subs, ann] = await Promise.all([q(table("groups")), q(table("memberships").eq("student_id", state.me.id)), q(table("sessions").in("status", ["scheduled", "live"]).order("starts_at")), q(table("content").eq("published", true).order("created_at", { ascending: false }).limit(6)), q(table("quizzes").eq("published", true)), q(table("attempts").eq("student_id", state.me.id).order("started_at", { ascending: false })), q(table("assignments").eq("published", true).order("due_at")), q(table("submissions").eq("student_id", state.me.id)), q(table("announcements").order("created_at", { ascending: false }).limit(6))]);
  const mine = mem.map(m => ({ ...m, g: groups.find(g => g.id === m.group_id) })).filter(m => m.g);
  const done = a => attempts.some(x => x.quiz_id === a.id && x.status !== "open");
  const total = quizzes.length + hw.length, finished = quizzes.filter(done).length + hw.filter(a => subs.some(s => s.assignment_id === a.id)).length;
  const results = attempts.filter(a => a.status !== "open");
  return `<h1>أهلاً ${esc(state.me.full_name)}</h1><div class="acts">${btn("الانضمام إلى مجموعة", "join", {}, "po")}<a class="btn" href="#/mistakes">راجع أخطاءك</a></div>
  ${reminders(sessions, hw, subs)}<div class="stats"><div class="stat"><b>${total ? Math.round(finished / total * 100) : 0}%</b>نسبة الإنجاز</div><div class="stat"><b>${quizzes.filter(z => !done(z)).length}</b>اختبارات مطلوبة</div><div class="stat"><b>${hw.filter(a => !subs.some(s => s.assignment_id === a.id)).length}</b>واجبات لم تُسلَّم</div></div>
  <h2>موادي ومجموعاتي</h2>${grid(mine, m => { const d = deptById(m.g.dept_id); return `<div class="card dept"><h3>${esc(d?.subject)}</h3><p>${esc(d?.teacher_name)}</p><p class="small">المجموعة: ${esc(m.g.name)} ${m.status === "pending" ? tag("بانتظار الموافقة", "warn") : ""}</p><div class="acts"><a class="btn sm" href="#/d/${esc(d?.slug)}">دخول</a></div></div>`; }, "لم تنضم إلى أي مجموعة بعد.")}
  <h2>الحصص القادمة</h2>${grid(sessions.slice(0, 6), sessionCard, "لا توجد حصص قادمة.")}
  <h2>الاختبارات المطلوبة</h2>${grid(quizzes.filter(z => !done(z)), z => quizCard(z, attempts), "لا اختبارات مطلوبة.")}
  <h2>الواجبات</h2>${grid(hw, a => homeworkCard(a, subs), "لا واجبات.")}
  <h2>نتائجي السابقة</h2>${results.length ? `<div class="scroll"><table><tr><th>الاختبار</th><th>الدرجة</th><th>التاريخ</th><th></th></tr>${results.map(a => `<tr><td dir="auto">${esc(quizzes.find(z => z.id === a.quiz_id)?.title || "اختبار")}</td><td>${a.score} من ${a.max_score}</td><td>${fmt(a.submitted_at)}</td><td><a href="#/review/${a.id}">مراجعة</a></td></tr>`).join("")}</table></div>` : empty("لا نتائج بعد.")}
  <h2>أحدث المذكرات</h2>${grid(notes, contentCard, "لا مذكرات بعد.")}<h2>الإعلانات المهمة</h2>${grid(ann, announcementCard, "لا إعلانات.")}`;
};

views.notifications = async () => {
  const n = await q(table("notifications").order("created_at", { ascending: false }).limit(50));
  return { html: `<h1>الإشعارات</h1>${n.length ? n.map(x => `<div class="note">${x.read_at ? "" : tag("جديد", "warn")} <a href="${esc(x.link.startsWith("#/") ? x.link : "#/me")}">${esc(x.title)}</a><div class="small mut">${fmt(x.created_at)}</div></div>`).join("") : empty("لا إشعارات.")}`,
    async mount() { if (n.some(x => !x.read_at)) { await q(sb.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null)); drawBadge(); } } };
};

/* حل الاختبار */
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const QTYPE = { mcq: "اختيار من متعدد", tf: "صح أو خطأ", fill: "ملء الفراغ", write: "كتابة الإجابة", correct: "تصحيح الخطأ", transform: "تحويل الجملة", translate: "ترجمة" };
views.quiz = async id => {
  const z = await q(table("quizzes").eq("id", id).maybeSingle()); if (!z) return empty("الاختبار غير متاح لك.");
  const open = await q(table("attempts").eq("quiz_id", id).eq("student_id", state.me.id).eq("status", "open").maybeSingle());
  if (!open) return { html: `<div class="card"><h1 dir="auto">${esc(z.title)}</h1><p dir="auto">${esc(z.description)}</p><p>المدة ${z.duration_min} دقيقة، ويبدأ العدّ عند الضغط على ابدأ.</p><div class="acts">${btn("ابدأ الآن", "startQuiz", { id }, "po")}</div></div>` };
  let qs = await q(table("questions").eq("quiz_id", id).order("sort"));
  if (z.shuffle) qs = shuffle(qs);
  const saved = stored("attempt-" + open.id) || {};
  const input = x => ["mcq", "tf"].includes(x.type) ? (z.shuffle && x.type === "mcq" ? shuffle(x.options) : x.options).map(o => `<label class="check" dir="auto"><input type="radio" name="${x.id}" value="${esc(o)}" ${saved[x.id] === o ? "checked" : ""}>${esc(o)}</label>`).join("")
    : `<textarea name="${x.id}" rows="${x.type === "fill" ? 1 : 3}" dir="auto" aria-label="إجابتك">${esc(saved[x.id])}</textarea>`;
  return { html: `<h1 dir="auto">${esc(z.title)}</h1><div class="timer" id="left"></div><form id="exam">${qs.map((x, i) => `<div class="q"><p class="small mut">سؤال ${i + 1}، ${QTYPE[x.type]}، ${x.points} درجة</p><h3 dir="auto">${esc(x.prompt)}</h3>${input(x)}</div>`).join("")}<button class="btn po">سلّم الاختبار</button></form>`,
    mount() {
      const f = $("#exam"), collect = () => Object.fromEntries(qs.map(x => [x.id, new FormData(f).get(x.id) || ""]));
      let sending = false;
      const send = async () => {
        if (sending) return; sending = true;
        try { await q(sb.rpc("submit_attempt", { p_attempt: open.id, p_answers: collect() })); stored("attempt-" + open.id, null); clearInterval(timer); location.hash = "#/review/" + open.id; }
        catch (e) { sending = false; toast(friendly(e) + "، إجاباتك محفوظة على جهازك", true); }
      };
      const end = Math.min(new Date(open.started_at).getTime() + z.duration_min * 60000, z.closes_at ? new Date(z.closes_at).getTime() : Infinity);
      let autoSent = false;
      const tick = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); $("#left").textContent = `الوقت المتبقي ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (!s && !autoSent) { autoSent = true; toast("انتهى الوقت، يجري التسليم"); send(); } };
      const timer = setInterval(tick, 1000); tick();
      f.oninput = () => stored("attempt-" + open.id, collect());
      f.onsubmit = e => { e.preventDefault(); const miss = Object.values(collect()).filter(v => !v.trim()).length; if (!miss || confirm(`بقي ${miss} سؤال دون إجابة. تسليم؟`)) send(); };
      return () => clearInterval(timer);
    } };
};
act.startQuiz = async el => { await q(sb.rpc("start_attempt", { p_quiz: el.dataset.id })); await render(); };

views.review = async id => {
  const [a, items] = await Promise.all([q(table("attempts").eq("id", id).maybeSingle()), q(sb.rpc("get_review", { p_attempt: id }))]);
  if (!a) return empty("المحاولة غير موجودة.");
  const z = await q(table("quizzes").eq("id", a.quiz_id).maybeSingle()), d = deptById(z.dept_id), grader = can(d, "grade");
  const mins = Math.max(1, Math.round((new Date(a.submitted_at) - new Date(a.started_at)) / 60000));
  return `<h1 dir="auto">${esc(z.title)}</h1><div class="stats"><div class="stat"><b>${a.score} / ${a.max_score}</b>${a.status === "graded" ? "الدرجة النهائية" : "درجة أولية، بانتظار تصحيح الأستاذ"}</div><div class="stat"><b>${mins}</b>دقيقة استغرقت</div></div>
  ${a.late ? '<div class="note">سُلّم بعد انتهاء الوقت.</div>' : ""}${a.feedback ? `<div class="note" dir="auto"><b>ملاحظات الأستاذ:</b> ${esc(a.feedback)}</div>` : ""}
  ${grader ? `<div class="acts">${btn("ملاحظة عامة", "feedback", { id, v: a.feedback }, "sm")}<a class="btn sm" href="#/teach/${esc(d.slug)}/results/${z.id}">كل النتائج</a></div>` : ""}<br>
  ${items.map((x, i) => `<div class="q ${x.is_correct === true ? "ok" : x.is_correct === false ? "no" : ""}"><p class="small mut">سؤال ${i + 1}، ${x.awarded ?? "؟"} من ${x.points}</p><h3 dir="auto">${esc(x.prompt)}</h3><p dir="auto">الإجابة: ${esc(x.response || "دون إجابة")}</p>${x.answers?.length ? `<p dir="auto">الإجابة الصحيحة: ${esc(x.answers.join(" أو "))}</p>` : ""}${x.explanation ? `<p class="small mut" dir="auto">${esc(x.explanation)}</p>` : ""}${x.comment ? `<p class="small" dir="auto"><b>تعليق الأستاذ:</b> ${esc(x.comment)}</p>` : ""}${grader ? btn("صحّح", "grade", { a: id, q: x.question_id, max: x.points, v: x.awarded ?? "", c: x.comment }, "sm") : ""}</div>`).join("")}`;
};
views.mistakes = async () => {
  const m = await q(sb.rpc("my_mistakes"));
  return `<h1>سجل أخطائي</h1><p class="mut">الأسئلة التي أخطأت فيها، راجعها قبل الامتحان.</p><br>${m.length ? m.map(x => `<div class="q no"><p class="small mut" dir="auto">${esc(x.quiz_title)}</p><h3 dir="auto">${esc(x.prompt)}</h3><p dir="auto">إجابتك: ${esc(x.response || "دون إجابة")}</p><details><summary>أظهر الإجابة الصحيحة</summary><p dir="auto">${esc((x.answers || []).join(" أو "))}</p><p class="small mut" dir="auto">${esc(x.explanation)} ${esc(x.comment)}</p></details></div>`).join("") : empty("لا أخطاء مسجلة.")}`;
};
