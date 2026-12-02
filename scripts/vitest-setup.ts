// O dicionário em inglês é um pedaço à parte no jogo (src/i18n/index.ts, `loadLang`); nos testes ele já vem carregado.
import { loadLang } from '../src/i18n';

await loadLang('en');
