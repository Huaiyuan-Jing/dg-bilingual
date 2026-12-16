const path = require("node:path");
const fs = require("node:fs");
const YAML = require("yaml");
const { parse } = require("node-html-parser");
const defaults = require("./locales.json");

let markdown;
const stem = file => path.basename(file, ".md").normalize("NFC");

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
  setupEleventy(config, { settings }) {
    const { primaryLanguage, secondaryLanguage, translationsFolder } = settings;
    const languages = [primaryLanguage, secondaryLanguage];
    if (!languages.every(code => /^[a-z]{2,3}$/.test(code)) ||
        primaryLanguage === secondaryLanguage || !/^[\p{L}\p{N}_ -]+$/u.test(translationsFolder)) {
      throw new Error("Choose two different lowercase language codes and one folder name");
    }
    const dir = `src/site/notes/${translationsFolder}`;
    config.ignores.add(`${dir}/**`);
    config.addWatchTarget(dir);
    const translations = new Map();
    const originals = new Map();
    const previews = new Map();
    let titles;
    config.on("eleventy.before", () => {
      translations.clear();
      originals.clear();
      previews.clear();
      titles = null;
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const file = entry.name;
        const lang = languages.find(l => file.endsWith(`.${l}.md`));
        if (!lang) continue;
        const key = stem(file).slice(0, -lang.length - 1);
        const { data, content } = readNote(path.join(dir, file));
        if (!content.trim() || String(data["dg-publish"]) === "false" || data.draft === true) continue;
        if (translations.has(key)) {
          console.warn(`[bilingual] Ambiguous translations for ${key}; skipping`);
          translations.set(key, null);
          continue;
        }
        const props = data["dg-note-properties"] || {};
        translations.set(key, {
          lang, content, title: String(data.title || props.title || key)
        });
      }
    });

    function describe(file) {
      if (originals.has(file)) return originals.get(file);
      const alt = translations.get(stem(file));
      let lang = primaryLanguage;
      if (alt) lang = languages.find(l => l !== alt.lang);
      else if (fs.existsSync(file)) lang = sourceLanguage(file, languages);
      const note = { lang, alt };
      originals.set(file, note);
      return note;
    }
    config.addFilter("bilingualNote", describe);
    config.addFilter("bilingualMarkdown", text => markdown.render(text));
    config.addFilter("bilingualIndex", (notes, site = {}) => {
      if (!titles) {
        titles = {};
        for (const note of notes || []) {
          if (!note.url || note.data.hide || note.data.hideInFiletree) continue;
          const { lang, alt } = describe(note.inputPath);
          titles[note.url] = { lang, title: alt?.title };
          if (alt) {
            const text = parse(markdown.render(alt.content)).text
              .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2").replace(/\s+/g, " ").trim();
            previews.set(note.url, text.slice(0, 150));
          }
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
    config.on("eleventy.after", ({dir}) => {
      const index = path.join(dir.output, "searchIndex.json");
      if (titles && fs.existsSync(index)) {
        const docs = JSON.parse(fs.readFileSync(index, "utf8"));
        for (const doc of docs) {
          const title = titles[doc.url]?.title;
          if (title) {
            if (!doc.content.endsWith(` ${title}`)) doc.content += ` ${title}`;
            doc.biExcerpt = previews.get(doc.url);
          }
        }
        fs.writeFileSync(index, JSON.stringify(docs));
      }
      const sources = new Set([...originals.keys()].map(stem));
      for (const key of translations.keys()) {
        if (!sources.has(key)) {
          console.warn(`[bilingual] No published source for ${key}`);
        }
      }
    });
  }
};
