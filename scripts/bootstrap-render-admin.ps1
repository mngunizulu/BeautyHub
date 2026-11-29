#Requires -Version 7.0
<#
.SYNOPSIS
Runs the audited first-administrator bootstrap against the Render preview database.
#>

$ErrorActionPreference = 'Stop'
$sql = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'bootstrap-platform-admin.sql')).Path
$clerkId = (Read-Host 'Verified Clerk User ID (user_...)').Trim()
if ($clerkId -notmatch '^user_[A-Za-z0-9]+$') {
    throw 'Enter the User ID from the Clerk Development dashboard.'
}

try {
    $env:BEAUTYHUB_RENDER_BOOTSTRAP_CLERK_ID = $clerkId
    $env:BEAUTYHUB_RENDER_BOOTSTRAP_DB_URL = (Read-Host 'Render External Database URL' -MaskInput).Trim()
    if ($env:BEAUTYHUB_RENDER_BOOTSTRAP_DB_URL -notmatch '^postgres(ql)?://') {
        throw 'Enter the External Database URL from the Render preview database.'
    }

    $dockerArgs = @(
        'run', '--rm',
        '-e', 'BEAUTYHUB_RENDER_BOOTSTRAP_CLERK_ID',
        '-e', 'BEAUTYHUB_RENDER_BOOTSTRAP_DB_URL',
        '-e', 'PGSSLMODE=require',
        '--mount', "type=bind,source=$sql,target=/bootstrap.sql,readonly",
        'postgres:17', 'sh', '-c',
        'exec psql -X --dbname="$BEAUTYHUB_RENDER_BOOTSTRAP_DB_URL" -v ON_ERROR_STOP=1 -v "clerk_user_id=$BEAUTYHUB_RENDER_BOOTSTRAP_CLERK_ID" -f /bootstrap.sql'
    )
    & docker @dockerArgs
    if ($LASTEXITCODE -ne 0) {
        throw 'BeautyHub administrator bootstrap did not complete.'
    }
    Write-Output 'Bootstrap committed. Open BeautyHub and refresh Plattformübersicht.'
} finally {
    Remove-Item Env:BEAUTYHUB_RENDER_BOOTSTRAP_CLERK_ID, Env:BEAUTYHUB_RENDER_BOOTSTRAP_DB_URL -ErrorAction SilentlyContinue
}
