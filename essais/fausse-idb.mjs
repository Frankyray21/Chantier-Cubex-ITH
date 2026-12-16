// fausse-idb.mjs : une IndexedDB en mémoire pour les essais de la réserve des calculs (reserve.test.mjs,
// calculs-gardes.test.mjs). Elle imite ce dont la réserve dépend :
//   - une valeur est recopiée à l'appel de put (ce qu'on change ensuite dans le tableau n'entre pas dans la base) ;
//   - les transactions sont servies une à la fois, dans l'ordre de leur création ;
//   - une transaction n'accepte de demandes que dans le tour où elle est créée et pendant la réponse à l'une de ses
//     demandes (sinon TransactionInactiveError) ;
//   - tout ou rien : une transaction avortée (espace plein, demande en échec non retenue) ne laisse rien ;
//   - getAll et getAllKeys rangés par clé.
// Pannes à la demande (champs de etat) : ouverture qui lève, qui échoue ou qui ne répond jamais, espace plein (quota,
// en octets de tableaux typés du magasin « valeurs »), lectures lentes (lenteur, ms par demande de lecture).
const erreur = nom => Object.assign(new Error(nom), { name: nom });
const plusTard = f => setTimeout(f, 0);
const octets = v => {
  if (!v || typeof v !== 'object') return 0;
  if (ArrayBuffer.isView(v)) return v.byteLength;
  let s = 0; for (const k of Object.keys(v)) s += octets(v[k]);
  return s;
};

export function fausseIDB(reglages = {}) {
  const etat = { bases: new Map(), quota: Infinity, ouverture: 'ok', lenteur: 0, transactions: 0, ecritures: 0, lectures: 0, puts: 0, gets: 0, ...reglages };
  const file = [];
  let enService = false;

  function avorte(tx, err) {
    if (tx.finie) return;
    tx.finie = true; tx.avortee = true; tx.active = false; tx.error = err || null;
    for (let i = tx.journal.length - 1; i >= 0; i--) { const [m, k, avait, v] = tx.journal[i]; if (avait) m.set(k, v); else m.delete(k); }
    tx.demandes.length = 0;
    plusTard(() => tx.onabort?.({ preventDefault() { } }));
  }

  function sert() {
    if (enService || !file.length) return;
    enService = true;
    const tx = file[0];
    const suivante = () => { file.shift(); enService = false; plusTard(sert); };
    const tour = () => {
      if (tx.avortee) { suivante(); return; }
      const d = tx.demandes.shift();
      if (!d) {
        // plus rien à faire : la transaction se referme, si l'espace le permet
        const V = tx.base.magasins.get('valeurs');
        if (tx.mode === 'readwrite' && tx.journal.length && V && [...V.values()].reduce((s, v) => s + octets(v), 0) > etat.quota) avorte(tx, erreur('QuotaExceededError'));
        else { tx.finie = true; tx.active = false; plusTard(() => tx.oncomplete?.({})); }
        suivante(); return;
      }
      setTimeout(() => {
        if (tx.avortee) { suivante(); return; }
        try { d.result = d.fait(); } catch (e) { d.error = e; }
        tx.active = true;
        try {
          if (d.error) {
            let retenue = false; const ev = { preventDefault() { retenue = true; } };
            d.onerror?.(ev); tx.onerror?.(ev);
            if (!retenue) avorte(tx, d.error);
          } else d.onsuccess?.({});
        } catch (e) { avorte(tx, erreur('AbortError')); }
        if (!tx.finie) tx.active = false;
        tour();
      }, d.lecture ? etat.lenteur : 0);
    };
    plusTard(tour);   // elle ne commence qu'une fois fini le tour qui l'a créée
  }

  function connexion(base) {
    let fermee = false;
    const bd = {
      onversionchange: null,
      createObjectStore(nom) { base.magasins.set(nom, new Map()); },
      close() { fermee = true; },
      transaction(noms, mode = 'readonly') {
        if (fermee) throw erreur('InvalidStateError');
        const liste = [].concat(noms);
        for (const n of liste) if (!base.magasins.has(n)) throw erreur('NotFoundError');
        const tx = { base, mode, active: true, finie: false, avortee: false, demandes: [], journal: [], error: null, oncomplete: null, onabort: null, onerror: null };
        etat.transactions++; if (mode === 'readwrite') etat.ecritures++; else etat.lectures++;
        const demande = (fait, lecture = false) => {
          if (!tx.active || tx.finie) throw erreur('TransactionInactiveError');
          const d = { fait, lecture, result: undefined, error: null, onsuccess: null, onerror: null };
          tx.demandes.push(d); return d;
        };
        tx.objectStore = nom => {
          if (!liste.includes(nom)) throw erreur('NotFoundError');
          const M = base.magasins.get(nom);
          const ecrit = (k, v, retire) => {
            if (mode !== 'readwrite') throw erreur('ReadOnlyError');
            return demande(() => {
              if (etat.pannePut && etat.pannePut(nom, k)) throw erreur('DataError');
              tx.journal.push([M, k, M.has(k), M.get(k)]);
              if (retire) M.delete(k); else M.set(k, v);
              return k;
            });
          };
          return {
            get(k) { etat.gets++; return demande(() => (M.has(k) ? structuredClone(M.get(k)) : undefined), true); },
            getAll() { return demande(() => [...M.keys()].sort().map(k => structuredClone(M.get(k))), true); },
            getAllKeys() { return demande(() => [...M.keys()].sort(), true); },
            put(v, k) { etat.puts++; return ecrit(k, structuredClone(v), false); },   // recopiée à l'appel
            delete(k) { return ecrit(k, undefined, true); },
          };
        };
        file.push(tx);
        plusTard(() => { if (!tx.finie) tx.active = false; });
        sert();
        return tx;
      },
    };
    return bd;
  }

  const idb = {
    etat,
    open(nom) {
      if (etat.ouverture === 'leve') throw erreur('SecurityError');
      const dem = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      if (etat.ouverture === 'muette') return dem;
      plusTard(() => {
        if (etat.ouverture === 'echec') { dem.error = erreur('UnknownError'); dem.onerror?.({ preventDefault() { } }); return; }
        let base = etat.bases.get(nom); const neuve = !base;
        if (neuve) { base = { magasins: new Map() }; etat.bases.set(nom, base); }
        dem.result = connexion(base);
        if (neuve) dem.onupgradeneeded?.({});
        plusTard(() => dem.onsuccess?.({}));
      });
      return dem;
    },
    /** Promesse tenue quand toutes les transactions en file sont finies et leurs réponses rendues. */
    async calme() { do { await new Promise(r => setTimeout(r, 2)); } while (file.length || enService); await new Promise(r => setTimeout(r, 3)); },
    /** Contenu d'un magasin (essais) : Map clé → valeur. */
    magasin(nom, base = 'cubex-calculs') { return etat.bases.get(base)?.magasins.get(nom) || new Map(); },
  };
  return idb;
}
