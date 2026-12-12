// Vault Sync — синхронизация хранилища Obsidian через системный git (SSH-ключ устройства).
// Наш плагин (orbita89): при открытии, каждые 5 минут, при закрытии и по кнопке 🔄.
//
// Как идёт синхронизация (лишнего не делает):
//   1. есть ли изменения здесь — git status (мгновенно); commit — только если есть;
//   2. одно обращение к GitHub — fetch; ничего нового нигде → готово;
//   3. новое только на GitHub → fast-forward; только здесь → push; и там и там → rebase и push;
//   4. конфликт или сильное расхождение — ничего не трогаем, статус «⚠ конфликт»,
//      клик открывает окно: по каждому файлу «моя / с GitHub» или «всё целиком» (с резервной веткой).
// Прочие ошибки (сеть, ключ, доступ) — только предупреждение с текстом ошибки.
const { Plugin, Notice, Modal, Setting, PluginSettingTab } = require("obsidian");
const { execFile, execFileSync, spawn } = require("child_process");
const os = require("os");

const path = require("path");
// «Сильно разошлось» = общая точка истории старше стольких дней (так бывает после перезаписи истории
// или если устройство месяц не синхронизировалось). Число своих коммитов не важно: день без интернета —
// это десятки коммитов, но git их спокойно сольёт.
const DIVERGED_DAYS = 30;
const MAX_FILE_MB = 50;        // больше — GitHub предупреждает, >100 МБ отказывает; такие файлы не отправляем
const STALE_LOCK_MIN = 10;     // index.lock старше — брошен упавшим git
const DEFAULTS = { intervalMin: 5, syncOnOpen: true, syncOnQuit: true, notifyManual: true, fastSsh: true };
// Каждое SSH-подключение к GitHub — 4–5 с. Быстрое соединение (ControlMaster) держит одно подключение
// 15 минут и переиспользует его: повторные fetch/push — доли секунды. На Windows OpenSSH так не умеет.
// Важно: фоновое соединение (ControlPersist) нельзя создавать из git — оно унаследует вывод git,
// и git «висит», пока соединение живо (было в 1.3: «Command failed» по таймауту).
// Поэтому соединение поднимает ensureMaster() отдельным процессом без вывода, а git только
// пользуется им (ControlMaster=no); нет соединения — git подключается обычным образом.
const CTL = path.join(os.tmpdir(), "vault-sync-%C");
const SSH_BASE = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15"];
const canFast = fast => fast && process.platform !== "win32";
function gitEnv(fast) {
  let ssh = "ssh " + SSH_BASE.join(" ");
  if (canFast(fast)) ssh += ` -o ControlMaster=no -o ControlPath=${CTL}`;
  return { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: ssh };
}
// ssh-хост из адреса origin: git@github.com:user/repo.git → git@github.com
function sshTarget(url) {
  const m = url.match(/^ssh:\/\/([^/]+)/) || url.match(/^([^@\s]+@[^:\s]+):/);
  return m ? m[1] : null;
}
// Запуск без вывода: ждём только выхода процесса.
const quiet = (args, ms) => new Promise(res => {
  const p = spawn("ssh", args, { stdio: "ignore", detached: true });
  const t = setTimeout(() => { try { p.kill(); } catch {} res(1); }, ms);
  p.on("exit", c => { clearTimeout(t); res(c ?? 1); });
  p.on("error", () => { clearTimeout(t); res(1); });
  p.unref();
});
const HOST = os.hostname();
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const time = () => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

module.exports = class VaultSync extends Plugin {
  async onload() {
    this.cwd = this.app.vault.adapter.basePath;
    this.busy = false;
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.env = gitEnv(this.settings.fastSsh);
    this.addSettingTab(new SyncSettings(this.app, this));
    this.problem = null;   // { kind: "conflict" | "diverged" | "error", ... }

    this.status = this.addStatusBarItem();
    this.status.style.cursor = "pointer";
    this.status.onclick = () => (this.problem && this.problem.kind !== "error" ? this.openResolver() : this.sync("кнопка"));
    this.setStatus("…");

    this.addRibbonIcon("refresh-cw", "Синхронизировать хранилище (git)", () => this.sync("кнопка"));
    this.addCommand({ id: "sync-now", name: "Синхронизировать сейчас", callback: () => this.sync("кнопка") });
    this.addCommand({ id: "resolve", name: "Разобрать конфликт", callback: () => this.openResolver() });

    this.app.workspace.onLayoutReady(() => this.settings.syncOnOpen && this.sync("открытие"));
    this.startTimer();
    this.registerEvent(this.app.workspace.on("quit", () => this.syncBlocking()));
  }

  startTimer() {
    if (this.timer) window.clearInterval(this.timer);
    const min = Math.max(1, Number(this.settings.intervalMin) || 5);
    this.timer = window.setInterval(() => this.sync("таймер"), min * 60 * 1000);
    this.registerInterval(this.timer);
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.env = gitEnv(this.settings.fastSsh);
    this.startTimer();
  }

  // Поднять фоновое SSH-соединение к GitHub, если его ещё нет (живёт 15 мин после последнего использования).
  async ensureMaster() {
    if (!canFast(this.settings.fastSsh)) return;
    if (!this.target) this.target = sshTarget(await this.git(["remote", "get-url", "origin"]).catch(() => "")) || "none";
    if (this.target === "none") return;
    const ctl = ["-o", `ControlPath=${CTL}`];
    if (await quiet([...ctl, "-O", "check", this.target], 5000) === 0) return;
    await quiet([...SSH_BASE, ...ctl, "-o", "ControlMaster=yes", "-o", "ControlPersist=15m", "-f", "-N", this.target], 20000);
  }

  // ── git ──
  // Подпись коммитов: если на устройстве не задан user.name/user.email — подставляем имя устройства,
  // чтобы синхронизация не вставала на «Author identity unknown».
  identity() {
    if (this.ident) return this.ident;
    let named = true;
    try { execFileSync("git", ["config", "user.email"], { cwd: this.cwd, stdio: "pipe" }); execFileSync("git", ["config", "user.name"], { cwd: this.cwd, stdio: "pipe" }); }
    catch { named = false; }
    // core.quotepath=off — русские имена файлов как есть, а не \320\227…
    return (this.ident = ["-c", "core.quotepath=off", ...(named ? [] : ["-c", `user.name=${HOST}`, "-c", `user.email=vault-sync@${HOST}.local`])]);
  }
  git(args) {
    args = [...this.identity(), ...args];
    return new Promise((resolve, reject) =>
      execFile("git", args, { cwd: this.cwd, env: this.env, timeout: 60000, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) =>
        err ? reject(new Error(err.killed && !stderr
          ? `GitHub не ответил за 60 с (git ${args.filter(a => !a.startsWith("-") && !a.includes("=")).slice(0, 2).join(" ")}). Проверь интернет.`
          : (stderr || stdout || err.message).trim())) : resolve(stdout.trim())));
  }
  async count(range) { return parseInt(await this.git(["rev-list", "--count", range]), 10) || 0; }
  async commitAll() {
    let changed = await this.git(["status", "--porcelain", "-uall"]);
    if (!changed) return 0;
    await this.skipBigFiles(changed);
    changed = await this.git(["status", "--porcelain"]);
    if (!changed) return 0;
    await this.git(["add", "-A"]);
    const n = changed.split("\n").length;
    await this.git(["commit", "-q", "-m", `${HOST} ${new Date().toLocaleString("ru-RU")} (${n})`]);
    return n;
  }
  async gitDir() {
    const gd = await this.git(["rev-parse", "--git-dir"]);
    return path.isAbsolute(gd) ? gd : path.join(this.cwd, gd);
  }
  async dropStaleLock() {
    const fs = require("fs");
    const lock = path.join(await this.gitDir(), "index.lock");
    try {
      if (Date.now() - fs.statSync(lock).mtimeMs > STALE_LOCK_MIN * 60000) { fs.unlinkSync(lock); console.warn("[vault-sync] removed stale index.lock"); }
    } catch {}
  }
  // Файлы больше MAX_FILE_MB не отправляем: дописываем в .gitignore и предупреждаем.
  async skipBigFiles(changed) {
    const fs = require("fs");
    const big = changed.split("\n").filter(l => !l.startsWith(" D") && !l.startsWith("D ")).map(l => l.slice(3).replace(/^"|"$/g, "")).filter(f => {
      try { return fs.statSync(path.join(this.cwd, f)).size > MAX_FILE_MB * 1048576; } catch { return false; }
    });
    if (!big.length) return;
    fs.appendFileSync(path.join(this.cwd, ".gitignore"), `\n# Больше ${MAX_FILE_MB} МБ — не синхронизируется (Vault Sync ${new Date().toLocaleDateString("ru-RU")})\n` + big.map(f => "/" + f).join("\n") + "\n");
    new Notice(`Не синхронизируется (больше ${MAX_FILE_MB} МБ, остаётся только на этом устройстве):\n${big.join("\n")}`, 20000);
  }
  async inProgress() {
    const fs = require("fs");
    const dir = await this.gitDir();
    return ["rebase-merge", "rebase-apply", "MERGE_HEAD"].some(f => fs.existsSync(path.join(dir, f)));
  }

  // ── статус ──
  setStatus(text, title) {
    this.status.setText(`git ${text}`);
    this.status.setAttr("title", title ?? "Клик — синхронизировать сейчас");
  }
  ok(reason, n, sent) {
    if (this.problem?.kind === "error") new Notice("Синхронизация восстановлена ✓");
    this.problem = null;
    this.setStatus(`✓ ${time()}`, `Синхронизировано (${reason}, ${this.took} с): изменений здесь ${n}, отправлено коммитов ${sent}, получено ${this.pulled}. Клик — ещё раз`);
    if (reason === "кнопка" && this.settings.notifyManual) {
      new Notice(n || sent || this.pulled ? `Синхронизировано: отправлено ${sent}, получено ${this.pulled}` : "Всё уже актуально");
    }
  }
  warn(e, reason) {
    const msg = String(e.message || e).split("\n").slice(0, 8).join("\n");
    const repeat = this.problem?.kind === "error";
    this.problem = { kind: "error", msg };
    this.setStatus("⚠ ошибка", `${msg}\n\nКлик — повторить`);
    // Уведомление — один раз (и всегда по кнопке); пока ошибка повторяется по таймеру — только статус.
    if (!repeat || reason === "кнопка") new Notice(`Синхронизация не удалась:\n${msg}`, 15000);
    console.error("[vault-sync]", e);
  }

  // ── синхронизация ──
  async sync(reason) {
    if (this.busy) return;
    if (this.problem && this.problem.kind !== "error" && reason !== "кнопка") return;   // ждём решения человека
    this.busy = true;
    this.setStatus("⟳");
    try {
      await this.dropStaleLock();
      if (await this.inProgress()) {
        await this.git(["rebase", "--abort"]).catch(() => {});
        await this.git(["merge", "--abort"]).catch(() => {});
      }
      const t0 = Date.now();
      const n = await this.commitAll();                 // мгновенно; коммит — только если что-то менялось
      this.setStatus("⟳ GitHub…");
      await this.ensureMaster();
      await this.git(["fetch", "-q", "origin", "main"]); // одно обращение к GitHub
      const mine = await this.count("origin/main..HEAD");
      const theirs = await this.count("HEAD..origin/main");
      this.pulled = theirs;

      if (mine > 0 && theirs > 0) {
        const base = await this.git(["merge-base", "HEAD", "origin/main"]).catch(() => "");
        const baseAge = base ? (Date.now() / 1000 - parseInt(await this.git(["log", "-1", "--format=%ct", base]), 10)) / 86400 : Infinity;
        if (baseAge > DIVERGED_DAYS) { this.diverged(mine, theirs); return; }
        this.setStatus("⟳ слияние…");
        try {
          await this.git(["rebase", "-q", "origin/main"]);
        } catch (e) {
          const files = (await this.git(["diff", "--name-only", "--diff-filter=U"]).catch(() => "")).split("\n").filter(Boolean);
          await this.git(["rebase", "--abort"]).catch(() => {});
          if (!files.length) throw e;
          this.conflict(await this.describe(files)); return;
        }
      } else if (theirs > 0) {
        await this.git(["merge", "-q", "--ff-only", "origin/main"]);
      }
      const sent = await this.count("origin/main..HEAD");
      if (sent > 0) { this.setStatus("⟳ отправка…"); await this.git(["push", "-q", "origin", "HEAD:main"]); }
      this.took = ((Date.now() - t0) / 1000).toFixed(1);
      this.ok(reason, n, sent);
    } catch (e) { this.warn(e, reason); }
    finally { this.busy = false; }
  }

  // Что произошло с каждым спорным файлом здесь и на GitHub (относительно общей точки).
  async describe(files) {
    const base = await this.git(["merge-base", "HEAD", "origin/main"]).catch(() => "");
    const what = async (ref, f) => {
      if (!base) return "изменён";
      const st = (await this.git(["diff", "--name-status", base, ref, "--", f]).catch(() => "")).split("\t")[0];
      return { A: "создан", D: "удалён", M: "изменён" }[st?.[0]] ?? "изменён";
    };
    return Promise.all(files.map(async f => ({ path: f, here: await what("HEAD", f), github: await what("origin/main", f) })));
  }
  conflict(files) {
    this.problem = { kind: "conflict", files };
    this.setStatus("⚠ конфликт", `Одни и те же места изменены здесь и на GitHub: ${files.length} файл(ов).\nКлик — выбрать, что оставить`);
    new Notice(`Синхронизация: конфликт в ${files.length} файл(ах). Кликни «git ⚠ конфликт» внизу, чтобы выбрать.`, 15000);
  }
  diverged(mine, theirs) {
    this.problem = { kind: "diverged", mine, theirs };
    this.setStatus("⚠ расхождение", `Это устройство сильно разошлось с GitHub: здесь ${mine} своих коммитов, там ${theirs}.\nКлик — выбрать версию`);
    new Notice("Синхронизация: это устройство сильно разошлось с GitHub. Кликни «git ⚠ расхождение» внизу.", 15000);
  }
  openResolver() {
    if (!this.problem || this.problem.kind === "error") return this.sync("кнопка");
    new Resolver(this.app, this).open();
  }

  // ── решения ──
  async backupBranch(ref, side) {
    const name = `backup/${side}-${HOST}-${stamp()}`;
    await this.git(["push", "-q", "origin", `${ref}:refs/heads/${name}`]);
    return name;
  }
  async takeAllGithub() {
    await this.commitAll();
    const b = await this.backupBranch("HEAD", "local");
    await this.git(["reset", "-q", "--hard", "origin/main"]);
    return `Взята версия с GitHub. Прежнее с этого устройства — в ветке ${b}.`;
  }
  async keepAllMine() {
    await this.git(["fetch", "-q", "origin", "main"]);
    const b = await this.backupBranch("origin/main", "github");
    await this.git(["push", "-q", "--force-with-lease=main:origin/main", "origin", "HEAD:main"]);
    return `GitHub перезаписан версией этого устройства. Прежняя с GitHub — в ветке ${b}.`;
  }
  // По файлам: merge (один шаг), в каждом спорном файле — выбранная сторона. ours = это устройство.
  async resolveFiles(choice) {
    try { await this.git(["merge", "--no-edit", "-q", "origin/main"]); return "Слито без конфликтов."; }
    catch {}
    const files = (await this.git(["diff", "--name-only", "--diff-filter=U"])).split("\n").filter(Boolean);
    for (const f of files) {
      const side = choice?.[f] === "github" ? "--theirs" : "--ours";
      try { await this.git(["checkout", side, "--", f]); await this.git(["add", "--", f]); }
      catch { await this.git(["rm", "-q", "--", f]); }     // на выбранной стороне файл удалён
    }
    await this.git(["commit", "-q", "--no-edit"]);
    return `Конфликт разобран: ${files.length} файл(ов).`;
  }
  async apply(action, choice) {
    this.busy = true;
    this.setStatus("⟳");
    try {
      const msg = action === "github" ? await this.takeAllGithub()
        : action === "mine" ? await this.keepAllMine()
        : await this.resolveFiles(choice);
      if (action === "files") await this.git(["push", "-q", "origin", "HEAD:main"]);
      this.problem = null;
      this.setStatus(`✓ ${time()}`, msg);
      new Notice(msg, 10000);
    } catch (e) {
      await this.git(["merge", "--abort"]).catch(() => {});
      this.warn(e);
    } finally { this.busy = false; }
  }

  // ── закрытие приложения ──
  syncBlocking() {
    if (!this.settings.syncOnQuit || this.busy) return;   // уже идёт синхронизация — второй git не запускаем
    if (this.problem && this.problem.kind !== "error") return;   // конфликт решим при следующем открытии
    const run = args => execFileSync("git", [...this.identity(), ...args], { cwd: this.cwd, env: this.env, timeout: 20000, stdio: "pipe" }).toString().trim();
    try {
      run(["add", "-A"]);
      if (run(["status", "--porcelain"])) run(["commit", "-q", "-m", `${HOST} ${new Date().toLocaleString("ru-RU")} (закрытие)`]);
      run(["fetch", "-q", "origin", "main"]);
      if (run(["rev-list", "--count", "HEAD..origin/main"]) === "0") run(["push", "-q", "origin", "HEAD:main"]);
      else {
        try { run(["rebase", "-q", "origin/main"]); run(["push", "-q", "origin", "HEAD:main"]); }
        catch { try { run(["rebase", "--abort"]); } catch {} }   // конфликт — разберём при следующем открытии
      }
    } catch (e) { console.error("[vault-sync] quit", e); }
  }
};

// ── Окно разбора ──
class Resolver extends Modal {
  constructor(app, plugin) { super(app); this.plugin = plugin; }
  onOpen() {
    const { contentEl } = this;
    const p = this.plugin.problem;
    contentEl.createEl("h2", { text: p.kind === "diverged" ? "Устройство разошлось с GitHub" : "Конфликт синхронизации" });

    if (p.kind === "diverged") {
      contentEl.createEl("p", { text: `На этом устройстве ${p.mine} коммитов, которых нет на GitHub, а на GitHub ${p.theirs}, которых нет здесь. Так бывает, если устройство долго не синхронизировалось или историю на GitHub переписали.` });
      contentEl.createEl("p", { text: "Обычно правильно взять версию с GitHub. В любом случае проигравшая версия сохранится в резервной ветке backup/… на GitHub." });
    } else {
      contentEl.createEl("p", { text: "Эти заметки поменялись и здесь, и на другом устройстве. Выбери, какую версию оставить (название — открыть заметку). Всё остальное уже слито само." });
      this.choice = Object.fromEntries(p.files.map(f => [f.path, "mine"]));
      const list = contentEl.createDiv();
      const draw = () => {
        list.empty();
        for (const f of p.files) {
          const name = f.path.split("/").pop().replace(/\.md$/, "");
          const folder = f.path.split("/").slice(0, -1).join(" / ");
          const row = new Setting(list);
          const link = row.nameEl.createEl("a", { text: name, href: "#" });
          link.onclick = e => { e.preventDefault(); this.app.workspace.openLinkText(f.path, "", true); };
          row.descEl.createEl("div", { text: folder, attr: { style: "opacity:.7" } });
          row.descEl.createEl("div", { text: `💻 здесь: ${f.here} · ☁ на GitHub: ${f.github}` });
          row.addDropdown(d => d
            .addOption("mine", f.here === "удалён" ? "💻 моя — удалить" : "💻 моя версия")
            .addOption("github", f.github === "удалён" ? "☁ с GitHub — удалить" : "☁ версия с GitHub")
            .setValue(this.choice[f.path])
            .onChange(v => (this.choice[f.path] = v)));
        }
      };
      draw();
      new Setting(contentEl)
        .addButton(b => b.setButtonText("Все — мои").onClick(() => { p.files.forEach(f => (this.choice[f.path] = "mine")); draw(); }))
        .addButton(b => b.setButtonText("Все — с GitHub").onClick(() => { p.files.forEach(f => (this.choice[f.path] = "github")); draw(); }))
        .addButton(b => b.setButtonText("Применить").setCta().onClick(() => this.run("files")));
      contentEl.createEl("hr");
      contentEl.createEl("p", { text: "Или целиком:", attr: { style: "color:var(--text-muted)" } });
    }
    new Setting(contentEl)
      .setDesc("Резервная копия проигравшей версии сохранится в ветке backup/… на GitHub.")
      .addButton(b => { b.setButtonText("☁ Взять всё с GitHub").onClick(() => this.run("github")); if (p.kind === "diverged") b.setCta(); })
      .addButton(b => b.setButtonText("💻 Оставить всё моё").setWarning().onClick(() => this.run("mine")));
  }
  run(action) { this.close(); this.plugin.apply(action, this.choice); }
  onClose() { this.contentEl.empty(); }
}

// ── Настройки ──
class SyncSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this; const st = this.plugin.settings;
    containerEl.empty();
    containerEl.createEl("p", { text: "Синхронизация хранилища через git и SSH-ключ устройства. Подробно — заметка git-obsidian." });
    const save = () => this.plugin.saveSettings();
    new Setting(containerEl).setName("Интервал, минут").setDesc("Как часто синхронизироваться в фоне (не меньше 1).")
      .addText(t => t.setValue(String(st.intervalMin)).onChange(v => { st.intervalMin = Math.max(1, parseInt(v, 10) || 5); save(); }));
    new Setting(containerEl).setName("При открытии Obsidian").setDesc("Сразу подтянуть актуальную версию.")
      .addToggle(t => t.setValue(st.syncOnOpen).onChange(v => { st.syncOnOpen = v; save(); }));
    new Setting(containerEl).setName("При закрытии Obsidian").setDesc("Отправить последние изменения перед выходом (до 20 с).")
      .addToggle(t => t.setValue(st.syncOnQuit).onChange(v => { st.syncOnQuit = v; save(); }));
    new Setting(containerEl).setName("Уведомление после 🔄").setDesc("Показывать «Синхронизировано» / «Всё уже актуально» при ручной синхронизации.")
      .addToggle(t => t.setValue(st.notifyManual).onChange(v => { st.notifyManual = v; save(); }));
    new Setting(containerEl).setName("Быстрое соединение").setDesc("Держать одно SSH-подключение к GitHub 15 минут: повторные синхронизации за доли секунды вместо 4–5 с. Не работает на Windows (там игнорируется).")
      .addToggle(t => t.setValue(st.fastSsh).onChange(v => { st.fastSsh = v; save(); }));
    new Setting(containerEl).setName("Синхронизировать сейчас")
      .addButton(b => b.setButtonText("🔄 Синхронизировать").setCta().onClick(() => this.plugin.sync("кнопка")));
  }
}
