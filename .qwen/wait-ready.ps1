$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  $out = docker exec beautyhub-test pg_isready -U beautyhub -d beautyhub 2>&1
  if ($out -like '*accepting connections*') { $ok = $true }
  if ($ok) { break }
  if ($i -lt 28) { Start-Sleep -Milliseconds 1500 }
}
if ($ok) { Write-Output 'READY' } else { Write-Output 'NOT READY' }
