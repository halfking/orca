#!/usr/bin/env bash
#
# commit-msg hook: 验证 commit message 中是否包含 Item 引用
#
# 用法:
#   本仓由 .husky/commit-msg 自动接线（husky v9，core.hooksPath=.husky/_），
#   新克隆后无需手动安装；手动执行本脚本：bash scripts/hooks/commit-msg-item-ref.sh <commit-msg 文件>
#
# 豁免:
#   SKIP_ITEM_REF_CHECK=1 git commit -m "docs: fix typo"
#   merge commit 与 revert commit 自动放行，无需设置环境变量
#

set -euo pipefail

# 读取 commit message 文件路径
COMMIT_MSG_FILE="$1"

# 读取 commit message
COMMIT_MSG=$(cat "$COMMIT_MSG_FILE")

# 检查豁免开关
if [[ "${SKIP_ITEM_REF_CHECK:-0}" == "1" ]]; then
  echo "[commit-msg] SKIP_ITEM_REF_CHECK=1, 跳过 Item 引用检查"
  exit 0
fi

# 自动放行 merge commit
if echo "$COMMIT_MSG" | grep -qE "^Merge (branch|pull request|remote-tracking branch)"; then
  echo "[commit-msg] Merge commit 自动放行"
  exit 0
fi

# 自动放行 revert commit
if echo "$COMMIT_MSG" | grep -qE "^Revert "; then
  echo "[commit-msg] Revert commit 自动放行"
  exit 0
fi

# 检查是否包含 Item 引用 (Item #数字, Item: #数字, Item#数字, Item:#数字)
# 注意：不匹配裸 #数字 (那是 PR 号)
if echo "$COMMIT_MSG" | grep -qE '\bItem\s*:?\s*#[0-9]+'; then
  echo "[commit-msg] ✓ 检测到 Item 引用"

  # 提取 Item 编号
  ITEM_NUMBER=$(echo "$COMMIT_MSG" | grep -oE '\bItem\s*:?\s*#[0-9]+' | head -1 | grep -oE '[0-9]+')

  # 尝试验证 Item 是否存在
  if command -v orca &> /dev/null; then
    echo "[commit-msg] 验证 Item #$ITEM_NUMBER 是否存在..."

    if orca bot item show "$ITEM_NUMBER" &> /dev/null; then
      echo "[commit-msg] ✓ Item #$ITEM_NUMBER 存在"
      exit 0
    else
      echo "[commit-msg] ⚠️  警告: Item #$ITEM_NUMBER 可能不存在"
      echo "[commit-msg] 仍然放行 commit，但请确认 Item 编号是否正确"
      exit 0
    fi
  else
    echo "[commit-msg] ⚠️  未找到 orca 命令，跳过 Item 存在性验证"
    exit 0
  fi
else
  # 未找到 Item 引用，阻断 commit
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "❌ commit-msg hook: 缺少 Item 引用"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""
  echo "Commit message 必须包含 Item 引用，格式为:"
  echo "  <type>(<scope>): <描述> (Item #<编号>)"
  echo ""
  echo "示例:"
  echo "  feat(hooks): add commit-msg check (Item #18)"
  echo "  fix(api): handle null response (Item #42)"
  echo ""
  echo "当前 commit message:"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "$COMMIT_MSG"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""
  echo "修复方式:"
  echo "  1. 使用 git commit --amend 修改 commit message"
  echo "  2. 添加 (Item #<编号>) 到标题末尾"
  echo ""
  echo "豁免场景 (纯文档/依赖升级/本地调试):"
  echo "  SKIP_ITEM_REF_CHECK=1 git commit -m \"docs: fix typo\""
  echo ""
  echo "详细约定: docs/git-commit-convention.md"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  exit 1
fi
