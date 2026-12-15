"use strict";
const CFG = window.ACADEMY_CONFIG || {};
const configured = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
const sb = configured && window.supabase ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;
const MAX_FILE = 50 * 1024 * 1024;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { me: null, depts: [], assist: [] };
const views = {}, act = {};
let cleanup = null, renderSeq = 0;

/* كل استعلام يمر من هنا حتى تظهر الأخطاء للمستخدم */
async function q(promise) { const { data, error } = await promise; if (error) throw error; return data; }
function friendly(e) {
  const m = String(e?.message || e);
  if (/Invalid login/i.test(m)) return "البريد أو كلمة المرور غير صحيحة";
  if (/already registered/i.test(m)) return "هذا البريد مسجّل من قبل";
  if (/Email not confirmed/i.test(m)) return "فعّل بريدك أولاً، أو اطلب من الإدارة إيقاف شرط التفعيل";
  if (/row-level security|permission denied/i.test(m)) return "ليست لديك صلاحية لهذه العملية";
  if (/duplicate key/i.test(m)) return "هذا العنصر موجود من قبل";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "تعذر الاتصال، تحقق من الإنترنت";
  return /[؀-ۿ]/.test(m) ? m : "حدث خطأ: " + m;
}
function toast(msg, bad) { const p = document.createElement("p"); p.textContent = msg; if (bad) p.className = "bad"; $("#toast").append(p); setTimeout(() => p.remove(), 4500); }

/* كل الأوقات بتوقيت دمشق (+03) للأستاذ والطالب */
const fmt = d => d ? new Intl.DateTimeFormat("ar-SY-u-nu-latn-ca-gregory", { timeZone: "Asia/Damascus", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(d)) : "";
const toInput = d => d ? new Date(new Date(d).getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "";
const fromInput = v => v ? new Date(v + ":00+03:00").toISOString() : null;

const AVATAR = `<svg class="avatar" viewBox="0 0 64 64" role="img" aria-label="صورة رمزية"><circle cx="32" cy="24" r="11" fill="currentColor"/><path d="M11 57c2-14 11-19 21-19s19 5 21 19z" fill="currentColor"/></svg>`;
const avatar = d => d.photo_url ? `<img class="avatar" src="${esc(d.photo_url)}" alt="${esc(d.teacher_name)}">` : AVATAR;
const empty = t => `<div class="empty">${esc(t)}</div>`;
const grid = (items, render, none) => items.length ? `<div class="grid">${items.map(render).join("")}</div>` : empty(none);
const btn = (label, action, data = {}, cls = "") => `<button type="button" class="btn ${cls}" data-act="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(" ")}>${esc(label)}</button>`;

const deptById = id => state.depts.find(d => d.id === id), deptBySlug = s => state.depts.find(d => d.slug === s);
const isAdmin = () => state.me?.role === "admin";
const isOwner = d => isAdmin() || (!!state.me && d.teacher_id === state.me.id);
function can(d, perm) { if (!state.me || !d) return false; if (isOwner(d)) return true; const a = state.assist.find(x => x.dept_id === d.id); return !!a && (!perm || !!a["can_" + perm]); }
const staffDepts = () => state.depts.filter(d => can(d));

/* نافذة نماذج موحدة */
function closeDialog() { const d = $("#dlg"); if (d.open) d.close(); d.innerHTML = ""; d.className = ""; }
function form(title, fields, onSave, saveLabel = "حفظ") {
  const d = $("#dlg"); closeDialog();
  const field = f => {
    const req = f.required ? "required" : "", v = f.value ?? "", id = "f_" + f.name;
    if (f.type === "groups") return `<label>${esc(f.label)}</label><p class="small mut">دون اختيار أي مجموعة: يظهر لجميع طلاب المادة.</p>${f.options.map(g => `<label class="check"><input type="checkbox" name="${f.name}" value="${g.id}" ${(v || []).includes(g.id) ? "checked" : ""}>${esc(g.name)}</label>`).join("") || '<p class="mut">لا توجد مجموعات بعد.</p>'}`;
    if (f.type === "checkbox") return `<label class="check"><input type="checkbox" name="${f.name}" ${v ? "checked" : ""}>${esc(f.label)}</label>`;
    const head = `<label for="${id}">${esc(f.label)}</label>`;
    if (f.type === "textarea") return head + `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" dir="auto" ${req}>${esc(v)}</textarea>`;
    if (f.type === "select") return head + `<select id="${id}" name="${f.name}" ${req}>${f.options.map(([val, text]) => `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(text)}</option>`).join("")}</select>`;
    if (f.type === "file") return head + `<input id="${id}" type="file" name="${f.name}" accept="${f.accept || ""}" ${req}>`;
    return head + `<input id="${id}" type="${f.type || "text"}" name="${f.name}" value="${esc(v)}" dir="auto" ${req} ${f.list ? `list="${id}_l"` : ""} ${f.min != null ? `min="${f.min}"` : ""} ${f.max != null ? `max="${f.max}"` : ""} ${f.type === "number" ? 'step="any"' : ""}>${f.list ? `<datalist id="${id}_l">${f.list.map(x => `<option value="${esc(x)}">`).join("")}</datalist>` : ""}`;
  };
  d.innerHTML = `<form><h3>${esc(title)}</h3>${fields.map(field).join("")}<p class="err-text" role="alert"></p><div class="acts"><button class="btn po">${esc(saveLabel)}</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`;
  d.showModal();
  $("[data-close]", d).onclick = closeDialog;
  $("form", d).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, out = {}, submit = $("button.po", f);
    for (const x of fields) {
      if (x.type === "groups") out[x.name] = $$(`input[name="${x.name}"]:checked`, f).map(i => i.value);
      else if (x.type === "checkbox") out[x.name] = f.elements[x.name].checked;
      else if (x.type === "file") out[x.name] = f.elements[x.name].files[0] || null;
      else out[x.name] = f.elements[x.name].value.trim();
      if (x.type === "number") out[x.name] = Number(out[x.name]);
      if (x.type === "datetime-local") out[x.name] = fromInput(out[x.name]);
    }
    submit.disabled = true; submit.textContent = "جارٍ الحفظ…"; $(".err-text", f).textContent = "";
    try {
      for (const x of fields) if (x.required && !out[x.name] && out[x.name] !== 0) throw new Error("أكمل حقل: " + x.label);
      await onSave(out); closeDialog(); toast("تم بنجاح"); if (!location.hash.startsWith("#/live")) await render();
    } catch (err) { $(".err-text", f).textContent = friendly(err); submit.disabled = false; submit.textContent = saveLabel; }
  };
}
const confirmDo = async (msg, fn) => { if (!confirm(msg)) return; await fn(); toast("تم"); await render(); };

/* الملفات: دائماً عبر روابط مؤقتة بعد فحص الصلاحية */
function newPath(dept, folder, file) {
  if (file.size > MAX_FILE) throw new Error("حجم الملف أكبر من 50 ميغابايت");
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  return `${dept}/${folder}/${crypto.randomUUID()}.${ext}`;
}
async function upload(path, file, bucket = "academy") { await q(sb.storage.from(bucket).upload(path, file, { contentType: file.type || "application/octet-stream" })); }
const signed = async (path, opts, secs = 3600) => (await q(sb.storage.from("academy").createSignedUrl(path, secs, opts))).signedUrl;
async function download(path, name) {
  const a = document.createElement("a");
  a.href = await signed(path, { download: name + "." + path.split(".").pop() }, 60); a.rel = "noopener"; document.body.append(a); a.click(); a.remove();
}
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/";
let pdfLib;
async function loadPdf(src) {
  pdfLib ||= await import(PDFJS + "legacy/build/pdf.min.mjs");
  pdfLib.GlobalWorkerOptions.workerSrc = PDFJS + "legacy/build/pdf.worker.min.mjs";
  return pdfLib.getDocument({ ...src, isEvalSupported: false, cMapUrl: PDFJS + "cmaps/", cMapPacked: true, standardFontDataUrl: PDFJS + "standard_fonts/" }).promise;
}
async function viewFile(path, mime, title, allowDownload) {
  const url = await signed(path), d = $("#dlg"); closeDialog(); d.className = "wide";
  d.innerHTML = `<div class="acts" style="margin:0 0 12px"><h3 dir="auto" style="margin-inline-end:auto">${esc(title)}</h3>${allowDownload ? '<button class="btn sm" id="dl">تنزيل</button>' : ""}<button class="btn sm" id="x">إغلاق</button></div><div id="pages" class="player"><p class="spin">جارٍ فتح الملف…</p></div>`;
  d.showModal(); $("#x").onclick = closeDialog;
  if (allowDownload) $("#dl").onclick = () => download(path, title).catch(e => toast(friendly(e), true));
  await renderFile($("#pages"), url, mime, title, allowDownload);
}
async function renderFile(box, url, mime, title, allowDownload) {
  try {
    if (mime.startsWith("image/")) box.innerHTML = `<img src="${esc(url)}" alt="${esc(title)}">`;
    else if (mime.startsWith("video/")) box.innerHTML = `<video controls playsinline ${allowDownload ? "" : 'controlslist="nodownload"'} src="${esc(url)}"></video>`;
    else if (mime.startsWith("audio/")) box.innerHTML = `<audio controls ${allowDownload ? "" : 'controlslist="nodownload"'} src="${esc(url)}"></audio>`;
    else if (mime === "application/pdf") {
      const pdf = await loadPdf({ url }); box.innerHTML = "";
      for (let n = 1; n <= pdf.numPages && box.isConnected; n++) {
        const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1.6 }), c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height; box.append(c);
        await page.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: vp }).promise;
      }
    } else box.innerHTML = empty(allowDownload ? "هذا النوع لا يُعرض داخل الموقع، استخدم زر التنزيل." : "هذا النوع لا يُعرض داخل الموقع، ولم يسمح الأستاذ بتنزيله.");
  } catch (e) { box.innerHTML = empty("تعذر عرض الملف: " + friendly(e)); }
}

/* التنقل */
async function loadSession() {
  state.me = null; state.assist = [];
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    state.me = await q(sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle());
    if (state.me) state.assist = await q(sb.from("assistants").select("*").eq("user_id", state.me.id));
  }
}
const loadDepts = async () => { state.depts = await q(sb.from("departments").select("*").order("created_at")); };
function drawNav() {
  const cur = location.hash || "#/", link = (h, t) => `<a href="${h}" class="${cur === h || (h !== "#/" && cur.startsWith(h)) ? "on" : ""}">${t}</a>`;
  $("#nav").innerHTML = `<a href="index.html">موقع المعهد</a>` + link("#/", "الأكاديمية") + (state.me ? link("#/me", "لوحتي") : "") +
    (staffDepts().length ? link("#/teach", "لوحة الأستاذ") : "") + (isAdmin() ? link("#/admin", "إدارة المعهد") : "") +
    (state.me ? `<button class="btn sm" data-act="logout">خروج</button>` : sb ? `<a class="btn po sm" href="#/login">دخول</a>` : "");
  $("#bell").hidden = !state.me;
}
async function drawBadge() {
  if (!state.me) return;
  const n = (await q(sb.from("notifications").select("id").is("read_at", null).limit(99))).length;
  $("#badge").textContent = n || "";
}
async function render() {
  const seq = ++renderSeq, app = $("#app");
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const parts = (location.hash.slice(2) || "").split("/").map(decodeURIComponent);
  const name = parts[0] || "home";
  app.innerHTML = '<p class="spin">جارٍ التحميل…</p>';
  try {
    if (!sb) { drawNav(); app.innerHTML = views.setup(); return; }
    await loadDepts(); drawNav();
    const view = views[name] || views.home;
    if (!state.me && !["home", "login", "d"].includes(name)) { location.hash = "#/login"; return; }
    const out = await view(...parts.slice(1));
    if (seq !== renderSeq) return;
    if (typeof out === "string") app.innerHTML = out;
    else { app.innerHTML = out.html; cleanup = (await out.mount?.()) || null; }
    drawBadge().catch(() => {});
  } catch (e) {
    if (seq === renderSeq) app.innerHTML = `<div class="note err"><b>تعذر تحميل الصفحة.</b><p>${esc(friendly(e))}</p>${btn("إعادة المحاولة", "retry")}</div>`;
  }
}
act.retry = () => render();
act.logout = async () => { await sb.auth.signOut(); location.hash = "#/"; };
act.view = el => viewFile(el.dataset.path, el.dataset.mime, el.dataset.title, el.dataset.dl === "1");
act.download = el => download(el.dataset.path, el.dataset.title);

document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  el.disabled = true;
  try { await act[el.dataset.act](el); } catch (err) { toast(friendly(err), true); } finally { el.disabled = false; }
});
$("#menu").onclick = () => $("#menu").setAttribute("aria-expanded", $("#nav").classList.toggle("open"));
$("#nav").onclick = () => $("#nav").classList.remove("open");
const setTheme = dark => document.documentElement.dataset.theme = dark ? "dark" : "light";
const stored = (k, v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(k)) : localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
setTheme(stored("theme") ? stored("theme") === "dark" : matchMedia("(prefers-color-scheme:dark)").matches);
$("#theme").onclick = () => { const d = document.documentElement.dataset.theme !== "dark"; setTheme(d); stored("theme", d ? "dark" : "light"); };

let notifyChannel;
async function onUser() {
  await loadSession();
  if (notifyChannel) { sb.removeChannel(notifyChannel); notifyChannel = null; }
  if (state.me) notifyChannel = sb.channel("notify-" + state.me.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + state.me.id }, p => { toast(p.new.title); drawBadge().catch(() => {}); })
    .subscribe();
}
async function start() {
  window.addEventListener("hashchange", () => { closeDialog(); render(); scrollTo(0, 0); });
  try {
    if (sb) {
      await onUser();
      let uid = state.me?.id || null;
      sb.auth.onAuthStateChange((_e, s) => setTimeout(async () => {
        const next = s?.user?.id || null; if (next === uid) return; uid = next; await onUser(); render();
      }, 0));
    }
  } catch (e) { toast(friendly(e), true); }
  render();
}
