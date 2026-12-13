param(
    [Parameter(Mandatory=$true)]
    [string]$BackupFolder
)
$ErrorActionPreference = "Stop"

$pgUser = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "dongdong" }
$pgDb   = if ($env:POSTGRES_DB)   { $env:POSTGRES_DB }   else { "dongdong_gantt" }

$dumpPath = Join-Path $BackupFolder "database.dump"
if (!(Test-Path $dumpPath)) {
    throw "未找到数据库备份文件: $dumpPath"
}

Write-Host "==> [1/2] 正在恢复 PostgreSQL 数据库..."
Get-Content $dumpPath -Encoding Byte -ReadCount 0 | docker exec -i dongdong-db pg_restore -U $pgUser -d $pgDb --clean --if-exists

$zipPath = Join-Path $BackupFolder "uploads.zip"
if (Test-Path $zipPath) {
    Write-Host "==> [2/2] 正在恢复持久化附件与评论截图..."
    $uploadsDir = Join-Path $PSScriptRoot "..\data\uploads"
    New-Item -ItemType Directory -Force -Path $uploadsDir | Out-Null
    Expand-Archive -Path $zipPath -DestinationPath $uploadsDir -Force
}

Write-Host "✅ 数据与附件恢复完成！"
