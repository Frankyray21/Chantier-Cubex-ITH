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
  // téléphone tenu droit : la fiche s'arrête au-dessus de la manette (à 320 × 568 en texte grand, elle passait sur ⟲ et ⟳)
  const manette = dit('#manette', 320, 568), libre = +dit('#info-chariot', 320, 568)['max-height'].match(/100dvh - (\d+)px/)[1];
  assert.ok(libre >= parseFloat(manette.bottom.match(/\d+/)[0]) + parseFloat(manette.height), `${libre} points gardés`);
});

// JC-E23 : à 640 × 360 en texte grand, une carte de 152 points de large, plus haute que l'écran, et une commande de 173 points de haut
test('petit téléphone couché : la commande de la foreuse tient en une barre, et la carte des premiers pas prend la largeur', () => {
  for (const [l, h] of [[640, 360], [667, 375], [568, 320]]) {
    const barre = dit('#commande-cubex', l, h), etape = dit('#commande-cubex .etape', l, h), carte = dit('#premiers-pas', l, h), ou = `${l}×${h}`;
    assert.equal(barre.display, 'flex', ou); assert.equal(etape['-webkit-line-clamp'], '1', ou); assert.equal(dit('#commande-cubex .etape.ouverte', l, h).display, 'block', 'un toucher la déplie');
    for (const b of ['#commande-cubex button', '#commande-cubex #btn-repli']) assert.deepEqual([dit(b, l, h).flex, dit(b, l, h).width, dit(b, l, h).margin], ['1 1 0', 'auto', '0'], `${ou}, ${b} : côte à côte`);
    for (const zoom of [1, 1.15]) { const retrait = parseFloat(carte.width.match(/var\(--zoom\) - (\d+)px/)[1]), large = Math.min(400, l / zoom - retrait), gauche = parseFloat(carte.left.match(/\d+/)[0]);
      assert.ok(large >= 330, `${ou}, texte × ${zoom} : ${Math.round(large)} points`); assert.ok(gauche + large <= l / zoom - 8, `${ou} : la carte sort à droite`); }
    assert.match(carte['max-height'], /dvh/); assert.equal(carte.overflow, 'auto');
  }
  assert.equal(dit('#commande-cubex', 740, 360).display, undefined, 'plus large : rien de changé');
});

test('panneau des équipements en texte grand, petit téléphone : « Fermer » reste dans le panneau à côté de « Surcompresseur »', () => {
  for (const [l, h] of [[320, 568], [568, 320]]) assert.deepEqual([dit('body.grand-texte .se-tete b', l, h)['font-size'], dit('body.grand-texte .se-tete button', l, h)['padding-inline']], ['14px', '8px'], `${l}×${h}`);
  assert.deepEqual(dit('body.grand-texte .se-tete b', 740, 360), {}, 'ailleurs, la place ne manque pas');
});

// JC-E20 : cinq colonnes à 320 et 360 points : le tableau glissait de côté et des mots étaient coupés
test('bilan d\'entretien au téléphone : la note sous la tâche, une seule fois à l\'écran', async () => {
  for (const [l, h, sous] of [[320, 568, true], [360, 740, true], [390, 844, true], [740, 360, false], [800, 1280, false]]) {
    assert.equal(dit('.ent-note', l, h).display, sous ? 'block' : 'none', `${l}×${h}`); assert.equal(dit('.ent-table :is(th, td):nth-child(5)', l, h).display, sous ? 'none' : undefined, `${l}×${h}`);
  }
  const { Entretien } = await import('../js/entretien.js'), t = { zone: 'z', texte: 'Vérifier le niveau d\'huile', type: 'regler' };
  const h = Entretien.prototype.tableau.call({ fiche: { zones: [{ id: 'z', nom: 'Moteur' }] } }, [{ t, e: { reponse: { choix: 'afaire', note: 'Niveau bas' } } }, { t, e: {} }], false);
  assert.match(h, /<td>Vérifier le niveau d&#39;huile<small class="ent-note">Niveau bas<\/small><\/td>.*<td>Niveau bas<\/td><\/tr>|<td>Vérifier le niveau d'huile<small class="ent-note">Niveau bas<\/small><\/td>.*<td>Niveau bas<\/td><\/tr>/); assert.equal(h.match(/ent-note/g).length, 1, 'pas de ligne vide sous une tâche sans note');
});

// JC-E21 : un lien sur deux lignes est un bloc : la puce se mettait en face de sa dernière ligne
test('bilan de Repérer : la puce est en face de la première ligne du lien', () => assert.equal(dit('#bilan li .lien', 360, 740).display, 'inline-flex'));

test('entretien : « Commencer les essais » reste au pied de sa carte (coupé de 5 points à 1560 × 590)', () => {
  const b = dit('#ent-carte .pied:has(#ent-commencer)', 1560, 590), P = cotes(dit('#ent-carte .panneau', 1560, 590).padding);
  assert.equal(b.position, 'sticky'); assert.equal(parseFloat(b.bottom), -P.bas); assert.equal(cotes(b.margin).bas, -P.bas);
});

test('premier chargement sur données cellulaires : la question tient sur une rangée, « Réglages » reste au-dessus du bord', () => {
  assert.equal(dit('#accueil:has(#accueil-charge-oui:not([hidden]))', 640, 360)['--pied'], '8px'); assert.equal(dit('#accueil-charge-oui', 640, 360)['min-width'], '140px');
  assert.equal(dit('#accueil-charge:has(#accueil-charge-oui:not([hidden]))', 360, 640).display, 'flex'); assert.equal(dit('#accueil-charge-oui:not([hidden]) + .barre', 360, 640).display, 'none');
});
