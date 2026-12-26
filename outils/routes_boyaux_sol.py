# Trajets des boyaux au sol (usage : python3 outils/routes_boyaux_sol.py donnees/boyaux_sol.json [hp bp | bouts])
# Lignes nommées : seulement celles-là sont drapées (plusieurs minutes chacune), les autres gardent leur trajet au sol.
# « bouts » : aucune n'est drapée. Les bouts des boyaux d'air et le boyau d'eau sont des courbes, redessinées chaque fois.
import json, numpy as np, sys
import os; sys.path.insert(0, os.path.dirname(__file__)); from draper_boyaux_sol import absc, courbe, deplisse, draper, raboute
R2 = 0.04; RE = 0.025
TIGE2, COMPLET2 = 0.09, 0.145      # longueurs des raccords 2 po (tige seule, tige + écrou + embout)
COMPLET1 = 0.10                    # 1 po (corrigé dans le jeu)
J2, W2 = 0.22, 0.70                # joint 2 po (tiges) et section droite sous le whip check
# v44 : R-55 et surcompresseur rapprochés du mât de 2,0 m (place de travail type M.R.I.) : bouts et guides côté compresseurs décalés
DX = -2.0
def cote_comp(pts): return [tuple(q) if not (isinstance(q, tuple) and q[0] > 12.9) else (q[0] + DX, q[1], q[2]) for q in pts]

def ligne(id, pts, L, r, ruptures, depart, arrivee, extra={}):
  return dict(id=id, r=r, L=round(L, 4), pts=[[round(v, 4) for v in p] for p in pts], ruptures=ruptures, depart=depart, arrivee=arrivee, **extra)

out = []
quoi = sys.argv[2:] or ['hp', 'bp']
garde = {l['id']: l for l in json.load(open(sys.argv[1]))['lignes']} if sys.argv[2:] else {}
# ---------- ligne 2 : surcompresseur (sortie) -> tressé inox -> joint HP -> boyau HP -> vanne d'air 2 po de la Cubex
P_out = np.array([15.242 + DX, 1.149, -1.104]); A = P_out + [-TIGE2, 0, 0]   # sortie 2 po au bout arrière du chariot R-55 Booster (v26)
P_cx = np.array([1.872, 1.753, -1.095]); B = P_cx - [COMPLET2, 0, 0]
Lt = 1.9; sj = Lt + J2 / 2
guide = [A, (14.98, 1.1, -1.104), (14.85, 0.6, -1.1), (14.8, 0.04, -1.05), (14.3, 0.04, -1.2), (13.2, 0.04, -1.6), (9.0, 0.04, -1.63), (7.0, 0.04, -1.62), (3.0, 0.04, -1.62),
         (1.6, 0.04, -1.58), (1.38, 0.04, -1.3), (1.3, 0.45, -1.12), (1.4, 1.35, -1.095), (1.6, 1.753, -1.095), B]
guide = [guide[0]] + cote_comp(guide[1:-1]) + [guide[-1]]
if 'hp' in quoi:
  hp, Lhp = draper(guide, R2, A, (-1, 0, 0), B, (1, 0, 0), mou=1.02, rigides=[(sj - W2 / 2, sj + W2 / 2)], nom='HP', kb=0.3)
  hp = deplisse(hp, sj + W2 / 2 + 0.1, Lhp - 3.6)   # du joint HP jusqu'à la foreuse
  out.append(ligne('hp', hp, Lhp, R2, [sj], dict(P=P_out.tolist(), t=[-1, 0, 0], raccord='griffe'), dict(P=P_cx.tolist(), t=[-1, 0, 0], raccord='complet'),
                   dict(troncons=['tresse', 'hp'], gaine=[sj + J2 / 2, sj + J2 / 2 + 1.0])))
else: out.append(garde['hp']); hp = np.array(garde['hp']['pts'])

# ---------- ligne 1 : R-55 (sortie) -> BP 2 -> joint BP -> BP 1 -> surcompresseur (entrée)
P_r55 = np.array([14.645 + DX, 1.003, 0.60]); A = P_r55 - [COMPLET2, 0, 0]
P_in = np.array([15.314 + DX, 1.695, -1.714]); B = P_in - [TIGE2, 0, 0]   # entrée 2 po au bout arrière du chariot, en haut (v26)
# il croise la ligne HP entre le surcompresseur et le joint HP, puis monte. Avant (v45), il passait à travers ce joint et son
# whip check, et le trop-plein de longueur se ramassait en un anneau de 15 cm où le boyau se traversait lui-même.
guide = [A, (14.27, 0.95, 0.6), (14.1, 0.6, 0.58), (14.0, 0.1, 0.5), (13.86, 0.04, 0.3), (13.76, 0.04, 0.05), (13.72, 0.04, -0.3), (13.8, 0.04, -0.6),
         (14.05, 0.04, -0.8), (14.38, 0.04, -0.86), (14.62, 0.07, -0.96), (14.71, 0.13, -1.12), (14.73, 0.06, -1.38), (14.8, 0.12, -1.6), (14.87, 0.6, -1.7),
         (14.9, 1.3, -1.714), (15.0, 1.62, -1.714), B]
JOINT_HP = ((11.7, 0, -1.5), (12.58, 0.4, -0.98))   # place du joint HP au sol, avec son whip check
guide = [guide[0]] + cote_comp(guide[1:-1]) + [guide[-1]]
# abscisse du joint : milieu du tronçon droit (13.76,0.05)->(13.8,-0.6)
g = np.array(guide, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=1))]
sjb = (d[5] + d[7]) / 2
if 'bp' in quoi:
  bp, Lbp = draper(guide, R2, A, (-1, 0, 0), B, (1, 0, 0), mou=1.0, rigides=[(sjb - W2 / 2, sjb + W2 / 2)], autres=[(hp, R2)], nom='BP', kb=0.3,
                   rayon=0.2, poids=0.06, boites=[JOINT_HP])
  out.append(ligne('bp', bp, Lbp, R2, [sjb], dict(P=P_r55.tolist(), t=[-1, 0, 0], raccord='complet'), dict(P=P_in.tolist(), t=[-1, 0, 0], raccord='griffe'),
                   dict(troncons=['bp2', 'bp1'])))
else: out.append(garde['bp'])

# ---------- eau : piquage du réseau d'eau (mur) -> tronçon 1 -> joint -> tronçon 2 -> vanne d'eau 1 po de la Cubex
P_mur = np.array([5.0, 0.9, -2.33]); A = P_mur + [0, 0, COMPLET1]
P_ce = np.array([1.865, 1.027, -1.09]); B = P_ce - [COMPLET1, 0, 0]
# il longe le boyau HP du côté du mur, entre lui et les bouchons des trous, puis passe dans sa boucle pour monter à la vanne
g1, g2, g3 = (4.35, RE, -1.85), (3.2, RE, -1.80), (2.05, RE, -1.84)
debut = raboute(courbe(A, (0, 0, 1), g1, (-1, 0, 0.08), 0.5, 0.75), courbe(g1, (-1, 0, 0.08), g2, (-1, 0, 0), 0.4, 0.4))
eau = raboute(debut, courbe(g2, (-1, 0, 0), g3, (-1, 0, -0.05), 0.4, 0.4), courbe(g3, (-1, 0, -0.05), B, (1, 0, 0), 0.66, 0.62))
out.append(ligne('eau', eau, absc(eau)[-1], RE, [round(absc(debut)[-1], 4)], dict(P=P_mur.tolist(), t=[0, 0, 1], raccord='complet'), dict(P=P_ce.tolist(), t=[-1, 0, 0], raccord='complet'),
                 dict(troncons=['eau1', 'eau2'], piquage=dict(P=P_mur.tolist(), mur=-2.6))))

# ---------- bouts des boyaux d'air. Le solveur les pliait à 5 cm de rayon sous le raccord, puis les laissait tomber tout droit : une
# courbe les mène maintenant du raccord au sol (rayon de 17 cm et plus partout, celui du boyau posé au sol). Le reste ne bouge pas.
def premier(x, test): return next(i for i, q in enumerate(x) if test(q))
def rebout(l, i, depart, j=None, fin=()):
  """Garde le trajet du point i au point j ; le joint et la gaine, comptés le long du boyau, restent à la même place."""
  x = np.array(l['pts']); glisse = absc(depart)[-1] - absc(x)[i]; y = raboute(depart, x[i:None if j is None else j + 1], *fin)
  l.update(pts=[[round(float(v), 4) for v in p] for p in y], L=round(float(absc(y)[-1]), 4))
  for k in ('ruptures', 'gaine'):
    if k in l: l[k] = [round(float(s + glisse), 4) for s in l[k]]
hp, bp, _ = out; av = (-1, 0, 0)   # sens de départ des deux lignes ; elles arrivent toutes deux vers +x
x = np.array(hp['pts']); i, j = premier(x, lambda q: q[0] <= 12.70), premier(x, lambda q: q[0] <= 3.14); G = (2.05, R2, -1.62)
rebout(hp, i, courbe(x[0], av, x[i], x[i + 3] - x[i], 0.6, 0.6), j, [courbe(x[j], av, G, av, 0.3, 0.3), courbe(G, av, x[-1], (1, 0, 0), 1.35, 1.0)])
x = np.array(bp['pts']); i, j = premier(x, lambda q: q[2] <= 0.30), premier(x, lambda q: q[2] < -1.4 and q[1] >= 0.30)
rebout(bp, i, courbe(x[0], av, x[i], x[i + 3] - x[i], 0.5, 0.7), j, [courbe(x[j], x[j] - x[j - 3], x[-1], (1, 0, 0), 0.2, 0.75)])
json.dump(dict(note='Boyaux au sol drapés par outils (solveur PBD statique, bouts en courbes souples) : chaque bout sur son raccord. Repère three (m).', lignes=out),
          open(sys.argv[1], 'w'), separators=(',', ':'))
