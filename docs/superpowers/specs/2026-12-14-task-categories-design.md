# 任务父子分类树（WBS 分类目录）与甘特图分类优先展示设计规格

- **日期**：2026-12-14
- **范围**：项目级多级任务分类树（最多 3 级）、后端安全增删改查与级联筛选、PC/移动端甘特图默认分类优先折叠展示、任务清单分组及 HTML 原型同步更新。

---

## 1. 数据模型与增量迁移（零丢数）

### 1.1 `task_categories` 表
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `UUID PK` | 主键 |
| `project_id` | `UUID FK -> projects(id) ON DELETE CASCADE` | 所属项目 |
| `parent_id` | `UUID NULL FK -> task_categories(id) ON DELETE SET NULL` | 父分类 ID（空表示一级分类） |
| `name` | `TEXT NOT NULL` | 分类名称（1~80 字符） |
| `color` | `TEXT NULL` | 可选色标（HEX，如 `#1a73e8`） |
| `sort_order` | `INT DEFAULT 0` | 同级排序权重 |
| `created_by_id` | `UUID FK -> users(id)` | 创建人 |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | 时间戳 |

- 索引：`idx_task_categories_proj_parent_sort (project_id, parent_id, sort_order)`。

### 1.2 `tasks` 表增量字段
- 新增可空列 `category_id UUID NULL FK -> task_categories(id) ON DELETE SET NULL`。
- 索引：`idx_tasks_proj_category (project_id, category_id)`。
- 历史任务默认 `category_id = NULL`，在分类视图中自动归入底部「未分类任务」，零数据损失。

---

## 2. 树结构约束与安全防入侵规则

1. **最大深度 3 级**：一级父分类（`depth = 1`）→ 二级子分类（`depth = 2`）→ 三级细分类（`depth = 3`）。创建或移动节点时计算「祖先深度 + 自身子树高度 ≤ 3」，超限返回 `400 Bad Request`。
2. **防循环引用**：修改 `parentId` 时禁止指向自身或自身任意子孙节点。
3. **防跨项目 IDOR 与归档锁**：
   - 创建/修改/删除分类强制验证 `parentId` 与 `catId` 均属于路由 `projectId`。
   - 项目状态为 `ARCHIVED` 时全量拒绝分类写操作（`403 Forbidden`）。
   - 任务创建/编辑的 `categoryId` 接入 `ProjectsService.assertProjectRefsBelong` 强校验同项目归属。
4. **安全删除语义**：删除分类时，将其直接子分类的 `parentId` 原子更新为被删分类的 `parentId`（上提一级，保证子树深度只减不增），关联任务的 `categoryId` 置空退回「未分类」，绝不级联删除任务。

---

## 3. 权限矩阵

| 操作 | 允许角色（非归档项目） |
| :--- | :--- |
| 查看分类树与按分类筛选 | 全员透明可见 |
| 新建 / 重命名 / 调整父子层级 / 改色标排序 | 系统管理员、`PM`、`PRODUCT`、`UI`、`FRONTEND`、`BACKEND` |
| 删除分类 | 系统管理员、`PM`、`PRODUCT` 或该分类创建人 |

---

## 4. API 契约

- `GET /api/projects/:id/categories`：返回项目扁平分类列表（按树先序或 `sortOrder` 排列，附 `depth`、`fullPath` 及递归聚合指标 `taskCount`、`directTaskCount`、`avgProgress`、`estimatedHours`、`actualHours`、`startDate`、`endDate`）。
- `POST /api/projects/:id/categories`：创建分类（`{ name, parentId?, color?, sortOrder? }`）。
- `PATCH /api/projects/:id/categories/:catId`：更新分类（`{ name?, parentId?, color?, sortOrder? }`）。
- `DELETE /api/projects/:id/categories/:catId`：安全删除（子分类上提、任务置空）。
- `GET /api/tasks?categoryId=<id|UNASSIGNED|ALL>`：选中父分类时后端自动收集该分类及所有子孙分类 ID 做 `IN` 筛选；`UNASSIGNED` 筛 `categoryId IS NULL`。
- `GET /api/projects/:id/export/csv`：新增「任务分类」列，输出完整路径（如 `访客系统 / 前端页面`）。

---

## 5. PC & 移动端甘特图与清单 UX

1. **PC 长周期甘特图（`LongSpanGantt`）**：
   - 分组栏新增 **「按任务分类」**；项目存在分类时默认自动选中「按任务分类」，无分类项目维持原默认（合同5阶段/里程碑）。
   - 提供 **三档一键层级控制**：`仅看一级分类` / `展开到分类层（默认）` / `展开全部任务`。
   - 分类汇总条优先突出显示分类名、递归聚合起止跨度（最早开始~最晚截止）、平均进度与总估/实工时；点击分类行可单独展开/收起其直属任务或子分类；任务折叠时自动隐藏两端未同时可见的依赖连线。
2. **移动端甘特图（`MobileDualGantt`）**：
   - 竖向路线图支持切换 **「按分类（有分类默认） / 按阶段·迭代」**，逐级折叠展示父分类卡片 → 子分类卡片 → 任务条目。
3. **任务清单、筛选与弹窗**：
   - 顶部工具栏增加树形缩进「分类筛选」下拉与「🗂 分类管理」弹窗（树形增删改 + 快捷 `+ 新建此分类任务`）。
   - 任务清单支持「按阶段 / 按分类树」切换；新建任务、提 Bug、详情抽屉均支持选择分类路径。
4. **原型同步**：同步更新 `prototypes/pc-prototype.html` 与 `prototypes/mobile-prototype.html`，完整演示父子分类树与分类优先甘特图效果。
