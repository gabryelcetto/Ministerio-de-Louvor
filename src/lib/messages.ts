/**
 * Mensagens que aparecem para a pessoa, num lugar só, em linguagem simples (sem termo técnico
 * nem nome de coluna). Erros do banco e da rede passam por friendlyError (src/lib/errors.ts),
 * que usa estas mensagens; o envio de áudio (src/lib/audio/upload.ts) também.
 * As do limite de tentativas de login são montadas no servidor e reexportadas aqui.
 */
export {
  attemptsLeftMessage,
  formatDuration,
  waitMessage,
} from '../../supabase/functions/_shared/login-throttle.ts';

export const MESSAGES = {
  noPermission: 'Você não tem permissão para isso. Fale com um administrador.',
  offline: 'Sem conexão. Tente de novo.',
  databaseOutdated: 'Atualização do banco pendente. Avise o administrador.',
  sessionExpired: 'Sua sessão expirou. Entre de novo.',
  generic: 'Não foi possível concluir. Tente de novo.',
  nothingSaved: 'Nada foi salvo: você não tem permissão para isso ou o item não existe mais.',
  signOutFailed: 'Não foi possível sair. Tente de novo.',
  loginWaitOver: 'Você já pode tentar de novo.',
  uploadFailed: 'Não foi possível enviar o áudio. Tente de novo.',
  uploadCanceled: 'Envio cancelado.',
  uploadTooLarge: 'O arquivo passou do limite de 45 MB.',
  uploadWrongType: 'Tipo de arquivo não aceito: envie um arquivo de áudio.',
  uploadDuplicate: 'Já existe um arquivo com este nome. Tente de novo.',
  feedbackChooseKind: 'Escolha se é um problema, uma ideia ou uma dúvida.',
  feedbackTooShort: 'Escreva um pouco mais (pelo menos 3 letras).',
  feedbackTooLong: 'A mensagem pode ter no máximo 2.000 caracteres.',
  feedbackDailyLimit: 'Você já enviou 10 mensagens hoje. Tente de novo amanhã.',
  feedbackSendFailed: 'Não foi possível enviar. Seu texto continua aqui: tente de novo.',
  feedbackOffline:
    'Sem internet. Seu texto fica salvo neste aparelho: envie quando a conexão voltar.',
  feedbackAnswerFailed: 'Não foi possível salvar a resposta. Tente de novo.',
  whatsappInvalid: 'Informe o número com DDD (de 10 a 13 números).',
  whatsappSaveFailed: 'Não foi possível salvar o número. Tente de novo.',
} as const;

/** Textos de estado e de rótulo em linguagem simples (sem "pending", "official", "versão"). */
export const LABELS = {
  pending: 'Aguardando revisão',
  official: 'Oficial',
  officialKey: 'Tom oficial',
  change: 'alteração',
  changes: 'alterações',
} as const;
