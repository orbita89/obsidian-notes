// Vault Sync — синхронизация хранилища Obsidian через системный git (SSH-ключ устройства).
//   • при открытии: pull (подтянуть актуальное);
//   • каждые 5 минут и по кнопке: commit → pull --rebase → push;
//   • при закрытии: то же, блокирующе (до 20 с).
// Конфликт в одном и том же месте: побеждает версия этого устройства (rebase -X theirs),
// другая остаётся в истории git. Ошибки — в строке состояния и уведомлении.
const { Plugin, Notice } = require("obsidian");
const { execFile, execFileSync } = require("child_process");
const os = require("os");

const INTERVAL_MIN = 5;
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=10" };

module.exports = class VaultSync extends Plugin {
  async onload() {
    this.cwd = this.app.vault.adapter.basePath;
    this.busy = false;

    // obsidian-git включён в общем списке ради телефона (там нет системного git, Vault Sync не грузится).
    // На компьютере его выключаем только в памяти — без сохранения, список плагинов общий для всех устройств.
    const stopObsidianGit = () => this.app.plugins.plugins["obsidian-git"] && this.app.plugins.disablePlugin("obsidian-git");
    stopObsidianGit();

    this.status = this.addStatusBarItem();
    this.status.style.cursor = "pointer";
    this.status.onclick = () => this.sync("кнопка");
    this.setStatus("…");

    this.addRibbonIcon("refresh-cw", "Синхронизировать хранилище (git)", () => this.sync("кнопка"));
    this.addCommand({ id: "sync-now", name: "Синхронизировать сейчас", callback: () => this.sync("кнопка") });
    this.addCommand({ id: "pull-now", name: "Только подтянуть (pull)", callback: () => this.pull(true) });

    // Сразу после открытия — подтянуть актуальное, до того как начнутся правки.
    // Сразу после открытия — подтянуть актуальное (через 3 с: сперва гасим obsidian-git, чтобы не было двух git сразу).
    this.app.workspace.onLayoutReady(() => { stopObsidianGit(); window.setTimeout(() => this.pull(false), 3000); });
    this.registerInterval(window.setInterval(() => this.sync("таймер"), INTERVAL_MIN * 60 * 1000));

    // Закрытие приложения: блокирующая синхронизация, чтобы успеть до выхода.
    this.registerEvent(this.app.workspace.on("quit", () => this.syncBlocking()));
  }

  git(args) {
    return new Promise((resolve, reject) =>
      execFile("git", args, { cwd: this.cwd, env: ENV, timeout: 60000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) =>
        err ? reject(new Error((stderr || stdout || err.message).trim())) : resolve(stdout.trim())));
  }

  setStatus(text, title) {
    this.status.setText(`git ${text}`);
    this.status.setAttr("title", title ?? "Клик — синхронизировать сейчас");
  }

  fail(step, e) {
    const msg = String(e.message || e).split("\n").slice(0, 6).join("\n");
    this.setStatus("⚠ ошибка", `${step}: ${msg}\nКлик — повторить`);
    new Notice(`Синхронизация: ошибка (${step})\n${msg}`, 15000);
    console.error("[vault-sync]", step, e);
  }

  async commitAll() {
    await this.git(["add", "-A"]);
    const changed = await this.git(["status", "--porcelain"]);
    if (!changed) return 0;
    const n = changed.split("\n").length;
    await this.git(["commit", "-q", "-m", `${os.hostname()} ${new Date().toLocaleString("ru-RU")} (${n})`]);
    return n;
  }

  async pullRebase() {
    try {
      await this.git(["pull", "--rebase", "--autostash", "-X", "theirs", "origin", "main"]);
    } catch (e) {
      // Застрявший rebase не оставляем: откатываем и сообщаем.
      await this.git(["rebase", "--abort"]).catch(() => {});
      throw e;
    }
  }

  async pull(loud) {
    if (this.busy) return;
    this.busy = true;
    this.setStatus("⟳ pull");
    try {
      await this.commitAll();          // незакоммиченное не мешает rebase
      await this.pullRebase();
      this.setStatus(`✓ ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`);
      if (loud) new Notice("Хранилище обновлено");
    } catch (e) { this.fail("pull", e); }
    finally { this.busy = false; }
  }

  async sync(reason) {
    if (this.busy) return;
    this.busy = true;
    this.setStatus("⟳");
    try {
      const n = await this.commitAll();
      await this.pullRebase();
      const ahead = await this.git(["rev-list", "--count", "origin/main..HEAD"]);
      if (ahead !== "0") await this.git(["push", "-q", "origin", "HEAD:main"]);
      this.setStatus(`✓ ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`,
        `Последняя синхронизация (${reason}): изменений ${n}, отправлено коммитов ${ahead}`);
      if (reason === "кнопка") new Notice(`Синхронизировано: изменений ${n}, отправлено ${ahead}`);
    } catch (e) { this.fail("sync", e); }
    finally { this.busy = false; }
  }

  syncBlocking() {
    const run = args => execFileSync("git", args, { cwd: this.cwd, env: ENV, timeout: 20000, stdio: "pipe" }).toString().trim();
    try {
      run(["add", "-A"]);
      if (run(["status", "--porcelain"])) run(["commit", "-q", "-m", `${os.hostname()} ${new Date().toLocaleString("ru-RU")} (закрытие)`]);
      try { run(["pull", "--rebase", "--autostash", "-X", "theirs", "origin", "main"]); }
      catch (e) { try { run(["rebase", "--abort"]); } catch {} }
      run(["push", "-q", "origin", "HEAD:main"]);
    } catch (e) { console.error("[vault-sync] quit", e); }   // при выходе показать некому; следующий запуск догонит
  }
};
