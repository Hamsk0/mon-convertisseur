/* =========================================================================
   Mon Convertisseur — logique de l'application
   - Toutes les conversions passent par l'EUR (devise pivot).
   - Les taux sont exprimés en « unités de la devise pour 1 EUR ».
   - Aucune clé d'API, rien de secret : uniquement des API publiques.
   ========================================================================= */
'use strict';

/* ---------- Réglages ---------- */

// Parité fixe officielle du franc CFA (BCEAO) : jamais demandée à une API.
const XOF_PAR_EUR = 655.957;

// Actualisation automatique toutes les 5 minutes tant que l'appli est ouverte.
const INTERVALLE_ACTUALISATION = 5 * 60 * 1000;

// Délai maximum d'attente d'une API avant de passer à la source de secours.
const DELAI_RESEAU = 10 * 1000;

// Clés de stockage local (localStorage).
const CLE_TAUX = 'mon-convertisseur.taux.v1';
const CLE_SAISIE = 'mon-convertisseur.saisie.v1';
// Marque des taux enregistrés par une ancienne version, sans date fiable.
const DATE_INCONNUE = 1;

const CLE_DEVISES = 'mon-convertisseur.devises.v1';

// Il faut au moins deux devises pour convertir.
const MINIMUM_DEVISES = 2;

/* Liste des devises, dans l'ordre d'affichage.
   - libelleAria : utilisé par le lecteur d'écran (« Montant en euros »).
   - crypto : true pour les cryptomonnaies (plus de décimales). */
const DEVISES = [
  { code: 'EUR', symbole: '€',     nom: 'Euro',                   drapeau: '🇪🇺', libelleAria: 'euros' },
  { code: 'XOF', symbole: 'F CFA', nom: 'Franc CFA (BCEAO)',      drapeau: '🌍',  libelleAria: 'francs CFA' },
  { code: 'USD', symbole: '$',     nom: 'Dollar des États-Unis',  drapeau: '🇺🇸', libelleAria: 'dollars des États-Unis' },
  { code: 'INR', symbole: '₹',     nom: 'Roupie indienne',        drapeau: '🇮🇳', libelleAria: 'roupies indiennes' },
  { code: 'XMR', symbole: 'ɱ',     nom: 'Monero',                 logo: 'ɱ', classeLogo: 'xmr', crypto: true, idCoinGecko: 'monero', idCoinPaprika: 'xmr-monero',   libelleAria: 'Monero' },
  { code: 'CNY', symbole: '¥',     nom: 'Yuan renminbi chinois',  drapeau: '🇨🇳', libelleAria: 'yuans chinois' },
  { code: 'CHF', symbole: 'CHF',   nom: 'Franc suisse',           drapeau: '🇨🇭', libelleAria: 'francs suisses' },
  { code: 'ETH', symbole: 'Ξ',     nom: 'Ethereum',               logo: 'Ξ', classeLogo: 'eth', crypto: true, idCoinGecko: 'ethereum', idCoinPaprika: 'eth-ethereum', libelleAria: 'Ethereum' },
  { code: 'GBP', symbole: '£',     nom: 'Livre sterling',         drapeau: '🇬🇧', libelleAria: 'livres sterling' },
  { code: 'BTC', symbole: '₿',     nom: 'Bitcoin',                logo: '₿', classeLogo: 'btc', crypto: true, idCoinGecko: 'bitcoin', idCoinPaprika: 'btc-bitcoin',  libelleAria: 'bitcoins' },
];

const CODES_CLASSIQUES = ['USD', 'INR', 'CNY', 'CHF', 'GBP']; // fournis par les API de change
const CRYPTOS = DEVISES.filter((d) => d.crypto);

/* ---------- État de l'application ---------- */

// Taux connus (unités pour 1 EUR). L'EUR et le XOF sont toujours connus.
let taux = { EUR: 1, XOF: XOF_PAR_EUR };

// Date RÉELLE des taux de chaque groupe (en millisecondes), donnée par la
// source : ce n'est pas l'heure du téléchargement.
let horodatage = { classiques: null, cryptos: null };

// Source de chaque groupe. jourSeul : la source donne un jour, sans heure (BCE).
let origine = { classiques: null, cryptos: null };

// Saisie en cours : devise de départ et texte tapé.
let saisie = { code: 'EUR', texte: '1' };

// Codes des devises affichées, dans l'ordre choisi par l'utilisateur.
let affichees = DEVISES.map((d) => d.code);

let actualisationEnCours = false;
let derniereTentative = 0;

/* ---------- Raccourcis vers les éléments de la page ---------- */
const elListe = document.getElementById('liste-devises');
const elEtat = document.getElementById('etat');
const elDerniereMaj = document.getElementById('derniere-maj');
const elSources = document.getElementById('sources');
const elBouton = document.getElementById('bouton-actualiser');
const elTexteBouton = document.getElementById('texte-bouton');
const elAnnonce = document.getElementById('annonce');
const elAffichees = document.getElementById('liste-affichees');
const elRetirees = document.getElementById('liste-retirees');
const elTitreAffichees = document.getElementById('titre-affichees');
const elAucuneRetiree = document.getElementById('aucune-retiree');
const elToutAjouter = document.getElementById('bouton-tout-ajouter');
const ONGLETS = ['convertir', 'devises'];

/* =========================================================================
   Stockage local (toujours protégé par try/catch : le stockage peut être
   plein, désactivé ou indisponible en navigation privée)
   ========================================================================= */

function lireStockage(cle) {
  try {
    const brut = localStorage.getItem(cle);
    return brut ? JSON.parse(brut) : null;
  } catch (e) {
    return null;
  }
}

function ecrireStockage(cle, valeur) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
  } catch (e) {
    /* Stockage impossible : l'appli continue de fonctionner sans mémoire. */
  }
}

function chargerDonneesEnregistrees() {
  const donneesTaux = lireStockage(CLE_TAUX);
  if (donneesTaux && donneesTaux.taux) {
    for (const [code, valeur] of Object.entries(donneesTaux.taux)) {
      if (estTauxValide(valeur)) taux[code] = valeur;
    }
    horodatage = Object.assign(horodatage, donneesTaux.horodatage || {});
    if (donneesTaux.origine) {
      origine = Object.assign(origine, donneesTaux.origine);
    } else if (horodatage.classiques) {
      // Anciennes versions : seule l'heure du téléchargement était connue.
      horodatage.classiques = DATE_INCONNUE;
    }
  }
  // La parité du franc CFA est fixe : on la réimpose quoi qu'il arrive.
  taux.EUR = 1;
  taux.XOF = XOF_PAR_EUR;

  const choix = lireStockage(CLE_DEVISES);
  if (Array.isArray(choix)) {
    // On ignore les doublons et les codes inconnus.
    const valides = [...new Set(choix)].filter((code) => deviseDe(code));
    if (valides.length >= MINIMUM_DEVISES) affichees = valides;
  }

  const donneesSaisie = lireStockage(CLE_SAISIE);
  if (donneesSaisie && DEVISES.some((d) => d.code === donneesSaisie.code) &&
      typeof donneesSaisie.texte === 'string') {
    saisie = { code: donneesSaisie.code, texte: nettoyerSaisie(donneesSaisie.texte) };
  }
  if (!affichees.includes(saisie.code)) saisie = { code: affichees[0], texte: '1' };
}

function enregistrerTaux() {
  ecrireStockage(CLE_TAUX, { taux, horodatage, origine });
}

function enregistrerSaisie() {
  ecrireStockage(CLE_SAISIE, saisie);
}

/* =========================================================================
   Nombres : lecture de la saisie et format français
   ========================================================================= */

/* Nettoie ce que l'utilisateur tape :
   - accepte la virgule ET le point (le point devient une virgule) ;
   - supprime espaces et caractères non numériques ;
   - ne garde qu'un seul séparateur décimal. */
function nettoyerSaisie(texte) {
  let t = String(texte).replace(/\./g, ',').replace(/[^\d,]/g, '');
  const position = t.indexOf(',');
  if (position !== -1) {
    t = t.slice(0, position + 1) + t.slice(position + 1).replace(/,/g, '');
  }
  return t.slice(0, 20); // longueur raisonnable
}

/* Transforme le texte nettoyé en nombre. Renvoie null si vide ou invalide. */
function lireMontant(texte) {
  const t = nettoyerSaisie(texte);
  if (t === '' || t === ',') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/* Nombre de décimales à afficher.
   - Monnaies classiques : toujours 2.
   - Cryptos : 4 au-dessus de 1 ; en dessous, assez pour garder
     3 chiffres significatifs (ex. 0,000612). */
function nombreDecimales(valeur, crypto) {
  if (!crypto) return 2;
  const abs = Math.abs(valeur);
  if (abs === 0) return 0;
  if (abs >= 1) return 4;
  return Math.min(12, Math.ceil(-Math.log10(abs)) + 2);
}

/* Format français : espace pour les milliers, virgule pour les décimales.
   Ex. 36077.654 -> « 36 077,65 ». (Espace insécable pour éviter les coupures.) */
function formaterMontant(valeur, crypto) {
  if (!Number.isFinite(valeur)) return '';
  let texte = valeur.toFixed(nombreDecimales(valeur, crypto));
  if (crypto && texte.includes('.')) {
    // Pour les cryptos, on retire les zéros inutiles à droite (1,5000 -> 1,5).
    texte = texte.replace(/0+$/, '').replace(/\.$/, '');
  }
  const [entier, decimales] = texte.split('.');
  const entierGroupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decimales ? entierGroupe + ',' + decimales : entierGroupe;
}

/* « HH:MM JJ/MM/AAAA » */
function formaterDateHeure(ms) {
  const d = new Date(ms);
  const deux = (n) => String(n).padStart(2, '0');
  return `${deux(d.getHours())}:${deux(d.getMinutes())} ${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/* « JJ/MM à HH:MM » (pour le message hors ligne) */
function formaterDateCourte(ms) {
  const d = new Date(ms);
  const deux = (n) => String(n).padStart(2, '0');
  return `${deux(d.getDate())}/${deux(d.getMonth() + 1)} à ${deux(d.getHours())}:${deux(d.getMinutes())}`;
}

function estTauxValide(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/* =========================================================================
   Construction de la liste
   ========================================================================= */

/* Drapeau (monnaies) ou logo (cryptos). */
function creerEmbleme(devise) {
  const embleme = document.createElement('span');
  embleme.setAttribute('aria-hidden', 'true');
  embleme.className = devise.crypto ? 'embleme crypto ' + devise.classeLogo : 'embleme';
  embleme.textContent = devise.crypto ? devise.logo : devise.drapeau;
  return embleme;
}

function construireListe() {
  const fragment = document.createDocumentFragment();

  for (const devise of affichees.map(deviseDe)) {
    const li = document.createElement('li');
    li.className = 'ligne';
    li.dataset.code = devise.code;

    const idChamp = 'montant-' + devise.code;

    // Étiquette : drapeau/logo, code, symbole, nom complet.
    const label = document.createElement('label');
    label.className = 'ligne-label';
    label.htmlFor = idChamp;

    const entete = document.createElement('span');
    entete.className = 'ligne-entete';

    const embleme = creerEmbleme(devise);

    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = devise.code;

    const symbole = document.createElement('span');
    symbole.className = 'symbole';
    symbole.setAttribute('aria-hidden', 'true');
    symbole.textContent = devise.symbole;

    const indicateur = document.createElement('span');
    indicateur.className = 'indicateur';
    indicateur.textContent = '✎ En saisie';

    entete.append(embleme, code, symbole, indicateur);

    const nom = document.createElement('span');
    nom.className = 'nom';
    nom.textContent = devise.nom;

    label.append(entete, nom);

    // Champ du montant : clavier numérique, libellé vocal explicite.
    const champ = document.createElement('input');
    champ.id = idChamp;
    champ.className = 'montant';
    champ.type = 'text';
    champ.inputMode = 'decimal';
    champ.autocomplete = 'off';
    champ.spellcheck = false;
    champ.enterKeyHint = 'done';
    champ.setAttribute('autocorrect', 'off');
    champ.setAttribute('aria-label', 'Montant en ' + devise.libelleAria);

    champ.addEventListener('focus', () => quandChampFocus(devise.code, champ));
    champ.addEventListener('input', () => quandSaisie(devise.code, champ));
    champ.addEventListener('blur', () => quandChampQuitte(devise.code, champ));
    champ.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') champ.blur(); // « OK » ferme le clavier
    });

    // Toucher n'importe où sur la ligne place le curseur dans le champ.
    li.addEventListener('click', (e) => {
      if (e.target !== champ) champ.focus();
    });

    li.append(label, champ);
    fragment.append(li);
  }

  elListe.replaceChildren(fragment);
}

function champDe(code) {
  return document.getElementById('montant-' + code);
}

function deviseDe(code) {
  return DEVISES.find((d) => d.code === code);
}

/* =========================================================================
   Saisie et recalcul
   ========================================================================= */

/* Met en évidence la ligne en cours de saisie. */
function marquerLigneActive(code) {
  for (const li of elListe.children) {
    li.classList.toggle('active', li.dataset.code === code);
  }
}

function quandChampFocus(code, champ) {
  if (code !== saisie.code) {
    // On repart du montant affiché sur cette ligne : rien ne change à l'écran.
    const valeur = lireMontant(champ.value);
    saisie = { code, texte: valeur === null ? '' : nettoyerSaisie(champ.value) };
    enregistrerSaisie();
  }
  marquerLigneActive(code);
  // Pendant la saisie, on montre le texte brut (sans espaces de milliers).
  champ.value = saisie.texte;
  // Tout sélectionner : taper remplace directement le montant.
  // Une fois tout de suite, puis une seconde fois après le « toucher »
  // (sur mobile, relâcher le doigt peut annuler la première sélection).
  try { champ.select(); } catch (e) { /* sans importance */ }
  setTimeout(() => {
    try { champ.select(); } catch (e) { /* sans importance */ }
  }, 0);
}

function quandSaisie(code, champ) {
  const avant = champ.value;
  const propre = nettoyerSaisie(avant);
  if (propre !== avant) {
    // Garde le curseur à un endroit cohérent après nettoyage.
    const curseur = Math.max(0, (champ.selectionStart || 0) - (avant.length - propre.length));
    champ.value = propre;
    try { champ.setSelectionRange(curseur, curseur); } catch (e) { /* sans importance */ }
  }
  saisie = { code, texte: propre };
  enregistrerSaisie();
  recalculer();
  annoncerPlusTard('Conversions recalculées.');
}

function quandChampQuitte(code, champ) {
  // En quittant le champ, on affiche le montant au format français.
  const valeur = lireMontant(champ.value);
  if (valeur !== null && code === saisie.code) {
    champ.value = formaterMontant(valeur, !!deviseDe(code).crypto);
  }
}

/* Recalcule toutes les lignes à partir de la saisie, via l'EUR. */
function recalculer() {
  const montant = lireMontant(saisie.texte);
  const tauxSource = taux[saisie.code];
  const montantEnEur = (montant !== null && estTauxValide(tauxSource)) ? montant / tauxSource : null;

  for (const devise of affichees.map(deviseDe)) {
    const champ = champDe(devise.code);
    if (devise.code === saisie.code) {
      // Ligne de saisie : on ne touche pas au texte pendant que l'on tape.
      if (document.activeElement !== champ) {
        champ.value = montant === null ? '' : formaterMontant(montant, !!devise.crypto);
      }
      champ.placeholder = '0';
      continue;
    }
    const tauxCible = taux[devise.code];
    if (!estTauxValide(tauxCible) || (montantEnEur === null && montant !== null)) {
      champ.value = '';
      champ.placeholder = 'Taux indisponible';
    } else if (montantEnEur === null) {
      champ.value = '';
      champ.placeholder = '0';
    } else {
      champ.value = formaterMontant(montantEnEur * tauxCible, !!devise.crypto);
      champ.placeholder = '0';
    }
  }
}

/* =========================================================================
   Onglets
   ========================================================================= */

function ouvrirOnglet(nom) {
  for (const n of ONGLETS) {
    document.getElementById('onglet-' + n).setAttribute('aria-selected', String(n === nom));
    document.getElementById('panneau-' + n).hidden = n !== nom;
  }
  window.scrollTo(0, 0);
}

/* =========================================================================
   Écran « Mes devises » : ajouter, retirer, changer l'ordre
   ========================================================================= */

function creerBoutonChoix(devise, action, texte, libelle, actif) {
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'bouton-choix';
  bouton.id = action + '-' + devise.code;
  bouton.textContent = texte;
  bouton.setAttribute('aria-label', libelle + ' ' + devise.nom);
  if (!actif) bouton.setAttribute('aria-disabled', 'true');
  bouton.addEventListener('click', () => ACTIONS[action](devise));
  return bouton;
}

function creerLigneChoix(devise, boutons) {
  const li = document.createElement('li');
  li.className = 'ligne choix';
  const entete = document.createElement('div');
  entete.className = 'ligne-entete';
  const code = document.createElement('span');
  code.className = 'code';
  code.textContent = devise.code;
  entete.append(creerEmbleme(devise), code);
  const nom = document.createElement('span');
  nom.className = 'nom';
  nom.textContent = devise.nom;
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(...boutons);
  li.append(entete, nom, actions);
  return li;
}

function construireChoix() {
  const retirees = DEVISES.filter((d) => !affichees.includes(d.code));

  elTitreAffichees.textContent = `Devises affichées (${affichees.length} sur ${DEVISES.length})`;
  elAffichees.replaceChildren(...affichees.map(deviseDe).map((d, i) => creerLigneChoix(d, [
    creerBoutonChoix(d, 'monter', '▲ Monter', 'Monter', i > 0),
    creerBoutonChoix(d, 'descendre', '▼ Descendre', 'Descendre', i < affichees.length - 1),
    creerBoutonChoix(d, 'retirer', '✕ Retirer', 'Retirer', affichees.length > MINIMUM_DEVISES),
  ])));
  elRetirees.replaceChildren(...retirees.map((d) => creerLigneChoix(d, [
    creerBoutonChoix(d, 'ajouter', '+ Ajouter', 'Ajouter', true),
  ])));

  elAucuneRetiree.hidden = retirees.length > 0;
  if (retirees.length) elToutAjouter.removeAttribute('aria-disabled');
  else elToutAjouter.setAttribute('aria-disabled', 'true');
}

/* Applique une nouvelle liste : mémoire, affichage, annonce vocale.
   idFocus : élément qui reçoit le focus, car les boutons sont recréés. */
function changerDevises(nouvelleListe, message, idFocus) {
  if (!nouvelleListe.includes(saisie.code)) {
    // La devise de saisie est retirée : on repart du montant équivalent
    // affiché sur la première devise restante.
    const code = nouvelleListe[0];
    const champ = champDe(code);
    const texte = champ ? nettoyerSaisie(champ.value) : '';
    saisie = { code, texte: texte || '1' };
    enregistrerSaisie();
  }
  affichees = nouvelleListe;
  ecrireStockage(CLE_DEVISES, affichees);

  construireListe();
  marquerLigneActive(saisie.code);
  recalculer();
  construireChoix();

  const cible = document.getElementById(idFocus);
  if (cible) cible.focus();
  annoncer(message);
}

function deplacer(devise, pas) {
  const i = affichees.indexOf(devise.code);
  const j = i + pas;
  if (j < 0 || j >= affichees.length) {
    annoncer(`${devise.nom} est déjà en ${pas < 0 ? 'première' : 'dernière'} position.`);
    return;
  }
  const liste = [...affichees];
  [liste[i], liste[j]] = [liste[j], liste[i]];
  changerDevises(liste, `${devise.nom} : position ${j + 1} sur ${liste.length}.`,
    (pas < 0 ? 'monter-' : 'descendre-') + devise.code);
}

const ACTIONS = {
  monter: (devise) => deplacer(devise, -1),
  descendre: (devise) => deplacer(devise, 1),
  retirer: (devise) => {
    if (affichees.length <= MINIMUM_DEVISES) {
      annoncer(`Gardez au moins ${MINIMUM_DEVISES} devises. Ajoutez-en une autre avant de retirer celle-ci.`);
      return;
    }
    const i = affichees.indexOf(devise.code);
    const liste = affichees.filter((code) => code !== devise.code);
    const voisine = liste[Math.min(i, liste.length - 1)];
    changerDevises(liste, `${devise.nom} : retiré de la liste. ${liste.length} devises affichées.`,
      'retirer-' + voisine);
  },
  ajouter: (devise) => {
    const retirees = DEVISES.filter((d) => !affichees.includes(d.code));
    const i = retirees.indexOf(devise);
    const voisine = retirees[i + 1] || retirees[i - 1];
    const liste = [...affichees, devise.code];
    changerDevises(liste, `${devise.nom} : ajouté à la fin de la liste. ${liste.length} devises affichées.`,
      voisine ? 'ajouter-' + voisine.code : 'titre-affichees');
  },
};

/* Ajoute à la fin toutes les devises retirées, sans changer l'ordre choisi. */
function toutAjouter() {
  const manquantes = DEVISES.map((d) => d.code).filter((code) => !affichees.includes(code));
  if (!manquantes.length) {
    annoncer('Toutes les devises sont déjà affichées.');
    return;
  }
  changerDevises([...affichees, ...manquantes], 'Toutes les devises sont affichées.', 'bouton-tout-ajouter');
}

/* =========================================================================
   Annonces pour le lecteur d'écran (TalkBack)
   ========================================================================= */

let minuterieAnnonce = null;

function annoncer(message) {
  clearTimeout(minuterieAnnonce);
  // Vider puis remplir force la relecture d'un message identique.
  elAnnonce.textContent = '';
  setTimeout(() => { elAnnonce.textContent = message; }, 100);
}

/* Annonce différée : n'interrompt pas la frappe, parle après une pause. */
function annoncerPlusTard(message) {
  clearTimeout(minuterieAnnonce);
  minuterieAnnonce = setTimeout(() => annoncer(message), 1500);
}

/* =========================================================================
   Récupération des taux sur Internet
   ========================================================================= */

/* fetch avec délai maximum. */
async function telechargerJson(url) {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), DELAI_RESEAU);
  try {
    const reponse = await fetch(url, { cache: 'no-store', signal: controleur.signal });
    if (!reponse.ok) throw new Error('HTTP ' + reponse.status);
    return await reponse.json();
  } finally {
    clearTimeout(minuterie);
  }
}

/* Vérifie que toutes les devises demandées ont un taux valide. */
function verifierTaux(resultat, codes) {
  for (const code of codes) {
    if (!estTauxValide(resultat[code])) throw new Error('Taux manquant : ' + code);
  }
  return resultat;
}

/* Source principale : CoinGecko, taux du marché, en un seul appel.
   L'API donne le prix des cryptos dans chaque monnaie. Le prix du bitcoin en
   dollars divisé par son prix en euros donne le taux euro -> dollar. */
async function recupererMarche() {
  const ids = CRYPTOS.map((c) => c.idCoinGecko).join(',');
  const monnaies = ['EUR', ...CODES_CLASSIQUES].join(',').toLowerCase();
  const d = await telechargerJson('https://api.coingecko.com/api/v3/simple/price?ids=' + ids +
    '&vs_currencies=' + monnaies + '&include_last_updated_at=true&precision=full');

  const btc = d.bitcoin || {};
  const classiques = {};
  for (const code of CODES_CLASSIQUES) classiques[code] = btc[code.toLowerCase()] / btc.eur;
  verifierTaux(classiques, CODES_CLASSIQUES);

  const cryptos = {};
  for (const c of CRYPTOS) cryptos[c.code] = 1 / (d[c.idCoinGecko] || {}).eur;
  verifierTaux(cryptos, CRYPTOS.map((c) => c.code));

  const dateDe = (ids) => dateValide(Math.min(...ids.map((id) => d[id].last_updated_at)) * 1000);
  return {
    classiques: { taux: classiques, source: 'CoinGecko', date: dateDe(['bitcoin']) },
    cryptos: { taux: cryptos, source: 'CoinGecko', date: dateDe(CRYPTOS.map((c) => c.idCoinGecko)) },
  };
}

function dateValide(ms) {
  if (!Number.isFinite(ms) || ms <= 0) throw new Error('Date des taux absente');
  return ms;
}

/* Secours des monnaies : BCE via Frankfurter (taux officiel, un par jour
   ouvré), puis open.er-api.com (un par jour). */
async function secoursClassiques() {
  return essayerDansLOrdre([
    async () => {
      const d = await telechargerJson('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=' + CODES_CLASSIQUES.join(','));
      return {
        taux: choisirTaux(d.rates),
        source: 'BCE',
        // La BCE ne donne que le jour ; publication vers 16 h (heure de Paris).
        date: dateValide(Date.parse(d.date + 'T15:00:00Z')),
        jourSeul: true,
      };
    },
    async () => {
      const d = await telechargerJson('https://open.er-api.com/v6/latest/EUR');
      return {
        taux: choisirTaux(d.rates),
        source: 'open.er-api.com',
        date: dateValide(d.time_last_update_unix * 1000),
      };
    },
  ]);
}

/* Ne garde que les monnaies de l'appli (jamais le XOF : parité fixe). */
function choisirTaux(rates) {
  const resultat = {};
  for (const code of CODES_CLASSIQUES) resultat[code] = (rates || {})[code];
  return verifierTaux(resultat, CODES_CLASSIQUES);
}

/* Secours des cryptos : CoinPaprika (un appel par crypto). */
async function secoursCryptos() {
  const reponses = await Promise.all(CRYPTOS.map((c) =>
    telechargerJson('https://api.coinpaprika.com/v1/tickers/' + c.idCoinPaprika + '?quotes=EUR')));
  const resultat = {};
  CRYPTOS.forEach((c, i) => { resultat[c.code] = 1 / reponses[i].quotes.EUR.price; });
  return {
    taux: verifierTaux(resultat, CRYPTOS.map((c) => c.code)),
    source: 'CoinPaprika',
    date: dateValide(Math.min(...reponses.map((r) => Date.parse(r.last_updated)))),
  };
}

/* Essaie chaque source l'une après l'autre ; échoue si toutes échouent. */
async function essayerDansLOrdre(sources) {
  let derniereErreur = null;
  for (const source of sources) {
    try {
      return await source();
    } catch (e) {
      derniereErreur = e;
    }
  }
  throw derniereErreur || new Error('Aucune source disponible');
}

function appliquerTaux(groupe, donnees) {
  Object.assign(taux, donnees.taux);
  horodatage[groupe] = donnees.date;
  origine[groupe] = { source: donnees.source, jourSeul: !!donnees.jourSeul };
}

/* Un taux de secours plus ancien que le taux déjà connu n'est pas utilisé :
   le taux du marché d'il y a une heure vaut mieux que le taux BCE de la veille. */
function appliquerSecours(groupe, resultat) {
  if (resultat.status !== 'fulfilled') return false;
  if (horodatage[groupe] && resultat.value.date < horodatage[groupe]) return false;
  appliquerTaux(groupe, resultat.value);
  return true;
}

/* Actualise tous les taux. En cas d'échec, on garde les derniers taux connus. */
async function actualiserTaux() {
  if (actualisationEnCours) return;
  actualisationEnCours = true;
  derniereTentative = Date.now();
  elBouton.setAttribute('aria-disabled', 'true');
  elTexteBouton.textContent = 'Actualisation…';
  afficherEtat('Actualisation des taux en cours…', false);

  const echecs = { classiques: false, cryptos: false };
  try {
    const marche = await recupererMarche();
    appliquerTaux('classiques', marche.classiques);
    appliquerTaux('cryptos', marche.cryptos);
  } catch (e) {
    const [classiques, cryptos] = await Promise.allSettled([secoursClassiques(), secoursCryptos()]);
    echecs.classiques = !appliquerSecours('classiques', classiques);
    echecs.cryptos = !appliquerSecours('cryptos', cryptos);
  }

  taux.EUR = 1;
  taux.XOF = XOF_PAR_EUR;
  enregistrerTaux();
  recalculer();
  afficherDerniereMaj();
  afficherBilan(echecs);

  elBouton.removeAttribute('aria-disabled');
  elTexteBouton.textContent = 'Actualiser';
  actualisationEnCours = false;
}

/* =========================================================================
   Affichage de l'état et de la date de mise à jour
   ========================================================================= */

function afficherEtat(message, visible = true) {
  if (!message) {
    elEtat.hidden = true;
    elEtat.textContent = '';
    return;
  }
  elEtat.textContent = message;
  elEtat.hidden = !visible;
}

/* Groupe dont les taux sont les plus anciens (null si aucun taux connu). */
function groupeLePlusAncien() {
  const groupes = ['classiques', 'cryptos'].filter((g) => horodatage[g]);
  if (!groupes.length) return null;
  return groupes.reduce((a, b) => (horodatage[b] < horodatage[a] ? b : a));
}

/* « du 19/12 à 14:05 », ou « du 18/12 » si la source ne donne que le jour. */
function dateDesTaux(groupe) {
  const ms = horodatage[groupe];
  if (ms === DATE_INCONNUE) return '(date inconnue)';
  const texte = formaterDateCourte(ms);
  return 'du ' + (origine[groupe] && origine[groupe].jourSeul ? texte.split(' ')[0] : texte);
}

/* Date affichée : celle des taux les plus anciens (affichage honnête). */
function afficherDerniereMaj() {
  const groupe = groupeLePlusAncien();
  let texte = 'jamais';
  if (groupe && horodatage[groupe] === DATE_INCONNUE) {
    texte = 'date inconnue';
  } else if (groupe) {
    texte = formaterDateHeure(horodatage[groupe]);
    if (origine[groupe] && origine[groupe].jourSeul) texte = texte.split(' ')[1];
  }
  elDerniereMaj.textContent = 'Dernière mise à jour : ' + texte;

  const nom = (g) => (origine[g] ? origine[g].source : 'inconnue');
  elSources.textContent = `Source des monnaies : ${nom('classiques')}. Source des cryptos : ${nom('cryptos')}.`;
}

/* Message clair après une actualisation. */
function afficherBilan(echecs) {
  const messages = [];
  const groupe = groupeLePlusAncien();

  if (echecs.classiques && echecs.cryptos) {
    messages.push(groupe
      ? `⚠ Taux hors ligne ${dateDesTaux(groupe)}.`
      : '⚠ Aucun taux disponible. Connectez-vous à Internet puis touchez « Actualiser ». Seule la conversion euro ↔ franc CFA fonctionne.');
  } else {
    if (echecs.classiques) {
      messages.push(horodatage.classiques
        ? `⚠ Taux des monnaies hors ligne ${dateDesTaux('classiques')}.`
        : '⚠ Taux des monnaies indisponibles. Vérifiez votre connexion.');
    } else if (origine.classiques.source !== 'CoinGecko') {
      messages.push(`⚠ Taux du marché indisponible. Monnaies au taux ${origine.classiques.source} ${dateDesTaux('classiques')}.`);
    }
    if (echecs.cryptos) {
      messages.push(horodatage.cryptos
        ? `⚠ Taux des cryptomonnaies hors ligne ${dateDesTaux('cryptos')}.`
        : '⚠ Taux des cryptomonnaies indisponibles. Vérifiez votre connexion.');
    }
  }

  afficherEtat(messages.join(' '));
  if (!messages.length) annoncer('Taux actualisés.');
}

/* =========================================================================
   Démarrage
   ========================================================================= */

function demarrer() {
  chargerDonneesEnregistrees();
  construireListe();
  marquerLigneActive(saisie.code);
  recalculer();
  construireChoix();
  afficherDerniereMaj();

  ONGLETS.forEach((nom, i) => {
    const onglet = document.getElementById('onglet-' + nom);
    onglet.addEventListener('click', () => ouvrirOnglet(nom));
    onglet.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const autre = ONGLETS[1 - i];
      ouvrirOnglet(autre);
      document.getElementById('onglet-' + autre).focus();
    });
  });
  elToutAjouter.addEventListener('click', toutAjouter);

  elBouton.addEventListener('click', () => {
    if (elBouton.getAttribute('aria-disabled') !== 'true') actualiserTaux();
  });

  // Actualisation au lancement, puis toutes les 5 minutes.
  actualiserTaux();
  setInterval(actualiserTaux, INTERVALLE_ACTUALISATION);

  // Au retour dans l'appli (téléphone déverrouillé, appli rouverte…),
  // on actualise si les taux ont plus de 5 minutes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' &&
        Date.now() - derniereTentative >= INTERVALLE_ACTUALISATION) {
      actualiserTaux();
    }
  });

  // Retour du réseau : on actualise tout de suite.
  window.addEventListener('online', actualiserTaux);

  // Service worker : permet d'ouvrir l'appli sans connexion.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {
        /* Sans service worker, l'appli fonctionne quand même en ligne. */
      });
    });
  }
}

demarrer();
