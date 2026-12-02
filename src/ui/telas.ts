/**
 * Telas fora da Home (copa, Duelo, Perfil, Configurações...): um pedaço à parte, fora do index-*.js que todo mundo
 * baixa antes do JOGAR. O App (`src/ui/telas-lazy.tsx`) baixa este pedaço quando a Home fica ociosa, ou na hora, se o
 * save abrir direto numa delas. O CSS delas segue no index-*.css, na mesma ordem (`src/ui/index-css.ts`).
 */
export { Duel } from './duel/Duel';
export { Collection } from './screens/Collection';
export { Credits } from './screens/Credits';
export { CupMap, EventScreen, GroupScreen, Training } from './screens/CupMap';
export { Daily } from './screens/Daily';
export { Draft } from './screens/Draft';
export { Help } from './screens/Help';
export { Liga } from './screens/Liga';
export { Lineup } from './screens/Lineup';
export { Match } from './screens/Match';
export { Profile } from './screens/Profile';
export { Result } from './screens/Result';
export { Reward } from './screens/Reward';
export { Settings } from './screens/Settings';
export { Shop } from './screens/Shop';
export { TrophyRoom } from './screens/TrophyRoom';
