$env:DATABASE_URL = "postgresql://beautyhub:beautyhub-local-only@127.0.0.1:15432/beautyhub"
$env:NODE_ENV = "development"
Set-Location C:\Users\User\Documents\BeautyHub-local
pnpm --filter @workspace/api-server test artifacts/api-server/src/routes/stage2.test.ts 2>&1 | Tee-Object -FilePath .qwen\test-stage2.log
$code = $LASTEXITCODE
Write-Output ("TEST_EXIT=" + $code)
if ($code -ne 0) { exit 1 }
