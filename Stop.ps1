# Only stop Neon Drift in this checkout. Keep the database available.
$exe=Join-Path $PSScriptRoot 'Server\bin\neon.exe'
Get-Process -Name neon -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $exe } |
    Stop-Process
Write-Host 'Neon Drift stopped.'
