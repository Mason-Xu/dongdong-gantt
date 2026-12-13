$ErrorActionPreference = "Stop"
Write-Host "==> [1/2] 升级前自动执行持久化数据备份..."
& (Join-Path $PSScriptRoot "backup.ps1")

Write-Host "==> [2/2] 重新构建镜像并无损应用 Prisma 数据库迁移..."
Set-Location (Join-Path $PSScriptRoot "..")
docker compose up -d --build
if ($LASTEXITCODE -ne 0) {
    throw "docker compose 升级失败 (exit $LASTEXITCODE)"
}
Write-Host "✅ 无损迭代升级完成（历史数据与附件均完整保留）！"
