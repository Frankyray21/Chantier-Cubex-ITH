// cadence.js (v65) : régulateur de la définition d'écran et des effets d'image selon la vitesse mesurée de l'appareil.
// Module pur (ni écran ni horloge) : on lui donne la durée de chaque image, il répond quand il faut changer d'échelon.
// Essais : node --test essais/cadence.test.mjs
//
// Les échelons vont du plus beau au plus léger : [définition maximale + effets d'image] (ordinateur), puis la définition
// maximale sans effets, puis la définition qui baisse par pas de 12 % jusqu'au plancher. Les textures et la scène ne
// changent jamais : seuls le nombre de pixels calculés et les effets d'image suivent l'appareil.
//
// Règles (elles remplacent la boucle des v59 à v64, qui ne savait que baisser) :
//  - trop lent (moyenne au-dessus de « lent ») : on baisse d'un échelon À L'ESSAI. Si, après trois échelons au plus, la
//    cadence n'a pas gagné 7 %, c'est que les pixels ne sont pas le frein (géométrie, processeur) : on remet la netteté
//    de départ et on n'y revient pas avant une minute (puis 2, 4, 8) ; l'image ne reste donc jamais floue pour rien ;
//  - à l'aise (moyenne sous « aise ») plusieurs fenêtres de suite : on remonte d'un échelon À L'ESSAI ; si l'appareil
//    redevient lent on redescend et on attend deux fois plus longtemps avant de réessayer (jusqu'à 5 minutes) ;
//  - effets d'image (ordinateur) : ils ne doivent pas coûter la fluidité. Si l'appareil n'est pas fluide avec eux, on les
//    coupe une fois pour voir : s'ils coûtaient au moins le quart du temps d'image, ils restent coupés, sinon ils
//    reviennent pour de bon. Deux retours ratés et on ne les réessaie plus pendant cette séance.
// Les à-coups isolés (une image très longue : shader, ramasse-miettes) ne comptent pas : moyenne rognée du dixième le
// plus lent, et les images qui suivent un changement de définition sont ignorées.

/** Moyenne sans le dixième des images les plus longues. */
export function moyenneRognee(durees) {
  const t = [...durees].sort((a, b) => a - b), garde = Math.max(1, t.length - Math.floor(t.length / 10));
  let s = 0; for (let i = 0; i < garde; i++) s += t[i];
  return s / garde;
}

/** Échelons du plus beau au plus léger. */
export function echelonsDe({ ratioMax, plancher, effets = false, pas = 0.88 }) {
  const bas = Math.min(ratioMax, plancher), e = [];
  if (effets) e.push({ ratio: +ratioMax.toFixed(3), effets: true });
  for (let r = ratioMax; ;) {
    e.push({ ratio: +r.toFixed(3), effets: false });
    if (r <= bas + 1e-6) break;
    r = r * pas < bas * 1.06 ? bas : r * pas;     // pas de tout petit dernier pas
  }
  return e;
}

/**
 * @param {object} o
 * @param {number} o.ratioMax   définition maximale (pixels calculés par pixel d'écran)
 * @param {number} o.plancher   définition minimale
 * @param {boolean} [o.effets]  un échelon « effets d'image » existe au-dessus de la définition maximale
 * @param {number} o.lent       ms par image au-delà desquelles l'appareil peine
 * @param {number} o.aise       ms par image en deçà desquelles il a de la marge
 * @param {number} [o.fluide]   ms par image en deçà desquelles l'image est fluide (sert aux effets seulement)
 */
export function creeCadence(o) {
  const { lent, aise, fluide = 0, fenetre = 1500, fenetreEssai = 800, repos = 450, calmeMin = 3, calmeMax = 200,
    gainMin = 0.07, gainEffets = 0.25, pasEssai = 3, gelMin = 60000, gelMax = 480000, survie = 15000 } = o;
  const echelons = echelonsDe(o);
  let n = 0;                    // échelon en cours
  let durees = [], cumul = 0;   // fenêtre de mesure en cours
  let attente = 0;              // ms encore ignorées après un changement
  let essai = null;             // changement à l'essai : { sens, avant, depuis, pas, seuil, exploration }
  let calme = 0, patience = calmeMin;             // fenêtres à l'aise de suite, et combien il en faut pour remonter
  let patienceEffets = calmeMin;                  // la même attente, pour remettre les effets d'image
  let gel = 0, dureeGel = gelMin;                 // baisses suspendues (la dernière n'a rien donné)
  let hausse = null;                              // dernière remontée gardée : { t, n } (surveillée « survie » ms)
  let echecsEffets = 0, explore = false;
  let horloge = 0, moy = 0, changements = 0;

  function va(k, e = null) {
    n = k; attente = repos; durees = []; cumul = 0; essai = e; changements++;
    return echelons[n];
  }

  function decide(m) {
    if (hausse && horloge - hausse.t > survie) { hausse = null; patience = calmeMin; }   // la remontée a tenu
    if (essai) {
      const e = essai; essai = null;
      if (e.sens > 0) {                                   // ---- une baisse à l'essai
        const gain = (e.avant - m) / e.avant;
        if (gain >= e.seuil) {                            // elle aide : gardée
          dureeGel = gelMin; calme = 0;
          // effets coupés parce qu'ils coûtaient la fluidité : un seul nouvel essai, après 30 s à l'aise
          if (e.exploration) { echecsEffets = 1; patienceEffets = Math.max(patienceEffets, 20); }
          return null;
        }
        if (!e.exploration && e.pas < pasEssai && n < echelons.length - 1 && m > lent) {
          return va(n + 1, { ...e, pas: e.pas + 1 });                               // pas encore de gain : un pas de plus
        }
        if (!e.exploration) { gel = dureeGel; dureeGel = Math.min(dureeGel * 2, gelMax); }
        calme = 0;
        return va(e.depuis);                              // inutile : on remet la netteté (ou les effets) de départ
      }
      const versEffets = echelons[n].effets;              // ---- une remontée à l'essai
      if (m > lent || (versEffets && m > fluide && m > e.avant * (1 + gainEffets))) {
        calme = 0;
        if (versEffets) { echecsEffets++; patienceEffets = Math.min(patienceEffets * 2, calmeMax); }
        else patience = Math.min(patience * 2, calmeMax);
        return va(e.depuis);
      }
      hausse = { t: horloge, n }; calme = 0;
      return null;
    }
    if (m > lent) {
      calme = 0;
      if (n >= echelons.length - 1 || gel > 0) return null;
      if (hausse && hausse.n === n) {                     // la dernière remontée était de trop
        if (echelons[n].effets) { echecsEffets++; patienceEffets = Math.min(patienceEffets * 2, calmeMax); }
        else patience = Math.min(patience * 2, calmeMax);
        hausse = null;
      }
      return va(n + 1, { sens: 1, avant: m, depuis: n, pas: 1, seuil: gainMin });
    }
    // effets d'image : coupés une fois pour voir s'ils coûtent la fluidité
    if (echelons[n].effets && !explore && fluide && m > fluide) {
      explore = true; calme = 0;
      return va(n + 1, { sens: 1, avant: m, depuis: n, pas: 1, seuil: gainEffets, exploration: true });
    }
    if (m < aise) {
      if (n > 0) {
        const versEffets = echelons[n - 1].effets;
        if (versEffets && echecsEffets >= 2) return null;                 // deux retours ratés : on n'y revient plus
        if (++calme >= (versEffets ? patienceEffets : patience)) { calme = 0; return va(n - 1, { sens: -1, avant: m, depuis: n }); }
      }
    } else calme = 0;
    return null;
  }

  return {
    echelons,
    /** Durée de l'image qui vient d'être affichée (ms). Renvoie l'échelon à appliquer s'il change, sinon null. */
    image(d) {
      if (!(d > 0) || d > 1000) return null;              // pause, onglet caché : ne compte pas
      horloge += d; if (gel > 0) gel -= d;
      if (attente > 0) { attente -= d; return null; }     // images qui suivent un changement : ignorées
      durees.push(d); cumul += d;
      if (cumul < (essai ? fenetreEssai : fenetre) || durees.length < 6) return null;
      moy = moyenneRognee(durees); durees = []; cumul = 0;
      return decide(moy);
    },
    get echelon() { return echelons[n]; },
    etat() { return { niveau: n, ...echelons[n], ms: Math.round(moy * 10) / 10, essai: !!essai, patience, patienceEffets, echecsEffets, gel: Math.max(0, Math.round(gel / 1000)), changements }; },
  };
}

/** Seuils selon l'appareil : ordinateur, tablette, téléphone (ou économie) plafonné à 30 images/s. */
export function profilCadence({ ratioMax, tablette, ipsMax, effets }) {
  if (ipsMax <= 30) return { ratioMax, plancher: 0.75, effets: false, lent: 38.5, aise: 35.5 };
  if (tablette) return { ratioMax, plancher: 0.75, effets: false, lent: 38, aise: 24 };
  return { ratioMax, plancher: 1, effets: !!effets, lent: 36, aise: 24, fluide: 26 };
}
