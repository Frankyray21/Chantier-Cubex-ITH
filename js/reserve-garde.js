// reserve-garde.js (v77) : à qui la réserve des calculs du lancement (reserve.js) peut faire confiance.
//
// La clé d'un résultat gardé porte l'empreinte du code du jeu : tous les fichiers de js/ et de vendor/, d'après la liste
// hors-ligne.json. Encore faut-il que le code qui tourne soit bien celui-là. Pendant une mise à jour, une page peut
// tourner avec un mélange de vieux et de nouveaux fichiers ; un résultat calculé par ce mélange et rangé sous
// l'empreinte du nouveau code serait relu à tous les lancements suivants. Deux règles l'empêchent :
//
//   1. Seule une page servie par le service worker depuis son tout début (ou l'appli Android, dont les fichiers ne
//      changent pas) écrit dans la réserve : tout son code vient alors du cache « cubex-site », que décrit la liste
//      rangée avec lui. Une première visite, un rechargement forcé ou un navigateur sans service worker calculent
//      comme avant, sans rien garder.
//   2. Ce qu'une séance a écrit ne sert aux lancements suivants qu'une fois la séance confirmée, à la fin du chargement
//      (verdictSeance) : même service worker qu'au départ, aucune mise à jour vue entre-temps, même liste, chaque
//      fichier de code présent dans le cache conforme à la liste (SHA-256), aucun fichier de code chargé par la page
//      qui manque au cache ou à la liste. Sinon tout ce que la séance a écrit est effacé. Un fichier de la liste que
//      la page n'a pas chargé (licence, effets réservés à l'ordinateur…) peut manquer au cache : il n'a servi à rien.
//      La liste des chargements est relevée au début de la vérification, quand tous les calculs gardés sont faits :
//      ce que la page charge ensuite (fil de calcul des ombres) n'a servi à aucun d'eux.
//
// Un fichier du cache différent de la liste est un reste d'une ancienne publication (jusqu'à la v76, le service worker
// pouvait ranger un fichier périmé repris du cache HTTP du navigateur). repareCode le remplace par celui de la liste,
// redemandé au réseau et vérifié : la séance suivante pourra être confirmée, et le jeu ne tourne plus avec ce reste.
//
// L'état du service worker « au départ » est relevé par le petit script en tête de index.html (window.__depart), avant
// le chargement du premier module. Un résultat gardé est toujours celui du code dont sa clé porte l'empreinte ; on ne le
// relit que si la page tourne bien avec ce code-là : servie par le même service worker depuis le début, sans mise à
// jour vue. C'est revu avant chaque lecture : une mise à jour peut arriver en plein chargement (fichiers changés retirés
// du cache, nouvelle liste rangée) et la page finirait avec un mélange de deux versions. Elle calcule alors tout, comme
// à une première visite.
import { ouvreReserve, Hacheur } from './reserve.js';

const CACHE = 'cubex-site', MANIFESTE = 'hors-ligne.json';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const empreinte = async (env, buf) => hex(await env.crypto.subtle.digest('SHA-256', buf)).slice(0, 24);   // comme hors-ligne.js
const baseDe = env => new URL('./', env.location.href).href;
const non = raison => ({ ok: false, raison });
const MOI = 'js/reserve-garde.js';   // ce fichier-ci : la liste des chargements de la page doit au moins le citer
const ILLISIBLE = 'illisible';       // fichier présent dans le cache, mais qu'on n'a pas pu relire
const ATTENTE_CACHE = 2000;          // ms : seconde lecture d'un fichier chargé que le service worker n'a pas encore rangé

/** Fichier de code du jeu ? (chemin de la liste) */
export const estCode = f => typeof f === 'string' && (f.startsWith('js/') || f.startsWith('vendor/'));

/** Empreinte du code du jeu d'après la liste des fichiers (noms et empreintes de js/ et de vendor/) ; null sans liste. */
export function empreinteCode(manifeste) {
  const l = (Array.isArray(manifeste?.fichiers) ? manifeste.fichiers : []).filter(x => x && estCode(x.f) && typeof x.h === 'string' && x.h).map(x => x.f + ':' + x.h).sort();
  return l.length ? l.length.toString(36) + '-' + new Hacheur().ajoute(l).fin() : null;
}

/**
 * La séance peut-elle être confirmée ? faits :
 *   mode       : 'sw' (page servie par le service worker) ou 'apk' (appli Android) ;
 *   depart     : { releve, controle, change, maj, plein } : relevé de tête de page fait ; page servie par le service
 *                worker dès le départ ; changement de service worker vu ; mise à jour vue ; liste des chargements débordée ;
 *   maintenant : { meme, attente, actif } : même service worker qu'au départ ; une version attend ou s'installe ; le
 *                service worker de la page est bien celui en service ;
 *   liste      : { depart, maintenant } : empreinte de la liste lue au départ, et de celle du cache maintenant ;
 *   fichiers   : [{ f, h, lu }] : chaque fichier de code de la liste, son empreinte attendue et celle relue (null :
 *                absent ; 'illisible') ;
 *   charges    : chemins des fichiers de code que la page avait chargés au début de la vérification (liste des
 *                chargements du navigateur), et adresses des scripts qu'elle aurait chargés hors de js/ et de vendor/.
 * Rend { ok, raison } ; la raison est une courte phrase (ligne « Mesure », essais).
 */
export function verdictSeance(faits) {
  if (!faits || (faits.mode !== 'sw' && faits.mode !== 'apk')) return non('page hors service worker');
  const d = faits.depart || {}, m = faits.maintenant || {};
  if (!d.releve) return non('relevé de départ absent');
  if (d.plein) return non('liste des chargements incomplète');
  if (faits.mode === 'sw') {
    if (!d.controle) return non('page non servie par le service worker au départ');
    if (d.change || !m.meme) return non('service worker changé pendant le chargement');
    if (d.maj || m.attente) return non('mise à jour du jeu en cours');
    if (!m.actif) return non('service worker de la page hors service');
    if (!faits.liste?.depart || faits.liste.depart !== faits.liste.maintenant) return non('liste des fichiers changée pendant le chargement');
  }
  const fichiers = Array.isArray(faits.fichiers) ? faits.fichiers : [];
  if (!fichiers.length) return non('aucun fichier de code dans la liste');
  const charges = new Set(faits.charges || []), connus = new Set();
  // sous le service worker, c'est la liste des chargements qui dit quels fichiers ont servi : elle doit au moins citer
  // ce fichier-ci, sinon elle ne prouve rien
  if (faits.mode === 'sw' && !charges.has(MOI)) return non('liste des chargements incomplète');
  for (const x of fichiers) {
    connus.add(x.f);
    if (x.lu == null) {
      // dans l'appli, tous les fichiers sont là ; sous le service worker, seul un fichier chargé doit être dans le cache
      if (faits.mode === 'apk' || charges.has(x.f)) return non('fichier de code absent : ' + x.f);
    } else if (x.lu !== x.h) return non((x.lu === ILLISIBLE ? 'fichier de code illisible : ' : 'fichier de code différent de la liste : ') + x.f);
  }
  for (const c of charges) if (!connus.has(c)) return non('fichier de code hors liste : ' + c);
  return { ok: true, raison: 'code conforme à la liste' };
}

async function parallele(liste, n, f) {
  const r = new Array(liste.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) { const k = i++; r[k] = await f(liste[k]); } }));
  return r;
}

// ce que la page a chargé : ses fichiers de code, et tout script venu d'ailleurs (autre dossier, autre site), qui
// n'est pas dans la liste et empêchera donc la confirmation
function chargesDe(env, base) {
  const charges = new Set();
  for (const e of env.performance?.getEntriesByType?.('resource') || []) {
    const u = String(e.name).split('#')[0].split('?')[0], f = u.startsWith(base) ? u.slice(base.length) : null;
    if (f !== null && estCode(f)) charges.add(f); else if (/\.(?:m?js|wasm)$/i.test(u)) charges.add(f ?? u);
  }
  return charges;
}

const pause = (env, ms) => new Promise(r => (typeof env.setTimeout === 'function' ? env.setTimeout(r, ms) : setTimeout(r, ms)));

/**
 * Relève les faits de la séance dans le navigateur (voir verdictSeance). manifeste : la liste lue au départ ;
 * attente : délai (ms) avant de relire un fichier chargé par la page mais pas encore dans le cache.
 */
export async function releveSeance({ mode, manifeste, env = globalThis, attente = ATTENTE_CACHE }) {
  const d = env.__depart || null, sw = env.navigator?.serviceWorker, base = baseDe(env);
  // la liste des chargements est relevée tout de suite, avant la moindre attente : tous les calculs gardés sont faits.
  // Ce que la page charge ensuite (le fil de calcul des ombres, lancé après la préparation de l'affichage) n'a servi à
  // aucun d'eux, et le service worker ne l'a peut-être pas encore rangé quand on lit le cache.
  const charges = chargesDe(env, base);
  const faits = { mode, depart: { releve: !!d, controle: !!d?.c, change: !!d?.change, maj: !!d?.maj, plein: !!d?.plein }, maintenant: null, liste: null, fichiers: [], charges: [...charges] };
  const code = (manifeste?.fichiers || []).filter(x => x && estCode(x.f));
  if (mode === 'sw') {
    let reg = null;
    try { reg = await sw.getRegistration(); } catch (_) { }
    faits.maintenant = { meme: !!d?.c && sw.controller === d.c, attente: !reg || !!reg.installing || !!reg.waiting, actif: !!reg && !!reg.active && reg.active === sw.controller };
    const cache = await env.caches.open(CACHE);
    const lue = await cache.match(base + MANIFESTE).then(r => (r ? r.json() : null)).catch(() => null);
    faits.liste = { depart: manifeste?.empreinte || null, maintenant: lue?.empreinte || null };
    const lis = async x => {
      let lu = null;
      try { const r = await cache.match(base + x.f); if (r) lu = await empreinte(env, await r.arrayBuffer()); } catch (_) { lu = ILLISIBLE; }
      return { f: x.f, h: x.h, lu };
    };
    faits.fichiers = await parallele(code, 4, lis);
    // le service worker range un fichier pendant qu'il le sert à la page : un fichier chargé à la toute fin du
    // chargement peut manquer encore. Ceux-là seulement sont relus une fois, un peu plus tard.
    const tard = code.filter((x, i) => faits.fichiers[i].lu === null && charges.has(x.f));
    if (tard.length && attente > 0) {
      await pause(env, attente);
      const relus = new Map((await parallele(tard, 4, lis)).map(x => [x.f, x]));
      faits.fichiers = faits.fichiers.map(x => relus.get(x.f) || x);
    }
  } else if (mode === 'apk') {
    faits.fichiers = await parallele(code, 4, async x => {
      let lu = null;
      try { const r = await env.fetch(x.f, { cache: 'no-store' }); if (r.ok) lu = await empreinte(env, await r.arrayBuffer()); } catch (_) { }
      return { f: x.f, h: x.h, lu };
    });
  }
  return faits;
}

/**
 * Remet dans le cache du service worker les fichiers de code qui diffèrent de la liste (faits : ce qu'a rendu
 * releveSeance). Chacun est redemandé au réseau, hors du service worker, et n'est rangé que si c'est bien celui de la
 * liste ; rien n'est retiré, et rien n'est touché si une mise à jour du jeu est en vue. Promesse du nombre de fichiers
 * remis ; jamais d'erreur.
 */
export async function repareCode({ faits, env = globalThis }) {
  let remis = 0;
  try {
    const d = env.__depart, sw = env.navigator?.serviceWorker, l = faits?.liste;
    if (!d?.c || !l?.depart || l.depart !== l.maintenant) return 0;   // page hors service worker (ou appli), liste changée
    const abimes = faits.fichiers.filter(x => x.lu != null && x.lu !== x.h);
    if (!abimes.length) return 0;
    const reg = await sw.getRegistration();
    // toujours la même version en service, sans autre en route : sinon la liste de ces fichiers n'est plus la bonne
    const calme = () => !d.change && !d.maj && sw.controller === d.c && !reg.installing && !reg.waiting && reg.active === d.c;
    if (!calme()) return 0;
    const base = baseDe(env), cache = await env.caches.open(CACHE);
    await parallele(abimes, 2, async x => {
      try {
        const r = await env.fetch(base + x.f + '?hl=' + x.h, { cache: 'no-store' });   // ?hl= : sans passer par le service worker
        const type = r.ok ? r.headers.get('Content-Type') : null;
        if (!type) return;
        const buf = await r.arrayBuffer();
        if (await empreinte(env, buf) !== x.h || !calme()) return;
        await cache.put(base + x.f, new env.Response(buf, { headers: { 'Content-Type': type } }));
        remis++;
      } catch (_) { }
    });
  } catch (_) { }
  return remis;
}

/**
 * Ouvre la réserve des calculs pour cette page. Promesse de { reserve, mode, manifeste, ecrit, env, attenteCache }, ou
 * de null quand il n'y a pas de réserve possible (page hors service worker, pas de liste, pas d'IndexedDB). Jamais
 * d'erreur.
 *   apk : appli Android ; env : fenêtre (essais) ; attenteCache : voir releveSeance (essais) ; le reste va à
 *   ouvreReserve (essais).
 */
export async function ouvreCalculs({ apk = false, env = globalThis, attenteCache = ATTENTE_CACHE, ...options } = {}) {
  try {
    const d = env.__depart || null, sw = env.navigator?.serviceWorker;
    let manifeste = null, mode;
    if (apk) {
      mode = 'apk';
      const r = await env.fetch(MANIFESTE, { cache: 'no-store' }); manifeste = r.ok ? await r.json() : null;
    } else {
      if (!sw?.controller || !env.caches) return null;
      mode = 'sw';
      const r = await (await env.caches.open(CACHE)).match(baseDe(env) + MANIFESTE); manifeste = r ? await r.json() : null;
    }
    const code = empreinteCode(manifeste);
    if (!code) return null;
    // lire : seulement tant que le code qui tourne est celui de la liste (voir en tête), revu à chaque lecture
    const lecture = () => apk || (!!d && !!d.c && d.c === sw.controller && !d.change && !d.maj);
    // écrire n'a de sens que si la séance pourra être confirmée (règle 1)
    const ecrit = !!d && !d.plein && (apk || (!!d.c && d.c === sw.controller && !d.change && !d.maj));
    const reserve = await ouvreReserve({ idb: env.indexedDB, ...options, code, ecrit, lecture });
    return reserve ? { reserve, mode, manifeste, ecrit, env, attenteCache } : null;
  } catch (_) { return null; }
}

/**
 * Fin du chargement : si la séance a écrit des résultats, vérifie le code et la confirme, ou efface ce qu'elle a écrit
 * (règle 2) ; puis fait le ménage de la réserve. o : ce qu'a rendu ouvreCalculs (ou null).
 * Promesse de { reserve, confirmee, raison, bilan, menage, repares } ; jamais d'erreur. repares : fichiers de code
 * remis dans le cache du service worker (repareCode).
 */
export async function clotCalculs(o) {
  const etat = { reserve: !!o?.reserve, confirmee: false, raison: 'pas de réserve dans ce navigateur', bilan: null, menage: null, repares: 0 };
  if (!o?.reserve) return etat;
  const r = o.reserve;
  try {
    r.libere();
    const b = r.bilan();
    if (!b.notes) etat.raison = b.bloquees ? 'mise à jour du jeu vue pendant le chargement' : r.ecrit ? 'rien de nouveau à garder' : 'lecture seule';
    else {
      let v, faits = null;
      try { faits = await releveSeance({ mode: o.mode, manifeste: o.manifeste, env: o.env, attente: o.attenteCache }); v = verdictSeance(faits); } catch (_) { v = non('vérification impossible'); }
      etat.raison = v.raison;
      if (v.ok) { etat.confirmee = await r.confirme(); if (!etat.confirmee) etat.raison = 'écriture refusée par le navigateur'; }
      if (!etat.confirmee) { await r.abandonne(); if (faits) etat.repares = await repareCode({ faits, env: o.env }); }
    }
    etat.menage = await r.menage(etat.confirmee);
  } catch (_) { etat.raison = 'réserve en panne'; }
  etat.bilan = r.bilan();
  return etat;
}

/**
 * Ce que la réserve a fait à ce lancement, en une ligne de 42 caractères au plus (ligne « Mesure » du jeu).
 * etat : ce que rend clotCalculs.
 */
export function ligneCalculs(etat) {
  const b = etat?.bilan, nb = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  if (!b) return 'calculs du lancement : refaits';
  const relus = b.trouves, tete = relus ? `calculs : ${nb(relus, 'relu')}, ` : 'calculs du lancement : ';
  if (etat.confirmee) return tete + nb(b.notes, 'gardé');
  if (b.abandonnee) return tete + (relus ? 'autres non gardés' : 'non gardés');
  if (relus && !b.manques) return 'calculs du lancement : ' + nb(relus, 'relu');
  return tete + (b.manques ? nb(b.manques, 'refait') : 'refaits');
}
