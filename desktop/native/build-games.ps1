# Build resenha-games.node (Windows x64 Node-API module for Discord-style game detection & icon extraction).
$ErrorActionPreference = 'Stop'
$desktop = Split-Path -Parent $PSScriptRoot
$node = Join-Path $desktop 'node_modules/node-api-headers'
$out = Join-Path $desktop 'dist/native'

if (-not (Get-Command clang-cl.exe -ErrorAction SilentlyContinue)) {
  $portableLlvm = 'F:\Darner-Build-Tools\llvm-23\bin'
  if (Test-Path $portableLlvm) {
    $env:PATH = "$portableLlvm;$env:PATH"
  }
}
$portableSdk = 'F:\Darner-Build-Tools\msvc-sdk'
$extraInc = @()
$extraLib = @()
if ((-not $env:INCLUDE) -and (Test-Path $portableSdk)) {
  $extraInc = @(
    "/I$portableSdk\crt\include",
    "/I$portableSdk\sdk\include\ucrt",
    "/I$portableSdk\sdk\include\um",
    "/I$portableSdk\sdk\include\shared"
  )
  $extraLib = @(
    "/LIBPATH:$portableSdk\crt\lib\x64",
    "/LIBPATH:$portableSdk\sdk\lib\ucrt\x64",
    "/LIBPATH:$portableSdk\sdk\lib\um\x64"
  )
}

New-Item -ItemType Directory -Force -Path $out | Out-Null
Push-Location $out
try {
  Get-Content "$node/def/node_api.def" | Set-Content api-games.def -Encoding ascii
  Get-Content "$node/def/js_native_api.def" | Select-Object -Skip 2 | Add-Content api-games.def -Encoding ascii
  llvm-lib.exe /machine:x64 /def:api-games.def /out:api-games.lib
  if ($LASTEXITCODE) { throw 'Cannot generate Node-API import library' }
  & clang-cl.exe /nologo /std:c++20 /EHsc /O2 /MT /LD /DUNICODE /D_UNICODE /DNOMINMAX /clang:-Wno-ignored-attributes /clang:-Wno-ignored-pragma-intrinsic /clang:-Wno-nonportable-include-path /I"$node/include" @extraInc /clang:-fuse-ld=lld /Fe:resenha-games.node "$PSScriptRoot/resenha-games.cpp" /link /Brepro /delayload:node.exe delayimp.lib api-games.lib user32.lib gdi32.lib shell32.lib @extraLib
  if ($LASTEXITCODE) { throw 'Cannot build resenha-games.node' }
  Copy-Item -LiteralPath resenha-games.node -Destination "$desktop/src/resenha-games.node" -Force
  Write-Host "Built resenha-games.node successfully."
} finally { Pop-Location }
