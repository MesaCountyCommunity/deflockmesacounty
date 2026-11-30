// Builds resources.html: the curated link sections from data/resources.json
// and the "In the News" tabs from data/news.json. Each half loads on its
// own, so a missing news file can't take the curated links down with it.

(() => {
  const isExternal = (url) => /^https?:\/\//.test(url);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  async function fetchJson(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  }

  // ── Curated sections ─────────────────────────────────────
  function card(item) {
    const a = el("a", "res-card");
    a.href = item.url;
    if (isExternal(item.url)) {
      a.target = "_blank";
      a.rel = "noopener";
    }
    a.append(el("p", "res-card-from", item.from));
    a.append(el("h3", "res-card-title", `${item.title}${isExternal(item.url) ? " ↗" : " →"}`));
    if (item.description) a.append(el("p", "res-card-desc", item.description));
    return a;
  }

  function section(sec, i) {
    const s = el("section", `res-section${i % 2 ? " res-alt" : ""}`);
    s.id = sec.id;
    s.append(el("p", "section-label", sec.label), el("h2", "section-heading", `${sec.heading}.`));
    const grid = el("div", "res-grid");
    grid.append(...sec.items.map(card));
    s.append(grid);
    return s;
  }

  async function initCurated() {
    const host = document.getElementById("res-sections");
    try {
      const { sections = [] } = await fetchJson("data/resources.json");
      host.replaceChildren(...sections.map(section));
    } catch {
      host.replaceChildren(
        Object.assign(el("section", "res-section"), {
          innerHTML: '<p class="ct-error">The resource list couldn’t load right now. Try refreshing.</p>',
        }),
      );
    }
    // The hero's jump links point at sections that didn't exist when the
    // page first loaded; honor a #hash someone arrived with.
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  }

  // ── News ─────────────────────────────────────────────────
  // "2026-11-17" -> "Nov 17", built from local parts (not UTC midnight).
  function fmtDate(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const sameYear = y === new Date().getFullYear();
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
  }

  function newsRow(item) {
    const a = el("a", "res-news-item");
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener";
    const meta = el("p", "res-news-meta");
    meta.append(el("span", "res-news-date", fmtDate(item.date)));
    if (item.source) meta.append(el("span", "res-news-source", item.source));
    a.append(meta, el("p", "res-news-title", item.title));
    return a;
  }

  async function initNews() {
    const tabs = document.getElementById("res-tabs");
    const list = document.getElementById("res-news-list");
    const updated = document.getElementById("res-updated");
    let data;
    try {
      data = await fetchJson("data/news.json");
    } catch {
      list.innerHTML = '<p class="ct-error">The news feed couldn’t load right now.</p>';
      return;
    }
    const sections = (data.sections ?? []).filter((s) => s.items?.length);
    if (sections.length === 0) {
      list.innerHTML = '<p class="event-empty">No recent stories right now. Check back soon.</p>';
      return;
    }

    function show(id) {
      const sec = sections.find((s) => s.id === id);
      tabs.querySelectorAll("button").forEach((b) => {
        const active = b.dataset.id === id;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      list.replaceChildren(...sec.items.map(newsRow));
    }

    tabs.replaceChildren(
      ...sections.map((s) => {
        const b = el("button", "res-tab", s.label);
        b.type = "button";
        b.role = "tab";
        b.dataset.id = s.id;
        b.addEventListener("click", () => show(s.id));
        return b;
      }),
    );
    show(sections[0].id);

    if (data.fetchedAt) {
      const d = new Date(data.fetchedAt);
      updated.textContent = `Last updated ${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`;
      updated.hidden = false;
    }
  }

  initCurated();
  initNews();
})();
