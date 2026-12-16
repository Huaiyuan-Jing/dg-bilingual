const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const plugin = require("../index.js");
const manifest = require("../garden-plugin.json");

function garden(t) {
  const previous = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "garden-"));
  process.chdir(tmp);
  t.after(() => {
    process.chdir(previous);
    fs.rmSync(tmp, {recursive: true});
  });
  const dir = "src/site/notes/Translations";
  fs.mkdirSync(dir, {recursive: true});
  const events = {}, filters = {}, ignores = new Set();
  const settings = Object.fromEntries(manifest.settings.map(s => [s.key, s.default]));
  plugin.setupMarkdown({render: text => `<p>${text}</p>`});
  plugin.setupEleventy({
    ignores, addWatchTarget() {},
    on: (key, cb) => events[key] = cb,
    addFilter: (key, cb) => filters[key] = cb,
  }, {settings});
  return {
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
  assert.equal(g.note("A.b.md").alt.content, "正文");
  const entries = [{url:"/a/",inputPath:"A.b.md",data:{}}];
  const {locales} = JSON.parse(g.index(entries, {zh:{tags:{books:"书"},text:{".search-text":"查找"}}}));
  assert.equal(locales.zh.tags.books,"书");
  assert.equal(locales.zh.text[".search-text"],"查找");
  assert.ok(locales.zh.text[".backlink-title"]);
  assert.equal(JSON.parse(g.index(entries)).locales.zh.tags,undefined);
  fs.writeFileSync("searchIndex.json", '[{"url":"/a/","content":"Hello"}]');
  g.after();
  assert.deepEqual(JSON.parse(fs.readFileSync("searchIndex.json")), [{url:"/a/",content:"Hello 标题",biExcerpt:"正文"}]);
  g.write("A.b.zh.md", '---\ndg-publish: "false"\n---\nprivate');
  g.before();
  assert.equal(g.note("A.b.md").alt, undefined);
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
