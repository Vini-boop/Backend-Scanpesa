$base = "http://localhost:5000"
$h = @{"Content-Type"="application/json"}

Write-Host ""
Write-Host "============================================"
Write-Host "  SCANPESA END-TO-END TEST"
Write-Host "============================================"

# Use unique IDs per run to avoid "already registered" conflicts
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$tillId    = "T$ts"
$paybillId = "P$ts"
$phoneId   = "0733$(($ts % 1000000).ToString().PadLeft(6,'0'))"

# 1. Register merchant
$reg = Invoke-RestMethod "$base/merchants/register" -Method POST -Headers $h `
  -Body ("{`"businessName`":`"Mama Mboga`",`"accountType`":`"till`",`"accountId`":`"$tillId`",`"phone`":`"0722000111`"}")
Write-Host "[1] Register:          success=$($reg.success) | id=$($reg.merchantId) | code=$($reg._devCode)"

# 2. Verify merchant
$ver = Invoke-RestMethod "$base/merchants/verify" -Method POST -Headers $h `
  -Body ("{`"merchantId`":`"" + $reg.merchantId + "`",`"code`":`"" + $reg._devCode + "`"}")
Write-Host "[2] Verify:            $($ver.message)"

# 3. Lookup verified merchant
$lk = Invoke-RestMethod "$base/merchants/lookup/$tillId"
Write-Host "[3] Lookup:            verified=$($lk.verified) | status=$($lk.merchant.status)"

# 4. Generate QR for verified account
$qr = Invoke-RestMethod "$base/qr/generate" -Method POST -Headers $h `
  -Body ("{`"qrType`":`"static`",`"merchant`":`"Mama Mboga`",`"accountType`":`"till`",`"accountId`":`"$tillId`",`"expiry`":`"never`"}")
Write-Host "[4] QR Generate:       success=$($qr.success) | sig=$($qr.payload.sig.Substring(0,20))..."

# 5. Verify the QR token
$qrv = Invoke-RestMethod "$base/qr/verify" -Method POST -Headers $h `
  -Body ("{`"token`":`"" + $qr.token + "`"}")
Write-Host "[5] QR Verify:         valid=$($qrv.valid) | merchant=$($qrv.merchant) | accountId=$($qrv.accountId)"

# 6. Block unverified account
try {
  Invoke-RestMethod "$base/qr/generate" -Method POST -Headers $h `
    -Body '{"qrType":"static","merchant":"Scammer","accountType":"till","accountId":"000000","expiry":"never"}' | Out-Null
  Write-Host "[6] Block unverified:  FAILED (should have been blocked)"
} catch {
  Write-Host "[6] Block unverified:  CORRECT - 403 returned"
}

# 7. Wrong verification code
$r2 = Invoke-RestMethod "$base/merchants/register" -Method POST -Headers $h `
  -Body '{"businessName":"Bad Actor","accountType":"till","accountId":"111111","phone":"0700000000"}'
try {
  Invoke-RestMethod "$base/merchants/verify" -Method POST -Headers $h `
    -Body ("{`"merchantId`":`"" + $r2.merchantId + "`",`"code`":`"000000`"}")  | Out-Null
  Write-Host "[7] Wrong code:        FAILED (should have been rejected)"
} catch {
  Write-Host "[7] Wrong code:        CORRECT - 400 returned"
}

# 8. Dynamic QR with fixed amount
$dqr = Invoke-RestMethod "$base/qr/generate" -Method POST -Headers $h `
  -Body ("{`"qrType`":`"dynamic`",`"merchant`":`"Mama Mboga`",`"accountType`":`"till`",`"accountId`":`"$tillId`",`"amount`":500,`"expiry`":`"30min`"}")
Write-Host "[8] Dynamic QR:        success=$($dqr.success) | amount=$($dqr.payload.amount) | type=$($dqr.payload.qrType)"

# 9. Paybill merchant
$pb = Invoke-RestMethod "$base/merchants/register" -Method POST -Headers $h `
  -Body ("{`"businessName`":`"City Water`",`"accountType`":`"paybill`",`"accountId`":`"$paybillId`",`"phone`":`"0711222333`"}")
Invoke-RestMethod "$base/merchants/verify" -Method POST -Headers $h `
  -Body ("{`"merchantId`":`"" + $pb.merchantId + "`",`"code`":`"" + $pb._devCode + "`"}") | Out-Null
$pbqr = Invoke-RestMethod "$base/qr/generate" -Method POST -Headers $h `
  -Body ("{`"qrType`":`"static`",`"merchant`":`"City Water`",`"accountType`":`"paybill`",`"accountId`":`"$paybillId`",`"account`":`"ACC001`",`"expiry`":`"6m`"}")
Write-Host "[9] Paybill QR:        success=$($pbqr.success) | accountType=$($pbqr.payload.accountType)"

# 10. Send Money merchant
$sm = Invoke-RestMethod "$base/merchants/register" -Method POST -Headers $h `
  -Body ("{`"businessName`":`"John Delivery`",`"accountType`":`"sendmoney`",`"accountId`":`"$phoneId`",`"phone`":`"$phoneId`"}")
Invoke-RestMethod "$base/merchants/verify" -Method POST -Headers $h `
  -Body ("{`"merchantId`":`"" + $sm.merchantId + "`",`"code`":`"" + $sm._devCode + "`"}") | Out-Null
$smqr = Invoke-RestMethod "$base/qr/generate" -Method POST -Headers $h `
  -Body ("{`"qrType`":`"static`",`"merchant`":`"John Delivery`",`"accountType`":`"sendmoney`",`"accountId`":`"$phoneId`",`"expiry`":`"never`"}")
Write-Host "[10] Send Money QR:    success=$($smqr.success) | accountType=$($smqr.payload.accountType)"

Write-Host "============================================"
Write-Host "  DONE"
Write-Host "============================================"
Write-Host ""
