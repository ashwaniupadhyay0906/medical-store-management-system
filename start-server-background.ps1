param(
  [Parameter(Mandatory=$true)][string]$AppDirectory,
  [int]$Port=3010
)
$ErrorActionPreference='Stop'
$pidFile=Join-Path $AppDirectory 'server.pid'
$logFile=Join-Path $AppDirectory 'server.log'
$errorFile=Join-Path $AppDirectory 'server-error.log'
if(Test-Path $pidFile){
  $existingId=(Get-Content $pidFile -Raw).Trim()
  $existingProcess=if($existingId){Get-Process -Id $existingId -ErrorAction SilentlyContinue}
  if($existingProcess){
    $correctPort=Get-NetTCPConnection -OwningProcess $existingProcess.Id -State Listen -ErrorAction SilentlyContinue | Where-Object {$_.LocalPort -eq $Port}
    if($correctPort){exit 0}
    Stop-Process -Id $existingProcess.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
  }
  Remove-Item $pidFile -Force
}
$nodePath=Join-Path $env:ProgramFiles 'nodejs\node.exe'
if(!(Test-Path $nodePath)){throw 'Node.js is not installed. Install Node.js LTS and run this file again.'}
$command='set "PORT='+$Port+'"&& "'+$nodePath+'" server.js'
$process=Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/c',$command -WorkingDirectory $AppDirectory -WindowStyle Hidden -RedirectStandardOutput $logFile -RedirectStandardError $errorFile -PassThru
$process.Id | Set-Content $pidFile -NoNewline
