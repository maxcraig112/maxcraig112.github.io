# Runs terraform with the variables from .env loaded, e.g.:  .\tf.ps1 plan
Get-Content "$PSScriptRoot\.env" | ForEach-Object {
    if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') {
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
}
Push-Location $PSScriptRoot
try { terraform @args } finally { Pop-Location }
