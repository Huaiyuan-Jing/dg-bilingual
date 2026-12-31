(() => {
  const one = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const start = one("#bi-start"), end = one("#bi-end"), alt = one("#bi-alt");
  const config = one("#bi-config");
  if (!start || !end || !config) return;
  const options = JSON.parse(config.dataset.options);
  const original = start.dataset.original;
  const sourceTitle = one("title")?.dataset.original ?? document.title;
  const storageKey = "garden-reader-language";
  let selected = document.documentElement.lang;
  let showingTranslation = false;
  const originalText = new WeakMap();
  const packs = Object.values(options.locales);
  const keys = field => new Set(packs.flatMap(pack => Object.keys(pack[field])));
  const tagIds = new WeakMap();
  function translateTags(root) {
    for (const el of root.querySelectorAll(".gp-tag-name,.tag")) {
      const raw = (originalText.get(el) ?? el.textContent).trim();
      const label = options.locales[selected].tags?.[raw.replace(/^#/,"")];
      if (typeof label === "string") tagIds.set(el,raw);
      if (tagIds.has(el)) localize(el, label ? "#" + label : null);
    }
  }
  function translateDates(root) {
    for (const el of root.querySelectorAll(".human-date")) {
      const raw = el.dataset.date || originalText.get(el) || el.textContent;
      const day = /^\d{4}-\d{2}-\d{2}$/.test(raw);
      const date = new Date(day ? raw + "T00:00:00" : raw);
      if (Number.isNaN(+date)) continue;
      const time = el.dataset.date && !day ? {hour:"2-digit",minute:"2-digit",hour12:false} : {};
      localize(el, selected !== options.primaryLanguage ? date.toLocaleString(selected,{year:"numeric",month:"long",day:"numeric",...time}) : null);
    }
  }
  function translateControls() {
    const pack = options.locales[selected];
    translateTags(document);
    translateDates(document);
    for (const selector of keys("text")) {
      for (const el of all(selector)) localize(el, pack.text[selector]);
    }
    all(".navigation-hint span").forEach((el,i) => {
      const text = el.lastChild;
      if (text?.nodeType === Node.TEXT_NODE) localize(text, pack.hints?.[i] ? " " + pack.hints[i] : null);
    });
    for (const selector of keys("labels")) {
      for (const el of all(selector)) for (const key of ["title","aria-label","placeholder"]) {
        if (!el.hasAttribute(key)) continue;
        const saved = "data-bi-" + key;
        if (!el.hasAttribute(saved)) el.setAttribute(saved,el.getAttribute(key));
        el.setAttribute(key, pack.labels[selector] ?? el.getAttribute(saved));
      }
    }
  }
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
    document.documentElement.lang = selected;
    start.parentElement.lang = showingTranslation ? selected : original;
    const title = showingTranslation ? alt.dataset.title : sourceTitle;
    document.title = title;
    for (const node of all("main.content > header h1,.toc-title")) node.textContent = title;
    const notice = one("#bi-notice");
    notice.lang = selected;
    translateControls();
    notice.hidden = Boolean(alt) || selected === original;
    notice.textContent = "";
    if (!notice.hidden) {
      const source = new Intl.DisplayNames([selected], {type:"language"}).of(original);
      notice.textContent = (options.locales[selected].fallback || "{language}").replace("{language}",source);
    }
    for (const el of all(".bi-switch")) el.hidden = false;
    for (const b of all("[data-bi]")) b.setAttribute("aria-pressed", String(b.dataset.bi === selected));
    for (const link of all(".gp-tag-note,.gp-recently-tended a.internal-link,a.backlink,.filetree-sidebar a.filename")) {
      localizeTitle(link, link.getAttribute("href"));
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
  render();
  // Search markup and the site's date formatter follow this footer slot.
  document.addEventListener("readystatechange", finishSetup, {once:true});
  function finishSetup() {
    for (const el of all(".human-date[data-date]")) originalText.delete(el);
    translateControls();
    const results = one("#search-results");
    // Keep the original tag in the index, including when a localized chip is clicked.
    if (window.toggleTagSearch) {
      const tagSearch = window.toggleTagSearch;
      window.toggleTagSearch = el => {
        const key = tagIds.get(el);
        return tagSearch(key ? { textContent:key } : el);
      };
    }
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
      translateTags(results);
      const pack = options.locales[selected];
      localize(results.querySelector("span > i"),pack.text["#search-results > span > i"]);
      localize(results.querySelector(".no-results p"),pack.noResults?.replace("{query}",() => one("#term").value));
      for (const row of results.querySelectorAll(".searchresult")) {
        localizeTitle(row.querySelector(".result-title"), row.dataset.url);
        const doc = window.docs?.find(d => d.url === row.dataset.url);
        if (doc?.biExcerpt && options.titles[doc.url]?.lang !== selected) {
          localize(row.querySelector(".result-excerpt"),doc.biExcerpt);
        }
      }
    }).observe(results, {childList:true});
    const preview = one("#preview-content");
    if (preview) new MutationObserver(() => {
      const body = preview.querySelector(".preview-body");
      if (!body) return;
      const marker = body.querySelector("#bi-start"), last = body.querySelector("#bi-end");
      const template = body.querySelector("#bi-alt");
      if (marker && last && template && marker.dataset.original !== selected) {
        const range = document.createRange();
        range.setStartAfter(marker);
        range.setEndBefore(last);
        range.deleteContents();
        last.before(template.content);
        for (const el of preview.querySelectorAll(".preview-title,header h1")) el.textContent = template.dataset.title;
      }
      for (const el of body.querySelectorAll('[id^="bi-"]')) el.remove();
      for (const el of body.querySelectorAll("[id]")) el.removeAttribute("id");
      translateTags(preview);
      translateDates(body);
    }).observe(preview, {childList:true});
  }
})();
