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

function render() {
  bar.empty(); body.empty();
  for (const t of tabs) {
    const b = bar.createEl("button", { text: `${t.label} ${t.rows.length}` });
    b.setAttr("style", css + (t.key === active ? ";background:var(--interactive-accent);color:var(--text-on-accent)" : ""));
    b.onclick = () => { active = t.key; showAll = false; try { localStorage.setItem(KEY, active); } catch {} render(); };
  }
  const tab = tabs.find(t => t.key === active);
  if (!tab.rows.length) { body.createEl("p", { text: "Пусто.", attr: { style: "color:var(--text-muted)" } }); return; }
  const cols = tab.isDeploy ? ["Деплой", "Статус", "Задачи", "Выкачен"]
    : tab.isList ? ["Список", "Статус", "Задач", "Создан"]
    : tab.isDone ? ["Запись", "Тип", "Итог", "Деплой", "Дата"]
    : ["Запись", "Статус", "Кто", "P", "Обновлена"];
  if (!project) cols.splice(1, 0, "Проект");
  const table = body.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  cols.forEach(c => hr.createEl("th", { text: c }));
  const tb = table.createEl("tbody");
  const rows = showAll ? tab.rows : tab.rows.slice(0, LIMIT);
  for (const p of rows) {
    const tr = tb.createEl("tr");
    link(tr.createEl("td"), p);
    if (!project) tr.createEl("td", { text: projOf(p) });
    const cells = tab.isDeploy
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
