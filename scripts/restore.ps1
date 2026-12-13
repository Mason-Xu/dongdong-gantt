param(
    [Parameter(Mandatory=$true)]
    [string]$BackupFolder
)
$ErrorActionPreference = "Stop"

$rootDir = Resolve-Path (Join-Path $PSScriptRoot "..")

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

$dataRoot   = Resolve-TargetDir $(if ($env:DATA_DIR) { $env:DATA_DIR } else { "./data" })
$uploadsDir = Join-Path $dataRoot "uploads"
$pgUser     = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "dongdong" }
$pgDb       = if ($env:POSTGRES_DB)   { $env:POSTGRES_DB }   else { "dongdong_gantt" }

$dumpPath = Join-Path $BackupFolder "database.dump"
if (!(Test-Path $dumpPath) -or (Get-Item $dumpPath).Length -lt 64) {
    throw "未找到有效的数据库备份文件: $dumpPath"
}

Write-Host "==> [1/3] 暂停后端服务以释放数据库连接..."
docker stop dongdong-backend | Out-Null

$tmpContainerDump = "/tmp/dd_restore.dump"
try {
    Write-Host "==> [2/3] 正在二进制安全恢复 PostgreSQL 数据库..."
    docker cp $dumpPath "dongdong-db:$tmpContainerDump"
    if ($LASTEXITCODE -ne 0) { throw "docker cp 拷贝备份文件到容器失败" }

    docker exec dongdong-db pg_restore -U $pgUser -d $pgDb --clean --if-exists --no-owner --single-transaction --exit-on-error $tmpContainerDump
    if ($LASTEXITCODE -ne 0) { throw "pg_restore 恢复失败 (exit $LASTEXITCODE)" }

    $zipPath = Join-Path $BackupFolder "uploads.zip"
    if (Test-Path $zipPath) {
        Write-Host "==> [3/3] 正在干净替换持久化附件目录 ($uploadsDir)..."
        $stageDir = Join-Path $dataRoot "uploads_restore_stage"
        if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
        New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
        Expand-Archive -Path $zipPath -DestinationPath $stageDir -Force
        if (Test-Path $uploadsDir) {
            Get-ChildItem -Path $uploadsDir -Force | Remove-Item -Recurse -Force
        } else {
            New-Item -ItemType Directory -Force -Path $uploadsDir | Out-Null
        }
        Get-ChildItem -Path $stageDir -Force | Move-Item -Destination $uploadsDir -Force
        Remove-Item -Recurse -Force $stageDir
    }
} finally {
    docker exec dongdong-db rm -f $tmpContainerDump | Out-Null
    Write-Host "==> 重启后端服务..."
    docker start dongdong-backend | Out-Null
}

Write-Host "✅ 数据与附件恢复完成！"
