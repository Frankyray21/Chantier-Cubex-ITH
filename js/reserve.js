// reserve.js (v77) : les calculs du lancement, gardés dans l'appareil.
//
// Chaque lancement refaisait les mêmes calculs : usure de la Cubex, galerie, pose des boyaux du mât, saleté lavable…
// Leur résultat ne dépend que de leurs données d'entrée et du code du jeu. Ici, un résultat est rangé dans le navigateur
// (IndexedDB « cubex-calculs ») sous une clé faite de quatre parts :
//   - le nom du calcul ;
//   - l'empreinte du code du jeu (champ « code » de hors-ligne.json : tous les fichiers de js/ et de vendor/) ;
//   - l'empreinte de l'arithmétique du navigateur (sinus, exponentielles… : la galerie en dépend au dernier bit) ;
//   - l'empreinte de TOUTES les données d'entrée du calcul, nombre par nombre (Hacheur).
// Mêmes entrées, même code, même arithmétique : le résultat gardé est celui qu'on aurait recalculé. Une entrée qui
// change d'un seul bit, ou un fichier de code qui change, donne une autre clé : le calcul est refait, puis gardé.
// Rien n'est donc jamais « deviné » : la réserve ne répond que pour des entrées qu'elle a déjà vues en entier.
//
// Écriture en deux temps. Pendant une mise à jour du jeu, une page peut tourner avec un mélange de vieux et de nouveaux
// fichiers : son code ne serait pas celui que dit la clé. Chaque résultat est donc écrit tout de suite (IndexedDB le
// recopie à l'appel : ce qu'on change ensuite dans le tableau n'y entre pas), mais au nom d'une séance ; il ne sera relu
// aux lancements suivants que si la séance a été confirmée (confirme), une fois vérifié que le code chargé est bien
// celui de la liste (reserve-garde.js). Une séance jamais confirmée (page fermée trop tôt, mise à jour en cours) est
// effacée au ménage.
//
// Lecture à la demande. À l'ouverture, seules les fiches (clé, taille, date) sont lues. Un calcul fait d'abord la clé de
// ses entrées, demande ce résultat-là (lis), puis le prend s'il est arrivé (prend) : on ne relit jamais un résultat qui
// ne servira pas à ce lancement (autre réglage de qualité, autre appareil d'affichage).
//
// Sans IndexedDB (navigation privée, vieux navigateur, espace plein), tout marche comme avant : on calcule.
// Module sans DOM ni three : il sert au jeu et aux essais (essais/reserve.test.mjs, avec une fausse base).

/** Un résultat qui n'a servi à aucun lancement depuis ce nombre de jours est retiré. */
export const PEREMPTION = 30;
/** La date de dernier usage d'une fiche n'est récrite que si elle a plus de ce nombre de jours. */
export const RAFRAICHI = 5;
/** Une séance jamais confirmée est effacée après ce délai (ms) : une autre fenêtre peut être en plein lancement. */
export const DELAI_ORPHELINE = 3600000;
/** Taille de la réserve au-delà de laquelle les résultats les plus anciens sont retirés (octets). */
export const PLAFOND = 192 * 1048576;
/** Un résultat plus gros que cela n'est pas gardé (octets). */
export const FICHE_MAX = 64 * 1048576;
/** Attente d'une lecture au plus (ms) : au-delà, la réserve est tenue pour trop lente et on calcule. */
export const ATTENTE_LECTURE = 2500;
const JOUR = 86400000;

// ---------------------------------------------------------------------------------------------------------- empreinte
const rotl = (x, r) => (x << r) | (x >>> (32 - r));
const P1 = 0x9E3779B1 | 0, P2 = 0x85EBCA77 | 0, P3 = 0xC2B2AE3D | 0, P5 = 0x165667B1 | 0;
const fmix = h => { h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; return h >>> 0; };
const hex8 = n => (n >>> 0).toString(16).padStart(8, '0');
const F64 = new Float64Array(1), U64 = new Uint32Array(F64.buffer);
const NAN32 = 0x7FC00000;
const ENTIERS = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array,
  typeof BigInt64Array !== 'undefined' ? BigInt64Array : null, typeof BigUint64Array !== 'undefined' ? BigUint64Array : null];

/**
 * Empreinte de 64 bits d'une suite de données (nombres, textes, tableaux typés, listes), mot de 32 bits par mot.
 * Quatre voies, chacune avec deux chaînes sans lien entre elles (un tour de xxHash32 et un tour de type FNV) : chaque
 * tour est une bijection de son état, et du mot reçu ; deux suites qui ne diffèrent que par un mot n'ont donc jamais
 * la même empreinte, et deux suites quelconques ne l'ont qu'une fois sur 2^64. Chaque donnée est précédée de son type
 * et de sa taille : [1, 2] puis [3] ne se confond pas avec [1] puis [2, 3], ni un Uint16Array avec un Int16Array.
 * Les NaN des flottants sont tous comptés comme le même (leur signe varie d'un chemin de calcul à l'autre sans que
 * rien d'autre ne change) ; -0 et +0 restent distincts.
 */
export class Hacheur {
  constructor() {
    this.a1 = 0x24234428; this.a2 = P2; this.a3 = 0; this.a4 = 0x61C8864F;
    this.b1 = 0x2F0B4A1D; this.b2 = 0x7A9C3E55; this.b3 = 0x5851F42D; this.b4 = 0x14057B7E;
    this.n = 0;
  }
  mot(w) {
    switch (this.n++ & 3) {
      case 0: this.a1 = Math.imul(rotl((this.a1 + Math.imul(w, P2)) | 0, 13), P1); this.b1 = Math.imul(rotl(this.b1, 5) ^ w, P3); break;
      case 1: this.a2 = Math.imul(rotl((this.a2 + Math.imul(w, P2)) | 0, 13), P1); this.b2 = Math.imul(rotl(this.b2, 5) ^ w, P3); break;
      case 2: this.a3 = Math.imul(rotl((this.a3 + Math.imul(w, P2)) | 0, 13), P1); this.b3 = Math.imul(rotl(this.b3, 5) ^ w, P3); break;
      default: this.a4 = Math.imul(rotl((this.a4 + Math.imul(w, P2)) | 0, 13), P1); this.b4 = Math.imul(rotl(this.b4, 5) ^ w, P3);
    }
  }
  // u : Uint32Array ; nan : les motifs de NaN (flottants de 32 bits) sont ramenés à un seul
  _mots(u, nan) {
    const n = u.length; let i = 0;
    while (i < n && (this.n & 3)) { let w = u[i++]; if (nan && (w & 0x7FFFFFFF) > 0x7F800000) w = NAN32; this.mot(w); }
    let a1 = this.a1, a2 = this.a2, a3 = this.a3, a4 = this.a4, b1 = this.b1, b2 = this.b2, b3 = this.b3, b4 = this.b4;
    const debut = i, fin = i + ((n - i) & ~3);
    if (nan) for (; i < fin; i += 4) {
      let w = u[i], x = u[i + 1], y = u[i + 2], z = u[i + 3];
      if ((w & 0x7FFFFFFF) > 0x7F800000) w = NAN32; if ((x & 0x7FFFFFFF) > 0x7F800000) x = NAN32;
      if ((y & 0x7FFFFFFF) > 0x7F800000) y = NAN32; if ((z & 0x7FFFFFFF) > 0x7F800000) z = NAN32;
      a1 = Math.imul(rotl((a1 + Math.imul(w, P2)) | 0, 13), P1); b1 = Math.imul(rotl(b1, 5) ^ w, P3);
      a2 = Math.imul(rotl((a2 + Math.imul(x, P2)) | 0, 13), P1); b2 = Math.imul(rotl(b2, 5) ^ x, P3);
      a3 = Math.imul(rotl((a3 + Math.imul(y, P2)) | 0, 13), P1); b3 = Math.imul(rotl(b3, 5) ^ y, P3);
      a4 = Math.imul(rotl((a4 + Math.imul(z, P2)) | 0, 13), P1); b4 = Math.imul(rotl(b4, 5) ^ z, P3);
    } else for (; i < fin; i += 4) {
      const w = u[i], x = u[i + 1], y = u[i + 2], z = u[i + 3];
      a1 = Math.imul(rotl((a1 + Math.imul(w, P2)) | 0, 13), P1); b1 = Math.imul(rotl(b1, 5) ^ w, P3);
      a2 = Math.imul(rotl((a2 + Math.imul(x, P2)) | 0, 13), P1); b2 = Math.imul(rotl(b2, 5) ^ x, P3);
      a3 = Math.imul(rotl((a3 + Math.imul(y, P2)) | 0, 13), P1); b3 = Math.imul(rotl(b3, 5) ^ y, P3);
      a4 = Math.imul(rotl((a4 + Math.imul(z, P2)) | 0, 13), P1); b4 = Math.imul(rotl(b4, 5) ^ z, P3);
    }
    this.a1 = a1; this.a2 = a2; this.a3 = a3; this.a4 = a4; this.b1 = b1; this.b2 = b2; this.b3 = b3; this.b4 = b4;
    this.n += fin - debut;
    while (i < n) { let w = u[i++]; if (nan && (w & 0x7FFFFFFF) > 0x7F800000) w = NAN32; this.mot(w); }
  }
  _nombre(x) {
    if (x !== x) { this.mot(0); this.mot(0x7FF80000); return; }
    F64[0] = x; this.mot(U64[0]); this.mot(U64[1]);
  }
  /** Ajoute une donnée : null, nombre, booléen, texte, tableau typé ou liste de données. Autre chose : TypeError. */
  ajoute(e) {
    if (e === null || e === undefined) { this.mot(0x4E000000); return this; }
    const t = typeof e;
    if (t === 'number') { this.mot(0x4E000001); this._nombre(e); return this; }
    if (t === 'boolean') { this.mot(e ? 0x4E000003 : 0x4E000002); return this; }
    if (t === 'string') { this.mot(0x4E000004); this.mot(e.length); for (let i = 0; i < e.length; i++) this.mot(e.charCodeAt(i)); return this; }
    if (Array.isArray(e)) { this.mot(0x4E000005); this.mot(e.length); for (let i = 0; i < e.length; i++) this.ajoute(e[i]); return this; }
    if (e instanceof Float32Array) { this.mot(0x4E000006); this.mot(e.length); this._mots(new Uint32Array(e.buffer, e.byteOffset, e.length), true); return this; }
    if (e instanceof Float64Array) { this.mot(0x4E000007); this.mot(e.length); for (let i = 0; i < e.length; i++) this._nombre(e[i]); return this; }
    const rang = ENTIERS.findIndex(C => C && e instanceof C);
    if (rang < 0) throw new TypeError('donnée de calcul sans empreinte : ' + (e?.constructor?.name || t));
    this.mot(0x4E000100 + rang); this.mot(e.length);
    const o = e.byteLength;
    if (e.byteOffset % 4 === 0 && o % 4 === 0) this._mots(new Uint32Array(e.buffer, e.byteOffset, o >> 2), false);
    else { const c = new Uint8Array((o + 3) & ~3); c.set(new Uint8Array(e.buffer, e.byteOffset, o)); this._mots(new Uint32Array(c.buffer), false); }
    return this;
  }
  /** L'empreinte : 16 chiffres hexadécimaux. On peut continuer d'ajouter ensuite. */
  fin() {
    const n = this.n;
    const x = fmix((rotl(this.a1, 1) + rotl(this.a2, 7) + rotl(this.a3, 12) + rotl(this.a4, 18) + n) | 0);
    const y = fmix((this.b1 ^ rotl(this.b2, 9) ^ rotl(this.b3, 17) ^ rotl(this.b4, 23) ^ Math.imul(n + 1, P5)) | 0);
    return hex8(x) + hex8(y);
  }
}

/** Empreinte d'une donnée (voir Hacheur.ajoute). */
export const empreinteDe = e => new Hacheur().ajoute(e).fin();

/**
 * Empreinte de l'arithmétique de ce navigateur : ordre des octets en mémoire et résultats des fonctions de Math sur
 * quelques centaines de valeurs. Un navigateur dont le sinus ou l'exponentielle rend un autre dernier bit calculerait
 * une autre galerie : il a d'autres clés et ne relit pas les résultats d'un autre.
 */
export function plateforme() {
  const h = new Hacheur();
  for (let i = 1; i <= 96; i++) {
    const a = i * 0.731 + 0.1, b = 1e3 * i + 0.37, c = 1 / (1 + a);
    h._nombre(Math.sin(a)); h._nombre(Math.cos(a)); h._nombre(Math.tan(a)); h._nombre(Math.sin(b * 127.1)); h._nombre(Math.cos(b * 311.7));
    h._nombre(Math.exp(a / 7)); h._nombre(Math.exp(-a * a)); h._nombre(Math.log(a)); h._nombre(Math.pow(a, 1.7)); h._nombre(a ** (2 / 2.6));
    h._nombre(Math.hypot(a, b)); h._nombre(Math.hypot(a, b, 3)); h._nombre(Math.atan2(a, b)); h._nombre(Math.sqrt(a)); h._nombre(Math.cbrt(b));
    h._nombre(Math.acos(c)); h._nombre(Math.asin(c)); h._nombre(Math.atan(a)); h._nombre(Math.sinh(a / 9)); h._nombre(Math.tanh(a / 9));
    h._nombre(Math.expm1(a / 50)); h._nombre(Math.log1p(a)); h._nombre(Math.log2(b)); h._nombre(Math.fround(a)); h._nombre(Math.round(b * 5e3));
  }
  const petit = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  return (petit ? 'p' : 'g') + h.fin();
}

/** Octets des tableaux typés d'un résultat (objet, liste ou tableau), pour le plafond de la réserve. */
export function poids(v, vus = new Set()) {
  if (!v || typeof v !== 'object' || vus.has(v)) return typeof v === 'string' ? v.length * 2 : 8;
  vus.add(v);
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (v instanceof ArrayBuffer) return v.byteLength;
  let s = 16; for (const k of Array.isArray(v) ? v.keys() : Object.keys(v)) s += poids(v[k], vus);
  return s;
}

// ------------------------------------------------------------------------------------------------------------ réserve
const MAGASINS = ['valeurs', 'fiches', 'seances'];
const partsDe = cle => { const p = String(cle).split('|'); return { nom: p[0], code: p[1], pf: p[2] }; };
let compteur = 0;
const nouvelleSeance = horloge => horloge().toString(36) + '-' + Math.floor(Math.random() * 0xFFFFFFFF).toString(36) + '-' + (compteur++).toString(36);
const garde = ev => { ev?.preventDefault?.(); };   // une lecture ratée ne doit pas faire échouer les autres

// Délai qui ne compte que le temps où la page pouvait recevoir les réponses d'IndexedDB. Au lancement, une longue tâche
// (plusieurs secondes sur une tablette lente) retient en file ces réponses comme la minuterie : compté à l'horloge, le
// délai d'ouverture expirait avant une base pourtant prête (v77, essai 4 fois plus lent : pas de réserve). Un tic en
// retard compte pour deux pas au plus. Rend de quoi l'arrêter.
function delaiLibre(ms, f, pas = Math.min(100, ms)) {
  const maintenant = () => globalThis.performance?.now?.() ?? Date.now();
  let reste = ms > 0 ? ms : 0, avant = maintenant(), id = 0;
  const tic = () => {
    const t = maintenant(); reste -= Math.min(Math.max(t - avant, 0), 2 * pas); avant = t;
    if (reste <= 0) f(); else id = setTimeout(tic, pas);
  };
  id = setTimeout(tic, pas);
  return () => clearTimeout(id);
}

/**
 * Ouvre la réserve et y lit les fiches des résultats utilisables (séance confirmée, même code, même arithmétique).
 *   code : empreinte du code du jeu (obligatoire) ; pf : empreinte de l'arithmétique (plateforme()) ;
 *   ecrit : false = lecture seule (la séance ne pourra pas être confirmée : rien n'est écrit) ;
 *   idb : indexedDB ; nom : nom de la base ; horloge : () → millisecondes ; delai : attente de l'ouverture (ms où la
 *   page était libre, voir delaiLibre) ;
 *   attente : attente d'une lecture (ms) ; plafond : taille au plus (octets) ;
 *   lecture : () → true si l'on peut lire maintenant, demandé avant chaque lecture (false, ou une erreur : rien n'est
 *   lu, on calculera ; reserve-garde.js s'en sert pour ne rien lire pendant une mise à jour du jeu).
 * Promesse de la réserve, ou de null si le navigateur n'en offre pas (ou ne répond pas à temps). Jamais d'erreur levée,
 * ni ici ni par aucune fonction de la réserve :
 *   cle(nom, entrees)  → clé d'un calcul (texte), ou null si une entrée n'a pas d'empreinte ;
 *   lis(cles)          → va chercher ces résultats-là s'ils sont gardés. Promesse du nombre de résultats arrivés ;
 *   prend(cle)         → résultat arrivé, ou undefined. Rendu une seule fois (il appartient ensuite à l'appelant) ;
 *   refuse(cle)        → le résultat rendu ne convenait pas (abîmé) : il sera effacé et pourra être noté de nouveau ;
 *   note(cle, valeur)  → garde un résultat (recopié tout de suite) au nom de cette séance ; true si écrit ;
 *   libere()           → rend la mémoire des résultats arrivés dont personne n'a voulu ;
 *   confirme()         → la séance est sûre : ses résultats serviront aux lancements suivants. Promesse de true ;
 *   abandonne()        → la séance n'est pas sûre : ses résultats sont effacés. Promesse ;
 *   menage(complet)    → retire séances abandonnées, résultats périmés et, si complet, ceux d'un autre code ;
 *   bilan()            → compteurs (essais, mesures) ; ferme() ferme la base.
 */
export function ouvreReserve({ idb = globalThis.indexedDB, nom = 'cubex-calculs', code, pf = plateforme(), ecrit = true, horloge = Date.now,
  delai = 4000, attente = ATTENTE_LECTURE, plafond = PLAFOND, seance = null, lecture = null } = {}) {
  return new Promise(tient => {
    let fini = false, arrete = () => { };
    const rend = v => { if (!fini) { fini = true; arrete(); tient(v); } };
    if (!idb || !code || /\|/.test(code) || /\|/.test(pf)) { rend(null); return; }
    let dem;
    try { dem = idb.open(nom, 1); } catch (_) { rend(null); return; }
    arrete = delaiLibre(delai, () => rend(null));
    dem.onupgradeneeded = () => { try { for (const m of MAGASINS) dem.result.createObjectStore(m); } catch (_) { } };
    dem.onerror = ev => { garde(ev); rend(null); };
    dem.onblocked = () => rend(null);
    dem.onsuccess = () => {
      const bd = dem.result, quitte = () => { try { bd.close(); } catch (_) { } };
      if (fini) { quitte(); return; }                                   // réponse arrivée après le délai : on s'en passe
      bd.onversionchange = quitte;
      charge(bd, { code, pf, ecrit: !!ecrit, horloge, attente, plafond, seance: seance || nouvelleSeance(horloge), lecture })
        .then(r => { if (fini) r.ferme(); else rend(r); }, () => { quitte(); rend(null); });
    };
  });
}

// Lit les séances et les fiches (jamais les résultats eux-mêmes) et ne retient que les fiches utilisables.
function charge(bd, o) {
  return new Promise((tient, rate) => {
    const fiches = new Map();
    let tx;
    try { tx = bd.transaction(['seances', 'fiches'], 'readonly'); } catch (e) { rate(e); return; }
    const S = tx.objectStore('seances'), F = tx.objectStore('fiches');
    const qs = [S.getAllKeys(), S.getAll(), F.getAllKeys(), F.getAll()];
    let recus = 0, mort = false;
    const echec = ev => { garde(ev); if (!mort) { mort = true; rate(new Error('lecture')); } };
    tx.onabort = echec; tx.onerror = echec;
    for (const q of qs) {
      q.onerror = echec;
      q.onsuccess = () => {
        if (++recus < qs.length || mort) return;
        const sures = new Set(); qs[0].result.forEach((id, i) => { if (qs[1].result[i]?.ok === true) sures.add(id); });
        qs[2].result.forEach((k, i) => {
          const f = qs[3].result[i], p = partsDe(k);
          if (f && sures.has(f.s) && p.code === o.code && p.pf === o.pf) fiches.set(k, f);
        });
      };
    }
    tx.oncomplete = () => { if (!mort) tient(reserve(bd, { ...o, fiches })); };
  });
}

function reserve(bd, { code, pf, ecrit, horloge, attente, plafond, seance, fiches, lecture }) {
  const B = { fiches: fiches.size, lues: 0, octetsLus: 0, trouves: 0, manques: 0, refus: 0, bloquees: 0, notes: 0, octetsNotes: 0, echecs: 0,
    plein: false, lente: false, confirmee: false, abandonnee: false, parNom: {} };
  const valeurs = new Map(), demandees = new Set(), servies = new Set(), notees = new Set(), aEffacer = new Set();
  let ferme = false, clos = false, inscrite = false, courante = null;
  const compte = (cle, champ, n = 1) => { const c = (B.parNom[partsDe(cle).nom] ||= { trouves: 0, manques: 0, notes: 0 }); c[champ] += n; };
  const fin = tx => new Promise(r => { tx.oncomplete = () => r(true); tx.onabort = () => r(false); });
  const permise = () => { if (!lecture) return true; try { return lecture() === true; } catch (_) { return false; } };

  // Une écriture. Les notes d'une même suite de calculs partagent la transaction ; si elle échoue (espace plein…),
  // rien de ce qu'elle portait n'est gardé.
  function ecriture() {
    const tx = bd.transaction(MAGASINS, 'readwrite'), e = { tx, lot: [], seance: false };
    tx.onabort = () => {
      for (const [k, o] of e.lot) if (notees.delete(k)) { B.notes--; B.octetsNotes -= o; B.echecs++; compte(k, 'notes', -1); }
      if (e.seance) inscrite = false;
      if (/Quota/i.test(tx.error?.name || '')) B.plein = true;
    };
    if (!inscrite) { tx.objectStore('seances').put({ ok: false, t: horloge() }, seance); inscrite = true; e.seance = true; }
    Promise.resolve().then(() => { if (courante === e) courante = null; });   // elle ne sera pas reprise au tour suivant
    return e;
  }

  const R = {
    code, pf, seance, ecrit,
    cle(nom, entrees) {
      try { const h = new Hacheur().ajoute(entrees); return `${nom}|${code}|${pf}|${h.n.toString(36)}-${h.fin()}`; } catch (_) { return null; }
    },
    lis(cles) {
      return new Promise(tient => {
        const a = [...new Set(cles)].filter(k => k && fiches.has(k) && !demandees.has(k));
        if (clos || B.lente || !a.length) { tient(0); return; }
        if (!permise()) { B.bloquees += a.length; tient(0); return; }   // pas maintenant (mise à jour du jeu en cours) : on calculera
        let n = 0, fini = false, minuterie = 0, tx;
        const rend = () => { if (!fini) { fini = true; clearTimeout(minuterie); tient(n); } };
        // une fiche sans résultat lisible ne sert à rien : elle pourra être récrite
        const oublie = k => { fiches.delete(k); demandees.delete(k); };
        try { tx = bd.transaction('valeurs', 'readonly'); } catch (_) { tient(0); return; }
        // pas de réponse à temps : on calculera. Le second délai laisse passer une réponse déjà arrivée, qu'un long
        // calcul d'une autre tâche aurait retenue en file avec la minuterie.
        minuterie = setTimeout(() => { minuterie = setTimeout(() => { if (!fini) { B.lente = true; rend(); } }, 60); }, attente);
        const V = tx.objectStore('valeurs');
        for (const k of a) {
          demandees.add(k);
          const q = V.get(k);
          q.onerror = ev => { garde(ev); oublie(k); };
          q.onsuccess = () => {
            if (q.result === undefined) { oublie(k); return; }
            if (fini) return;                                           // arrivé trop tard : on ne le retient pas
            valeurs.set(k, q.result); n++; B.lues++; B.octetsLus += fiches.get(k)?.o || 0;
          };
        }
        tx.oncomplete = rend; tx.onabort = rend;
      });
    },
    prend(cle) {
      if (!cle) return undefined;
      const v = valeurs.get(cle);
      if (v === undefined) { B.manques++; compte(cle, 'manques'); return undefined; }
      valeurs.delete(cle); servies.add(cle); B.trouves++; compte(cle, 'trouves');
      return v;
    },
    refuse(cle) {
      if (!cle || !servies.has(cle)) return;
      servies.delete(cle); fiches.delete(cle); demandees.delete(cle); aEffacer.add(cle);
      B.trouves--; B.refus++; compte(cle, 'trouves', -1);
    },
    note(cle, valeur) {
      if (!cle || !ecrit || ferme || clos || B.plein || B.lente || valeur === undefined || fiches.has(cle) || notees.has(cle)) return false;
      const o = poids(valeur);
      if (o > FICHE_MAX) return false;
      for (let essai = 0; essai < 2; essai++) {
        try {
          const e = courante || (courante = ecriture());
          e.tx.objectStore('valeurs').put(valeur, cle);
          e.tx.objectStore('fiches').put({ s: seance, o, vu: horloge() }, cle);
          e.lot.push([cle, o]);
          notees.add(cle); aEffacer.delete(cle); B.notes++; B.octetsNotes += o; compte(cle, 'notes');
          return true;
        } catch (err) {
          courante = null;                                              // transaction refermée entre-temps : une neuve, une fois
          if (essai || !/Inactive|InvalidState|Finished/i.test(err?.name || '')) { B.echecs++; if (/Quota/i.test(err?.name || '')) B.plein = true; return false; }
        }
      }
      return false;
    },
    libere() { const n = valeurs.size; valeurs.clear(); return n; },
    async confirme() {
      if (clos || !ecrit || B.abandonnee) return false;
      ferme = true;                                                     // plus aucune note : la séance est jugée sur ce qu'elle a écrit
      if (B.confirmee) return true;
      if (!notees.size) { B.confirmee = true; return true; }
      try {
        const tx = bd.transaction(MAGASINS, 'readwrite');
        tx.objectStore('seances').put({ ok: true, t: horloge() }, seance);
        B.confirmee = await fin(tx);
      } catch (_) { B.confirmee = false; }
      return B.confirmee;
    },
    async abandonne() {
      if (clos || B.confirmee) return;
      ferme = true; B.abandonnee = true;
      if (!notees.size && !inscrite) return;
      try {
        const tx = bd.transaction(MAGASINS, 'readwrite'), F = tx.objectStore('fiches'), V = tx.objectStore('valeurs');
        // seulement ce que cette séance a écrit et que personne n'a récrit depuis
        for (const k of notees) { const q = F.get(k); q.onsuccess = () => { if (q.result?.s === seance) { F.delete(k); V.delete(k); } }; }
        tx.objectStore('seances').delete(seance);
        await fin(tx);
      } catch (_) { }
    },
    /**
     * Ménage. complet : la séance est confirmée, son code est sûr : les résultats d'un autre code ou d'une autre
     * arithmétique ne serviront plus, on les retire. Toujours : résultats refusés, séances jamais confirmées (après
     * DELAI_ORPHELINE), résultats sans usage depuis PEREMPTION jours, puis les plus anciens si la réserve dépasse son
     * plafond. Promesse de { retirees, octets, restent, taille }.
     */
    menage(complet = false) {
      return new Promise(tient => {
        const r = { retirees: 0, octets: 0, restent: 0, taille: 0 };
        if (clos) { tient(r); return; }
        let tx;
        try { tx = bd.transaction(MAGASINS, 'readwrite'); } catch (_) { tient(r); return; }
        const S = tx.objectStore('seances'), F = tx.objectStore('fiches'), V = tx.objectStore('valeurs');
        const qs = [S.getAllKeys(), S.getAll(), F.getAllKeys(), F.getAll(), V.getAllKeys()]; let recus = 0;
        tx.oncomplete = () => tient(r); tx.onabort = () => tient(r);
        for (const q of qs) q.onsuccess = () => {
          if (++recus < qs.length) return;
          const t = horloge(), seances = new Map(qs[0].result.map((id, i) => [id, qs[1].result[i]]));
          const gardees = [], vivantes = new Set([seance]), avecFiche = new Set(qs[2].result);
          const retire = (k, f) => { F.delete(k); V.delete(k); r.retirees++; r.octets += f?.o || 0; };
          qs[2].result.forEach((k, i) => {
            const f = qs[3].result[i], p = partsDe(k), s = f ? seances.get(f.s) : null, mien = servies.has(k) || notees.has(k);
            let dehors = !f || aEffacer.has(k);
            if (f && f.s !== seance && (!s || (s.ok !== true && !(Math.abs(t - s.t) < DELAI_ORPHELINE)))) dehors = true;
            if (f && complet && (p.code !== code || p.pf !== pf)) dehors = true;
            if (f && !mien && !(Math.abs(t - f.vu) < PEREMPTION * JOUR)) dehors = true;
            if (dehors) { retire(k, f); return; }
            if (servies.has(k) && !(Math.abs(t - f.vu) < RAFRAICHI * JOUR)) { f.vu = t; F.put(f, k); }
            gardees.push([k, f]);
          });
          for (const k of qs[4].result) if (!avecFiche.has(k)) { V.delete(k); r.retirees++; }   // résultat sans fiche
          // plafond : les plus anciens d'abord, jamais ce qui vient de servir ou d'être écrit
          let taille = gardees.reduce((s, [, f]) => s + (f.o || 0), 0);
          const partis = new Set();
          if (taille > plafond) for (const [k, f] of gardees.slice().sort((a, b) => a[1].vu - b[1].vu)) {
            if (taille <= plafond) break;
            if (servies.has(k) || notees.has(k)) continue;
            retire(k, f); taille -= f.o || 0; partis.add(k);
          }
          for (const [k, f] of gardees) if (!partis.has(k)) { vivantes.add(f.s); r.restent++; }
          r.taille = taille;
          for (const [id, s] of seances) if (!vivantes.has(id) && (s?.ok === true || !(Math.abs(t - (s?.t || 0)) < DELAI_ORPHELINE))) S.delete(id);
          aEffacer.clear();
        };
      });
    },
    bilan: () => ({ ...B, parNom: JSON.parse(JSON.stringify(B.parNom)), enMemoire: valeurs.size, ecrit, seance }),
    ferme() { if (!clos) { clos = true; valeurs.clear(); try { bd.close(); } catch (_) { } } },
  };
  return R;
}
