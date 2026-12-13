param(
    [string]$Domain = "",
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

$alnum = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
$hex   = "0123456789abcdef"

$pgPass    = New-RandomToken -Length 32 -Alphabet $alnum
$jwtSecret = New-RandomToken -Length 64 -Alphabet $hex
$seedFlag  = if ($Demo) { "true" } else { "false" }

$content = @"
# 自动生成的安全配置（禁止提交到 Git 仓库）
APP_BIND_HOST=0.0.0.0
APP_PORT=8080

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
Write-Host "   - POSTGRES_PASSWORD: 32 位高强度随机密钥"
Write-Host "   - JWT_SECRET: 64 位高强度随机密钥 (256-bit)"
Write-Host "   - SEED_DEMO: $seedFlag"
if ($Domain) {
    Write-Host "   - PUBLIC_DOMAIN: $Domain（可用 docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build 启动自动 HTTPS）"
}
