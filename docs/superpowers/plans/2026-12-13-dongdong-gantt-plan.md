# 咚咚清单（任务清单 + 长周期项目甘特管理平台）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一套支持 PC + 移动端响应式（Google Material Design 3 规范）、具备审核/邀请制登录、项目内 6 角色并集权限、多次迭代与需求池关联、半年～一年以上长跨度甘特图（含串行/并行/联调连线）、联调 Bug 验证闭环、个人/分工人员工时透视、评论粘贴截图/附件、历史数据永久留存以及 Docker 一键持久化部署与可迁移升级的全栈 Web 系统。

**Architecture:** 采用前后端分离单仓库（Monorepo）架构：`backend/` 基于 NestJS + Prisma + PostgreSQL 16 实现 RESTful API、多角色并集字段级 RBAC 权限引擎、DAG 防环依赖校验与本地持久化附件存储；`frontend/` 基于 React 18 + TypeScript + Vite + MUI v6（定制 Google M3 Token）实现 PC 三栏任务清单工作台与移动端底部导航 + Bottom Sheet 双端自适应界面；根目录通过 `docker-compose.yml` 与 `scripts/` 提供一键部署、`prisma migrate deploy` 自动无损迁移及 `pg_dump` + 附件打包备份/恢复能力。

**Tech Stack:** TypeScript 5, React 18, Vite 5, Material UI (MUI v6 M3 Theme), Day.js, html-to-image, NestJS 10, Prisma 5, PostgreSQL 16, JWT + bcrypt, Multer, Jest, Docker & Docker Compose, Nginx.

---

## File Structure Map

### Backend (`backend/`)
- `backend/package.json` — NestJS, Prisma, JWT, bcrypt, class-validator, Multer, Jest 依赖与脚本
- `backend/tsconfig.json` & `backend/tsconfig.build.json` & `backend/nest-cli.json` — TypeScript 编译与 Nest CLI 配置
- `backend/prisma/schema.prisma` — PostgreSQL 14 张核心表与全部枚举模型
- `backend/prisma/migrations/20261213000000_init/migration.sql` — 初始全量 PostgreSQL DDL 迁移脚本（确保 `prisma migrate deploy` 开箱即用）
- `backend/prisma/migrations/migration_lock.toml` — Prisma PostgreSQL 迁移锁文件
- `backend/src/main.ts` — 全局 ValidationPipe、CORS、`/api` 前缀与 `/uploads` 静态安全下载配置
- `backend/src/app.module.ts` — 根模块装配
- `backend/src/prisma/prisma.module.ts` & `backend/src/prisma/prisma.service.ts` — Prisma 连接生命周期管理
- `backend/src/common/permissions/permission.service.ts` — 6 角色并集权限引擎、联调双端共管、全员提 Bug / 验证防误关、执行人字段级写保护
- `backend/src/common/permissions/permission.service.spec.ts` — 权限引擎全覆盖单元测试
- `backend/src/common/dag/dag.util.ts` & `backend/src/common/dag/dag.util.spec.ts` — 甘特任务依赖有向无环图（DFS）防环检测与单元测试
- `backend/src/auth/*` — JWT 策略、登录/审核制注册/邀请码核销/首个管理员自动激活/个人资料接口
- `backend/src/admin/*` — 系统管理员守卫、用户审批/启停/PM资格授权、邀请码管理接口
- `backend/src/projects/*` — 项目 CRUD（合同项目自动生成 5 阶段、归档项目只读保护）、成员多角色管理、阶段与里程碑维护、多次迭代（`iterations`）CRUD、项目/个人/分工人员/领域工时聚合与 CSV 报表导出
- `backend/src/requirements/*` — 项目需求池 CRUD（PM + 产品经理管理，软删除与历史保留，自动聚合名下任务进度与工时）
- `backend/src/tasks/*` — 研发任务与联调 Bug 统一 CRUD、智能视图查询（收集箱/今日/7天/我的/历史）、Bug 待回归验证与打回重开计数、子任务、FS/SS/FF/SF 依赖设置、事务级 `task_audit_logs` 变更日志记录
- `backend/src/uploads/*` & `backend/src/comments/*` — 20MB 白名单文件/粘贴截图持久化上传、安全下载响应头、图文混排评论接口
- `backend/src/seed/seed.service.ts` — 空库首次启动可选演示种子（默认仅在 `SEED_DEMO=true` 且空库时注入一套包含 11 个月跨度、2 次迭代、需求池、并行联调任务与 Bug 的完整体验数据）

### Frontend (`frontend/`)
- `frontend/package.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/index.html`
- `frontend/src/theme/m3Theme.ts` — Google Material Design 3 色彩、圆角、阴影与等宽数字排版主题
- `frontend/src/types/models.ts` — 前后端对齐的全量 TypeScript 业务模型与枚举定义
- `frontend/src/api/client.ts` — 带 JWT 注入与 401 处理的统一 API 请求封装
- `frontend/src/context/AuthContext.tsx` — 登录态、当前用户信息与角色刷新上下文
- `frontend/src/hooks/useProjectPermissions.ts` — 前端多角色并集与归档只读权限计算 Hook
- `frontend/src/pages/AuthPage.tsx` — 登录 / 邀请或审核制注册 / 待审核提示页
- `frontend/src/components/layout/AppShell.tsx` — PC 三栏清单 Drawer + 移动端底部 4 Tab Navigation Bar 自适应布局与历史归档项目折叠导航
- `frontend/src/components/project/IterationSelector.tsx` — 全局迭代切换器与新建/编辑迭代弹窗
- `frontend/src/components/project/HoursSummaryStrip.tsx` — 项目总用时 + 我在本项目的用时 + 各分工人员/职能领域工时一览条（支持折叠与点击筛选）
- `frontend/src/components/project/RequirementsBoard.tsx` — 项目需求池（按迭代分组、聚合进度/工时、一键拆解关联任务、历史已完成需求检索）
- `frontend/src/components/project/TaskListBoard.tsx` — 轻量任务清单（合同 5 阶段编辑 / 非合同里程碑 + 底部已完成历史折叠区）
- `frontend/src/components/gantt/LongSpanGantt.tsx` — PC 长跨度甘特图（`日/周/月/季/全览`、`按阶段/按迭代/按需求` 分组、双层粘性表头、阶段折叠、窄条外部标签、`FS/SS/FF` 连线、拖拽改期、导出高清 PNG）
- `frontend/src/components/gantt/MobileDualGantt.tsx` — 移动端双模式甘特（竖向全周期比例路线图 + 横向可隐藏左列的宽屏甘特轴）
- `frontend/src/components/project/BugTrackerBoard.tsx` — 联调测试 Bug 缺陷面板（全员贴图提 Bug、P0~P3 筛选、待回归验证 / 验证关闭 / 打回重开闭环）
- `frontend/src/components/project/ProjectStatsPanel.tsx` — 工时偏差与成员/领域/迭代多维对比面板
- `frontend/src/components/project/ProjectMembersDialog.tsx` — 项目成员与单人多角色勾选分配弹窗、项目归档/解封开关
- `frontend/src/components/task/TaskDetailDrawer.tsx` — PC 右侧抽屉 / 移动端 Bottom Sheet 自适应详情面板（含估时/实际工时、子任务、上下游依赖、`Ctrl+V` 贴图与文件拖拽评论框、图片灯箱预览、变更操作日志）
- `frontend/src/components/admin/AdminUsersDialog.tsx` — 系统管理员用户审核、PM 建项资格开关与邀请码生成弹窗
- `frontend/src/pages/MainWorkspacePage.tsx` — 统一整合收集箱/今日/7天/我的/历史档案与项目多视图主工作台

### Deployment & Migration (`root`)
- `backend/Dockerfile` & `backend/docker-entrypoint.sh`
- `frontend/Dockerfile` & `frontend/nginx.conf`
- `docker-compose.yml` & `.env.example`
- `scripts/backup.ps1`, `scripts/restore.ps1`, `scripts/upgrade.ps1`, `scripts/backup.sh`, `scripts/restore.sh`, `scripts/upgrade.sh`
- `README.md`

---

## Tasks Breakdown

### Task 1: Backend Project & Prisma PostgreSQL Schema (14 Tables)
- [ ] **Step 1:** 创建 `backend/package.json`, `tsconfig.json`, `nest-cli.json` 并安装依赖。
- [ ] **Step 2:** 编写 `backend/prisma/schema.prisma`（定义 14 张表与所有枚举、索引）及初始 SQL 迁移文件 `backend/prisma/migrations/20261213000000_init/migration.sql`。
- [ ] **Step 3:** 运行 `npx prisma validate` 与 `npx prisma generate` 验证模型合法并生成强类型客户端。
- [ ] **Step 4:** 提交代码 `git commit -m "feat(db): add PostgreSQL 14-table Prisma schema and initial migration"`。

### Task 2: TDD Multi-Role Union RBAC Engine & DAG Dependency Cycle Detector
- [ ] **Step 1:** 编写失败单测 `permission.service.spec.ts`（覆盖 6 角色并集、PM+产品需求/迭代权限、`INTEGRATION` 前后端共管、全员提 Bug、普通修复人禁止直接关闭 Bug、执行人字段级越权修改排期/估时拦截、归档项目只读锁定）与 `dag.util.spec.ts`（覆盖自依赖、双节点环、多跳环检测）。
- [ ] **Step 2:** 运行 `npm test` 确认单测处于预期的红灯失败状态。
- [ ] **Step 3:** 实现 `permission.service.ts` 与 `dag.util.ts`。
- [ ] **Step 4:** 运行 `npm test` 确认全部单测绿灯通过，提交代码。

### Task 3: Backend Core Modules (Auth, Admin, Projects, Iterations, Requirements, Tasks/Bugs, Comments/Uploads)
- [ ] **Step 1:** 实现 `PrismaModule`、`AuthModule`（首位注册自动成为管理员、邀请码核销、待审核拦截、JWT 鉴权）与 `AdminModule`（审核用户、PM 资格开关、邀请码生成）。
- [ ] **Step 2:** 实现 `ProjectsModule`（合同 5 阶段自动初始化、非合同里程碑、多次迭代 `iterations` CRUD、成员多角色分配、按全项目或迭代聚合总工时/我的工时/各人员工时/各领域工时、CSV 导出、归档只读保护）与 `RequirementsModule`（需求池 CRUD、软删除、自动汇总关联任务工时与进度）。
- [ ] **Step 3:** 实现 `UploadsModule`（20MB 白名单落盘 `/uploads/YYYY-MM/` + 安全下载响应头）、`CommentsModule` 与 `TasksModule`（收集箱私密隔离、研发任务与联调 Bug 统一流转、待回归验证与打回重开计数、子任务、FS/SS/FF/SF 依赖、事务级 `task_audit_logs`、软删除与历史检索）以及可选空库种子 `SeedService`。
- [ ] **Step 4:** 编写后端模块综合测试并执行 `npm test` 与 `npm run build`，确保零编译错误、测试全部通过，提交代码。

### Task 4: Frontend Google Material Design 3 Foundation, Auth & AppShell
- [ ] **Step 1:** 初始化 `frontend/`（Vite + React + TS + MUI v6 + Day.js + html-to-image），配置 `m3Theme.ts`、`models.ts`、`api/client.ts`、`AuthContext.tsx`、`useProjectPermissions.ts`。
- [ ] **Step 2:** 实现 `AuthPage.tsx`（登录、注册、邀请码选填、待审核友好提示）与 `AdminUsersDialog.tsx`（用户审核、PM 资格管理、邀请码生成）。
- [ ] **Step 3:** 实现响应式 `AppShell.tsx`（PC 左侧导航含智能视图 + 进行中项目 + 已归档历史项目折叠区；移动端底部 4 Tab 导航栏；新建项目弹窗）。
- [ ] **Step 4:** 运行 `npx tsc --noEmit` 验证类型无误，提交代码。

### Task 5: Frontend Requirements, Long-Span Gantt, Bug Loop, Hours Strip & Rich Comments
- [ ] **Step 1:** 实现 `IterationSelector.tsx`、`HoursSummaryStrip.tsx`（总工时 + 我在本项目的工时 + 各分工人员/领域明细切换与点击联动筛选）、`RequirementsBoard.tsx`（需求池 + 聚合进度工时 + 一键拆解关联任务 + 历史需求切换）。
- [ ] **Step 2:** 实现 `TaskListBoard.tsx`（5 阶段时间编辑 / 里程碑管理 + 底部已完成历史折叠区）、`BugTrackerBoard.tsx`（全员贴图提 Bug + P0~P3 + 待回归验证/打回重开/关闭）与 `ProjectStatsPanel.tsx`、`ProjectMembersDialog.tsx`。
- [ ] **Step 3:** 实现 `LongSpanGantt.tsx`（PC 端 `日/周/月/季/全览` 5 级缩放、`按阶段/按迭代/按需求` 三维分组、双层表头、阶段折叠、窄条外部文字、`FS/SS/FF` 连线、拖拽改期、高清 PNG 导出）、`MobileDualGantt.tsx`（移动端竖向路线图 + 横向宽屏轴）与 `TaskDetailDrawer.tsx`（PC 右抽屉 / 移动端 Bottom Sheet + `Ctrl+V` 剪贴板贴图/拖拽上传评论 + 灯箱放大 + 变更操作日志）。
- [ ] **Step 4:** 执行 `npm run build` 验证前端生产包完整构建成功，提交代码。

### Task 6: Docker Compose Persistence, Migration Scripts & End-to-End Verification
- [ ] **Step 1:** 编写 `backend/Dockerfile`、`backend/docker-entrypoint.sh`（自动 `prisma migrate deploy`）、`frontend/Dockerfile`、`frontend/nginx.conf`、`docker-compose.yml`（挂载 `./data/postgres` 与 `./data/uploads`）及 `.env.example`。
- [ ] **Step 2:** 编写跨平台备份/恢复/无损升级脚本 `scripts/backup.ps1`、`scripts/restore.ps1`、`scripts/upgrade.ps1`（及 `.sh` 版本）与完整 `README.md`。
- [ ] **Step 3:** 启动真实环境验证（Docker Compose 构建启动或数据库实测），逐项验证注册审核、多角色权限、多次迭代与需求关联、长跨度甘特与并行联调依赖、联调 Bug 提报与验证闭环、评论上传图片持久化以及容器重启后的数据保留，提交全部代码。
