const path = require("node:path");
const fs = require("node:fs");
const YAML = require("yaml");
const { parse } = require("node-html-parser");
const defaults = require("./locales.json");

let markdown;
const stem = file => path.basename(file, ".md").normalize("NFC");
const warn = message => console.warn(`[plugins] bilingual: ${message}`);

// Digital Garden writes JSON inside Markdown front matter. Accept YAML too.
function readNote(file) {
  const text = fs.readFileSync(file, "utf8");
  const front = text.match(/^\uFEFF?---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
  if (!front || front.index !== 0) return { data: {}, content: text };
  return { data: YAML.parse(front[1]) || {}, content: text.slice(front[0].length) };
}

function sourceLanguage(file, languages) {
  const { data, content } = readNote(file);
  const declared = data.lang || data["dg-note-properties"]?.lang;
  if (languages.includes(declared)) return declared;
  if (languages.includes("zh") && languages.includes("en")) {
    const sample = content.replace(/```[^]*?```|https?:\/\/\S+/g, "").slice(0, 1500);
    const han = (sample.match(/\p{Script=Han}/gu) || []).length;
    const latin = (sample.match(/[a-z]/gi) || []).length;
    if (han || latin) return han * 4 > latin ? "zh" : "en";
  }
  return languages[0];
}

module.exports = {
  setupMarkdown(md) { markdown = md; },
  setupEleventy(config, { settings = {} }) {
    const { primaryLanguage, secondaryLanguage, translationsFolder } = settings;
    const languages = [primaryLanguage, secondaryLanguage];
    const validFolder = typeof translationsFolder === "string" &&
      /^[\p{L}\p{N}_ -]+$/u.test(translationsFolder) && translationsFolder.trim() === translationsFolder;
    // Do not accidentally publish translation files as standalone pages on fallback.
    const dir = `src/site/notes/${validFolder ? translationsFolder : "Translations"}`;
    config.ignores.add(`${dir}/**`);
    if (!validFolder || primaryLanguage === secondaryLanguage ||
        !languages.every(code => typeof code === "string" && /^[a-z]{2,3}$/.test(code))) {
      warn("Choose two different lowercase language codes and one folder name; showing originals only");
      return;
    }
    config.addWatchTarget(dir);
    const translations = new Map();
    const originals = new Map();
    let routes;
    let titles;
    config.on("eleventy.before", () => {
      translations.clear();
      originals.clear();
      routes = {};
      titles = null;
      if (!fs.existsSync(dir)) return;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        warn(`Cannot read ${dir}; showing originals only`);
        return;
      }
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const file = entry.name;
        const lang = languages.find(l => file.endsWith(`.${l}.md`));
        if (!lang) continue;
        const key = stem(file).slice(0, -lang.length - 1);
        let translation;
        try {
          translation = readNote(path.join(dir, file));
        } catch {
          warn(`Cannot read ${file} or its front matter; skipping`);
          continue;
        }
        const { data, content } = translation;
        if (!content.trim() || String(data["dg-publish"]) === "false" || data.draft === true) continue;
        if (translations.has(key)) {
          warn(`Ambiguous translations for ${key}; skipping`);
          translations.set(key, null);
          continue;
        }
        const props = data["dg-note-properties"] || {};
        try {
          const html = markdown.render(content);
          translations.set(key, {
            lang, html, title: String(data.title || props.title || key)
          });
        } catch {
          warn(`Unable to render ${file}; skipping`);
        }
      }
    });

    function describe(file) {
      if (originals.has(file)) return originals.get(file);
      const alt = translations.get(stem(file));
      let lang = primaryLanguage;
      if (alt) lang = languages.find(l => l !== alt.lang);
      else if (fs.existsSync(file)) {
        try {
          lang = sourceLanguage(file, languages);
        } catch {
          warn(`Unable to detect language for ${file}; using ${primaryLanguage}`);
        }
      }
      const note = { lang, alt };
      originals.set(file, note);
      return note;
    }
    config.addFilter("bilingualNote", describe);
    config.addFilter("bilingualIndex", (notes, site = {}) => {
      if (!titles) {
        titles = {};
        for (const note of notes || []) {
          if (!note.url || note.data.hide || note.data.hideInFiletree) continue;
          const { lang, alt } = describe(note.inputPath);
          titles[note.url] = { lang, title: alt?.title };
        }
      }
      const locales = {};
      for (const code of languages) {
        const pack = defaults[code] || {};
        const overrides = site?.[code] || {};
        locales[code] = {
          ...pack, ...overrides,
          text: { ...pack.text, ...overrides.text },
          labels: { ...pack.labels, ...overrides.labels }
        };
      }
      return JSON.stringify({ ...settings, titles, locales });
    });
    // The search template can render before any note layout. Use Eleventy's
    // route map, not state populated by a layout or a previous build's files.
    config.on("eleventy.contentMap", ({urlToInputPath}) => {
      routes = urlToInputPath;
    });
    config.addTransform("bilingual-search", function (content) {
      if (this.page.url !== "/searchIndex.json" ||
          path.basename(this.page.inputPath) !== "dg-search-index.njk" || !translations.size) return content;
      try {
        const docs = JSON.parse(content);
        if (!Array.isArray(docs)) return content;
        let changed = false;
        for (const doc of docs) {
          const file = routes[doc?.url]?.inputPath;
          if (!file || typeof doc.content !== "string") continue;
          const alt = translations.get(stem(file));
          if (!alt) continue;
          doc.content += ` ${alt.title}`;
          doc.biExcerpt = parse(alt.html).text
            .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2").replace(/\s+/g, " ").trim().slice(0, 150);
          changed = true;
        }
        return changed ? JSON.stringify(docs) : content;
      } catch {
        warn("Could not extend search; keeping the original index");
        return content;
      }
    });
    config.on("eleventy.after", () => {
      const sources = new Set([...originals.keys()].map(stem));
      for (const key of translations.keys()) {
        if (!sources.has(key)) {
          warn(`No published source for ${key}`);
        }
      }
    });
    // Slots are loaded independently of hooks. Only render them after setup succeeds.
    config.addGlobalData("bilingualReady", true);
    // Render before parser-blocking footer dependencies and deferred scripts.
    config.addGlobalData("bilingualReader", fs.readFileSync(path.join(__dirname, "reader.js"), "utf8"));
  }
};
