---
name: show-me
description: Explain topics visually with concise diagrams, code sketches, HTML artifacts, or rendered visuals in a Rex side viewer.
---

# Show Me

Help the user understand the current topic of conversation visually. Skip the preamble and keep prose brief. Pick the smallest view that makes the key point clear.

- Show logic or an algorithm as pseudocode:

```text
on(save)
  if content is unchanged
    return cached result
  write new content
  return fresh result
```

- Show runtime control flow as a call tree:

```text
submitForm
  createSession
    persistPrompt
    launchAgent
  navigateToSession
```

- Show UI structure as a component tree, including state and module boundaries that matter:

```tsx
<SessionPage> (apps/example/src/routes/session.tsx)
  useSessionEvents()
  <SessionToolbar>
    <RunSkillButton> (packages/ui)
```

- Show file responsibility or a broad refactor as a shallow file tree:

```text
src/
├── commands/       # parses user actions
├── sessions/       # owns session state
└── transport/      # sends API requests
```

- Show component interaction, control flow, or data flow with Mermaid:

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Daemon
    User->>UI: choose command
    UI->>Daemon: send expanded prompt
    Daemon-->>UI: stream result
```

- Show architecture or dependency direction as a Mermaid dependency graph. Label edges when their meaning could be ambiguous:

```mermaid
flowchart LR
    SessionPage -->|uses| SessionStore
    SessionPage -->|renders| UIComponents
    SessionStore -->|calls| APIClient
    APIClient -->|connects to| Daemon
```

- Use `diff` when the point is what changes and the surrounding shape already exists. Match the diff shape to the topic.

For a component change:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

For a file-layout change:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

For a call-tree or call-stack change:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
-  navigateToSession
+  navigateToSession
+    subscribeToEvents
```

For a state or control-flow change:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

- Show the whole block when most of it is new, when omitted context would hide ownership or order, or when the user needs a copyable target shape:

```ts
function expandSkill(command: string): string {
  const skillName = command.slice(1)
  return `use the ${skillName} skill`
}
```

- For a visual UI, layout, state comparison, or concept too dense for Mermaid, write one focused HTML file—a diagram, an infographic, or a short slide deck, whichever fits the point. Match the product's colors, type, spacing, and components; use real labels and data; support desktop and mobile. Save it as `show-me-{description}.html` at a descriptive absolute path, then open it with the host's available browser or artifact viewer and link the file for the user.

- Place each visual next to the short text it supports. Keep only the calls, files, props, states, and boundaries needed to answer the user's current question.

You may use one of these, you may use several, it is unlikely you will use all of them. Use your judgement and don't overwhelm the user.

## Rendered visuals in Rex (`scripts/render.mjs`)

When a rendered visual—a Mermaid diagram, custom SVG, or styled HTML diagram, chart, or comparison—is clearer than ASCII, render it to a crisp 2x PNG with `node <skill_dir>/scripts/render.mjs` (zero-dependency Node >= 22 script using headless Chrome CDP).

When `$REX_BLOCK` is set, `render.mjs` automatically opens or updates the shared Rex Quick-Look viewer pane (`com.superlogical.viewer.file`) beside the terminal as a per-window slide deck (re-rendering the same `--id` replaces that slide in place with a fresh versioned filename).

```bash
# Pipe Mermaid directly into a named slide in the window deck
node <skill_dir>/scripts/render.mjs --id request-flow --title "Request Flow" <<'EOF'
flowchart LR
  User -->|request| API[API Gateway]
  API -->|query| DB[(Postgres)]
  API -->|publish| Bus[[Event Bus]]
EOF

# Render an HTML or SVG file (light theme), or iterate on an existing --id
node <skill_dir>/scripts/render.mjs --id comparison --theme light /tmp/comparison.html

# Inspect or reset the current window's slide deck
node <skill_dir>/scripts/render.mjs --list
node <skill_dir>/scripts/render.mjs --clear
```

- Keep visuals compact (~800–1000px wide, default `--width 1000`) so labels stay legible in a 50% Rex split pane.
- For dense diagrams or custom HTML/SVG layouts, inspect the rendered PNG path returned in stdout JSON with `read` to catch overlaps, clipping, or awkward wrapping before presenting it.
- Outside Rex (when `$REX_BLOCK` is unset), keep the existing HTML artifact / browser workflow—or pass `--no-show -o /path/to/out.png` to save a standalone PNG.
