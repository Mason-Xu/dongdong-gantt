param(
    [string]$Domain = "",
    [string]$DataDir = "./data",
    [string]$BackupDir = "./backups",
    [switch]$Demo,
    [switch]$Force
)
$ErrorActionPreference = "Stop"

$rootDir = Resolve-Path (Join-Path $PSScriptRoot "..")
$envPath = Join-Path $rootDir ".env"

if ((Test-Path $envPath) -and -not $Force) {
    throw ".env 文件已存在 ($envPath)。如需覆盖请追加 -Force 参数（注意：若已有 PostgreSQL 数据，更改 POSTGRES_PASSWORD 需同步修改库内密码）。"
}

function New-RandomToken {
    param([int]$Length, [string]$Alphabet)
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $chars = for ($i = 0; $i -lt $Length; $i++) {
        $Alphabet[$bytes[$i] % $Alphabet.Length]
    }
    return -join $chars
}

function Resolve-TargetDir([string]$raw) {
    if ([System.IO.Path]::IsPathRooted($raw)) { return $raw }
    return (Join-Path $rootDir $raw)
}

# Normalize forward slashes for Docker Compose .env compatibility
$normDataDir   = $DataDir.Trim().Replace("\", "/").TrimEnd("/")
if (-not $normDataDir)   { $normDataDir = "./data" }
$normBackupDir = $BackupDir.Trim().Replace("\", "/").TrimEnd("/")
if (-not $normBackupDir) { $normBackupDir = "./backups" }

$absDataDir   = Resolve-TargetDir $normDataDir
$absBackupDir = Resolve-TargetDir $normBackupDir
New-Item -ItemType Directory -Force -Path (Join-Path $absDataDir "postgres") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $absDataDir "uploads") | Out-Null
New-Item -ItemType Directory -Force -Path $absBackupDir | Out-Null

$alnum = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
$hex   = "0123456789abcdef"

$pgPass    = New-RandomToken -Length 32 -Alphabet $alnum
$jwtSecret = New-RandomToken -Length 64 -Alphabet $hex
$seedFlag  = if ($Demo) { "true" } else { "false" }

$content = @"
# 自动生成的安全配置（禁止提交到 Git 仓库）
APP_BIND_HOST=0.0.0.0
APP_PORT=8080

# 自定义持久化数据目录与备份目录（可修改为独立数据盘，如 D:/dongdong-data）
DATA_DIR=$normDataDir
BACKUP_DIR=$normBackupDir

POSTGRES_USER=dongdong
POSTGRES_PASSWORD=$pgPass
POSTGRES_DB=dongdong_gantt

JWT_SECRET=$jwtSecret
PUBLIC_DOMAIN=$Domain
CORS_ORIGINS=
COOKIE_SECURE=
SEED_DEMO=$seedFlag
"@

[System.IO.File]::WriteAllText($envPath, $content, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "✅ 已生成强随机安全配置文件：$envPath"
Write-Host "   - DATA_DIR:          $absDataDir (postgres/ + uploads/)"
Write-Host "   - BACKUP_DIR:        $absBackupDir"
Write-Host "   - POSTGRES_PASSWORD: 32 位高强度随机密钥"
Write-Host "   - JWT_SECRET:        64 位高强度随机密钥 (256-bit)"
Write-Host "   - SEED_DEMO:         $seedFlag"
if ($Domain) {
    Write-Host "   - PUBLIC_DOMAIN:     $Domain"
}
