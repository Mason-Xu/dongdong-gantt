# 咚咚清单 — 任务清单与长周期项目甘特管理平台

结合 **轻量高效日常任务清单** 与 **研发多迭代长周期项目甘特管理** 的 PC + 移动端响应式 Web 应用（遵循 Google Material Design 3 规范）。

## 核心功能特性

- **审核 / 邀请制账号体系**：首位注册账号自动成为系统管理员；新成员支持邀请码免审激活或提交申请由管理员审核通过。
- **6 角色按项目分配（单人可多角色，权限取并集）**：
  - 全员对所有项目、需求、任务清单、甘特图、Bug 池与工时拥有一致的透明查看权限（个人收集箱仅自己可见）。
  - `项目经理 (PM)`：项目全局设置、成员多角色分配、合同 5 大阶段 / 非合同里程碑时间节点、结项归档与全部任务管理。
  - `产品经理 (PRODUCT)`：维护项目**多次迭代（第 1 次 / 第 2 次迭代…）**与**项目需求池（Requirements）**，管理产品域任务及回归验证 Bug。
  - `UI设计` / `前端负责人` / `后端负责人`：从需求拆解并管理各自领域任务与甘特排期；其中 **`联调 (INTEGRATION)`** 领域由 PM + 前/后端负责人共同管理。
  - `小组员`（及任务执行人）：更新自己负责任务的状态、进度、实际耗时与子任务勾选（后端强制字段级写保护，禁止越权改排期/估时）。
- **长跨度项目甘特图（PC + 移动端双端深度优化）**：
  - **PC 端**：支持 `日 / 周 / 月 / 季 / 全览(Fit)` 5 级缩放，支持 **`按合同5阶段` / `按迭代版本` / `按业务需求`** 三维分组，支持 `FS 串行`、`SS 前后端同步并行`、`FF 联调汇合` 三类连线、窄条外部标签、阶段折叠、拖拽改期与导出高清 PNG。
  - **移动端**：支持 **竖向全周期比例路线图** 与 **横向宽屏甘特轴（可一键隐藏左列）** 双模式切换 + M3 底部导航与 Bottom Sheet 抽屉。
- **总工时 / 我的工时 / 各分工人员工时透视**：项目头部常驻可折叠工时一览条，实时对比范围总工时、**我在此项目的用时与占比**、以及各分工人员/职能领域的预计 vs 实际工时偏差。
- **联调测试 Bug 闭环 & 评论粘贴截图/文件**：全员可贴图提 Bug（`P0~P3`），支持「待修复 → 修复中 → **待回归验证** → 验证关闭 / 打回重开」防误关闭环；评论框支持直接 **`Ctrl+V` 粘贴截图**、拖拽上传附件与图片灯箱放大。
- **一键工作周报总结（个人 / 团队）**：自动按「本周 / 上周 / 本月 / 自定义日期」聚合已完成、推进中（含本周操作日志）、风险逾期与下周计划，支持微调后一键复制 Markdown 或导出 `.md` 文件。
- **历史数据永久留存**：所有已完成需求、任务、Bug、历史迭代及结项归档项目均采用软归档留存，历史台账永久可检索查阅。

---

## 一键 Docker 部署（最简方式，含数据持久化）

```bash
# 在项目根目录直接启动（首次会自动构建前后端镜像、初始化 PostgreSQL 14 张表并注入体验数据）
docker compose up -d --build
```

启动完成后浏览器访问：**http://localhost:8080**

### 默认演示体验账号（密码均为 `Admin@123456`）
| 用户名 | 姓名 | 角色演示 |
| :--- | :--- | :--- |
| `admin` | 陈明 | 系统管理员 + 项目经理 + 前端负责人 + 小组员 |
| `linxiao` | 林晓 | 产品经理（可提需求、建迭代、验证 Bug） |
| `suqing` | 苏晴 | UI 设计负责人 |
| `zhouhao` | 周浩 | 后端负责人 + 小组员（与前端共管联调任务） |
| `zhaoyang` | 赵阳 | 小组员（仅可更新自己任务进度/实际工时及提 Bug） |

> 如需全新空白生产环境（不注入演示数据），可在根目录新建 `.env` 并设置 `SEED_DEMO=false` 后执行 `docker compose up -d --build`；此时您注册的**第一个账号**将自动成为系统管理员。

---

## 数据持久化、多次迭代升级与跨服务器迁移

所有持久化数据均独立保存在宿主机 `./data/` 目录下，容器销毁重建不会丢失任何数据：
- `./data/postgres`：PostgreSQL 16 数据库存储卷
- `./data/uploads`：评论粘贴的截图、Bug 截图与 PRD 文档附件

### 1. 日常一键备份
- **Windows (PowerShell)**：`.\scripts\backup.ps1`
- **Linux / macOS**：`bash ./scripts/backup.sh`
> 备份产物自动保存在 `./backups/backup-YYYYMMDD-HHMMSS/`（含压缩数据库快照 `database.dump` 与附件包）。

### 2. 代码迭代升级（零丢数自动迁移表结构）
每次修改代码（若有新增数据库字段，先在本地开发库执行 `npx prisma migrate dev --name add_xxx` 生成迁移脚本纳入 Git），部署升级只需执行：
- **Windows (PowerShell)**：`.\scripts\upgrade.ps1`
- **Linux / macOS**：`bash ./scripts/upgrade.sh`
> 脚本会**先自动备份**当前数据库与附件，再重新构建容器；后端容器启动时自动在 PostgreSQL DDL 事务保护下执行 `npx prisma migrate deploy` 应用增量表结构迁移。

### 3. 跨服务器数据迁移 / 恢复备份
将 `./backups/backup-xxxx` 目录拷贝到新服务器，启动容器后执行：
- **Windows (PowerShell)**：`.\scripts\restore.ps1 -BackupFolder .\backups\backup-xxxx`
- **Linux / macOS**：`bash ./scripts/restore.sh ./backups/backup-xxxx`

---

## 本地开发调试说明

1. 启动本地 PostgreSQL（可只运行 `docker compose up -d db`）。
2. 后端：
   ```bash
   cd backend
   # 设置环境变量 DATABASE_URL="postgresql://dongdong:dongdong_pg_2026@localhost:5432/dongdong_gantt?schema=public"
   npx prisma migrate deploy
   npm test
   npm run start:dev
   ```
3. 前端：
   ```bash
   cd frontend
   npm run dev
   ```
   浏览器打开 `http://localhost:5173`（已自动代理 `/api` 与 `/uploads` 到 `localhost:3000`）。
