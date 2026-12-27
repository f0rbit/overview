# AGENTS.md — overview

## Project Overview

Multi-repo git health dashboard TUI built with Bun + @opentui/solid + SolidJS.

### Package Structure

```
packages/
├── core/           # @overview/core — git operations, scanning, data collection
│   └── src/
│       ├── index.ts          # barrel + orchestrator (scanAndCollect)
│       ├── types.ts          # WidgetId, WidgetSpan, WidgetSizeHint, WidgetConfig, RepoStatus
│       ├── scanner.ts        # directory tree walker, repo discovery
│       ├── worktree.ts       # git worktree detection & grouping
│       ├── git-status.ts     # per-repo status collection (Bun.spawn)
│       ├── git-graph.ts      # git log --graph capture
│       ├── git-stats.ts      # heavyweight stats (contributors, size, tags)
│       ├── concurrency.ts    # createPool(n) semaphore for subprocess limiting
│       └── watcher.ts        # fs.watch on .git dirs for live updates
└── render/         # @overview/render — TUI components, screens, theming
    └── src/
        ├── overview.tsx              # entry point
        ├── screens/main-screen.tsx   # primary split-pane screen
        ├── components/
        │   ├── widget-container.tsx   # grid layout + scroll-to-focused
        │   ├── repo-list.tsx          # left panel hierarchical repo list
        │   ├── git-graph.tsx          # right-top git graph viewer
        │   ├── status-bar.tsx         # bottom status bar
        │   ├── help-overlay.tsx       # keybinding reference overlay
        │   └── widgets/               # 12 widget components + registry
        ├── lib/
        │   ├── widget-grid.ts         # pure grid layout + border computation
        │   ├── widget-state.ts        # widget config persistence (~/.config/overview/widgets.json)
        │   ├── filter.ts              # repo filtering/sorting
        │   ├── fetch-context.ts    # createFetchContext + InFlightDedup for request dedup
        │   ├── format.ts              # text formatting utilities
        │   └── actions.ts             # subprocess launchers (ggi, editor, sessionizer)
        ├── theme/index.ts             # Tokyo Night color palette
        └── config/index.ts            # JSON config loader + CLI args
```

### Entry Points

- **Dev:** `bun run packages/render/src/overview.tsx`
- **Build:** `bun run build` (from repo root) → produces `./overview` binary via `scripts/build-binary.ts` (the `bun build --compile` CLI skips the Solid JSX plugin, so don't use it)
- **Tests:** `bun test` from `packages/render/`

### Gate and shipping

- `bun run gate` = frozen install → typecheck → both packages' tests (`CI=true`) → build (binary and npm bundle).
- No GitHub job runs on PRs or pushes to `main`. `main` requires a PR and the `signoff` check. Flow: push → `ci signoff` (runs the gate on the Mac and posts the status; sign off again after every push) → `ship <pr#>`. Policy is `.github/ci.json`.
- A GitHub release triggers `.github/workflows/publish.yml` (npm), which tests and builds again.

### Config Files

- `~/.config/overview/config.json` — main app config (scan dirs, depth, sort, filter)
- `~/.config/overview/widgets.json` — widget enable/disable, priority, collapsed state

## Key Conventions

### opentui/solid

- **`<text>` only accepts `content` prop** — `<text content={str} />`, NOT `<text>{str}</text>`
- **`<scrollbox>` must NOT have `flexDirection` prop** — known opentui bug. Wrap children in `<box flexDirection="column">` inside the scrollbox.
- **`overflow` defaults to `"visible"`** — use `overflow="hidden"` to clip children
- **`border` prop** accepts `boolean | BorderSides[]` where `BorderSides = "top" | "right" | "bottom" | "left"`
- **`border={["left", "right"]}` works correctly** for multi-line content
- **Manual `<text content="│" />` in flex row does NOT work** for multi-line borders — only renders on the first line
- **`BorderChars`** from `@opentui/core` — `BorderChars.rounded` has: `╭╮╰╯─│┬┴├┤┼`
- **`el.y` is screen-absolute**, not relative to parent/scrollbox. To get content-relative position inside a scrollbox: `content_y = el.y - scrollbox_ref.content.y`
- **ScrollBox internals:** `scrollHeight` = `content.height` (yoga computed). Clamped to `[0, scrollHeight - viewport.height]` via `Math.round`.
- **Default flexShrink:** elements without explicit width/height get `flexShrink: 1`. Elements with numeric width/height get `flexShrink: 0`.

### Widget System

- **12 widgets** registered in `src/components/widgets/` with side-effect imports in `index.ts`
- Widget registration: `registerWidget({ id, label, size_hint, component })`
- **`WidgetSizeHint`** has `span: "full" | "half" | "auto"` and `min_height: number`
- **No `allocated_rows`** — widgets self-size, scrollbox handles overflow
- **Grid layout** computed by pure functions in `widget-grid.ts` (`computeRows`, `buildBorderLine`, etc.)
- **Shared borders** — widgets draw ONLY their outer-perimeter left/right borders. Inner vertical dividers between widgets in a row are dedicated 1-cell `<box>` elements (always gray, never highlight). Horizontal borders are `<text>` elements with junction characters. This split is required because opentui's `<box>` only supports a single `borderColor` per box — no per-side colors — so coloring outer-perimeter blue while keeping inner dividers gray needs separate ownership.

### Command Palette

- **`:`-triggered overlay** in `components/palette-overlay.tsx`. Fuzzy-matched via `fzf-for-js` (npm `fzf`).
- Commands registered via `register_command(cmd)` from `lib/palette/registry.ts`. Side-effect imports in `lib/palette/index.ts` wire built-ins, standup, and batch commands at module load.
- A `Command<Args>` has `id`, `label`, `description`, optional `keywords` and `args_schema` (Zod), and `execute: (args, ctx) => Promise<Result<void, CommandError>>`. Never throws.
- Commands receive a `CommandContext` with config, repo accessors, AI provider accessor, `emit`, `open_overlay`, `trigger_rescan`, and renderer suspend/resume hooks. The context is the only seam — commands never reach for globals, making them trivially fakeable in tests.
- Args are pre-normalised by `parse_input` into `{ _: positional[], ...flags }` before zod validates. **Schemas declare only the raw shape — no `.transform()` and no application-level throws.** Field resolution and cross-field validation (e.g. "either positional or `--range` must produce 'daily' or 'weekly'") happens in a `Result`-returning helper called at the top of `execute()`. This keeps validation errors flowing through `Result<…, CommandError>` and avoids the `as unknown as ZodSchema<Output>` cast that `.transform()` forces. See `resolve_standup_range` / `resolve_batch_args` for the pattern. The parser's `try_catch` around `args_schema.parse()` still catches Zod's own shape-violation throws — that's the correct boundary.
- Overlays opened via `ctx.open_overlay(id, payload)` are routed in `main-screen.tsx`'s dispatcher. Long-running commands (batch) use a subscription pattern in the payload because commands run outside Solid reactive scope — main-screen pumps `subscribe`/`subscribe_done` callbacks into Solid signals the overlay reads.

### Activity Sources

- **Plugin pattern** for the standup pipeline. `ActivitySource` lives in `packages/core/src/activity/`. Each source has `id`, `label`, and `collect(repo, range) => Promise<Result<ActivitySection | null, ActivityError>>`.
- Built-in `git` source self-registers on import via `register_activity_source(...)` in `activity/sources/git.ts`. Registry barrel in `activity/index.ts` does the side-effect import.
- Standup command iterates `list_activity_sources()` generically — never references specific source ids. Add a new source by creating a file under `activity/sources/` and registering; nothing else changes.
- Out-of-tree plugins (e.g. devpad, Amazon SIM) ship as npm packages with a default export `(deps: PluginInit) => void`. User adds the package name to `~/.config/overview/config.json` `plugins: string[]`; `load_plugins()` dynamically imports each at startup. Failures log to stderr but don't crash.
- AI prompt builder iterates `RepoActivity.sections[].items[]` generically — gains support for new sources for free.

### Error Handling

- **@f0rbit/corpus** Result types: `ok()`, `err()`, `Result<T,E>`, `pipe()`, `try_catch_async()`
- Never throw — always return Result types from core functions

### Subprocesses

- **`Bun.spawn`** for all git operations — NOT `child_process`
- Subprocess actions (ggi, editor, sessionizer) use `renderer.suspend()` / `renderer.resume()` pattern

### Performance Patterns

- **Debounce + cancellation:** Repo selection in `main-screen.tsx` uses 250ms debounce with request ID cancellation. Never fire async work directly from `createEffect` without cancellation — stale results will overwrite fresh ones.
- **Request ID pattern:** Since `Bun.spawn` doesn't support `AbortSignal`, use an incrementing request ID counter. After `await`, check if the ID still matches before applying results. Manual refresh (`r` key) bypasses debounce by calling `fetchDetails` directly.
- **Fetch deduplication:** Hooks instantiated by multiple widgets (`useGithub`, `useDevpad`) use `InFlightDedup` from `fetch-context.ts` to prevent duplicate concurrent fetches for the same key.
- **Concurrency limiting:** Use `createPool(n)` from `@overview/core/concurrency` when spawning subprocesses in bulk. Default: `pool(8)` for `populateNode` during scan.
- **Version counter for mutations:** When mutating objects in-place (e.g., `updateRepoStatus`), bump a version signal instead of cloning arrays. This triggers `createMemo` recomputation without creating new references.

### Testing

- **Test runner:** `bun test` from `packages/render/`
- **Preload:** `@opentui/solid/preload` in `bunfig.toml`
- **Unit tests:** Pure function tests in `src/lib/__tests__/` — no `testRender` needed
- **Integration tests:** Use `testRender` from `@opentui/solid` with `renderOnce()`, `captureCharFrame()`, `mockInput`
- **Mock keyboard:** `mockInput.pressKey("j")` — must call `renderOnce()` after for state updates
- Devpad widgets will show error/loading in tests (no API available) — expected behavior

## Plugin Development

Out-of-tree plugins extend the standup pipeline with new activity types (devpad tasks, Amazon SIM tickets, Linear issues, etc.). They ship as standalone npm packages and register themselves at app startup.

### Plugin contract

A plugin is a package whose default export is a function that receives a `PluginInit` and registers one or more `ActivitySource`s:

```ts
import type { PluginInit, ActivitySource, ActivitySection } from "@overview/core";
import { ok, err, type Result } from "@f0rbit/corpus";

const my_source: ActivitySource = {
  id: "my-source",                          // unique across all plugins
  label: "My Source",                       // shown in standup overlay headers
  async collect(repo, range) {
    // repo: RepoNode { type: "repo" | "worktree" | "directory", path, name, status, children }
    // range: StandupRange { kind, since, until, label }
    // skip non-leaf nodes — directory aggregates have no source-specific data
    if (repo.type === "directory") return ok(null);

    const items = await fetch_my_items(repo.path, range.since, range.until);
    if (items.length === 0) return ok(null);  // null = no section rendered

    const section: ActivitySection = {
      source_id: "my-source",
      source_label: "My Source",
      summary_line: `${items.length} items`,
      items: items.map(i => ({
        id: i.id,
        title: i.title,
        timestamp: i.unix_seconds,
        author: i.assignee,
        url: i.permalink,
        meta: { status: i.state, priority: i.priority },
      })),
      metrics: { total: items.length },
    };
    return ok(section);
  },
};

export default async (deps: PluginInit) => {
  deps.register_activity_source(my_source);
};
```

### Required types (all from `@overview/core`)

- `ActivitySource` — `{ id, label, collect(repo, range) }`. `collect` returns `Promise<Result<ActivitySection | null, ActivityError>>`. Returning `ok(null)` skips this source for this repo (no section rendered).
- `ActivitySection` — `{ source_id, source_label, summary_line, items, metrics? }`. The standup overlay renders sections generically; the AI prompt iterates `items` source-agnostically.
- `ActivityItem` — `{ id, title, timestamp, author?, url?, meta? }`. `meta` renders inline as `[k=v]` tags in the raw view.
- `StandupRange` — `{ kind, since: Date, until: Date, label }`. Filter your data to this window.
- `PluginInit` — `{ register_activity_source }`. The only injected dep today; more may be added.

### Package shape

Minimal `package.json`:

```jsonc
{
  "name": "@you/overview-my-source",
  "type": "module",
  "main": "dist/index.js",
  "exports": { ".": "./dist/index.js" },
  "peerDependencies": {
    "@overview/core": "*",
    "@f0rbit/corpus": "*"
  }
}
```

Build to ESM with TypeScript or Bun. Make `@overview/core` a peer dependency — overview will provide it from its own `node_modules` at load time.

### User-side install

```sh
bun add -g @you/overview-my-source
```

Then in `~/.config/overview/config.json`:

```jsonc
{
  "plugins": ["@you/overview-my-source"]
}
```

`load_plugins()` runs at startup, dynamically `import()`-s each name, calls the default export with `{ register_activity_source }`. Failures log to stderr (`[plugin <name>] <kind>: <cause>`) but never crash the app — the user can fix or remove the plugin entry.

### Error handling rules

- **Never throw** from `collect()`. Always return `Result`. Catch network/API errors yourself and map them to `ActivityError` (use `kind: "source_failed"` with your `source_id` and a concise cause).
- **Wrap external SDK calls with `try_catch_async`** from `@f0rbit/corpus`. Don't let third-party throws escape into the loader.
- **Degrade gracefully**: if your auth is missing or the API is unreachable, return `ok(null)` rather than `err(...)`. The user shouldn't see error noise during a normal standup unless something genuinely broken needs their attention.
- **Respect the range**: only return items whose `timestamp` falls within `[range.since, range.until)`. The standup view trusts your filter.

### Performance expectations

- `collect()` runs once per (repo × source) on every `:standup` invocation. The standup command parallelises across repos (pool of 8) but each source within a repo runs sequentially.
- Aim for sub-second per-repo per-source. Cache aggressively in module scope if your API has request limits.
- Don't spawn subprocesses unless you have to — keep network/SDK calls preferred. If you must spawn, use `Bun.spawn`, never `child_process`.

### Testing your plugin

The same in-memory-fake pattern overview uses internally works for plugin tests:

```ts
import { test, expect } from "bun:test";
import my_plugin from "../src/index";

test("plugin registers a source", async () => {
  const sources = [];
  await my_plugin({ register_activity_source: (s) => sources.push(s) });
  expect(sources).toHaveLength(1);
  expect(sources[0].id).toBe("my-source");
});

test("source returns ok(null) for empty range", async () => {
  // ... build a fake RepoNode + StandupRange, call source.collect(...)
});
```

For real-API integration tests, gate with an env var so CI doesn't hit external services.

### Naming conventions

- Plugin package names: `@scope/overview-<source>` (e.g. `@you/overview-linear`, `@yourcompany/overview-amazon-sim`).
- `source_id` should be kebab-case and stable forever — it shows up in user config (future: enable/disable specific sources) and in AI prompts. Don't rename it once shipped.
- `source_label` is human-readable; can change without breaking anything.

### Future hooks (not yet exposed)

`PluginInit` will likely grow to include hooks for:
- Custom palette commands (`register_command`)
- Custom widgets (`registerWidget`)
- Cleanup/shutdown lifecycle

For now, plugins can only register activity sources. Don't reach into other modules through `import "@overview/core/..."` paths — those are private and may break across versions.

## Gotchas

1. **Scrollbox content height with nested layouts:** The scrollbox's `content.y` includes ancestor offsets. Always use `el.y - scrollbox_ref.content.y` for content-relative coordinates, never `el.y + scrollTop`.

2. **`flexShrink={0}` on scrollbox content wrapper:** The `<box>` inside `<scrollbox>` needs `flexShrink={0}` so yoga doesn't collapse its height. Without this, `scrollHeight` will be wrong.

3. **Widget config persistence:** Widget configs are stored separately from main config in `~/.config/overview/widgets.json`. The `widget-state.ts` module handles load/save with defaults for missing widgets.

4. **GitHub widgets:** Show placeholder text when `gh` CLI is unavailable — NOT silently disabled.

5. **Devpad integration:** Uses `@devpad/api` TypeScript client as a link dependency. The `useDevpad` hook fetches data via `createEffect` + async — data arrives after initial render, causing widget height changes.

6. **Widget data consolidation:** `commit-activity` data is fetched centrally in `fetchDetails` (main-screen.tsx) and stored on `RepoStatus.commit_activity`, NOT fetched independently by the widget. All heavyweight per-repo fetches should go through `fetchDetails` to benefit from debounce + cancellation.

7. **OCN (OpenCode) integration:** Reads `~/.local/state/ocn/*.json` state files during scan. PID liveness check via `process.kill(pid, 0)`. Gracefully returns empty map if state dir doesn't exist — the function signature uses `Result<..., never>` since all error paths degrade gracefully. `OCN_STATE_DIR` env var override supported for testing.

8. **npm bundle build:** `bun build` CLI ignores tsconfig `jsx` settings. The `scripts/build-bundle.ts` script uses `Bun.build()` with `@opentui/solid/bun-plugin` (Babel + `babel-preset-solid`) to produce correct SolidJS output. **Only `@opentui/core` is external** (it has a native binary `@opentui/core-darwin-arm64`). `@opentui/solid`, `solid-js`, and everything else are bundled — required so the bundled `solid-js` and `@opentui/solid` share the same module instance (otherwise `RendererContext` lives in a different solid-js than the user code, throwing "No renderer found"). The plugin's `onLoad` interceptor rewrites `solid-js/dist/server.js` → `solid.js` at build time, baking the universal/browser-friendly reactivity build into the dist.

9. **Bundle splitting for lazy SDK loading:** `scripts/build-bundle.ts` sets `splitting: true` so `await import("./anthropic")` and `await import("./bedrock")` produce separate chunks. Without `splitting: true` Bun inlines the dynamic imports into the main bundle (verified: 1659 KB monolithic vs 459 KB main + chunks). After dep changes that affect lazy-loaded modules, verify by inspecting `dist/` for chunk count and main bundle size — main should stay under 500 KB; AI SDKs land in ~360 KB and ~145 KB chunks loaded only when `ai_provider !== null`.
