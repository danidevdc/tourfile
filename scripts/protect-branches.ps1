#Requires -Version 5.1
<#
.SYNOPSIS
    Aplica proteccion de ramas en GitHub para master y develop.

.DESCRIPTION
    Configura, de forma idempotente, la proteccion recomendada del repo:
    PR obligatorio, check "CI - Tests", sin force push, sin borrado y
    aprobaciones minimas. Usa `gh api` con PUT, por lo que se puede
    ejecutar varias veces y siempre deja el mismo estado.

    Requiere GitHub CLI instalado y autenticado:
        gh auth login
        gh auth status

.PARAMETER Owner
    Dueno u organizacion del repositorio. Default: danidevdc.

.PARAMETER Repo
    Nombre del repositorio. Default: tourfile.

.PARAMETER Branches
    Ramas a proteger. Default: master, develop.

.PARAMETER RequiredCheck
    Nombre exacto del check requerido. Default: "CI - Tests".
    Si GitHub lo muestra como "CI - Tests / test", usar ese valor.

.PARAMETER RequiredApprovals
    Aprobaciones minimas para el PR (0-6). Default: 1.

.PARAMETER RequireLinearHistory
    Exige historial lineal. Opcional; puede chocar con merges de release.

.PARAMETER DryRun
    Muestra el JSON que se enviaria, sin llamar a GitHub.

.EXAMPLE
    .\scripts\protect-branches.ps1

.EXAMPLE
    .\scripts\protect-branches.ps1 -DryRun

.EXAMPLE
    .\scripts\protect-branches.ps1 -RequireLinearHistory
#>
[CmdletBinding()]
param(
    [ValidateNotNullOrEmpty()]
    [string]$Owner = 'danidevdc',

    [ValidateNotNullOrEmpty()]
    [string]$Repo = 'tourfile',

    [ValidateNotNullOrEmpty()]
    [string[]]$Branches = @('master', 'develop'),

    [ValidateNotNullOrEmpty()]
    [string]$RequiredCheck = 'CI - Tests',

    [ValidateRange(0, 6)]
    [int]$RequiredApprovals = 1,

    [switch]$RequireLinearHistory,

    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step {
    param([string]$Message)
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host "    OK: $Message" -ForegroundColor Green
}

function Stop-WithError {
    param([string]$Message)
    Write-Host "ERROR: $Message" -ForegroundColor Red
    exit 1
}

# --- Validaciones de entorno -------------------------------------------------
if (-not $DryRun) {
    $ghCommand = Get-Command gh -ErrorAction SilentlyContinue
    if (-not $ghCommand) {
        Stop-WithError "GitHub CLI (gh) no esta instalado. Instalalo desde https://cli.github.com/ y ejecuta: gh auth login"
    }

    gh auth status 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError "GitHub CLI no esta autenticado. Ejecuta: gh auth login"
    }
}

if ($Branches.Count -eq 0) {
    Stop-WithError "Debes indicar al menos una rama con -Branches."
}

$repoFullName = "$Owner/$Repo"
$failed = $false

Write-Step "Repositorio: $repoFullName"
Write-Step "Ramas: $($Branches -join ', ')"
Write-Step "Check requerido: $RequiredCheck"
Write-Step "Aprobaciones minimas: $RequiredApprovals"
Write-Step "Historial lineal: $([bool]$RequireLinearHistory)"
if ($DryRun) {
    Write-Host "    MODO DRY RUN: no se aplicaran cambios." -ForegroundColor Yellow
}

foreach ($branch in $Branches) {
    Write-Step "Rama '$branch'"

    if (-not $DryRun) {
        # Verificar que la rama exista antes de aplicar la proteccion.
        gh api "repos/$repoFullName/branches/$branch" --silent 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Host "    ERROR: la rama '$branch' no existe o no es accesible." -ForegroundColor Red
            $failed = $true
            continue
        }
    }

    $payload = [ordered]@{
        required_status_checks = [ordered]@{
            strict   = $true
            contexts = @($RequiredCheck)
        }
        enforce_admins = $true
        required_pull_request_reviews = [ordered]@{
            dismiss_stale_reviews           = $true
            require_code_owner_reviews      = $false
            required_approving_review_count = $RequiredApprovals
            require_last_push_approval      = $false
        }
        restrictions = $null
        required_linear_history = [bool]$RequireLinearHistory
        allow_force_pushes = $false
        allow_deletions = $false
        block_creations = $false
        required_conversation_resolution = $true
        lock_branch = $false
        allow_fork_syncing = $false
    }

    $json = $payload | ConvertTo-Json -Depth 10 -Compress

    if ($DryRun) {
        Write-Host $json
        continue
    }

    $json | gh api --method PUT "repos/$repoFullName/branches/$branch/protection" --input - | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "    ERROR: GitHub rechazo la proteccion de '$branch' (revisa permisos de admin y el plan del repo)." -ForegroundColor Red
        $failed = $true
        continue
    }

    # Verificar lectura de la configuracion aplicada.
    gh api "repos/$repoFullName/branches/$branch/protection" 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "    ADVERTENCIA: se envio la configuracion, pero no se pudo verificar la lectura." -ForegroundColor Yellow
        $failed = $true
        continue
    }

    Write-Ok "'$branch' protegida: PR obligatorio, '$RequiredCheck', sin force push, sin borrado."
}

if ($failed) {
    Write-Host ""
    Write-Host "Termino con errores. Revisa los mensajes anteriores." -ForegroundColor Red
    exit 1
}

Write-Host ""
if ($DryRun) {
    Write-Host "Dry run completado. No se modifico GitHub." -ForegroundColor Green
} else {
    Write-Host "Proteccion aplicada y verificada en: $($Branches -join ', ')." -ForegroundColor Green
}
exit 0
