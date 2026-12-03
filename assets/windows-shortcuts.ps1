# 라온예배송출 바로가기(아이콘) 만들기 — 윈도우용 (만든 사람: 쉬운목사 이광복)
#   배포 폴더: 라온예배송출\icon\make-shortcuts.ps1  (아이콘: 같은 폴더의 worship-caster.ico)
#   '라온예배송출 실행.cmd' 가 켤 때마다 조용히 부름 → 시작 메뉴는 늘, 바탕화면은 처음 한 번만 만듦
#   '바탕화면 아이콘 만들기.cmd' 는 -Desktop 으로 부름 → 바탕화면 아이콘을 언제나 다시 만듦
# 이 파일은 한글이 있어 UTF-8(BOM 있음)으로 저장해야 윈도우 PowerShell 5.1 에서 글자가 깨지지 않음
# 실패해도 라온예배송출은 그대로 켜짐 (끝 코드만 1)
param([switch]$Desktop)
$ErrorActionPreference = 'Stop'

$root   = Split-Path -Parent $PSScriptRoot                 # 라온예배송출 폴더
$target = Join-Path $root '라온예배송출 실행.cmd'
$icon   = Join-Path $PSScriptRoot 'worship-caster.ico'
$name   = '라온예배송출.lnk'
$mark   = Join-Path $env:APPDATA 'WorshipCaster\desktop-shortcut-made.txt'   # 바탕화면 아이콘을 한 번 만들었다는 표시

if (-not (Test-Path -LiteralPath $target) -or -not (Test-Path -LiteralPath $icon)) { exit 1 }
$shell = New-Object -ComObject WScript.Shell

function Save-Link([string]$path) {
  $l = $shell.CreateShortcut($path)
  $l.TargetPath = $target
  $l.WorkingDirectory = $root
  $l.IconLocation = "$icon,0"
  $l.WindowStyle = 7                                      # 명령 창은 작게(최소화)
  $l.Description = '라온예배송출 — 예배 자막 송출'
  $l.Save()
}

$ok = $true
# 시작 메뉴: 켤 때마다 지금 폴더로 맞춤 (폴더를 옮겨도 따라감)
try { Save-Link (Join-Path ([Environment]::GetFolderPath('Programs')) $name) } catch { $ok = $false }
# 바탕화면: 처음 한 번만 (일부러 지운 분께 다시 만들지 않음). 이미 있으면 지금 폴더로 맞춤. -Desktop 이면 언제나 만듦
try {
  $deskDir = [Environment]::GetFolderPath('Desktop')     # OneDrive 로 옮겨진 바탕화면도 찾음
  $desk = Join-Path $deskDir $name
  if ($Desktop -or (Test-Path -LiteralPath $desk) -or -not (Test-Path -LiteralPath $mark)) {
    Save-Link $desk
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $mark) | Out-Null
    Set-Content -LiteralPath $mark -Value (Get-Date -Format s) -Encoding ASCII
  }
} catch { $ok = $false }

if (-not $ok) { exit 1 }
exit 0
