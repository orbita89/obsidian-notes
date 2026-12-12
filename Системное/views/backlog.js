// Бэклог системы задач: dv.view("Системное/views/backlog", { project: "nexus" }).
// Без project — все проекты (колонка «Проект» и кнопка «Новый проект»).
// Вкладки со счётчиками, по LIMIT строк + «Показать все», выбранная вкладка запоминается.
const LIMIT = 15;
const project = input?.project ?? null;
const T = app.plugins.plugins["templater-obsidian"]?.templater;
const tasksDir = project ? `${project}/Задачи/Задачи` : null;
const listsDir = project ? `${project}/Задачи/Списки` : null;

const inDir = (p, part) => p.file.path.includes(part) && (!project || p.file.path.startsWith(project + "/"));
const pages = dv.pages().where(p => inDir(p, "/Задачи/Задачи/") || inDir(p, "/Задачи/Списки/") || inDir(p, "/Задачи/Деплои/")).array();
const recs = pages.filter(p => p.file.path.includes("/Задачи/Задачи/"));
const lists = pages.filter(p => p.file.path.includes("/Задачи/Списки/"));
const deploys = pages.filter(p => p.file.path.includes("/Задачи/Деплои/"));
// done = завершена (с кодом — ждёт деплоя), deployed = выкачена на прод.
const hasCode = p => [].concat(p.repos ?? []).length > 0;
const awaitingDeploy = p => p.status === "done" && hasCode(p);
const closed = p => ["done", "deployed", "cancelled"].includes(p.status);
const archived = p => closed(p) && !awaitingDeploy(p);
const open = recs.filter(p => !closed(p));
const prio = p => String(p.priority ?? "P9");
const byPrio = (a, b) => prio(a).localeCompare(prio(b)) || String(b.updated ?? "").localeCompare(String(a.updated ?? ""));
const byDone = (a, b) => String(b.done ?? b.updated ?? "").localeCompare(String(a.done ?? a.updated ?? ""));
// Даты: Dataview отдаёт DateTime — показываем как 12.12.2026.
const d = v => (v && v.toFormat ? v.toFormat("dd.MM.yyyy") : String(v ?? ""));
const projOf = p => p.project ?? p.file.path.split("/Задачи/")[0];

const tabs = [
  { key: "work", label: "🔥 В работе", rows: open.filter(p => ["in-progress", "review", "blocked"].includes(p.status)).sort(byPrio) },
  { key: "tasks", label: "📝 Задачи", rows: open.filter(p => p.type === "task").sort(byPrio) },
  { key: "bugs", label: "🐞 Баги", rows: open.filter(p => p.type === "bug").sort(byPrio) },
  { key: "ai", label: "🤖 Для ИИ", rows: open.filter(p => p.status === "todo" && p.executor === "ai").sort(byPrio) },
  { key: "human", label: "🧑 Нужен человек", rows: open.filter(p => p.executor && p.executor !== "ai").sort(byPrio) },
  { key: "ready", label: "🟢 Готово к деплою", rows: recs.filter(awaitingDeploy).sort(byDone) },
  { key: "deploys", label: "🚀 Деплои", rows: [...deploys].sort((a, b) => String(b.file.name).localeCompare(String(a.file.name))), isDeploy: true },
  { key: "lists", label: "📋 Списки", rows: [...lists].sort((a, b) => String(b.created ?? "").localeCompare(String(a.created ?? ""))), isList: true },
  // Завершённые: выкаченные на прод, завершённые без кода (нечего деплоить) и отменённые.
  // Растёт бесконечно — поэтому лимит + «Показать все».
  { key: "done", label: "✅ Завершённые", rows: recs.filter(archived).sort(byDone), isDone: true },
];

const STATUS = { deployed: "🚀 выкачена", planned: "📝 план", "rolled-back": "↩ откат", todo: "⚪ todo", "in-progress": "🔵 в работе", review: "🟣 проверка", blocked: "🔴 blocked", done: "✅ готова", cancelled: "⚫ отменена", new: "🆕 новый", "разобран": "🗂 разобран" };
const WHO = { ai: "🤖", "ai+human": "🤖+🧑", human: "🧑" };

const root = dv.container.createDiv();
const css = "border:1px solid var(--background-modifier-border);border-radius:6px;padding:.3rem .7rem;cursor:pointer;background:var(--background-secondary)";

// Кнопки создания.
const btns = root.createDiv({ attr: { style: "display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem" } });
const make = (label, tpl, folder) => {
  const b = btns.createEl("button", { text: label });
  b.onclick = async () => {
    if (!T) return new Notice("Нужен включённый плагин Templater");
    const t = app.vault.getAbstractFileByPath(`Шаблоны/Система задач/${tpl}.md`);
    const f = folder ? app.vault.getAbstractFileByPath(folder) : undefined;
    await T.create_new_note_from_template(t, f, undefined, true);
  };
};
make("✅ Задача", "Задача", tasksDir);
make("🐞 Баг", "Баг", tasksDir);
make("📋 Список задач", "Список задач", listsDir);
make("🚀 Деплой", "Деплой", project ? `${project}/Задачи/Деплои` : null);
if (!project) make("➕ Новый проект", "Новый проект", null);

root.createEl("div", {
  text: `Открыто: ${open.filter(p => p.type === "task").length} задач, ${open.filter(p => p.type === "bug").length} багов · ` +
    `🤖 ждут ИИ: ${tabs[3].rows.length} · 🧑 ждут человека: ${tabs[4].rows.length} · 🟢 к деплою: ${tabs[5].rows.length} · 🚀 выкачено: ${recs.filter(p => p.status === "deployed").length}`,
  attr: { style: "color:var(--text-muted);margin-bottom:.5rem" },
});

// Вкладки.
const KEY = `backlog-tab:${project ?? "*"}`;
let active = (() => { try { return localStorage.getItem(KEY) ?? "work"; } catch { return "work"; } })();
if (!tabs.some(t => t.key === active)) active = "work";
let showAll = false;
const bar = root.createDiv({ attr: { style: "display:flex;gap:.3rem;flex-wrap:wrap;margin-bottom:.5rem" } });
const body = root.createDiv();

const link = (parent, p) => {
  const a = parent.createEl("a", { text: p.file.name, cls: "internal-link", href: p.file.path });
  a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(p.file.path, "", e.ctrlKey || e.metaKey); };
};

// ── Назначение завершённых задач в деплой (вкладка «Готово к деплою») ──
const linkName = v => String(v?.path ?? v ?? "").split("/").pop().replace(/\.md$/, "").replace(/[\[\]"]/g, "");
const plannedDeploys = deploys.filter(p => p.status === "planned").sort((a, b) => a.file.name.localeCompare(b.file.name));
const selected = new Set();   // пути отмеченных задач

async function setTaskDeploy(taskPath, deployName) {
  const f = app.vault.getAbstractFileByPath(taskPath);
  await app.fileManager.processFrontMatter(f, fm => { fm.deploy = deployName ? `[[${deployName}]]` : null; fm.updated = moment().format("YYYY-MM-DD"); });
}
async function setDeployTasks(deployPath, mutate) {
  const f = app.vault.getAbstractFileByPath(deployPath);
  await app.fileManager.processFrontMatter(f, fm => {
    const names = new Set([].concat(fm.tasks ?? []).map(linkName));
    mutate(names);
    fm.tasks = [...names].sort().map(n => `[[${n}]]`);
    fm.updated = moment().format("YYYY-MM-DD");
  });
}
async function addToDeploy(paths, target) {
  if (!paths.length) return new Notice("Отметь задачи флажками");
  if (target === "__new") {
    // Новый деплой: шаблон возьмёт отмеченные задачи вместо выбора из списка.
    window.__deploySelection = paths;
    const t = app.vault.getAbstractFileByPath("Шаблоны/Система задач/Деплой.md");
    return T.create_new_note_from_template(t, app.vault.getAbstractFileByPath(`${project ?? projOf(recs.find(r => r.file.path === paths[0]))}/Задачи/Деплои`), undefined, true);
  }
  const dep = plannedDeploys.find(p => p.file.path === target);
  for (const path of paths) {
    const task = recs.find(r => r.file.path === path);
    const old = linkName(task.deploy);
    const oldDep = plannedDeploys.find(p => p.file.name === old);
    if (oldDep && oldDep !== dep) await setDeployTasks(oldDep.file.path, s => s.delete(task.file.name));   // перенос из другого деплоя
    await setTaskDeploy(path, dep.file.name);
  }
  await setDeployTasks(dep.file.path, s => paths.forEach(p => s.add(recs.find(r => r.file.path === p).file.name)));
  new Notice(`Добавлено в ${dep.file.name}: ${paths.length}`);
  selected.clear();
}

function render() {
  bar.empty(); body.empty();
  for (const t of tabs) {
    const b = bar.createEl("button", { text: `${t.label} ${t.rows.length}` });
    b.setAttr("style", css + (t.key === active ? ";background:var(--interactive-accent);color:var(--text-on-accent)" : ""));
    b.onclick = () => { active = t.key; showAll = false; try { localStorage.setItem(KEY, active); } catch {} render(); };
  }
  const tab = tabs.find(t => t.key === active);
  if (!tab.rows.length) { body.createEl("p", { text: "Пусто.", attr: { style: "color:var(--text-muted)" } }); return; }
  const isReady = tab.key === "ready";
  const cols = tab.isDeploy ? ["Деплой", "Статус", "Задачи", "Выкачен"]
    : tab.isList ? ["Список", "Статус", "Задач", "Создан"]
    : tab.isDone ? ["Запись", "Тип", "Итог", "Деплой", "Дата"]
    : isReady ? ["Запись", "Репо", "P", "В деплое", "Готова"]
    : ["Запись", "Статус", "Кто", "P", "Обновлена"];
  if (!project) cols.splice(1, 0, "Проект");
  const rows = showAll ? tab.rows : tab.rows.slice(0, LIMIT);

  // Панель назначения: [деплой ▾] [Добавить N] — только на «Готово к деплою».
  let countBtn = null;
  const refreshCount = () => countBtn && (countBtn.textContent = `🚀 Добавить отмеченные (${selected.size})`);
  if (isReady) {
    const panel = body.createDiv({ attr: { style: "display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-bottom:.5rem" } });
    const sel = panel.createEl("select", { attr: { style: "padding:.25rem" } });
    for (const p of plannedDeploys) sel.createEl("option", { text: `${p.file.name} (${[].concat(p.tasks ?? []).length})`, value: p.file.path });
    sel.createEl("option", { text: "➕ Новый деплой", value: "__new" });
    countBtn = panel.createEl("button");
    countBtn.setAttr("style", css);
    countBtn.onclick = () => addToDeploy([...selected], sel.value);
    refreshCount();
    panel.createEl("span", { text: "Деплой можно собрать по частям: отметь нужные и добавь, остальные останутся ждать.",
      attr: { style: "color:var(--text-muted);font-size:.85em" } });
  }

  const table = body.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  if (isReady) {
    const all = hr.createEl("th").createEl("input", { type: "checkbox", attr: { title: "Выбрать все на странице" } });
    all.checked = rows.length > 0 && rows.every(p => selected.has(p.file.path));
    all.onchange = () => { rows.forEach(p => all.checked ? selected.add(p.file.path) : selected.delete(p.file.path)); render(); };
  }
  cols.forEach(c => hr.createEl("th", { text: c }));
  const tb = table.createEl("tbody");
  for (const p of rows) {
    const tr = tb.createEl("tr");
    if (isReady) {
      const cb = tr.createEl("td").createEl("input", { type: "checkbox" });
      cb.checked = selected.has(p.file.path);
      cb.onchange = () => { cb.checked ? selected.add(p.file.path) : selected.delete(p.file.path); refreshCount(); };
    }
    link(tr.createEl("td"), p);
    if (!project) tr.createEl("td", { text: projOf(p) });
    const cells = isReady
      ? [[].concat(p.repos ?? []).map(r => r.replace("nexus_", "")).join("+"), p.priority ?? "",
         linkName(p.deploy) ? linkName(p.deploy).split(" ")[0] : "—", d(p.done ?? p.updated)]
      : tab.isDeploy
      ? [STATUS[p.status] ?? p.status ?? "", [].concat(p.tasks ?? []).map(l => String(l.path ?? l).split("/").pop().split(" ")[0]).join(", "), d(p.deployed)]
      : tab.isList
      ? [STATUS[p.status] ?? p.status ?? "", String(recs.filter(r => String(r.source ?? "").includes(p.file.name)).length), d(p.created)]
      : tab.isDone
        ? [p.type === "bug" ? "🐞" : "✅", STATUS[p.status] ?? p.status,
           String(p.deploy?.path ?? p.deploy ?? "").split("/").pop().split(" ")[0].replace(/[\[\]"]/g, ""), d(p.done ?? p.updated)]
        : [STATUS[p.status] ?? p.status ?? "", WHO[p.executor] ?? p.executor ?? "", p.priority ?? "", d(p.updated)];
    cells.forEach(c => tr.createEl("td", { text: c }));
  }
  if (tab.rows.length > LIMIT) {
    const more = body.createEl("button", { text: showAll ? "Свернуть" : `Показать все (${tab.rows.length})` });
    more.setAttr("style", css + ";margin-top:.4rem");
    more.onclick = () => { showAll = !showAll; render(); };
  }
}
render();
