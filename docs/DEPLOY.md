# 咚咚清单 — 公网 Linux 服务器离线镜像部署手册

本文档面向已打包好的 Docker 离线镜像发布包，**服务器无需安装 Node.js、无需拉取 Git 源码、无需连接 Docker Hub**，10 分钟内即可完成带 HTTPS 证书与防入侵加固的公网部署。

---

## 一、发布包目录结构与适用架构

- **适用 CPU 架构**：`linux/amd64`（主流 x86_64 云服务器：阿里云 ECS、腾讯云 CVM、华为云、常规物理机）。
  > 若服务器为 ARM64（aarch64），请改用 Git 源码构建部署（见文末附录）。
- **发布包目录内容**（`dongdong-gantt-deploy/`）：
  ```text
  dongdong-gantt-deploy/
  ├── dongdong-gantt-images-amd64.tar.gz   # 全套离线 Docker 镜像（后端 + 前端Nginx + PostgreSQL 16 + Caddy HTTPS）
  ├── docker-compose.release.yml           # 镜像版主编排文件
  ├── docker-compose.prod.yml              # 公网自动 HTTPS 覆盖配置（Caddy 自动签发 Let's Encrypt 证书）
  ├── .env.example                         # 环境变量参考模板
  ├── DEPLOY.md                            # 本部署手册
  ├── deploy/
  │   └── Caddyfile                        # Caddy HTTPS 反向代理与 HSTS 策略
  └── scripts/
      ├── init-env.sh                      # Linux 一键生成强随机密钥 .env 脚本
      ├── backup.sh                        # 二进制安全一键备份脚本（数据库 + 上传附件）
      └── restore.sh                       # 灾备恢复 / 跨服迁移脚本
  ```

---

## 二、服务器前置检查与防入侵基础加固

登录公网 Linux 服务器（以 Ubuntu / Debian / Rocky / CentOS 为例）：

### 1. 确认已安装 Docker 与 Docker Compose v2
```bash
docker --version
docker compose version
```
若未安装 Docker（Ubuntu 示例）：
```bash
curl -fsSL https://get.docker.com | sh
sudo systemctl enable --now docker
```

### 2. 配置防火墙与云安全组（防入侵关键步骤）
在云厂商控制台安全组 **以及** 服务器 `ufw` 中，**只开放 `80`、`443` 和你的 SSH 端口**（严禁放行 `5432`、`3000`、`8080`）：
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp      # 若已改 SSH 端口请替换为实际端口
sudo ufw allow 80/tcp      # HTTP（用于自动跳转 HTTPS 及证书校验）
sudo ufw allow 443/tcp     # HTTPS
sudo ufw enable
sudo ufw status
```

### 3. SSH 防暴力破解建议
- 在 `/etc/ssh/sshd_config` 中禁用密码登录、仅允许 SSH 密钥登录：
  ```text
  PasswordAuthentication no
  PermitRootLogin prohibit-password
  ```
- 安装 `fail2ban` 自动封禁高频扫描 IP：
  ```bash
  sudo apt update && sudo apt install -y fail2ban
  sudo systemctl enable --now fail2ban
  ```

---

## 三、上传发布包并导入离线镜像

### 1. 从本地电脑上传发布包到服务器
在本地 PowerShell / 终端执行（替换 `<服务器IP>`）：
```bash
# 方式 A：上传压缩好的整包 zip（推荐）
scp ./release/dongdong-gantt-deploy-amd64.zip root@<服务器IP>:/opt/

# 登录服务器解压
ssh root@<服务器IP>
cd /opt
unzip dongdong-gantt-deploy-amd64.zip -d /opt/dongdong-gantt
cd /opt/dongdong-gantt
chmod +x scripts/*.sh
```

### 2. 一键导入全套离线 Docker 镜像（无需访问 Docker Hub）
```bash
gzip -dc dongdong-gantt-images-amd64.tar.gz | docker load
```
导入完成后验证 4 个镜像均已就绪：
```bash
docker images | grep -E "dongdong-gantt|postgres|caddy"
```
应能看到：
- `dongdong-gantt-backend:latest`
- `dongdong-gantt-frontend:latest`
- `postgres:16-alpine`
- `caddy:2-alpine`

---

## 四、指定数据存储目录并生成强随机安全配置 `.env`

> **安全铁律**：严禁使用默认弱口令；生产环境必须保持 `SEED_DEMO=false`（禁止注入演示账号）。
> **数据盘自定义**：通过 `--data-dir`（对应 `.env` 中的 `DATA_DIR`）可任意指定数据库与附件的宿主机存储位置，强烈建议在云服务器上指向独立挂载的数据盘（如 `/mnt/data/dongdong`），不填时默认存于当前目录下的 `./data`。

### 场景 A：有公网域名 + 自定义数据盘目录（强烈推荐，自动 HTTPS）
先在域名 DNS 后台添加一条 `A` 记录，将域名（例如 `gantt.example.com`）指向本服务器公网 IP，然后执行：
```bash
bash ./scripts/init-env.sh \
  --domain gantt.example.com \
  --data-dir /mnt/data/dongdong \
  --backup-dir /mnt/backups/dongdong
```

### 场景 B：暂无域名，或使用宿主机已有 Nginx / 宝塔反代
```bash
bash ./scripts/init-env.sh --data-dir /mnt/data/dongdong --backup-dir /mnt/backups/dongdong
```
> 若后续想直接改路径，也可直接编辑 `.env` 中的 `DATA_DIR=` 与 `BACKUP_DIR=`（若已启动过且有数据，需先停止容器再把原目录整体迁移到新目录后重启）。
> 若由宿主机已有 Nginx/宝塔接管 443 反代，建议编辑 `.env` 将 `APP_BIND_HOST=127.0.0.1`、`COOKIE_SECURE=true`，只在本机回环暴露 8080 给宿主机 Nginx，彻底杜绝公网绕过 HTTPS 直连 8080。

脚本会自动创建 `postgres/`、`uploads/` 及备份目录，生成 32 位高强度随机 `POSTGRES_PASSWORD` 与 64 位（256-bit）随机 `JWT_SECRET`，并将 `.env` 权限锁为 `600`。

---

## 五、启动服务并验证运行状态

### 模式 1：域名自动 HTTPS 启动（公网推荐）
```bash
docker compose -f docker-compose.release.yml -f docker-compose.prod.yml up -d
```
Caddy 会自动向 Let's Encrypt 申请并自动续期 HTTPS 证书，同时强制开启 HSTS 与 HTTP→HTTPS 301 跳转，且**自动关闭宿主机 8080 明文端口**。

### 模式 2：纯端口启动（内网 / 已有宿主机 Nginx 反代）
```bash
docker compose -f docker-compose.release.yml up -d
```

> 若使用宿主机已有 Nginx / 宝塔反代 `127.0.0.1:8080`，请在你的站点 SSL `server {}` 中配置：
> ```nginx
> client_max_body_size 25m;
> location / {
>     proxy_pass http://127.0.0.1:8080;
>     proxy_http_version 1.1;
>     proxy_set_header Host $host;
>     proxy_set_header X-Real-IP $remote_addr;
>     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
>     proxy_set_header X-Forwarded-Proto https;
> }
> ```

### 验证容器健康状态
```bash
docker compose -f docker-compose.release.yml ps
```
确认 `dongdong-db` 与 `dongdong-backend` 均为 **`healthy`**，`dongdong-frontend`（及 `dongdong-caddy`）均为 **`Up`**。

自检接口（模式 1 替换为 `https://你的域名/api/health`）：
```bash
curl -s http://127.0.0.1:8080/api/health
# 正常返回：{"status":"ok","timestamp":"..."}
```

---

## 六、首次初始化管理员账号 & 修改密码

### 1. 创建首位系统管理员
1. 浏览器打开 `https://你的域名`（或 `http://<IP>:8080`）。
2. 点击 **「申请注册」** 标签。
3. 填写你的管理员信息与强密码（8~72 位，需同时包含字母与数字）并提交。
4. **首位注册的用户将自动获得「系统管理员 + 可新建项目」权限并直接登录**，无需审核。

### 2. 邀请团队成员加入
1. 管理员登录工作台 → 点击左侧 **「🛡 用户注册审核 & 邀请码」**。
2. 点击 **「+ 生成新邀请码」**（生成 64 位高熵随机邀请码，可设置次数与有效期），发给团队成员即可免审注册；或让成员直接注册后在后台逐一「审核通过」。
3. 建议仅给项目经理开启 **「可新建项目(PM资格)」**，其余成员由 PM 在各项目内按 6 角色勾选分配。

### 3. 管理员修改密码 & 忘记密码兜底重置
- **日常改密（网页端）**：
  - PC 端点击左下角头像卡片 →「修改密码」；手机端点击底部「👤 我的」→「修改个人昵称与密码」。
  - 改密后系统自动递增 `token_version`，**其他旧设备的登录状态立即强制失效**。
- **忘记密码（服务器命令行紧急重置）**：
  ```bash
  docker exec -it dongdong-backend node -e '
  const bcrypt = require("bcryptjs");
  const { PrismaClient } = require("@prisma/client");
  (async () => {
    const prisma = new PrismaClient();
    const hash = await bcrypt.hash(process.argv[1], 10);
    const u = await prisma.user.update({
      where: { username: process.argv[2] },
      data: { passwordHash: hash, tokenVersion: { increment: 1 } },
    });
    console.log("已重置密码并吊销旧登录态:", u.username);
    await prisma.$disconnect();
  })();
  ' '你的新强密码123' '你的管理员用户名'
  ```

---

## 七、数据持久化、自动定时备份与无损版本升级

### 1. 持久化数据位置
所有业务数据均保存在你在 `.env` 中通过 **`DATA_DIR`** 指定的宿主机目录下（默认为 `./data`），删除或重建容器均不会丢失数据：
- `${DATA_DIR}/postgres`：PostgreSQL 16 数据库持久化卷
- `${DATA_DIR}/uploads`：评论粘贴截图、Bug 截图与 PRD 文档附件
- `${DATA_DIR}/caddy_data`：HTTPS 自动签发证书持久化目录
- `${BACKUP_DIR}`（默认为 `./backups`）：`backup.sh` 产出的数据库与附件快照目录

### 2. 配置每日凌晨自动定时备份（强烈建议）
手动测试一次备份：
```bash
cd /opt/dongdong-gantt
bash ./scripts/backup.sh
```
添加到 `crontab`（每天凌晨 3:00 自动备份，并自动清理 30 天前的旧备份）：
```bash
crontab -e
# 追加以下两行：
0 3 * * * cd /opt/dongdong-gantt && bash ./scripts/backup.sh >> /var/log/dongdong-backup.log 2>&1
30 3 * * * find /opt/dongdong-gantt/backups -maxdepth 1 -type d -name "backup-*" -mtime +30 -exec rm -rf {} +
```

### 3. 灾难恢复 / 迁移至新服务器
将 `./backups/backup-YYYYMMDD-HHMMSS` 目录拷贝到新服务器，启动数据库后执行：
```bash
cd /opt/dongdong-gantt
bash ./scripts/restore.sh ./backups/backup-YYYYMMDD-HHMMSS
```

### 4. 后续版本离线镜像零丢数升级流程
当你收到新版本的 `dongdong-gantt-images-amd64.tar.gz` 时：
```bash
cd /opt/dongdong-gantt

# 1. 升级前先自动备份当前数据库与附件
bash ./scripts/backup.sh

# 2. 导入新版镜像包（覆盖 latest 标签）
gzip -dc dongdong-gantt-images-amd64.tar.gz | docker load

# 3. 重启服务（后端启动时会自动以事务方式运行 prisma migrate deploy 无损升级表结构）
#    域名 HTTPS 模式：
docker compose -f docker-compose.release.yml -f docker-compose.prod.yml up -d
#    纯端口模式：
# docker compose -f docker-compose.release.yml up -d
```

---

## 八、常用排错命令与安全检查

```bash
# 查看后端运行日志（含数据库迁移日志与限流/安全告警）
docker logs -f --tail 100 dongdong-backend

# 查看前端 Nginx 访问与错误日志
docker logs -f --tail 100 dongdong-frontend

# 查看 Caddy HTTPS 证书签发日志（若域名无法访问优先看这里）
docker logs -f --tail 100 dongdong-caddy

# 确认后端进程以非 root 用户 node 运行
docker exec dongdong-backend ps -eo user,pid,args
```

### 附录：ARM64 服务器部署方式
如果目标服务器为 ARM64（`uname -m` 返回 `aarch64`），直接拉取 Git 源码在服务器本地构建即可：
```bash
git clone https://github.com/Mason-Xu/dongdong-gantt.git && cd dongdong-gantt
bash ./scripts/init-env.sh --domain gantt.example.com
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```
