# Drapé statique des boyaux au sol (PBD) — génère donnees/boyaux_sol.json
import numpy as np, json, sys
G = np.array([0, -9.81, 0]); DT = 1/60

BOITES = [  # (min, max) des obstacles, en m (repère three du jeu) ; v82 : compresseurs à 7 m et plus de la foreuse
  ((14.60, 0, -2.50), (18.40, 2.03, -0.42)),    # surcompresseur R-55 Booster (chariot)
  ((17.71, 0, -0.37), (21.53, 2.12, 1.57)),     # R-55
  ((11.98, 0, 1.57), (13.62, 1.74, 2.63)),      # conteneur rouge
  ((13.75, 0, 1.32), (15.05, 1.18, 2.62)),      # palette de barils
  ((15.23, 0, 1.60), (16.56, 1.92, 2.64)),      # coffre à outils
  ((1.95, 0, -1.32), (7.1, 3.4, 0.5)),          # Cubex (corps)
  ((1.13, 0, -0.9), (1.95, 0.6, 0.5)),          # Cubex (arrière bas)
  ((6.95, 0, -2.38), (7.29, 0.38, -2.06)),      # chaudière de graisse
  ((18.75, 0, -2.42), (19.05, 0.41, -2.22)),    # bidon
  ((-0.06, 0, -2.51), (1.16, 0.12, -1.29)),     # couvercle de monterie
  ((11.78, 0, -0.26), (12.45, 1.8, 0.4)),       # aide-foreur
]
MUR_Z = -2.50

def reech(pts, n):
  p = np.array(pts, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
  s = np.linspace(0, d[-1], n); return np.stack([np.interp(s, d, p[:, k]) for k in range(3)], 1), d[-1]

def draper(guide, r, A, tA, B, tB, mou=1.03, h=0.04, rigides=(), autres=(), pas=1500, kb=0.25, nom='', rayon=None, poids=1.0, boites=()):
  """guide : points de A à B ; tA : direction du boyau en quittant A ; tB : direction en arrivant à B.
  rigides : [(s0, s1)] abscisses (m) des sections droites (joints). autres : [(pts, r)] boyaux déjà posés.
  rayon : plus petit rayon de courbure visé (m), choisi à l'oeil, pas une donnée du fabricant ; None : aucun.
  poids : part de la gravité ; à 1, les 1,7 m qui pendent au surcompresseur étirent le boyau et ferment ses coudes.
  boites : obstacles propres à cette ligne, en plus de BOITES."""
  A, B, tA, tB = map(lambda v: np.array(v, float), (A, B, tA, tB)); tA /= np.linalg.norm(tA); tB /= np.linalg.norm(tB)
  _, Lg = reech(guide, 2); L = Lg * mou; n = int(round(L / h)) + 1; h = L / (n - 1)
  x, _ = reech(guide, n); x = x.copy(); s = np.arange(n) * h
  fixe = np.zeros(n, bool); cible = np.zeros((n, 3))
  for i in range(n):
    if s[i] <= 0.16: fixe[i] = True; cible[i] = A + tA * s[i]
    if L - s[i] <= 0.16: fixe[i] = True; cible[i] = B - tB * (L - s[i])
  x[fixe] = cible[fixe]; xp = x.copy(); w = (~fixe).astype(float)
  rig = [(np.searchsorted(s, a), np.searchsorted(s, b)) for a, b in rigides]
  autres_p = [(np.array(p), ra) for p, ra in autres]
  obst = [*BOITES, *boites]; bmin = np.array([b[0] for b in obst]) - r; bmax = np.array([b[1] for b in obst]) + r
  c4 = 2 * rayon * np.sin(2 * h / rayon) if rayon else 0   # corde de 4 pas sur un cercle de ce rayon
  for it in range(pas):
    v = (x - xp) * 0.985; xp = x.copy(); x = x + v + G * poids * DT * DT
    for _ in range(16):
      for par in (0, 1):   # longueur
        i = np.arange(par, n - 1, 2); d = x[i + 1] - x[i]; l = np.linalg.norm(d, axis=1)[:, None]
        wa, wb = w[i][:, None], w[i + 1][:, None]; c = (l - h) / l * d / np.maximum(wa + wb, 1e-9)
        x[i] += c * wa; x[i + 1] -= c * wb
      for m in range(4):   # flexion (i, i+2)
        i = np.arange(m, n - 2, 4); d = x[i + 2] - x[i]; l = np.linalg.norm(d, axis=1)[:, None]
        wa, wb = w[i][:, None], w[i + 2][:, None]
        c = (l - 2 * h) / l * d / np.maximum(wa + wb, 1e-9) * kb; c[l[:, 0] > 2 * h] = 0; x[i] += c * wa; x[i + 2] -= c * wb
      for m in range(8 if rayon else 0):   # rayon minimal (i, i+4)
        i = np.arange(m, n - 4, 8); d = x[i + 4] - x[i]; l = np.linalg.norm(d, axis=1)[:, None]
        wa, wb = w[i][:, None], w[i + 4][:, None]
        c = (l - c4) / l * d / np.maximum(wa + wb, 1e-9) * 0.5; c[l[:, 0] > c4] = 0; x[i] += c * wa; x[i + 4] -= c * wb
      for a, b in rig:     # joint droit
        p0, p1 = x[a], x[b]; u = (p1 - p0); u /= np.linalg.norm(u); m0 = (x[a:b + 1]).mean(0)
        k = np.arange(b - a + 1) * h; k -= k.mean(); x[a:b + 1] = m0 + np.outer(k, u)
      # obstacles
      inside = np.all((x[:, None, :] > bmin[None]) & (x[:, None, :] < bmax[None]), axis=2)
      for i, j in zip(*np.nonzero(inside)):
        pen = np.r_[x[i] - bmin[j], bmax[j] - x[i]]
        if bmin[j][1] < 0: pen[1] = 1e9   # obstacle posé au sol : jamais repoussé dessous
        k = np.argmin(pen)
        if k < 3: x[i, k] = bmin[j][k]
        else: x[i, k - 3] = bmax[j][k - 3]
      for p, ra in autres_p:
        d = x[:, None, :] - p[None]; l = np.linalg.norm(d, axis=2); j = np.argmin(l, 1); lm = l[np.arange(n), j]
        m = lm < r + ra
        if m.any():
          dd = d[m, j[m]].copy(); bas = p[j[m], 1] < 0.15; dd[bas, 1] = np.abs(dd[bas, 1]) + 0.6 * (r + ra)   # le dernier posé passe par-dessus
          x[m] = p[j[m]] + dd / np.linalg.norm(dd, axis=1)[:, None] * (r + ra)
      x[:, 1] = np.maximum(x[:, 1], r); x[:, 2] = np.maximum(x[:, 2], MUR_Z + r)
      x[fixe] = cible[fixe]
    sol = x[:, 1] <= r + 1e-3   # frottement au sol
    x[sol][:, [0, 2]]
    x[sol, 0] = xp[sol, 0] + (x[sol, 0] - xp[sol, 0]) * 0.25; x[sol, 2] = xp[sol, 2] + (x[sol, 2] - xp[sol, 2]) * 0.25
  ll = np.linalg.norm(np.diff(x, axis=0), axis=1)
  k = np.argmax(ll); print(nom, 'pire segment', k, x[k].round(2), x[k+1].round(2), file=sys.stderr)
  print(f'{nom}: L={L:.2f} m n={n} étirement max={ll.max()/h:.3f} min={ll.min()/h:.3f} y max={x[:,1].max():.2f}', file=sys.stderr)
  return x, L

def deplisse(x, s0, s1, demi=0.6):
  """Retire le petit zigzag (une vague tous les 55 cm) que le solveur laisse sur un long boyau presque droit : moyenne en plan
  sur +/- demi mètre, entre les abscisses s0 et s1 ; hors de là, rien ne bouge."""
  s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(x, axis=0), axis=1))]; y = x.copy()
  for i in np.nonzero((s > s0) & (s < s1))[0]:
    w = np.clip(1 - np.abs(s - s[i]) / min(demi, s[i] - s0 + 0.04, s1 - s[i] + 0.04), 0, None); y[i][[0, 2]] = w @ x[:, [0, 2]] / w.sum()
  return y

def absc(x): return np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.array(x, float), axis=0), axis=1))]

def courbe(P0, t0, P1, t1, a, b, h=0.04):
  """Courbe souple de P0 (sens t0) à P1 (sens t1), un point tous les 4 cm : Bézier cubique, poignées a et b (m), choisies à l'oeil
  pour que le boyau quitte son raccord et touche le sol sans coude. Le rayon permis par le fabricant n'est pas dans nos sources."""
  P0, t0, P1, t1 = (np.array(v, float) for v in (P0, t0, P1, t1)); u = np.linspace(0, 1, 400)[:, None]
  P2, P3 = P0 + a * t0 / np.linalg.norm(t0), P1 - b * t1 / np.linalg.norm(t1)
  x = (1 - u) ** 3 * P0 + 3 * u * (1 - u) ** 2 * P2 + 3 * u * u * (1 - u) * P3 + u ** 3 * P1
  return reech(x, int(round(absc(x)[-1] / h)) + 1)[0]

def raboute(*morceaux): return np.vstack([morceaux[0]] + [m[1:] for m in morceaux[1:]])   # chaque morceau commence où finit celui d'avant
