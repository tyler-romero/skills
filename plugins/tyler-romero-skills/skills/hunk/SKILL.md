---
name: hunk
description: Open relevant git changes in Hunk inside a new Rex pane beside the agent for interactive terminal code review, and collaborate via live Hunk session commands. Use when the user invokes /hunk or /skill:hunk, or asks to open changes in Hunk, review diffs in Hunk beside the agent, walk through a Hunk review, or read/reply to Hunk comments.
---
# hunk (Rex Side-by-Side Review Pane + Live Session)

Open the relevant changes in `hunk` inside a new Rex split pane beside the agent, or reload/collaborate on an already-open Hunk session via `hunk session`.

## 1. Determine the Repository and Diff Scope

1. **Locate the repo root (`repo_root`)**:
   - Prefer the git repository containing the files you and the user were just working on, or the current working directory:
     ```sh
     repo_root=$(git -C "${target_dir:-$PWD}" rev-parse --show-toplevel)
     ```
   - If not inside a git repo and no repo is obvious from recent context, ask which repository/worktree to review.

2. **Inspect git state once** inside `$repo_root`:
   ```sh
   git -C "$repo_root" status --short --branch
   git -C "$repo_root" log -n 5 --oneline
   ```
   Resolve the base ref if needed (`@{upstream}`, `origin/main`, `main`, or `origin/master`).

3. **Choose the most relevant `hunk` command**:
   - **Explicit user scope wins** (PR number/URL, commit/range, branch, staged-only, or specific pathspecs).
   - **Uncommitted changes only** (working tree, including untracked files by default):
     ```sh
     hunk diff --watch
     ```
     Use `--staged` for staged-only changes, or `--exclude-untracked` if requested.
   - **Branch commits + uncommitted changes vs base** (single ref compares working tree against `<base>`):
     ```sh
     hunk diff --watch "<base>"
     ```
   - **Committed branch diff only** (clean working tree with commits ahead of base):
     ```sh
     hunk diff "<base>...HEAD"
     ```
     For only the last `N` commits from this session, use `hunk diff "HEAD~N" HEAD`. For a single commit, use `hunk show "<ref>"`.
   - **GitHub pull request**:
     ```sh
     hunk gh pr "<number-or-url>"
     ```
     (Omit the target to infer the PR for the current branch.)
   - **Narrow to specific paths** (useful in large monorepos): append `-- <pathspec...>` (for example, `hunk diff --watch "<base>" -- path/to/dir`).
   - **Agent walkthrough / annotations planned**: include `--agent-notes` so agent notes are visible immediately.
   - **Nothing to review**: if working tree is clean and there are no commits ahead of base (and no explicit target), tell the user rather than opening an empty pane.

## 2. Reuse an Open Session or Split a New Rex Pane

1. **Verify `hunk` is available**:
   - Expect `hunk` on `PATH` (installed at `~/.hunk/bin/hunk`). If missing, inform the user before attempting to split.

2. **Check for an already-open Hunk session for `$repo_root`**:
   ```sh
   hunk session get --repo "$repo_root" --json
   ```
   - If a live Hunk session is already open for this repo and the user wants to refresh or switch scope (rather than open a second pane), reload it in place:
     ```sh
     hunk session reload --repo "$repo_root" -- diff <args...>
     ```
     (Or `-- show <ref>` for a single commit.)
   - Otherwise, open a new Rex pane beside the agent.

3. **Target the agent's pane and open the Rex split**:
   - When `REX_BLOCK` is set, anchor on `-b "$REX_BLOCK"` so Hunk opens directly beside the agent.
   - If `REX_BLOCK` is unset, run `rex whoami --json` and `rex session inspect --json` to locate the active window's `focused_block_id` and pass that to `-b` (ask if multiple sessions match).
   - Launch Hunk in the split pane:
     ```sh
     created=$(rex split -b "$REX_BLOCK" \
       --split=right \
       --ratio 55 \
       --label "hunk" \
       -c "$repo_root" \
       --json \
       -- hunk <subcommand-and-args...>)
     review_block=$(printf '%s' "$created" | jq -er '.block_ids[0]')
     ```
   - Default to `--split=right --ratio 55`. Respect any direction (`left`, `below`, `above`) or ratio the user specifies.
   - Leave `--focus` at its default (`true`) so the user can start navigating immediately; pass `--focus=false` only if they ask to keep focus in the agent pane.
   - Do **not** pass `--wait` or `--keep-open`—`hunk` is an interactive TUI that exits cleanly when the user quits (`q`).

4. **Verify and report briefly**:
   - Confirm `review_block` was created (or the existing session was reloaded) and report the exact scope opened.
   - Mention key controls briefly when helpful: `c` to leave a comment for the agent, `a` to toggle agent notes, `{`/`}` to jump between annotated hunks, `q` to close.

## 3. Live Agent Collaboration (`hunk session`)

Once Hunk is open, **never launch another interactive `hunk` TUI** to inspect or annotate it—use non-interactive `hunk session` commands against the live pane instead:

- **Read comments the user wrote with `c`**:
  ```sh
  hunk session comment list --repo "$repo_root" --type user --json
  ```
- **Reply to a user comment** after addressing it:
  ```sh
  hunk session comment add --repo "$repo_root" --reply-to "<note-id>" --summary "Fixed: ..."
  ```
- **Walk the user through changes / add inline rationale**:
  - Inspect structure without flooding context: `hunk session review --repo "$repo_root" --json` (pass `--include-patch` only when needed).
  - Steer view: `hunk session navigate --repo "$repo_root" --file "<path>" --hunk <n>` (or `--new-line <n>`).
  - Add notes: `hunk session comment add` (pass `--focus` on the first note so agent notes turn on automatically) or batch with `hunk session comment apply --repo "$repo_root" --stdin --focus`.
  - Highlight exact expressions: `hunk session highlight add --repo "$repo_root" --file "<path>" --new-line <n> --start <utf16-start> --end <utf16-end> --focus`.
- For full version-matched session command details, run `hunk skill show`.
