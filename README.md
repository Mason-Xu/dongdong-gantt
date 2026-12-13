# 咚咚清单 — 任务清单与长周期项目甘特管理平台

结合 **轻量高效日常任务清单** 与 **研发多迭代长周期项目甘特管理** 的 PC + 移动端响应式 Web 应用（遵循 Google Material Design 3 规范），内置公网服务器防入侵安全加固方案。

## 核心功能特性

- **审核 / 邀请制账号体系**：首位注册账号自动成为系统管理员；新成员支持 64 位高熵邀请码免审激活或提交申请由管理员审核通过。
- **6 角色按项目分配（单人可多角色，权限取并集）**：
  - 全员对所有项目、需求、任务清单、甘特图、Bug 池与工时拥有一致的透明查看权限（个人收集箱及其附件仅创建者本人可见）。
  - `项目经理 (PM)`：项目全局设置、成员多角色分配、合同 5 大阶段 / 非合同里程碑时间节点、结项归档与全部任务管理。
  - `产品经理 (PRODUCT)`：维护项目**多次迭代（第 1 次 / 第 2 次迭代…）**与**项目需求池（Requirements）**，管理产品域任务及回归验证 Bug。
  - `UI设计` / `前端负责人` / `后端负责人`：从需求拆解并管理各自领域任务与甘特排期；其中 **`联调 (INTEGRATION)`** 领域由 PM + 前/后端负责人共同管理。
  - `小组员`（及任务执行人）：更新自己负责任务的状态、进度、实际耗时与子任务勾选（后端强制字段级写保护，禁止越权改排期/描述/估时）。
- **长跨度项目甘特图（PC + 移动端双端深度优化）**：
  - **PC 端**：支持 `日 / 周 / 月 / 季 / 全览(Fit)` 5 级缩放，支持 **`按合同5阶段` / `按迭代版本` / `按业务需求`** 三维分组，支持 `FS 串行`、`SS 前后端同步并行`、`FF 联调汇合` 三类连线、窄条外部标签、阶段折叠、拖拽改期与导出高清 PNG。
  - **移动端**：支持 **竖向全周期比例路线图** 与 **横向宽屏甘特轴（可一键隐藏左列）** 双模式切换 + 可折叠顶部筛选栏 + M3 底部导航与 Bottom Sheet 抽屉。
- **总工时 / 我的工时 / 各分工人员工时透视**：项目头部常驻可折叠工时一览条，实时对比范围总工时、**我在此项目的用时与占比**、以及各分工人员/职能领域的预计 vs 实际工时偏差。
- **联调测试 Bug 闭环 & 评论粘贴截图/文件**：全员可贴图提 Bug（`P0~P3`），支持「待修复 → 修复中 → **待回归验证** → 验证关闭 / 打回重开」防误关闭环；评论框支持直接 **`Ctrl+V` 粘贴截图**、拖拽上传附件与图片灯箱放大。
- **一键工作周报总结（个人 / 团队）**：自动按「本周 / 上周 / 本月 / 自定义日期」聚合已完成、推进中（含本周操作日志）、风险逾期与下周计划，支持微调后一键复制 Markdown 或导出 `.md` 文件。
- **历史数据永久留存**：所有已完成需求、任务、Bug、历史迭代及结项归档项目均采用软归档留存，历史台账永久可检索查阅。

---

## 公网服务器防入侵安全架构（已内置）

1. **零默认弱口令 / 强密钥强制校验**：`SEED_DEMO` 默认关闭（`false`），生产环境若未设置 >=32 位高强度随机 `JWT_SECRET` 或 `POSTGRES_PASSWORD`，服务拒绝启动；密码强制 8~72 位且同时含字母与数字，修改密码或管理员停用账号后通过 `tokenVersion` 立即吊销旧设备 Token。
2. **双层防暴力破解与高频限流**：Nginx 层 `limit_req_zone` + 后端滑动窗口限流与登录失败锁定（单账号连续 5 次密码错误锁定 15 分钟）；邀请码采用 64 位加密随机熵；并发注册使用 PostgreSQL 事务咨询锁与原子条件更新防竞态越权。
3. **附件防泄露 & 防存储型 XSS**：`/uploads/*` 全量要求登录鉴权（通过 `Path=/uploads; HttpOnly; SameSite=Lax` 媒体独立 Cookie 或 Bearer Header，绝不在 URL 中传递 `?token=`），强校验个人收集箱隔离；图片上传强制二进制魔数（Magic Bytes）校验，下载强制硬编码安全 MIME + `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff`。
4. **防越权 IDOR / 跨项目污染 / 公式注入**：所有阶段、里程碑、迭代、需求、任务外键、附件绑定与依赖连线均强制校验同项目与未归档归属；CSV 导出自动转义 `= + - @` 公式注入；外链强制仅允许 `http://` / `https://`。
5. **容器与网络最小暴露面**：PostgreSQL（5432）与后端（3000）仅限内部 Docker 网络，不暴露宿主机端口；后端容器通过 `su-exec` 降权为非 root `node` 用户运行；全容器启用 `no-new-privileges` 与进程数限制；Nginx 隐藏版本号并禁用 `.env/.git/.php` 扫描探测。

---

## 快速部署指南

### 场景 A：公网 Linux 服务器生产部署（推荐：自动 HTTPS + 强随机密钥）

> 前置条件：一台已安装 Docker / Docker Compose 的公网 Linux 服务器，并已将域名（如 `gantt.example.com`）A 记录解析到该服务器公网 IP。

```bash
# 1. 拉取代码
git clone https://github.com/Mason-Xu/dongdong-gantt.git
cd dongdong-gantt

# 2. 一键生成强随机 .env（权限自动设为 600，SEED_DEMO=false；可通过 --data-dir 指定独立数据盘目录）
bash ./scripts/init-env.sh --domain gantt.example.com --data-dir /mnt/data/dongdong

# 3. 使用生产覆盖配置启动（Caddy 自动申请 Let's Encrypt HTTPS 证书 + 强制 HSTS，关闭 8080 明文暴露）
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

启动完成后访问 `https://gantt.example.com`，**第一个自行注册的账号将自动成为系统管理员**，之后可在后台生成高熵邀请码或审核团队成员注册。

#### 宿主机防火墙防入侵检查清单（强烈建议在公网服务器执行）
- **云安全组 & UFW 防火墙**：仅放行 `80/tcp`、`443/tcp` 和你的 SSH 端口（禁止开放 `5432`、`3000`、`8080`）：
  ```bash
  sudo ufw default deny incoming
  sudo ufw default allow outgoing
  sudo ufw allow 22/tcp   # 建议改为自定义端口并仅限密钥登录
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  sudo ufw enable
  ```
- **SSH 加固**：在 `/etc/ssh/sshd_config` 中设置 `PasswordAuthentication no`、`PermitRootLogin prohibit-password`，并安装 `fail2ban`。
- **定期异地备份**：在宿主机配置 `crontab` 每日凌晨自动执行 `bash /path/to/dongdong-gantt/scripts/backup.sh` 并将 `backups/` 同步至对象存储或异地盘。

---

### 场景 B：本地电脑 / 公司局域网快速部署

```powershell
# Windows (PowerShell)：生成随机密钥 .env（如需本地演示数据可追加 -Demo）
.\scripts\init-env.ps1
docker compose up -d --build
```

```bash
# Linux / macOS：生成随机密钥 .env（如需本地演示数据可追加 --demo）
bash ./scripts/init-env.sh
docker compose up -d --build
```

启动完成后浏览器访问：**http://localhost:8080**（局域网手机可通过 `http://<本机局域网IP>:8080` 访问）。

> 若初始化 `.env` 时追加了 `-Demo` / `--demo`（仅限内网体验，公网切勿开启！），空库首次启动会注入演示账号（`admin` / `linxiao` / `suqing` / `zhouhao` / `zhaoyang`，初始演示密码 `Admin@123456`）。

---

## 数据持久化、多次迭代升级与跨服务器迁移

所有持久化数据均独立保存在宿主机 `${DATA_DIR}`（可在 `.env` 中自由指定为独立数据盘，默认 `./data`）目录下，容器销毁重建不会丢失任何数据：
- `${DATA_DIR}/postgres`：PostgreSQL 16 数据库存储卷
- `${DATA_DIR}/uploads`：评论粘贴的截图、Bug 截图与 PRD 文档附件
- `${DATA_DIR}/caddy_data`：公网模式自动签发的 HTTPS 证书持久化目录
- `${BACKUP_DIR}`：日常备份快照存储目录（默认 `./backups`）

### 1. 日常一键备份（二进制安全）
- **Windows (PowerShell)**：`.\scripts\backup.ps1`
- **Linux / macOS**：`bash ./scripts/backup.sh`
> 备份产物自动保存在 `./backups/backup-YYYYMMDD-HHMMSS/`（含二进制安全 `database.dump` 与附件压缩包）。

### 2. 代码迭代升级（零丢数自动迁移表结构）
每次更新代码（若有新增数据库字段，先在本地开发库执行 `npx prisma migrate dev --name add_xxx` 生成迁移脚本纳入 Git），部署升级只需执行：
- **Windows (PowerShell)**：`.\scripts\upgrade.ps1`
- **Linux / macOS**：`bash ./scripts/upgrade.sh`
> 脚本会**先自动备份**当前数据库与附件，再重新构建容器；后端容器启动时自动在 PostgreSQL DDL 事务保护下执行 `npx prisma migrate deploy` 应用增量表结构迁移。

### 3. 跨服务器数据迁移 / 恢复备份
将 `./backups/backup-xxxx` 目录拷贝到新服务器，启动数据库容器后执行：
- **Windows (PowerShell)**：`.\scripts\restore.ps1 -BackupFolder .\backups\backup-xxxx`
- **Linux / macOS**：`bash ./scripts/restore.sh ./backups/backup-xxxx`

---

## 本地开发调试说明

1. 先运行 `.\scripts\init-env.ps1`（或 `bash ./scripts/init-env.sh`），再只启动数据库：`docker compose up -d db`。
2. 后端：
   ```bash
   cd backend
   # 参照 .env 配置 DATABASE_URL 与 JWT_SECRET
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
