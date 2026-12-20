param(
  [string]$TargetDir = "$env:USERPROFILE\.gemini\config\plugins\trailboard"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path (Join-Path $RepoRoot "dist\server.mjs")) -or -not (Test-Path (Join-Path $RepoRoot "dist\index.html")) -or -not (Test-Path (Join-Path $RepoRoot "sidecars\board\main.mjs"))) {
  Write-Error "未找到构建产物（dist\server.mjs / dist\index.html / sidecars\board\main.mjs），请先运行 npm run build。"
  exit 1
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $TargetDir "dist") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $TargetDir "sidecars\board") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $TargetDir "assets") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $TargetDir "skills\trailboard\references") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $TargetDir "apps-script") | Out-Null

Copy-Item -Force (Join-Path $RepoRoot "plugin.json") $TargetDir
Copy-Item -Force (Join-Path $RepoRoot "mcp_config.json") $TargetDir
Copy-Item -Force (Join-Path $RepoRoot "README.md") $TargetDir
Copy-Item -Force (Join-Path $RepoRoot "README.zh-CN.md") $TargetDir
Copy-Item -Force (Join-Path $RepoRoot "LICENSE") $TargetDir
Copy-Item -Force (Join-Path $RepoRoot "dist\server.mjs") (Join-Path $TargetDir "dist")
Copy-Item -Force (Join-Path $RepoRoot "dist\index.html") (Join-Path $TargetDir "dist")
Copy-Item -Force (Join-Path $RepoRoot "sidecars\board\sidecar.json") (Join-Path $TargetDir "sidecars\board")
Copy-Item -Force (Join-Path $RepoRoot "sidecars\board\main.mjs") (Join-Path $TargetDir "sidecars\board")
Copy-Item -Force (Join-Path $RepoRoot "assets\logo.svg") (Join-Path $TargetDir "assets")
Copy-Item -Force (Join-Path $RepoRoot "skills\trailboard\SKILL.md") (Join-Path $TargetDir "skills\trailboard")
Copy-Item -Force (Join-Path $RepoRoot "skills\trailboard\references\product.md") (Join-Path $TargetDir "skills\trailboard\references")
Copy-Item -Force (Join-Path $RepoRoot "apps-script\Code.gs") (Join-Path $TargetDir "apps-script")
Copy-Item -Force (Join-Path $RepoRoot "apps-script\DEPLOY_GUIDE.md") (Join-Path $TargetDir "apps-script")

Write-Host "已成功安装 Trailboard 插件到: $TargetDir" -ForegroundColor Green
