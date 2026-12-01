#!/usr/bin/env node
/* Публикация BabyName Solo в репозиторий GitHub Pages.
 *
 * Основной путь — GitHub Actions в aether-me/babyname-solo (см. solo/publishing/publish-solo.yml).
 * Этот скрипт нужен как запасной вариант и для публикации из этой машины:
 *
 *   node solo/tools/publish.js               — опубликовать приложение
 *   node solo/tools/publish.js --with-workflow — дополнительно установить workflow синхронизации
 *   node solo/tools/publish.js --no-wait     — не ждать пересборку GitHub Pages
 *
 * Токены не используются: применяются обычные git-учётные данные этой машины.
 */
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const SOLO = path.join(ROOT, "solo");
const REMOTE = process.env.SOLO_REMOTE || "https://github.com/aether-me/babyname-solo.git";
const BRANCH = process.env.SOLO_BRANCH || "main";
const SITE_URL = process.env.SOLO_SITE_URL || "https://aether-me.github.io/babyname-solo/";
const APPLICATION_FILES = ["index.html", "style.css", "names.js", "app.js", "manifest.json", "sw.js", "README.md"];
const APPLICATION_DIRS = ["icons"];
const WORKFLOW_SOURCE = path.join(SOLO, "publishing", "publish-solo.yml");
const WORKFLOW_TARGET = path.join(".github", "workflows", "publish-solo.yml");

const args = process.argv.slice(2);
const withWorkflow = args.includes("--with-workflow");
const waitForPages = !args.includes("--no-wait");

function run(command, commandArgs, cwd) {
  return execFileSync(command, commandArgs, {
    cwd: cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
}

function git(commandArgs, cwd) {
  return run("git", commandArgs, cwd).trim();
}

function checkSources() {
  const sw = fs.readFileSync(path.join(SOLO, "sw.js"), "utf8");
  if (sw.indexOf("__BUILD_ID__") === -1) throw new Error("В solo/sw.js нет метки __BUILD_ID__");
  for (const file of APPLICATION_FILES) {
    if (!fs.existsSync(path.join(SOLO, file))) throw new Error("Не найден solo/" + file);
  }
}

function copyApplication(work) {
  for (const file of APPLICATION_FILES) {
    fs.copyFileSync(path.join(SOLO, file), path.join(work, file));
  }
  for (const dir of APPLICATION_DIRS) {
    fs.cpSync(path.join(SOLO, dir), path.join(work, dir), { recursive: true });
  }
}

function stampBuild(work, build) {
  const swPath = path.join(work, "sw.js");
  const sw = fs.readFileSync(swPath, "utf8");
  fs.writeFileSync(swPath, sw.replace(/__BUILD_ID__/g, build), "utf8");
}

function push(work) {
  run("git", ["push", "origin", "HEAD:" + BRANCH], work);
}

async function waitForDeploy(build) {
  const url = SITE_URL + "sw.js";
  const deadline = Date.now() + 180000;
  let attempt = 0;

  while (Date.now() < deadline) {
    attempt += 1;
    try {
      const response = await fetch(url + "?build=" + build + "&try=" + attempt, { cache: "no-store" });
      if (response.ok) {
        const text = await response.text();
        if (text.indexOf(build) !== -1) return true;
      }
    } catch (error) {
      /* Страница ещё пересобирается. */
    }
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
  return false;
}

async function main() {
  checkSources();

  const build = git(["rev-parse", "--short=8", "HEAD"], ROOT);
  const dirty = git(["status", "--porcelain", "--", "solo"], ROOT);
  if (dirty) {
    console.warn("Внимание: в solo/ есть несохранённые изменения. Они будут опубликованы с меткой " + build + ".");
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "babyname-solo-publish-"));
  const work = path.join(tmp, "site");

  try {
    console.log("Клонирую " + REMOTE + " …");
    run("git", ["clone", "--quiet", REMOTE, work], os.tmpdir());

    for (const entry of fs.readdirSync(work)) {
      if (entry === ".git") continue;
      fs.rmSync(path.join(work, entry), { recursive: true, force: true });
    }

    copyApplication(work);
    stampBuild(work, build);
    fs.writeFileSync(path.join(work, ".nojekyll"), "", "utf8");

    if (withWorkflow) {
      if (!fs.existsSync(WORKFLOW_SOURCE)) throw new Error("Не найден " + WORKFLOW_SOURCE);
      fs.mkdirSync(path.join(work, ".github", "workflows"), { recursive: true });
      fs.copyFileSync(WORKFLOW_SOURCE, path.join(work, WORKFLOW_TARGET));
    }

    run("git", ["add", "-A"], work);
    if (!git(["status", "--porcelain"], work)) {
      console.log("Уже опубликовано: изменений нет (" + build + ").");
      return;
    }

    run("git", [
      "-c", "user.name=" + (process.env.GIT_AUTHOR_NAME || "Nikolay git"),
      "-c", "user.email=" + (process.env.GIT_AUTHOR_EMAIL || "brod30@yandex.ru"),
      "commit", "-m", "Publish Solo " + build
    ], work);

    try {
      push(work);
    } catch (error) {
      const message = String(error.stderr || error.stdout || error.message);
      if (/workflow/i.test(message)) {
        throw new Error(
          "GitHub отклонил .github/workflows: у текущего git-логина нет права workflow.\n" +
          "Повторите без --with-workflow или добавьте файл solo/publishing/publish-solo.yml через веб-интерфейс GitHub."
        );
      }
      throw error;
    }

    console.log("Опубликовано: " + SITE_URL + " (сборка " + build + ")");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  if (waitForPages) {
    console.log("Жду пересборку GitHub Pages (до 3 минут) …");
    const ready = await waitForDeploy(build);
    console.log(ready ? "GitHub Pages отдаёт сборку " + build + "." : "Пересборка ещё идёт — проверьте сайт через минуту.");
  }
}

main().catch(function (error) {
  console.error(error.message || String(error));
  process.exitCode = 1;
});
