$ErrorActionPreference = "Stop"

$rootDir = Resolve-Path (Join-Path $PSScriptRoot "..")

# Load .env variables into process scope if present
$envFile = Join-Path $rootDir ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $idx = $line.IndexOf("=")
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v)
            }
        }
    }
}

function Resolve-TargetDir([string]$raw) {
    if ([System.IO.Path]::IsPathRooted($raw)) { return $raw }
    return (Join-Path $rootDir $raw)
}

$dataRoot   = Resolve-TargetDir $(if ($env:DATA_DIR)   { $env:DATA_DIR }   else { "./data" })
$backupRoot = Resolve-TargetDir $(if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { "./backups" })
$pgUser     = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "dongdong" }
$pgDb       = if ($env:POSTGRES_DB)   { $env:POSTGRES_DB }   else { "dongdong_gantt" }

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outDir = Join-Path $backupRoot "backup-$timestamp"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

Write-Host "==> [1/2] 正在导出 PostgreSQL 二进制安全快照..."
$dbDumpFile = Join-Path $outDir "database.dump"
$tmpContainerDump = "/tmp/dd_backup_$timestamp.dump"

docker exec dongdong-db pg_dump -U $pgUser -d $pgDb -Fc -f $tmpContainerDump
if ($LASTEXITCODE -ne 0) { throw "pg_dump 导出失败 (exit $LASTEXITCODE)" }

try {
    docker cp "dongdong-db:$tmpContainerDump" $dbDumpFile
    if ($LASTEXITCODE -ne 0) { throw "docker cp 导出快照失败 (exit $LASTEXITCODE)" }
} finally {
    docker exec dongdong-db rm -f $tmpContainerDump | Out-Null
}

if (!(Test-Path $dbDumpFile) -or (Get-Item $dbDumpFile).Length -lt 64) {
    throw "数据库备份文件异常或为空: $dbDumpFile"
}

Write-Host "==> [2/2] 正在打包持久化上传图片与附件目录..."
$uploadsDir = Join-Path $dataRoot "uploads"
if (Test-Path $uploadsDir) {
    $items = Get-ChildItem -Path $uploadsDir -Force
    if ($items.Count -gt 0) {
        Compress-Archive -Path "$uploadsDir\*" -DestinationPath (Join-Path $outDir "uploads.zip") -Force
    } else {
        Write-Host "    (当前 uploads 目录为空: $uploadsDir，跳过压缩打包)"
    }
}

$sizeKb = [Math]::Round((Get-Item $dbDumpFile).Length / 1024, 1)
Write-Host "✅ 备份完成！备份目录：$outDir（数据库快照 ${sizeKb} KB）"
