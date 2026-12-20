$env:DATABASE_URL = "postgresql://beautyhub:beautyhub-local-only@127.0.0.1:15432/beautyhub"
$env:NODE_ENV = "development"
Set-Location C:\Users\User\Documents\BeautyHub-local
pnpm --filter @workspace/db run seed:dev
$code = $LASTEXITCODE
Write-Output ("SEED_EXIT=" + $code)
if ($code -ne 0) { exit 1 }
