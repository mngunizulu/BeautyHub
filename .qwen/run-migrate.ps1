$env:DATABASE_URL = "postgresql://beautyhub:beautyhub-local-only@127.0.0.1:15432/beautyhub"
$env:NODE_ENV = "development"
Set-Location C:\Users\User\Documents\BeautyHub-local
pnpm --filter @workspace/db run migrate:dev
$code = $LASTEXITCODE
Write-Output ("MIGRATE_EXIT=" + $code)
if ($code -ne 0) { exit 1 }
