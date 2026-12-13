// compresseurs-reglages.mjs (v73) : réglages « neuf et un peu sale » des textures des compresseurs, sans dépendance
// (lu par outils/compresseurs-neufs.mjs et par essais/compresseurs-neufs.test.mjs).
//
// Règle de François (2026-12-04) : pas de peinture usée, écaillée ou rouillée ; la machine est NEUVE et un peu sale.
// o = réglages d'origine d'un matériau dans le générateur de pieces-3d (tools/<outil>/src/salissure.js, setUse) :
//  - peinture intacte : ni décoloration (fade), ni éclats ni rayures (wear), ni rouille (rust), ni croûtes de boue
//    séchée (crust : de loin, ces plaques grises se lisent comme de la peinture partie) ;
//  - peinture encore lustrée : rugosité ×0,75 (les métaux nus et le caoutchouc gardent la leur) ;
//  - un peu sale : voile de poussière de roc (×0,45, surtout sur les dessus), éclaboussures de boue (×0,6, surtout en
//    bas), coulées de crasse et huile discrètes (×0,3).
// Les valeurs par défaut (0,2 ; 0,3 ; 0,2 ; 0,4 ; 0,6) sont celles de setUse().
export const NEUF = o => ({
  ...o, fade: 0, wear: 0, rust: 0, crust: 0,
  oil: (o.oil ?? 0.2) * 0.3, dust: (o.dust ?? 0.3) * 0.45, mud: (o.mud ?? 0.2) * 0.6, streaks: (o.streaks ?? 0.4) * 0.3,
  ...(o.metal || o.rubber ? {} : { rough: +((o.rough ?? 0.6) * 0.75).toFixed(4) }),
});

// Les trois compresseurs du jeu et l'outil de pieces-3d dont chacun vient (tools/<outil>).
export const MACHINES = [
  { fichier: 'r55.glb', outil: 'compresseur-r55' },
  { fichier: 'surcompresseur_r55_booster.glb', outil: 'surcompresseur' },
  { fichier: 'SM_Compresseur_R110.glb', outil: 'compresseur-r110' },
];
