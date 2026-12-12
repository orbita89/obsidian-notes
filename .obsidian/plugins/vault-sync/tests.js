// Полный тест Vault Sync: node vault-sync-tests.js <путь к main.js>
// «GitHub» — локальный bare-репозиторий, «устройства» A и B — его клоны. Obsidian подменён заглушкой.
const fs = require("fs"), path = require("path"), os = require("os");
const { execSync } = require("child_process");
const PLUGIN = path.resolve(process.argv[2]);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "vstest-"));
global.window = { setInterval: () => 0, clearInterval: () => 0 };
const notices = [];
const Module = require("module"); const orig = Module._load;
const fake = {
  Plugin: class { constructor(dir) { this.app = { vault: { adapter: { basePath: dir } }, workspace: { onLayoutReady() {}, on() {} } }; }
    addStatusBarItem() { const self = this; return { style: {}, setText(t) { self._status = t; }, setAttr() {} }; }
    addRibbonIcon() {} addCommand() {} registerInterval() {} registerEvent() {} async loadData() { return null; } async saveData() {} addSettingTab() {} },
  PluginSettingTab: class {}, Modal: class {}, Setting: class {},
  Notice: class { constructor(m) { notices.push(m.split("\n")[0]); } },
};
Module._load = function (r, ...a) { return r === "obsidian" ? fake : orig.call(this, r, ...a); };
const VaultSync = require(PLUGIN);

const sh = (cmd, cwd = ROOT) => execSync(cmd, { cwd, stdio: "pipe" }).toString().trim();
const remote = path.join(ROOT, "github.git");
sh(`git init -q --bare -b main ${remote}`);
function device(name) {
  const dir = path.join(ROOT, name);
  sh(`git clone -q ${remote} ${dir}`);
  sh(`git config user.name ${name} && git config user.email ${name}@t`, dir);
  return dir;
}
const A = device("A");
fs.writeFileSync(path.join(A, "note.md"), "строка 1\n"); sh("git add -A && git commit -qm init && git push -q origin main", A);
const B = device("B");
const write = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
const read = (d, f) => { try { return fs.readFileSync(path.join(d, f), "utf8"); } catch { return null; } };
const remoteHas = f => { try { sh(`git --git-dir=${remote} cat-file -e main:"${f}"`); return true; } catch { return false; } };
const remoteFile = f => { try { return sh(`git --git-dir=${remote} show main:"${f}"`); } catch { return null; } };
const head = d => sh("git rev-parse HEAD", d);
const remoteHead = () => sh(`git --git-dir=${remote} rev-parse main`);

async function plug(dir) { const p = new VaultSync(dir); await p.onload(); return p; }
async function sync(dir, reason = "кнопка") { const p = await plug(dir); notices.length = 0; await p.sync(reason); return p; }

const results = [];
async function test(name, fn) {
  try { await fn(); results.push(["✅", name]); }
  catch (e) { results.push(["❌", name + " — " + e.message]); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  await sync(A); await sync(B);

  await test("1. Ничего не менялось → «Всё уже актуально», нового коммита нет", async () => {
    const h = head(A); await sync(A);
    ok(head(A) === h, "появился коммит"); ok(notices.includes("Всё уже актуально"), notices.join("|"));
  });
  await test("2. Правка здесь → отправлена на GitHub", async () => {
    write(A, "a.md", "из A"); await sync(A); ok(remoteFile("a.md") === "из A", "на GitHub нет a.md");
  });
  await test("3. Новое только на GitHub → подтянуто, своего коммита не создано", async () => {
    await sync(B); ok(read(B, "a.md") === "из A", "B не получил"); ok(head(B) === remoteHead(), "B не совпадает с GitHub");
  });
  await test("4. Правки в разных файлах на двух устройствах → слиты сами", async () => {
    write(A, "x.md", "A"); write(B, "y.md", "B"); await sync(A); const p = await sync(B); await sync(A);
    ok(!p.problem, "конфликт: " + JSON.stringify(p.problem)); ok(read(A, "y.md") === "B" && read(B, "x.md") === "A", "не слилось");
  });
  await test("5. Одна строка на двух устройствах → конфликт, «моя» побеждает и уходит на GitHub", async () => {
    write(A, "note.md", "версия A\n"); write(B, "note.md", "версия B\n"); await sync(A); const p = await sync(B);
    ok(p.problem?.kind === "conflict", "нет конфликта"); ok(p.problem.files[0].here === "изменён", "описание");
    await p.apply("files", { "note.md": "mine" }); ok(remoteFile("note.md") === "версия B", "на GitHub " + remoteFile("note.md"));
    await sync(A); ok(read(A, "note.md") === "версия B\n", "A не получил");
  });
  await test("6. Удалена здесь / изменена там (русское имя) → конфликт, «с GitHub» = удалить", async () => {
    const f = "Задачи/D-0001 Деплой.md"; write(A, f, "v1"); await sync(A); await sync(B);
    fs.rmSync(path.join(A, f)); await sync(A); write(B, f, "v2 правка"); const p = await sync(B);
    ok(p.problem?.kind === "conflict", "нет конфликта"); ok(p.problem.files[0].path === f, "путь: " + p.problem.files[0].path);
    ok(p.problem.files[0].github === "удалён" && p.problem.files[0].here === "изменён", JSON.stringify(p.problem.files[0]));
    await p.apply("files", { [f]: "github" }); ok(read(B, f) === null && !remoteHas(f), "файл остался");
  });
  await test("7. 40 офлайн-коммитов + чужая правка → слито само, без «расхождения»", async () => {
    await sync(A);
    for (let i = 0; i < 40; i++) { write(B, `off/${i}.md`, String(i)); sh("git add -A && git commit -qm off", B); }
    write(A, "z.md", "A"); await sync(A); const p = await sync(B);
    ok(!p.problem, JSON.stringify(p.problem)); ok(remoteHas("off/39.md") && read(B, "z.md") === "A", "не слилось");
  });
  await test("8. Файл больше 50 МБ → не отправлен, добавлен в .gitignore, остальное ушло", async () => {
    await sync(A); fs.writeFileSync(path.join(A, "big.pdf"), Buffer.alloc(52 * 1048576)); write(A, "small.md", "s"); await sync(A);
    ok(!remoteHas("big.pdf"), "big.pdf на GitHub"); ok(remoteHas("small.md"), "small.md не ушёл"); ok(read(A, ".gitignore").includes("/big.pdf"), "нет в .gitignore");
  });
  await test("9. Брошенный index.lock (15 мин) → удалён, синхронизация прошла", async () => {
    const lock = path.join(A, ".git", "index.lock"); fs.writeFileSync(lock, ""); const old = (Date.now() - 15 * 60000) / 1000; fs.utimesSync(lock, old, old);
    write(A, "lock.md", "l"); const p = await sync(A); ok(!fs.existsSync(lock), "замок остался"); ok(!p.problem && remoteHas("lock.md"), JSON.stringify(p.problem));
  });
  await test("10. Нет сети ×3 → одно уведомление; сеть вернулась → «восстановлена»", async () => {
    sh(`git remote set-url origin /nonexistent`, A); const p = await plug(A); notices.length = 0;
    await p.sync("таймер"); await p.sync("таймер"); await p.sync("таймер");
    const fails = notices.filter(n => n.startsWith("Синхронизация не удалась")).length;
    sh(`git remote set-url origin ${remote}`, A); await p.sync("таймер");
    ok(fails === 1, `уведомлений об ошибке: ${fails}`); ok(notices.includes("Синхронизация восстановлена ✓"), notices.join("|"));
  });
  await test("11. Открыта не main → ничего не отправлено, понятная ошибка", async () => {
    sh("git switch -q -c experiment", A); write(A, "exp.md", "e"); const h = remoteHead(); const p = await sync(A);
    sh("git switch -q main", A);
    ok(remoteHead() === h, "что-то ушло на GitHub"); ok(/ветка «experiment»/.test(p.problem?.msg || ""), p.problem?.msg);
  });
  await test("12. GitHub ушёл вперёд между fetch и push → автоматический повтор, всё отправлено", async () => {
    await sync(A); await sync(B);
    const hook = path.join(remote, "hooks", "pre-receive"); const flag = path.join(ROOT, "rejected-once");
    fs.writeFileSync(hook, `#!/bin/sh\n[ -f ${flag} ] && exit 0\ntouch ${flag}\necho "rejected for test" >&2\nexit 1\n`); fs.chmodSync(hook, 0o755);
    write(A, "race.md", "r"); const p = await sync(A); fs.rmSync(hook);
    ok(!p.problem, JSON.stringify(p.problem)); ok(remoteHas("race.md"), "не отправлено после повтора");
  });
  await test("13. Закрытие Obsidian: правка → отправлена; файл >50 МБ → не отправлен", async () => {
    await sync(A); const p = await plug(A);
    write(A, "quit.md", "q"); fs.writeFileSync(path.join(A, "huge.zip"), Buffer.alloc(52 * 1048576)); p.syncBlocking();
    ok(remoteHas("quit.md"), "quit.md не ушёл"); ok(!remoteHas("huge.zip"), "huge.zip ушёл");
  });
  await test("14. Закрытие без изменений → к GitHub не обращается (мгновенно)", async () => {
    await sync(A); sh(`git remote set-url origin /nonexistent`, A); const p = await plug(A); const t = Date.now(); p.syncBlocking();
    sh(`git remote set-url origin ${remote}`, A); ok(Date.now() - t < 2000, `${Date.now() - t} мс`);
  });
  await test("15. Сильное расхождение (история переписана) → окно; «взять всё с GitHub» + резервная ветка", async () => {
    await sync(A); await sync(B);
    // «Переписанная история» на GitHub: новая ветка от старого корня с датами 60 дней назад, принудительно в main.
    const C = device("C"); const old = new Date(Date.now() - 60 * 86400000).toISOString();
    sh(`git checkout -q --orphan fresh && git rm -rqf . && echo new > fresh.md && git add -A && GIT_AUTHOR_DATE=${old} GIT_COMMITTER_DATE=${old} git commit -qm rewrite && git push -qf origin fresh:main`, C);
    const oldBase = path.join(ROOT, "old"); write(B, "mine-only.md", "b"); sh("git add -A && git commit -qm mine", B);
    const p = await sync(B);
    ok(p.problem?.kind === "diverged", "нет расхождения: " + JSON.stringify(p.problem));
    await p.apply("github"); ok(head(B) === remoteHead() && read(B, "fresh.md") === "new\n", "B не взял GitHub");
    ok(sh(`git --git-dir=${remote} branch --list "backup/local-*"`).length > 0, "нет резервной ветки");
  });
  await test("16. «Оставить всё моё» → GitHub = это устройство + резервная ветка прежнего GitHub", async () => {
    const C = path.join(ROOT, "C"); write(C, "c.md", "c"); sh("git add -A && git commit -qm c && git push -q origin HEAD:main", C);
    write(B, "b-only.md", "b"); sh("git add -A && git commit -qm b", B);
    const p = await plug(B); await p.git(["fetch", "-q", "origin", "main"]);
    await p.apply("mine"); ok(remoteHead() === head(B), "GitHub не равен B");
    ok(sh(`git --git-dir=${remote} branch --list "backup/github-*"`).length > 0, "нет резервной ветки GitHub");
  });

  console.log(results.map(r => r.join(" ")).join("\n"));
  const failed = results.filter(r => r[0] === "❌").length;
  console.log(`\nИтого: ${results.length - failed} из ${results.length} прошло`);
  fs.rmSync(ROOT, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
