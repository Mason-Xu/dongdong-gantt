# 咚咚清单（任务清单 + 长周期项目甘特管理平台）系统设计规格说明书

- **日期**：2026-12-13
- **技术栈**：React + TypeScript + MUI (Google Material Design 3) + NestJS + Prisma + PostgreSQL 16 + Docker Compose
- **交互原型参考**：
  - PC 端原型：`prototypes/pc-prototype.html`
  - 移动端原型：`prototypes/mobile-prototype.html`

---

## 1. 产品目标与核心边界

构建一套支持 **PC 端 + 移动端响应式 Web** 的研发项目任务清单（轻量高效日常待办体验）与长周期项目甘特图协同平台，满足以下核心诉求：

1. **审核/邀请制账号体系**：首位初始化用户默认成为系统管理员；新用户可通过一次性/限时邀请码直接注册激活，或提交注册申请后由系统管理员审核通过方可登录。
2. **全员透明查看，按项目多角色并集编辑**：
   - 所有已审核通过的登录用户对全部项目、阶段、里程碑、任务清单、甘特图、工时统计、评论与变更日志拥有一致的只读查看权限（个人收集箱除外，收集箱仅创建者本人可见）。
   - 编辑权限按项目内分配的角色集合取**并集**。同一成员在同一项目可同时拥有多个角色（例如 `前端负责人` + `小组员`）。
3. **双项目生命周期 + 多次迭代（Iterations）双维管理**：
   - **合同视角（大阶段/里程碑）**：
     - **合同项目（`CONTRACT`）**：创建时自动初始化固定 5 大标准阶段——`项目前期准备`、`项目评审`、`项目开发中`、`项目中期验收`、`项目终验`。
     - **非合同项目（`NON_CONTRACT`）**：自定义维护「项目时间节点（里程碑）」与「任务时间节点」。
   - **研发交付视角（多次迭代 `project_iterations`）**：
     - 无论合同项目还是非合同项目，均可维护多次迭代（如 `第 1 次迭代 (V1.0)`、`第 2 次迭代 (V1.1)`、`第 3 次迭代 (V2.0)`，含起止日期、迭代目标、状态 `规划中 / 进行中 / 已完成`）。
     - **需求归属迭代**：不同迭代对应不同需求集合（未排期需求归入「待规划 Backlog」）；从需求拆解的任务自动继承所属迭代，也支持将跨期任务或遗留 Bug 调整至下一次迭代。
     - **全局迭代切换 & 甘特多维分组**：项目顶部提供「迭代筛选器（全部迭代 / 第 1 次迭代 / 第 2 次迭代…）」，切换后需求池、任务清单、甘特图、Bug 池与工时一览条（总计 / 我的 / 分工人员工时）实时联动；甘特图支持一键切换 **`按合同阶段分组` / `按迭代分组` / `按需求分组`**。
4. **需求驱动研发协作流（迭代 → 需求 → 多领域任务拆解 → 并行开发与联调）**：
   - **项目需求池（Requirements）**：`项目经理 (PM)` 或 `产品经理 (PRODUCT)` 可在项目内提出和维护业务需求（含需求描述/验收标准、原型外链、截图与 PRD 附件、优先级与状态流转）。
   - **任务关联需求**：各领域负责人（产品/UI/前端/后端）或 PM 在拆解执行任务时可关联到具体需求（也可直接从需求卡片一键「+ 拆解关联任务」）；日常技术重构或运维任务支持不绑定需求（`requirement_id` 可空）。
   - **双向透视与聚合**：需求卡片自动聚合名下所有关联任务的**整体完成进度、总预计工时与总实际耗时**；任务详情抽屉与清单/甘特图直接展示关联需求标签，点击即可对照查阅需求详情与验收标准，并支持按需求筛选任务。
   - 支持 **「后端接口评审 → 前后端同步并行开发（SS）→ 开发尾声重叠进入联调（FF/FS）」**，新增 **`联调（INTEGRATION）`** 协作领域，允许 `项目经理`、`前端负责人`、`后端负责人` 共同编辑与排期。
5. **长跨度甘特图（数月～一年以上）与多维工时统计**：
   - PC 端支持 `日 / 周 / 月 / 季 / 全览(Fit)` 5 级缩放、双层粘性时间表头、阶段折叠、窄条外部标签、点击定位、今日基准线、拖拽改期及 3 类语义依赖连线（`FS` 串行、`SS` 同步并行、`FF` 联调汇合）。
   - 移动端提供 **竖向路线图（长周期推荐）** 与 **横向甘特轴（支持月/季/全览及宽屏轴切换）** 双模式。
   - 项目头部常驻可折叠「工时一览条」：同时展示 **项目总用时**、**我在本项目的用时**、以及 **各分工人员 / 职能领域用时明细**（预计 vs 实际 vs 偏差）。
6. **评论支持直接粘贴图片与附件 + Docker 持久化可迁移**：
   - 评论框支持 `Ctrl+V` 直接粘贴截图、拖拽上传文件、图片灯箱放大预览与附件下载。
   - PostgreSQL 数据与上传附件均挂载宿主机持久化目录，结合 `Prisma Migrate` 版本化迁移与一键备份/恢复脚本，保障多次迭代升级零丢数。
7. **联调测试 Bug 提报与验证闭环（全员可提、验证防漏关）**：
   - 在 `tasks` 统一模型上支持 **`任务 (TASK)`** 与 **`缺陷 (BUG)`** 两种类型，项目工作区新增独立 **`Bug 缺陷`** 视图，同时 Bug 自动同步进入指派人的个人待办清单（「今天 / 我负责的」）并带红色 `BUG · P0~P3` 标识。
   - **全员均可极速提 Bug**：联调与验收期间，所有登录成员（含 PM、产品、UI、前后端、小组员）均可一键提交 Bug，**支持在描述区直接 `Ctrl+V` 粘贴报错截图/日志附件**，指定严重程度（`P0 致命 / P1 严重 / P2 一般 / P3 建议`）、归属领域、修复人及关联的需求或开发任务。
   - **待回归验证防误关闭环**：Bug 流转为 `待修复 (TODO) → 修复中 (IN_PROGRESS) → 待回归验证 (PENDING_VERIFY) → 已关闭 (DONE)`；普通修复人修完后提交为「待回归验证」，由 **Bug 提交人、项目经理、产品经理或对应领域负责人**验证关闭或一键「打回重开（记录 `reopenCount` 与变更日志）」。
   - **工时与历史留存**：修复 Bug 登记的实际耗时自动汇总入个人与项目总工时，关闭后的 Bug 永久留存为历史缺陷档案。
8. **全量历史数据永久留存与随时回溯查阅**：
   - 所有项目、需求与执行任务在完成（`DONE` / `COMPLETED`）或结项归档（`ARCHIVED`）后**永久保留完整历史数据**（含实际工时、甘特排期轨迹、评论流、粘贴图片/文件附件及 `task_audit_logs` 全量操作日志）。
   - 数据层采用软删除/归档保护（`archived_at` / `deleted_at`），严禁物理抹除历史业务记录；已归档项目自动进入**历史只读保护态**（防误改历史台账，仅 PM/管理员可解封）。
   - 前端提供专门的历史回溯入口：左侧导航内置「已结项/历史项目」折叠区，项目内「需求池」与「任务清单」均支持 **`进行中 / 已完成历史 / 全部`** 筛选、按关键词与时间跨度检索历史需求/任务，以及个人「历史完成档案」回查。

---

## 2. 角色与多角色并集权限矩阵

### 2.1 系统级标记（`users` 表）
- `isSystemAdmin`：系统管理员。可审核注册用户、启停账号、授予/回收 `canCreateProject` 资格、生成邀请码，并拥有所有项目的兜底管理权。
- `canCreateProject`：项目经理资格。可新建项目，创建后自动成为该项目的 `PM`（项目经理）。

### 2.2 项目级角色（`ProjectRole` 枚举数组，单人可多选，权限取并集）
6 种角色：`PM`（项目经理）、`PRODUCT`（产品经理）、`UI`（UI设计）、`BACKEND`（后端负责人）、`FRONTEND`（前端负责人）、`MEMBER`（小组员）。

| 操作项 | PM | PRODUCT | UI | BACKEND | FRONTEND | MEMBER |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 查看全部项目、阶段、里程碑、任务、甘特图、工时、日志 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 编辑项目信息、归档项目、增删项目成员及分配角色 | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| 编辑合同项目 5 大阶段起止时间 / 非合同项目里程碑节点 | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| 新建/编辑/关闭项目迭代（第 1 次 / 第 2 次迭代及起止时间） | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| 新建/编辑/删除项目需求（`Requirement`）、分配所属迭代及变更状态 | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| 从需求下拆解本领域任务 / 将本领域任务关联到某个需求 | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `产品 (PRODUCT)` 任务 | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `UI设计 (UI)` 任务 | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `后端 (BACKEND)` 任务 | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `前端 (FRONTEND)` 任务 | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `联调 (INTEGRATION)` 任务 | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ |
| 新建/编辑/删除/指派/排期/估时 `通用 (GENERAL)` 任务 | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| 更新**指派给自己**任务的状态、进度、实际耗时、子任务勾选 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 提交联调/测试 **Bug 缺陷**（不限领域，支持贴图/附件与关联需求） | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 回归验证关闭 / 打回重开 **Bug**（PM、产品、领域负责人或该 Bug 提交人） | ✅ | ✅ | 本领域/自提 | 本领域/自提 | 本领域/自提 | 仅自提 |
| 在任意项目任务下发表评论、粘贴截图与上传附件 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 管理个人收集箱（私密待办；有对应领域权限时可转入项目） | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

> **字段级写保护约束**：当用户仅因 `task.assigneeId === currentUser.id` 获得执行人编辑权（而无对应领域的负责人/PM 权限）时，后端仅允许其修改 `status`、`progress`、`actualHours` 及子任务完成态（且若为 `BUG` 类型，普通执行人不可直接流转到 `DONE`，最高只能提交到 `PENDING_VERIFY` 待回归验证）；若请求体试图修改 `title`、`domain`、`assigneeId`、`startDate`、`endDate`、`estimatedHours` 或依赖关系，后端直接返回 `403 Forbidden`。

---

## 3. 前端架构设计（Google Material Design 3）

### 3.1 目录与模块划分（`frontend/`）
- **核心技术**：React 18 + TypeScript + Vite + `@mui/material` v6（M3 定制主题）+ `@tanstack/react-query` + `react-router-dom` + `dayjs` + `html-to-image`（甘特图导出 PNG）。
- **设计 Token**：
  - Primary `#1A73E8`，Primary Container `#D3E3FD`，Secondary Container `#C2E7FF`，Surface `#F8FAFD`，Error `#B3261E`，Success `#137333`。
  - 6 大任务领域采用独立柔和 Tonal Chip 配色（产品紫、UI 粉、前端蓝、后端绿、联调橙、通用灰）。
  - 所有日期、工时、百分比、偏差统一启用 `font-variant-numeric: tabular-nums`。
- **响应式断点**：
  - **PC 端（`>= 1024px`）**：左侧可折叠 Navigation Drawer（248px）+ 中间主工作区（**需求池** / 任务清单 / 项目甘特图 / **Bug 缺陷** / 工时统计 / 成员设置）+ 右侧任务/Bug/需求详情抽屉（380px）。
  - **平板/移动端（`< 1024px`）**：顶部精简 AppBar + 底部 4 入口 M3 Navigation Bar（`今日` / `项目`（内含需求池、阶段任务与 Bug 缺陷切换） / `甘特` / `我的`）+ 右下角角色感知 FAB（支持快速新建任务或提 Bug）+ M3 Modal Bottom Sheet 抽屉。
- **核心前端单元**：
  - `useProjectPermissions(project)`：统一输出当前用户在目标项目的细粒度能力布尔值（含 `canManageRequirements`、`canManageIterations`），驱动表单只读态与权限提示 Tooltip。
  - `IterationSelector`：项目顶部全局迭代切换器（`全部迭代` / `第 1 次迭代 · 已完成` / `第 2 次迭代 · 进行中`…），一键聚焦某一迭代的需求、任务、甘特排期、Bug 与该迭代工时明细；支持 PM/产品经理新建或完结迭代。
  - `RequirementsBoard`：项目需求池列表/卡片视图，支持按迭代分组（含「待规划 Backlog」），展示每个需求的提出人、所属迭代、状态、验收标准/附件、自动聚合的关联任务完成度与需求总工时，支持一键「+ 拆解关联任务」、切换查看「进行中 / 已上线历史需求 / 全部」与关键词历史搜索。
  - `HistoryArchiveExplorer`：支持随时回查已结项归档项目、历史已完成迭代（如第 1 次迭代完整复盘）、底部可折叠「已完成历史任务区」（展示完成日期与最终工时偏差）、全文检索历史需求与任务，以及在个人中心查看个人历史参与任务与累计工时台账。
  - `HoursSummaryStrip`：展示当前范围（整个项目或选定迭代）的总用时、我在本项目的用时、按分工人员/按职能领域工时胶囊，支持一键折叠与点击联动筛选。
  - `LongSpanGantt`（PC，支持 `按阶段 / 按迭代 / 按需求` 分组切换与 5 档缩放）与 `MobileDualGantt`（移动端竖向路线图 + 横向宽屏甘特轴）。
  - `RichCommentComposer`：监听 `onPaste` 剪贴板图片/文件、`onDrop` 拖拽文件及文件选择器，先调 `/api/uploads` 获取附件 ID，再随评论提交。

---

## 4. 后端架构设计（NestJS 模块化）

### 4.1 模块边界（`backend/src/`）
1. **`PrismaModule`**：全局数据库连接池管理与优雅关闭。
2. **`AuthModule`**：
   - `POST /api/auth/register`：首个注册用户（当 `users` 表为空时）自动设为 `APPROVED` + `isSystemAdmin: true` + `canCreateProject: true`；其余用户若携带有效邀请码则直接 `APPROVED`，否则为 `PENDING` 待审核状态。
   - `POST /api/auth/login`：校验密码并检查 `status === 'APPROVED'`（`PENDING` 提示“账号正在等待管理员审核”，`DISABLED` 提示“账号已停用”），签发 JWT。
   - `GET /api/auth/me`、`PATCH /api/auth/profile`、`PATCH /api/auth/password`。
3. **`AdminModule`**（需 `SystemAdminGuard`）：
   - `GET /api/admin/users`：查询全部用户与待审核列表。
   - `PATCH /api/admin/users/:id`：审批通过、停用/启用账号、开关 `canCreateProject`。
   - `GET /api/admin/invites`、`POST /api/admin/invites`：生成一次性或指定次数/有效期的注册邀请码。
4. **`PermissionModule`（纯逻辑核心服务 `PermissionService`）**：
   - 集中实现第 2 节多角色并集鉴权与字段级修改白名单校验，无控制器耦合，便于独立高覆盖率单元测试。
5. **`ProjectsModule`**：
   - `GET /api/projects`、`GET /api/projects/:id`：全员可读，支持 `includeArchived=true` 查看全部历史结项与归档项目；当项目处于 `ARCHIVED` 状态时，除 `PM` 解封操作外所有写接口自动锁定只读保护，确保历史台账不被篡改。
   - `POST /api/projects`：校验 `canCreateProject || isSystemAdmin`；事务内创建项目、写入创建者为 `['PM']`，若是 `CONTRACT` 类型则自动插入 5 个标准阶段。
   - `PATCH /api/projects/:id`、`PUT /api/projects/:id/members`：仅该项目 `PM` 或系统管理员可操作。
   - `PATCH /api/projects/:id/phases/:phaseId`：编辑合同项目 5 阶段起止日期与状态（仅 `PM`）。
   - `POST / PATCH / DELETE /api/projects/:id/milestones/...`：管理非合同项目时间节点（仅 `PM`）。
   - `GET / POST / PATCH / DELETE /api/projects/:id/iterations/...`：管理项目多次迭代（如第 1 次、第 2 次迭代的起止时间、目标与状态，允许 `PM` 或 `PRODUCT` 操作；查询全员可读并返回各迭代的需求数、任务进度与总工时）。
   - `GET /api/projects/:id/hours-summary`：支持可选 `iterationId` 参数，实时聚合整个项目或指定迭代的总工时、当前登录用户工时、各分工成员工时、各领域工时与各阶段/各迭代工时。
   - `GET /api/projects/:id/export/csv`：支持按全项目或指定迭代导出带 UTF-8 BOM 的 Excel 兼容 CSV 报表。
6. **`RequirementsModule`（项目需求管理）**：
   - `GET /api/projects/:id/requirements`：全员可读，支持按 `iterationId`（含 `unassigned` 待规划池）和状态筛选，返回需求列表及每个需求自动聚合的关联任务数量、平均进度、总预计工时与总实际工时。
   - `GET /api/requirements/:reqId`：查询单个需求详情、所属迭代、附件及关联的全部执行任务列表。
   - `POST /api/projects/:id/requirements`、`PATCH /api/requirements/:reqId`、`DELETE /api/requirements/:reqId`：通过 `PermissionService.canManageRequirements` 校验，仅允许本项目的 `PM`、`PRODUCT`（产品经理）或系统管理员操作；支持绑定/调整 `iterationId`；`DELETE` 采用软删除（记录 `deleted_at`），已完成需求记录 `completed_at` 永久保留历史关联与台账。
7. **`TasksModule`（统一支撑研发任务与联调测试 Bug）**：
   - `GET /api/tasks`：支持视图查询（`scope=inbox|today|next7days|my|history|project`）及按**迭代（`iterationId`）**、**任务类型（`kind=TASK|BUG`）**、严重程度（`severity`）、**关联需求（`requirementId`）**、领域、负责人、状态（含 `PENDING_VERIFY` 待回归验证与 `DONE` 已完成历史）、关键词全文检索与完成日期区间筛选；严格保证 `inbox` 任务仅返回 `creatorId === user.id` 且仅过滤 `deleted_at IS NULL`。
   - `POST /api/tasks`、`PATCH /api/tasks/:id`、`DELETE /api/tasks/:id`：
     - 创建任务时若关联了 `requirementId` 且未显式指定 `iterationId`，自动继承该需求的 `iterationId`（也允许显式指定其他迭代以支持跨迭代任务或 Bug 顺延修复）；
     - 当 `kind === 'BUG'` 时，允许任意已审核登录成员提交（支持携带贴图附件 ID、`severity`、`requirementId`、`relatedTaskId` 与指派修复人）；
     - 校验领域与字段级权限；当 Bug 由 `PENDING_VERIFY` 打回 `IN_PROGRESS` 时自动递增 `reopenCount`；
     - `DELETE` 采用软删除（记录 `deleted_at`），已完成任务与已关闭 Bug 永久保留 `completed_at` 与历史数据；每次关键字段变更在同一数据库事务内自动写入 `task_audit_logs`。
   - `POST / PATCH / DELETE /api/tasks/:id/subtasks/...`：子任务增删改与勾选。
   - `PUT /api/tasks/:id/dependencies`：更新任务前置依赖列表（支持 `FS` / `SS` / `FF` / `SF` 与 `lagDays`），内置有向无环图（DFS）防循环依赖检测。
8. **`CommentsModule` & `UploadsModule`**：
   - `POST /api/uploads`：使用 Multer 存储到持久化目录 `/app/uploads/YYYY-MM/`，生成 UUID 文件名，限制单文件 `<= 20MB` 且校验安全扩展名白名单，写入 `attachments` 表返回附件元数据。
   - `GET /api/tasks/:id/comments`、`POST /api/tasks/:id/comments`：全员可发表图文/附件评论。

### 4.2 错误处理与安全规范
- 全局 `ValidationPipe`（`whitelist: true`, `transform: true`）校验所有 DTO。
- 密码统一使用 `bcrypt`（cost 10）哈希存储，返回用户信息时一律剔除 `passwordHash`。
- 上传文件禁止可执行脚本类型（`.exe`, `.sh`, `.bat`, `.php`, `.jsp`, `.html`），非图片附件下载响应头强制携带 `Content-Disposition: attachment` 防止存储型 XSS。

---

## 5. PostgreSQL 数据库设计（Prisma Schema 模型）

```mermaid
erDiagram
    USERS ||--o{ PROJECT_MEMBERS : joins
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ PROJECT_PHASES : has_5_phases
    PROJECTS ||--o{ PROJECT_MILESTONES : has_milestones
    PROJECTS ||--o{ PROJECT_ITERATIONS : has_iterations
    PROJECT_ITERATIONS ||--o{ REQUIREMENTS : scopes
    PROJECT_ITERATIONS ||--o{ TASKS : schedules
    PROJECTS ||--o{ REQUIREMENTS : proposes
    REQUIREMENTS ||--o{ TASKS : decomposes_into
    REQUIREMENTS ||--o{ ATTACHMENTS : attaches_prd
    PROJECTS ||--o{ TASKS : contains
    USERS ||--o{ TASKS : assigned_to
    TASKS ||--o{ SUBTASKS : splits_into
    TASKS ||--o{ TASK_DEPENDENCIES : depends_on
    TASKS ||--o{ TASK_COMMENTS : discussed_in
    TASK_COMMENTS ||--o{ ATTACHMENTS : includes
    TASKS ||--o{ TASK_AUDIT_LOGS : audited_by
```

### 5.1 枚举定义
- `UserStatus`：`PENDING` | `APPROVED` | `DISABLED`
- `ProjectType`：`CONTRACT` | `NON_CONTRACT`
- `ProjectStatus`：`PLANNING` | `ACTIVE` | `PAUSED` | `COMPLETED` | `ARCHIVED`
- `ProjectRole`：`PM` | `PRODUCT` | `UI` | `BACKEND` | `FRONTEND` | `MEMBER`
- `PhaseStatus`：`NOT_STARTED` | `IN_PROGRESS` | `COMPLETED`
- `IterationStatus`：`PLANNING` | `ACTIVE` | `COMPLETED`
- `RequirementStatus`：`DRAFT` | `APPROVED` | `IN_DEV` | `ACCEPTANCE` | `DONE` | `REJECTED`
- `TaskDomain`：`PRODUCT` | `UI` | `FRONTEND` | `BACKEND` | `INTEGRATION` | `GENERAL`
- `TaskKind`：`TASK` | `BUG`
- `BugSeverity`：`P0` | `P1` | `P2` | `P3`
- `TaskPriority`：`NONE` | `LOW` | `MEDIUM` | `HIGH`
- `TaskStatus`：`TODO` | `IN_PROGRESS` | `PENDING_VERIFY` | `DONE` | `BLOCKED`
- `DependencyType`：`FS` | `SS` | `FF` | `SF`

### 5.2 核心数据表清单
1. **`users`**：`id (UUID PK)`, `email (Unique)`, `username (Unique)`, `password_hash`, `display_name`, `avatar_url`, `status (UserStatus)`, `is_system_admin (Boolean)`, `can_create_project (Boolean)`, `created_at`, `updated_at`。
2. **`invite_codes`**：`id (UUID PK)`, `code (Unique)`, `max_uses (Int)`, `used_count (Int)`, `expires_at (Timestamp?)`, `created_by_id (FK users)`, `created_at`。
3. **`projects`**：`id (UUID PK)`, `name`, `description`, `type (ProjectType)`, `status (ProjectStatus)`, `start_date (Date)`, `end_date (Date)`, `archived_at (Timestamp?)`, `created_by_id (FK users)`, `created_at`, `updated_at`。
4. **`project_members`**：`id (UUID PK)`, `project_id (FK projects, Cascade)`, `user_id (FK users, Cascade)`, `roles (ProjectRole[])`（PostgreSQL 原生枚举数组）, `joined_at`；唯一索引 `(project_id, user_id)`。
5. **`project_phases`**（合同项目 5 阶段）：`id (UUID PK)`, `project_id (FK projects, Cascade)`, `step_order (Int 1..5)`, `name`, `start_date (Date)`, `end_date (Date)`, `status (PhaseStatus)`, `remark`；唯一索引 `(project_id, step_order)`。
6. **`project_milestones`**（非合同项目时间节点）：`id (UUID PK)`, `project_id (FK projects, Cascade)`, `name`, `target_date (Date)`, `status (PhaseStatus)`, `sort_order (Int)`, `remark`。
7. **`project_iterations`**（项目多次迭代表，合同/非合同项目通用）：`id (UUID PK)`, `project_id (FK projects, Cascade)`, `seq_no (Int 迭代序号如 1, 2, 3)`, `name (如 第1次迭代 V1.0)`, `goal (迭代目标说明?)`, `start_date (Date)`, `end_date (Date)`, `status (IterationStatus default 'PLANNING')`, `completed_at (Timestamp?)`, `created_by_id (FK users)`, `created_at`, `updated_at`；唯一索引 `(project_id, seq_no)`。
8. **`requirements`**（项目业务需求表）：`id (UUID PK)`, `project_id (FK projects, Cascade)`, `iteration_id (FK project_iterations?, onDelete: SetNull, 所属迭代；空表示待规划 Backlog)`, `code (项目内可读编号如 REQ-01)`, `title`, `description (Markdown 需求说明与验收标准)`, `external_url (原型/文档链接?)`, `priority (TaskPriority)`, `status (RequirementStatus)`, `phase_id (FK project_phases?)`, `milestone_id (FK project_milestones?)`, `target_date (Date?)`, `completed_at (Timestamp?)`, `deleted_at (Timestamp?)`, `creator_id (FK users)`, `created_at`, `updated_at`；索引 `(project_id, iteration_id, status)`。
9. **`tasks`（研发任务 + 联调测试 Bug 统一表）**：`id (UUID PK)`, `project_id (FK projects?, null 表示个人收集箱)`, `iteration_id (FK project_iterations?, onDelete: SetNull, 所属迭代)`, `kind (TaskKind default 'TASK')`, `severity (BugSeverity?, 仅 BUG 使用)`, `reopen_count (Int default 0)`, `requirement_id (FK requirements?, onDelete: SetNull, 关联业务需求)`, `related_task_id (FK tasks?, onDelete: SetNull, Bug 关联的研发任务)`, `phase_id (FK project_phases?)`, `milestone_id (FK project_milestones?)`, `title`, `description`, `domain (TaskDomain)`, `priority (TaskPriority)`, `status (TaskStatus)`, `progress (Int 0..100)`, `start_date (Date?)`, `end_date (Date?)`, `estimated_hours (Decimal(8,1) default 0)`, `actual_hours (Decimal(8,1) default 0)`, `assignee_id (FK users?)`, `creator_id (FK users, Bug 场景下即报告人)`, `sort_order (Int)`, `completed_at (Timestamp?)`, `deleted_at (Timestamp?)`, `created_at`, `updated_at`；索引 `(project_id, iteration_id, kind, status)`、`(project_id, phase_id)`、`(project_id, requirement_id)`、`assignee_id`、`end_date`、`completed_at`。
10. **`subtasks`**：`id (UUID PK)`, `task_id (FK tasks, Cascade)`, `title`, `is_done (Boolean)`, `sort_order (Int)`。
11. **`task_dependencies`**：`id (UUID PK)`, `predecessor_id (FK tasks, Cascade)`, `successor_id (FK tasks, Cascade)`, `type (DependencyType default 'FS')`, `lag_days (Int default 0)`；唯一索引 `(predecessor_id, successor_id)`。
12. **`task_comments`**：`id (UUID PK)`, `task_id (FK tasks, Cascade)`, `author_id (FK users)`, `content (Text)`, `created_at`。
13. **`attachments`**：`id (UUID PK)`, `requirement_id (FK requirements?, Cascade)`, `comment_id (FK task_comments?, Cascade)`, `task_id (FK tasks?, Cascade)`, `uploader_id (FK users)`, `original_name`, `stored_path`, `mime_type`, `size_bytes (Int)`, `is_image (Boolean)`, `created_at`。
14. **`task_audit_logs`**：`id (UUID PK)`, `task_id (FK tasks, Cascade)`, `actor_id (FK users)`, `action`, `changes (JsonB)`, `summary`, `created_at`；索引 `(task_id, created_at DESC)`。

---

## 6. Docker 一键部署、数据持久化与多轮迭代迁移方案

### 6.1 容器编排拓扑（`docker-compose.yml`）
- **`db`（`postgres:16-alpine`）**：
  - 宿主机持久化目录：`./data/postgres:/var/lib/postgresql/data`
  - 配置 `pg_isready` 健康检查，确保数据库就绪后再启动后端。
- **`backend`（`node:22-alpine` 多阶段构建）**：
  - 宿主机持久化目录：`./data/uploads:/app/uploads`
  - 启动入口脚本 `docker-entrypoint.sh` 自动依次执行：
    1. `npx prisma migrate deploy`（在 PostgreSQL DDL 事务保护下自动应用所有新增版本迁移脚本，已有数据完好无损）；
    2. 按需初始化种子检查（仅在空库首次启动时可选创建演示/初始数据，绝不覆盖生产数据）；
    3. `node dist/main.js` 启动 API 服务。
- **`frontend`（`nginx:alpine` 多阶段构建）**：
  - 托管 React 静态产物，反向代理 `/api/*` 与 `/uploads/*` 至 `backend:3000`（设置 `client_max_body_size 25m` 支持大图/附件上传），对外暴露单一访问端口（默认 `8080`）。

### 6.2 多次迭代升级与跨机器数据迁移流程
提供跨平台运维脚本（Windows PowerShell `scripts/*.ps1` 与 Linux/macOS `scripts/*.sh`）：
1. **一键备份（`backup.ps1` / `backup.sh`）**：调用容器内 `pg_dump -Fc` 导出压缩数据库快照，并将 `./data/uploads` 打包至 `./backups/YYYYMMDD-HHMMSS/`。
2. **一键恢复/迁移新服务器（`restore.ps1` / `restore.sh`）**：在新服务器解压 `./backups/` 下的附件目录并执行 `pg_restore`，完整还原账号、项目、工时、甘特排期与历史评论图片。
3. **无损迭代升级（`upgrade.ps1` / `upgrade.sh`）**：拉取新代码后自动先执行一次备份，随后执行 `docker compose up -d --build`，由 `prisma migrate deploy` 自动完成增量表结构演进。

---

## 7. 测试与验收策略

1. **后端单元测试**：针对 `PermissionService`（覆盖 6 种角色单选/多角色并集、PM+产品经理需求管理权限、联调领域双端共管、全员提 Bug 与验证防误关规则、执行人字段级越权拦截）及甘特依赖防循环（DAG 环检测）编写完整单元测试。
2. **后端接口集成验证**：验证首个管理员注册、普通用户待审核拦截、管理员审核通过登录、合同项目自动生成 5 阶段、需求池 CRUD 与任务关联需求（含需求维度进度与总工时自动聚合）、联调 Bug 提报→待回归验证→打回/关闭闭环、项目工时聚合计算（项目总计 / 我的工时 / 各人员与各领域工时）、评论图片/附件上传与变更日志落库。
3. **前端与 Docker 端到端构建验证**：验证 TypeScript 类型检查、Vite 生产构建、`docker compose up -d --build` 容器健康启动及重启容器后的数据持久化保留。
