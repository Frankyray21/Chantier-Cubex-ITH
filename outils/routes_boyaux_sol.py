# Trajets des boyaux au sol (usage : python3 outils/routes_boyaux_sol.py donnees/boyaux_sol.json [hp bp eau])
# Lignes nommées : seulement celles-là sont drapées, les autres sont gardées telles quelles.
import json, numpy as np, sys
import os; sys.path.insert(0, os.path.dirname(__file__)); from draper_boyaux_sol import draper, deplisse
R2 = 0.04; RE = 0.025
TIGE2, COMPLET2 = 0.09, 0.145      # longueurs des raccords 2 po (tige seule, tige + écrou + embout)
COMPLET1 = 0.10                    # 1 po (corrigé dans le jeu)
J2, W2 = 0.22, 0.70                # joint 2 po (tiges) et section droite sous le whip check
J1, W1 = 0.15, 0.42
# v44 : R-55 et surcompresseur rapprochés du mât de 2,0 m (place de travail type M.R.I.) : bouts et guides côté compresseurs décalés
DX = -2.0
def cote_comp(pts): return [tuple(q) if not (isinstance(q, tuple) and q[0] > 12.9) else (q[0] + DX, q[1], q[2]) for q in pts]

def ligne(id, pts, L, r, ruptures, depart, arrivee, extra={}):
  return dict(id=id, r=r, L=round(L, 4), pts=[[round(v, 4) for v in p] for p in pts], ruptures=ruptures, depart=depart, arrivee=arrivee, **extra)

out = []
quoi = sys.argv[2:] or ['hp', 'bp', 'eau']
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
  hp = deplisse(hp, sj + W2 / 2 + 0.1, Lhp - 3.6)   # du joint HP jusqu'à l'endroit où le boyau d'eau passe par-dessus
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
guide = [A, (5.0, 0.55, -2.07), (4.92, 0.03, -1.96), (4.4, 0.03, -1.95), (2.0, 0.03, -1.95), (1.62, 0.03, -1.8), (1.5, 0.03, -1.45), (1.55, 0.45, -1.15), (1.62, 0.9, -1.09), B]
g = np.array(guide, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=1))]
sje = (d[3] + d[4]) / 2 * 1.02
if 'eau' in quoi:
  eau, Le = draper(guide, RE, A, (0, 0, 1), B, (1, 0, 0), mou=1.02, rigides=[(sje - W1 / 2, sje + W1 / 2)], autres=[(hp, R2)], nom='eau', kb=0.2)
  out.append(ligne('eau', eau, Le, RE, [sje], dict(P=P_mur.tolist(), t=[0, 0, 1], raccord='complet'), dict(P=P_ce.tolist(), t=[-1, 0, 0], raccord='complet'),
                   dict(troncons=['eau1', 'eau2'], piquage=dict(P=P_mur.tolist(), mur=-2.6))))
else: out.append(garde['eau'])
json.dump(dict(note='Boyaux au sol drapés par outils (solveur PBD statique) : chaque bout sur son raccord. Repère three (m).', lignes=out),
          open(sys.argv[1], 'w'), separators=(',', ':'))
