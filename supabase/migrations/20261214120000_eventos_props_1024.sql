-- Soccermon 0.11.2: o props dos eventos sobe de 512 pra 1024 bytes.
-- Na 0.11.1 o match_end ganhou o fps_min_jogo e passou dos 512 (jsonb ocupa ~1,45x o texto): o banco recusava todos,
-- e com eles o lote inteiro (match_skip e run_end iam junto). De 08/12 a 14/12 o funil ficou sem o apito da 1ª.
-- O teto continua barrando abuso com a chave pública; o track.test.ts cobra a folga do match_end.

alter table public.game_events drop constraint if exists game_events_props_check;
alter table public.game_events add constraint game_events_props_check check (pg_column_size(props) <= 1024);
