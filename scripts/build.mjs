import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = fileURLToPath(new URL("../", import.meta.url));
const dest = path.join(base, "dist");
const read = (name) =>
  JSON.parse(
    fs.readFileSync(path.join(base, name), "utf8").replace(/^\uFEFF/, ""),
  );
const config = read("config.json");
const apps = read("data/apps.json");
const releases = read("data/releases.json");
const changes = read("data/changelog.json");
const exists = (relative) => fs.existsSync(path.join(base, relative));
const brand = config.name;
const categories = config.categories;
const buildDay = Date.now();
const e = (value) =>
  String(value ?? "").replace(
    /[<>&"']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const web = (url) => {
  if (!url) return "";
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw Error("Expected public HTTPS URL: " + url);
  return e(parsed.href);
};
const slug = (value) => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(value))
    throw Error("Invalid identifier: " + value);
  return value;
};
if (new Set(apps.map((a) => slug(a.id))).size !== apps.length)
  throw Error("Duplicate application IDs");
Object.keys(categories).forEach(slug);
function write(name, html) {
  const finalPath = path.join(dest, name);
  fs.mkdirSync(path.dirname(finalPath), { recursive: true });
  fs.writeFileSync(finalPath, html);
}
const symbols = {
  tv: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M8 22h8"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  star: '<path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>',
  heart:
    '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book: '<path d="M3 5c3-1.5 6-1.5 9 1 3-2.5 6-2.5 9-1v14c-3-1.5-6-1.5-9 1-3-2.5-6-2.5-9-1zM12 6v14"/>',
  sort: '<path d="M3 6h15M3 12h11M3 18h7m8-7v9m-3-3 3 3 3-3"/>',
  down: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  external: '<path d="M14 4h6v6m-1-5-9 9m-1-9H4v15h15v-5"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-11v2"/>',
  play: '<path fill="currentColor" stroke="none" d="m8 4 13 8-13 8z"/>',
  filter: '<path d="M3 6h18M6 12h12m-9 6h6"/>',
};
const ico = (name) =>
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  symbols[name] +
  "</svg>";
const favKey = "favorites";
const channelNames = {
  stable: "Стабильная версия",
  beta: "Бета-версия",
  prerelease: "Предварительная версия",
};
const fmtDate = (value) =>
  !value || Number.isNaN(Date.parse(value))
    ? ""
    : new Intl.DateTimeFormat("ru-RU", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(value));
const size = (bytes) =>
  bytes > 0
    ? (bytes / 1048576).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) +
      " МиБ"
    : "";
const recent = (value, days = config.updatedDays || 30) => {
  const elapsed = buildDay - Date.parse(value);
  return elapsed >= 0 && elapsed < days * 86400000;
};
const categoryName = (app) => categories[app.category] || app.category;
const latest = (app) =>
  releases[app.id]?.stable?.[0] ||
  releases[app.id]?.beta?.[0] ||
  releases[app.id]?.prerelease?.[0];
const appPath = (app) => "apps/" + slug(app.id) + ".html";
const localArt = (id) =>
  ["png", "webp", "jpg"]
    .map((ext) => "assets/icons/" + id + "." + ext)
    .find(exists);
const color = (id) =>
  ({
    smarttube: "#ed4d37",
    prisma: "#994dfe",
    seena: "#5071eb",
    happ: "#14a9ca",
    lazymedia: "#e98837",
    televizo: "#3978f8",
    rezka: "#ba3749",
    "hdrezka-app": "#f04c3d",
    "hdrezka-tv": "#35a6c5",
    "send-files-to-tv": "#2aa99e",
  })[id] || "#5671ba";
function poster(app, prefix, large = false) {
  const art =
    localArt(app.id) || (app.tvBanner && exists(app.tvBanner) && app.tvBanner);
  return (
    '<span class="poster ' +
    (large ? "poster-large" : "") +
    '" style="--tile:' +
    color(app.id) +
    '">' +
    (art
      ? '<img class="' +
        (art === app.tvBanner ? "banner-art" : "") +
        '" src="' +
        prefix +
        e(art) +
        '" alt="" width="80" height="80">'
      : '<b aria-hidden="true">' +
        e(app.name.slice(0, 2).toUpperCase()) +
        "</b>") +
    "</span>"
  );
}
function button(url, label, icon, kind = "ghost") {
  return (
    '<a class="button ' +
    kind +
    '" href="' +
    url +
    '">' +
    (icon ? ico(icon) : "") +
    label +
    "</a>"
  );
}
function doc({ title, level = 0, page = "catalog", content, heading = "" }) {
  const p = "../".repeat(level);
  const link = (href, text, key, icon, extra = "") =>
    '<a class="navlink ' +
    (key === page ? "current" : "") +
    '" ' +
    (key === page ? 'aria-current="page"' : "") +
    " " +
    extra +
    ' href="' +
    p +
    href +
    '">' +
    ico(icon) +
    "<span>" +
    text +
    "</span></a>";
  return (
    '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111419"><title>' +
    e(title) +
    " · " +
    e(brand) +
    '</title><link rel="stylesheet" href="' +
    p +
    'assets/css/site.css"><script defer src="' +
    p +
    'assets/js/site.js"></script></head><body data-root="' +
    p +
    '"><a class="skip" href="#main">К содержанию</a><header><div class="shell header"><a class="brand" href="' +
    p +
    'index.html" aria-label="' +
    e(brand) +
    ', главная"><i>' +
    ico("tv") +
    "</i>" +
    e(brand) +
    '</a><nav aria-label="Основная навигация">' +
    link("index.html", "Каталог", "catalog", "grid") +
    link("favorites.html", "Избранное", favKey, "heart", "data-with-storage") +
    link("history.html", "Обновления", "history", "time") +
    "</nav>" +
    button(p + "guide.html", "<span>Установка</span>", "book", "guide-button") +
    '</div></header><main class="shell" id="main" tabindex="-1">' +
    (heading ? "<h1>" + e(heading) + "</h1>" : "") +
    content +
    '</main><footer><div class="shell"><span>' +
    e(brand) +
    '</span><div class="footer-links"><a href="' +
    p +
    'simple.html">Простой каталог</a><a href="' +
    p +
    'guide.html">Как установить APK на телевизор</a></div></div></footer></body></html>'
  );
}
function marks(app) {
  const rel = latest(app),
    tags = [];
  if (app.recommended)
    tags.push(
      '<span class="tag accent">' + ico("star") + " Рекомендуем</span>",
    );
  if (app.license?.spdx && app.license?.source && app.license?.url)
    tags.push(
      '<a class="tag" href="' +
        web(app.license.url) +
        '">Open source · ' +
        e(app.license.spdx) +
        "</a>",
    );
  if (recent(app.addedAt, config.newDays || 14))
    tags.push('<span class="tag">Новое</span>');
  if (recent(rel?.date)) tags.push('<span class="tag">Обновлено</span>');
  if (rel && !releases[app.id]?.stable?.length)
    tags.push('<span class="tag">Предрелиз</span>');
  return tags.join("");
}
function card(app, prefix) {
  const rel = latest(app);
  return (
    '<a class="card" data-app="' +
    app.id +
    '" data-title="' +
    e(app.name) +
    '" data-date="' +
    e(rel?.date || "") +
    '" href="' +
    prefix +
    appPath(app) +
    '">' +
    poster(app, prefix) +
    '<span class="card-copy"><span class="category">' +
    e(categoryName(app)) +
    "</span><strong>" +
    e(app.name) +
    '</strong><span class="desc">' +
    e(app.description) +
    '</span><span class="card-meta">' +
    (rel
      ? "<span>v" +
        e(rel.version) +
        "</span>" +
        (size(rel.size) ? "<span>" + size(rel.size) + "</span>" : "")
      : "<span>Страница приложения</span>") +
    "</span></span></a>"
  );
}
function hero(app) {
  const withArt = exists("assets/hero.webp");
  return (
    '<section class="hero ' +
    (withArt ? "with-image" : "") +
    '"><div class="hero-content"><span class="hero-label">' +
    ico("star") +
    " Выбор каталога</span><h1>" +
    e(app.name) +
    "</h1><p>" +
    e(app.description) +
    "</p>" +
    button(appPath(app), "Подробнее о приложении", "info", "primary") +
    '</div><div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="tv-frame"><div class="tv-screen ' +
    (withArt ? "has-art" : "") +
    '"><i class="sun"></i><i class="ridge far"></i><i class="ridge near"></i><b>' +
    ico("play") +
    '</b></div><div class="tv-stand"></div></div></div></section>'
  );
}
function catalog({
  subset = apps,
  title = "Каталог приложений",
  level = 0,
  active = "all",
  intro = false,
  favorites = false,
} = {}) {
  const p = "../".repeat(level),
    ids = Object.keys(categories).filter((id) =>
      apps.some((a) => a.category === id),
    );
  const chip = (href, label, key, icon = "") =>
    '<a href="' +
    p +
    href +
    '" class="chip ' +
    (active === key ? "selected" : "") +
    '" ' +
    (active === key ? 'aria-current="page"' : "") +
    ">" +
    (icon ? ico(icon) : "") +
    e(label) +
    "</a>";
  const filters =
    chip("index.html#catalog", "Все", "all", "grid") +
    chip("recommended.html#catalog", "Рекомендуемые", "recommended", "star") +
    chip("recent.html#catalog", "Недавно обновлённые", "recent", "time") +
    ids
      .map((id) => chip("category/" + id + ".html#catalog", categories[id], id))
      .join("");
  const empty = favorites
    ? "Здесь появятся приложения, которые вы добавите в избранное."
    : "По вашему запросу ничего не найдено.";
  const featured =
    apps.find((a) => a.id === "smarttube") ||
    apps.find((a) => a.recommended) ||
    apps[0];
  return doc({
    title,
    page: favorites ? favKey : "catalog",
    level,
    content:
      (intro && featured ? hero(featured) : "") +
      '<section id="catalog" data-catalog ' +
      (favorites ? "data-favorites" : "") +
      '><div class="section-head"><div><span class="section-mark"></span><' +
      (intro ? "h2" : "h1") +
      ">" +
      e(title) +
      "</" +
      (intro ? "h2" : "h1") +
      '><span class="count" data-count>' +
      (favorites ? "" : subset.length) +
      '</span></div><div class="tools enhance"><label class="search">' +
      ico("search") +
      '<input type="search" placeholder="Найти приложение" aria-label="Найти приложение"></label><label class="sort">' +
      ico("sort") +
      '<select aria-label="Сортировка"><option value="default">По умолчанию</option><option value="name">По названию</option><option value="date">По обновлению</option></select></label></div></div>' +
      (favorites
        ? '<noscript>Для избранного требуется JavaScript. <a href="index.html">Открыть каталог</a></noscript>'
        : '<nav aria-label="Фильтр каталога" class="filters">' +
          filters +
          "</nav>") +
      '<div class="grid ' +
      (favorites ? "fav-grid" : "") +
      '" data-grid>' +
      subset.map((a) => card(a, p)).join("") +
      '</div><p class="empty" data-empty ' +
      (!subset.length ? "" : "hidden") +
      ">" +
      e(empty) +
      "</p></section>",
  });
}
function releaseList(rows) {
  return (
    '<ul class="files">' +
    rows
      .map(
        (r) =>
          "<li><div><strong>" +
          e(
            Array.isArray(r.arch)
              ? r.arch.join(" / ")
              : r.arch || "Архитектура не указана",
          ) +
          "</strong><small>" +
          [size(r.size), fmtDate(r.date)].filter(Boolean).map(e).join(" · ") +
          "</small></div>" +
          button(web(r.url), "Скачать APK", "down", "primary") +
          "</li>",
      )
      .join("") +
    "</ul>"
  );
}
function releaseSections(app) {
  return Object.entries(channelNames)
    .map(([key, label]) => {
      const rows = releases[app.id]?.[key] || [];
      if (!rows.length) return "";
      const versions = new Map();
      rows.forEach((r) => {
        if (!versions.has(r.version)) versions.set(r.version, []);
        versions.get(r.version).push(r);
      });
      const [[ver, files], ...previous] = versions;
      return (
        '<section class="release"><h2>' +
        label +
        " <span>" +
        e(ver) +
        "</span></h2>" +
        releaseList(files) +
        (previous.length
          ? "<details><summary>Предыдущие версии (" +
            previous.length +
            ")</summary>" +
            previous
              .map(([v, f]) => "<h3>" + e(v) + "</h3>" + releaseList(f))
              .join("") +
            "</details>"
          : "") +
        "</section>"
      );
    })
    .join("");
}
function details(app) {
  const rel = latest(app),
    source = app.source || {},
    r = releaseSections(app);
  const origin =
    source.type === "hosted"
      ? "Размещено владельцем каталога"
      : source.type === "github"
        ? "GitHub разработчика"
        : "Сайт разработчика";
  const website =
    app.website ||
    source.referencePage ||
    (source.repository && "https://github.com/" + source.repository);
  const android = {
    21: "5.0",
    22: "5.1",
    23: "6.0",
    24: "7.0",
    25: "7.1",
    26: "8.0",
    27: "8.1",
    28: "9",
    29: "10",
    30: "11",
    31: "12",
    32: "12L",
    33: "13",
    34: "14",
    35: "15",
    36: "16",
  };
  const min = app.apk?.minSdk || app.minSdk || rel?.minSdk;
  const info = [
    ["Категория", categoryName(app)],
    ["Источник", origin],
    ["Обновлено", fmtDate(rel?.date)],
    ["Android", min ? (android[min] || "API " + min) + "+" : ""],
    ["Имя пакета", app.packageName || rel?.packageName],
  ].filter((x) => x[1]);
  const store =
    source.storeUrl ||
    source.url ||
    source.downloadPage ||
    app.storeUrl ||
    website;
  return doc({
    title: app.name,
    level: 1,
    content:
      '<a class="back" href="../index.html#catalog">' +
      ico("back") +
      ' В каталог</a><article class="detail"><div class="detail-intro">' +
      poster(app, "../", true) +
      '<div><div class="tags">' +
      marks(app) +
      "</div><h1>" +
      e(app.name) +
      "</h1><p>" +
      e(app.description) +
      '</p><button class="button ghost enhance" type="button" data-fav="' +
      app.id +
      '">' +
      ico("heart") +
      '<span>В избранное</span></button></div></div><div class="detail-columns"><div>' +
      (r ||
        '<section class="release"><h2>Установка</h2>' +
          (store
            ? button(
                web(store),
                String(store).includes("play.google.com")
                  ? "Открыть в Google Play"
                  : "Открыть страницу разработчика",
                "external",
                "primary",
              )
            : "<p>Пока нет проверенной версии.</p>") +
          "</section>") +
      '</div><aside class="facts"><h2>О приложении</h2><dl>' +
      info
        .map(([k, v]) => "<dt>" + e(k) + "</dt><dd>" + e(v) + "</dd>")
        .join("") +
      "</dl>" +
      (website ? button(web(website), "Источник приложения", "external") : "") +
      (app.id === "hdrezka-app"
        ? "<p>Сертификат сборки подписан именем Mr Zephir. Принадлежность сертификата разработчику HDRezka пока не подтверждена.</p>"
        : "") +
      (app.apk?.sha256
        ? "<details><summary>Контрольная сумма SHA-256</summary><code>" +
          e(app.apk.sha256) +
          "</code></details>"
        : "") +
      "</aside></div></article>",
  });
}
function guide() {
  return doc({
    title: "Установка",
    content:
      '<div class="page-lead"><span class="hero-label">' +
      ico("book") +
      ' Руководство</span><h1>Установка на Android TV</h1></div><div class="detail-columns"><section class="panel"><ol class="instructions"><li><h2>Откройте каталог</h2><p>Откройте Downloader на телевизоре и введите ' +
      (config.downloaderCode
        ? "код <b>" + e(config.downloaderCode) + "</b> или адрес"
        : "адрес") +
      ' <a href="' +
      web(config.url) +
      '">' +
      e(config.url) +
      '</a>.</p></li><li><h2>Выберите приложение</h2><p>Перемещайтесь стрелками пульта и нажимайте OK. Выберите стабильную версию и подходящую архитектуру. Universal подходит для устройств с перечисленными в карточке архитектурами.</p></li><li><h2>Подтвердите установку</h2><p>Нажмите «Скачать APK». Если Android запросит разрешение на установку из Downloader, проверьте источник и подтвердите установку на системном экране.</p></li></ol></section><aside class="facts"><h2>Открыть на телефоне</h2><p>Наведите камеру телефона на QR-код.</p><img class="qr" src="assets/qr.png" width="184" height="184" alt="QR-код каталога"></aside></div>',
  });
}
function history() {
  const items = [...changes].sort(
    (a, b) => new Date(b.date) - new Date(a.date),
  );
  return doc({
    title: "Обновления",
    page: "history",
    heading: "Журнал обновлений",
    content:
      '<div class="history">' +
      (items.length
        ? items
            .map((r) => {
              const a = apps.find((a) => a.id === r.appId);
              return a
                ? '<a class="history-row" href="' +
                    appPath(a) +
                    '">' +
                    poster(a, "") +
                    "<span><strong>" +
                    e(a.name) +
                    "</strong><small>" +
                    e(channelNames[r.channel] || "Обновление") +
                    " · " +
                    e(r.version) +
                    "</small></span><time>" +
                    fmtDate(r.date) +
                    "</time></a>"
                : "";
            })
            .join("")
        : "<p>Обновлений пока нет.</p>") +
      "</div>",
  });
}
for (const name of ["apps", "category", "assets"])
  fs.rmSync(path.join(dest, name), { force: true, recursive: true });
fs.mkdirSync(dest, { recursive: true });
fs.cpSync(path.join(base, "assets"), path.join(dest, "assets"), {
  recursive: true,
});
write("index.html", catalog({ intro: true }));
write("favorites.html", catalog({ title: "Избранное", favorites: true }));
write(
  "recommended.html",
  catalog({
    title: "Рекомендуемые",
    active: "recommended",
    subset: apps.filter((a) => a.recommended),
  }),
);
write(
  "recent.html",
  catalog({
    title: "Недавно обновлённые",
    active: "recent",
    subset: apps
      .filter((a) => recent(latest(a)?.date))
      .sort((a, b) => Date.parse(latest(b).date) - Date.parse(latest(a).date)),
  }),
);
for (const [id, title] of Object.entries(categories))
  write(
    "category/" + id + ".html",
    catalog({
      title,
      active: id,
      level: 1,
      subset: apps.filter((a) => a.category === id),
    }),
  );
for (const app of apps) write(appPath(app), details(app));
function simple() {
  return doc({
    title: "Простой каталог",
    heading: "Простой каталог",
    content:
      '<div class="simple-list">' +
      apps
        .map((app) => {
          const primary = releases[app.id]?.stable || [];
          const version = primary[0]?.version;
          const links = primary
            .filter((file) => file.version === version)
            .map(
              (file) =>
                '<a href="' +
                web(file.url) +
                '">Скачать ' +
                e(file.version) +
                " · " +
                e(file.arch || "APK") +
                "</a>",
            );
          if (!links.length && app.source?.kind === "store")
            links.push(
              '<a href="' + web(app.source.url) + '">Открыть в Google Play</a>',
            );
          return (
            '<section><h2><a href="' +
            appPath(app) +
            '">' +
            e(app.name) +
            "</a></h2><p>" +
            e(app.description) +
            "</p><div>" +
            links.join("") +
            "</div>" +
            (!links.length ? "<p>Пока нет проверенной версии.</p>" : "") +
            "</section>"
          );
        })
        .join("") +
      "</div>",
  });
}
write("simple.html", simple());
write("history.html", history());
write("guide.html", guide());
write(".nojekyll", "");
console.log("Built " + apps.length + " application pages in dist/");
