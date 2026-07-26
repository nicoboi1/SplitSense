# SplitSense — portable ZIP packaging.
#
#   powershell -ExecutionPolicy Bypass -File scripts\package.ps1
#
# Produces releases\SplitSense-<date>.zip containing source, contract, tests,
# scripts, README, env templates, lockfile and deployment metadata — and never
# .env, private keys, node_modules, dist, .git, .vercel, caches or artifacts.
# Verifies the archive after creation and prints its path, size and SHA-256.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$stamp = Get-Date -Format "yyyy-MM-dd"
$releaseDir = Join-Path $root "releases"
$zipPath = Join-Path $releaseDir "SplitSense-$stamp.zip"
$staging = Join-Path $env:TEMP "splitsense-pkg-$(Get-Random)"

# Paths that must never be packaged.
$blocked = @(
  '\.env$', '\.env\.local$', '\.venv', 'node_modules', '\\dist\\', '\.git\\',
  '\.vercel', '__pycache__', '\.pytest_cache', '\.gen-test-accounts\.json$',
  'artifacts\\', 'releases\\', '\.zip$', '\.log$'
)

function Test-Blocked($relPath) {
  foreach ($p in $blocked) { if ($relPath -match $p) { return $true } }
  return $false
}

Write-Host "Staging files..."
New-Item -ItemType Directory -Force -Path $staging | Out-Null

$include = @(
  "contracts", "tests", "docs", "scripts",
  "README.md", "requirements.txt", ".env.example", ".gitignore", ".gitattributes",
  "pytest.ini"
)
if (Test-Path "deployment.json") { $include += "deployment.json" }

foreach ($item in $include) {
  if (-not (Test-Path $item)) { continue }
  $dest = Join-Path $staging $item
  if ((Get-Item $item).PSIsContainer) {
    Copy-Item $item -Destination $dest -Recurse -Force
  } else {
    Copy-Item $item -Destination $dest -Force
  }
}

# web/ needs selective copying (skip node_modules, dist, .env.local)
$webSrc = Join-Path $root "web"
$webDst = Join-Path $staging "web"
New-Item -ItemType Directory -Force -Path $webDst | Out-Null
Get-ChildItem -Path $webSrc -Recurse -File -Force | ForEach-Object {
  $rel = $_.FullName.Substring($webSrc.Length + 1)
  if ($rel -eq "README.md") { return }  # Vite scaffold readme, not ours
  if (Test-Blocked "web\$rel") { return }
  $target = Join-Path $webDst $rel
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
  Copy-Item $_.FullName -Destination $target -Force
}

# Purge anything blocked that slipped through the recursive copies.
Get-ChildItem -Path $staging -Recurse -Force | Sort-Object FullName -Descending | ForEach-Object {
  $rel = $_.FullName.Substring($staging.Length + 1)
  if (Test-Blocked $rel) { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}

# Hard stop: refuse to package anything that looks like a private key.
$leaks = Get-ChildItem -Path $staging -Recurse -File |
  Where-Object { $_.Extension -notin @('.png', '.jpg', '.ico', '.woff', '.woff2') } |
  Select-String -Pattern 'ACCOUNT_PRIVATE_KEY\s*=\s*0x[0-9a-fA-F]{64}' -List
if ($leaks) {
  Write-Error "Refusing to package: private key material found in $($leaks.Path)"
  exit 1
}

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path (Join-Path $staging "*") -DestinationPath $zipPath -CompressionLevel Optimal

# ---- verify -----------------------------------------------------------------
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
# Windows PowerShell's Compress-Archive writes backslash separators; normalize
# so the checks below are portable.
$names = $zip.Entries | ForEach-Object { $_.FullName -replace '\\', '/' }
$zip.Dispose()

$required = @(
  "README.md", "requirements.txt", ".env.example", ".gitattributes",
  "contracts/splitsense.py", "docs/ARCHITECTURE.md",
  "web/package.json", "web/package-lock.json", "web/vercel.json",
  "web/.env.example", "web/src/App.tsx", "pytest.ini",
  "tests/integration/test_deployed_state.py",
  "web/scripts/deploy.mjs", "web/scripts/seed.mjs",
  "tests/direct/test_splitsense.py", "tests/integration/test_bradbury.py"
)
$missing = $required | Where-Object { $names -notcontains $_ }
$forbidden = $names | Where-Object {
  $_ -match '(^|/)\.env$' -or $_ -match 'node_modules/' -or $_ -match '(^|/)dist/' -or
  $_ -match '\.venv/' -or $_ -match '__pycache__' -or $_ -match '\.gen-test-accounts'
}

Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue

if ($missing) { Write-Error "Missing from archive: $($missing -join ', ')"; exit 1 }
if ($forbidden) { Write-Error "Blocked files present: $($forbidden -join ', ')"; exit 1 }

$info = Get-Item $zipPath
$hash = (Get-FileHash $zipPath -Algorithm SHA256).Hash

Write-Host ""
Write-Host "Archive verified."
Write-Host "  Path:    $($info.FullName)"
Write-Host "  Size:    $([math]::Round($info.Length / 1MB, 2)) MB ($($info.Length) bytes)"
Write-Host "  Files:   $($names.Count)"
Write-Host "  SHA-256: $hash"
