param(
  [string]$Version = '0.11.0',
  [string]$Run = '12',
  [switch]$VerifyPayloads,
  [string]$ExistingPortableFolder = ''
)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$series = ($Version -split '\.')[0..1] -join '.'
$report="release/BUILD-$series.txt"
$packageLog="qa/package$Run.log"
$installer="release/Aurex-PDF-Setup-$Version-x64.exe"
$portable="release/Aurex-PDF-$Version-x64.zip"
$python=(Resolve-Path '.\.venv\Scripts\python.exe').Path

function Test-ExtractedAurex([string]$Folder,[string]$Name) {
  $root=(Resolve-Path $Folder).Path
  $env:AUREX_APP=Join-Path $root 'Aurex PDF.exe'
  $env:AUREX_WORKER=Join-Path $root 'resources\engine\AurexEngine.exe'
  $env:AUREX_OCR=Join-Path $root 'resources\ocr'
  $env:AUREX_OFFICE=Join-Path $root 'resources\office'
  # On Windows PowerShell, native stderr redirected to a file is surfaced
  # as an ErrorRecord. unittest writes normal progress there.
  $previousPreference=$ErrorActionPreference
  try {
    $ErrorActionPreference='Continue'
    & $python -X utf8 tests/worker.py *> "qa/$Run-$Name-worker.log"
    if($LASTEXITCODE -ne 0){throw "$Name worker tests failed"}
    & node.exe tests/app.cjs $env:AUREX_APP *> "qa/$Run-$Name-app.log"
    if($LASTEXITCODE -ne 0){throw "$Name desktop tests failed"}
  } finally {$ErrorActionPreference=$previousPreference}
}

try {
  'Packaging in progress. Do not use partial archives.' | Set-Content $report
  $end=(Get-Date).AddHours(2)
  while ((Get-Date) -lt $end) {
    if (!(Test-Path $packageLog)) {
      Start-Sleep -Seconds 5
      continue
    }
    $log=Get-Content $packageLog -Tail 30
    if ($log -match 'ERR_ELECTRON_BUILDER|⨯|Error:') {throw "Packaging error. See $packageLog"}
    if ((Test-Path "$installer.blockmap") -and (Test-Path $portable)) {
      Start-Sleep -Seconds 8
      'Archives produced. Independent verification is running.' | Set-Content $report
      if($VerifyPayloads){
        $seven='C:\Program Files\7-Zip\7z.exe'
        if(!(Test-Path $seven)){throw '7-Zip is required for payload tests.'}
        $stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
        $zipDir="qa/portable-$Version-$stamp"
        $setupDir="qa/setup-$Version-$stamp"
        $payloadDir="qa/payload-$Version-$stamp"
        if($ExistingPortableFolder){
          $zipDir=$ExistingPortableFolder
          if(!(Test-Path (Join-Path $zipDir 'Aurex PDF.exe'))){throw 'Existing portable payload missing'}
        }else{
          & $seven x -y $portable "-o$zipDir" *> "qa/$Run-portable-extract.log"
          if($LASTEXITCODE -ne 0){throw 'Portable extraction failed'}
        }
        Test-ExtractedAurex $zipDir 'portable'
        & $seven x -y $installer "-o$setupDir" *> "qa/$Run-setup-extract.log"
        if($LASTEXITCODE -ne 0){throw 'Installer extraction failed'}
        $payload=Join-Path $setupDir '$PLUGINSDIR\app-64.7z'
        & $seven x -y $payload "-o$payloadDir" *> "qa/$Run-payload-extract.log"
        if($LASTEXITCODE -ne 0){throw 'Installer payload extraction failed'}
        Test-ExtractedAurex $payloadDir 'payload'
      }
      & $python tests/bundle.py *>"qa/bundle$Run.log"
      if ($LASTEXITCODE -ne 0) {throw "Archive verification failed. See qa/bundle$Run.log"}
      $details=if($VerifyPayloads){' Extracted portable and NSIS payload worker and desktop tests passed.'}else{''}
      "Archives produced. Source and portable ZIP CRCs checked. SHA256SUMS.txt written.$details The installer wizard was not tested." | Set-Content $report
      exit 0
    }
    Start-Sleep -Seconds 15
  }
  throw "Timed out waiting for packaging. See $packageLog"
} catch { $_.Exception.Message | Set-Content $report; exit 1 }
