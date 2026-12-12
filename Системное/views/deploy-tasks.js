// Состав деплоя D-NNNN: задачи из поля tasks, их ветки и репозитории.
// Пока деплой planned — у каждой задачи кнопка «✕ убрать». Добавлять: бэклог → «🟢 Готово к деплою».
const cur = dv.current();
const name = v => String(v?.path ?? v ?? "").split("/").pop().replace(/\.md$/, "").replace(/[\[\]"]/g, "");
const rows = [].concat(cur.tasks ?? []).map(l => dv.page(l.path ?? name(l))).filter(Boolean);
const editable = cur.status === "planned";

async function remove(p) {
  await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(cur.file.path),
    fm => { fm.tasks = [].concat(fm.tasks ?? []).filter(l => name(l) !== p.file.name); });
  await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(p.file.path),
    fm => { if (name(fm.deploy) === cur.file.name) fm.deploy = null; });
  new Notice(`${p.id ?? p.file.name} убрана из ${cur.file.name}`);
}

if (!rows.length) {
  dv.paragraph("Пусто. Добавь задачи в бэклоге: вкладка «🟢 Готово к деплою» → отметить → «Добавить отмеченные».");
} else {
  const table = dv.container.createEl("table", { cls: "dataview table-view-table" });
  const hr = table.createEl("thead").createEl("tr");
  ["Задача", "Ветка", "Репо", "Статус", ...(editable ? [""] : [])].forEach(c => hr.createEl("th", { text: c }));
  const tb = table.createEl("tbody");
  for (const p of rows) {
    const tr = tb.createEl("tr");
    const a = tr.createEl("td").createEl("a", { text: p.file.name, cls: "internal-link", href: p.file.path });
    a.onclick = e => { e.preventDefault(); app.workspace.openLinkText(p.file.path, "", e.ctrlKey || e.metaKey); };
    tr.createEl("td").createEl("code", { text: p.branch ?? "—" });
    tr.createEl("td", { text: [].concat(p.repos ?? []).join(" + ") });
    tr.createEl("td", { text: p.status ?? "" });
    if (editable) {
      const b = tr.createEl("td").createEl("button", { text: "✕ убрать" });
      b.onclick = () => remove(p);
    }
  }
  const bad = rows.filter(p => !["done", "deployed"].includes(p.status));
  if (bad.length) dv.paragraph(`⚠ Не завершены: ${bad.map(p => p.id).join(", ")} — в деплой не пойдут.`);
  const byRepo = {};
  rows.forEach(p => [].concat(p.repos ?? []).forEach(r => (byRepo[r] ??= []).push(p.branch)));
  for (const [r, bs] of Object.entries(byRepo)) dv.paragraph(`**${r}** ← ${bs.map(b => "`" + b + "`").join(", ")}`);
}
