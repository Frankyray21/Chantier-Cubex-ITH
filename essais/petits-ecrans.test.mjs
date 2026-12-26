// Essais de la mise en page aux petites tailles (styles de index.html) : node --test essais/petits-ecrans.test.mjs
// Pas de navigateur ici : on lit les règles qui s'appliquent à une taille d'écran donnée, puis on vérifie ce qui faisait le défaut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const style = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
const virgules = t => { const l = ['']; let n = 0; for (const c of t) { if (c === '(') n++; if (c === ')') n--; if (c === ',' && !n) l.push(''); else l[l.length - 1] += c; } return l.map(x => x.trim().replace(/\s+/g, ' ')); };
const REGLES = []; { let ecran = ''; for (const m of style.matchAll(/@media ([^{]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) { if (m[1]) ecran = m[1].trim(); else if (m[2]) REGLES.push({ ecran, pour: virgules(m[2]), dit: m[3] }); else ecran = ''; } }
const vrai = (ecran, { l, h, doigt }) => !ecran || virgules(ecran).some(q => q.split(' and ').every(t => { const [, nom, v] = t.match(/\(([\w-]+): ([\w.]+)\)/) || [];
  return { 'max-width': l <= parseFloat(v), 'min-width': l >= parseFloat(v), 'max-height': h <= parseFloat(v), 'min-height': h >= parseFloat(v), orientation: (l > h ? 'landscape' : 'portrait') === v, pointer: (doigt ? 'coarse' : 'fine') === v }[nom] ?? false; }));
/** Ce que disent, à cette taille, les règles écrites pour ce sélecteur exact (la dernière l'emporte). */
const dit = (pour, l, h, doigt = true) => Object.fromEntries(REGLES.filter(r => r.pour.includes(pour) && vrai(r.ecran, { l, h, doigt })).flatMap(r => r.dit.split(';').filter(x => x.includes(':')).map(x => { const i = x.indexOf(':'); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; })));
const cotes = t => { const v = t.split(' ').map(parseFloat); return { haut: v[0], cote: v[1] ?? v[0], bas: v[2] ?? v[0] }; };

test('lecture des règles : la taille de l\'écran et l\'ordre comptent', () => {
  assert.equal(dit('.ent-table td.c', 740, 360).width, '56px'); assert.equal(dit('.ent-table td.c', 360, 740).width, '34px'); assert.ok(REGLES.length > 300, `${REGLES.length} règles`);
});

// JC-E19 : ⟲ 15°, ⟳ 15° et « Terminé » étaient sous le bord de la fiche à 740 × 360 et 640 × 360
test('fiche du marteau : ses trois boutons restent collés à son pied, bord à bord, à toutes les tailles', () => {
  for (const [l, h] of [[740, 360], [640, 360], [568, 320], [360, 740], [320, 568], [1280, 800]]) {
    const fiche = dit('#info-chariot', l, h), pied = dit('#info-chariot .am-boutons', l, h), f = cotes(fiche.padding), m = cotes(pied.margin), p = cotes(pied.padding), ou = `${l}×${h}`;
    assert.equal(pied.position, 'sticky', ou); assert.equal(parseFloat(pied.bottom), -f.bas, ou);
    assert.deepEqual([m.cote, m.bas, p.cote, p.bas], [-f.cote, -f.bas, f.cote, f.bas], `${ou} : un bout de texte se verrait à côté ou sous le pied`); assert.match(pied.background, /panneau/);
  }
});
