---
name: hunk
description: Open relevant git changes in Hunk inside a new Rex pane beside the agent for interactive terminal code review, and collaborate via live Hunk session commands. Use when the user invokes /hunk or /skill:hunk, or asks to open changes in Hunk, review diffs in Hunk beside the agent, walk through a Hunk review, or read/reply to Hunk comments.
---
# hunk (Rex Review Pane + Live Session)

Open git diffs in `hunk` inside a Rex split pane beside the agent, or reload and collaborate on a live session via `hunk session`.

## 1. Determine Repository and Scope

- Resolve `repo_root` from the repository you are working in or `git rev-parse --show-toplevel` (ask if ambiguous).
- **Explicit user scope wins** (PR number/URL, commit/range, branch, staged-only, or pathspecs); skip extra git inspection when the target is already specified.
- Otherwise inspect `git -C "$repo_root" status --short --branch` and recent commits/base ref (`@{upstream}`, `origin/main`, `main`, or `origin/master`), and pick the matching command:
  - **Uncommitted only**: `hunk diff --watch` (`--staged` or `--exclude-untracked` if requested)
  - **Branch commits + uncommitted vs base**: `hunk diff --watch "<base>"`
  - **Committed branch diff only**: `hunk diff "<base>...HEAD"` (or `hunk diff "HEAD~N" HEAD` / `hunk show "<ref>"`)
  - **GitHub PR**: `hunk gh pr [number-or-url]`
- Append `-- <pathspec...>` to narrow large diffs, and `--agent-notes` when planning immediate annotations.
- If there is nothing to review (and no explicit target), tell the user instead of opening an empty pane.

## 2. Reuse a Live Session or Open in Rex

1. Check for an existing session: `hunk session get --repo "$repo_root" --json`.
   - If a live session is open and the user wants to refresh or switch to a `diff`/`show` target (not `gh pr`, which requires a new launch), reload it in place:
     ```sh
     hunk session reload --repo "$repo_root" -- <diff|show ...>
     ```
2. Otherwise, open Hunk in a new Rex pane beside the agent:
   ```sh
   rex split -b "$REX_BLOCK" \
     --split=right --ratio 55 --label "hunk" \
     -c "$repo_root" --json \
     -- hunk <subcommand-and-args...>
   ```
   - Anchor on `REX_BLOCK` (or locate the active pane via `rex` if unset). Respect any direction, ratio, or `--focus=false` preference the user gives.
   - Do **not** pass `--wait` or `--keep-open` (`hunk` exits cleanly on `q`).
   - If not running in Rex, give the user the exact `hunk ...` command to run in their terminal instead.
3. Briefly confirm the opened or reloaded scope (and tell the user if `hunk` is missing from `PATH`).

## 3. Live Collaboration (`hunk session`)

Once Hunk is open, **never launch another interactive `hunk` TUI** to inspect, reply to, or annotate it — use non-interactive `hunk session` commands against the live session instead.

Before running session review, comment, navigation, highlight, or walkthrough commands, run `hunk skill show` to load the exact version-matched `hunk session` reference and walkthrough guidelines. If multiple sessions match `--repo`, list them with `hunk session list` and pass `<session-id>` explicitly.
