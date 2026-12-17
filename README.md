# Bilingual

Publish two languages at one URL in [Obsidian Digital Garden](https://github.com/oleeskild/Obsidian-Digital-Garden).
Readers switch between translations in place. You supply both Markdown files;
no translation service or API key is required.

![Language switcher in a Digital Garden sidebar](screenshot.png)

## Install

In Digital Garden, choose **Install garden plugin from URL** and paste
`https://github.com/Huaiyuan-Jing/dg-bilingual`. Install the plugin **before**
publishing translations. The repository name is `dg-bilingual`, but the
installed plugin ID is `bilingual`.

For manual installation, copy this directory (excluding `.git`) into `src/plugins/bilingual/` in a
plugin-enabled Digital Garden template. Run `npm run build` from the garden.
The garden supplies `yaml`. Use a clean build after changing the plugin.

## Publish a pair

Publish `NixOS.md` and `Translations/NixOS.zh.md` together. For a Chinese
original, use `Translations/原文件名.en.md`. Give translations their own title:

```yaml
---
title: "认识 NixOS"
dg-publish: true
---
```

Only missing translations show a notice. Keep tags, home-page designation,
dates and rating on the source. Use unique source basenames. Rename the matching
file when renaming a source. The translation folder is reserved and excluded from
Eleventy discovery; unmatched translations do not get a route. If disabling
the plugin, unpublish translations first to avoid standalone translation pages.

## Reader preferences

Share `?lang=en` or `?lang=zh`. Explicit links override but do not overwrite
stored preferences. The reader resolves the language in the page head and
shows the selected translation before deferred scripts finish loading.
Without JavaScript the original is visible. The language
of an unpaired source can be set via `lang`; automatic detection targets
Chinese/English prose. Other language pairs need explicit source metadata on
unpaired notes; UI labels currently support Chinese and English.

If the two language codes are identical or invalid, the garden shows the
original pages without a switcher. Use two different lowercase codes (two or
three letters) and a single folder name. Invalid folder settings reserve the
default `Translations` directory. Check the build log for `[plugins] bilingual:`
warnings. A malformed translation is skipped independently of other notes.

Test against the target theme and installed plugins. Sidebar titles target
Tag Navigation, Recently Tended and backlinks. Search uses the original body
plus the translated title. The Eleventy transform extends `dg-search` in
memory, without reading or rewriting build output. Without `dg-search`, the
language switcher still works. Search previews follow the selected language; feeds use the original. Dynamic
embeds that initialize only on page load may need separate handling.

## Optional site dictionary

Keep custom terms outside the plugin in `src/site/_data/bilingual.json`:

```json
{
  "zh": {
    "tags": { "writing": "写作", "nixos": "NixOS" },
    "text": { ".gp-recently-tended h2": "最近更新" }
  }
}
```

Only displayed tag names change. Use `text` for selectors of plain-text labels
and `labels` for tooltips, accessible names and placeholders. See `locales.json`
for built-in defaults. Missing keys retain the garden's native labels.

## Development

From an upstream template checkout with `npm ci` completed, run:

```sh
node --test src/plugins/bilingual/tests/build.test.cjs
TZ=UTC npm test
npm run build
```

The template excludes community plugins from its test suite, so run both
commands. UTC keeps the template's date assertions independent of the host's
time zone. For integration
testing, build with a pair and an untranslated note, check both language
URLs, then verify there is only one search entry per original. With a slow
network, select the second language and follow a link to a paired note.
The first visible title and body should already be translated. Test a
duplicate language code and confirm that the original renders. With no
translation files present, disable the plugin and compare to the base site.

MIT licensed. See [LICENSE](LICENSE).
