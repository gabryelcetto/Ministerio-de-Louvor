// Confere pela API (sem a interface) que o banco recusa o que cada perfil não pode fazer.
// Simula alguém chamando o Supabase direto pelo console do navegador.
// Uso: API_URL=... ANON_KEY=... DEMO_PASSWORD=... node e2e/api-checks.mjs
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { makeWav } from './wav.mjs';

const { API_URL, ANON_KEY, DEMO_PASSWORD } = process.env;
const SONG = '00000000-0000-4000-8000-000000000001';
let failures = 0;

function check(ok, label, detail = '') {
  console.log(`${ok ? '✅' : '❌'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

async function login(email) {
  const client = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return client;
}

// ---------------------------------------------------------------- integrante
const member = await login('integrante@demo.local');
// Modelo ADVOP: o integrante EDITA cifra e tom oficial (permissões padrão). As verificações
// disso ficam na música criada pela própria API (mais abaixo), sem mexer no seed.
{
  const { data: v } = await member
    .from('song_versions')
    .select('id')
    .eq('song_id', SONG)
    .limit(1)
    .single();
  const { error } = await member.rpc('restore_song_version', { version_id: v.id });
  check(
    error?.code === '42501',
    'integrante: restore_song_version é recusado',
    error?.message ?? 'sem erro',
  );
}
{
  const { error } = await member.from('profiles').select('phone');
  check(Boolean(error), 'integrante: coluna phone não é legível', error?.code ?? 'sem erro');
}
{
  const { data, error } = await member.rpc('get_member_contacts');
  check(
    !error && data.length === 1,
    'integrante: get_member_contacts devolve só o próprio telefone',
    `${data?.length} linhas`,
  );
}
{
  const { data } = await member.from('profiles').select('id, full_name');
  check((data?.length ?? 0) >= 3, 'integrante: vê os nomes dos colegas', `${data?.length} perfis`);
}
{
  const { data } = await member.from('notifications').select('user_id');
  const { data: me } = await member.auth.getUser();
  check(
    (data ?? []).every((n) => n.user_id === me.user.id),
    'integrante: só vê as próprias notificações',
    `${data?.length} notificações`,
  );
}
{
  const { error } = await member
    .from('events')
    .insert({ type: 'culto', title: 'x', starts_at: new Date().toISOString() })
    .select('id');
  check(error?.code === '42501', 'integrante: não cria eventos', error?.code ?? 'sem erro');
}

// ---------------------------------------------------------------- Fase G: autopromoção
{
  const { data: me } = await member.auth.getUser();
  const id = me.user?.id;
  const { error: phoneError } = await member
    .from('profiles')
    .update({ phone: '(00) 90000-0003' })
    .eq('id', id)
    .select('id');
  check(!phoneError, 'integrante edita o próprio telefone pela API', phoneError?.message ?? '');
  const { error: roleError } = await member
    .from('profiles')
    .update({ access_role: 'admin' })
    .eq('id', id)
    .select('id');
  check(Boolean(roleError), 'integrante NÃO vira admin pela API', roleError?.code ?? 'sem erro');
  const { error: ownerError } = await member
    .from('profiles')
    .update({ is_owner: true })
    .eq('id', id)
    .select('id');
  check(Boolean(ownerError), 'integrante NÃO vira dono pela API', ownerError?.code ?? 'sem erro');
  const { error: annError } = await member.from('announcements').insert({ title: 'x' });
  check(
    Boolean(annError),
    'integrante não publica comunicado direto',
    annError?.code ?? 'sem erro',
  );
}

// ---------------------------------------------------------------- modelo ADVOP (integrante)
{
  const { data, error } = await member.rpc('get_recent_activity', {});
  check(
    error?.code === '42501',
    'integrante: get_recent_activity (atividade geral) é recusada',
    error?.message ?? `${data?.length} linhas`,
  );
}
{
  const { error } = await member
    .from('songs')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', SONG)
    .select('id');
  check(error?.code === '42501', 'integrante: não arquiva música', error?.message ?? 'sem erro');
}
{
  const { data: ev } = await member.from('events').select('id').limit(1).single();
  const { data: fn } = await member.from('ministry_functions').select('id').limit(1).single();
  const { data: me } = await member.auth.getUser();
  const { error } = await member
    .from('event_assignments')
    .insert({ event_id: ev.id, user_id: me.user.id, function_id: fn.id })
    .select('id');
  check(error?.code === '42501', 'integrante: não monta escala', error?.code ?? 'sem erro');
}
{
  const { error } = await member.from('audit_logs').select('id');
  const { data } = await member.from('audit_logs').select('id');
  check(!error && (data ?? []).length === 0, 'integrante: não lê a auditoria', `${data?.length}`);
}
{
  const { data } = await member.from('song_versions').select('id').eq('song_id', SONG);
  check(
    (data ?? []).length > 0,
    'integrante: histórico de cada música continua visível',
    `${data?.length}`,
  );
}
{
  const { data, error } = await member.rpc('my_permissions');
  const keys = [...(data ?? [])].sort().join(',');
  check(
    !error && keys === 'chords.edit_official,songs.manage,songs.set_official_key',
    'integrante: permissões padrão ADVOP',
    keys,
  );
}
{
  // Integrante cadastra música pela API (letra e cifra) e edita a cifra; o admin apaga depois
  // para não mudar a contagem do repertório usada pelos testes de tela.
  const { data: id, error } = await member.rpc('create_song', {
    p_title: 'Música da API (exemplo)',
    p_artist: '',
    p_category: '',
    p_original_key: 'G',
    p_official_key: 'G',
    p_media_url: '',
    p_notes: '',
    p_lyrics: 'Linha fictícia',
    p_chords: '{key: G}\n[G]Linha fictícia',
  });
  check(
    !error && typeof id === 'string',
    'integrante: cadastra música (create_song)',
    error?.message ?? '',
  );
  if (id) {
    const { data: upd, error: e2 } = await member
      .from('song_chords')
      .update({ content: '{key: G}\n[D]Editada' })
      .eq('song_id', id)
      .select('song_id');
    check(!e2 && upd.length === 1, 'integrante: edita a cifra da música nova', e2?.message ?? '');
    const { data: key, error: e3 } = await member
      .from('songs')
      .update({ official_key: 'A' })
      .eq('id', id)
      .select('official_key');
    check(
      !e3 && key?.[0]?.official_key === 'A',
      'integrante: muda o tom oficial da música nova',
      e3?.message ?? '',
    );
    globalThis.apiSongId = id;

    // Fase P: vários links por música (song_links).
    const { error: e4 } = await member
      .from('song_links')
      .insert({ song_id: id, url: 'https://youtu.be/abcdefghijk' })
      .select('id');
    const { data: links } = await member
      .from('song_links')
      .select('platform, url')
      .eq('song_id', id);
    check(
      !e4 && links?.length === 1 && links[0].platform === 'youtube',
      'integrante: adiciona link e o banco detecta a plataforma',
      e4?.message ?? JSON.stringify(links),
    );
    const { error: e5 } = await member
      .from('song_links')
      .insert({ song_id: id, url: 'https://exemplo.org/x', created_by: id })
      .select('id');
    check(e5?.code === '42501', 'integrante: não escolhe created_by', e5?.code ?? 'sem erro');
  }
}

// ---------------------------------------------------------------- Lucas (antigo "líder")
const leader = await login('lider@demo.local');
{
  const { data, error } = await leader.rpc('get_member_contacts');
  check(
    !error && data.length === 1,
    'ex-líder (agora integrante): só o próprio telefone',
    `${data?.length} linhas`,
  );
}
{
  const { error } = await leader
    .from('profiles')
    .update({ access_role: 'admin' })
    .eq('id', (await leader.auth.getUser()).data.user.id)
    .select('id');
  check(error?.code === '42501', 'ex-líder: não se promove a admin', error?.code ?? 'sem erro');
}
{
  const { error } = await leader
    .from('profiles')
    .update({ access_role: 'leader' })
    .eq('id', (await leader.auth.getUser()).data.user.id)
    .select('id');
  check(Boolean(error), 'ninguém volta a ser "leader"', error?.code ?? 'sem erro');
}

// ---------------------------------------------------------------- Edge Function invite-member
const FN_URL = `${API_URL}/functions/v1/invite-member`;
const newMember = {
  fullName: 'Pessoa da API',
  displayName: '',
  email: 'api-cadastro@demo.local',
  accessRole: 'member',
  functionIds: [],
};

async function callInvite(client, body) {
  const { data: s } = client ? await client.auth.getSession() : { data: { session: null } };
  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      ...(s.session ? { Authorization: `Bearer ${s.session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    // corpo vazio
  }
  return { status: res.status, json };
}

{
  const r = await callInvite(null, newMember);
  check(r.status === 401, 'sem login: invite-member responde 401', `${r.status}`);
}
{
  const r = await callInvite(member, newMember);
  check(
    r.status === 403 && r.json?.error === 'Você não tem permissão para cadastrar integrantes.',
    'integrante: invite-member recusa (403, mensagem em português)',
    `${r.status} ${r.json?.error}`,
  );
}
{
  const r = await callInvite(leader, newMember);
  check(r.status === 403, 'líder sem members.manage: invite-member recusa', `${r.status}`);
}
const admin = await login('admin@demo.local');

// ---------------------------------------------------------------- Edge Function song-lookup
// Só o portão (login, permissão e validação): nada aqui consulta serviços de fora.
{
  const call = async (client, body) => {
    const { data: s } = client ? await client.auth.getSession() : { data: { session: null } };
    const res = await fetch(`${API_URL}/functions/v1/song-lookup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: ANON_KEY,
        ...(s.session ? { Authorization: `Bearer ${s.session.access_token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return res.status;
  };
  const outside = { action: 'link', url: 'https://youtube.com.exemplo.test/x' };

  const anonymous = await call(null, outside);
  check(anonymous === 401, 'sem login: song-lookup responde 401', `${anonymous}`);
  const refused = await call(member, outside);
  check(refused === 400, 'integrante: song-lookup recusa link de outro site', `${refused}`);

  // Sugestões de links: sem YOUTUBE_API_KEY no ambiente de teste, a função só avisa que não está
  // configurada (nada de chamada ao YouTube, nada gravado no banco).
  const { data: session } = await member.auth.getSession();
  const linksRes = await fetch(`${API_URL}/functions/v1/song-lookup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${session.session.access_token}`,
    },
    body: JSON.stringify({
      action: 'links',
      title: 'Música de exemplo',
      artist: 'Banda de exemplo',
    }),
  });
  const linksBody = await linksRes.json().catch(() => null);
  check(
    linksRes.status === 200 &&
      linksBody?.youtube === null &&
      linksBody?.reason === 'not_configured',
    'integrante: links sem YOUTUBE_API_KEY responde not_configured',
    `${linksRes.status} ${JSON.stringify(linksBody)}`,
  );
  const badLinks = await call(member, { action: 'links', title: '', artist: 'x' });
  check(badLinks === 400, 'integrante: links recusa título vazio', `${badLinks}`);
  const anonLinks = await call(null, { action: 'links', title: 'x', artist: 'y' });
  check(anonLinks === 401, 'sem login: links responde 401', `${anonLinks}`);

  // Busca por nome (Nova música): mesma chave; sem ela, só avisa.
  const videosRes = await fetch(`${API_URL}/functions/v1/song-lookup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${session.session.access_token}`,
    },
    body: JSON.stringify({ action: 'videos', q: 'música de exemplo' }),
  });
  const videosBody = await videosRes.json().catch(() => null);
  check(
    videosRes.status === 200 &&
      videosBody?.youtube === null &&
      videosBody?.reason === 'not_configured',
    'integrante: busca de vídeos sem YOUTUBE_API_KEY responde not_configured',
    `${videosRes.status} ${JSON.stringify(videosBody)}`,
  );

  const userId = (await member.auth.getUser()).data.user.id;
  const deny = { user_id: userId, permission_key: 'songs.manage', effect: 'deny' };
  const { error } = await admin.from('user_permissions').insert(deny);
  const denied = await call(member, outside);
  check(
    !error && denied === 403,
    'sem songs.manage: song-lookup responde 403',
    error?.message ?? `${denied}`,
  );
  await admin.from('user_permissions').delete().match(deny);
}

{
  const { data, error } = await admin.rpc('get_recent_activity', { p_limit: 20 });
  check(
    !error &&
      data.some((r) => r.song_title === 'Música da API (exemplo)' && r.actor_name === 'Isa'),
    'admin: atividade recente mostra a música cadastrada pela integrante',
    error?.message ?? `${data?.length} linhas`,
  );
}
if (globalThis.apiSongId) {
  const id = globalThis.apiSongId;
  const direct = await admin.from('songs').delete().eq('id', id).select('id');
  check(
    direct.error?.code === '42501',
    'admin: DELETE direto em songs é recusado (só pela RPC)',
    direct.error?.message ?? `${direct.data?.length} apagada(s)`,
  );
  const active = await admin.rpc('delete_song_permanently', { p_song_id: id });
  check(
    active.error?.message === 'Só é possível excluir definitivamente uma música arquivada.',
    'admin: não exclui de vez música que não está arquivada',
    active.error?.message ?? 'excluiu',
  );
  await admin.from('songs').update({ archived_at: new Date().toISOString() }).eq('id', id);

  // Um áudio de referência de verdade no Storage: a RPC devolve o caminho e o admin remove.
  const path = `reference/${id}/api.wav`;
  const upload = await admin.storage
    .from('audios')
    .upload(path, new Blob([new Uint8Array(64)], { type: 'audio/wav' }));
  check(
    !upload.error,
    'admin: envia áudio de referência para a música',
    upload.error?.message ?? '',
  );

  const impact = await admin.rpc('delete_song_impact', { p_song_id: id });
  check(
    !impact.error && impact.data.future_events.length === 0,
    'admin: impacto da exclusão sem evento futuro',
    impact.error?.message ?? JSON.stringify(impact.data),
  );
  const deleted = await admin.rpc('delete_song_permanently', { p_song_id: id });
  check(
    !deleted.error && deleted.data.includes(path),
    'admin: exclui de vez e recebe o caminho do arquivo',
    deleted.error?.message ?? JSON.stringify(deleted.data),
  );
  const removed = await admin.storage.from('audios').remove(deleted.data ?? [path]);
  check(
    !removed.error && removed.data.length === 1,
    'admin: remove o arquivo da música excluída pela API do Storage',
    removed.error?.message ?? `${removed.data?.length}`,
  );
}
// Excluir evento (Fase K), com uma gravação de verdade no Storage. O evento sai no final.
{
  const { data: ev, error: createError } = await admin
    .from('events')
    .insert({
      type: 'ensaio',
      title: 'Ensaio da API (exemplo)',
      starts_at: new Date(Date.now() + 10 * 86400000).toISOString(),
    })
    .select('id')
    .single();
  check(!createError, 'admin: cria um ensaio para excluir', createError?.message ?? '');
  const id = ev?.id;

  const direct = await admin.from('events').delete().eq('id', id).select('id');
  check(
    direct.error?.code === '42501',
    'admin: DELETE direto em events é recusado (só pela RPC)',
    direct.error?.message ?? `${direct.data?.length} apagado(s)`,
  );
  const active = await admin.rpc('delete_event_permanently', { p_event_id: id });
  check(
    active.error?.message === 'Este evento ainda não terminou. Cancele o evento antes de excluir.',
    'admin: não exclui evento futuro ativo',
    active.error?.message ?? 'excluiu',
  );

  const path = `rehearsal/${id}/api.wav`;
  const blob = new Blob([new Uint8Array(64)], { type: 'audio/wav' });
  const upload = await member.storage.from('audios').upload(path, blob);
  const row = await member
    .from('media_files')
    .insert({
      kind: 'rehearsal',
      event_id: id,
      storage_path: path,
      mime_type: 'audio/wav',
      size_bytes: blob.size,
    })
    .select('id');
  check(
    !upload.error && !row.error,
    'integrante: envia uma gravação para o ensaio',
    upload.error?.message ?? row.error?.message ?? '',
  );

  await admin.from('events').update({ status: 'cancelled' }).eq('id', id);
  const refused = await member.rpc('delete_event_permanently', { p_event_id: id });
  check(
    refused.error?.code === '42501',
    'integrante: não exclui evento',
    refused.error?.message ?? 'excluiu',
  );
  const impact = await admin.rpc('delete_event_impact', { p_event_id: id });
  check(
    !impact.error && impact.data.recordings === 1 && impact.data.can_delete === true,
    'admin: impacto mostra a gravação',
    impact.error?.message ?? JSON.stringify(impact.data),
  );
  const deleted = await admin.rpc('delete_event_permanently', { p_event_id: id });
  check(
    !deleted.error && deleted.data.includes(path),
    'admin: exclui o evento cancelado e recebe o caminho da gravação',
    deleted.error?.message ?? JSON.stringify(deleted.data),
  );
  const removed = await admin.storage.from('audios').remove(deleted.data ?? [path]);
  check(
    !removed.error && removed.data.length === 1,
    'admin: remove a gravação do evento excluído pela API do Storage',
    removed.error?.message ?? `${removed.data?.length}`,
  );
}
{
  const r = await callInvite(admin, { ...newMember, email: 'nao-e-email' });
  check(
    r.status === 400 && r.json?.error === 'Informe um e-mail válido.',
    'dados inválidos: 400 com mensagem',
    `${r.status} ${r.json?.error}`,
  );
}
let created = null;
{
  const r = await callInvite(admin, newMember);
  created = r.json;
  check(
    r.status === 201 &&
      /^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/.test(r.json?.temporaryPassword ?? ''),
    'admin cadastra: 201 com senha provisória forte',
    `${r.status}`,
  );
}
{
  const r = await callInvite(admin, newMember);
  check(
    r.status === 409 && r.json?.error === 'Já existe uma conta com este e-mail.',
    'e-mail duplicado: 409 com mensagem',
    `${r.status} ${r.json?.error}`,
  );
}
if (created?.temporaryPassword) {
  const fresh = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
  const { error: loginError } = await fresh.auth.signInWithPassword({
    email: newMember.email,
    password: created.temporaryPassword,
  });
  check(!loginError, 'pessoa nova entra com a senha provisória', loginError?.message ?? '');
  {
    const { data } = await fresh
      .from('profiles')
      .select('must_change_password, access_role')
      .single();
    check(
      data?.must_change_password === true && data?.access_role === 'member',
      'conta nova: must_change_password = true, perfil member',
      JSON.stringify(data),
    );
  }
  {
    const { data } = await fresh.from('songs').select('id');
    check(
      (data ?? []).length === 0,
      'senha provisória: não lê nada (bloqueio no banco)',
      `${data?.length}`,
    );
  }
  {
    const { error } = await fresh
      .from('profiles')
      .update({ must_change_password: false })
      .eq('id', created.userId)
      .select('id');
    check(Boolean(error), 'não limpa a flag por UPDATE direto', error?.code ?? 'sem erro');
  }
  {
    // Pendência 30: a RPC antiga não libera mais a conta; a Edge Function troca e libera.
    const { error: old } = await fresh.rpc('complete_password_change');
    check(Boolean(old), 'complete_password_change não é mais executável', old?.code ?? 'sem erro');
    const { data: sess } = await fresh.auth.getSession();
    const res = await fetch(`${API_URL}/functions/v1/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: ANON_KEY,
        Authorization: `Bearer ${sess.session?.access_token}`,
      },
      body: JSON.stringify({ password: 'SenhaDaApi2026' }),
    });
    const { data } = await fresh.from('songs').select('id');
    check(
      res.status === 200 && (data ?? []).length > 0,
      'change-password: troca a senha e libera o acesso numa operação',
      `${res.status} ${data?.length} músicas`,
    );
  }
}

// ---------------------------------------------------------------- Edge Function reset-member-password
const RESET_URL = `${API_URL}/functions/v1/reset-member-password`;

async function callReset(client, body) {
  const { data: s } = client ? await client.auth.getSession() : { data: { session: null } };
  const res = await fetch(RESET_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      ...(s.session ? { Authorization: `Bearer ${s.session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    // corpo vazio
  }
  return { status: res.status, json, cacheControl: res.headers.get('cache-control') };
}

{
  const adminId = (await admin.auth.getUser()).data.user.id;
  const target = created?.userId;
  {
    const r = await callReset(null, { userId: target ?? adminId });
    check(r.status === 401, 'sem login: reset-member-password responde 401', `${r.status}`);
  }
  {
    const r = await callReset(member, { userId: target ?? adminId });
    check(
      r.status === 403 && r.json?.error === 'Você não tem permissão para redefinir senhas.',
      'integrante: reset-member-password recusa (403, mensagem em português)',
      `${r.status} ${r.json?.error}`,
    );
  }
  {
    const r = await callReset(member, { userId: adminId });
    check(r.status === 403, 'integrante não redefine a senha do admin', `${r.status}`);
  }
  {
    const r = await callReset(admin, { userId: adminId });
    check(
      r.status === 400 && r.json?.error === 'Para trocar a sua própria senha, use Configurações.',
      'admin não redefine a própria senha por aqui (400)',
      `${r.status} ${r.json?.error}`,
    );
  }
  {
    const r = await callReset(admin, { userId: 'nao-e-uuid' });
    check(r.status === 400, 'id inválido: 400', `${r.status} ${r.json?.error}`);
  }
  if (target) {
    const r = await callReset(admin, { userId: target });
    const temporary = r.json?.temporaryPassword ?? '';
    check(
      r.status === 200 &&
        /^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/.test(temporary) &&
        r.json?.email === newMember.email,
      'admin redefine a senha: 200 com senha provisória forte',
      `${r.status} ${r.json?.error ?? ''}`,
    );
    check(
      /no-store/.test(r.cacheControl ?? ''),
      'resposta com a senha não vai para cache (no-store)',
      r.cacheControl ?? 'sem cabeçalho',
    );
    const old = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
    const { error: oldError } = await old.auth.signInWithPassword({
      email: newMember.email,
      password: 'SenhaDaApi2026',
    });
    check(Boolean(oldError), 'a senha antiga deixa de funcionar', oldError?.message ?? 'entrou');
    const fresh = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
    const { error: loginError } = await fresh.auth.signInWithPassword({
      email: newMember.email,
      password: temporary,
    });
    check(!loginError, 'entra com a senha provisória da redefinição', loginError?.message ?? '');
    const { data: profile } = await fresh.from('profiles').select('must_change_password').single();
    check(
      profile?.must_change_password === true,
      'depois da redefinição: troca de senha obrigatória',
      JSON.stringify(profile),
    );
    const { data: songs } = await fresh.from('songs').select('id');
    check(
      (songs ?? []).length === 0,
      'com a senha provisória: não lê nada até trocar a senha',
      `${songs?.length}`,
    );
  }
}

// ---------------------------------------------------------------- áudios (Storage)
{
  const ENSAIO = '10000000-0000-4000-8000-000000000001'; // "Ensaio geral" do seed
  const CULTO = '10000000-0000-4000-8000-000000000002';
  const wav = makeWav({ seconds: 2 });
  const isa = (await member.auth.getUser()).data.user.id;
  const bucket = (c) => c.storage.from('audios');

  // Integrante envia áudio de referência e registra
  const refPath = `reference/${SONG}/api-${Date.now()}.wav`;
  {
    const { error } = await bucket(member).upload(refPath, wav, { contentType: 'audio/wav' });
    const { error: e2 } = await member
      .from('media_files')
      .insert({
        kind: 'reference',
        song_id: SONG,
        storage_path: refPath,
        mime_type: 'audio/wav',
        size_bytes: wav.length,
        duration_seconds: 2,
        created_by: isa,
      })
      .select('id');
    check(
      !error && !e2,
      'áudio: integrante envia e registra referência',
      error?.message ?? e2?.message ?? '',
    );
  }
  {
    const { error } = await bucket(member).upload(
      `reference/${SONG}/texto.txt`,
      Buffer.from('não é áudio'),
      {
        contentType: 'text/plain',
      },
    );
    check(
      Boolean(error),
      'áudio: bucket recusa arquivo que não é audio/*',
      error?.message ?? 'aceitou',
    );
  }
  {
    const grande = makeWav({ minBytes: 46 * 1024 * 1024 });
    const { error } = await bucket(member).upload(`reference/${SONG}/grande.wav`, grande, {
      contentType: 'audio/wav',
    });
    check(
      Boolean(error),
      'áudio: bucket recusa arquivo acima de 45 MB',
      error?.message ?? 'aceitou',
    );
  }
  {
    const { error } = await bucket(member).upload(`outra/${Date.now()}.wav`, wav, {
      contentType: 'audio/wav',
    });
    check(
      Boolean(error),
      'áudio: bucket recusa pasta fora de rehearsal/reference',
      error?.message ?? 'aceitou',
    );
  }
  {
    const path = `rehearsal/${CULTO}/api.wav`;
    const { error } = await member
      .from('media_files')
      .insert({
        kind: 'rehearsal',
        event_id: CULTO,
        storage_path: path,
        mime_type: 'audio/wav',
        size_bytes: wav.length,
        created_by: isa,
      })
      .select('id');
    check(
      error?.code === '42501',
      'áudio: gravação só em evento do tipo ensaio',
      error?.code ?? 'aceitou',
    );
  }
  // Outro integrante (Lucas) não apaga o áudio da Isa — nem o arquivo, nem o registro
  {
    const { data, error } = await bucket(leader).remove([refPath]);
    const { data: still } = await bucket(member).download(refPath);
    check(
      !error && (data ?? []).length === 0 && Boolean(still),
      'áudio: outro integrante NÃO apaga o arquivo da Isa (API do Storage)',
      error?.message ?? `${data?.length} removidos`,
    );
    const { data: rows } = await leader
      .from('media_files')
      .delete()
      .eq('storage_path', refPath)
      .select('id');
    check(
      (rows ?? []).length === 0,
      'áudio: outro integrante NÃO apaga o registro da Isa',
      `${rows?.length}`,
    );
  }
  {
    // Quem envia áudio precisa saber se ainda há espaço (migration 20261222090000).
    const { data: used, error } = await member.rpc('get_storage_usage');
    check(
      !error && Number(used?.limit_bytes) === 1073741824,
      'áudio: integrante ativo vê o espaço usado (aviso antes de enviar)',
      error?.message ?? JSON.stringify(used),
    );
    const { data, error: e2 } = await admin.rpc('get_storage_usage');
    check(
      !e2 && Number(data?.total_bytes) > 0 && Number(data?.limit_bytes) === 1073741824,
      'áudio: admin vê o espaço usado do 1 GB',
      e2?.message ?? JSON.stringify(data),
    );
  }
  // A autora apaga o próprio áudio (arquivo pela API do Storage + registro)
  {
    const { data, error } = await bucket(member).remove([refPath]);
    const { data: rows } = await member
      .from('media_files')
      .delete()
      .eq('storage_path', refPath)
      .select('id');
    check(
      !error && data?.length === 1 && rows?.length === 1,
      'áudio: autora apaga o próprio áudio',
      error?.message ?? `${data?.length}/${rows?.length}`,
    );
  }

  // Limite de 3 áudios de referência por música e nome (label) — outra música do seed.
  {
    const SONG2 = '00000000-0000-4000-8000-000000000002';
    const paths = [1, 2, 3].map((n) => `reference/${SONG2}/limite-${n}-${Date.now()}.wav`);
    const ids = [];
    for (const [i, path] of paths.entries()) {
      const { error } = await bucket(member).upload(path, wav, { contentType: 'audio/wav' });
      const { data, error: e2 } = await member
        .from('media_files')
        .insert({
          kind: 'reference',
          song_id: SONG2,
          storage_path: path,
          mime_type: 'audio/wav',
          size_bytes: wav.length,
          created_by: isa,
          label: i === 0 ? 'Voz guia' : null,
        })
        .select('id');
      if (error || e2) check(false, `limite: envio ${i + 1} de 3`, error?.message ?? e2?.message);
      if (data?.[0]) ids.push(data[0].id);
    }
    check(ids.length === 3, 'limite: integrante envia 3 áudios de referência na mesma música');
    const FULL = 'Esta música já tem 3 áudios de referência. Apague um para enviar outro.';
    {
      const { error } = await member.rpc('check_audio_upload', {
        p_kind: 'reference',
        p_target: SONG2,
      });
      check(
        error?.message === FULL,
        'limite: o app é avisado antes de enviar o 4º (mensagem em português)',
        error?.message ?? 'sem erro',
      );
    }
    {
      const { error } = await bucket(member).upload(`reference/${SONG2}/quarto.wav`, wav, {
        contentType: 'audio/wav',
      });
      check(Boolean(error), 'limite: o bucket recusa o 4º arquivo', error?.message ?? 'aceitou');
    }
    {
      const { error } = await member
        .from('media_files')
        .insert({
          kind: 'reference',
          song_id: SONG2,
          storage_path: `reference/${SONG2}/quarto-registro.wav`,
          mime_type: 'audio/wav',
          size_bytes: wav.length,
          created_by: isa,
        })
        .select('id');
      check(
        error?.message === FULL,
        'limite: o banco recusa o 4º registro (trigger)',
        error?.message ?? 'aceitou',
      );
    }
    {
      const { error } = await member.rpc('check_audio_upload', {
        p_kind: 'reference',
        p_target: SONG,
      });
      check(!error, 'limite: outra música continua aceitando', error?.message ?? '');
    }
    // Nome: autora e admin editam; outro integrante não; só a coluna label
    {
      const { data, error } = await member
        .from('media_files')
        .update({ label: 'Arranjo' })
        .eq('id', ids[1])
        .select('label');
      check(
        !error && data?.[0]?.label === 'Arranjo',
        'nome: autora dá nome ao próprio áudio',
        error?.message ?? JSON.stringify(data),
      );
    }
    {
      const { data, error } = await leader
        .from('media_files')
        .update({ label: 'Do Lucas' })
        .eq('id', ids[1])
        .select('id');
      check(
        !error && (data ?? []).length === 0,
        'nome: outro integrante não renomeia (RLS)',
        error?.message ?? `${data?.length} linha(s)`,
      );
    }
    {
      const { data, error } = await admin
        .from('media_files')
        .update({ label: 'Ensaio' })
        .eq('id', ids[2])
        .select('label');
      check(
        !error && data?.[0]?.label === 'Ensaio',
        'nome: admin renomeia áudio de qualquer pessoa',
        error?.message ?? JSON.stringify(data),
      );
    }
    {
      const { error } = await member
        .from('media_files')
        .update({ storage_path: `reference/${SONG2}/outro.wav` })
        .eq('id', ids[1])
        .select('id');
      check(
        error?.code === '42501',
        'nome: só a coluna label pode ser alterada',
        error?.code ?? 'aceitou',
      );
    }
    {
      const { error } = await member
        .from('media_files')
        .update({ label: 'x'.repeat(61) })
        .eq('id', ids[1])
        .select('id');
      check(error?.code === '23514', 'nome: até 60 caracteres', error?.code ?? 'aceitou');
    }
    {
      const { data } = await admin.rpc('get_storage_usage');
      check(
        Number(data?.block_bytes) === 966367641,
        'espaço: admin vê o ponto de bloqueio (90% de 1 GB)',
        JSON.stringify(data),
      );
    }
    await bucket(member).remove(paths);
    await member.from('media_files').delete().in('id', ids);
  }

  // Limpeza automática: gravação de ensaio "com 100 dias" some; referência fica.
  const oldPath = `rehearsal/${ENSAIO}/antiga-${Date.now()}.wav`;
  const keepPath = `reference/${SONG}/fica-${Date.now()}.wav`;
  for (const [path, kind] of [
    [oldPath, 'rehearsal'],
    [keepPath, 'reference'],
  ]) {
    await bucket(member).upload(path, wav, { contentType: 'audio/wav' });
    await member.from('media_files').insert({
      kind,
      event_id: kind === 'rehearsal' ? ENSAIO : null,
      song_id: kind === 'reference' ? SONG : null,
      storage_path: path,
      mime_type: 'audio/wav',
      size_bytes: wav.length,
      created_by: isa,
    });
  }
  execSync(
    'docker exec -i supabase_db_ministerio-de-louvor psql -v ON_ERROR_STOP=1 -U postgres -d postgres',
    {
      input: `update public.media_files set created_at = now() - interval '100 days' where storage_path = '${oldPath}';`,
    },
  );
  const purgeUrl = `${API_URL}/functions/v1/purge-old-recordings`;
  {
    const res = await fetch(purgeUrl, { method: 'POST', headers: { 'x-cron-secret': 'errado' } });
    check(res.status === 401, 'limpeza: sem o segredo certo responde 401', `${res.status}`);
  }
  {
    const res = await fetch(purgeUrl, {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET ?? '' },
    });
    const body = await res.json().catch(() => ({}));
    const { data: oldFile } = await bucket(member).download(oldPath);
    const { data: keepFile } = await bucket(member).download(keepPath);
    const { data: rows } = await member
      .from('media_files')
      .select('storage_path')
      .in('storage_path', [oldPath, keepPath]);
    check(
      res.status === 200 &&
        body.removedFiles >= 1 &&
        !oldFile &&
        Boolean(keepFile) &&
        rows?.length === 1 &&
        rows[0].storage_path === keepPath,
      'limpeza: apaga gravação de ensaio com mais de 90 dias (pela API do Storage) e mantém a referência',
      `${res.status} ${JSON.stringify(body)}`,
    );
  }
  // Tira o áudio de referência do teste
  await bucket(member).remove([keepPath]);
  await member.from('media_files').delete().eq('storage_path', keepPath);
}

// ---------------------------------------------------------------- auditoria: ataques pela API
// Tenta explorar, por fora da interface, cada brecha que a auditoria de 08/12/2026 fechou, e o
// que um visitante sem login alcança só com a chave publicável (que é pública).
{
  const { data: me } = await member.auth.getUser();
  {
    const { error } = await member.rpc('save_push_subscription', {
      p_endpoint: 'https://interno.exemplo/hook',
      p_p256dh: 'k',
      p_auth: 'a',
    });
    check(
      error?.code === '23514',
      'ataque: endpoint de push fora dos serviços conhecidos é recusado (SSRF)',
      error?.code ?? 'sem erro',
    );
  }
  {
    for (let i = 0; i < 12; i++) {
      await member.rpc('save_push_subscription', {
        p_endpoint: `https://fcm.googleapis.com/fcm/send/ataque-${i}`,
        p_p256dh: 'k',
        p_auth: 'a',
      });
    }
    const { data: subs } = await member.from('push_subscriptions').select('id');
    check(
      subs?.length === 10,
      'ataque: registrar aparelhos em série para no teto de 10 por conta',
      `${subs?.length}`,
    );
    await member.from('push_subscriptions').delete().like('endpoint', '%/ataque-%');
  }
  {
    const { error } = await member
      .from('audit_logs')
      .insert({ action: 'member_deleted', entity: 'profiles', details: { forjado: true } });
    check(
      error?.code === '42501',
      'ataque: integrante não forja linha na auditoria',
      error?.code ?? 'sem erro',
    );
  }
  {
    const { error } = await member
      .from('profiles')
      .update({ display_name: 'x'.repeat(5000) })
      .eq('id', me.user.id)
      .select('id');
    check(
      error?.code === '23514',
      'ataque: texto gigante no próprio perfil é recusado pelo banco',
      error?.code ?? 'sem erro',
    );
  }

  const visitor = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
  for (const table of [
    'profiles',
    'songs',
    'song_chords',
    'events',
    'notifications',
    'audit_logs',
    'push_subscriptions',
    'media_files',
    'feedback',
  ]) {
    const { data, error } = await visitor.from(table).select('*').limit(1);
    check(
      Boolean(error) && !data?.length,
      `ataque: visitante sem login não lê ${table}`,
      error?.code ?? `${data?.length} linha(s)`,
    );
  }
  {
    const { data, error } = await visitor.rpc('get_dashboard');
    check(
      Boolean(error) && !data,
      'ataque: visitante sem login não chama RPC',
      error?.code ?? 'sem erro',
    );
  }
  {
    const { data, error } = await visitor.storage.from('audios').list('reference');
    check(
      Boolean(error) || data?.length === 0,
      'ataque: visitante sem login não lista os áudios',
      error?.message ?? `${data?.length} arquivo(s)`,
    );
  }
  {
    const res = await fetch(`${API_URL}/functions/v1/send-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-secret': 'errado' },
      body: JSON.stringify({ notification_id: '00000000-0000-4000-8000-000000000000' }),
    });
    check(
      res.status === 401 || res.status === 500,
      'ataque: send-push sem o segredo certo não envia nada',
      `${res.status}`,
    );
  }
}

// ---------------------------------------------------------------- uso do plano gratuito
{
  {
    const { data, error } = await member.rpc('usage_snapshot');
    check(
      error?.code === '42501' && !data,
      'integrante: não vê o uso do plano',
      error?.code ?? 'sem erro',
    );
  }
  {
    const { data, error } = await admin.rpc('usage_snapshot');
    const db = data?.database;
    check(
      !error && db?.used_bytes > 0 && db?.limit_bytes > db?.used_bytes && db?.alerting === false,
      'admin: vê o uso do banco, abaixo do limite',
      error?.message ?? JSON.stringify(data),
    );
    check(
      data?.storage?.limit_bytes > 0 && data?.storage?.alert_percent === db?.alert_percent,
      'admin: vê o uso dos áudios com o mesmo limiar',
      JSON.stringify(data?.storage),
    );
  }
  for (const [who, client] of [
    ['integrante', member],
    ['admin', admin],
  ]) {
    const { error } = await client.rpc('check_usage_alerts');
    check(
      error?.code === '42501',
      `${who}: não dispara o aviso de uso pela API`,
      error?.code ?? 'sem erro',
    );
  }
  {
    const { data } = await member.from('usage_limits').select('resource');
    const { error } = await admin
      .from('usage_limits')
      .update({ limit_bytes: 1 })
      .eq('resource', 'database');
    check(data?.length === 0, 'integrante: não lê os limites do plano', `${data?.length}`);
    check(
      error?.code === '42501',
      'admin: não muda os limites pela API',
      error?.code ?? 'sem erro',
    );
  }
}

// ---------------------------------------------------------------- limite de tentativas de login
// Conta descartável só deste teste: travar um usuário demo quebraria o resto do E2E.
{
  const { SERVICE_ROLE_KEY } = process.env;
  const email = `limite-${Date.now()}@demo.local`;
  const created = await fetch(`${API_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password: DEMO_PASSWORD, email_confirm: true }),
  });
  check(created.ok, 'limite de login: cria a conta descartável', `${created.status}`);

  const tryLogin = async (who, password) => {
    const res = await fetch(`${API_URL}/functions/v1/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
      body: JSON.stringify({ email: who, password }),
    });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => ({})) };
  };
  // Três erradas e uma com a senha certa; devolve o que a pessoa veria.
  const sequence = async (who) => {
    const seen = [];
    for (const password of ['errada-1', 'errada-2', 'errada-3', DEMO_PASSWORD]) {
      const r = await tryLogin(who, password);
      seen.push({ ...r, summary: `${r.status} ${r.body.error ?? 'sem erro'}` });
    }
    return seen;
  };

  const real = await sequence(email);
  const ghost = await sequence(`ninguem-${Date.now()}@demo.local`);
  check(
    real.map((r) => r.status).join() === '401,401,401,429',
    'limite de login: 3 erradas e a 4ª, com a senha certa, é barrada',
    real.map((r) => r.summary).join(' | '),
  );
  const wait = real[3].body.retryAfterSeconds;
  check(
    real[0].body.attemptsLeft === 2 &&
      real[2].body.retryAfterSeconds === 15 &&
      wait > 0 &&
      wait <= 15 &&
      real[3].headers.get('retry-after') === String(wait) &&
      real[3].headers.get('cache-control') === 'no-store' &&
      !real[3].body.access_token,
    'limite de login: espera de 15 s, com Retry-After e sem token',
    JSON.stringify(real[3].body),
  );
  // A espera da 4ª pode diferir em 1 s entre os dois; o resto da mensagem é idêntico.
  const shape = (list) => list.map((r) => r.summary.replace(/Aguarde \d+/, 'Aguarde N')).join();
  check(
    shape(real) === shape(ghost),
    'limite de login: e-mail inexistente recebe a mesma sequência e as mesmas mensagens',
    ghost.map((r) => r.summary).join(' | '),
  );

  await new Promise((resolve) => setTimeout(resolve, 16_000));
  const after = await tryLogin(email, DEMO_PASSWORD);
  check(
    after.status === 200 && Boolean(after.body.access_token && after.body.refresh_token),
    'limite de login: depois da espera a senha certa entra',
    `${after.status} ${after.body.error ?? ''}`,
  );
  const reset = await tryLogin(email, 'errada');
  check(
    reset.status === 401 && reset.body.attemptsLeft === 2,
    'limite de login: o sucesso zera a contagem',
    JSON.stringify(reset.body),
  );

  // Rajada em paralelo: não passam mais que 3 senhas antes do bloqueio.
  const target = `rajada-${Date.now()}@demo.local`;
  const burst = await Promise.all(Array.from({ length: 12 }, () => tryLogin(target, 'errada')));
  const tried = burst.filter((r) => r.status === 401).length;
  check(
    tried >= 1 && tried <= 3 && burst.every((r) => r.status === 401 || r.status === 429),
    'ataque: 12 senhas em paralelo, no máximo 3 chegam a ser testadas',
    burst.map((r) => r.status).join(),
  );

  const anon = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
  for (const [who, client] of [
    ['visitante', anon],
    ['admin', admin],
  ]) {
    const rpc = await client.rpc('login_register_success', { p_key: 'x' });
    const table = await client.from('login_attempts').select('key_hash');
    check(
      Boolean(rpc.error) && Boolean(table.error),
      `${who}: não zera o limite de login nem lê a tabela`,
      `${rpc.error?.code ?? 'sem erro'} ${table.error?.code ?? 'sem erro'}`,
    );
  }

  // Sugestões de links: cache e limite diário só da service_role.
  for (const [who, client] of [
    ['visitante', anon],
    ['admin', admin],
  ]) {
    const cache = await client.from('lookup_cache').select('key');
    const usage = await client.from('lookup_usage').select('user_id');
    const take = await client.rpc('lookup_usage_take', { p_user: crypto.randomUUID(), p_cap: 40 });
    const put = await client.rpc('lookup_cache_put', { p_key: 'x', p_payload: {} });
    check(
      Boolean(cache.error) && Boolean(usage.error) && Boolean(take.error) && Boolean(put.error),
      `${who}: não lê o cache nem o limite de sugestões, nem grava neles`,
      [cache, usage, take, put].map((r) => r.error?.code ?? 'sem erro').join(' '),
    );
  }
}

if (failures) {
  console.log(`\n${failures} verificação(ões) falharam.`);
  process.exit(1);
}
console.log('\nTodas as verificações de API passaram.');
