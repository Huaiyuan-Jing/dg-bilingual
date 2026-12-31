const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const plugin = require("../index.js");
const manifest = require("../garden-plugin.json");

function garden(t, overrides = {}) {
  const previous = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "garden-"));
  process.chdir(tmp);
  t.after(() => {
    process.chdir(previous);
    fs.rmSync(tmp, {recursive: true});
  });
  const dir = "src/site/notes/Translations";
  fs.mkdirSync(dir, {recursive: true});
  const events = {}, filters = {}, ignores = new Set(), globals = {}, transforms = {};
  const settings = Object.fromEntries(manifest.settings.map(s => [s.key, s.default]));
  plugin.setupMarkdown({render: text => `<p>${text}</p>`});
  plugin.setupEleventy({
    ignores, addWatchTarget() {},
    on: (key, cb) => events[key] = cb,
    addFilter: (key, cb) => filters[key] = cb,
    addTransform: (key, cb) => transforms[key] = cb,
    addGlobalData: (key, value) => globals[key] = value,
  }, {settings:{...settings, ...overrides}});
  return {
    globals,
    map: urlToInputPath => events["eleventy.contentMap"]({urlToInputPath}),
    search: (content, inputPath = "./src/site/dg-search-index.njk") =>
      transforms["bilingual-search"].call({page:{url:"/searchIndex.json",inputPath}},content),
    write: (name, text) => fs.writeFileSync(`${dir}/${name}`, text),
    before: events["eleventy.before"],
    after: () => events["eleventy.after"]({dir:{output:tmp}}),
    note: filters.bilingualNote, index: filters.bilingualIndex, ignores,
  };
}

test("pair exported properties, retain one searchable document and clear stale pairs", t => {
  const g = garden(t);
  g.write("A.b.zh.md", '---\n{"dg-note-properties":{"title":"标题"}}\n---\n正文');
  g.before();
  assert.ok(g.ignores.has("src/site/notes/Translations/**"));
  assert.equal(g.note("A.b.md").lang, "en");
  assert.equal(g.note("A.b.md").alt.html, "<p>正文</p>");
  assert.equal(g.globals.bilingualReady, true);
  const entries = [{url:"/a/",inputPath:"A.b.md",data:{}}];
  const {locales} = JSON.parse(g.index(entries, {zh:{tags:{books:"书"},text:{".search-text":"查找"}}}));
  assert.equal(locales.zh.tags.books,"书");
  assert.equal(locales.zh.text[".search-text"],"查找");
  assert.ok(locales.zh.text[".backlink-title"]);
  assert.equal(JSON.parse(g.index(entries)).locales.zh.tags,undefined);
  g.after();
  g.write("A.b.zh.md", '---\ndg-publish: "false"\n---\nprivate');
  g.before();
  assert.equal(g.note("A.b.md").alt, undefined);
});

test("search works before layouts without reading or writing another plugin's output", t => {
  const g = garden(t);
  g.write("A.b.zh.md", "---\ntitle: 标题\n---\n正文");
  g.before();
  g.map({"/custom/":{inputPath:"./src/site/notes/A.b.md"}});
  const content = '[{"url":"/custom/","content":"Hello"}]';
  fs.writeFileSync("searchIndex.json", "untouched");
  assert.deepEqual(JSON.parse(g.search(content)), [{url:"/custom/",content:"Hello 标题",biExcerpt:"正文"}]);
  assert.equal(g.search(content, "unrelated.njk"), content);
  assert.equal(g.search("not JSON"), "not JSON");
  g.note("A.b.md");
  g.after();
  assert.equal(fs.readFileSync("searchIndex.json","utf8"),"untouched");
});

for (const settings of [{secondaryLanguage:"en"}, {primaryLanguage:null}, {translationsFolder:"../notes"}, {translationsFolder:""}]) {
  test(`invalid settings skip all bilingual slots: ${JSON.stringify(settings)}`, t => {
    const g = garden(t, settings);
    assert.ok(!g.globals.bilingualReady);
    assert.ok(g.ignores.has("src/site/notes/Translations/**"));
  });
}

test("a malformed translation does not prevent other translations rendering", t => {
  const g = garden(t);
  g.write("Broken.zh.md", "---\ntitle: [\n---\n无效");
  g.write("Valid.zh.md", "正常");
  g.before();
  assert.equal(g.note("Broken.md").alt,undefined);
  assert.equal(g.note("Valid.md").alt.html,"<p>正常</p>");
});

test("Chinese originals, manual override, hidden notes and orphan translations", t => {
  const g = garden(t);
  g.write("文章.en.md", "---\r\ntitle: Article\r\n---\r\nText");
  g.write("Orphan.zh.md", "孤立译文");
  fs.writeFileSync("B.md", "中文内容\n```js\nEnglish code here\n```");
  fs.writeFileSync("C.md", "---\nlang: en\n---\n中文");
  g.before();
  assert.equal(g.note("文章.md").lang, "zh");
  assert.equal(g.note("文章.md").alt.title, "Article");
  assert.equal(g.note("B.md").lang, "zh");
  assert.equal(g.note("C.md").lang, "en");
  const index = JSON.parse(g.index([{url:"/hidden/",inputPath:"文章.md",data:{hide:true}}]));
  assert.deepEqual(index.titles, {});
});

test("tag names stay translated when the template puts whitespace around them", () => {
  const element = (textContent = "", dataset = {}) => ({textContent, dataset, parentElement: {}});
  const tag = element("\n  #books ");
  const nodes = {
    "#bi-start": element("", {original:"en"}),
    "#bi-end": element(),
    "#bi-notice": element(),
    "#bi-config": element("", {options:JSON.stringify({primaryLanguage:"en",titles:{},locales:{en:{text:{},labels:{}},zh:{text:{},labels:{},tags:{books:"书"}}}})}),
  };
  const listeners = {};
  const document = {
    title: "", documentElement: {lang:"zh"},
    querySelector: selector => nodes[selector] || null,
    querySelectorAll: selector => selector.split(",").includes(".tag") ? [tag] : [],
    addEventListener: (type, callback) => listeners[type] = callback,
  };
  const reader = fs.readFileSync(path.join(__dirname, "../reader.js"), "utf8");
  new Function("document", "window", reader)(document, {addEventListener() {}});
  assert.equal(tag.textContent, "#书");
  // The reader translates the page again once the rest of the markup is there.
  listeners.readystatechange();
  assert.equal(tag.textContent, "#书");
});
