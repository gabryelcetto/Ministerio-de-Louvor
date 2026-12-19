# Publica na nuvem o que o app precisa: migrations (db push) e Edge Functions.
# Rodar na raiz do repositório, já logado no Supabase CLI e com o projeto ligado (supabase link).
# Não contém segredo e não define segredo nenhum.
#
#   powershell -ExecutionPolicy Bypass -File scripts\publicar-nuvem.ps1

Set-Location (Split-Path $PSScriptRoot -Parent)

$funcoes = @(
  'change-email', 'admin-change-email', 'revoke-sessions', 'export-my-data', 'delete-my-account',
  'transfer-ownership', 'mfa-recovery', 'confirm-password', 'login', 'change-password',
  'reset-member-password', 'invite-member', 'send-push', 'song-lookup'
)
$pendentes = New-Object System.Collections.Generic.List[string]
$pendentes.Add('git pull')
$pendentes.Add('supabase db push (simulação)')
$pendentes.Add('supabase db push')
foreach ($f in $funcoes) { $pendentes.Add("publicar a função $f") }

function Invoke-Passo([string]$nome, [scriptblock]$comando) {
  Write-Host ''
  Write-Host "== $nome" -ForegroundColor Cyan
  & $comando
  if ($LASTEXITCODE -ne 0) {
    Write-Host ''
    Write-Host "FALHOU em: $nome. Nada mais foi feito. Falta:" -ForegroundColor Red
    $pendentes | ForEach-Object { Write-Host "  - $_" }
    exit 1
  }
  [void]$pendentes.Remove($nome)
}

Write-Host "Branch atual: $(git rev-parse --abbrev-ref HEAD)"

Invoke-Passo 'git pull' { git pull --ff-only }
Invoke-Passo 'supabase db push (simulação)' { npx.cmd supabase db push --remote --dry-run }

Write-Host ''
$resposta = Read-Host 'Confira a lista acima. Para aplicar no banco da NUVEM, digite SIM'
if ($resposta -cne 'SIM') {
  Write-Host 'Cancelado. Nada foi alterado na nuvem.'
  exit 1
}

Invoke-Passo 'supabase db push' { npx.cmd supabase db push --remote }
foreach ($f in $funcoes) {
  Invoke-Passo "publicar a função $f" { npx.cmd supabase functions deploy $f --use-api }
}

Write-Host ''
Write-Host 'Tudo publicado.' -ForegroundColor Green
Write-Host 'Lembrete: a chave YOUTUBE_API_KEY não é definida aqui. Se ainda não definiu, digite no seu terminal:'
Write-Host '  npx.cmd supabase secrets set YOUTUBE_API_KEY=<sua chave>'
