(function () {
  "use strict";
  var root = document.documentElement;
  root.classList.add("js");
  var key = "atv-pack.favorites.v1";
  var haveStorage = false;
  var favorites = [];
  try {
    localStorage.setItem(key + ".test", "1");
    localStorage.removeItem(key + ".test");
    haveStorage = true;
    root.classList.add("storage");
  } catch (error) {
    /* The catalog works with storage disabled. */
  }
  function readFavorites() {
    try {
      var stored = JSON.parse(localStorage.getItem(key) || "[]");
      favorites = Array.isArray(stored) ? stored : [];
    } catch (error) {
      favorites = [];
    }
  }
  if (haveStorage) readFavorites();
  var toggle = document.querySelector("[data-fav]");
  function updateToggle() {
    if (!toggle) return;
    var selected = favorites.indexOf(toggle.dataset.fav) !== -1;
    toggle.setAttribute("aria-pressed", String(selected));
    toggle.querySelector("span").textContent = selected
      ? "В избранном"
      : "В избранное";
  }
  if (toggle && haveStorage) {
    updateToggle();
    toggle.addEventListener("click", function () {
      readFavorites();
      var id = toggle.dataset.fav;
      var index = favorites.indexOf(id);
      if (index === -1) favorites.push(id);
      else favorites.splice(index, 1);
      try {
        localStorage.setItem(key, JSON.stringify(favorites));
      } catch (error) {
        readFavorites();
      }
      updateToggle();
    });
  }
  var catalog = document.querySelector("[data-catalog]");
  var grid = document.querySelector("[data-grid]");
  var favoritePage = catalog && catalog.hasAttribute("data-favorites");
  var cards = grid
    ? Array.prototype.slice.call(grid.querySelectorAll("[data-app]"))
    : [];
  var search = document.querySelector("input[type=search]");
  var sort = document.querySelector("select");
  function render() {
    if (!catalog) return;
    var needle = search.value.trim().toLocaleLowerCase();
    var ordered = cards.slice();
    if (sort.value === "name")
      ordered.sort(function (a, b) {
        return a.dataset.title.localeCompare(b.dataset.title, "ru");
      });
    if (sort.value === "date")
      ordered.sort(function (a, b) {
        return (
          (Date.parse(b.dataset.date) || 0) - (Date.parse(a.dataset.date) || 0)
        );
      });
    var count = 0;
    ordered.forEach(function (card) {
      var show =
        card.dataset.title.toLocaleLowerCase().indexOf(needle) !== -1 &&
        (!favoritePage || favorites.indexOf(card.dataset.app) !== -1);
      card.hidden = !show;
      if (show) count++;
      grid.appendChild(card);
    });
    catalog.querySelector("[data-count]").textContent = String(count);
    var empty = catalog.querySelector("[data-empty]");
    if (favoritePage && !haveStorage)
      empty.textContent =
        "Избранное недоступно: браузер запретил локальное хранение данных.";
    empty.hidden = count > 0;
  }
  function remember(card) {
    if (!catalog) return;
    try {
      history.replaceState(
        {
          atvCatalog: true,
          query: search.value,
          sort: sort.value,
          id: card ? card.dataset.app : "",
          y: window.scrollY,
        },
        "",
      );
    } catch (error) {
      /* Some TV browsers limit history state. */
    }
  }
  function restore() {
    if (haveStorage) {
      readFavorites();
      updateToggle();
    }
    if (!catalog) return;
    var state = history.state;
    if (state && state.atvCatalog) {
      search.value = state.query || "";
      sort.value = state.sort || "default";
    }
    render();
    if (state && state.id) {
      var last = cards.filter(function (card) {
        return !card.hidden && card.dataset.app === state.id;
      })[0];
      if (last) {
        last.focus();
        window.scrollTo(0, state.y || 0);
      }
    }
  }
  if (catalog) {
    search.addEventListener("input", function () {
      render();
      remember();
    });
    sort.addEventListener("change", function () {
      render();
      remember();
    });
    cards.forEach(function (card) {
      card.addEventListener("click", function () {
        remember(card);
      });
    });
    restore();
  }
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) restore();
  });
  window.addEventListener("storage", function (event) {
    if (event.key === key) {
      var active = document.activeElement;
      readFavorites();
      updateToggle();
      render();
      if (active && active.dataset.app) {
        if (active.hidden) search.focus();
        else active.focus();
      }
    }
  });
  var selector =
    "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),summary";
  function available() {
    return Array.prototype.filter.call(
      document.querySelectorAll(selector),
      function (node) {
        return (
          !node.classList.contains("skip") &&
          node.getClientRects().length &&
          !node.closest("[hidden]")
        );
      },
    );
  }
  function move(keyName) {
    var nodes = available();
    var current = document.activeElement;
    if (nodes.indexOf(current) < 0) {
      var start =
        document.querySelector(
          ".hero a, .back, .chip.selected, .instructions a",
        ) || nodes[0];
      if (start) start.focus();
      return;
    }
    var currentRect = current.getBoundingClientRect();
    var horizontal = keyName === "ArrowLeft" || keyName === "ArrowRight";
    var sign = keyName === "ArrowUp" || keyName === "ArrowLeft" ? -1 : 1;
    var best = null,
      lowest = Infinity;
    nodes.forEach(function (node) {
      if (node === current) return;
      var rect = node.getBoundingClientRect();
      var dx =
        (rect.left + rect.right - currentRect.left - currentRect.right) / 2;
      var dy =
        (rect.top + rect.bottom - currentRect.top - currentRect.bottom) / 2;
      var distance = sign * (horizontal ? dx : dy);
      if (distance < 1) return;
      var cross = Math.abs(horizontal ? dy : dx);
      var overlap = horizontal
        ? Math.min(currentRect.bottom, rect.bottom) -
          Math.max(currentRect.top, rect.top)
        : Math.min(currentRect.right, rect.right) -
          Math.max(currentRect.left, rect.left);
      if (overlap <= 0 && cross > distance * 2) return;
      var rank = distance + cross * 2 + (overlap > 0 ? 0 : 350);
      if (rank < lowest) {
        best = node;
        lowest = rank;
      }
    });
    if (best) best.focus();
  }
  document.addEventListener("keydown", function (event) {
    var keyName =
      event.key ||
      {
        19: "ArrowUp",
        20: "ArrowDown",
        21: "ArrowLeft",
        22: "ArrowRight",
        23: "Enter",
        37: "ArrowLeft",
        38: "ArrowUp",
        39: "ArrowRight",
        40: "ArrowDown",
        4: "BrowserBack",
        461: "BrowserBack",
        10009: "BrowserBack",
      }[event.keyCode];
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var active = document.activeElement,
      tag = active.tagName;
    if (
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(keyName) >= 0
    ) {
      if (
        tag === "INPUT" &&
        active.value &&
        (keyName === "ArrowLeft" || keyName === "ArrowRight")
      )
        return;
      if (
        tag === "SELECT" &&
        (keyName === "ArrowUp" || keyName === "ArrowDown")
      )
        return;
      event.preventDefault();
      move(keyName);
    } else if (keyName === "Escape" || keyName === "BrowserBack") {
      if (tag === "SELECT") return;
      if (tag === "INPUT" && active.value) {
        event.preventDefault();
        active.value = "";
        render();
        remember();
        return;
      }
      var open = active.closest("details[open]");
      if (open) {
        event.preventDefault();
        open.open = false;
        open.querySelector("summary").focus();
        return;
      }
      var back = document.querySelector(".back");
      if (back) {
        event.preventDefault();
        if (
          document.referrer &&
          new URL(document.referrer).origin === location.origin &&
          history.length > 1
        )
          history.back();
        else location.assign(back.href);
      }
    } else if (event.keyCode === 23 && active.matches(selector)) {
      event.preventDefault();
      active.click();
    }
  });
})();
