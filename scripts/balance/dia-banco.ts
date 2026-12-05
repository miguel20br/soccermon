/**
 * Copa do Dia no ar: baixa (só leitura) as tentativas de `daily_runs` sem nada pessoal (sem usuário, treinador nem
 * clube): dia, motor, vitórias, título e as partidas (placar, pênaltis e o time escalado de cada uma).
 *
 * Junto, em <saida>-partidas.json: os `match_end` desde a data (fase, Δ nota do time − rival, vitória, pênaltis, modo e
 * versão), pra curva de zebra de quem joga de verdade.
 *
 * Uso (da pasta com o .env.local): npx tsx <worktree>/scripts/balance/dia-banco.ts <saida.json> [desde 2026-11-20]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const [out, since = '2026-11-20'] = process.argv.slice(2);
const url =
    process.env.POSTGRES_URL_NON_POOLING ??
    readFileSync('.env.local', 'utf8')
        .match(/^POSTGRES_URL_NON_POOLING=(.*)$/m)?.[1]
        ?.trim()
        .replace(/^"|"$/g, '');
if (!out || !url) throw new Error('uso: dia-banco.ts <saida.json> [desde]; precisa do POSTGRES_URL_NON_POOLING');
// o pg trata sslmode=require como verificação completa; o Supabase usa certificado próprio (como o stats.ts)
const conn = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
    await client.query('begin read only');
    const { rows } = await client.query(
        `select day::text, engine_version, wins, champion, finished_at is not null as done,
                (select jsonb_agg(jsonb_build_object('gf', m->'gf', 'ga', m->'ga', 'pen', m->'pen', 'team', m->'team'))
                   from jsonb_array_elements(matches) m) as matches
           from public.daily_runs where day >= $1 order by day`,
        [since],
    );
    const partidas = await client.query(
        `select props->'stage' as stage, props->'delta' as delta, props->'won' as won, props->'shootout' as so,
                props->'mode' as mode, app_version as v
           from public.game_events where name = 'match_end' and created_at >= $1`,
        [since],
    );
    await client.query('rollback');
    writeFileSync(out, JSON.stringify(rows));
    writeFileSync(out.replace(/\.json$/, '-partidas.json'), JSON.stringify(partidas.rows));
    console.log(`${rows.length} tentativas e ${partidas.rows.length} partidas desde ${since} → ${out}`);
} finally {
    await client.end();
}
