-- Liga com seed por trecho (achados M-01/U-04 da revisão geral, 04/12/2026). Antes, o "Jogar" entregava a seed da
-- partida inteira e o navegador testava ordens em casa até achar a que ganhava. Agora a Edge Function `liga` abre a
-- seed de cada trecho de 2 minutos só quando a tela chega nele (ação `trecho`) e guarda aqui cada pedido: o trecho
-- aberto e a trava das ordens mandadas com ele (a ordem só vale a partir do 1º trecho ainda fechado). As ordens até o
-- último pedido ficam na coluna `orders` (que antes só era gravada no fim). No `resultado`, a função confere que
-- nenhuma ordem mexeu num trecho já aberto. Aplicar junto com o deploy da função `liga` da 0.10.2 (a função nova lê e
-- grava esta coluna). Até 21 pedidos: trechos 1–20 e o 21, só dos pênaltis.
alter table public.league_matches
    add column trechos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(trechos) = 'array' and jsonb_array_length(trechos) <= 21);
