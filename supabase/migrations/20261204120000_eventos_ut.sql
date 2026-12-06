-- Soccermon 0.10.1: eventos do Time Ultimate (revisão do UT, A1). 'ut_match_end' (Batalha ou jogo do Draft: nível,
-- resultado, Fichas, teto do dia), 'ut_pack' (tipo, quantos, repetidas), 'ut_buy' (carta, Pick ou pacote, preço) e
-- 'ut_evo' (começou, passo, desistiu). Sem dado pessoal.
-- Mesma lista da 20261111120000, com os quatro a mais. Aplicar ANTES de ligar `UT_EVENTS` (src/analytics/track.ts):
-- um nome fora da lista derruba o lote inteiro de eventos daquele envio. Produção só com o ok do Miguel.

alter table public.game_events drop constraint if exists game_events_name_check;
alter table public.game_events add constraint game_events_name_check check (
    name in (
        'session_start', 'screen', 'onboarding_done', 'run_start', 'formation', 'pick', 'match_end',
        'run_end', 'reward', 'run_abandon', 'club_color', 'setting', 'login', 'error', 'share',
        'shop_buy', 'shop_leave', 'coach_shown', 'coach_next', 'coach_skip',
        'match_skip', 'duel_join', 'duel_match_end', 'first_leave', 'nav',
        'ut_match_end', 'ut_pack', 'ut_buy', 'ut_evo'
    )
);
