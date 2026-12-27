#!/usr/bin/env bash
# 同步指定目录下的全部 Git 仓库及其子模块：默认只允许快进，不修改未提交内容。
set -euo pipefail

ROOT_DIR="$(pwd)"
DRY_RUN=false
INCLUDE_DIRTY=false
INCLUDE_RETIRED=false
FETCH_ONLY=false
CLONE_URL=
CLONE_DIR=
SCAN_ONLY=false
REPOSITORIES=(
  codex-commit
  codex-pr
  codex-review
  codex-review-service
  codex-safe-core
)

usage() {
  printf '%s\n' '用法: sync-all-repos.sh [选项]

在 --root（默认：当前目录）克隆缺失的项目仓库，并同步已有项目仓库。
GitHub 主仓库和子模块统一通过 git@github.com 使用 SSH。
默认获取所有已配置远端，再快进到当前分支的上游，最后递归初始化并
更新子模块到父仓库记录的提交；不会 stash、reset 或创建合并提交。

选项:
  --root DIR        项目存放目录（默认：当前目录）
  --scan-only       递归同步已有 Git 仓库，不补齐项目清单
  --clone URL DIR   从 Git 链接克隆至 DIR，递归检出子模块；再次运行时同步该目录
  --dry-run         仅显示将执行的操作，不实际执行
  --fetch-only      只获取远端引用，不拉取当前分支
  --include-dirty   同步包含未提交改动的仓库（仍只允许 fast-forward）
  --include-retired 同时同步退役的 codex-debug 和 codex-diagnose
  -h, --help        显示本帮助

示例:
  ./sync-all-repos.sh
  ./sync-all-repos.sh --root "$HOME/workspace" --dry-run
  ./sync-all-repos.sh --fetch-only
  ./sync-all-repos.sh --clone "$REPO_URL" ./checkout'
}

git() {
  command git -c 'url.git@github.com:.insteadOf=https://github.com/' "$@"
}

run() {
  if "$DRY_RUN"; then
    printf '  [dry-run]'
    printf ' %q' "$@"
    printf '\n'
    return 0
  fi
  "$@"
}

while (($#)); do
  case "$1" in
    --root)
      (($# >= 2)) || { echo '--root 需要一个目录参数。' >&2; exit 2; }
      ROOT_DIR="$2"
      shift 2
      ;;
    --clone)
      (($# >= 3)) && [[ -n "$2" && -n "$3" && -z "$CLONE_URL" ]] || {
        echo '--clone 需要一个 Git 链接和目标目录，且只能指定一次。' >&2
        exit 2
      }
      CLONE_URL="$2"
      CLONE_DIR="$3"
      shift 3
      ;;
    --dry-run) DRY_RUN=true; shift ;;
    --scan-only) SCAN_ONLY=true; shift ;;
    --fetch-only) FETCH_ONLY=true; shift ;;
    --include-dirty) INCLUDE_DIRTY=true; shift ;;
    --include-retired) INCLUDE_RETIRED=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知选项: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if "$INCLUDE_RETIRED"; then
  REPOSITORIES+=(codex-debug codex-diagnose)
fi

if [[ -n "$CLONE_URL" ]]; then
  CLONE_URL="$(git ls-remote --get-url -- "$CLONE_URL")"
  if [[ ! -e "$CLONE_DIR/.git" ]]; then
    clone_options=()
    if ! "$FETCH_ONLY"; then
      clone_options+=(--recurse-submodules)
    fi
    run git clone "${clone_options[@]}" -- "$CLONE_URL" "$CLONE_DIR"
    exit 0
  fi
  if [[ "$(git -C "$CLONE_DIR" remote get-url origin)" != "$CLONE_URL" ]]; then
    echo '目标目录的 origin 与指定链接不一致。' >&2
    exit 2
  fi
  ROOT_DIR="$CLONE_DIR"
fi

ROOT_DIR="$(cd -- "$ROOT_DIR" && pwd -P)" || { echo "目录不可访问: $ROOT_DIR" >&2; exit 2; }

synced=0
skipped=0
failed=0
scan_roots=()
if "$SCAN_ONLY" || [[ -n "$CLONE_URL" ]]; then
  scan_roots+=("$ROOT_DIR")
else
  for name in "${REPOSITORIES[@]}"; do
    repo="$ROOT_DIR/$name"
    ssh_url="git@github.com:jiying2007/$name.git"
    if [[ -L "$repo" ]]; then
      printf '  失败：项目路径是符号链接，已跳过 %s\n' "$repo" >&2
      ((failed += 1))
      continue
    fi
    if [[ ! -e "$repo/.git" ]]; then
      if ! run git clone -- "$ssh_url" "$repo"; then
        ((failed += 1))
        continue
      fi
      if "$DRY_RUN"; then
        if ! "$FETCH_ONLY"; then
          run git -C "$repo" submodule update --init --recursive --checkout
        fi
        ((synced += 1))
        continue
      fi
    fi
    origin="$(git -C "$repo" config --get remote.origin.url || true)"
    case "${origin%.git}" in
      "git@github.com:jiying2007/$name"|"https://github.com/jiying2007/$name"|"ssh://git@github.com/jiying2007/$name")
        scan_roots+=("$repo")
        ;;
      *)
        printf '  失败：项目目录的 origin 与清单不符，已跳过 %s\n' "$repo" >&2
        ((failed += 1))
        ;;
    esac
  done
fi

mapfile -d '' -t repos < <(
  if (("${#scan_roots[@]}" == 0)) ||
    find "${scan_roots[@]}" -name .git \( -type d -o -type f \) -printf '%h\0' -prune | sort -z; then
    printf '\0'
  fi
)
if (("${#repos[@]}" == 0)) || [[ -n "${repos[-1]}" ]]; then
  echo "无法完整扫描目录：$ROOT_DIR" >&2
  exit 1
fi
unset 'repos[-1]'

echo "扫描根目录: $ROOT_DIR"

for repo in "${repos[@]}"; do
  echo
  echo "==> $repo"

  if ! git -C "$repo" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo '  跳过：Git 元数据无效。'
    ((skipped += 1))
    continue
  fi

  if ! run git -C "$repo" fetch --all --prune --no-recurse-submodules; then
    echo '  失败：无法获取远端引用。' >&2
    ((failed += 1))
    continue
  fi

  if "$FETCH_ONLY"; then
    if ! "$DRY_RUN"; then echo '  已获取远端引用。'; fi
    ((synced += 1))
    continue
  fi

  if [[ -n "$(git -C "$repo" rev-parse --show-superproject-working-tree)" ]]; then
    echo '  子模块检出版本由父仓库管理。'
    ((synced += 1))
    continue
  fi

  if ! worktree_status="$(git -C "$repo" status --porcelain --untracked-files=normal --ignore-submodules=all)"; then
    ((failed += 1))
    continue
  fi
  if ! "$INCLUDE_DIRTY" && [[ -n "$worktree_status" ]]; then
    echo '  跳过：存在未提交改动（使用 --include-dirty 可尝试同步）。'
    ((skipped += 1))
    continue
  fi

  if ! git -C "$repo" symbolic-ref -q HEAD >/dev/null; then
    echo '  跳过：当前为 detached HEAD，无可同步的本地分支。'
    ((skipped += 1))
    continue
  fi

  if ! target="$(git -C "$repo" rev-parse --verify '@{upstream}^{commit}' 2>/dev/null)"; then
    echo '  跳过：当前分支没有可用的上游分支。'
    ((skipped += 1))
    continue
  fi

  if ! head="$(git -C "$repo" rev-parse --verify HEAD)"; then
    ((failed += 1))
    continue
  fi
  if [[ "$head" != "$target" ]] && git -C "$repo" merge-base --is-ancestor "$target" "$head"; then
    echo '  跳过对齐：本地分支领先上游。'
    ((skipped += 1))
    continue
  fi
  if ! git -C "$repo" merge-base --is-ancestor "$head" "$target"; then
    echo '  失败：不能快进到当前可见的上游。' >&2
    ((failed += 1))
    continue
  fi

  if [[ -f "$repo/.gitmodules" ]] && ! SYNC_ROOT="$repo" SYNC_HEAD="$head" SYNC_TARGET="$target" \
    git -C "$repo" submodule foreach --quiet --recursive '
      changes=$(git status --porcelain --untracked-files=normal --ignore-submodules=all) &&
      test -z "$changes" &&
      current=$(git rev-parse HEAD) || exit 1
      if git symbolic-ref -q HEAD >/dev/null; then
        test "$current" = "$sha1" || exit 1
        ancestor=$displaypath
        while :; do
          before=$(git -C "$SYNC_ROOT" --literal-pathspecs ls-tree "$SYNC_HEAD" -- "$ancestor") || exit 1
          case "$before" in
            "160000 commit "*)
              after=$(git -C "$SYNC_ROOT" --literal-pathspecs ls-tree "$SYNC_TARGET" -- "$ancestor") || exit 1
              test "$before" = "$after" || exit 1
              break ;;
          esac
          case "$ancestor" in */*) ancestor=${ancestor%/*} ;; *) exit 1 ;; esac
        done
      elif test "$current" != "$sha1"; then
        refs=$(git for-each-ref --count=1 --contains "$current" refs/heads refs/remotes refs/tags) || exit 1
        test -n "$refs" || exit 1
      fi
    '; then
    echo '  失败：子模块存在本地改动或需要手动处理的检出提交。父仓尚未快进。' >&2
    ((failed += 1))
    continue
  fi

  if "$DRY_RUN"; then
    echo '  预演使用本地远端跟踪引用。实际执行将在 fetch 后重新检查。'
  fi
  if ! run git -C "$repo" -c submodule.recurse=false merge --ff-only "$target"; then
    echo '  失败：不能快进同步。' >&2
    ((failed += 1))
    continue
  fi

  if [[ -f "$repo/.gitmodules" ]] || git -C "$repo" cat-file -e "$target:.gitmodules" 2>/dev/null; then
    if ! run git -C "$repo" submodule sync --recursive; then
      echo '  失败：无法同步子模块 URL 配置。' >&2
      ((failed += 1))
      continue
    fi

    if ! run git -C "$repo" submodule update --init --recursive --checkout; then
      echo '  失败：无法将子模块更新到父仓库记录的提交。' >&2
      ((failed += 1))
      continue
    fi

    if ! "$DRY_RUN"; then
      echo '  已同步子模块。'
    fi
  fi

  if "$DRY_RUN" || [[ "$(git -C "$repo" rev-parse HEAD)" == "$target" ]]; then
    if ! "$DRY_RUN"; then
      echo '  已对齐上游。'
    fi
    ((synced += 1))
  else
    echo '  跳过对齐：本地分支领先上游。'
    ((skipped += 1))
  fi
done

echo
if "$DRY_RUN"; then
  echo "预演：计划处理 $synced 个，跳过 $skipped 个，失败 $failed 个。"
else
  echo "完成：已处理 $synced 个，跳过 $skipped 个，失败 $failed 个。"
fi
((failed == 0))
