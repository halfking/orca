# Git Commit Message 约定

## 目的

建立 **Orca Items ↔ Git 双向追溯**，让 commit message 携带 Item 编号，使 Git 历史可反向查到 Orca Items。

## 背景

Orca 的 Items 系统**过去**仅依据 worker status 判定任务完成度、不读取 Git 历史。2026-12-14 发生过真实误判：Worker 完成并推送了 550 行代码（commit 进入 main），但 Item 被标记为 Canceled，理由是"workers 未进行开发"。该代码在 main 上停留两周无人知晓。

正因如此，关单前有一条强制 Git 检查：现在由**服务端**在关单时自动做 Git 证据探针（`src/main/runtime/rpc/methods/bots-items-git-probe.ts`，读 `git log --all`）——命中强证据时直接拒绝关单（`src/main/runtime/rpc/methods/bots-items-close-guard.ts`，错误码 `item_has_open_work`）。`item-git-check` skill 保留为 bot 的**自查**路径（见 bots preamble），不再是关单的前置条件。

为防止此类误判，需要在 commit message 中显式标注 Item 编号。

## 约定格式

### 完整格式

```
<type>(<scope>): <描述> (Item #<编号>)

<可选的详细说明>
```

### 格式说明

- `<type>`: feat / fix / refactor / docs / test / chore / perf / ci
- `<scope>`: 影响的模块或领域
- `<描述>`: 简短描述（中文或英文）
- `(Item #<编号>)`: **必须**，Item 编号用 `Item #` 前缀（可写作 `Item #N` / `Item: #N` / `Item#N` / `Item:#N`，见「验证机制」）
- PR 号（如有）: 使用裸 `#数字` 格式，放在标题末尾

### 示例

#### ✅ 正例 1：仅 Item 引用

```
feat(hooks): add commit-msg Item reference check (Item #18)
```

#### ✅ 正例 2：Item + PR 号

```
feat(bots): require a Git check before closing an item (Item #15) (#66789)
```

#### ✅ 正例 3：中文描述 + Item

```
feat(hooks): 添加 commit-msg Item 引用检查 (Item #18)
```

#### ❌ 反例 1：缺失 Item 引用

```
feat(hooks): add commit-msg check
```

**问题**: 无法从 Git 历史追溯到 Item #18

#### ❌ 反例 2：Item 格式错误

```
feat(hooks): add commit-msg check #18
```

**问题**: `#18` 会被误认为 PR 号，不是 Item 引用

#### ❌ 反例 3：Item 格式错误（大小写）

```
feat(hooks): add commit-msg check (item #18)
```

**问题**: 小写 `item` 不符合约定，hook 会拦截

## 与现有约定的兼容性

### PR 号 vs Item 号

| 类型        | 格式                                                                 | 示例       | 说明                                   |
| ----------- | -------------------------------------------------------------------- | ---------- | -------------------------------------- |
| **PR 号**   | `#数字`                                                              | `#66789`   | GitHub Pull Request 编号，裸 `#` 格式  |
| **Item 号** | `Item #数字`（可写作 `Item #N` / `Item: #N` / `Item#N` / `Item:#N`） | `Item #18` | Orca Item 编号，**必须**带 `Item` 前缀 |

**关键区别**:

- PR 号使用裸 `#数字`，会被 GitHub 自动链接到 PR
- Item 号使用 `Item #数字`，明确标识为 Orca Item
- 两者可共存：`(Item #18) (#66789)`

### 现有仓库示例分析

现有 commit（仅 PR 号）：

```
chore: migrate remaining dev typecheck scripts from tsc to tsrs/bun (#66503)
```

新约定（Item + PR）：

```
chore: migrate remaining dev typecheck scripts from tsc to tsrs/bun (Item #42) (#66503)
```

## Item #15 真实案例

**场景**: Worker ctx_2337207acd15 完成了 API 开发，推送 commit 进入 main，但 Item #15 被标记为 Canceled。

**假设的原始 commit** (反例):

```
feat(api): implement user authentication endpoints

- Add login/logout/register endpoints
- Add JWT token generation
- Add password hashing
- 550 lines of code
```

**符合新约定的 commit** (正例):

```
feat(api): implement user authentication endpoints (Item #15)

- Add login/logout/register endpoints
- Add JWT token generation
- Add password hashing
- 550 lines of code
```

**效果**: 通过 `git log --all --grep='Item #15'` 可直接找到该 commit（Orca 的服务端探针用的是 `git log --all --since=... --pretty=format:%H%x09%s` 取回 subject 后再匹配标记 —— `--all` 不可省：worker 常在特性分支上提交，那些 commit 从当前 HEAD 不可达）；Item #15 的 Git 检查也能发现该代码已合并。

## 豁免场景

以下场景可通过 `SKIP_ITEM_REF_CHECK=1` 环境变量跳过检查：

1. **纯文档更新**: 不涉及 Item 的文档改动（如修正 typo）
2. **依赖升级**: 自动化的依赖版本升级
3. **本地调试 commit**: 本地实验性 commit（不会推送到远程）

以下两种 commit **自动放行**，无需设置任何环境变量：

4. **merge commit**: Git 自动生成的 merge commit
5. **revert commit**: Git revert 生成的 commit

豁免方式：

```bash
SKIP_ITEM_REF_CHECK=1 git commit -m "docs: fix typo"
```

## 验证机制

commit-msg hook 会进行以下检查：

1. **格式检查**: 检查是否包含 `Item #数字`、`Item: #数字`、`Item#数字` 或 `Item:#数字`
2. **Item 存在性检查** (可选): 调用 `orca bot item show <n>` 验证 Item 是否存在
   - 若 `orca` 命令不可用，跳过存在性检查并放行
   - 若 Item 不存在，警告但仍然放行（避免阻断合法 commit）
3. **开关检查**: 检查 `SKIP_ITEM_REF_CHECK` 环境变量
4. **自动放行**: merge commit 与 revert commit 直接放行，不做上述检查

## 实施路径

### 重要说明

**本仓库使用 husky v9**，Git 配置 `core.hooksPath = .husky/_`，因此 `.git/hooks/` 路径**完全无效**。

Hook 已通过 `.husky/commit-msg` 自动启用，新克隆仓库后无需手动安装。

### 验证 hook 是否生效

```bash
# 查看 Git hooks 配置
git config core.hooksPath
# 输出: .husky/_

# 验证 commit-msg hook 存在
ls -la .husky/commit-msg
# 输出: -rwxr-xr-x ... .husky/commit-msg

# 实际测试（应被阻断）
git commit --allow-empty -m "test: without item"
# 输出: ❌ commit-msg hook: 缺少 Item 引用
```

### 团队推广

1. 在团队文档中说明新约定，要求所有涉及 Item 的 commit 遵守
2. 新成员克隆仓库后，`pnpm install` 会自动运行 `husky` 初始化，hook 自动生效
3. 渐进式启用: 初期可设置 `SKIP_ITEM_REF_CHECK=1` 为默认，待团队适应后移除

## 相关文档

- Orca Items 系统: `orca bot item --help`
- Orca Bot 命令: `orca bot --help`
- Phase 2 实施: 提交 `317a00373e0`（commit-msg hook）与 `42c0493ecee`（关单前的 Git 检查）
- Phase 3 实施: 提交 `7ae92b42ebc`（服务端 Git 证据探针，命中强证据时拒绝关单）与 `5bebd696e33`（关单守卫识别 commit subject 里的 Item 标记）—— Phase 2 的「关单前的 Git 检查」指 skill 自查路径，Phase 3 起由服务端强制探针承担

## 更新记录

- 2026-12-16: 背景段与「关单前的 Git 检查」按 Phase 3 服务端强制探针订正
- 2026-12-15: 初始版本 (Item #18)
