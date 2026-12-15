// Бэклог системы задач: dv.view("Системное/views/backlog", { project: "nexus" }).
// Без project — все проекты (колонка «Проект» и кнопка «Новый проект»).
// Вкладки: Задачи (с фильтрами) · Готово к деплою · Деплои · Списки · Завершённые.
// В таблице: сортировка по клику на заголовок, статус / кто / приоритет — выпадающими списками,
// название — по ✎. Зависшие (в работе > STALE_DAYS) подсвечены и стоят первыми.
const LIMIT = 15;
const STALE_DAYS = 7;
const project = input?.project ?? null;
const T = app.plugins.plugins["templater-obsidian"]?.templater;
const tasksDir = project ? `${project}/Задачи/Задачи` : null;
const listsDir = project ? `${project}/Задачи/Списки` : null;
const deploysDir = project ? `${project}/Задачи/Деплои` : null;

// ── Данные ──
// Только заметки прямо в папке: report.md / diagnosis.md из подпапок (отчёты прогонов) — не записи.
const inDir = (p, part) => p.file.folder.endsWith(part.slice(0, -1)) && (!project || p.file.path.startsWith(project + "/"));
const pages = dv.pages().where(p => ["/Задачи/Задачи/", "/Задачи/Списки/", "/Задачи/Деплои/"].some(x => inDir(p, x))).array();
const recs = pages.filter(p => p.file.path.includes("/Задачи/Задачи/"));
const lists = pages.filter(p => p.file.path.includes("/Задачи/Списки/"));
const deploys = pages.filter(p => p.file.path.includes("/Задачи/Деплои/"));

const hasCode = p => [].concat(p.repos ?? []).length > 0;
const awaitingDeploy = p => p.status === "done" && hasCode(p);
const closed = p => ["done", "deployed", "cancelled"].includes(p.status);
const open = recs.filter(p => !closed(p));
const finished = recs.filter(p => closed(p) && !awaitingDeploy(p));
const today = moment().startOf("day");
const ageDays = p => { const u = p.updated?.toFormat ? moment(p.updated.toISODate()) : moment(String(p.updated ?? "")); return u.isValid() ? today.diff(u, "days") : 0; };
const isStale = p => ["in-progress", "review", "blocked"].includes(p.status) && ageDays(p) > STALE_DAYS;
const d = v => (v && v.toFormat ? v.toFormat("dd.MM.yyyy") : String(v ?? ""));
const projOf = p => p.project ?? p.file.path.split("/Задачи/")[0];
const linkName = v => String(v?.path ?? v ?? "").split("/").pop().replace(/\.md$/, "").replace(/[\[\]"]/g, "");
const deployTasks = dep => [...new Set([...recs.filter(r => linkName(r.deploy) === dep.file.name).map(r => r.file.name),
  ...[].concat(dep.tasks ?? []).map(linkName)])].map(n => n.split(" ")[0]).sort();
const plannedDeploys = deploys.filter(p => p.status === "planned").sort((a, b) => a.file.name.localeCompare(b.file.name));

const STATUS = { todo: "⚪ todo", "in-progress": "🔵 в работе", review: "🟣 проверка", blocked: "🔴 blocked", done: "✅ готова", deployed: "🚀 выкачена", cancelled: "❌ не сделана", planned: "📝 план", "rolled-back": "↩ откат", new: "🆕 новый", "разобран": "🗂 разобран" };
const DSTATUS = { planned: ["📝 план", "var(--color-blue)"], "in-progress": ["⏳ выкатывается", "var(--color-yellow)"], done: ["✅ выкачен", "var(--color-green)"], blocked: ["⛔ стоп", "var(--color-red)"], "rolled-back": ["↩ откат", "var(--color-orange)"] };
const reportOf = p => { const f = app.vault.getAbstractFileByPath(`${p.file.folder.replace(/Деплои$/, "Отчёты деплоев")}/${p.file.name}/report.md`); return f?.path ?? null; };
const recByShort = id => recs.find(r => r.file.name.split(" ")[0] === id);
const TASK_STATUSES = ["todo", "in-progress", "review", "blocked", "done", "cancelled"];
const WHO = { ai: "🤖 ИИ", "ai+human": "🤖+🧑", human: "🧑 человек" };
const PRIO = ["P1", "P2", "P3"];

// Фильтры вкладки «Задачи».
const FILTERS = [
  { key: "all", label: "Все", fn: () => true },
  { key: "work", label: "🔥 В работе", fn: p => ["in-progress", "review", "blocked"].includes(p.status) },
  { key: "stale", label: "⏰ Зависшие", fn: isStale },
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
let sort = load("sort", {});            // { [tab]: { col, dir } }
let showAll = false;
const selected = new Set();

// ── Правки прямо из таблицы ──
const now = () => moment().format("YYYY-MM-DD");
async function setFm(path, mutate) {
  await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(path), fm => { mutate(fm); fm.updated = now(); });
}
async function setStatus(p, status) {
  await setFm(p.file.path, fm => {
    fm.status = status;
    if (["done", "cancelled"].includes(status) && !fm.done) fm.done = now();
    if (!["done", "cancelled", "deployed"].includes(status)) fm.done = null;
  });
  if (status === "cancelled") new Notice(`${p.id}: закрыта как не сделанная. Причину можно дописать в «Журнал».`);
}
async function rename(p, title) {
  title = title.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
  if (!title) return;
  const f = app.vault.getAbstractFileByPath(p.file.path);
  const id = p.id ?? p.file.name.split(" ")[0];
  await app.vault.process(f, s => s.replace(/^# .*$/m, `# ${id} ${title}`));
  await app.fileManager.renameFile(f, `${f.parent.path}/${id} ${title}.md`);   // ссылки обновятся сами
}
async function setDeployTasks(path, mutate) {
  await setFm(path, fm => { const s = new Set([].concat(fm.tasks ?? []).map(linkName)); mutate(s); fm.tasks = [...s].sort().map(n => `[[${n}]]`); });
}
async function addToDeploy(paths, target) {
  if (!paths.length) return new Notice("Отметь задачи флажками");
  if (target === "__new") {
    window.__deploySelection = paths;
    const dir = deploysDir ?? `${projOf(recs.find(r => r.file.path === paths[0]))}/Задачи/Деплои`;
    return T.create_new_note_from_template(app.vault.getAbstractFileByPath("Шаблоны/Система задач/Деплой.md"), app.vault.getAbstractFileByPath(dir), undefined, true);
  }
  const dep = plannedDeploys.find(p => p.file.path === target);
  for (const path of paths) {
    const task = recs.find(r => r.file.path === path);
    const old = plannedDeploys.find(p => p.file.name === linkName(task.deploy));
    if (old && old !== dep) await setDeployTasks(old.file.path, s => s.delete(task.file.name));
    await setFm(path, fm => { fm.deploy = `[[${dep.file.name}]]`; });
  }
  await setDeployTasks(dep.file.path, s => paths.forEach(p => s.add(recs.find(r => r.file.path === p).file.name)));
  new Notice(`Добавлено в ${dep.file.name}: ${paths.length}`);
  selected.clear();
}

// ── Колонки: заголовок, значение для сортировки, отрисовка ячейки ──
const S = "padding:.1rem .2rem;border-radius:4px;border:1px solid var(--background-modifier-border);background:var(--background-primary)";
function select(td, value, options, labels, onChange) {
  const s = td.createEl("select", { attr: { style: S } });
  if (!options.includes(value)) s.createEl("option", { text: labels[value] ?? value ?? "—", value: value ?? "" });
  options.forEach(o => s.createEl("option", { text: labels[o] ?? o, value: o }));
  s.value = value ?? "";
  s.onchange = () => onChange(s.value);
}
function titleCell(td, p) {
  const a = td.createEl("a", { text: p.file.name, cls: "internal-link", href: p.file.path });
  a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(p.file.path, "", e.ctrlKey || e.metaKey); };
  if (!p.id) return;
  const pen = td.createEl("span", { text: " ✎", attr: { title: "Переименовать", style: "cursor:pointer;opacity:.5" } });
  pen.onclick = () => {
    td.empty();
    const inp = td.createEl("input", { type: "text", value: p.file.name.replace(/^[TB]-\d+\s*/, ""), attr: { style: "width:100%" } });
    inp.focus(); inp.select();
    inp.onkeydown = e => { if (e.key === "Enter") rename(p, inp.value); if (e.key === "Escape") render(); };
    inp.onblur = () => render();
  };
}
const prioN = p => ({ P1: 1, P2: 2, P3: 3 })[p.priority] ?? 9;
const COLS = {
  title:   { h: "Запись", v: p => p.file.name, cell: (td, p) => titleCell(td, p) },
  type:    { h: "", v: p => p.type, cell: (td, p) => td.setText(p.type === "bug" ? "🐞" : "📝") },
  project: { h: "Проект", v: projOf, cell: (td, p) => td.setText(projOf(p)) },
  status:  { h: "Статус", v: p => TASK_STATUSES.indexOf(p.status), cell: (td, p) => select(td, p.status, TASK_STATUSES, STATUS, v => setStatus(p, v)) },
  who:     { h: "Кто", v: p => p.executor, cell: (td, p) => select(td, p.executor, Object.keys(WHO), WHO, v => setFm(p.file.path, fm => { fm.executor = v; })) },
  prio:    { h: "P", v: prioN, cell: (td, p) => select(td, p.priority, PRIO, {}, v => setFm(p.file.path, fm => { fm.priority = v; })) },
  repos:   { h: "Репо", v: p => [].concat(p.repos ?? []).join(), cell: (td, p) => td.setText([].concat(p.repos ?? []).map(r => r.replace(/^nexus_/, "")).join("+") || "—") },
  updated: { h: "Обновлена", v: p => String(p.updated ?? ""), cell: (td, p) => td.setText(isStale(p) ? `⏰ ${ageDays(p)} дн.` : d(p.updated)) },
  indeploy:{ h: "В деплое", v: p => linkName(p.deploy), cell: (td, p) => td.setText(linkName(p.deploy).split(" ")[0] || "—") },
  doneAt:  { h: "Дата", v: p => String(p.done ?? p.updated ?? ""), cell: (td, p) => td.setText(d(p.done ?? p.updated)) },
  result:  { h: "Итог", v: p => p.status, cell: (td, p) => select(td, p.status, TASK_STATUSES.concat("deployed"), STATUS, v => setStatus(p, v)) },
  dstatus: { h: "Статус", v: p => p.status, cell: (td, p) => td.setText(STATUS[p.status] ?? p.status ?? "") },
  dstate:  { h: "Статус", v: p => p.status, cell: (td, p) => { const [t, c] = DSTATUS[p.status] ?? [p.status ?? "—", "var(--text-muted)"];
    td.createEl("span", { text: t, attr: { style: `white-space:nowrap;padding:.05rem .5rem;border-radius:999px;font-size:.85em;border:1px solid ${c};color:${c}` } }); } },
  dname:   { h: "Деплой", v: p => p.file.name, cell: (td, p) => { const a = td.createEl("a", { text: p.file.name.replace(/ Деплой /, " · "), cls: "internal-link", href: p.file.path });
    a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(p.file.path, "", e.ctrlKey || e.metaKey); }; } },
  report:  { h: "Отчёт", v: p => reportOf(p) ? 1 : 0, cell: (td, p) => { const r = reportOf(p); if (!r) return td.setText("—");
    const a = td.createEl("a", { text: "📄 отчёт", cls: "internal-link", href: r }); a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(r, "", e.ctrlKey || e.metaKey); }; } },
  // Состав деплоя — по полю deploy в задачах (главный источник) плюс список tasks самого деплоя.
  dtasks:  { h: "Задачи", v: p => deployTasks(p).length, cell: (td, p) => {
    const ids = deployTasks(p); if (!ids.length) return td.setText("—");
    const box = td.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;gap:.25rem" } });
    for (const id of ids) {
      const t = recByShort(id);
      const chip = box.createEl("span", { text: (t?.type === "bug" ? "🐞 " : "") + id, attr: { title: t?.file.name ?? id,
        style: "cursor:pointer;font-size:.8em;padding:0 .4rem;border-radius:4px;background:var(--background-modifier-hover)" } });
      if (t) chip.onclick = e => app.workspace.openLinkText(t.file.path, "", e.ctrlKey || e.metaKey);
    }
    box.createEl("span", { text: `${ids.length}`, attr: { style: "font-size:.8em;color:var(--text-faint);margin-left:.2rem" } });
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
// Сортировка по умолчанию: зависшие первыми, потом приоритет, потом свежие.
const DEFAULT_SORT = {
  tasks: (a, b) => (isStale(b) - isStale(a)) || (prioN(a) - prioN(b)) || String(b.updated ?? "").localeCompare(String(a.updated ?? "")),
  ready: (a, b) => (prioN(a) - prioN(b)) || String(b.done ?? "").localeCompare(String(a.done ?? "")),
  deploys: (a, b) => ((a.status === "done") - (b.status === "done")) || b.file.name.localeCompare(a.file.name),
  lists: (a, b) => String(b.created ?? "").localeCompare(String(a.created ?? "")),
  done: (a, b) => String(b.done ?? b.updated ?? "").localeCompare(String(a.done ?? a.updated ?? "")),
};

// ── Отрисовка ──
const root = dv.container.createDiv();
const BTN = "border:1px solid var(--background-modifier-border);border-radius:6px;padding:.3rem .7rem;cursor:pointer;background:var(--background-secondary)";
const ON = ";background:var(--interactive-accent);color:var(--text-on-accent)";

const head = root.createDiv({ attr: { style: "display:flex;gap:.5rem;flex-wrap:wrap;align-items:stretch;margin-bottom:.8rem" } });
const stale = open.filter(isStale);
const CARDS = [
  { n: open.filter(p => p.type !== "bug").length, label: "задач открыто", tab: "tasks", f: "all" },
  { n: open.filter(p => p.type === "bug").length, label: "багов", tab: "tasks", f: "bugs", c: "var(--color-red)" },
  { n: open.filter(FILTERS[1].fn).length, label: "в работе", tab: "tasks", f: "work", c: "var(--color-blue)" },
  ...(stale.length ? [{ n: stale.length, label: "зависли", tab: "tasks", f: "stale", c: "var(--color-orange)" }] : []),
  { n: tabs[1].rows.length, label: "к деплою", tab: "ready", c: "var(--color-green)" },
  { n: plannedDeploys.length, label: "деплоев в плане", tab: "deploys" },
  { n: recs.filter(p => p.status === "deployed").length, label: "выкачено", tab: "done" },
];
for (const c of CARDS) {
  const card = head.createDiv({ attr: { style: "cursor:pointer;min-width:6.5rem;padding:.45rem .7rem;border-radius:8px;border:1px solid var(--background-modifier-border);background:var(--background-secondary)" } });
  card.createDiv({ text: String(c.n), attr: { style: `font-size:1.4em;font-weight:600;line-height:1.1;color:${c.n && c.c ? c.c : "var(--text-normal)"}` } });
  card.createDiv({ text: c.label, attr: { style: "font-size:.8em;color:var(--text-muted)" } });
  card.onclick = () => { active = c.tab; save("tab", active); if (c.f) { filter = c.f; save("filter", filter); } showAll = false; render(); };
}
// «Создать» — одна кнопка с меню: случайный клик ничего не создаёт.
const createWrap = head.createDiv({ attr: { style: "margin-left:auto;position:relative;align-self:center" } });
const createBtn = createWrap.createEl("button", { text: "➕ Создать ▾", attr: { title: "Новая задача, баг, список или деплой" } });
const menu = createWrap.createDiv({ attr: { style: "display:none;position:absolute;right:0;top:110%;z-index:20;min-width:15rem;padding:.3rem;border-radius:8px;border:1px solid var(--background-modifier-border);background:var(--background-primary);box-shadow:var(--shadow-s)" } });
createBtn.onclick = e => { e.stopPropagation(); menu.style.display = menu.style.display === "none" ? "block" : "none"; };
document.addEventListener("click", () => { menu.style.display = "none"; });
const make = (label, hint, tpl, folder) => {
  const it = menu.createDiv({ attr: { style: "padding:.35rem .5rem;border-radius:6px;cursor:pointer" } });
  it.createDiv({ text: label });
  it.createDiv({ text: hint, attr: { style: "font-size:.8em;color:var(--text-muted)" } });
  it.onmouseenter = () => it.style.background = "var(--background-modifier-hover)";
  it.onmouseleave = () => it.style.background = "";
  it.onclick = async () => {
    menu.style.display = "none";
    if (!T) return new Notice("Нужен включённый плагин Templater");
    await T.create_new_note_from_template(app.vault.getAbstractFileByPath(`Шаблоны/Система задач/${tpl}.md`),
      folder ? app.vault.getAbstractFileByPath(folder) : undefined, undefined, true);
  };
};
make("📝 Задача", "новая фича / работа (T-NNNN)", "Задача", tasksDir);
make("🐞 Баг", "что-то сломано (B-NNNN)", "Баг", tasksDir);
make("📋 Список задач", "черновик: ИИ разберёт в задачи", "Список задач", listsDir);
make("🚀 Деплой", "пустой D-NNNN; обычно создаётся сам", "Деплой", deploysDir);
if (!project) make("➕ Новый проект", "папка проекта с бэклогом", "Новый проект", null);

const bar = root.createDiv({ attr: { style: "display:flex;flex-wrap:wrap;margin-bottom:.6rem;border-bottom:1px solid var(--background-modifier-border)" } });
const body = root.createDiv();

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
  if (!rows.length) { body.createEl("p", { text: "Пусто.", attr: { style: "color:var(--text-muted)" } }); return; }

  const cols = [...LAYOUT[active]];
  if (!project) cols.splice(cols.indexOf("title") + 1, 0, "project");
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
    plannedDeploys.forEach(p => sel.createEl("option", { text: `${p.file.name} (${[].concat(p.tasks ?? []).length})`, value: p.file.path }));
    sel.createEl("option", { text: "➕ Новый деплой", value: "__new" });
    countBtn = panel.createEl("button"); countBtn.setAttr("style", BTN);
    countBtn.onclick = () => addToDeploy([...selected], sel.value);
    refreshCount();
  }

  const table = body.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  if (isReady) {
    const all = hr.createEl("th").createEl("input", { type: "checkbox", attr: { title: "Выбрать все на странице" } });
    all.checked = visible.every(p => selected.has(p.file.path));
    all.onchange = () => { visible.forEach(p => all.checked ? selected.add(p.file.path) : selected.delete(p.file.path)); render(); };
  }
  for (const c of cols) {
    const th = hr.createEl("th", { text: COLS[c].h + (st?.col === c ? (st.dir > 0 ? " ▲" : " ▼") : ""), attr: { style: "cursor:pointer;user-select:none", title: "Сортировать" } });
    th.onclick = () => {
      sort[active] = st?.col === c ? (st.dir > 0 ? { col: c, dir: -1 } : undefined) : { col: c, dir: 1 };   // ▲ → ▼ → как было
      save("sort", sort); render();
    };
  }
  const tb = table.createEl("tbody");
  for (const p of visible) {
    const tr = tb.createEl("tr");
    if (isStale(p)) tr.setAttr("style", "background:rgba(var(--color-red-rgb),.12)");
    if (isReady) {
      const cb = tr.createEl("td").createEl("input", { type: "checkbox" });
      cb.checked = selected.has(p.file.path);
      cb.onchange = () => { cb.checked ? selected.add(p.file.path) : selected.delete(p.file.path); refreshCount(); };
    }
    for (const c of cols) COLS[c].cell(tr.createEl("td"), p);
  }
  if (rows.length > LIMIT) {
    const more = body.createEl("button", { text: showAll ? "Свернуть" : `Показать все (${rows.length})` });
    more.setAttr("style", BTN + ";margin-top:.4rem");
    more.onclick = () => { showAll = !showAll; render(); };
  }
}
render();
