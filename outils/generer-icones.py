"""
Génère les icônes PNG de l'appli (sans aucune bibliothèque externe).

Dessin : deux grosses flèches opposées (⇄) sur fond noir,
une jaune vif vers la droite, une blanche vers la gauche.

Utilisation (depuis la racine du dépôt) :
    python outils/generer-icones.py
"""
import os
import struct
import zlib

FOND = (0, 0, 0)
JAUNE = (255, 212, 0)
BLANC = (255, 255, 255)
SURECHANTILLONNAGE = 4  # lissage des bords


def dans_triangle(px, py, a, b, c):
    """Vrai si le point (px, py) est dans le triangle abc."""
    def signe(p1, p2, p3):
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])
    p = (px, py)
    d1, d2, d3 = signe(p, a, b), signe(p, b, c), signe(p, c, a)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def couleur_au_point(x, y, arrondi):
    """Couleur (RGBA) en coordonnées normalisées 0..1."""
    # Coins arrondis (icône « any ») : transparent hors du carré arrondi.
    if arrondi:
        r = 0.18
        cx = min(max(x, r), 1 - r)
        cy = min(max(y, r), 1 - r)
        if (x - cx) ** 2 + (y - cy) ** 2 > r * r:
            return (0, 0, 0, 0)

    # Flèche du haut, jaune, vers la droite (dans la zone sûre « maskable »).
    if 0.22 <= x <= 0.62 and 0.335 <= y <= 0.445:
        return JAUNE + (255,)
    if dans_triangle(x, y, (0.60, 0.24), (0.60, 0.54), (0.80, 0.39)):
        return JAUNE + (255,)

    # Flèche du bas, blanche, vers la gauche.
    if 0.38 <= x <= 0.78 and 0.555 <= y <= 0.665:
        return BLANC + (255,)
    if dans_triangle(x, y, (0.40, 0.46), (0.40, 0.76), (0.20, 0.61)):
        return BLANC + (255,)

    return FOND + (255,)


def dessiner(taille, arrondi):
    lignes = []
    n = SURECHANTILLONNAGE
    for j in range(taille):
        ligne = bytearray([0])  # filtre PNG « aucun »
        for i in range(taille):
            somme = [0, 0, 0, 0]
            for sj in range(n):
                for si in range(n):
                    x = (i + (si + 0.5) / n) / taille
                    y = (j + (sj + 0.5) / n) / taille
                    c = couleur_au_point(x, y, arrondi)
                    # Mélange pondéré par l'opacité
                    for k in range(3):
                        somme[k] += c[k] * c[3]
                    somme[3] += c[3]
            alpha = somme[3] / (n * n)
            if somme[3]:
                rgb = [round(somme[k] / somme[3]) for k in range(3)]
            else:
                rgb = [0, 0, 0]
            ligne += bytes(rgb + [round(alpha)])
        lignes.append(bytes(ligne))
    return b"".join(lignes)


def ecrire_png(chemin, taille, pixels):
    def bloc(type_, donnees):
        return (struct.pack(">I", len(donnees)) + type_ + donnees
                + struct.pack(">I", zlib.crc32(type_ + donnees) & 0xFFFFFFFF))
    entete = struct.pack(">IIBBBBB", taille, taille, 8, 6, 0, 0, 0)
    with open(chemin, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(bloc(b"IHDR", entete))
        f.write(bloc(b"IDAT", zlib.compress(pixels, 9)))
        f.write(bloc(b"IEND", b""))


if __name__ == "__main__":
    dossier = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
    os.makedirs(dossier, exist_ok=True)
    for taille in (192, 512):
        ecrire_png(os.path.join(dossier, f"icon-{taille}.png"), taille, dessiner(taille, True))
        ecrire_png(os.path.join(dossier, f"icon-maskable-{taille}.png"), taille, dessiner(taille, False))
    print("Icônes générées dans", os.path.normpath(dossier))
