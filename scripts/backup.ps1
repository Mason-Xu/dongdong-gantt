$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $PSScriptRoot "..\backups\backup-$timestamp"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$pgUser = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "dongdong" }
$pgDb   = if ($env:POSTGRES_DB)   { $env:POSTGRES_DB }   else { "dongdong_gantt" }

Write-Host "==> [1/2] 正在导出 PostgreSQL 数据库快照..."
$dbDumpFile = Join-Path $backupDir "database.dump"
docker exec dongdong-db pg_dump -U $pgUser -d $pgDb -Fc > $dbDumpFile

Write-Host "==> [2/2] 正在打包持久化上传图片与附件目录..."
$uploadsDir = Join-Path $PSScriptRoot "..\data\uploads"
if (Test-Path $uploadsDir) {
    Compress-Archive -Path "$uploadsDir\*" -DestinationPath (Join-Path $backupDir "uploads.zip") -Force
}

Write-Host "✅ 备份完成！备份目录：$backupDir"
