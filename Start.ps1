param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot 'Server')
function Test-NeonPort([int]$Port) {
    $socket = New-Object Net.Sockets.TcpClient
    try { $socket.Connect('127.0.0.1',$Port); return $true }
    catch { return $false }
    finally { $socket.Dispose() }
}
$port=17860
if ($env:NEON_ADDR) { $port=[int]($env:NEON_ADDR.Split(':')[-1]) }
$url="http://127.0.0.1:$port/"
if (!$env:NEON_MONGO -and !(Test-NeonPort 27018)) {
    $homeDir=Join-Path $env:LOCALAPPDATA 'NeonDrift'
    $mongo=Join-Path $homeDir 'mongod.exe'
    if (!(Test-Path -LiteralPath $mongo)) { $mongo=(Get-Command mongod.exe -ErrorAction Stop).Source }
    New-Item -ItemType Directory -Force (Join-Path $homeDir 'data') | Out-Null
    Start-Process -FilePath $mongo -WindowStyle Hidden -WorkingDirectory $homeDir -ArgumentList '--dbpath data --logpath mongo.log --logappend --bind_ip 127.0.0.1 --port 27018'
    for($i=0;$i -lt 60 -and !(Test-NeonPort 27018);$i++){Start-Sleep -Milliseconds 250}
    if (!(Test-NeonPort 27018)) { throw "MongoDB failed to start. Check $homeDir\mongo.log" }
}
if (!(Test-NeonPort $port)) {
    go build -o bin/neon.exe .
    if ($LASTEXITCODE) {throw "Go build failed"}
    Start-Process -FilePath (Join-Path $PWD 'bin/neon.exe') -WorkingDirectory $PWD -WindowStyle Hidden -ArgumentList 'race_server 1'
    for($i=0;$i -lt 40 -and !(Test-NeonPort $port);$i++){Start-Sleep -Milliseconds 250}
}
if ((Invoke-WebRequest -UseBasicParsing ($url+'race.proto')).Content -notmatch 'C2SRace') {
    throw "Port $port is in use by a different service."
}
Write-Host "Neon Drift $url"
if (!$NoBrowser) {Start-Process $url -WindowStyle Hidden}
