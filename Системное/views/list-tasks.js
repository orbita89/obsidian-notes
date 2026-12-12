// Задачи, созданные из текущего списка (у них source = ссылка на список): dv.view("Системное/views/list-tasks").
const me = dv.current().file.name;
const root = dv.current().file.path.split("/Задачи/")[0];
const all = dv.pages().where(p => p.file.path.startsWith(root + "/Задачи/Задачи/") && String(p.source ?? "").includes(me))
  .sort(p => p.file.name);
if (!all.length) {
  dv.paragraph(`⏳ Пока пусто: задачи появятся здесь после разбора. Скажи Claude: **«разбери ${me.toLowerCase()} ${root}»**.`);
} else {
  const done = all.where(p => p.status === "done" || p.status === "cancelled").length;
  dv.paragraph(`Готово **${done} из ${all.length}**` + (done === all.length ? " — список можно закрывать ✅" : ""));
  dv.table(["Запись", "Статус", "Кто", "P"], all.map(p => [p.file.link, p.status, p.executor, p.priority]));
}
