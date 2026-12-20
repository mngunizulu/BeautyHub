$env:DATABASE_URL = "postgresql://beautyhub:beautyhub-local-only@127.0.0.1:15432/beautyhub"
$env:NODE_ENV = "development"
Set-Location C:\Users\User\Documents\BeautyHub-local
Write-Host "=== FULL TEST SUITE START ==="
$out = & pnpm --filter @workspace/api-server test 2>&1
$code = $LASTEXITCODE
Write-Host "=== FULL TEST SUITE DONE exit=$code ==="
$out | Out-File -FilePath .qwen\test-full.log -Encoding UTF8
Write-Output ("TEST_EXIT=" + $code)
if ($code -ne 0) { exit 1 }
exit 0
