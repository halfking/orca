#!/usr/bin/env bash
#
# 测试 commit-msg-item-ref.sh hook
#
# 用法: bash tests/commit-msg-item-ref.test.sh
#

set -euo pipefail

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
HOOK_SCRIPT="$REPO_ROOT/scripts/hooks/commit-msg-item-ref.sh"

PASSED=0
FAILED=0
TOTAL=0

# 测试辅助函数
run_test() {
  local test_name="$1"
  local commit_msg="$2"
  local expected_exit_code="$3"
  local skip_check="${4:-0}"

  TOTAL=$((TOTAL + 1))

  # 创建临时文件
  local temp_file=$(mktemp)
  echo "$commit_msg" > "$temp_file"

  # 运行 hook
  local actual_exit_code=0
  if [[ "$skip_check" == "1" ]]; then
    SKIP_ITEM_REF_CHECK=1 bash "$HOOK_SCRIPT" "$temp_file" > /dev/null 2>&1 || actual_exit_code=$?
  else
    bash "$HOOK_SCRIPT" "$temp_file" > /dev/null 2>&1 || actual_exit_code=$?
  fi

  # 清理
  rm -f "$temp_file"

  # 验证结果
  if [[ "$actual_exit_code" == "$expected_exit_code" ]]; then
    echo -e "${GREEN}✓${NC} $test_name"
    PASSED=$((PASSED + 1))
  else
    echo -e "${RED}✗${NC} $test_name"
    echo -e "  预期退出码: $expected_exit_code, 实际: $actual_exit_code"
    FAILED=$((FAILED + 1))
  fi
}

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "测试 commit-msg-item-ref.sh hook"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# 检查 hook 脚本是否存在
if [[ ! -f "$HOOK_SCRIPT" ]]; then
  echo -e "${RED}错误: 未找到 hook 脚本: $HOOK_SCRIPT${NC}"
  exit 1
fi

echo "Hook 脚本路径: $HOOK_SCRIPT"
echo ""

# 测试 1: 带合法 Item 引用（有空格）- 应该放行
run_test \
  "测试 1: 带合法 Item 引用（有空格）" \
  "feat(hooks): add commit-msg check (Item #18)" \
  0

# 测试 2: 带合法 Item 引用（无空格）- 应该放行
run_test \
  "测试 2: 带合法 Item 引用（无空格）" \
  "feat(hooks): add commit-msg check (Item#18)" \
  0

# 测试 3: 缺失 Item 引用 - 应该阻断
run_test \
  "测试 3: 缺失 Item 引用" \
  "feat(hooks): add commit-msg check" \
  1

# 测试 4: 仅有 PR 号（#123）- 应该阻断
run_test \
  "测试 4: 仅有 PR 号（#123）不是 Item 引用" \
  "feat(hooks): add commit-msg check (#66789)" \
  1

# 测试 5: Item + PR 号 - 应该放行
run_test \
  "测试 5: Item + PR 号" \
  "feat(hooks): add commit-msg check (Item #18) (#66789)" \
  0

# 测试 6: 小写 item（格式错误）- 应该阻断
run_test \
  "测试 6: 小写 item（格式错误）" \
  "feat(hooks): add commit-msg check (item #18)" \
  1

# 测试 7: SKIP_ITEM_REF_CHECK=1 豁免 - 应该放行
run_test \
  "测试 7: SKIP_ITEM_REF_CHECK=1 豁免" \
  "docs: fix typo" \
  0 \
  1

# 测试 8: Merge commit 自动放行
run_test \
  "测试 8: Merge commit 自动放行" \
  "Merge branch 'main' into feature" \
  0

# 测试 9: Revert commit 自动放行
run_test \
  "测试 9: Revert commit 自动放行" \
  "Revert \"feat: add feature\"" \
  0

# 测试 10: 中文描述 + Item 引用 - 应该放行
run_test \
  "测试 10: 中文描述 + Item 引用" \
  "feat(hooks): 添加 commit-msg 检查 (Item #18)" \
  0

# 测试 11: Item: #18 格式（冒号）- 应该放行
run_test \
  "测试 11: Item: #18 格式（冒号）" \
  "feat(hooks): add commit-msg check (Item: #18)" \
  0

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "接线层测试（验证 hook 被 git 真实调用）"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 测试 12: 接线层 - 验证 hook 在真实 git commit 中生效
TEMP_REPO=$(mktemp -d)
cd "$TEMP_REPO"
git init > /dev/null 2>&1
git config user.name "Test User"
git config user.email "test@example.com"

# 创建 hook 目录结构
mkdir -p hooks
cp "$HOOK_SCRIPT" hooks/commit-msg-item-ref.sh
cat > hooks/commit-msg <<'EOF'
#!/usr/bin/env sh
bash "$(dirname "$0")/commit-msg-item-ref.sh" "$1"
EOF
chmod +x hooks/commit-msg hooks/commit-msg-item-ref.sh

# 配置 core.hooksPath
git config core.hooksPath hooks

# 测试 12a: 无 Item 引用应被阻断
echo "test" > test.txt
git add test.txt
if git commit -m "test: without item" > /dev/null 2>&1; then
  echo -e "${RED}✗${NC} 测试 12a: 接线层 - 无 Item 引用应被阻断"
  FAILED=$((FAILED + 1))
else
  echo -e "${GREEN}✓${NC} 测试 12a: 接线层 - 无 Item 引用被正确阻断"
  PASSED=$((PASSED + 1))
fi
TOTAL=$((TOTAL + 1))

# 测试 12b: 有 Item 引用应放行
if git commit -m "test: with item (Item #18)" > /dev/null 2>&1; then
  echo -e "${GREEN}✓${NC} 测试 12b: 接线层 - 有 Item 引用被正确放行"
  PASSED=$((PASSED + 1))
else
  echo -e "${RED}✗${NC} 测试 12b: 接线层 - 有 Item 引用应被放行"
  FAILED=$((FAILED + 1))
fi
TOTAL=$((TOTAL + 1))

# 测试 12c: Item: #18 格式应放行
echo "test2" > test2.txt
git add test2.txt
if git commit -m "test: with colon format (Item: #18)" > /dev/null 2>&1; then
  echo -e "${GREEN}✓${NC} 测试 12c: 接线层 - Item: #18 格式被正确放行"
  PASSED=$((PASSED + 1))
else
  echo -e "${RED}✗${NC} 测试 12c: 接线层 - Item: #18 格式应被放行"
  FAILED=$((FAILED + 1))
fi
TOTAL=$((TOTAL + 1))

# 清理临时仓库
cd "$REPO_ROOT"
rm -rf "$TEMP_REPO"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "测试结果"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "总计: $TOTAL"
echo -e "${GREEN}通过: $PASSED${NC}"
if [[ $FAILED -gt 0 ]]; then
  echo -e "${RED}失败: $FAILED${NC}"
  exit 1
else
  echo -e "${GREEN}✓ 所有测试通过${NC}"
  exit 0
fi
