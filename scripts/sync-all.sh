#!/usr/bin/env bash

# Synchronize tyler-romero-skills across Codex, GitHub Copilot, Pi, and Muse.
# For each available CLI, update an existing installation or add the
# tyler-romero/skills marketplace/package and install when missing.
# Skip unavailable CLIs and exit nonzero if any installation or update fails.

set -u

plugin_name="tyler-romero-skills"
marketplace="tyler-romero-skills"
marketplace_source="tyler-romero/skills"
plugin_id="${plugin_name}@${marketplace}"
pi_package_source="git:github.com/${marketplace_source}"
gh_stack_repo="github/gh-stack"
socratic_tutor_repo="janestreet/agent_skills"
failures=0

skip() {
  printf '[%s] skipped: %s\n' "$1" "$2"
}

fail() {
  printf '[%s] update failed: %s\n' "$1" "${2:-command returned a nonzero status}" >&2
  failures=$((failures + 1))
}

json_contains() {
  python3 -c '
import json, sys

key, expected = sys.argv[1:]

def contains(value):
    if isinstance(value, dict):
        return value.get(key) == expected or any(contains(item) for item in value.values())
    if isinstance(value, list):
        return any(contains(item) for item in value)
    return False

print("yes" if contains(json.load(sys.stdin)) else "no")
' "$1" "$2"
}

sync_codex() {
  command -v codex >/dev/null 2>&1 || { skip Codex 'CLI not installed'; return; }
  command -v python3 >/dev/null 2>&1 || { fail Codex 'python3 is required'; return; }

  local installed is_installed marketplaces has_marketplace
  installed="$(codex plugin list --json 2>/dev/null)" || { fail Codex; return; }
  is_installed="$(json_contains pluginId "$plugin_id" <<<"$installed")" || { fail Codex; return; }
  if [[ "$is_installed" == yes ]]; then
    printf '[Codex] updating %s\n' "$plugin_id"
    if codex plugin marketplace upgrade "$marketplace" && codex plugin add "$plugin_id"; then
      printf '[Codex] updated\n'
    else
      fail Codex
    fi
    return
  fi

  marketplaces="$(codex plugin marketplace list --json 2>/dev/null)" || { fail Codex; return; }
  has_marketplace="$(json_contains name "$marketplace" <<<"$marketplaces")" || { fail Codex; return; }
  if [[ "$has_marketplace" == yes ]]; then
    codex plugin marketplace upgrade "$marketplace" || { fail Codex; return; }
  else
    codex plugin marketplace add "$marketplace_source" || { fail Codex; return; }
  fi

  printf '[Codex] installing %s\n' "$plugin_id"
  if codex plugin add "$plugin_id"; then
    printf '[Codex] installed\n'
  else
    fail Codex
  fi
}

sync_copilot() {
  command -v copilot >/dev/null 2>&1 || { skip Copilot 'CLI not installed'; return; }

  local installed marketplaces
  installed="$(copilot plugin list 2>/dev/null)" || { fail Copilot; return; }
  if printf '%s\n' "$installed" | grep -Fq "$plugin_id"; then
    printf '[Copilot] updating %s\n' "$plugin_id"
    if copilot plugin update "$plugin_id"; then
      printf '[Copilot] updated\n'
    else
      fail Copilot
    fi
    return
  fi

  marketplaces="$(copilot plugin marketplace list 2>/dev/null)" || { fail Copilot; return; }
  if printf '%s\n' "$marketplaces" | grep -Fq "$marketplace"; then
    copilot plugin marketplace update "$marketplace" || { fail Copilot; return; }
  else
    copilot plugin marketplace add "$marketplace_source" || { fail Copilot; return; }
  fi

  printf '[Copilot] installing %s\n' "$plugin_id"
  if copilot plugin install "$plugin_id"; then
    printf '[Copilot] installed\n'
  else
    fail Copilot
  fi
}

sync_pi() {
  command -v pi >/dev/null 2>&1 || { skip Pi 'CLI not installed'; return; }

  local installed
  installed="$(pi list 2>/dev/null)" || { fail Pi; return; }
  if printf '%s\n' "$installed" | grep -Fq "$pi_package_source"; then
    printf '[Pi] updating %s\n' "$pi_package_source"
    if pi update "$pi_package_source"; then
      printf '[Pi] updated\n'
    else
      fail Pi
    fi
    return
  fi

  printf '[Pi] installing %s\n' "$pi_package_source"
  if pi install "$pi_package_source"; then
    printf '[Pi] installed\n'
  else
    fail Pi
  fi
}

sync_muse() {
  command -v muse >/dev/null 2>&1 || { skip Muse 'CLI not installed'; return; }

  local script_dir skills_dir skill_path skill_name skill_failures
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  skills_dir="${script_dir}/../plugins/tyler-romero-skills/skills"
  if [[ ! -d "$skills_dir" ]]; then
    fail Muse "skills directory not found: $skills_dir"
    return
  fi

  skill_failures=0
  for skill_path in "$skills_dir"/*/; do
    [[ -d "$skill_path" ]] || continue
    skill_name="$(basename "$skill_path")"
    printf '[Muse] syncing skill %s\n' "$skill_name"
    if output="$(muse skills install "$skill_path" --scope user --force 2>&1)"; then
      printf '[Muse] synced %s\n' "$skill_name"
    else
      printf '%s\n' "$output" >&2
      fail "Muse/$skill_name" "install failed for $skill_path"
      skill_failures=$((skill_failures + 1))
    fi
  done

  if ((skill_failures == 0)); then
    printf '[Muse] all skills synced\n'
  fi
}

has_shared_agents_host() {
  command -v codex >/dev/null 2>&1 \
    || command -v copilot >/dev/null 2>&1 \
    || command -v pi >/dev/null 2>&1 \
    || command -v muse >/dev/null 2>&1
}

install_upstream_skill() {
  local repo="$1" skill="$2"
  if ! has_shared_agents_host; then
    skip "$skill" 'no supported host CLI installed'
    return
  fi

  # Install directly into ~/.agents/skills/<skill>, which Codex, GitHub Copilot
  # CLI, Pi, and Muse all discover natively (avoids gh CLI versions where
  # --agent codex --scope user targets ~/.codex/skills instead).
  printf '[%s] installing maintained upstream skill into ~/.agents/skills\n' "$skill"
  mkdir -p "$HOME/.agents/skills"
  if gh skill install "$repo" "$skill" --dir "$HOME/.agents/skills" --force; then
    printf '[%s] synced\n' "$skill"
  else
    fail "$skill"
  fi
}

sync_gh_stack() {
  command -v gh >/dev/null 2>&1 || { skip gh-stack 'GitHub CLI not installed'; return; }

  if gh extension list 2>/dev/null | grep -Fq "$gh_stack_repo"; then
    printf '[gh-stack] updating GitHub CLI extension\n'
    gh extension upgrade gh-stack || { fail gh-stack; return; }
  else
    printf '[gh-stack] installing GitHub CLI extension\n'
    gh extension install "$gh_stack_repo" || { fail gh-stack; return; }
  fi

  install_upstream_skill "$gh_stack_repo" gh-stack
}

sync_socratic_tutor() {
  command -v gh >/dev/null 2>&1 || { skip socratic-tutor 'GitHub CLI not installed'; return; }
  install_upstream_skill "$socratic_tutor_repo" socratic-tutor
}

sync_rex() {
  command -v rex >/dev/null 2>&1 || { skip rex 'CLI not installed'; return; }

  # Rex supports claude, codex, opencode, and pi (no copilot hook target yet).
  # Codex and Pi write the shared ~/.agents/skills/rex skill, which Copilot CLI
  # and Muse also discover natively; --agent pi avoids touching ~/.claude.
  local args=()
  command -v codex >/dev/null 2>&1 && args+=(--agent codex)
  command -v pi >/dev/null 2>&1 && args+=(--agent pi)
  if ((${#args[@]} == 0)); then
    args+=(--agent pi)
  fi

  printf '[rex] installing maintained upstream skill and hooks\n'
  if rex skill setup --session-naming "${args[@]}"; then
    printf '[rex] synced\n'
  else
    fail rex
  fi
}

sync_codex
sync_copilot
sync_pi
sync_muse
sync_gh_stack
sync_socratic_tutor
sync_rex

if ((failures > 0)); then
  printf 'Finished with %d failed update(s).\n' "$failures" >&2
  exit 1
fi

printf 'All available platforms are synced.\n'
