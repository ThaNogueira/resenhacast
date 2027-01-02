# Run in a developer terminal with clang-cl, LLVM, Windows SDK and MSVC CRT.
$ErrorActionPreference = 'Stop'
$desktop = Split-Path -Parent $PSScriptRoot
$node = Join-Path $desktop 'node_modules/node-api-headers'
$out = Join-Path $desktop 'dist/native'
New-Item -ItemType Directory -Force -Path $out | Out-Null
Push-Location $out
try {
  Get-Content "$node/def/node_api.def" | Set-Content api.def -Encoding ascii
  Get-Content "$node/def/js_native_api.def" | Select-Object -Skip 2 | Add-Content api.def -Encoding ascii
  llvm-lib.exe /machine:x64 /def:api.def /out:api.lib
  if ($LASTEXITCODE) { throw 'Cannot generate Node-API import library' }
  clang-cl.exe /nologo /std:c++20 /EHsc /O2 /MT /LD /DUNICODE /D_UNICODE /DNOMINMAX /I"$node/include" /clang:-fuse-ld=lld /Fe:resenha-window.node "$PSScriptRoot/resenha-window.cpp" /link /Brepro /delayload:node.exe delayimp.lib api.lib WindowsApp.lib d3d11.lib dxgi.lib user32.lib
  if ($LASTEXITCODE) { throw 'Cannot build window capture' }
  Copy-Item -LiteralPath resenha-window.node -Destination "$desktop/src/resenha-window.node"
} finally { Pop-Location }
