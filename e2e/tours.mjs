// Só para o Supabase LOCAL do CI: marca todos os tutoriais como já vistos para todas as contas
// que existem agora. Sem isso o tutorial cobriria as telas dos roteiros e das capturas. O
// cenário do próprio tutorial (fluxos.mjs) cria a conta dele depois.
// A lista de telas é conferida por src/features/tour/tours.test.ts.
export const TOUR_KEYS = [
  'inicio',
  'escalas',
  'repertorio',
  'musica',
  'agenda',
  'comunicados',
  'mais',
];

export async function markToursSeen({ API_URL, SERVICE_ROLE_KEY } = process.env) {
  if (!API_URL || !SERVICE_ROLE_KEY) throw new Error('Defina API_URL e SERVICE_ROLE_KEY.');
  const headers = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };
  const profiles = await fetch(`${API_URL}/rest/v1/profiles?select=id`, { headers });
  if (!profiles.ok) throw new Error(`perfis: ${profiles.status} ${await profiles.text()}`);
  const rows = (await profiles.json()).flatMap(({ id }) =>
    TOUR_KEYS.map((tour_key) => ({ user_id: id, tour_key, version: 9999, outcome: 'completed' })),
  );
  const saved = await fetch(`${API_URL}/rest/v1/tour_progress?on_conflict=user_id,tour_key`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(rows),
  });
  if (!saved.ok) throw new Error(`tour_progress: ${saved.status} ${await saved.text()}`);
}
