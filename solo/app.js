// Одиночный выбор имени: 15 карточек, свайпы, сохранение на устройстве.
// Приложение полностью автономно: без Supabase, комнат и регистрации.
(function () {
  "use strict";

  var STORAGE_KEY = "babynameSolo.v2";
  var TOTAL = SOLO_NAMES.length;
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Мягкие фоны карточек: по одному на каждое имя.
  var WASHES = [
    "linear-gradient(150deg,#ffd6df,#f3b7d0)",
    "linear-gradient(150deg,#ffe0c7,#ffb59b)",
    "linear-gradient(150deg,#f3d9ff,#cbb4ff)",
    "linear-gradient(150deg,#d9f0ff,#a9cdfd)",
    "linear-gradient(150deg,#d9ffe9,#a8e6c4)",
    "linear-gradient(150deg,#fff3c9,#ffd98a)",
    "linear-gradient(150deg,#ffd9e8,#e7b3ff)",
    "linear-gradient(150deg,#d8e4ff,#b4b9ff)",
    "linear-gradient(150deg,#ffe2d6,#ffc0b8)",
    "linear-gradient(150deg,#e3ffe2,#b6e6a8)",
    "linear-gradient(150deg,#ffe6f0,#ffb3c8)",
    "linear-gradient(150deg,#e8dbff,#c3a6ff)",
    "linear-gradient(150deg,#d6f7f2,#9fe0d8)",
    "linear-gradient(150deg,#fff0d6,#f8cf9b)",
    "linear-gradient(150deg,#ffdce5,#f0b6e8)"
  ];

  function $(id) { return document.getElementById(id); }

  var ui = {
    home: $("home-button"),
    welcome: $("view-welcome"),
    deckView: $("view-deck"),
    resultView: $("view-result"),
    chosenView: $("view-chosen"),
    form: $("name-form"),
    input: $("player-name"),
    start: $("start-button"),
    resume: $("resume-button"),
    deck: $("deck"),
    progress: $("progress"),
    progressBar: $("progress-bar"),
    progressLabel: $("progress-label"),
    likedCount: $("liked-count"),
    skip: $("skip-button"),
    undo: $("undo-button"),
    like: $("like-button"),
    resultTitle: $("result-title"),
    resultSubtitle: $("result-subtitle"),
    likedList: $("liked-list"),
    restart: $("restart-button"),
    resultUndo: $("result-undo"),
    chosenName: $("chosen-name"),
    chosenForms: $("chosen-forms"),
    heartRain: $("heart-rain"),
    chosenShare: $("chosen-share"),
    chosenBack: $("chosen-back"),
    chosenRestart: $("chosen-restart"),
    dialog: $("confirm-dialog"),
    dialogText: $("confirm-text"),
    dialogYes: $("confirm-yes"),
    dialogNo: $("confirm-no"),
    toast: $("toast"),
    tagline: $("tagline"),
    footer: $("footer")
  };

  var state = loadState();
  var activeView = "welcome";
  var busy = false;
  var drag = null;
  var toastTimer = null;

  // ── Состояние ──────────────────────────────────────────────

  function emptyState() {
    return { v: 2, name: "", decisions: [], chosen: null };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") return emptyState();

      var name = typeof data.name === "string" ? data.name.slice(0, 40) : "";
      var seen = {};
      var decisions = [];
      if (Array.isArray(data.decisions)) {
        data.decisions.forEach(function (item) {
          if (!item || typeof item.name !== "string") return;
          if (item.dir !== "like" && item.dir !== "skip") return;
          if (seen[item.name]) return;
          if (!SOLO_NAMES.some(function (n) { return n.name === item.name; })) return;
          seen[item.name] = true;
          decisions.push({ name: item.name, dir: item.dir });
        });
      }

      var chosen = null;

      // Решения всегда идут по порядку каталога. Если сохранение повреждено,
      // оставляем только корректный префикс, чтобы карточки не повторялись.
      var prefix = [];
      for (var i = 0; i < decisions.length; i += 1) {
        if (!SOLO_NAMES[i] || decisions[i].name !== SOLO_NAMES[i].name) break;
        prefix.push(decisions[i]);
      }

      if (typeof data.chosen === "string") {
        var picked = prefix.some(function (d) {
          return d.name === data.chosen && d.dir === "like";
        });
        if (picked) chosen = data.chosen;
      }

      return { v: 2, name: name, decisions: prefix.slice(0, TOTAL), chosen: chosen };
    } catch (error) {
      return emptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      // Приватный режим или переполненное хранилище: приложение продолжит работать.
    }
  }

  function isFinished() {
    return state.decisions.length >= TOTAL;
  }

  function currentItem() {
    return SOLO_NAMES[state.decisions.length] || null;
  }

  function likedItems() {
    return state.decisions
      .filter(function (d) { return d.dir === "like"; })
      .map(function (d) {
        return SOLO_NAMES.find(function (n) { return n.name === d.name; });
      })
      .filter(Boolean);
  }

  function findItem(name) {
    return SOLO_NAMES.find(function (n) { return n.name === name; }) || null;
  }

  // ── Экраны ─────────────────────────────────────────────────

  function show(view) {
    activeView = view;
    ui.welcome.hidden = view !== "welcome";
    ui.deckView.hidden = view !== "deck";
    ui.resultView.hidden = view !== "result";
    ui.chosenView.hidden = view !== "chosen";
    ui.home.hidden = view === "welcome";

    if (view === "welcome") {
      ui.tagline.textContent = "Один выбор — одно имя";
      ui.footer.textContent = "Без регистрации и без интернета — данные остаются у вас";
    } else if (view === "deck") {
      ui.tagline.textContent = state.name ? "Выбирает " + state.name : "Выбирайте спокойно";
      ui.footer.textContent = "Свайп вправо — нравится, влево — пропустить";
    } else if (view === "result") {
      ui.tagline.textContent = state.name ? "Готово, " + state.name : "Выбор сделан";
      ui.footer.textContent = "Можно вернуться к списку или пройти заново";
    } else {
      ui.tagline.textContent = "С любовью";
      ui.footer.textContent = "Решение сохранено на этом устройстве";
    }
  }

  function showWelcome() {
    ui.input.value = state.name || "";
    ui.input.classList.remove("invalid");

    var hasProgress = state.decisions.length > 0;
    ui.resume.hidden = !hasProgress;
    if (hasProgress) {
      ui.resume.textContent = state.name
        ? "Продолжить как " + state.name
        : "Продолжить выбор";
    }
    ui.start.textContent = hasProgress ? "Начать заново" : "Начать выбирать";
    show("welcome");
  }

  function showDeck() {
    if (isFinished()) {
      showResult();
      return;
    }
    renderDeck();
    show("deck");
  }

  function showResult() {
    renderResult();
    show("result");
  }

  function showChosen() {
    var item = findItem(state.chosen);
    if (!item) {
      state.chosen = null;
      saveState();
      showResult();
      return;
    }

    ui.chosenName.textContent = item.name;
    ui.chosenForms.replaceChildren();
    item.forms.forEach(function (form) {
      var li = document.createElement("li");
      li.textContent = form;
      ui.chosenForms.appendChild(li);
    });

    ui.heartRain.replaceChildren();
    for (var i = 0; i < 12; i += 1) {
      var heart = document.createElement("span");
      heart.textContent = i % 3 === 0 ? "♡" : "♥";
      heart.style.left = (5 + Math.random() * 90) + "%";
      heart.style.fontSize = (14 + Math.random() * 16) + "px";
      heart.style.animationDelay = (Math.random() * 1.6) + "s";
      heart.style.animationDuration = (2.2 + Math.random() * 1.8) + "s";
      heart.style.color = i % 2 ? "#ef4775" : "#a55bd6";
      ui.heartRain.appendChild(heart);
    }

    show("chosen");
  }

  // ── Колода ─────────────────────────────────────────────────

  function renderDeck() {
    var index = state.decisions.length;
    if (index >= TOTAL) {
      showResult();
      return;
    }

    busy = false;
    drag = null;
    ui.deck.replaceChildren();

    for (var offset = 0; offset < 3; offset += 1) {
      var item = SOLO_NAMES[index + offset];
      if (!item) break;

      var card = document.createElement("article");
      card.className = "card" + (offset === 0 ? " top" : "");
      card.dataset.pos = String(offset);
      card.style.setProperty("--wash", WASHES[(index + offset) % WASHES.length]);

      var glow = document.createElement("div");
      glow.className = "card-glow";

      var letter = document.createElement("div");
      letter.className = "card-letter";
      letter.setAttribute("aria-hidden", "true");
      letter.textContent = item.name.charAt(0);

      var likeStamp = document.createElement("div");
      likeStamp.className = "stamp like";
      likeStamp.textContent = "Нравится";

      var nopeStamp = document.createElement("div");
      nopeStamp.className = "stamp nope";
      nopeStamp.textContent = "Пропустить";

      var body = document.createElement("div");
      body.className = "card-body";

      var title = document.createElement("h2");
      title.textContent = item.name;

      var forms = document.createElement("ul");
      forms.className = "forms";
      item.forms.forEach(function (form) {
        var li = document.createElement("li");
        li.textContent = form;
        forms.appendChild(li);
      });

      body.appendChild(title);
      body.appendChild(forms);
      card.appendChild(glow);
      card.appendChild(letter);
      card.appendChild(likeStamp);
      card.appendChild(nopeStamp);
      card.appendChild(body);

      if (offset === 0) {
        card.setAttribute("role", "group");
        card.setAttribute("aria-label", item.name + ". " + item.forms.join(", "));
        attachSwipe(card);
      }

      ui.deck.appendChild(card);
    }

    var liked = likedItems().length;
    ui.progressLabel.textContent = Math.min(index + 1, TOTAL) + " из " + TOTAL;
    ui.likedCount.textContent = "♥ " + liked;
    ui.progressBar.style.width = (index / TOTAL) * 100 + "%";
    ui.progress.setAttribute("aria-valuenow", String(index));

    ui.skip.disabled = false;
    ui.like.disabled = false;
    ui.undo.disabled = index === 0;
  }

  function attachSwipe(card) {
    card.addEventListener("pointerdown", function (event) {
      if (busy || event.button !== 0 || !event.isPrimary) return;
      drag = {
        card: card,
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        dx: 0,
        dy: 0,
        lastX: event.clientX,
        lastT: performance.now(),
        vx: 0
      };
      card.classList.add("dragging");
      try { card.setPointerCapture(event.pointerId); } catch (error) { /* не критично */ }
    });

    card.addEventListener("pointermove", function (event) {
      if (!drag || drag.id !== event.pointerId) return;

      var now = performance.now();
      var dt = now - drag.lastT;
      if (dt > 0) {
        drag.vx = (event.clientX - drag.lastX) / dt;
        drag.lastX = event.clientX;
        drag.lastT = now;
      }
      drag.dx = event.clientX - drag.startX;
      drag.dy = event.clientY - drag.startY;
      paintDrag();
    });

    card.addEventListener("pointerup", function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      var dx = drag.dx;
      var flick = Math.abs(drag.vx) > 0.55 && Math.abs(dx) > 26;

      if (Math.abs(dx) > 86 || flick) {
        var dir = dx > 0 ? "like" : "skip";
        drag.card.classList.remove("dragging");
        drag = null;
        commit(dir, dx >= 0 ? 1 : -1);
      } else {
        snapBack();
      }
    });

    card.addEventListener("pointercancel", function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      snapBack();
    });
  }

  function paintDrag() {
    if (!drag) return;
    var dx = drag.dx;
    var dy = drag.dy;
    var rotation = Math.max(-18, Math.min(18, dx / 16));
    drag.card.style.transform = "translate(" + dx + "px," + dy * 0.25 + "px) rotate(" + rotation + "deg)";

    var like = drag.card.querySelector(".stamp.like");
    var nope = drag.card.querySelector(".stamp.nope");
    if (like) like.style.opacity = String(Math.max(0, Math.min(1, dx / 90)));
    if (nope) nope.style.opacity = String(Math.max(0, Math.min(1, -dx / 90)));
  }

  function snapBack() {
    if (!drag) return;
    var card = drag.card;
    drag = null;
    card.classList.remove("dragging");
    card.style.transform = "";
    var like = card.querySelector(".stamp.like");
    var nope = card.querySelector(".stamp.nope");
    if (like) like.style.opacity = "0";
    if (nope) nope.style.opacity = "0";
  }

  function commit(dir, sign) {
    if (busy || !currentItem()) return;
    busy = true;

    var card = ui.deck.querySelector(".card.top");
    if (card) {
      card.classList.add("fly");
      card.style.transform = "translate(" + sign * 135 + "%," + sign * 14 + "px) rotate(" + sign * 22 + "deg)";
    }

    if (navigator.vibrate) {
      try { navigator.vibrate(dir === "like" ? 14 : 8); } catch (error) { /* не критично */ }
    }

    state.decisions.push({ name: currentItem().name, dir: dir });
    state.chosen = null;
    saveState();

    ui.skip.disabled = true;
    ui.like.disabled = true;
    ui.undo.disabled = true;

    window.setTimeout(function () {
      busy = false;
      // Если пользователь уже ушёл с колоды (например, нажал «Сначала»),
      // не возвращаем его принудительно назад.
      if (activeView !== "deck") return;
      if (isFinished()) showResult();
      else renderDeck();
    }, reducedMotion ? 20 : 290);
  }

  function undo() {
    if (busy || state.decisions.length === 0) return;
    state.decisions.pop();
    state.chosen = null;
    saveState();
    renderDeck();
  }

  // ── Итог ───────────────────────────────────────────────────

  function renderResult() {
    var liked = likedItems();
    ui.likedList.replaceChildren();

    ui.resultTitle.textContent = liked.length
      ? "Имена, которые понравились"
      : "Пока ничего не выбрано";

    ui.resultSubtitle.textContent = liked.length
      ? liked.length + " из " + TOTAL + " — выберите одно, если уже готовы."
      : "Вы пропустили все " + TOTAL + " имён. Можно пройти заново — вкус иногда меняется.";

    if (!liked.length) {
      var empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "Ни одно имя не зацепило. Это нормально: попробуйте ещё раз или вернитесь позже.";
      ui.likedList.appendChild(empty);
    } else {
      liked.forEach(function (item) {
        var li = document.createElement("li");
        li.dataset.pick = item.name;

        var initial = document.createElement("span");
        initial.className = "liked-initial";
        initial.setAttribute("aria-hidden", "true");
        initial.textContent = item.name.charAt(0);

        var text = document.createElement("div");
        text.className = "liked-text";
        var title = document.createElement("b");
        title.textContent = item.name;
        var forms = document.createElement("small");
        forms.textContent = item.forms.join(" · ");
        text.appendChild(title);
        text.appendChild(forms);

        var pick = document.createElement("button");
        pick.type = "button";
        pick.className = "pick";
        pick.dataset.pick = item.name;
        pick.setAttribute("aria-label", "Выбрать имя " + item.name);
        pick.textContent = "Выбрать";

        li.appendChild(initial);
        li.appendChild(text);
        li.appendChild(pick);
        ui.likedList.appendChild(li);
      });
    }

    ui.restart.textContent = liked.length ? "Пройти заново" : "Попробовать ещё раз";
    ui.resultUndo.disabled = state.decisions.length === 0;
  }

  function openConfirm(name) {
    var item = findItem(name);
    if (!item || ui.dialog.open) return;
    ui.dialog.dataset.name = name;
    ui.dialogText.textContent = "«" + name + "» станет финальным именем. Потом можно вернуться и выбрать другое.";
    if (typeof ui.dialog.showModal === "function") {
      ui.dialog.showModal();
    } else {
      ui.dialog.setAttribute("open", "");
    }
  }

  function closeConfirm() {
    if (typeof ui.dialog.close === "function") ui.dialog.close();
    else ui.dialog.removeAttribute("open");
  }

  function confirmChoice() {
    var name = ui.dialog.dataset.name;
    if (!findItem(name)) return;
    state.chosen = name;
    saveState();
    closeConfirm();
    showChosen();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast("Текст скопирован — можно вставить в сообщение");
      }).catch(function () {
        toast(text);
      });
      return;
    }
    toast(text);
  }

  function shareChosen() {
    var item = findItem(state.chosen);
    if (!item) return;

    var text = "Мы выбрали имя для малыша: " + item.name;
    if (item.forms.length) text += " (" + item.forms.join(", ") + ")";
    text += " ❤️";

    if (navigator.share) {
      navigator.share({ title: "Имя малышу", text: text }).catch(function (error) {
        // Отмена выбора — нормальный сценарий, остальное копируем в буфер.
        if (error && error.name === "AbortError") return;
        copyText(text);
      });
      return;
    }
    copyText(text);
  }

  function toast(message) {
    ui.toast.textContent = message;
    ui.toast.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      ui.toast.classList.remove("show");
    }, 2600);
  }

  // ── Запуск нового прохода ──────────────────────────────────

  function startFresh(name) {
    state = { v: 2, name: name, decisions: [], chosen: null };
    saveState();
    showDeck();
  }

  // ── События ────────────────────────────────────────────────

  ui.form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = ui.input.value.trim().replace(/\s+/g, " ").slice(0, 40);

    if (!name) {
      ui.input.classList.add("invalid");
      ui.input.focus();
      toast("Напишите, как вас зовут");
      return;
    }
    ui.input.classList.remove("invalid");

    // «Начать заново» действительно начинает новый проход.
    // Продолжить прежний можно отдельной кнопкой «Продолжить».
    startFresh(name);
  });

  ui.input.addEventListener("input", function () {
    ui.input.classList.remove("invalid");
  });

  ui.resume.addEventListener("click", function () {
    if (state.chosen) showChosen();
    else if (isFinished()) showResult();
    else if (state.decisions.length) showDeck();
    else showWelcome();
  });

  ui.home.addEventListener("click", showWelcome);
  ui.skip.addEventListener("click", function () { commit("skip", -1); });
  ui.like.addEventListener("click", function () { commit("like", 1); });
  ui.undo.addEventListener("click", undo);

  ui.restart.addEventListener("click", function () {
    startFresh(state.name || ui.input.value.trim());
  });
  ui.resultUndo.addEventListener("click", function () {
    if (!state.decisions.length) return;
    state.decisions.pop();
    state.chosen = null;
    saveState();
    showDeck();
  });
  ui.chosenRestart.addEventListener("click", function () {
    startFresh(state.name || "");
  });
  ui.chosenBack.addEventListener("click", showResult);
  ui.chosenShare.addEventListener("click", shareChosen);

  ui.likedList.addEventListener("click", function (event) {
    var target = event.target.closest("[data-pick]");
    if (target) openConfirm(target.dataset.pick);
  });

  ui.dialogYes.addEventListener("click", confirmChoice);
  ui.dialogNo.addEventListener("click", closeConfirm);
  ui.dialog.addEventListener("click", function (event) {
    if (event.target === ui.dialog) closeConfirm();
  });

  document.addEventListener("keydown", function (event) {
    if (ui.dialog.open) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (activeView === "deck") {
      if (event.key === "ArrowRight") { event.preventDefault(); commit("like", 1); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); commit("skip", -1); }
      else if (event.key === "Backspace" || event.key.toLowerCase() === "z") { event.preventDefault(); undo(); }
    }
  });

  // ── Обновление приложения ──────────────────────────────────

  (function setupServiceWorker() {
    if (!("serviceWorker" in navigator)) return;

    var bar = document.getElementById("update-bar");
    var button = document.getElementById("update-button");
    var hadController = !!navigator.serviceWorker.controller;
    var reloading = false;
    var waitingWorker = null;

    function offerUpdate(worker) {
      waitingWorker = worker;
      if (bar) bar.hidden = false;
      document.body.classList.add("update-ready");
    }

    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });

    if (button) {
      button.addEventListener("click", function () {
        if (waitingWorker) waitingWorker.postMessage({ type: "SKIP_WAITING" });
        else location.reload();
      });
    }

    navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" }).then(function (registration) {
      function track(worker) {
        if (!worker) return;
        function check() {
          if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
        }
        check();
        worker.addEventListener("statechange", check);
      }

      track(registration.installing);
      track(registration.waiting);
      registration.addEventListener("updatefound", function () {
        track(registration.installing);
      });

      function checkForUpdate() {
        if (document.hidden) return;
        registration.update().catch(function () {});
      }

      document.addEventListener("visibilitychange", checkForUpdate);
      setInterval(checkForUpdate, 60 * 60 * 1000);
    }).catch(function () {
      /* Без Service Worker приложение работает как обычная страница. */
    });
  })();

  // ── Старт ──────────────────────────────────────────────────

  if (state.chosen) showChosen();
  else if (isFinished()) showResult();
  else if (state.decisions.length) showDeck();
  else showWelcome();
})();
