#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$clerkId = (Read-Host 'Verified, dedicated Clerk Development user ID').Trim()
$expectedHost = (Read-Host 'External hostname shown on the Render preview database page').Trim()
$expectedDatabase = (Read-Host 'Database name shown on the same preview database page').Trim()
if ($clerkId -cnotmatch '^user_[A-Za-z0-9]{1,120}$' -or
    $expectedHost -cnotmatch '^dpg-[a-z0-9-]+\.[a-z0-9-]+-postgres\.render\.com$' -or
    $expectedDatabase -cnotmatch '^[A-Za-z0-9_][A-Za-z0-9_-]*$') {
    throw 'Check the Clerk ID, external Render hostname and database name.'
}
$confirmation = Read-Host "Type PREVIEW to grant one owner in $expectedDatabase on $expectedHost"
if ($confirmation -cne 'PREVIEW') { throw 'Preview owner setup cancelled.' }

$previewConnection = (Read-Host 'External connection URL from that preview database' -MaskInput).Trim()
$clerkTestSecret = (Read-Host 'Clerk Development secret matching the preview service' -MaskInput).Trim()
$root = Split-Path -Parent $PSScriptRoot
$start = [System.Diagnostics.ProcessStartInfo]::new()
$start.FileName = (Get-Command node -CommandType Application).Source
$start.WorkingDirectory = $root
$start.UseShellExecute = $false
$start.Environment['DATABASE_URL'] = $previewConnection
$start.Environment['CLERK_SECRET_KEY'] = $clerkTestSecret
foreach ($value in @('--import', './lib/db/node_modules/tsx/dist/loader.mjs', './lib/db/src/bootstrap-platform-owner.ts',
    $clerkId, '--render-preview', $expectedHost, $expectedDatabase)) {
    $start.ArgumentList.Add($value)
}
try {
    $process = [System.Diagnostics.Process]::Start($start)
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw 'Preview owner setup did not complete.' }
} finally {
    $start.Environment.Remove('DATABASE_URL') | Out-Null
    $start.Environment.Remove('CLERK_SECRET_KEY') | Out-Null
    Clear-Variable previewConnection, clerkTestSecret -ErrorAction SilentlyContinue
}
