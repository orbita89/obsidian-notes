// Templater user script: tp.user.tasks_new(tp, kind) — новая запись системы задач (любой проект).
// kind: "task" | "bug" | "list" | "ask" | "project".
// Проект = папка, в которой лежит «Задачи/»: <Проект>/Задачи/Задачи/T-0001 ….md.
// Шаблоны «Шаблоны/Система задач/*.md» — однострочные обёртки над этим скриптом.

const SANITIZE = /[\\/:*?"<>|#^[\]]/g;

function projectRoot(path) {
  const i = path.indexOf("/Задачи/");
  return i > 0 ? path.slice(0, i) : null;
}

function nextId(app, root, prefix) {
  const dir = `${root}/Задачи/Задачи/`;
  const re = new RegExp("^" + prefix + "-(\\d+)");
  const nums = app.vault.getMarkdownFiles()
    .filter(f => f.path.startsWith(dir))
    .map(f => parseInt((f.basename.match(re) || [])[1] || "0", 10));
  return prefix + "-" + String(Math.max(0, ...nums) + 1).padStart(4, "0");
}

const untitled = t => /^(Без названия|Untitled)/.test(t);

async function moveTo(tp, app, folder, name) {
  let path = `${folder}/${name}`;
  for (let n = 2; app.vault.getAbstractFileByPath(path + ".md") && tp.file.path(true) !== path + ".md"; n++) {
    path = `${folder}/${name} (${n})`;
  }
  await tp.file.move(path);
}

const pick = async (tp, items, values, hint, dflt) =>
  (await tp.system.suggester(items, values, false, hint)) ?? dflt;

// Настройки проекта — frontmatter его «Бэклог.md»: repos: [nexus_project, nexus_web].
function projectConf(app, root) {
  const f = app.vault.getAbstractFileByPath(`${root}/Задачи/Бэклог.md`);
  return (f && app.metadataCache.getFileCache(f)?.frontmatter) || {};
}

const TR = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"kh",ц:"ts",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
// Ветка задачи = её имя: T-0012-kratkoe-nazvanie (латиница, до ~40 символов).
function branchName(id, title) {
  const slug = [...title.toLowerCase()].map(c => TR[c] ?? c).join("")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return slug ? `${id}-${slug}` : id;
}

async function chooseRepos(tp, app, root) {
  const repos = [].concat(projectConf(app, root).repos ?? []);
  if (repos.length === 0) return [];
  if (repos.length === 1) return repos;
  const items = [...repos.map(r => `только ${r}`), `все: ${repos.join(" + ")}`, "без кода (доки, настройки)"];
  const values = [...repos.map(r => [r]), repos, []];
  return pick(tp, items, values, "Какие репозитории затронет", repos);
}

async function chooseProject(tp, app) {
  const roots = [...new Set(app.vault.getAllLoadedFiles()
    .filter(f => f.path.endsWith("/Задачи/Задачи"))
    .map(f => projectRoot(f.path + "/")))].filter(Boolean).sort();
  if (roots.length === 0) throw new Error("Нет ни одного проекта: создайте его кнопкой «➕ Новый проект»");
  return roots.length === 1 ? roots[0] : pick(tp, roots, roots, "Проект", roots[0]);
}

async function taskOrBug(tp, app, root, kind) {
  const today = tp.date.now("YYYY-MM-DD");
  const id = nextId(app, root, kind === "bug" ? "B" : "T");
  let title = tp.file.title;
  if (untitled(title) || /^[TB]-\d+$/.test(title)) {
    title = await tp.system.prompt(kind === "bug" ? "Что сломалось (коротко)" : "Что сделать (коротко)");
  }
  title = (title || (kind === "bug" ? "Новый баг" : "Новая задача")).replace(/^[TB]-\d+\s*/, "").replace(SANITIZE, " ").trim();
  const executor = await pick(tp,
    ["🤖 ИИ — сделает сам", "🤖+🧑 ИИ, но нужен шаг человека", "🧑 Только человек"],
    ["ai", "ai+human", "human"], "Кто выполняет", "ai");
  const priority = await pick(tp,
    ["P1 — прод, безопасность, данные, красный CI", "P2 — обычная работа", "P3 — когда-нибудь"],
    ["P1", "P2", "P3"], "Приоритет", kind === "bug" ? "P1" : "P2");
  const repos = await chooseRepos(tp, app, root);
  const branch = repos.length ? branchName(id, title) : "";
  await moveTo(tp, app, `${root}/Задачи/Задачи`, `${id} ${title}`);
  const bug = kind === "bug" ? "\n## Баг\nГде: \nШаги: \nОжидалось: \nФактически: \n" : "";
  // Коротко намеренно: обязательны только «Цель» и «Готово, когда» — ИИ читает задачу целиком.
  return `---
id: ${id}
project: ${root}
type: ${kind}
status: todo
executor: ${executor}
priority: ${priority}
area:
repos: [${repos.join(", ")}]
branch: ${branch}
created: ${today}
updated: ${today}
done:
deploy:
# true — став done, задача сама попадёт в planned-деплой (deploy.sh next). false — только вручную.
auto_deploy: true
source:
parent:
tags: [задача]
---
# ${id} ${title}

## Цель

${bug}
## Готово, когда
- [ ]

## Контекст
<!-- по желанию: ссылки на заметки/файлы, ограничения -->

## План
<!-- 🤖 делает ИИ · 🧑 нужен человек. Можно оставить пустым — ИИ составит сам -->

## 🧑 Что нужно от человека

## Журнал
- ${today} — создана.

## Результат
`;
}

const LIST_VIEW = (root) => `\`\`\`dataviewjs
await dv.view("Системное/views/list-tasks")
\`\`\``;

async function list(tp, app, root) {
  const today = tp.date.now("YYYY-MM-DD");
  const name = untitled(tp.file.title) ? `Список задач ${today}` : tp.file.title;
  await moveTo(tp, app, `${root}/Задачи/Списки`, name);
  return `---
project: ${root}
type: list
status: new
created: ${today}
updated: ${today}
tags: [список]
---
# ${name}
Пиши всё подряд, формат не важен. Потом скажи Claude: **«разбери ${name.toLowerCase()} ${root}»**.

## Список
-

## Разбор
<!-- заполняет Claude: пункт → задача, что объединено / разделено -->

## Задачи из этого списка
${LIST_VIEW(root)}
`;
}

// Деплой: выбрать задачи (по умолчанию — готовые к деплою), скопировать чек-лист проекта.
async function deploy(tp, app, root) {
  const today = tp.date.now("YYYY-MM-DD");
  const dir = `${root}/Задачи/Деплои`;
  if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  const n = app.vault.getMarkdownFiles().filter(f => f.path.startsWith(dir + "/"))
    .map(f => parseInt((f.basename.match(/^D-(\d+)/) || [])[1] || "0", 10));
  const id = "D-" + String(Math.max(0, ...n) + 1).padStart(4, "0");

  const fm = f => app.metadataCache.getFileCache(f)?.frontmatter ?? {};
  // Только завершённые задачи с кодом: status done + repos. Незавершённые в деплой не попадают.
  const cands = app.vault.getMarkdownFiles()
    .filter(f => f.path.startsWith(`${root}/Задачи/Задачи/`))
    .filter(f => fm(f).status === "done" && [].concat(fm(f).repos ?? []).length > 0)
    .sort((a, b) => a.basename.localeCompare(b.basename));
  if (!cands.length) throw new Error("Нет завершённых задач (status: done) — деплоить нечего");
  // Отмеченные в бэклоге (вкладка «Готово к деплою») — без вопросов.
  const preset = window.__deploySelection; delete window.__deploySelection;
  const assigned = f => String(fm(f).deploy ?? "").includes("D-");
  const chosen = new Set(preset ? cands.filter(f => preset.includes(f.path)) : cands.filter(f => !assigned(f)));
  for (; !preset;) {
    const items = [`✅ Создать деплой (${chosen.size})`, ...cands.map(f =>
      `${chosen.has(f) ? "☑" : "☐"} ${f.basename}  ·  ${[].concat(fm(f).repos ?? []).join("+")}`)];
    const v = await tp.system.suggester(items, [null, ...cands], false, "Отмечены ещё не назначенные в деплой; кликом — снять/добавить");
    if (v === null || v === undefined) break;
    chosen.has(v) ? chosen.delete(v) : chosen.add(v);
  }
  if (!chosen.size) throw new Error("Не выбрано ни одной задачи");
  const tasks = [...chosen].sort((a, b) => a.basename.localeCompare(b.basename));
  const repos = [...new Set(tasks.flatMap(f => [].concat(fm(f).repos ?? [])))];

  // Чек-лист проекта копируется (а не встраивается): галочки у каждого деплоя свои.
  let checklist = "";
  const cl = app.vault.getAbstractFileByPath(`${root}/Задачи/Деплой — чек-лист.md`);
  if (cl) checklist = (await app.vault.read(cl)).replace(/^---[\s\S]*?---\s*/, "").replace(/^# .*\n/, "")
    .replaceAll("{{date}}", today).replaceAll("{{id}}", id).replaceAll("{{repos}}", repos.join(", "));
  else checklist = "## 🤖 ИИ\n- [ ] \n\n## 🧑 Человек\n- [ ] \n";

  await moveTo(tp, app, dir, `${id} Деплой ${today}`);
  // Задачи помнят свой деплой (колонка «В деплое» в бэклоге); из прежнего запланированного — убираем.
  for (const f of tasks) {
    const prev = String(fm(f).deploy ?? "").replace(/[\[\]"]/g, "");
    const prevFile = prev && app.vault.getAbstractFileByPath(`${dir}/${prev}.md`);
    if (prevFile && app.metadataCache.getFileCache(prevFile)?.frontmatter?.status === "planned") {
      await app.fileManager.processFrontMatter(prevFile, d => { d.tasks = [].concat(d.tasks ?? []).filter(l => !String(l).includes(f.basename)); });
    }
    await app.fileManager.processFrontMatter(f, t => { t.deploy = `[[${id} Деплой ${today}]]`; });
  }
  return `---
id: ${id}
project: ${root}
type: deploy
status: planned
repos: [${repos.join(", ")}]
release: release/${today}
# true — важный релиз: ИИ напишет «что нового» для пользователей. Обычно false.
release_notes: false
# true — срочный деплой одной задачи (P1-баг), коротким путём.
hotfix: false
# Заполняет ИИ при проверке: пусто = конфликтов нет.
conflicts:
tasks:
${tasks.map(f => `  - "[[${f.basename}]]"`).join("\n")}
created: ${today}
updated: ${today}
deployed:
tags: [деплой]
---
# ${id} Деплой ${today}
Статусы: \`planned\` → \`in-progress\` → \`done\` · \`blocked\` · \`rolled-back\`. Делает ИИ целиком; 🧑 — только при сбое.
Скажи Claude: **«выкати ${id} ${root}»**.

## Состав
\`\`\`dataviewjs
await dv.view("Системное/views/deploy-tasks")
\`\`\`

${checklist.trim()}

## Журнал
- ${today} — создан: ${tasks.map(f => fm(f).id ?? f.basename).join(", ")}.

## Результат
`;
}

async function project(tp, app) {
  let name = await tp.system.prompt("Название проекта (папка в хранилище)");
  name = (name || "").replace(SANITIZE, " ").trim();
  if (!name) throw new Error("Пустое название проекта");
  for (const dir of [name, `${name}/Задачи`, `${name}/Задачи/Задачи`, `${name}/Задачи/Списки`, `${name}/Задачи/Деплои`]) {
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  await moveTo(tp, app, `${name}/Задачи`, "Бэклог");
  return BACKLOG(name);
}

const BACKLOG = (root) => `---
project: ${root}
# Репозитории проекта: задача спросит, какие затронет, и создаст ветку T-NNNN-slug.
repos: []
tags: [задачи, бэклог]
---
# Бэклог ${root}
\`\`\`dataviewjs
await dv.view("Системное/views/backlog", { project: "${root}" })
\`\`\`
`;

module.exports = async function tasks_new(tp, kind) {
  const app = tp.app ?? window.app;
  // Защита: шаблон, запущенный внутри папки шаблонов, не должен превращаться в запись.
  if (tp.file.path(true).startsWith("Шаблоны/")) {
    throw new Error("Это файл шаблона — создавайте записи кнопками в бэклоге, а не в папке «Шаблоны»");
  }
  if (kind === "project") return project(tp, app);
  const root = projectRoot(tp.file.path(true)) ?? await chooseProject(tp, app);
  if (kind === "ask") {
    kind = await pick(tp, ["✅ Задача", "🐞 Баг", "📋 Список задач"], ["task", "bug", "list"], "Что создать", "task");
  }
  if (kind === "list") return list(tp, app, root);
  if (kind === "deploy") return deploy(tp, app, root);
  return taskOrBug(tp, app, root, kind);
};
