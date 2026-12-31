param([switch]$Publish)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$tag = "v$version"
$repo = 'https://api.github.com/repos/yazan1806/aurex-pdf'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'
$credential = "protocol=https`nhost=github.com`n`n" | git credential fill
$token = ($credential -match '^password=') -replace '^password=', ''
if (!$token) { throw 'Sign in with Git Credential Manager first.' }
$headers = @{ Authorization = "Bearer $token"; 'User-Agent' = 'Aurex-release' }
$commit = git rev-parse HEAD
if ((git ls-remote origin refs/heads/main) -notmatch "^$commit\s") { throw 'Push the release commit to main first.' }
if (git status --porcelain) { throw 'Commit the release sources first.' }
$keyFile = Join-Path $env:LOCALAPPDATA 'AurexReleaseKeys/updates.dpapi'
Add-Type -AssemblyName System.Security
$key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyFile), $null, 'CurrentUser')
[Convert]::ToBase64String($key) | node tests/sign-release.cjs
if ($LASTEXITCODE) { throw 'Release signing failed.' }
$assets = @("Aurex-PDF-$version-source.zip", 'SHA256SUMS.txt', 'update.json','update.sig',
    "Aurex-PDF-Setup-$version-x64.exe", "Aurex-PDF-$version-x64.zip")
$hashes = @{}
foreach ($file in $assets) {
    $item = Get-Item "release/$file"
    if ($item.Length -ge 2GB) { throw "GitHub asset too large: $file" }
    $hashes[$file] = (Get-FileHash $item.FullName).Hash.ToLowerInvariant()
    if ($file -match '\.(exe|zip)$' -and !(Select-String -Quiet -SimpleMatch -Path release/SHA256SUMS.txt -Pattern "$($hashes[$file])  $file")) {
        throw "Checksum mismatch: $file"
    }
}
$release = @((Invoke-RestMethod "$repo/releases" -Headers $headers) | Where-Object tag_name -eq $tag)
if (!$release.Count) {
    $body = @{tag_name=$tag; target_commitish=$commit; name="Aurex PDF $version"; draft=$true
        body="Windows x64. Run the setup EXE or extract the entire portable ZIP. Help > Check for updates checks GitHub when requested. Windows may warn about the unsigned installer. Source and SHA-256 checksums are included."}
    $release = Invoke-RestMethod "$repo/releases" -Headers $headers -Method Post -ContentType 'application/json' -Body ($body | ConvertTo-Json)
}
if (!$release.draft -or $release.target_commitish -ne $commit) { throw 'Release already published or points to a different commit.' }
foreach ($file in $assets) {
    $asset = $release.assets | Where-Object name -eq $file
    if ($asset.state -eq 'starter') {
        Invoke-RestMethod "$repo/releases/assets/$($asset.id)" -Method Delete -Headers $headers
        $asset = $null
    }
    if (!$asset) {
        Write-Output "Uploading $file"
        $url = "https://uploads.github.com/repos/yazan1806/aurex-pdf/releases/$($release.id)/assets?name=$file"
        $config = "header = `"Authorization: Bearer $token`""
        $config | curl.exe --config - --fail-with-body --silent --show-error --max-time 7200 -H 'Content-Type: application/octet-stream' --data-binary "@release/$file" $url -o qa/upload.json
        if ($LASTEXITCODE) { throw "Upload failed: $file" }
        $asset = Get-Content qa/upload.json -Raw | ConvertFrom-Json
    }
    if ($asset.state -ne 'uploaded' -or $asset.digest -ne "sha256:$($hashes[$file])") {
        throw "Remote digest mismatch: $file"
    }
    Write-Output "Verified $file"
}
if ($Publish) {
    Invoke-RestMethod "$repo/releases/$($release.id)" -Headers $headers -Method Patch -ContentType 'application/json' -Body '{"draft":false,"make_latest":"true"}' | Select-Object html_url
}
