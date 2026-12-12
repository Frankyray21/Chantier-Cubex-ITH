// Essais de l'humidité des parois (js/galerie.js, humiditeParoi) : node --test essais/galerie.test.mjs
// Le rendu lui-même (roc sombre et luisant là où la paroi est mouillée) se vérifie sur captures ; ici, la carte
// d'humidité : bornes, pied de paroi mouillé, parois arrosées autour du trou en cours, tronçons secs, coulées qui
// descendent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { humiditeParoi, PROFIL } from '../js/galerie.js';

const W = PROFIL.W, FORAGE = { x: 6.8548 };
const parois = [-W, W];

test('entre 0 et 1, toujours la même valeur au même endroit', () => {
  for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.37) for (let y = -0.5; y <= 4.7; y += 0.23) for (const z of [-W, -1.1, 0.4, W]) {
    const h = humiditeParoi(x, y, z, FORAGE);
    assert.ok(h >= 0 && h <= 1 && Number.isFinite(h), `${h} en ${x}, ${y}, ${z}`);
    assert.equal(h, humiditeParoi(x, y, z, FORAGE));
  }
});

test('le pied de paroi est mouillé partout, la paroi ne l\'est pas partout', () => {
  let sec = 0, n = 0;
  for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.1) for (const z of parois) {
    assert.equal(humiditeParoi(x, 0.0, z), 1, `pied de paroi sec en x ${x}`);
    assert.equal(humiditeParoi(x, -0.4, z), 1);
    for (let y = 1.0; y <= 3.0; y += 0.25) { n++; if (humiditeParoi(x, y, z) < 0.18) sec++; }
  }
  // à hauteur d'homme et loin du forage : entre la moitié et les neuf dixièmes de la paroi restent secs
  assert.ok(sec / n > 0.5 && sec / n < 0.9, `part sèche ${(sec / n).toFixed(2)}`);
  // et chaque paroi a au moins un tronçon de 4 m entièrement sec (la galerie ne suinte pas partout)
  for (const z of parois) {
    let long = 0, cour = 0;
    for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.25) {
      let mx = 0; for (let y = 1.0; y <= 3.0; y += 0.25) mx = Math.max(mx, humiditeParoi(x, y, z));
      if (mx < 0.18) { cour += 0.25; long = Math.max(long, cour); } else cour = 0;
    }
    assert.ok(long >= 4, `paroi z ${z} : plus long tronçon sec ${long} m`);
  }
});

test('autour du trou en cours, les parois sont arrosées à hauteur d\'homme, pas plus haut ni plus loin', () => {
  for (const z of parois) for (let y = 0.6; y <= 1.5; y += 0.1) for (let x = FORAGE.x - 1; x <= FORAGE.x + 1; x += 0.1)
    assert.ok(humiditeParoi(x, y, z, FORAGE) >= 0.45, `paroi sèche près du forage en ${x.toFixed(1)}, ${y.toFixed(1)}`);
  for (const z of parois) for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.21) {
    // au-dessus de 3,1 m : aucun effet de l'arrosage
    for (const y of [3.1, 3.6, 4.4]) assert.equal(humiditeParoi(x, y, z, FORAGE), humiditeParoi(x, y, z));
    // l'arrosage ne fait que mouiller
    for (const y of [0.5, 1.2, 2.0, 2.8]) assert.ok(humiditeParoi(x, y, z, FORAGE) >= humiditeParoi(x, y, z));
  }
  // à plus de 10 m du trou : la même paroi qu'en l'absence de forage (à moins d'un millième près)
  for (const z of parois) for (let x = FORAGE.x + 10; x <= PROFIL.x1; x += 0.3) for (const y of [0.8, 1.6, 2.4])
    assert.ok(Math.abs(humiditeParoi(x, y, z, FORAGE) - humiditeParoi(x, y, z)) < 1e-3);
});

test('les venues d\'eau coulent vers le bas : plus de roc mouillé en bas qu\'en haut, coulées plus hautes que larges', () => {
  const part = y => { let m = 0, n = 0; for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.05) for (const z of parois) { n++; if (humiditeParoi(x, y, z) > 0.3) m++; } return m / n; };
  const bas = part(0.9), milieu = part(1.8), haut = part(3.0);
  assert.ok(bas > milieu && milieu > haut && haut > 0.02, `${bas.toFixed(3)} ${milieu.toFixed(3)} ${haut.toFixed(3)}`);
  // étendue moyenne d'une zone mouillée : le long d'une verticale, puis le long de la galerie
  const etendue = (pas, lit, n) => { let total = 0, zones = 0, dans = false; for (let k = 0; k < n; k++) { const m = lit(k) > 0.3; if (m) total += pas; if (m && !dans) zones++; dans = m; } return zones ? total / zones : 0; };
  let haute = 0, large = 0, nv = 0, nh = 0;
  for (const z of parois) {
    for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.25) { const e = etendue(0.05, k => humiditeParoi(x, 1.0 + k * 0.05, z), 50); if (e) { haute += e; nv++; } }
    for (let y = 1.0; y <= 3.4; y += 0.2) { const e = etendue(0.05, k => humiditeParoi(PROFIL.x0 + k * 0.05, y, z), Math.floor((PROFIL.x1 - PROFIL.x0) / 0.05)); if (e) { large += e; nh++; } }
  }
  assert.ok(haute / nv > 1.5 * large / nh, `hauteur moyenne ${(haute / nv).toFixed(2)} m, largeur moyenne ${(large / nh).toFixed(2)} m`);
});

test('les deux parois ne sont pas le miroir l\'une de l\'autre', () => {
  let differents = 0, n = 0;
  for (let x = PROFIL.x0; x <= PROFIL.x1; x += 0.2) for (const y of [1.2, 2.0, 2.8]) { n++; if (Math.abs(humiditeParoi(x, y, -W) - humiditeParoi(x, y, W)) > 0.2) differents++; }
  assert.ok(differents / n > 0.1, `${differents} sur ${n}`);
});
