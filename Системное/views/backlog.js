// Бэклог системы задач: dv.view("Системное/views/backlog", { project: "nexus" }).
// Без project — все проекты (колонка «Проект» и кнопка «Новый проект»).
// Сверху: кнопки «Создать …», поиск по всем записям (Enter — открыть), карточки-счётчики.
// Вкладки: Задачи (с фильтрами) · Готово к деплою · Деплои · Списки · Завершённые (+ архив).
// Клик по ▸ раскрывает строку: статус, исполнитель, приоритет, деплой, удаление; у деплоя —
// статус, состав (✕ убрать / ＋ добавить), кнопки проверить/выкатить, отчёт.
// Внизу — статистика. Закрытые задачи кнопкой «В архив» уходят в Задачи/Архив/<ГГГГ-ММ>/.
const LIMIT = 15;
const STALE_DAYS = 7;
const P1_DAYS = 3;              // P1 открыт дольше — просрочен (или поле due: в задаче)
const DEPLOYS_KEEP = 50;        // деплоев больше — выкаченные старше последних 20 можно убрать в Деплои/Архив/<ГГГГ>/
const DEPLOYS_RECENT = 20;
const project = input?.project ?? null;
const T = app.plugins.plugins["templater-obsidian"]?.templater;
const tasksDir = project ? `${project}/Задачи/Задачи` : null;
const listsDir = project ? `${project}/Задачи/Списки` : null;
const deploysDir = project ? `${project}/Задачи/Деплои` : null;
const VAULT_NAME = encodeURIComponent(app.vault.getName());

// ── Данные ──
// Задачи — в Задачи/Задачи/ и его подпапках (архив); деплои и списки — только прямо в папке:
// report.md / diagnosis.md прогонов — не записи.
const inProject = p => !project || p.file.path.startsWith(project + "/");
const all = dv.pages().where(inProject).array();
const recs = all.filter(p => p.file.path.includes("/Задачи/Задачи/") && /^[TB]-\d+/.test(p.file.name));
const lists = all.filter(p => p.file.folder.endsWith("/Задачи/Списки"));
const deploys = all.filter(p => /\/Задачи\/Деплои(\/Архив\/\d{4})?$/.test(p.file.folder) && /^D-\d+/.test(p.file.name));
const deployArchived = p => p.file.folder.includes("/Деплои/Архив/");
const archived = p => p.file.path.includes("/Задачи/Задачи/Архив/");

const hasCode = p => [].concat(p.repos ?? []).length > 0;
const awaitingDeploy = p => p.status === "done" && hasCode(p);
const closed = p => ["done", "deployed", "cancelled"].includes(p.status);
const open = recs.filter(p => !closed(p));
const finished = recs.filter(p => closed(p) && !awaitingDeploy(p));
const archivable = finished.filter(p => !archived(p));
const today = moment().startOf("day");
const mom = v => v?.toISODate ? moment(v.toISODate()) : moment(String(v ?? ""), "YYYY-MM-DD", true);
const ageDays = p => { const u = mom(p.updated); return u.isValid() ? today.diff(u, "days") : 0; };
// Просроченный P1: открыт и либо прошёл due:, либо создан больше P1_DAYS дней назад.
const isOverdue = p => p.priority === "P1" && !closed(p) && (mom(p.due).isValid() ? mom(p.due).isBefore(today) : (mom(p.created).isValid() && today.diff(mom(p.created), "days") > P1_DAYS));
const isStale = p => ["in-progress", "review", "blocked"].includes(p.status) && ageDays(p) > STALE_DAYS;
const d = v => (v && v.toFormat ? v.toFormat("dd.MM.yyyy") : String(v ?? ""));
const projOf = p => p.project ?? p.file.path.split("/Задачи/")[0];
const linkName = v => String(v?.path ?? v ?? "").split("/").pop().replace(/\.md$/, "").replace(/[\[\]"]/g, "");
const short = n => n.split(" ")[0];
const deployTaskNames = dep => [...new Set([...recs.filter(r => linkName(r.deploy) === dep.file.name).map(r => r.file.name),
  ...[].concat(dep.tasks ?? []).map(linkName)])].sort();
const deployTasks = dep => deployTaskNames(dep).map(short);
const plannedDeploys = deploys.filter(p => p.status === "planned").sort((a, b) => a.file.name.localeCompare(b.file.name));
const recByShort = id => recs.find(r => short(r.file.name) === id);
const reportOf = p => app.vault.getAbstractFileByPath(`${p.file.folder.replace(/Деплои(\/Архив\/\d{4})?$/, "Отчёты деплоев")}/${p.file.name}/report.md`)?.path ?? null;
const openNote = (path, e) => app.workspace.openLinkText(path, "", !!(e && (e.ctrlKey || e.metaKey)));

const STATUS = { todo: "⚪ todo", "in-progress": "🔵 в работе", review: "🟣 проверка", blocked: "🔴 blocked", done: "✅ готова", deployed: "🚀 выкачена", cancelled: "❌ не сделана", planned: "📝 план", "rolled-back": "↩ откат", new: "🆕 новый", "разобран": "🗂 разобран" };
const DSTATUS = { planned: ["📝 план", "var(--color-blue)"], "in-progress": ["⏳ выкатывается", "var(--color-yellow)"], done: ["✅ выкачен", "var(--color-green)"], blocked: ["⛔ стоп", "var(--color-red)"], "rolled-back": ["↩ откат", "var(--color-orange)"] };
const TASK_STATUSES = ["todo", "in-progress", "review", "blocked", "done", "cancelled"];
const WHO = { ai: "🤖 ИИ", "ai+human": "🤖+🧑", human: "🧑 человек" };
const PRIO = ["P1", "P2", "P3"];

const FILTERS = [
  { key: "all", label: "Все", fn: () => true },
  { key: "work", label: "🔥 В работе", fn: p => ["in-progress", "review", "blocked"].includes(p.status) },
  { key: "stale", label: "⏰ Зависшие", fn: isStale },
  { key: "overdue", label: "🔥 Просроченные P1", fn: isOverdue },
  { key: "bugs", label: "🐞 Баги", fn: p => p.type === "bug" },
  { key: "ai", label: "🤖 Для ИИ", fn: p => p.status === "todo" && p.executor === "ai" },
  { key: "human", label: "🧑 Нужен человек", fn: p => p.executor && p.executor !== "ai" },
];
const tabs = [
  { key: "tasks", label: "📝 Задачи", rows: open },
  { key: "ready", label: "🟢 Готово к деплою", rows: recs.filter(awaitingDeploy) },
  { key: "deploys", label: "🚀 Деплои", rows: deploys },
  { key: "lists", label: "📋 Списки", rows: lists },
  { key: "done", label: "✅ Завершённые", rows: finished },
];

// ── Состояние (переживает перерисовку Dataview) ──
const KEY = `backlog:${project ?? "*"}`;
const load = (k, dflt) => { try { return JSON.parse(localStorage.getItem(`${KEY}:${k}`)) ?? dflt; } catch { return dflt; } };
const save = (k, v) => { try { localStorage.setItem(`${KEY}:${k}`, JSON.stringify(v)); } catch {} };
let active = load("tab", "tasks"); if (!tabs.some(t => t.key === active)) active = "tasks";
let filter = load("filter", "all");
let sort = load("sort", {});
let showAll = false;
let query = "";
const expanded = new Set(load("expanded", []));
const selected = new Set();

// ── Правки ──
const now = () => moment().format("YYYY-MM-DD");
const fileOf = path => app.vault.getAbstractFileByPath(path);
async function setFm(path, mutate) {
  await app.fileManager.processFrontMatter(fileOf(path), fm => { mutate(fm); fm.updated = now(); });
}
async function setStatus(p, status) {
  await setFm(p.file.path, fm => {
    fm.status = status;
    if (["done", "cancelled"].includes(status) && !fm.done) fm.done = now();
    if (!["done", "cancelled", "deployed"].includes(status)) fm.done = null;
  });
  if (status === "cancelled") new Notice(`${short(p.file.name)}: закрыта как не сделанная. Причину можно дописать в «Журнал».`);
}
async function rename(p, title) {
  title = title.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
  if (!title) return;
  const f = fileOf(p.file.path);
  const id = p.id ?? short(p.file.name);
  await app.vault.process(f, s => s.replace(/^# .*$/m, `# ${id} ${title}`));
  await app.fileManager.renameFile(f, `${f.parent.path}/${id} ${title}.md`);
}
async function setDeployTasks(path, mutate) {
  await setFm(path, fm => { const s = new Set([].concat(fm.tasks ?? []).map(linkName)); mutate(s); fm.tasks = [...s].sort().map(n => `[[${n}]]`); });
}
async function removeFromDeploy(dep, taskName) {
  const t = recs.find(r => r.file.name === taskName);
  if (t && linkName(t.deploy) === dep.file.name) await setFm(t.file.path, fm => { fm.deploy = null; });
  await setDeployTasks(dep.file.path, s => s.delete(taskName));
  new Notice(`${short(taskName)} убрана из ${short(dep.file.name)}`);
}
async function addToDeploy(paths, target) {
  if (!paths.length) return new Notice("Отметь задачи флажками");
  if (target === "__new") {
    window.__deploySelection = paths;
    const dir = deploysDir ?? `${projOf(recs.find(r => r.file.path === paths[0]))}/Задачи/Деплои`;
    return T.create_new_note_from_template(fileOf("Шаблоны/Система задач/Деплой.md"), fileOf(dir), undefined, true);
  }
  const dep = plannedDeploys.find(p => p.file.path === target);
  for (const path of paths) {
    const task = recs.find(r => r.file.path === path);
    const old = plannedDeploys.find(p => p.file.name === linkName(task.deploy));
    if (old && old !== dep) await setDeployTasks(old.file.path, s => s.delete(task.file.name));
    await setFm(path, fm => { fm.deploy = `[[${dep.file.name}]]`; });
  }
  await setDeployTasks(dep.file.path, s => paths.forEach(p => s.add(recs.find(r => r.file.path === p).file.name)));
  new Notice(`Добавлено в ${short(dep.file.name)}: ${paths.length}`);
  selected.clear();
}
async function trashNote(p) {
  // В корзину Obsidian (.trash) — можно восстановить. Из planned-деплоев задача убирается.
  for (const dep of plannedDeploys) if (deployTaskNames(dep).includes(p.file.name)) await setDeployTasks(dep.file.path, s => s.delete(p.file.name));
  await app.vault.trash(fileOf(p.file.path), false);
  new Notice(`${p.file.name} → корзина хранилища (.trash)`);
}
const doneDeploys = deploys.filter(p => ["done", "rolled-back"].includes(p.status) && !deployArchived(p)).sort((a, b) => b.file.name.localeCompare(a.file.name));
const deploysToArchive = deploys.length > DEPLOYS_KEEP ? doneDeploys.slice(DEPLOYS_RECENT) : [];
async function archiveDeploys() {
  for (const p of deploysToArchive) {
    const m = mom(p.deployed ?? p.created);
    const dir = `${p.file.folder}/Архив/${(m.isValid() ? m : moment()).format("YYYY")}`;
    if (!fileOf(dir)) await app.vault.createFolder(dir).catch(() => {});
    await app.fileManager.renameFile(fileOf(p.file.path), `${dir}/${p.file.name}.md`);
  }
  new Notice(`Деплоев в архив: ${deploysToArchive.length}`);
}
async function archiveClosed() {
  let n = 0;
  for (const p of archivable) {
    const m = mom(p.done ?? p.updated);
    const dir = `${p.file.folder.replace(/\/Задачи\/Задачи.*$/, "/Задачи/Задачи")}/Архив/${(m.isValid() ? m : moment()).format("YYYY-MM")}`;
    if (!fileOf(dir)) await app.vault.createFolder(dir).catch(() => {});
    await app.fileManager.renameFile(fileOf(p.file.path), `${dir}/${p.file.name}.md`);   // ссылки обновятся сами
    n++;
  }
  new Notice(`В архив: ${n}`);
}

// ── Мелкие элементы ──
const S = "padding:.1rem .2rem;border-radius:4px;border:1px solid var(--background-modifier-border);background:var(--background-primary)";
const BTN = "border:1px solid var(--background-modifier-border);border-radius:6px;padding:.3rem .7rem;cursor:pointer;background:var(--background-secondary)";
const ON = ";background:var(--interactive-accent);color:var(--text-on-accent)";
const MUTED = "color:var(--text-muted)";
function select(el, value, options, labels, onChange) {
  const s = el.createEl("select", { attr: { style: S } });
  if (!options.includes(value)) s.createEl("option", { text: labels[value] ?? value ?? "—", value: value ?? "" });
  options.forEach(o => s.createEl("option", { text: labels[o] ?? o, value: o }));
  s.value = value ?? "";
  s.onclick = e => e.stopPropagation();
  s.onchange = () => onChange(s.value);
  return s;
}
function link(el, text, path, style = "") {
  const a = el.createEl("a", { text, cls: "internal-link", href: path, attr: { style } });
  a.onclick = e => { e.preventDefault(); e.stopPropagation(); openNote(path, e); };
  return a;
}
function button(el, text, onClick, style = "") {
  const b = el.createEl("button", { text, attr: { style: BTN + ";padding:.2rem .6rem;font-size:.9em" + style } });
  b.onclick = e => { e.stopPropagation(); onClick(e, b); };
  return b;
}
// Опасное действие: первый клик — «Точно?», второй (за 4 с) — выполнить.
function dangerButton(el, text, onConfirm) {
  let armed = false;
  return button(el, text, (e, b) => {
    if (armed) return onConfirm();
    armed = true; b.textContent = "Точно? Ещё раз"; b.style.color = "var(--color-red)"; b.style.borderColor = "var(--color-red)";
    setTimeout(() => { armed = false; b.textContent = text; b.style.color = ""; b.style.borderColor = ""; }, 4000);
  });
}
function pill(el, text, color) {
  return el.createEl("span", { text, attr: { style: `white-space:nowrap;padding:.05rem .5rem;border-radius:999px;font-size:.85em;border:1px solid ${color};color:${color}` } });
}
function chip(el, text, title, onClick) {
  const c = el.createEl("span", { text, attr: { title, style: "cursor:pointer;font-size:.8em;padding:0 .4rem;border-radius:4px;background:var(--background-modifier-hover);white-space:nowrap" } });
  if (onClick) c.onclick = e => { e.stopPropagation(); onClick(e); };
  return c;
}
function titleCell(td, p) {
  link(td, p.file.name, p.file.path);
  if (isOverdue(p)) td.createSpan({ text: " 🔥 просрочен", attr: { title: p.due ? `срок ${d(p.due)}` : `P1 открыт больше ${P1_DAYS} дн.`, style: "color:var(--color-red);font-size:.8em;font-weight:600" } });
  if (archived(p)) td.createEl("span", { text: " 🗄", attr: { title: "в архиве", style: "opacity:.6" } });
  if (!/^[TB]-/.test(p.file.name)) return;
  const pen = td.createEl("span", { text: " ✎", attr: { title: "Переименовать", style: "cursor:pointer;opacity:.5" } });
  pen.onclick = e => {
    e.stopPropagation(); td.empty();
    const inp = td.createEl("input", { type: "text", value: p.file.name.replace(/^[TB]-\d+\s*/, ""), attr: { style: "width:100%" } });
    inp.onclick = e => e.stopPropagation();
    inp.focus(); inp.select();
    inp.onkeydown = e => { if (e.key === "Enter") rename(p, inp.value); if (e.key === "Escape") render(); };
    inp.onblur = () => render();
  };
}

// ── Колонки ──
const prioN = p => ({ P1: 1, P2: 2, P3: 3 })[p.priority] ?? 9;
const COLS = {
  title:   { h: "Запись", v: p => p.file.name, cell: titleCell },
  type:    { h: "", v: p => p.type, cell: (td, p) => td.setText(p.type === "bug" ? "🐞" : "📝") },
  project: { h: "Проект", v: projOf, cell: (td, p) => td.setText(projOf(p)) },
  status:  { h: "Статус", v: p => TASK_STATUSES.indexOf(p.status), cell: (td, p) => select(td, p.status, TASK_STATUSES, STATUS, v => setStatus(p, v)) },
  who:     { h: "Кто", v: p => p.executor, cell: (td, p) => select(td, p.executor, Object.keys(WHO), WHO, v => setFm(p.file.path, fm => { fm.executor = v; })) },
  prio:    { h: "P", v: prioN, cell: (td, p) => select(td, p.priority, PRIO, {}, v => setFm(p.file.path, fm => { fm.priority = v; })) },
  repos:   { h: "Репо", v: p => [].concat(p.repos ?? []).join(), cell: (td, p) => td.setText([].concat(p.repos ?? []).map(r => r.replace(/^nexus_/, "")).join("+") || "—") },
  updated: { h: "Обновлена", v: p => String(p.updated ?? ""), cell: (td, p) => td.setText(isStale(p) ? `⏰ ${ageDays(p)} дн.` : d(p.updated)) },
  indeploy:{ h: "В деплое", v: p => linkName(p.deploy), cell: (td, p) => { const n = linkName(p.deploy); const dep = deploys.find(x => x.file.name === n); dep ? link(td, short(n), dep.file.path) : td.setText(n ? short(n) : "—"); } },
  doneAt:  { h: "Дата", v: p => String(p.done ?? p.updated ?? ""), cell: (td, p) => td.setText(d(p.done ?? p.updated)) },
  result:  { h: "Итог", v: p => p.status, cell: (td, p) => select(td, p.status, TASK_STATUSES.concat("deployed"), STATUS, v => setStatus(p, v)) },
  dstatus: { h: "Статус", v: p => p.status, cell: (td, p) => td.setText(STATUS[p.status] ?? p.status ?? "") },
  dstate:  { h: "Статус", v: p => p.status, cell: (td, p) => { const [t, c] = DSTATUS[p.status] ?? [p.status ?? "—", "var(--text-muted)"]; pill(td, t, c); } },
  dname:   { h: "Деплой", v: p => p.file.name, cell: (td, p) => { link(td, p.file.name.replace(/ Деплой /, " · "), p.file.path); if (deployArchived(p)) td.createSpan({ text: " 🗄", attr: { title: "в архиве", style: "opacity:.6" } }); } },
  report:  { h: "Отчёт", v: p => reportOf(p) ? 1 : 0, cell: (td, p) => { const r = reportOf(p); r ? link(td, "📄 отчёт", r) : td.setText("—"); } },
  dtasks:  { h: "Задачи", v: p => deployTasks(p).length, cell: (td, p) => {
    const ids = deployTasks(p); if (!ids.length) return td.setText("—");
    const box = td.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:.25rem;align-items:center" } });
    for (const id of ids) { const t = recByShort(id); chip(box, (t?.type === "bug" ? "🐞 " : "") + id, t?.file.name ?? id, t ? e => openNote(t.file.path, e) : null); }
    box.createEl("span", { text: `${ids.length}`, attr: { style: "font-size:.8em;color:var(--text-faint)" } });
  } },
  dflags:  { h: "", v: p => 0, cell: (td, p) => td.setText([p.hotfix ? "🚑 hotfix" : "", p.release_notes ? "📰 notes" : "", p.conflicts ? "⚠ конфликты" : ""].filter(Boolean).join(" ")) },
  deployed:{ h: "Выкачен", v: p => String(p.deployed ?? ""), cell: (td, p) => td.setText(d(p.deployed)) },
  created: { h: "Создан", v: p => String(p.created ?? ""), cell: (td, p) => td.setText(d(p.created)) },
  lcount:  { h: "Задач", v: p => recs.filter(r => String(r.source ?? "").includes(p.file.name)).length, cell: (td, p) => td.setText(String(COLS.lcount.v(p))) },
};
const LAYOUT = {
  tasks:   ["type", "title", "status", "who", "prio", "repos", "updated"],
  ready:   ["type", "title", "repos", "prio", "indeploy", "doneAt"],
  deploys: ["dname", "dstate", "dtasks", "dflags", "report", "deployed"],
  lists:   ["title", "dstatus", "lcount", "created"],
  done:    ["type", "title", "result", "indeploy", "doneAt"],
};
const DEFAULT_SORT = {
  tasks: (a, b) => (isOverdue(b) - isOverdue(a)) || (isStale(b) - isStale(a)) || (prioN(a) - prioN(b)) || String(b.updated ?? "").localeCompare(String(a.updated ?? "")),
  ready: (a, b) => (prioN(a) - prioN(b)) || String(b.done ?? "").localeCompare(String(a.done ?? "")),
  deploys: (a, b) => ((a.status === "done") - (b.status === "done")) || b.file.name.localeCompare(a.file.name),
  lists: (a, b) => String(b.created ?? "").localeCompare(String(a.created ?? "")),
  done: (a, b) => String(b.done ?? b.updated ?? "").localeCompare(String(a.done ?? a.updated ?? "")),
};

// ── Раскрытая строка: управление записью ──
const field = (el, label) => { const f = el.createDiv({ attr: { style: "display:flex;flex-direction:column;gap:.15rem" } }); f.createDiv({ text: label, attr: { style: "font-size:.75em;" + MUTED } }); return f; };
function detailTask(box, p) {
  const row = box.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:1rem;align-items:flex-end" } });
  select(field(row, "Статус"), p.status, TASK_STATUSES.concat(p.status === "deployed" ? ["deployed"] : []), STATUS, v => setStatus(p, v));
  select(field(row, "Кто делает"), p.executor, Object.keys(WHO), WHO, v => setFm(p.file.path, fm => { fm.executor = v; }));
  select(field(row, "Приоритет"), p.priority, PRIO, {}, v => setFm(p.file.path, fm => { fm.priority = v; }));
  if (awaitingDeploy(p)) {
    const cur = plannedDeploys.find(x => x.file.name === linkName(p.deploy));
    const opts = ["", ...plannedDeploys.map(x => x.file.path)];
    const labels = { "": "— не в деплое", ...Object.fromEntries(plannedDeploys.map(x => [x.file.path, short(x.file.name)])) };
    select(field(row, "Деплой"), cur?.file.path ?? "", opts, labels, v => v ? addToDeploy([p.file.path], v) : cur && removeFromDeploy(cur, p.file.name));
  }
  const info = [p.branch && `ветка ${p.branch}`, hasCode(p) && `репо: ${[].concat(p.repos).join(", ")}`, p.created && `создана ${d(p.created)}`, p.done && `закрыта ${d(p.done)}`].filter(Boolean);
  if (info.length) box.createDiv({ text: info.join(" · "), attr: { style: "font-size:.85em;margin-top:.5rem;" + MUTED } });
  const desc = box.createDiv({ attr: { style: "font-size:.9em;margin-top:.4rem;white-space:pre-wrap;max-height:8em;overflow:hidden;" + MUTED } });
  app.vault.cachedRead(fileOf(p.file.path)).then(t => {
    const body = t.replace(/^---[\s\S]*?\n---\n/, "").replace(/^# .*\n/m, "").trim();
    desc.setText(body.split("\n").filter(l => l.trim() && !l.startsWith("```")).slice(0, 5).join("\n") || "");
  });
  const acts = box.createDiv({ attr: { style: "display:flex;gap:.4rem;margin-top:.5rem;flex-wrap:wrap" } });
  button(acts, "Открыть", e => openNote(p.file.path, e));
  dangerButton(acts, "🗑 Удалить", () => trashNote(p));
}
function detailDeploy(box, p) {
  const row = box.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:1rem;align-items:flex-end" } });
  select(field(row, "Статус"), p.status, Object.keys(DSTATUS), Object.fromEntries(Object.entries(DSTATUS).map(([k, v]) => [k, v[0]])), v => setFm(p.file.path, fm => { fm.status = v; }));
  const names = deployTaskNames(p);
  const editable = p.status === "planned";
  const tl = field(box, `Состав (${names.length})` + (editable ? "" : " — менять можно только у деплоя в плане"));
  tl.style.marginTop = ".6rem";
  for (const n of names) {
    const t = recs.find(r => r.file.name === n);
    const line = tl.createDiv({ attr: { style: "display:flex;gap:.5rem;align-items:center" } });
    if (editable) button(line, "✕", () => removeFromDeploy(p, n), ";padding:0 .4rem;color:var(--color-red)").title = "Убрать из деплоя";
    t ? link(line, n, t.file.path) : line.createSpan({ text: n });
    if (t) line.createSpan({ text: STATUS[t.status] ?? t.status, attr: { style: "font-size:.8em;" + MUTED } });
  }
  if (editable) {
    const free = recs.filter(r => awaitingDeploy(r) && !names.includes(r.file.name));
    const add = tl.createDiv({ attr: { style: "display:flex;gap:.4rem;margin-top:.3rem" } });
    if (free.length) {
      const s = add.createEl("select", { attr: { style: S } });
      free.forEach(r => s.createEl("option", { text: r.file.name, value: r.file.path }));
      s.onclick = e => e.stopPropagation();
      button(add, "＋ Добавить", () => addToDeploy([s.value], p.file.path));
    } else add.createSpan({ text: "Готовых задач вне деплоя нет.", attr: { style: "font-size:.85em;" + MUTED } });
  }
  const acts = box.createDiv({ attr: { style: "display:flex;gap:.4rem;margin-top:.6rem;flex-wrap:wrap" } });
  button(acts, "Открыть", e => openNote(p.file.path, e));
  // Кнопки Shell commands работают в открытой заметке деплоя — сначала открываем её.
  const shell = cmd => async () => { await app.workspace.openLinkText(p.file.path, "", false); window.open(`obsidian://shell-commands/?vault=${VAULT_NAME}&execute=${cmd}`); };
  if (["planned", "blocked"].includes(p.status)) {
    button(acts, "🔍 Проверить", shell("nxplan"));
    dangerButton(acts, "🚀 Выкатить", shell("nxdeploy"));
  }
  button(acts, "📊 Статус", shell("nxstatus"));
  const r = reportOf(p); if (r) button(acts, "📄 Отчёт", e => openNote(r, e));
  if (editable) dangerButton(acts, "🗑 Удалить деплой", async () => {
    for (const n of names) { const t = recs.find(x => x.file.name === n); if (t && linkName(t.deploy) === p.file.name) await setFm(t.file.path, fm => { fm.deploy = null; }); }
    await app.vault.trash(fileOf(p.file.path), false); new Notice(`${short(p.file.name)} → корзина`);
  });
}
function detailList(box, p) {
  const row = box.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:.6rem;align-items:center" } });
  button(row, "Открыть", e => openNote(p.file.path, e));
  const made = recs.filter(r => String(r.source ?? "").includes(p.file.name));
  if (made.length) { const b = row.createDiv({ attr: { style: "display:flex;gap:.25rem;flex-wrap:wrap" } }); made.forEach(t => chip(b, short(t.file.name), t.file.name, e => openNote(t.file.path, e))); }
}

// ── Шапка: создать + поиск ──
const root = dv.container.createDiv();
const top = root.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-bottom:.7rem;padding:.5rem .6rem;border-radius:8px;background:var(--background-secondary)" } });
const make = (label, tpl, folder, primary) => {
  const b = top.createEl("button", { text: label, attr: { style: BTN + ";font-weight:500" + (primary ? ON : ";background:var(--background-primary)") } });
  b.onclick = async () => {
    if (!T) return new Notice("Нужен включённый плагин Templater");
    await T.create_new_note_from_template(fileOf(`Шаблоны/Система задач/${tpl}.md`), folder ? fileOf(folder) : undefined, undefined, true);
  };
};
make("＋ Создать задачу", "Задача", tasksDir, true);
make("🐞 Создать баг", "Баг", tasksDir);
make("📋 Создать список задач", "Список задач", listsDir);
make("🚀 Создать деплой", "Деплой", deploysDir);
if (!project) make("➕ Новый проект", "Новый проект", null);

// Поиск по всему: задачи (и архив), деплои, списки. Enter — открыть первую.
const searchWrap = top.createDiv({ attr: { style: "margin-left:auto;position:relative;flex:1 1 16rem;max-width:26rem" } });
const search = searchWrap.createEl("input", { type: "search", attr: { placeholder: "🔎 Поиск: T-0012, отчёт, деплой… (Enter — открыть)", style: "width:100%" } });
const results = searchWrap.createDiv({ attr: { style: "display:none;position:absolute;left:0;right:0;top:110%;z-index:30;max-height:22rem;overflow:auto;padding:.3rem;border-radius:8px;border:1px solid var(--background-modifier-border);background:var(--background-primary);box-shadow:var(--shadow-s)" } });
const everything = [...recs, ...deploys, ...lists];
const norm = s => String(s ?? "").toLowerCase().replace(/ё/g, "е");
const matches = q => {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return everything.filter(p => { const hay = norm(`${p.file.name} ${p.status} ${p.branch ?? ""} ${[].concat(p.tags ?? []).join(" ")}`); return words.every(w => hay.includes(w)); })
    .sort((a, b) => b.file.name.localeCompare(a.file.name));
};
function showResults() {
  results.empty();
  if (!query) { results.style.display = "none"; return; }
  const found = matches(query).slice(0, 30);
  results.style.display = "block";
  if (!found.length) return results.createDiv({ text: "Ничего не найдено", attr: { style: "padding:.3rem .5rem;" + MUTED } });
  for (const p of found) {
    const it = results.createDiv({ attr: { style: "display:flex;gap:.5rem;align-items:center;padding:.3rem .5rem;border-radius:6px;cursor:pointer" } });
    it.createSpan({ text: p.file.name, attr: { style: "flex:1" } });
    const st = p.file.name.startsWith("D-") ? DSTATUS[p.status]?.[0] : STATUS[p.status];
    it.createSpan({ text: (archived(p) ? "🗄 " : "") + (st ?? ""), attr: { style: "font-size:.8em;white-space:nowrap;" + MUTED } });
    it.onmouseenter = () => it.style.background = "var(--background-modifier-hover)";
    it.onmouseleave = () => it.style.background = "";
    it.onmousedown = e => { e.preventDefault(); openNote(p.file.path, e); };
  }
}
search.oninput = () => { query = search.value.trim(); showResults(); };
search.onkeydown = e => {
  if (e.key === "Enter") { const f = matches(query)[0]; if (f) openNote(f.file.path, e); }
  if (e.key === "Escape") { search.value = query = ""; showResults(); }
};
search.onblur = () => setTimeout(() => { results.style.display = "none"; }, 150);
search.onfocus = () => showResults();

// Карточки-счётчики: клик — нужная вкладка с фильтром.
const head = root.createDiv({ attr: { style: "display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.8rem" } });
const stale = open.filter(isStale);
const overdue = open.filter(isOverdue);
const CARDS = [
  ...(overdue.length ? [{ n: overdue.length, label: "просрочено P1", tab: "tasks", f: "overdue", c: "var(--color-red)", alarm: true }] : []),
  { n: open.filter(p => p.type !== "bug").length, label: "задач открыто", tab: "tasks", f: "all" },
  { n: open.filter(p => p.type === "bug").length, label: "багов", tab: "tasks", f: "bugs", c: "var(--color-red)" },
  { n: open.filter(FILTERS[1].fn).length, label: "в работе", tab: "tasks", f: "work", c: "var(--color-blue)" },
  ...(stale.length ? [{ n: stale.length, label: "зависли", tab: "tasks", f: "stale", c: "var(--color-orange)" }] : []),
  { n: tabs[1].rows.length, label: "к деплою", tab: "ready", c: "var(--color-green)" },
  { n: plannedDeploys.length, label: "деплоев в плане", tab: "deploys" },
  { n: recs.filter(p => p.status === "deployed").length, label: "выкачено", tab: "done" },
];
for (const c of CARDS) {
  const card = head.createDiv({ attr: { title: c.alarm ? overdue.map(p => p.file.name).join("\n") : "", style: "cursor:pointer;min-width:6.5rem;padding:.45rem .7rem;border-radius:8px;" + (c.alarm
    ? "border:2px solid var(--color-red);background:rgba(var(--color-red-rgb),.15)" : "border:1px solid var(--background-modifier-border);background:var(--background-secondary)") } });
  card.createDiv({ text: String(c.n), attr: { style: `font-size:1.4em;font-weight:600;line-height:1.1;color:${c.n && c.c ? c.c : "var(--text-normal)"}` } });
  card.createDiv({ text: c.label, attr: { style: "font-size:.8em;" + MUTED } });
  card.onclick = () => { active = c.tab; save("tab", active); if (c.f) { filter = c.f; save("filter", filter); } showAll = false; render(); };
}

const bar = root.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;margin-bottom:.6rem;border-bottom:1px solid var(--background-modifier-border)" } });
const body = root.createDiv();
const statsBox = root.createDiv({ attr: { style: "margin-top:1.5rem" } });

function render() {
  bar.empty(); body.empty();
  for (const t of tabs) {
    const b = bar.createEl("div", { text: `${t.label} ${t.rows.length}` });
    b.setAttr("style", "cursor:pointer;padding:.35rem .8rem;margin-bottom:-1px;border-bottom:2px solid " + (t.key === active ? "var(--interactive-accent);font-weight:600;color:var(--text-normal)" : "transparent;color:var(--text-muted)"));
    b.onclick = () => { active = t.key; showAll = false; save("tab", active); render(); };
  }
  const tab = tabs.find(t => t.key === active);
  let rows = tab.rows;

  if (active === "tasks") {
    const chips = body.createDiv({ attr: { style: "display:flex;gap:.3rem;flex-wrap:wrap;margin-bottom:.5rem" } });
    for (const f of FILTERS) {
      const n = open.filter(f.fn).length;
      const c = chips.createEl("button", { text: `${f.label} ${n}` });
      c.setAttr("style", BTN + ";font-size:.85em;padding:.15rem .55rem" + (f.key === filter ? ON : "") + (f.key === "stale" && n ? ";border-color:var(--color-red)" : ""));
      c.onclick = () => { filter = f.key; showAll = false; save("filter", filter); render(); };
    }
    rows = rows.filter((FILTERS.find(f => f.key === filter) ?? FILTERS[0]).fn);
  }
  if (active === "done") {
    const panel = body.createDiv({ attr: { style: "display:flex;gap:.5rem;align-items:center;margin-bottom:.5rem;flex-wrap:wrap" } });
    panel.createSpan({ text: `В архиве: ${finished.filter(archived).length}. Закрытые задачи кнопкой уходят в Задачи/Архив/<месяц>/ — папка не разрастается, поиск и ссылки работают.`, attr: { style: "font-size:.85em;" + MUTED } });
    if (archivable.length) dangerButton(panel, `🗄 В архив (${archivable.length})`, archiveClosed);
  }
  if (active === "deploys") {
    const panel = body.createDiv({ attr: { style: "display:flex;gap:.5rem;align-items:center;margin-bottom:.5rem;flex-wrap:wrap" } });
    const na = deploys.filter(deployArchived).length;
    panel.createSpan({ text: `В архиве: ${na}. Когда деплоев больше ${DEPLOYS_KEEP}, выкаченные (кроме последних ${DEPLOYS_RECENT}) можно убрать в Деплои/Архив/<год>/.`, attr: { style: "font-size:.85em;" + MUTED } });
    if (deploysToArchive.length) dangerButton(panel, `🗄 Деплои в архив (${deploysToArchive.length})`, archiveDeploys);
  }
  if (!rows.length) { body.createEl("p", { text: "Пусто.", attr: { style: MUTED } }); return; }

  const cols = [...LAYOUT[active]];
  if (!project) cols.splice(cols.indexOf(cols.includes("title") ? "title" : "dname") + 1, 0, "project");
  const st = sort[active];
  rows = [...rows].sort(st && COLS[st.col]
    ? (a, b) => { const x = COLS[st.col].v(a), y = COLS[st.col].v(b); return (x > y ? 1 : x < y ? -1 : 0) * st.dir; }
    : DEFAULT_SORT[active]);
  const visible = showAll ? rows : rows.slice(0, LIMIT);
  const isReady = active === "ready";

  let countBtn = null;
  const refreshCount = () => countBtn && (countBtn.textContent = `🚀 Добавить отмеченные (${selected.size})`);
  if (isReady) {
    const panel = body.createDiv({ attr: { style: "display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-bottom:.5rem" } });
    const sel = panel.createEl("select", { attr: { style: S } });
    plannedDeploys.forEach(p => sel.createEl("option", { text: `${p.file.name} (${deployTasks(p).length})`, value: p.file.path }));
    sel.createEl("option", { text: "➕ Новый деплой", value: "__new" });
    countBtn = panel.createEl("button"); countBtn.setAttr("style", BTN);
    countBtn.onclick = () => addToDeploy([...selected], sel.value);
    refreshCount();
  }

  const table = body.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  hr.createEl("th");
  if (isReady) {
    const allCb = hr.createEl("th").createEl("input", { type: "checkbox", attr: { title: "Выбрать все на странице" } });
    allCb.checked = visible.every(p => selected.has(p.file.path));
    allCb.onchange = () => { visible.forEach(p => allCb.checked ? selected.add(p.file.path) : selected.delete(p.file.path)); render(); };
  }
  for (const c of cols) {
    const th = hr.createEl("th", { text: COLS[c].h + (st?.col === c ? (st.dir > 0 ? " ▲" : " ▼") : ""), attr: { style: "cursor:pointer;user-select:none", title: "Сортировать" } });
    th.onclick = () => { sort[active] = st?.col === c ? (st.dir > 0 ? { col: c, dir: -1 } : undefined) : { col: c, dir: 1 }; save("sort", sort); render(); };
  }
  const tb = table.createEl("tbody");
  for (const p of visible) {
    const isOpen = expanded.has(p.file.path);
    const tr = tb.createEl("tr");
    if (isOverdue(p)) tr.setAttr("style", "background:rgba(var(--color-red-rgb),.22);box-shadow:inset 3px 0 0 var(--color-red)");
    else if (isStale(p)) tr.setAttr("style", "background:rgba(var(--color-red-rgb),.12)");
    const tog = tr.createEl("td", { text: isOpen ? "▾" : "▸", attr: { title: "Управление", style: "cursor:pointer;width:1.2rem;color:var(--text-muted)" } });
    tog.onclick = () => { isOpen ? expanded.delete(p.file.path) : expanded.add(p.file.path); save("expanded", [...expanded]); render(); };
    if (isReady) {
      const cb = tr.createEl("td").createEl("input", { type: "checkbox" });
      cb.checked = selected.has(p.file.path);
      cb.onchange = () => { cb.checked ? selected.add(p.file.path) : selected.delete(p.file.path); refreshCount(); };
    }
    for (const c of cols) COLS[c].cell(tr.createEl("td"), p);
    if (isOpen) {
      const td = tb.createEl("tr").createEl("td", { attr: { colspan: String(cols.length + 1 + (isReady ? 1 : 0)) } });
      const box = td.createDiv({ attr: { style: "padding:.6rem .8rem;margin:.1rem 0 .4rem;border-left:3px solid var(--interactive-accent);border-radius:6px;background:var(--background-secondary)" } });
      (active === "deploys" ? detailDeploy : active === "lists" ? detailList : detailTask)(box, p);
    }
  }
  if (rows.length > LIMIT) {
    const more = body.createEl("button", { text: showAll ? "Свернуть" : `Показать все (${rows.length})` });
    more.setAttr("style", BTN + ";margin-top:.4rem");
    more.onclick = () => { showAll = !showAll; render(); };
  }
}

// ── Статистика ──
function bars(el, title, items, color = "var(--interactive-accent)") {
  const box = el.createDiv({ attr: { style: "flex:1 1 18rem;padding:.6rem .8rem;border-radius:8px;border:1px solid var(--background-modifier-border)" } });
  box.createDiv({ text: title, attr: { style: "font-weight:600;margin-bottom:.4rem" } });
  if (!items.length) return box.createDiv({ text: "Пока нет данных", attr: { style: "font-size:.85em;" + MUTED } });
  const max = Math.max(1, ...items.map(i => i.n));
  for (const i of items) {
    const r = box.createDiv({ attr: { style: "display:flex;align-items:center;gap:.5rem;font-size:.85em;margin:.15rem 0" } });
    r.createDiv({ text: i.label, attr: { style: "width:8rem;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" + MUTED } });
    const track = r.createDiv({ attr: { style: "flex:1;height:.7rem;border-radius:4px;background:var(--background-modifier-hover)" } });
    track.createDiv({ attr: { style: `height:100%;width:${(i.n / max) * 100}%;border-radius:4px;background:${i.c ?? color}` } });
    r.createDiv({ text: String(i.n), attr: { style: "width:2rem;text-align:right" } });
  }
}
function renderStats() {
  statsBox.createEl("h3", { text: "📊 Статистика" });
  const leads = recs.map(p => [mom(p.created), mom(p.done)]).filter(([a, b]) => a.isValid() && b.isValid()).map(([a, b]) => b.diff(a, "days"));
  const avg = leads.length ? (leads.reduce((s, x) => s + x, 0) / leads.length).toFixed(1) : "—";
  const bugs = recs.filter(p => p.type === "bug").length;
  statsBox.createDiv({ text: `Всего записей: ${recs.length} (задач ${recs.length - bugs}, багов ${bugs}) · в архиве ${recs.filter(archived).length} · деплоев: ${deploys.length} · от создания до готовности в среднем ${avg} дн.`, attr: { style: "margin-bottom:.6rem;" + MUTED } });
  const grid = statsBox.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:.8rem" } });
  bars(grid, "По статусам", [...TASK_STATUSES, "deployed"].map(s => ({ label: STATUS[s], n: recs.filter(p => p.status === s).length })).filter(i => i.n));
  // Последние 8 недель: создано / закрыто (недели без движения пропускаются).
  const weeks = [...Array(8)].map((_, i) => moment().startOf("isoWeek").subtract(7 - i, "weeks"));
  const inWeek = (v, w) => { const m = mom(v); return m.isValid() && !m.isBefore(w) && m.isBefore(w.clone().add(1, "week")); };
  const wk = [];
  for (const w of weeks) {
    const c = recs.filter(p => inWeek(p.created, w)).length, z = recs.filter(p => inWeek(p.done, w)).length;
    if (c + z) wk.push({ label: `${w.format("DD.MM")} создано`, n: c, c: "var(--color-blue)" }, { label: `${w.format("DD.MM")} закрыто`, n: z, c: "var(--color-green)" });
  }
  bars(grid, "По неделям", wk);
  bars(grid, "Кто делает", Object.entries(WHO).map(([k, v]) => ({ label: v, n: recs.filter(p => p.executor === k).length })).filter(i => i.n), "var(--color-purple)");
  const months = {};
  for (const p of deploys) { const m = mom(p.deployed); if (m.isValid()) months[m.format("YYYY-MM")] = (months[m.format("YYYY-MM")] ?? 0) + 1; }
  bars(grid, "Деплоев по месяцам", Object.entries(months).sort().slice(-6).map(([k, n]) => ({ label: k, n })), "var(--color-orange)");
}

render();
renderStats();
