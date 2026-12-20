Set-Location C:\Users\User\Documents\BeautyHub-local
$out = & powershell -NoProfile -Command "echo hello_from_powershell"
$code = $LASTEXITCODE
$out | Out-File -FilePath .qwen\diag1.log -Encoding utf8
Write-Host "CAPTURED=[$out]"
Write-Host "EXIT=$code"
