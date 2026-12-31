# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-advanced-link-format/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-advanced-link-format/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## The documentation site is the demo vault

`https://mnaoumov.dev/obsidian-advanced-link-format/` is built from `demo-vault/` by `npm run docs:build` (`buildPluginDocsSite` from `@mnaoumov/obsidian-dev-toolkit/docs-site/plugin-docs-site`, configured in `scripts/docs-site-config.ts`), and deployed by `.github/workflows/build-pages.yml` on each release or a dispatch on `main`. A numbered vault-root note becomes `guides/<slug>/` with its number dropped (`03 Convert links.md` is `guides/convert-links/`), `00 Start.md` is the home page, and other notes are pages under `vault/`. Renaming a numbered note therefore moves its URL, which the README links to. The generated pages under `docs/src/content/docs/` are gitignored. `docs/plugin-api.md` sits outside `docs/src` and is not on the site; the README links it on `GitHub`.

**`.github/workflows/ci.yml` runs the gate, then `npm run docs:build`, on every push to `main` and every pull request**, so a documentation page that does not build fails there and not after a release. It calls the toolkit's `obsidian-plugin-ci.yml`.

## Overview

`Advanced Link Format` (named `Better Markdown Links` until 6.10.0; the repository and the docs site moved from `obsidian-better-markdown-links` to `obsidian-advanced-link-format` after 6.11.0, `GitHub` redirects the old repository addresses and the `mnaoumov.dev` site redirects the old docs pages; only the id `better-markdown-links` keeps the old name, on purpose, so installs, settings and hotkeys carry over) is an Obsidian plugin that adds support for angle bracket links (`[Title](<path with space/note.md>)`) and manages relative links properly (prepending `./`), plus link conversion (per-file, per-folder, entire-vault, and automatic), a force-Markdown link syntax that overrides Obsidian's own `Use [[Wikilinks]]` setting (as a setting and as its own command triad), a forced link PATH format that overrides Obsidian's own `New link format` setting (as a setting, and as a force-relative command triad), demotion of embeds to plain links, an opt-in strict link resolution (relative to the note or an exact vault path, never a vault-wide name match), resolution of wikilinks Obsidian cannot resolve (by alias, or by creating the missing note), and a plugin API (`generateMarkdownLinkExtended`) that generates links with the full option set. Rename/delete handling was dropped in 5.0.0 and belongs to the `advanced-rename-and-delete-handler` plugin; this plugin only suggests that plugin and offers it the settings the old handler used. It is built on `@mnaoumov/obsidian-lib` (a runtime dependency providing the `PluginBase`, component, command-handler, and link utilities the plugin composes) and `@mnaoumov/typescript-lib`, with its build, lint and test tooling from `@mnaoumov/obsidian-dev-toolkit` and `@mnaoumov/typescript-dev-toolkit`. Vault scripts under `demo-vault/_assets/CodeScriptToolkit/` import `@mnaoumov/obsidian-lib`, which `CodeScript Toolkit` serves to them.

## Topic Files: Read One Before the Work It Names

This file holds only what every edit here needs. The rest is in `docs/agents/`, which the documentation site does not include. When a line below matches your work, read its file before you start:

1. **`src/conversion/`, except the unresolved links: the converter, the embed demoter, or which links a run leaves alone**: [conversion.md](docs/agents/conversion.md)
2. **`src/conversion/unresolved-link-resolver.ts`, or finding a note by its alias**: [unresolved-links.md](docs/agents/unresolved-links.md)
3. **`src/automatic-conversion/`: conversion on a save, a change or a navigation**: [automatic-conversion.md](docs/agents/automatic-conversion.md)
4. **`src/link-generation/`, except the API: the `generateMarkdownLink` patch, the `[[` autocomplete, the Properties panel**: [link-generation.md](docs/agents/link-generation.md)
5. **`api.d.ts`, `api-contract.ts`, or `src/link-generation/plugin-api*.ts`**: [plugin-api.md](docs/agents/plugin-api.md)
6. **`src/github-heading-anchors/`**: [github-heading-anchors.md](docs/agents/github-heading-anchors.md)
7. **`src/strict-relative-links/`**: [strict-relative-links.md](docs/agents/strict-relative-links.md)
8. **`src/bases/`**: [bases.md](docs/agents/bases.md)
9. **`src/settings/`, or a setting's default or name**: [settings.md](docs/agents/settings.md)
10. **`src/commands/` or `src/preview/`: a command, its scope, the preview or the `git` commits of a bulk run**: [commands.md](docs/agents/commands.md)
11. **`src/rename-delete-handover/`**: [rename-delete-handover.md](docs/agents/rename-delete-handover.md)
12. **The README film, or the mobile screenshots**: [screenshots-and-films.md](docs/agents/screenshots-and-films.md)

**New text goes into a topic file, never here.** A new topic gets a line above in the same commit. AI coding tools load this whole file into every session, so it stays under 40000 characters.

## Commands

| Task              | Command                    |
|-------------------|----------------------------|
| TypeScript check  | `npm run build:compile`    |
| Build             | `npm run build`            |
| Dev (watch)       | `npm run dev`              |
| Lint              | `npm run lint`             |
| Lint (fix)        | `npm run lint:fix`         |
| Format            | `npm run format`           |
| Format (check)    | `npm run format:check`     |
| Spellcheck        | `npm run spellcheck`       |
| Markdown lint     | `npm run lint:md`          |
| Markdown lint fix | `npm run lint:md:fix`      |
| Unit tests        | `npm test`                 |
| Coverage          | `npm run test:coverage`    |
| Integration tests | `npm run test:integration` |
| Branch gate       | `npm run gate`             |
| Commit (wizard)   | `npm run commit`           |
| Docs site (build) | `npm run docs:build`       |
| Docs site (dev)   | `npm run docs:dev`         |

## Architecture

- **Root config files** are thin re-exports — actual logic lives in `scripts/` (e.g. `eslint.config.mts` → `scripts/eslint-config.ts`).
- **`src/`** — plugin source, grouped by subject: the entry point and lifecycle at its root, then `settings/`, `link-generation/` (the plugin API and the `generateMarkdownLink` patch), `conversion/`, `automatic-conversion/` (the triggers and their patches), `github-heading-anchors/` (`GitHub` heading anchors, emitted and resolved), `strict-relative-links/` (strict link resolution), `bases/` (markdown property links read as links by Bases), `rename-delete-handover/`, `showcase/` (the demo-vault and screenshot-capture suites) and `commands/`. Each file's tests sit beside it:
  - `main.ts` — Obsidian entry point (imports the `SCSS` bundle and re-exports `Plugin` as the default export)
  - `plugin.ts` — `Plugin extends PluginBase`; `onloadImpl()` wires up all child components (settings, the `Advanced Rename and Delete Handler` suggestion, link conversion, the rename/delete settings migration, and command handlers)
  - `styles/` — `main.scss` plus `scss.d.ts` ambient module declaration
- **`main` field** points to `src/main.ts` (Obsidian plugin source entry; built artifact is `dist/build/main.js`, not published to `npm`).

## Rules that hold in every edit

The reasons are in the topic file each rule links.

1. The automatic-conversion probe and the converter must reach the same answer for every link. Otherwise each save runs a conversion that changes nothing ([conversion.md](docs/agents/conversion.md)).
2. Every pass that rewrites links takes the same skips: links in headings, and the targets `excludeLinkTargetPaths` names ([conversion.md](docs/agents/conversion.md)).
3. The probe reads the note's own content, never `getCacheSafe`, which saves the open editor ([automatic-conversion.md](docs/agents/automatic-conversion.md)).
4. Only the explicit convert commands resolve unresolved links. An automatic trigger never creates a note ([unresolved-links.md](docs/agents/unresolved-links.md)).
5. Nothing is hung on a patched Obsidian function. A new capability goes into the plugin API, with both schemas in `api-contract.ts` ([plugin-api.md](docs/agents/plugin-api.md)).
6. `api.d.ts` imports from `obsidian` and nothing else, and no check notices when it does not ([plugin-api.md](docs/agents/plugin-api.md)).
