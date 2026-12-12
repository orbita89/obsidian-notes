// Состав деплоя D-NNNN. Главный источник — поле `deploy:` в задачах: в деплое все задачи, которые
// на него ссылаются (как ни добавляли — кнопкой в бэклоге или руками в задаче). Списки `tasks` и
// `repos` в самом деплое подтягиваются автоматически — по ним работает ИИ при выкатке.
// Пока деплой planned — у каждой задачи кнопка «✕ убрать».
const cur = dv.current();
const name = v => String(v?.path ?? v ?? "").split("/").pop().replace(/\.md$/, "").replace(/[\[\]"]/g, "");
const root = cur.file.path.split("/Задачи/")[0];
const byField = dv.pages().where(p => p.file.path.startsWith(root + "/Задачи/Задачи/") && name(p.deploy) === cur.file.name).array();
const byList = [].concat(cur.tasks ?? []).map(l => dv.page(l.path ?? name(l))).filter(Boolean);
const rows = [...new Map([...byField, ...byList].map(p => [p.file.path, p])).values()].sort((a, b) => a.file.name.localeCompare(b.file.name));
const editable = cur.status === "planned";
const file = app.vault.getAbstractFileByPath(cur.file.path);

// Свести всё к одному: задачи ссылаются на деплой, деплой перечисляет задачи и их репозитории.
(async () => {
  const names = rows.map(p => p.file.name);
  const repos = [...new Set(rows.flatMap(p => [].concat(p.repos ?? [])))].sort();
  const have = [].concat(cur.tasks ?? []).map(name).sort();
  const haveRepos = [].concat(cur.repos ?? []).map(String).sort();
  if (editable && (JSON.stringify(have) !== JSON.stringify(names) || JSON.stringify(haveRepos) !== JSON.stringify(repos))) {
    await app.fileManager.processFrontMatter(file, fm => { fm.tasks = names.map(n => `[[${n}]]`); fm.repos = repos; });
  }
  for (const p of byList) {
    if (editable && name(p.deploy) !== cur.file.name) {
      await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(p.file.path), fm => { fm.deploy = `[[${cur.file.name}]]`; });
    }
  }
})();

async function remove(p) {
  await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(p.file.path),
    fm => { if (name(fm.deploy) === cur.file.name) fm.deploy = null; });
  await app.fileManager.processFrontMatter(file, fm => {
    fm.tasks = [].concat(fm.tasks ?? []).filter(l => name(l) !== p.file.name);
  });
  new Notice(`${p.id ?? p.file.name} убрана из ${cur.file.name}`);
}

if (!rows.length) {
  dv.paragraph("Пусто. Добавь задачи: бэклог → «🟢 Готово к деплою» → отметить → «Добавить отмеченные» (или в задаче поле `deploy: \"[[" + cur.file.name + "]]\"`).");
} else {
  const table = dv.container.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  ["Задача", "Ветка", "Репо", "Статус", ...(editable ? [""] : [])].forEach(c => hr.createEl("th", { text: c }));
  const tb = table.createEl("tbody");
  for (const p of rows) {
    const tr = tb.createEl("tr");
    const a = tr.createEl("td").createEl("a", { text: p.file.name, cls: "internal-link", href: p.file.path });
    a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(p.file.path, "", e.ctrlKey || e.metaKey); };
    tr.createEl("td").createEl("code", { text: p.branch || "—" });
    tr.createEl("td", { text: [].concat(p.repos ?? []).join(" + ") });
    tr.createEl("td", { text: p.status ?? "" });
    if (editable) tr.createEl("td").createEl("button", { text: "✕ убрать" }).onclick = () => remove(p);
  }
  const bad = rows.filter(p => !["done", "deployed"].includes(p.status));
  if (bad.length) dv.paragraph(`⚠ Не завершены: ${bad.map(p => p.id).join(", ")} — в деплой не пойдут.`);
  const byRepo = {};
  rows.forEach(p => [].concat(p.repos ?? []).forEach(r => (byRepo[r] ??= []).push(p.branch)));
  for (const [r, bs] of Object.entries(byRepo)) dv.paragraph(`**${r}** ← ${bs.map(b => "`" + b + "`").join(", ")}`);
}
