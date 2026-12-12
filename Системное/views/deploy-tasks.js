// Состав деплоя: задачи из поля tasks текущей записи D-NNNN, их ветки и репозитории.
const cur = dv.current();
const links = [].concat(cur.tasks ?? []);
if (!links.length) {
  dv.paragraph("В поле `tasks` нет задач.");
} else {
  const rows = links.map(l => dv.page(l.path ?? l)).filter(Boolean);
  const byRepo = {};
  rows.forEach(p => [].concat(p.repos ?? []).forEach(r => (byRepo[r] ??= []).push(p.branch)));
  dv.table(["Задача", "Ветка", "Репозитории", "Статус"],
    rows.map(p => [p.file.link, p.branch ? "`" + p.branch + "`" : "—", [].concat(p.repos ?? []).join(" + "), p.status]));
  const notReady = rows.filter(p => p.status !== "done" && p.status !== "deployed");
  if (notReady.length) dv.paragraph(`⚠ Не завершены (не done): ${notReady.map(p => p.id).join(", ")} — в деплой не пойдут, ИИ уберёт их из состава.`);
  for (const [r, bs] of Object.entries(byRepo)) dv.paragraph(`**${r}** ← ${bs.map(b => "`" + b + "`").join(", ")}`);
}
