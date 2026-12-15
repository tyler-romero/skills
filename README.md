# Tyler Romero Skills

A portable Agent Skills repository for GitHub Copilot, OpenAI Codex, Pi, and Muse.

The skill content is defined once under `plugins/tyler-romero-skills/skills/`. Each host gets only the small manifest, marketplace, or package file it needs.

## How portability works

All four hosts support the open Agent Skills shape: a directory containing a `SKILL.md` file with `name` and `description` YAML frontmatter. Their plugin packaging is not yet standardized, so this repository supplies parallel adapters around one shared skill tree.

```text
.
├── .agents/plugins/marketplace.json           # Codex marketplace
├── .github/plugin/marketplace.json            # GitHub Copilot marketplace
├── package.json                               # Pi package manifest
└── plugins/tyler-romero-skills/
    ├── plugin.json                            # GitHub Copilot manifest
    ├── .codex-plugin/plugin.json              # Codex manifest
    └── skills/
        ├── chrome-cdp/                          # Control authenticated Chrome tabs
        ├── dictation-to-artifact/               # Turn dictated text into polished artifacts
        ├── excalidraw-diagrams/                 # Author and render Excalidraw PNGs and GIFs
        ├── find-code-owners/                    # Rank owners from Git history
        ├── grill-me/                            # Stress-test plans and designs
        ├── handoff/                             # Prepare work for a fresh agent
        ├── hunk/                                # Open git diffs in Hunk beside the agent via Rex
        ├── latex-report/                        # Create polished LaTeX reports and papers
        ├── local-code-review/                   # Review without modifying a PR
        ├── portable-smoke-test/                 # Verify cross-host loading
        ├── read-arxiv-paper/                    # Analyze papers from TeX source
        ├── resolve-review-comments/             # Resolve PR feedback one thread at a time
        ├── show-me/                             # Explain topics with focused visuals
        ├── strunk-and-white/                    # Edit prose for clarity and concision
        └── write-like-a-human/                  # Avoid dense, hard-to-parse LLM prose
```

The extra manifest and metadata files are additive. Hosts ignore files they do not understand.

`read-arxiv-paper` is adapted from `karpathy/nanochat` and retains its upstream MIT license in the skill directory.

## Current compatibility

| Host | Plugin / package install | Shared `SKILL.md` | Important limitation |
| --- | --- | --- | --- |
| GitHub Copilot CLI | Yes (marketplace) | Yes | Copilot plugins are currently CLI-only. Other Copilot surfaces discover repository/user skills instead. |
| OpenAI Codex | Yes (marketplace) | Yes | Codex uses its own plugin manifest and marketplace catalog. |
| Pi | Yes (git package) | Yes | Installed via `pi install git:github.com/tyler-romero/skills` using root `package.json`. |
| Muse | Yes (per-skill) | Yes | Installed via `muse skills install <path> --scope user`; each `SKILL.md` is installed individually. |

For editors or surfaces without plugin/package support, copy or symlink a skill folder into a supported skill location such as `.agents/skills`, `.github/skills`, or `$HOME/.agents/skills`, depending on the surface and desired scope.

## Install

These examples use the repository's current GitHub slug, `tyler-romero/skills`.

### GitHub Copilot CLI

```text
/plugin marketplace add tyler-romero/skills
/plugin install tyler-romero-skills@tyler-romero-skills
```

The equivalent terminal commands are:

```bash
copilot plugin marketplace add tyler-romero/skills
copilot plugin install tyler-romero-skills@tyler-romero-skills
```

### OpenAI Codex

```bash
codex plugin marketplace add tyler-romero/skills
codex plugin add tyler-romero-skills@tyler-romero-skills
```

### Pi

```bash
pi install git:github.com/tyler-romero/skills
```

### Muse

```bash
# Install each skill individually (Muse manages skills per-skill, not via marketplace)
for skill in plugins/tyler-romero-skills/skills/*/; do
  muse skills install "$skill" --scope user --force
done
```

Alternatively import from an existing host:

```bash
muse skills import --from codex --scope user
```

Start a new task/session after installation so the host reloads its available skills.

## Sync installations

Run the cross-platform updater:

```bash
./scripts/sync-all.sh
```

It updates `tyler-romero-skills` wherever it is already installed. When a supported CLI is present but the plugin or package is missing, the script adds the `tyler-romero/skills` marketplace (or Pi git package) and installs it (for Muse, each `SKILL.md` is installed individually via `muse skills install --scope user`). Missing CLIs are reported and skipped. A real installation or update failure returns a nonzero exit code. The script requires Bash and Python 3.

Third-party standalone skills are installed once into the shared `~/.agents/skills/` directory — discovered natively by Codex, GitHub Copilot CLI, Pi, and Muse — rather than vendored or duplicated per host.

The sync installs or upgrades the maintained [`github/gh-stack`](https://github.com/github/gh-stack) GitHub CLI extension and installs its upstream `gh-stack` Agent Skill into `~/.agents/skills/`:

```bash
gh extension install github/gh-stack
gh skill install github/gh-stack gh-stack --dir "$HOME/.agents/skills" --force
```

The sync also installs Jane Street's [`socratic-tutor`](https://github.com/janestreet/agent_skills/tree/main/socratic-tutor) Agent Skill from `janestreet/agent_skills` into `~/.agents/skills/`:

```bash
gh skill install janestreet/agent_skills socratic-tutor --dir "$HOME/.agents/skills" --force
```

The `gh skill` command is currently a GitHub CLI preview feature.

The sync also installs or updates [Rex](https://www.superlogical.com/rex)'s built-in `rex` Agent Skill and session-start hooks via `rex skill setup` when the `rex` CLI is installed, without vendoring it:

```bash
rex skill setup --session-naming --agent codex --agent pi
```

This writes the version-matched stub skill once into `~/.agents/skills/rex` (discovered by Codex, GitHub Copilot CLI, Pi, and Muse), enables automatic Rex session naming, and configures hooks for Codex when installed.

## Run the smoke test

Ask naturally in any host:

```text
Run the portable skill smoke test for violet-otter.
```

Expected response:

```text
PORTABLE_SKILL_OK
skill: portable-smoke-test
token: violet-otter
```

Explicit invocation is host-specific:

- Codex: `Use $portable-smoke-test to run for violet-otter.`
- Copilot CLI: select the skill with `/skills` or ask with the natural trigger above.
- Pi: `/skill:portable-smoke-test Run for violet-otter.`
- Muse: skills are auto-discovered; ask naturally or check `muse skills list`.

## Add another skill

Create one folder under `plugins/tyler-romero-skills/skills/`:

```text
skills/my-skill/
└── SKILL.md
```

Use portable frontmatter:

```markdown
---
name: my-skill
description: Explain what the skill does and the phrases or tasks that should trigger it.
---

# My Skill

Write imperative instructions here.
```

Keep platform-specific metadata optional and adjacent to the shared definition. Avoid relying on host-only frontmatter fields, invocation syntax, or tools in the portable core unless the skill deliberately targets one host.

Run the repository validator after changes:

```bash
python3 scripts/validate.py
```

## Research notes

- [GitHub Copilot agent skills](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills) use the Agent Skills format and discover `~/.agents/skills/` natively.
- [GitHub Copilot plugin marketplaces](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-marketplace) use `.github/plugin/marketplace.json` and `plugin.json` with a shared `skills/` directory.
- [OpenAI Codex skills](https://developers.openai.com/codex/build-skills) use `SKILL.md`; [Codex plugins](https://developers.openai.com/codex/build-plugins) use `.codex-plugin/plugin.json` and `.agents/plugins/marketplace.json`.
- Pi packages declare skill paths under `"pi": { "skills": [...] }` in root `package.json` and also discover `~/.agents/skills/` natively.
- The common skill format is documented by the [Agent Skills specification](https://agentskills.io/specification).

## Design choice

This repository is a marketplace containing one plugin rather than making the repository root itself the plugin. That leaves room to add separate plugins later while preserving one install source for each host.
