// hors-ligne.js (v60) : le jeu sous terre, sans réseau. Inscrit le service worker (sw.js) et ouvre la fenêtre
// « Hors ligne » de l'accueil : télécharger tout le jeu dans l'appareil, puis valider que chaque fichier est complet
// (empreinte SHA-256 comparée à hors-ligne.json). Dans l'appli Android, tout est déjà dans l'appli : on valide seulement.
const CACHE = 'cubex-site', MANIFESTE = 'hors-ligne.json', ETAT = '__etat-hors-ligne';
const base = new URL('./', location.href).href;
const cle = f => base + f;
const Mo = o => (o / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' Mo';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const empreinte = async buf => hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 24);

export function installeHorsLigne({ apk = false } = {}) {
  const $ = s => document.querySelector(s);
  const swPossible = !apk && 'serviceWorker' in navigator && 'caches' in window && (location.protocol === 'https:' || location.hostname === 'localhost');
  const params = new URLSearchParams(location.search);
  if (swPossible && params.get('sw') !== '0') navigator.serviceWorker.register('sw.js').catch(e => console.warn('service worker :', e));

  const fen = $('#hors-ligne'), etat = $('#hl-etat'), barre = $('#hl-barre i'), detail = $('#hl-detail');
  const bTele = $('#hl-telecharger'), bValide = $('#hl-valider'), badge = $('#hl-badge');
  let occupe = false, manifeste = null;

  async function lisManifeste() {
    // en ligne : la liste publiée ; hors réseau : celle du cache (le service worker répond pour les deux)
    try { const r = await fetch(MANIFESTE, { cache: 'no-store' }); if (r.ok) return (manifeste = await r.json()); } catch (_) { }
    if ('caches' in window) { const r = await caches.open(CACHE).then(c => c.match(cle(MANIFESTE))); if (r) return (manifeste = await r.json()); }
    return manifeste;
  }
  const lisEtat = async () => { if (!('caches' in window)) return null; const r = await caches.open(CACHE).then(c => c.match(cle(ETAT))); return r ? r.json().catch(() => null) : null; };
  const ecrit = (t, cls) => { etat.textContent = t; etat.className = cls || ''; };
  const progres = p => { barre.style.width = (100 * p).toFixed(1) + '%'; };

  async function resume() {
    const m = await lisManifeste();
    if (!m) { ecrit('Liste des fichiers introuvable : connectez-vous une fois au réseau.', 'mal'); badge.textContent = 'Hors ligne : pas prêt'; badge.className = 'non'; return; }
    if (apk) {
      ecrit(`Appli Android : les ${m.nombre} fichiers du jeu (${Mo(m.octets)}) sont dans l'appli. Rien à télécharger : le jeu marche sans réseau. « Valider » relit chaque fichier.`);
      bTele.hidden = true; badge.textContent = '✓ Hors ligne : appli'; badge.className = 'ok'; return;
    }
    if (!swPossible) { ecrit('Ce navigateur ne permet pas le jeu hors ligne (service worker indisponible).', 'mal'); bTele.disabled = bValide.disabled = true; badge.textContent = 'Hors ligne : impossible ici'; badge.className = 'non'; return; }
    const cache = await caches.open(CACHE), cles = new Set((await cache.keys()).map(r => r.url.split('?')[0]));
    const presents = m.fichiers.filter(x => cles.has(cle(x.f)));
    const oct = presents.reduce((s, x) => s + x.o, 0), e = await lisEtat();
    const complet = presents.length === m.nombre;
    bTele.textContent = complet ? 'Tout retélécharger' : `Télécharger le jeu (${Mo(m.octets - oct)})`;
    if (complet && e?.valide === m.empreinte) ecrit(`✓ Prêt hors ligne : version ${m.version}, ${m.nombre} fichiers (${Mo(m.octets)}) dans l'appareil, validés.`, 'bien');
    else if (complet) ecrit(`Version ${m.version} : les ${m.nombre} fichiers sont dans l'appareil (${Mo(m.octets)}). Touchez « Valider » pour vérifier qu'aucun n'est abîmé.`);
    else ecrit(`Version ${m.version} : ${presents.length} fichiers sur ${m.nombre} dans l'appareil (${Mo(oct)} sur ${Mo(m.octets)}). Téléchargez le reste avant de descendre sous terre.`, presents.length ? '' : 'mal');
    badge.textContent = complet && e?.valide === m.empreinte ? `✓ Hors ligne : v${m.version} validée` : complet ? 'Hors ligne : à valider' : 'Hors ligne : à télécharger';
    badge.className = complet && e?.valide === m.empreinte ? 'ok' : 'non';
  }

  // n tâches en parallèle sur la liste
  async function parallele(liste, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) await f(liste[i++]); })); }

  async function telecharger(tout = false) {
    if (occupe) return; occupe = true; bTele.disabled = bValide.disabled = true; detail.replaceChildren();
    try {
      const m = await lisManifeste(); if (!m) throw new Error('liste introuvable');
      if (!navigator.onLine) throw new Error('pas de réseau');
      try { await navigator.storage?.persist?.(); } catch (_) { }
      const cache = await caches.open(CACHE), cles = new Set((await cache.keys()).map(r => r.url.split('?')[0]));
      // un fichier gardé d'une version précédente (la liste vient de changer) est à reprendre lui aussi
      const vieux = await cache.match(cle(MANIFESTE)).then(r => (r ? r.json() : null)).catch(() => null);
      const garde = new Map((vieux?.fichiers || []).map(x => [x.f, x.h])), perime = x => garde.has(x.f) && garde.get(x.f) !== x.h;
      const a = tout ? m.fichiers : m.fichiers.filter(x => !cles.has(cle(x.f)) || perime(x));
      const total = a.reduce((s, x) => s + x.o, 0) || 1; let fait = 0; const rates = [];
      ecrit(`Téléchargement de ${a.length} fichiers (${Mo(total)})…`);
      await parallele(a, 4, async x => {
        try {
          const r = await fetch(x.f + '?hl=' + x.h, { cache: 'no-store' });
          if (!r.ok) throw new Error(r.status);
          const buf = await r.arrayBuffer();
          if (await empreinte(buf) !== x.h) throw new Error('contenu différent de la liste');
          await cache.put(cle(x.f), new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
        } catch (e) { rates.push(x.f + ' : ' + e.message); }
        fait += x.o; progres(fait / total); ecrit(`Téléchargement… ${Mo(fait)} sur ${Mo(total)}`);
      });
      await cache.put(cle(MANIFESTE), new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } }));
      navigator.serviceWorker?.controller?.postMessage('oublie-liste');
      if (rates.length) { montreListe('Fichiers non téléchargés', rates); throw new Error(`${rates.length} fichiers non téléchargés`); }
      await cache.put(cle(ETAT), new Response(JSON.stringify({ complet: true, version: m.version, empreinte: m.empreinte, quand: new Date().toISOString() })));
      await valider();
      return;
    } catch (e) { ecrit('Téléchargement interrompu : ' + e.message + '. Reconnectez-vous et touchez de nouveau « Télécharger ».', 'mal'); }
    finally { occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  async function valider() {
    const deja = occupe; occupe = true; bTele.disabled = bValide.disabled = true; detail.replaceChildren();
    try {
      const m = await lisManifeste(); if (!m) throw new Error('liste introuvable');
      const cache = apk ? null : await caches.open(CACHE);
      let lu = 0, ok = 0; const manque = [], abime = [];
      await parallele(m.fichiers, 3, async x => {
        let buf = null;
        if (apk) { try { const r = await fetch(x.f, { cache: 'no-store' }); if (r.ok) buf = await r.arrayBuffer(); } catch (_) { } }
        else { const r = await cache.match(cle(x.f)); if (r) buf = await r.arrayBuffer(); }
        if (!buf) manque.push(x.f); else if (await empreinte(buf) !== x.h) abime.push(x.f); else ok++;
        lu += x.o; progres(lu / m.octets); ecrit(`Validation… ${ok + manque.length + abime.length} / ${m.nombre} fichiers`);
      });
      if (!manque.length && !abime.length) {
        if (!apk) { const e = await lisEtat() || {}; await cache.put(cle(ETAT), new Response(JSON.stringify({ ...e, complet: true, valide: m.empreinte, version: m.version, quand: new Date().toISOString() }))); }
        progres(1);
      } else {
        if (manque.length) montreListe(`${manque.length} fichiers manquants`, manque);
        if (abime.length) {
          montreListe(`${abime.length} fichiers abîmés (retirés : « Télécharger » les remet)`, abime);
          if (cache) for (const f of abime) await cache.delete(cle(f));
        }
      }
      await resume();
      if (manque.length || abime.length) ecrit(`✗ Validation : ${ok} fichiers bons sur ${m.nombre}. ${navigator.onLine ? 'Touchez « Télécharger » pour compléter.' : 'Reconnectez-vous pour compléter.'}`, 'mal');
      else ecrit(`✓ Validé : les ${m.nombre} fichiers de la version ${m.version} (${Mo(m.octets)}) sont complets${apk ? ' dans l\'appli' : ' dans l\'appareil'}. Le jeu marche sans réseau.`, 'bien');
    } catch (e) { ecrit('Validation impossible : ' + e.message, 'mal'); }
    finally { if (!deja) occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  function montreListe(titre, l) {
    const d = document.createElement('details'), s = document.createElement('summary'); s.textContent = titre; d.appendChild(s);
    const ul = document.createElement('ul'); for (const f of l.slice(0, 60)) { const li = document.createElement('li'); li.textContent = f; ul.appendChild(li); }
    d.appendChild(ul); detail.appendChild(d);
  }

  // stockage refusé par le navigateur (navigation privée, réglages) : on le dit, au lieu de laisser « … »
  const enPanne = e => { ecrit(`Le stockage du navigateur ne répond pas (${e?.message || e}) : le jeu ne peut pas être préparé hors ligne ici.`, 'mal'); badge.textContent = 'Hors ligne : impossible ici'; badge.className = 'non'; };
  $('#btn-hors-ligne').onclick = () => { fen.hidden = false; if (occupe) return; progres(0); detail.replaceChildren(); resume().catch(enPanne); };   // (téléchargement en cours : on le retrouve où il en est)
  $('#hl-fermer').onclick = () => { fen.hidden = true; };
  bTele.onclick = () => telecharger(bTele.textContent.startsWith('Tout'));
  bValide.onclick = () => valider();
  addEventListener('online', () => { if (!fen.hidden && !occupe) resume().catch(enPanne); });
  resume().catch(enPanne);
  return { resume, telecharger, valider };
}
