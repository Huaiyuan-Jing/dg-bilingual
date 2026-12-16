(() => {
  const one = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const start = one("#bi-start"), end = one("#bi-end"), alt = one("#bi-alt");
  const config = one("#bi-config");
  if (!start || !end || !config) return;
  const options = JSON.parse(config.dataset.options);
  const languages = [options.primaryLanguage, options.secondaryLanguage];
  const original = start.dataset.original;
  const sourceTitle = document.title;
  const storageKey = "garden-reader-language";
  let saved;
  try { if (options.rememberPreference) saved = localStorage.getItem(storageKey); } catch {}
  const requested = new URL(location.href).searchParams.get("lang");
  const browser = options.detectBrowserLanguage ? navigator.languages.map(l => l.split("-")[0]) : [];
  let selected = [requested, saved, ...browser, ...languages].find(l => languages.includes(l));
  let showingTranslation = false;
  const originalText = new WeakMap();
  function highlightSection() {
    if (!showingTranslation) return;
    const links = all('.toc-container a[href^="#"]');
    let active = links[0];
    for (const link of links) {
      const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      if (target && target.getBoundingClientRect().top <= 100) active = link;
      link.classList.remove("toc-active");
    }
    active?.classList.add("toc-active");
  }
  window.addEventListener("scroll", highlightSection, { passive: true });

  function localize(node, value) {
    if (!node) return;
    if (!originalText.has(node)) originalText.set(node, node.textContent);
    node.textContent = value || originalText.get(node);
  }
  function localizeTitle(node, href) {
    const entry = options.titles[href];
    if (!entry || !node) return;
    const other = selected !== entry.lang;
    if (entry.title) localize(node, other ? entry.title : null);
    if (other && !entry.title) node.dataset.biFallback = entry.lang.toUpperCase();
    else delete node.dataset.biFallback;
  }
  function swap() {
    // Move nodes, rather than keeping duplicate heading IDs in the live page.
    const range = document.createRange();
    range.setStartAfter(start);
    range.setEndBefore(end);
    const previous = range.extractContents();
    end.before(alt.content);
    alt.content.append(previous);
    showingTranslation = !showingTranslation;
    const container = one(".toc-container");
    if (container) {
      const toc = one("#bi-toc");
      const old = [...container.childNodes];
      container.replaceChildren(toc.content);
      toc.content.append(...old);
      highlightSection();
    }
  }
  function render() {
    if (alt && (selected !== original) !== showingTranslation) swap();
    document.documentElement.lang = showingTranslation ? selected : original;
    const title = showingTranslation ? alt.dataset.title : sourceTitle;
    document.title = title;
    for (const node of all("main.content > header h1,.toc-title")) node.textContent = title;
    const notice = one("#bi-notice");
    const chinese = selected === "zh";
    notice.hidden = Boolean(alt) || selected === original;
    notice.textContent = "";
    if (!notice.hidden) {
      const source = new Intl.DisplayNames([selected], {type:"language"}).of(original);
      notice.textContent = chinese ? `本文暂时只有${source}版本` : `Available in ${source} only`;
    }
    for (const el of all(".bi-switch")) el.hidden = false;
    for (const b of all("[data-bi]")) b.setAttribute("aria-pressed", String(b.dataset.bi === selected));
    for (const link of all(".gp-tag-note,.gp-recently-tended a.internal-link,a.backlink,.filetree-sidebar a.filename")) {
      localizeTitle(link, link.getAttribute("href"));
    }
    for (const el of all(".search-text")) localize(el, chinese ? "搜索" : null);
    localize(one(".gp-recently-tended h2"), chinese ? "最近更新" : null);
    localize(one(".backlink-title"), chinese ? "提到此页的文章" : null);
    localize(one(".no-backlinks-message"), chinese ? "暂无其他文章提及此页" : null);
    const search = one("#term");
    if (search) {
      search.dataset.originalPlaceholder ??= search.placeholder;
      search.placeholder = chinese ? "搜索文章…" : search.dataset.originalPlaceholder;
    }
  }
  for (const b of all("[data-bi]")) {
    b.addEventListener("click", () => {
      const url = new URL(location.href);
      const page = document.scrollingElement;
      const progress = page.scrollTop / Math.max(1, page.scrollHeight - page.clientHeight);
      selected = b.dataset.bi;
      try { if (options.rememberPreference) localStorage.setItem(storageKey, selected); } catch {}
      url.searchParams.set("lang", selected);
      history.replaceState(history.state, "", url);
      render();
      page.scrollTop = progress * (page.scrollHeight - page.clientHeight);
    });
  }
  const results = one("#search-results");
  // The default file tree is fetched separately after initial render.
  const tree = one(".filetree-sidebar:not(.gp-tag-nav)");
  if (tree && !tree.querySelector("a.filename")) {
    const observer = new MutationObserver(() => {
      if (!tree.querySelector("a.filename")) return;
      observer.disconnect();
      for (const link of tree.querySelectorAll("a.filename")) localizeTitle(link, link.getAttribute("href"));
    });
    observer.observe(tree, {childList:true, subtree:true});
  }
  // dg-search listens to keydown, which can precede an IME commit or paste.
  let pending;
  one("#term")?.addEventListener("input", event => {
    clearTimeout(pending);
    if (event.isComposing) return;
    pending = setTimeout(() => {
      if (window.index && event.target.value.trim() !== window.lastSearch) window.search?.();
    }, 260);
  });
  if (results) new MutationObserver(() => {
    for (const row of results.querySelectorAll(".searchresult")) {
      localizeTitle(row.querySelector(".result-title"), row.dataset.url);
    }
  }).observe(results, {childList:true});
  render();
})();
