<#
.SYNOPSIS
  Switch to an agent branch and start the BeachTeams app for phone testing.

.DESCRIPTION
  Does what you otherwise type by hand after a requirement is implemented:
    1. git fetch + git switch agent/req-<N>   (or any branch name you pass)
    2. git pull --ff-only
    3. npm ci            (inside app/)
    4. npx expo start -c --tunnel   (inside app/)

  Run it from the project root (the folder this file lives in; it also works
  from anywhere because it changes to its own folder first).

.PARAMETER Branch
  A requirement/issue number (e.g. 6 -> agent/req-6) or a full branch name
  (e.g. main, or agent/req-6).

.PARAMETER SkipInstall
  Skip "npm ci" (use when package-lock.json did not change).

.PARAMETER NoTunnel
  Start Expo without --tunnel (same Wi-Fi only; --tunnel is the default
  because it is the variant that works on your phone).

.EXAMPLE
  .\run-branch.ps1 6
  .\run-branch.ps1 6 -SkipInstall
  .\run-branch.ps1 main
#>
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Branch,
    [switch]$SkipInstall,
    [switch]$NoTunnel
)

$ErrorActionPreference = 'Stop'

function Fail($msg) {
    Write-Host ""
    Write-Host "ERROR: $msg" -ForegroundColor Red
    exit 1
}

function Step($msg) {
    Write-Host ""
    Write-Host "==> $msg" -ForegroundColor Cyan
}

# Run an external command and stop the script if it fails.
function Run([string]$what, [scriptblock]$cmd) {
    & $cmd
    if ($LASTEXITCODE -ne 0) { Fail "$what failed (exit code $LASTEXITCODE)." }
}

# A plain number means an agent branch: 6 -> agent/req-6
if ($Branch -match '^\d+$') { $target = "agent/req-$Branch" } else { $target = $Branch }

$root = $PSScriptRoot
if (-not (Test-Path (Join-Path $root 'app\package.json'))) {
    Fail "app\package.json not found next to this script. Keep run-branch.ps1 in the project root."
}

Push-Location $root
try {
    Step "Checking working tree"
    $dirty = git status --porcelain --untracked-files=no
    if ($LASTEXITCODE -ne 0) { Fail "This is not a git repository." }
    if ($dirty) {
        Write-Host $dirty
        Fail "You have uncommitted changes (listed above). Commit or stash them, then run again."
    }

    Step "Fetching from origin"
    Run "git fetch" { git fetch origin --prune }

    Step "Switching to $target"
    Run "git switch $target" { git switch $target }

    Step "Pulling latest changes"
    # A freshly created local branch already tracks origin; ff-only never makes surprise merges.
    Run "git pull" { git pull --ff-only }

    Push-Location (Join-Path $root 'app')
    try {
        if ($SkipInstall) {
            Write-Host ""
            Write-Host "Skipping npm ci (-SkipInstall)." -ForegroundColor Yellow
        } else {
            Step "npm ci (in app/)"
            Run "npm ci" { npm ci }
        }

        $expoArgs = @('expo', 'start', '-c')
        if (-not $NoTunnel) { $expoArgs += '--tunnel' }

        Step ("npx " + ($expoArgs -join ' ') + "  (branch: $target)")
        Write-Host "Scan the QR code with Expo Go. Press Ctrl+C to stop." -ForegroundColor Green
        Run "expo start" { npx @expoArgs }
    }
    finally {
        Pop-Location
    }
}
finally {
    Pop-Location
}
