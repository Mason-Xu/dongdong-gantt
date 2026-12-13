param(
    [switch]$RebuildImages
)
$ErrorActionPreference = "Stop"

$rootDir = Resolve-Path (Join-Path $PSScriptRoot "..")
$releaseRoot = Join-Path $rootDir "release"
$stageDir = Join-Path $releaseRoot "dongdong-gantt-deploy"
$zipFile = Join-Path $releaseRoot "dongdong-gantt-deploy-amd64.zip"

Set-Location $rootDir

if ($RebuildImages) {
    Write-Host "==> [1/4] 重新构建 linux/amd64 生产镜像..."
    docker compose build
    if ($LASTEXITCODE -ne 0) { throw "docker compose build 失败" }
}

Write-Host "==> [2/4] 准备发布目录结构：$stageDir"
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "deploy") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "scripts") | Out-Null

Copy-Item (Join-Path $rootDir "deploy\docker-compose.release.yml") (Join-Path $stageDir "docker-compose.release.yml")
Copy-Item (Join-Path $rootDir "docker-compose.prod.yml")           (Join-Path $stageDir "docker-compose.prod.yml")
Copy-Item (Join-Path $rootDir "deploy\Caddyfile")                  (Join-Path $stageDir "deploy\Caddyfile")
Copy-Item (Join-Path $rootDir ".env.example")                      (Join-Path $stageDir ".env.example")
Copy-Item (Join-Path $rootDir "docs\DEPLOY.md")                    (Join-Path $stageDir "DEPLOY.md")

# Normalize Linux shell scripts to LF line endings so they run cleanly on any Linux server
foreach ($scriptName in @("init-env.sh", "backup.sh", "restore.sh")) {
    $src = Join-Path $rootDir "scripts\$scriptName"
    $dst = Join-Path $stageDir "scripts\$scriptName"
    $text = [System.IO.File]::ReadAllText($src, [System.Text.Encoding]::UTF8).Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText($dst, $text, (New-Object System.Text.UTF8Encoding($false)))
}

# Also normalize Caddyfile and compose YAML to LF
foreach ($rel in @("docker-compose.release.yml", "docker-compose.prod.yml", "deploy\Caddyfile", ".env.example")) {
    $p = Join-Path $stageDir $rel
    $text = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8).Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "==> [3/4] 导出并 gzip 压缩全套 4 个离线 Docker 镜像 (backend + frontend + postgres:16-alpine + caddy:2-alpine)..."
$tarPath = Join-Path $stageDir "dongdong-gantt-images-amd64.tar"
$gzPath  = Join-Path $stageDir "dongdong-gantt-images-amd64.tar.gz"

docker save -o $tarPath dongdong-gantt-backend:latest dongdong-gantt-frontend:latest postgres:16-alpine caddy:2-alpine
if ($LASTEXITCODE -ne 0) { throw "docker save 导出镜像失败" }

# Stream-compress .tar -> .tar.gz using .NET GZipStream (native PowerShell, zero external gzip dependency)
$inStream  = [System.IO.File]::OpenRead($tarPath)
$outStream = [System.IO.File]::Create($gzPath)
$gzStream  = New-Object System.IO.Compression.GZipStream($outStream, [System.IO.Compression.CompressionLevel]::Optimal)
try {
    $inStream.CopyTo($gzStream)
} finally {
    $gzStream.Dispose()
    $outStream.Dispose()
    $inStream.Dispose()
}
Remove-Item -Force $tarPath

$imgSizeMb = [Math]::Round((Get-Item $gzPath).Length / 1MB, 1)
Write-Host "    离线镜像包导出完成：$gzPath (${imgSizeMb} MB)"

Write-Host "==> [4/4] 打包完整一键发布包 ZIP..."
if (Test-Path $zipFile) { Remove-Item -Force $zipFile }
# Use Store/NoCompression for outer ZIP since inner .tar.gz is already gzip-compressed (fast & clean)
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDir, $zipFile, [System.IO.Compression.CompressionLevel]::Fastest, $false)

$zipSizeMb = [Math]::Round((Get-Item $zipFile).Length / 1MB, 1)
Write-Host "✅ 发布包生成成功！"
Write-Host "   - 完整发布压缩包（直接上传服务器解压）：$zipFile (${zipSizeMb} MB)"
Write-Host "   - 展开目录：$stageDir"
Write-Host "   - 离线镜像包：$gzPath (${imgSizeMb} MB)"
Write-Host "   - 部署手册：$(Join-Path $stageDir 'DEPLOY.md')"
