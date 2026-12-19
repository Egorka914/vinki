$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (!$node) {
  $node = Get-Command "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
}

$env:PORT = '3088'
& $node.Path server.cjs