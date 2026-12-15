"use strict";
/* لوحة الأستاذ: قسم واحد وصفحات منفصلة، وكلها تعتمد على البيانات لا على أسماء الأساتذة */
const TTABS = [["", "نظرة عامة"], ["groups", "المجموعات والطلاب", "owner"], ["content", "المذكرات والتسجيلات", "content"], ["quizzes", "الاختبارات", "content"], ["results", "النتائج", "grade"], ["sessions", "الحصص والبث", "live"], ["attendance", "الحضور"], ["homework", "الواجبات"], ["questions", "الأسئلة", "chat"], ["announcements", "الإعلانات", "content"], ["settings", "إعدادات القسم", "owner"]];
const allowed = (d, p) => !p || (p === "owner" ? isOwner(d) : can(d, p));
let cache = {};
const ofDept = (t, d, col = "created_at", asc = false) => q(table(t).eq("dept_id", d.id).order(col, { ascending: asc }));
const deptGroups = d => ofDept("groups", d, "name", true);
async function people(ids) { ids = [...new Set(ids)]; return ids.length ? q(table("profiles").in("id", ids)) : []; }
const nameOf = (list, id) => esc(list.find(p => p.id === id)?.full_name || "—");
const members = async groups => groups.length ? q(table("memberships").in("group_id", groups.map(g => g.id))) : [];
const groupNames = (ids, groups) => ids.length ? ids.map(i => esc(groups.find(g => g.id === i)?.name || "محذوفة")).join("، ") : "كل الطلاب";
const tbl = (head, rows, none) => rows.length ? `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${rows.join("")}</table></div>` : empty(none);
const del = (t, id, msg = "حذف نهائياً؟") => confirmDo(msg, () => q(sb.from(t).delete().eq("id", id)));
const save = (t, row, values) => q(row ? sb.from(t).update(values).eq("id", row.id) : sb.from(t).insert(values));
const gField = (groups, v) => ({ name: "group_ids", label: "المجموعات المستهدفة", type: "groups", options: groups, value: v });

views.teach = async (slug, tab = "", arg) => {
  if (!slug) return `<h1>لوحة الأستاذ</h1>${grid(staffDepts(), d => `<div class="card dept"><h3>${esc(d.subject)}</h3><p>${esc(d.teacher_name)}</p><div class="acts"><a class="btn po" href="#/teach/${esc(d.slug)}">فتح لوحة القسم</a></div></div>`, "لست مكلفاً بأي قسم.")}`;
  const d = deptBySlug(slug); if (!d || !can(d)) return empty("هذه اللوحة لأستاذ القسم ومن يخوّلهم فقط.");
  if (tab === "quiz") tab = "quizzes", cache.quiz = arg; else cache.quiz = null;
  const meta = TTABS.find(t => t[0] === tab); if (!meta || !allowed(d, meta[2])) return empty("ليست لديك صلاحية لهذه الصفحة.");
  cache = { ...cache, d };
  const nav = `<nav class="tabs">${TTABS.filter(t => allowed(d, t[2])).map(([k, v]) => `<a class="${k === tab ? "on" : ""}" href="#/teach/${esc(slug)}${k ? "/" + k : ""}">${v}</a>`).join("")}</nav>`;
  const body = tab === "quizzes" && cache.quiz ? await T.quiz(d, cache.quiz) : await T[tab || "overview"](d, arg);
  return `<h1>${esc(d.subject)}</h1><p class="mut">${esc(d.teacher_name)}</p>${nav}${body}`;
};

const T = {};
T.overview = async d => {
  const groups = await deptGroups(d), mem = await members(groups);
  const [content, quizzes, sessions] = await Promise.all([ofDept("content", d), ofDept("quizzes", d), ofDept("sessions", d, "starts_at", true)]);
  const stat = (n, t) => `<div class="stat"><b>${n}</b>${t}</div>`;
  return `<div class="stats">${stat(new Set(mem.filter(m => m.status === "active").map(m => m.student_id)).size, "طالب")}${stat(groups.length, "مجموعة")}${stat(mem.filter(m => m.status === "pending").length, "طلب انضمام")}${stat(content.length, "ملف منشور ومحفوظ")}${stat(quizzes.length, "اختبار")}</div>
  <h2>الحصص القادمة</h2>${grid(sessions.filter(s => ["scheduled", "live"].includes(s.status)).slice(0, 4), sessionCard, "لا حصص مجدولة.")}`;
};

T.groups = async d => {
  const groups = await deptGroups(d), mem = await members(groups), names = await people(mem.map(m => m.student_id));
  const codes = groups.length ? await q(table("group_codes").in("group_id", groups.map(g => g.id))) : [];
  cache.groups = groups;
  return `<div class="acts">${btn("مجموعة جديدة", "groupEdit", {}, "po")}</div>${groups.map(g => `<h2>${esc(g.name)}</h2><p class="small">رمز الانضمام: <b dir="ltr">${esc(codes.find(c => c.group_id === g.id)?.code)}</b></p><div class="acts">${btn("إضافة طالب", "memberAdd", { g: g.id }, "sm po")}${btn("تعديل الاسم", "groupEdit", { id: g.id }, "sm")}${btn("رمز جديد", "codeNew", { g: g.id }, "sm")}${btn("حذف المجموعة", "groupDel", { id: g.id }, "sm red")}</div>
  ${tbl(["الطالب", "البريد", "الحالة", ""], mem.filter(m => m.group_id === g.id).map(m => `<tr><td>${nameOf(names, m.student_id)}</td><td dir="ltr">${esc(names.find(p => p.id === m.student_id)?.email)}</td><td>${m.status === "active" ? tag("منضم", "good") : tag("طلب انضمام", "warn")}</td><td><div class="acts">${m.status === "pending" ? btn("قبول", "memberOk", { g: g.id, s: m.student_id }, "sm po") : ""}${groups.length > 1 ? btn("نقل", "memberMove", { g: g.id, s: m.student_id }, "sm") : ""}${btn("إزالة", "memberDel", { g: g.id, s: m.student_id }, "sm red")}</div></td></tr>`), "لا طلاب في هذه المجموعة.")}`).join("") || empty("أنشئ أول مجموعة.")}`;
};
act.groupEdit = el => { const g = cache.groups.find(x => x.id === el.dataset.id), d = cache.d; form(g ? "تعديل المجموعة" : "مجموعة جديدة", [{ name: "name", label: "اسم المجموعة", required: true, value: g?.name }], v => save("groups", g, g ? v : { ...v, dept_id: d.id })); };
act.groupDel = el => del("groups", el.dataset.id, "حذف المجموعة وإخراج طلابها منها؟");
act.memberAdd = el => form("إضافة طالب", [{ name: "email", label: "بريد حساب الطالب", type: "email", required: true }], v => q(sb.rpc("add_member_by_email", { p_group: el.dataset.g, p_email: v.email })), "إضافة");
const mm = (op, el) => op.eq("group_id", el.dataset.g).eq("student_id", el.dataset.s);
act.memberOk = async el => { await q(mm(sb.from("memberships").update({ status: "active" }), el)); await render(); };
act.memberDel = el => confirmDo("إزالة الطالب من المجموعة؟", () => q(mm(sb.from("memberships").delete(), el)));
act.memberMove = el => form("نقل الطالب", [{ name: "to", label: "إلى المجموعة", type: "select", options: cache.groups.filter(g => g.id !== el.dataset.g).map(g => [g.id, g.name]) }], v => q(mm(sb.from("memberships").update({ group_id: v.to }), el)), "نقل");
act.codeNew = el => confirmDo("إلغاء الرمز القديم وإنشاء رمز جديد؟", () => q(sb.from("group_codes").update({ code: [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase() }).eq("group_id", el.dataset.g)));

T.content = async d => {
  const [items, groups] = await Promise.all([ofDept("content", d, "sort", true), deptGroups(d)]);
  cache.content = items; cache.groups = groups;
  return `<div class="acts">${btn("رفع ملف جديد", "contentEdit", {}, "po")}</div><p class="small mut">مذكرات PDF وصور ومستندات، وفيديو وصوت. الحد 50 ميغابايت للملف.</p><br>${tbl(["العنوان", "النوع والتصنيف", "لمن", "الحالة", "ترتيب", ""], items.map(c => `<tr><td dir="auto">${esc(c.title)}</td><td>${KIND[c.kind]} ${esc(c.category)}</td><td>${groupNames(c.group_ids, groups)}</td><td>${c.published ? tag("منشور", "good") : tag("خاص", "warn")}</td><td>${c.sort}</td><td><div class="acts">${btn("عرض", "view", { path: c.file_path, mime: c.mime, title: c.title, dl: 1 }, "sm")}${btn("تعديل", "contentEdit", { id: c.id }, "sm")}${btn("حذف", "contentDel", { id: c.id }, "sm red")}</div></td></tr>`), "لم ترفع شيئاً بعد.")}`;
};
act.contentEdit = el => {
  const d = cache.d, c = cache.content.find(x => x.id === el.dataset.id);
  form(c ? "تعديل" : "رفع ملف جديد", [
    ...(c ? [] : [{ name: "file", label: "الملف", type: "file", required: true, accept: "application/pdf,image/*,video/*,audio/*,.doc,.docx,.ppt,.pptx,.txt" }]),
    { name: "title", label: "العنوان", required: true, value: c?.title }, { name: "description", label: "الوصف", type: "textarea", value: c?.description },
    { name: "category", label: "التصنيف (اختر أو اكتب)", list: d.categories, value: c?.category }, { name: "unit", label: "الوحدة", value: c?.unit }, { name: "lesson", label: "الدرس أو الموضوع", value: c?.lesson },
    gField(cache.groups, c?.group_ids), { name: "sort", label: "الترتيب (الأصغر أولاً)", type: "number", value: c?.sort ?? 0 },
    { name: "allow_download", label: "السماح للطلاب بالتنزيل", type: "checkbox", value: c?.allow_download }, { name: "published", label: "منشور للطلاب", type: "checkbox", value: c ? c.published : true }],
    async v => {
      const { file, ...row } = v;
      if (c) return save("content", c, row);
      const path = newPath(d.id, "content", file), mime = file.type || "application/octet-stream";
      const kind = mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "note";
      await upload(path, file);
      try { await save("content", null, { ...row, dept_id: d.id, file_path: path, mime, kind }); }
      catch (e) { await sb.storage.from("academy").remove([path]); throw e; }
    });
};
act.contentDel = el => { const c = cache.content.find(x => x.id === el.dataset.id); return confirmDo("حذف الملف نهائياً؟", async () => { await q(sb.from("content").delete().eq("id", c.id)); await q(sb.storage.from("academy").remove([c.file_path])); }); };

const quizFields = (z, groups) => [{ name: "title", label: "اسم الاختبار", required: true, value: z?.title }, { name: "description", label: "الوصف", type: "textarea", value: z?.description }, { name: "lesson", label: "الدرس المرتبط", value: z?.lesson }, gField(groups, z?.group_ids),
  { name: "duration_min", label: "المدة بالدقائق", type: "number", min: 1, max: 300, value: z?.duration_min ?? 20 }, { name: "opens_at", label: "يبدأ (توقيت دمشق، اختياري)", type: "datetime-local", value: toInput(z?.opens_at) }, { name: "closes_at", label: "ينتهي (اختياري)", type: "datetime-local", value: toInput(z?.closes_at) },
  { name: "max_attempts", label: "عدد المحاولات", type: "number", min: 1, max: 20, value: z?.max_attempts ?? 1 }, { name: "pass_score", label: "درجة النجاح %", type: "number", min: 0, max: 100, value: z?.pass_score ?? 50 },
  { name: "shuffle", label: "خلط ترتيب الأسئلة والخيارات", type: "checkbox", value: z?.shuffle }, { name: "show_answers", label: "إظهار الإجابات الصحيحة بعد التسليم", type: "checkbox", value: z ? z.show_answers : true }];
T.quizzes = async d => {
  const [quizzes, groups] = await Promise.all([ofDept("quizzes", d), deptGroups(d)]); cache.quizzes = quizzes; cache.groups = groups;
  return `<div class="acts">${btn("اختبار جديد", "quizNew", {}, "po")}</div><br>${tbl(["الاختبار", "لمن", "الحالة", ""], quizzes.map(z => `<tr><td dir="auto">${esc(z.title)}</td><td>${groupNames(z.group_ids, groups)}</td><td>${z.published ? tag("منشور", "good") : tag("مسودة", "warn")}</td><td><div class="acts"><a class="btn sm" href="#/teach/${esc(d.slug)}/quiz/${z.id}">الأسئلة والإعدادات</a>${can(d, "grade") ? `<a class="btn sm" href="#/teach/${esc(d.slug)}/results/${z.id}">النتائج</a>` : ""}</div></td></tr>`), "لا اختبارات بعد.")}`;
};
act.quizNew = () => form("اختبار جديد", quizFields(null, cache.groups), async v => { const z = await q(sb.from("quizzes").insert({ ...v, dept_id: cache.d.id }).select().single()); location.hash = `#/teach/${cache.d.slug}/quiz/${z.id}`; }, "إنشاء وإضافة الأسئلة");
T.quiz = async (d, id) => {
  const [z, qs, groups] = await Promise.all([q(table("quizzes").eq("id", id).eq("dept_id", d.id).maybeSingle()), q(table("questions").eq("quiz_id", id).order("sort")), deptGroups(d)]);
  if (!z) return empty("الاختبار غير موجود.");
  const keys = qs.length ? await q(table("question_keys").in("question_id", qs.map(x => x.id))) : [];
  Object.assign(cache, { z, qs, keys, groups });
  return `<h2 dir="auto" style="margin-top:0">${esc(z.title)} ${z.published ? tag("منشور", "good") : tag("مسودة", "warn")}</h2><div class="acts">${btn("إضافة سؤال", "qEdit", {}, "po")}${btn(z.published ? "إلغاء النشر" : "نشر الاختبار", "quizPub")}${btn("الإعدادات", "quizEdit")}${btn("حذف الاختبار", "quizDel", {}, "red")}</div><br>
  ${qs.map(x => { const k = keys.find(k => k.question_id === x.id); return `<div class="q"><p class="small mut">${x.sort}. ${QTYPE[x.type]}، ${x.points} درجة</p><h3 dir="auto">${esc(x.prompt)}</h3>${x.options.length ? `<p class="small" dir="auto">${x.options.map(esc).join(" | ")}</p>` : ""}<p class="small" dir="auto">الإجابة: ${esc((k?.answers || []).join(" أو "))}</p><div class="acts">${btn("تعديل", "qEdit", { id: x.id }, "sm")}${btn("حذف", "qDel", { id: x.id }, "sm red")}</div></div>`; }).join("") || empty("أضف أسئلة ثم انشر الاختبار.")}`;
};
act.quizEdit = () => form("إعدادات الاختبار", quizFields(cache.z, cache.groups), v => save("quizzes", cache.z, v));
act.quizPub = async () => { if (!cache.z.published && !cache.qs.length) return toast("أضف سؤالاً واحداً على الأقل", true); await save("quizzes", cache.z, { published: !cache.z.published }); await render(); };
act.quizDel = () => confirmDo("حذف الاختبار مع أسئلته ونتائجه؟", async () => { await q(sb.from("quizzes").delete().eq("id", cache.z.id)); location.hash = `#/teach/${cache.d.slug}/quizzes`; });
act.qDel = el => del("questions", el.dataset.id);
act.qEdit = el => {
  const x = cache.qs.find(i => i.id === el.dataset.id), k = cache.keys.find(i => i.question_id === x?.id);
  const lines = s => s.split("\n").map(l => l.trim()).filter(Boolean);
  form(x ? "تعديل السؤال" : "سؤال جديد", [{ name: "type", label: "نوع السؤال", type: "select", options: Object.entries(QTYPE), value: x?.type }, { name: "prompt", label: "نص السؤال", type: "textarea", required: true, value: x?.prompt },
    { name: "options", label: "الخيارات، سطر لكل خيار (للاختيار من متعدد فقط)", type: "textarea", value: x?.type === "mcq" ? x.options.join("\n") : "" },
    { name: "answers", label: "الإجابة الصحيحة، سطر لكل صيغة مقبولة (في صح/خطأ اكتب: صح أو خطأ)", type: "textarea", value: k?.answers.join("\n") },
    { name: "explanation", label: "شرح يظهر بعد الحل (اختياري)", type: "textarea", value: k?.explanation }, { name: "points", label: "الدرجة", type: "number", min: 0.25, value: x?.points ?? 1 }, { name: "sort", label: "الترتيب", type: "number", value: x?.sort ?? cache.qs.length + 1 }],
    async v => {
      let options = lines(v.options); const answers = lines(v.answers);
      if (v.type === "mcq") { if (options.length < 2) throw new Error("أدخل خيارين على الأقل"); if (answers.length !== 1 || !options.includes(answers[0])) throw new Error("اكتب إجابة صحيحة واحدة مطابقة لأحد الخيارات"); }
      else if (v.type === "tf") { options = ["صح", "خطأ"]; if (answers.length !== 1 || !options.includes(answers[0])) throw new Error("الإجابة: صح أو خطأ"); }
      else { options = []; if (v.type === "fill" && !answers.length) throw new Error("أدخل الإجابة الصحيحة"); }
      const row = { type: v.type, prompt: v.prompt, options, points: v.points, sort: v.sort };
      const id = x?.id || (await q(sb.from("questions").insert({ ...row, quiz_id: cache.z.id }).select().single())).id;
      if (x) await save("questions", x, row);
      await q(sb.from("question_keys").delete().eq("question_id", id));
      await q(sb.from("question_keys").insert({ question_id: id, answers, explanation: v.explanation }));
    });
};

T.results = async (d, quizId) => {
  const quizzes = await ofDept("quizzes", d), groups = await deptGroups(d);
  if (!quizId) return `<p>اختر اختباراً لرؤية نتائجه.</p><br>${grid(quizzes, z => `<div class="card"><h3 dir="auto">${esc(z.title)}</h3><div class="acts"><a class="btn sm po" href="#/teach/${esc(d.slug)}/results/${z.id}">عرض النتائج</a></div></div>`, "لا اختبارات بعد.")}`;
  const z = quizzes.find(x => x.id === quizId); if (!z) return empty("الاختبار غير موجود.");
  const attempts = (await q(table("attempts").eq("quiz_id", quizId).order("score", { ascending: false }))).filter(a => a.status !== "open");
  const [names, mem, qs] = await Promise.all([people(attempts.map(a => a.student_id)), members(groups), q(table("questions").eq("quiz_id", quizId).order("sort"))]);
  const answers = attempts.length ? await q(table("answers").in("attempt_id", attempts.map(a => a.id))) : [];
  const groupOf = s => groups.filter(g => mem.some(m => m.group_id === g.id && m.student_id === s)).map(g => g.name).join("، ");
  const pct = list => list.length ? Math.round(list.reduce((n, a) => n + a.score / a.max_score, 0) / list.length * 100) : 0;
  return `<h2 dir="auto" style="margin-top:0">${esc(z.title)}</h2><div class="stats"><div class="stat"><b>${pct(attempts)}%</b>متوسط الجميع</div>${groups.map(g => { const l = attempts.filter(a => mem.some(m => m.group_id === g.id && m.student_id === a.student_id)); return `<div class="stat"><b>${l.length ? pct(l) + "%" : "—"}</b>${esc(g.name)} (${l.length} محاولة)</div>`; }).join("")}</div><br>
  ${tbl(["الطالب", "المجموعة", "الدرجة", "المدة", "الحالة", ""], attempts.map(a => `<tr><td>${nameOf(names, a.student_id)}</td><td>${esc(groupOf(a.student_id))}</td><td>${a.score} من ${a.max_score}</td><td>${Math.max(1, Math.round((new Date(a.submitted_at) - new Date(a.started_at)) / 60000))} د ${a.late ? tag("متأخر", "warn") : ""}</td><td>${a.status === "graded" ? tag("مصحَّح", "good") : tag("يحتاج تصحيحاً", "warn")}</td><td><div class="acts"><a class="btn sm" href="#/review/${a.id}">مراجعة وتصحيح</a>${btn("إعادة المحاولة", "attemptDel", { id: a.id }, "sm red")}</div></td></tr>`), "لا محاولات بعد.")}
  <h2>صعوبة الأسئلة</h2>${tbl(["السؤال", "نسبة الإجابة الصحيحة"], qs.map(x => { const l = answers.filter(a => a.question_id === x.id && a.is_correct !== null); return `<tr><td dir="auto">${esc(x.prompt)}</td><td>${l.length ? Math.round(l.filter(a => a.is_correct).length / l.length * 100) + "%" : "—"}</td></tr>`; }), "لا أسئلة.")}`;
};
act.attemptDel = el => del("attempts", el.dataset.id, "حذف هذه المحاولة ليتمكن الطالب من إعادتها؟");
act.grade = el => form("تصحيح الإجابة", [{ name: "p", label: `الدرجة من ${el.dataset.max}`, type: "number", min: 0, max: el.dataset.max, value: el.dataset.v }, { name: "c", label: "تعليق للطالب", type: "textarea", value: el.dataset.c }], v => q(sb.rpc("grade_answer", { p_attempt: el.dataset.a, p_question: el.dataset.q, p_points: v.p, p_comment: v.c })));
act.feedback = el => form("ملاحظة على المحاولة", [{ name: "feedback", label: "الملاحظة", type: "textarea", value: el.dataset.v }], v => q(sb.from("attempts").update(v).eq("id", el.dataset.id)));

T.sessions = async d => {
  const [sessions, groups, content] = await Promise.all([ofDept("sessions", d, "starts_at"), deptGroups(d), ofDept("content", d)]);
  Object.assign(cache, { sessions, groups, content });
  return `<div class="acts">${btn("حصة جديدة", "sessionEdit", {}, "po")}</div><br>${grid(sessions, s => `<div class="card"><div class="acts">${tag(...STATUS[s.status])}</div><h3 dir="auto">${esc(s.title)}</h3><p class="small">${fmt(s.starts_at)}، ${s.duration_min} دقيقة</p><p class="small mut">${groupNames(s.group_ids, groups)}</p><div class="acts">${["scheduled", "live"].includes(s.status) ? `<a class="btn po sm" href="#/live/${s.id}">استوديو البث</a>` : ""}${btn("تعديل", "sessionEdit", { id: s.id }, "sm")}${s.status === "scheduled" ? btn("إلغاء الحصة", "sessionCancel", { id: s.id }, "sm red") : ""}${s.status === "live" ? btn("إغلاق الحصة", "sessionClose", { id: s.id }, "sm red") : ""}${s.status !== "live" ? btn("حذف", "sessionDel", { id: s.id }, "sm red") : ""}</div></div>`, "لا حصص بعد.")}`;
};
act.sessionEdit = el => {
  const s = cache.sessions.find(x => x.id === el.dataset.id);
  form(s ? "تعديل الحصة" : "حصة جديدة", [{ name: "title", label: "عنوان الدرس", required: true, value: s?.title }, gField(cache.groups, s?.group_ids), { name: "starts_at", label: "التاريخ والساعة (توقيت دمشق)", type: "datetime-local", required: true, value: toInput(s?.starts_at) }, { name: "duration_min", label: "المدة بالدقائق", type: "number", min: 5, max: 300, value: s?.duration_min ?? 45 },
    { name: "content_id", label: "مذكرة الحصة", type: "select", options: [["", "بدون"], ...cache.content.filter(c => c.kind === "note").map(c => [c.id, c.title])], value: s?.content_id || "" }, { name: "instructions", label: "تعليمات للطلاب", type: "textarea", value: s?.instructions }, { name: "external_url", label: "رابط احتياطي مثل Zoom (اختياري، يبدأ بـ https)", type: "url", value: s?.external_url }],
    v => { v.content_id ||= null; v.external_url ||= null; return save("sessions", s, s ? (v.starts_at !== s.starts_at && s.status !== "live" ? { ...v, status: "scheduled" } : v) : { ...v, dept_id: cache.d.id }); });
};
const setStatus = (el, status, msg) => confirmDo(msg, () => q(sb.from("sessions").update({ status }).eq("id", el.dataset.id)));
act.sessionCancel = el => setStatus(el, "cancelled", "إلغاء الحصة وإبلاغ الطلاب؟");
act.sessionClose = el => setStatus(el, "ended", "إغلاق الحصة؟");
act.sessionDel = el => del("sessions", el.dataset.id, "حذف الحصة ومحادثتها وسجل حضورها؟");

T.attendance = async d => {
  const [sessions, groups] = await Promise.all([ofDept("sessions", d, "starts_at"), deptGroups(d)]);
  const att = sessions.length ? await q(table("attendance").in("session_id", sessions.map(s => s.id))) : [], names = await people(att.map(a => a.student_id));
  return tbl(["الحصة", "الموعد", "المجموعة", "الحاضرون"], sessions.map(s => { const l = att.filter(a => a.session_id === s.id); return `<tr><td dir="auto">${esc(s.title)}</td><td>${fmt(s.starts_at)}</td><td>${groupNames(s.group_ids, groups)}</td><td><details><summary>${l.length}</summary>${l.map(a => nameOf(names, a.student_id)).join("<br>")}</details></td></tr>`; }), "لا حصص بعد.");
};

T.homework = async (d, id) => {
  const [list, groups] = await Promise.all([ofDept("assignments", d, "due_at"), deptGroups(d)]); Object.assign(cache, { list, groups });
  if (id) {
    const a = list.find(x => x.id === id); if (!a) return empty("الواجب غير موجود.");
    if (!can(d, "grade")) return empty("التصحيح يحتاج صلاحية.");
    const subs = await q(table("submissions").eq("assignment_id", id)), names = await people(subs.map(s => s.student_id));
    return `<h2 dir="auto" style="margin-top:0">${esc(a.title)}</h2>${grid(subs, s => `<div class="card"><h3>${nameOf(names, s.student_id)}</h3><p class="small mut">${fmt(s.submitted_at)} ${s.late ? tag("متأخر", "warn") : ""}</p><p dir="auto">${esc(s.body)}</p>${s.graded_at ? `<p><b>${s.score} من ${a.max_score}</b> ${esc(s.feedback)}</p>` : ""}<div class="acts">${s.file_path ? btn("فتح الملف", "view", { path: s.file_path, mime: s.file_path.endsWith(".pdf") ? "application/pdf" : "image/*", title: "إجابة", dl: 1 }, "sm") : ""}${btn(s.graded_at ? "تعديل الدرجة" : "تصحيح", "subGrade", { id: s.id, max: a.max_score, v: s.score ?? "", c: s.feedback }, "sm po")}</div></div>`, "لم يسلّم أحد بعد.")}`;
  }
  return `${can(d, "content") ? `<div class="acts">${btn("واجب جديد", "hwEdit", {}, "po")}</div><br>` : ""}${tbl(["الواجب", "التسليم", "لمن", ""], list.map(a => `<tr><td dir="auto">${esc(a.title)}</td><td>${fmt(a.due_at)}</td><td>${groupNames(a.group_ids, groups)}</td><td><div class="acts">${can(d, "grade") ? `<a class="btn sm po" href="#/teach/${esc(d.slug)}/homework/${a.id}">الإجابات</a>` : ""}${can(d, "content") ? btn("تعديل", "hwEdit", { id: a.id }, "sm") + btn("حذف", "hwDel", { id: a.id }, "sm red") : ""}</div></td></tr>`), "لا واجبات.")}`;
};
act.hwEdit = el => { const a = cache.list.find(x => x.id === el.dataset.id); form(a ? "تعديل الواجب" : "واجب جديد", [{ name: "title", label: "العنوان", required: true, value: a?.title }, { name: "body", label: "المطلوب", type: "textarea", rows: 5, value: a?.body }, { name: "lesson", label: "الدرس", value: a?.lesson }, gField(cache.groups, a?.group_ids), { name: "due_at", label: "موعد التسليم (توقيت دمشق)", type: "datetime-local", required: true, value: toInput(a?.due_at) }, { name: "max_score", label: "الدرجة العظمى", type: "number", min: 1, value: a?.max_score ?? 10 }], v => save("assignments", a, a ? v : { ...v, dept_id: cache.d.id })); };
act.hwDel = el => del("assignments", el.dataset.id, "حذف الواجب مع إجاباته؟");
act.subGrade = el => form("تصحيح الواجب", [{ name: "score", label: `الدرجة من ${el.dataset.max}`, type: "number", min: 0, max: el.dataset.max, value: el.dataset.v }, { name: "feedback", label: "الملاحظات", type: "textarea", value: el.dataset.c }], v => q(sb.from("submissions").update({ ...v, graded_at: new Date().toISOString() }).eq("id", el.dataset.id)));

T.questions = async d => {
  const sessions = await ofDept("sessions", d, "starts_at");
  const msgs = sessions.length ? (await q(table("messages").in("session_id", sessions.map(s => s.id)).eq("kind", "question").eq("answered", false).order("created_at"))).filter(m => !m.from_staff) : [];
  return grid(msgs, m => `<div class="card"><p class="small mut">${esc(m.author_name)}، ${esc(sessions.find(s => s.id === m.session_id)?.title)} ${m.is_private ? tag("خاص", "warn") : ""}</p><p dir="auto">${esc(m.body)}</p><div class="acts">${btn("رد", "reply", { id: m.id, s: m.session_id }, "sm po")}${btn("تمت الإجابة", "answered", { id: m.id }, "sm")}</div></div>`, "لا أسئلة بانتظار الرد.");
};
act.reply = el => form("الرد على السؤال", [{ name: "body", label: "الرد", type: "textarea", required: true }], v => q(sb.from("messages").insert({ session_id: el.dataset.s, user_id: state.me.id, body: v.body.slice(0, 500), reply_to: el.dataset.id })), "إرسال");
act.answered = async el => { await q(sb.from("messages").update({ answered: true }).eq("id", el.dataset.id)); if (!location.hash.startsWith("#/live")) await render(); };

T.announcements = async d => {
  const [list, groups] = await Promise.all([ofDept("announcements", d), deptGroups(d)]); cache.groups = groups;
  return `<div class="acts">${btn("إعلان جديد", "annNew", { d: d.id }, "po")}</div><br>${grid(list, a => `<div class="card"><h3 dir="auto">${esc(a.title)}</h3><p dir="auto">${esc(a.body)}</p><p class="small mut">${groupNames(a.group_ids, groups)}، ${fmt(a.created_at)}</p><div class="acts">${btn("حذف", "annDel", { id: a.id }, "sm red")}</div></div>`, "لا إعلانات.")}`;
};
act.annNew = el => form("إعلان جديد", [{ name: "title", label: "العنوان", required: true }, { name: "body", label: "النص", type: "textarea" }, ...(el.dataset.d ? [gField(cache.groups)] : []), { name: "is_public", label: "يظهر أيضاً للزوار غير المسجلين", type: "checkbox" }], v => save("announcements", null, { ...v, dept_id: el.dataset.d || null }), "نشر");
act.annDel = el => del("announcements", el.dataset.id);

T.settings = async d => {
  const list = await q(table("assistants").eq("dept_id", d.id)), names = await people(list.map(a => a.user_id));
  const perms = a => [["can_content", "النشر"], ["can_live", "البث"], ["can_grade", "التصحيح"], ["can_chat", "المحادثة"]].filter(([k]) => a[k]).map(([, v]) => v).join("، ") || "اطلاع فقط";
  return `<div class="acts">${btn("تعديل الوصف والتصنيفات", "deptSettings", {}, "po")}${btn("تغيير الصورة", "deptPhoto")}</div><h2>المساعدون</h2><div class="acts">${btn("إضافة مساعد", "assistAdd")}</div><br>${tbl(["المساعد", "الصلاحيات", ""], list.map(a => `<tr><td>${nameOf(names, a.user_id)}</td><td>${perms(a)}</td><td>${btn("إزالة", "assistDel", { u: a.user_id }, "sm red")}</td></tr>`), "لا مساعدين.")}`;
};
act.deptSettings = () => { const d = cache.d; form("إعدادات القسم", [{ name: "description", label: "وصف القسم", type: "textarea", value: d.description }, { name: "categories", label: "التصنيفات، سطر لكل تصنيف", type: "textarea", rows: 7, value: d.categories.join("\n") }], v => save("departments", d, { description: v.description, categories: v.categories.split("\n").map(x => x.trim()).filter(Boolean) })); };
act.deptPhoto = () => { const d = cache.d; form("صورة الأستاذ", [{ name: "file", label: "صورة حقيقية بموافقة صاحبها (حتى 2 ميغابايت)", type: "file", accept: "image/png,image/jpeg,image/webp", required: true }], async v => {
  if (!/^image\/(png|jpeg|webp)$/.test(v.file.type) || v.file.size > 2 * 1024 * 1024) throw new Error("صورة PNG أو JPG أو WebP حتى 2 ميغابايت");
  const path = newPath(d.id, "photo", v.file); await upload(path, v.file, "public-assets");
  await save("departments", d, { photo_url: sb.storage.from("public-assets").getPublicUrl(path).data.publicUrl });
}); };
act.assistAdd = () => form("إضافة مساعد", [{ name: "email", label: "بريد حسابه", type: "email", required: true }, { name: "c", label: "النشر وإنشاء الاختبارات", type: "checkbox" }, { name: "l", label: "إدارة البث", type: "checkbox" }, { name: "g", label: "التصحيح ورؤية النتائج", type: "checkbox" }, { name: "h", label: "إدارة المحادثة", type: "checkbox", value: true }],
  v => q(sb.rpc("add_assistant", { p_dept: cache.d.id, p_email: v.email, p_content: v.c, p_live: v.l, p_grade: v.g, p_chat: v.h })), "إضافة");
act.assistDel = el => confirmDo("إزالة المساعد؟", () => q(sb.from("assistants").delete().eq("dept_id", cache.d.id).eq("user_id", el.dataset.u)));

views.admin = async () => {
  if (!isAdmin()) return empty("هذه الصفحة لمدير المعهد.");
  const [users, ann] = await Promise.all([q(table("profiles").order("created_at", { ascending: false })), q(table("announcements").is("dept_id", null).order("created_at", { ascending: false }))]);
  return `<h1>إدارة المعهد</h1><h2>الأقسام والأساتذة</h2><div class="acts">${btn("قسم وأستاذ جديد", "deptEdit", {}, "po")}</div><br>
  ${tbl(["المادة", "الأستاذ", "الحساب المربوط", "ظاهر", ""], state.depts.map(d => `<tr><td>${esc(d.subject)}</td><td>${esc(d.teacher_name)}</td><td dir="ltr">${esc(users.find(u => u.id === d.teacher_id)?.email || "—")}</td><td>${d.is_published ? "نعم" : "لا"}</td><td><div class="acts">${btn("ربط حساب", "deptTeacher", { id: d.id }, "sm po")}${btn("تعديل", "deptEdit", { id: d.id }, "sm")}<a class="btn sm" href="#/teach/${esc(d.slug)}/groups">الطلاب والمجموعات</a></div></td></tr>`), "لا أقسام.")}
  <h2>إعلانات المعهد</h2><div class="acts">${btn("إعلان للجميع", "annNew", {}, "po")}</div><br>${grid(ann, a => `<div class="card"><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><div class="acts">${btn("حذف", "annDel", { id: a.id }, "sm red")}</div></div>`, "لا إعلانات.")}
  <h2>الحسابات (${users.length})</h2>${tbl(["الاسم", "البريد", "الدور", "تاريخ التسجيل"], users.map(u => `<tr><td>${esc(u.full_name)}</td><td dir="ltr">${esc(u.email)}</td><td>${u.role === "admin" ? "مدير" : state.depts.some(d => d.teacher_id === u.id) ? "أستاذ" : "طالب"}</td><td>${fmt(u.created_at)}</td></tr>`), "لا حسابات.")}`;
};
act.deptEdit = el => { const d = deptById(el.dataset.id); form(d ? "تعديل القسم" : "قسم وأستاذ جديد", [{ name: "subject", label: "اسم المادة", required: true, value: d?.subject }, { name: "teacher_name", label: "اسم الأستاذ", required: true, value: d?.teacher_name }, { name: "slug", label: "معرّف الرابط بالإنجليزية، مثل history", required: true, value: d?.slug }, { name: "lang", label: "لغة المادة", type: "select", options: [["ar", "عربية"], ["en", "إنجليزية"]], value: d?.lang }, { name: "description", label: "وصف مختصر", type: "textarea", value: d?.description }, { name: "is_published", label: "ظاهر في الأكاديمية", type: "checkbox", value: d ? d.is_published : true }],
  v => { if (!/^[a-z0-9-]+$/.test(v.slug)) throw new Error("المعرّف أحرف إنجليزية صغيرة وأرقام وشرطة فقط"); return save("departments", d, v); }); };
act.deptTeacher = el => form("ربط حساب الأستاذ", [{ name: "email", label: "بريد الحساب (اتركه فارغاً لفك الربط)", type: "email" }], v => q(sb.rpc("admin_set_teacher", { p_dept: el.dataset.id, p_email: v.email })), "ربط");
