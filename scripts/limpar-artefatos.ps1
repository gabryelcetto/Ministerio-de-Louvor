# Lista os artefatos do GitHub Actions deste repositório, soma o tamanho e apaga todos,
# só depois de você digitar SIM. Precisa do gh logado.
#
#   powershell -ExecutionPolicy Bypass -File scripts\limpar-artefatos.ps1

Set-Location (Split-Path $PSScriptRoot -Parent)

$linhas = gh api --paginate 'repos/{owner}/{repo}/actions/artifacts?per_page=100' --jq '.artifacts[] | [.id, .size_in_bytes, .name, .created_at] | @tsv'
if ($LASTEXITCODE -ne 0) { Write-Host 'Não foi possível listar. Confira o "gh auth status".' -ForegroundColor Red; exit 1 }

$artefatos = @($linhas | Where-Object { $_ } | ForEach-Object {
    $p = $_ -split "`t"
    [pscustomobject]@{ Id = $p[0]; Bytes = [long]$p[1]; Nome = $p[2]; Criado = $p[3] }
  })
if ($artefatos.Count -eq 0) { Write-Host 'Nenhum artefato. Nada a fazer.'; exit 0 }

$artefatos | Sort-Object Criado | Format-Table Nome, Criado, @{ n = 'MB'; e = { [math]::Round($_.Bytes / 1MB, 1) } } -AutoSize
$total = ($artefatos | Measure-Object Bytes -Sum).Sum
Write-Host ("Total: {0} artefato(s), {1:N1} MB" -f $artefatos.Count, ($total / 1MB))

if ((Read-Host 'Para APAGAR TODOS, digite SIM') -cne 'SIM') { Write-Host 'Cancelado.'; exit 0 }

$falhas = 0
foreach ($a in $artefatos) {
  gh api --method DELETE "repos/{owner}/{repo}/actions/artifacts/$($a.Id)" --silent
  if ($LASTEXITCODE -ne 0) { $falhas++ }
}
Write-Host ("Apagados: {0}. Falhas: {1}." -f ($artefatos.Count - $falhas), $falhas)
