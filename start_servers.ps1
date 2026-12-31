# Start all three PulseDesk servers in background
Set-Location "C:\Users\Himanshu singh\Downloads\swift\pulsedesk\pulsedesk"

# Server 1
Write-Host "Starting API server..."
$serverProcess = Start-Process -FilePath "npm" -ArgumentList "run dev:server" -PassThru -WindowStyle Hidden
Write-Host "API server PID: $($serverProcess.Id)"

# Server 2  
Write-Host "Starting Web server..."
$webProcess = Start-Process -FilePath "npm" -ArgumentList "run dev:web" -PassThru -WindowStyle Hidden
Write-Host "Web server PID: $($webProcess.Id)"

# Server 3
Write-Host "Starting Mobile server..."
$mobileProcess = Start-Process -FilePath "npm" -ArgumentList "run dev:mobile" -PassThru -WindowStyle Hidden
Write-Host "Mobile server PID: $($mobileProcess.Id)"

Write-Host "All servers started. Press Ctrl+C to stop."
# Keep script running
Do {
  Start-Sleep -Seconds 5
} Until ($false -eq $true)