// Shader d'usure « foreuse en service sous terre » (Cubex MRI 5200), injecté par materials.js quand la
// finition porte un réglage usure (voir usure.js, qui prépare les maillages et les matériaux).
//
// Données par sommet (attribut aUsure, entiers 16 bits normalisés) :
//   xyz = distance (÷ 2 m) aux arêtes VIVES CONVEXES du triangle (méthode barycentrique : la valeur
//         interpolée est exactement la distance du fragment à chaque arête qui en est une),
//   w   = hauteur au-dessus du sol au repos (÷ 8 m).
// Réglages (uniform uUsure) : x = type (0 peinture, 1 acier nu, 2 caoutchouc ; + 4 : machine neuve, voir plus bas), y = graisse (0 à 1),
//   z = frottement (chenilles : arêtes polies au lieu d'écaillées), w = ton (assombrit les dépôts, jeu).
// Couches, de la peinture vers le dessus : peinture délavée (farineuse, plus sur les dessus), rayures,
// éclats aux arêtes (apprêt, acier nu ou rouille selon l'âge), taches de rouille, coulées de crasse,
// graisse et huile (pièces mobiles), boue grise séchée (épaisse en bas, éclaboussures plus haut,
// dépôts sur les dessus), poussière de roc. Tout est en couleurs linéaires.
// Machine neuve (type + 4, simulateur DU : « neuve et un peu sale », François, 2026-12-04) : peinture intacte et
// lustrée (ni délavage, ni rayures, ni éclats, ni rouille), acier nu propre ; il ne reste qu'un peu de crasse, de
// graisse aux pièces mobiles, de boue dans le bas et de poussière de roc. Même programme : simple réglage d'uniforme.
// Saleté lavable (USURE_SALETE, posée par le jeu Cubex sur ses matériaux usés ; jamais par la fiche pièce) : un volume
// attaché à la machine (texture 3D lue à la position du fragment dans le repère de la machine) dit ce qui reste du fond
// de crasse, de boue et de poussière (lavé au jet d'eau), ce que le forage a projeté de cuttings frais, et ce qui est
// mouillé.

import * as THREE from 'three';

// Occlusion ambiante cuite dans Unreal (jeu : js/ao_cubex.js). Attribut aAO absent = aucune occlusion.
// uAOReg : x = part sur la lumière indirecte, y = part sur la lumière directe, z = 1 actif / 0 coupé.
export const AO_UNIFORMS = {
  uAOTex: { value: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) },
  uAOReg: { value: new THREE.Vector3(1, 0.45, 0) },
};
AO_UNIFORMS.uAOTex.value.needsUpdate = true;

// Saleté lavable (jeu : js/salete.js). uSalete : texture 3D RGBA, r = fond qui reste (1 : jamais lavé), g = dépôt
// frais de cuttings, b = mouillé ; hors de la boîte, le bord du volume (jamais modifié) vaut r = 1, g = b = 0.
// uSalMonde : monde → repère de la machine (le volume la suit quand on la déplace) ; dans ce repère, uSalMin = coin
// de la boîte (m), uSalInv = 1 / taille, uSalTrou.xyz = collet du trou en cours de forage ; uSalTrou.w = part
// d'orientation (1 : les faces tournées vers le collet ou vers le haut reçoivent plus de cuttings).
export const SALETE_UNIFORMS = {
  uSalete: { value: null },
  uSalMonde: { value: new THREE.Matrix4() },
  uSalMin: { value: new THREE.Vector3() },
  uSalInv: { value: new THREE.Vector3(1, 1, 1) },
  uSalTrou: { value: new THREE.Vector4(0, 0, 0, 0) },
  uSalTemps: { value: 0 },   // (jeu v50) secondes : fait descendre les filets d'eau et les gouttes sur les surfaces ruisselantes
  uSalJet: { value: new THREE.Vector4(0, -99, 0, 0) },  // (jeu v50) Vector4 : point frappé par le jet, repère de la machine ; w : force (0 = pas de jet)
};

export const USURE_VERT_PARS = /* glsl */`
attribute vec4 aUsure;
attribute vec3 aAO;
varying vec3 vAO;
varying vec4 vUsure;
varying vec3 vUsN;
#ifdef USURE_SALETE
uniform mat4 uSalMonde;
varying vec3 vSalP;
#endif`;

export const USURE_VERT = /* glsl */`
vUsure = aUsure;
vAO = aAO;
vUsN = mat3( modelMatrix ) * objectNormal;
#ifdef USE_INSTANCING
  vUsN = mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal;
#endif
#ifdef USURE_SALETE
  vec4 salW = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    salW = instanceMatrix * salW;
  #endif
  vSalP = ( uSalMonde * ( modelMatrix * salW ) ).xyz;
#endif`;

export const USURE_FRAG_PARS = /* glsl */`
varying vec4 vUsure;
varying vec3 vAO;
uniform sampler2D uAOTex;
uniform vec3 uAOReg;
varying vec3 vUsN;
uniform vec4 uUsure;
#ifdef USURE_SALETE
uniform highp sampler3D uSalete;
uniform mat4 uSalMonde;
uniform vec3 uSalMin;
uniform vec3 uSalInv;
uniform vec4 uSalTrou;
uniform float uSalTemps;
uniform vec4 uSalJet;
varying vec3 vSalP;
// Filet d'eau qui descend une face verticale en serpentant. c : (travers, hauteur) en mètres ; flux 0..1 : plus il y a
// d'eau, plus il y a de filets. Renvoie (filet au profil bombé, goutte qui glisse le long du filet avec sa traîne).
vec2 salRuis( vec2 c, float t, float flux ) {
  float col = c.x * 24.0, id = floor( col ), h = fract( sin( id * 91.7 ) * 43758.5453 ), h2 = fract( h * 57.31 );
  float actif = smoothstep( 0.0, 0.1, 0.12 + 0.75 * flux - ( 1.0 - h2 ) );
  float x = abs( col - id - 0.5 - 0.28 * ( sin( c.y * 7.0 + h * 40.0 ) * 0.6 + sin( c.y * 19.0 + h * 17.0 ) * 0.4 ) );
  float larg = ( 0.06 + 0.06 * h ) * ( 0.55 + 0.45 * flux );      // demi-largeur : 2,5 à 5 mm à plein débit
  float filet = sqrt( clamp( 1.0 - x * x / ( larg * larg ), 0.0, 1.0 ) ) * actif;
  float g = fract( ( c.y + t * ( 0.3 + 0.45 * h ) ) * ( 1.6 + 2.4 * h2 ) + h * 7.0 );
  float tete = smoothstep( 0.94, 0.975, g ) * ( 1.0 - smoothstep( 0.975, 1.0, g ) ), traine = 0.35 * smoothstep( 0.6, 0.975, g ) * ( 1.0 - step( 0.975, g ) );
  float lp = larg * ( 1.0 + 1.3 * tete );
  float perle = max( tete, traine ) * sqrt( clamp( 1.0 - x * x / ( lp * lp ), 0.0, 1.0 ) ) * actif;
  return vec2( filet, perle );
}
// Gouttes restées accrochées à une surface mouillée : calottes de 1,5 à 6 mm, semées sur deux grilles croisées (pas
// d'alignement visible). c en mètres.
float salPerle1( vec2 g, float seuil, float rmin, float rvar ) {
  vec2 id = floor( g ), f = g - id;
  float h = fract( sin( dot( id, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ), h2 = fract( h * 91.3 ), h3 = fract( h * 37.7 );
  float r = rmin + rvar * h2, d = length( ( f - 0.3 - 0.4 * vec2( h3, fract( h * 13.9 ) ) ) * vec2( 1.0, 0.82 ) );
  return step( seuil, h ) * sqrt( clamp( 1.0 - d * d / ( r * r ), 0.0, 1.0 ) ) * ( 0.55 + 0.45 * h2 );
}
float salPerles( vec2 c ) {
  return max( salPerle1( c * 73.0, 0.6, 0.1, 0.13 ), salPerle1( mat2( 0.8, 0.6, -0.6, 0.8 ) * c * 131.0 + 7.3, 0.52, 0.1, 0.13 ) );
}
#endif
// Échantillons triplanaires du bruit partagé : b = taches larges, a = grain fin.
float usB( vec3 p, vec3 w, float f, float o ) {
  return dot( w, vec3( texture2D( uSurfTex, p.zy * f + o ).b, texture2D( uSurfTex, p.xz * f + o * 1.7 ).b, texture2D( uSurfTex, p.xy * f + o * 2.3 ).b ) );
}
#ifdef USURE_LEGERE
// Variante allégée (USURE_LEGERE, posée par le simulateur DU sur tablette et téléphone ; jamais par la fiche pièce) :
// grain fin et rayures lus sur le seul plan de l'axe dominant (1 lecture au lieu de 3) ; les taches larges (usB)
// restent triplanaires, sans couture visible.
vec2 usPlan( vec3 p, vec3 w, float f, float o ) {
  return w.x >= w.y && w.x >= w.z ? p.zy * f + o : ( w.y >= w.z ? p.xz * f + o * 1.7 : p.xy * f + o * 2.3 );
}
float usA( vec3 p, vec3 w, float f, float o ) {
  return texture2D( uSurfTex, usPlan( p, w, f, o ) ).a;
}
float usRay( vec3 p, vec3 w ) {
  vec2 c = w.x >= w.y && w.x >= w.z ? vec2( p.z * 1.3, p.y * 55.0 ) + 0.19
    : ( w.y >= w.z ? vec2( p.x * 1.3 + p.z * 0.4, p.z * 55.0 - p.x * 9.0 ) + 0.61 : vec2( p.x * 1.3, p.y * 55.0 ) + 0.83 );
  return texture2D( uSurfTex, c ).a;
}
#else
float usA( vec3 p, vec3 w, float f, float o ) {
  return dot( w, vec3( texture2D( uSurfTex, p.zy * f + o ).a, texture2D( uSurfTex, p.xz * f + o * 1.7 ).a, texture2D( uSurfTex, p.xy * f + o * 2.3 ).a ) );
}
// Rayures : grain étiré (traits fins, surtout horizontaux).
float usRay( vec3 p, vec3 w ) {
  float x = texture2D( uSurfTex, vec2( p.z * 1.3, p.y * 55.0 ) + 0.19 ).a;
  float y = texture2D( uSurfTex, vec2( p.x * 1.3 + p.z * 0.4, p.z * 55.0 - p.x * 9.0 ) + 0.61 ).a;
  float z = texture2D( uSurfTex, vec2( p.x * 1.3, p.y * 55.0 ) + 0.83 ).a;
  return dot( w, vec3( x, y, z ) );
}
#endif`;

// Après le relief de surface (SURF_FRAG) : sP, sN, sW, sGrain, sDelta, diffuseColor, roughnessFactor.
export const USURE_FRAG = /* glsl */`
float usNeuf = step( 3.5, uUsure.x );
float usV = 1.0 - usNeuf;                 // 1 : machine en service (usure complète), 0 : machine neuve
float usType = uUsure.x - 4.0 * usNeuf;
float usPeint = 1.0 - step( 0.5, usType );
float usNu = step( 0.5, usType ) * ( 1.0 - step( 1.5, usType ) );
float usCaou = step( 1.5, usType );
float usTon = uUsure.w;
float usFace = gl_FrontFacing ? 1.0 : 0.0;
float dBord = min( min( vUsure.x, vUsure.y ), vUsure.z ) * 2.0;   // m, jusqu'à l'arête convexe la plus proche
// Maillage sans attribut (valeur par défaut 0, 0, 0, 1 : ex. boyaux recréés par une simulation) : pas d'arête.
if ( max( max( vUsure.x, vUsure.y ), vUsure.z ) <= 0.0 ) dBord = 2.0;
float haut = vUsure.w * 8.0;                                     // m au-dessus du sol (au repos)
vec3 nW = normalize( vUsN );
float dessus = clamp( nW.y, 0.0, 1.0 );
float dessous = clamp( - nW.y, 0.0, 1.0 );
float vert = 1.0 - abs( nW.y );
float nL = usB( sP, sW, 0.45, 0.11 );    // grandes plaques (≈ 1 m)
float nM = usB( sP, sW, 2.3, 0.37 );     // taches moyennes (≈ 10 cm)
float nC = usB( sP, sW, 9.0, 0.71 );     // petits éclats (≈ 2 cm)
float nF = usA( sP, sW, 23.0, 0.53 );    // grain fin
float nT = usA( sP, sW, 61.0, 0.29 );    // grain très fin (bords déchiquetés)
float usLum = 1.0;
float usRug = roughnessFactor;
float usMet = -1.0;      // < 0 : métal inchangé
float usCC = 1.0;        // part du vernis qui reste
float usBosse = 0.0;     // relief ajouté (croûtes)
// Saleté lavable : part du fond (crasse, boue, poussière) qui reste, au bord déchiqueté ; 1 partout sans le volume.
float salFond = 1.0;
#ifdef USURE_SALETE
vec4 sal = texture( uSalete, ( vSalP - uSalMin ) * uSalInv );
salFond = smoothstep( 0.0, 1.0, ( sal.r - ( nM * 0.5 + nC * 0.2 + nT * 0.3 ) * 0.6 ) / 0.4 );
salFond = max( salFond, 0.85 * uUsure.z );   // chenilles et train de roulement : ils vivent dans la boue, le jet ne fait que les mouiller
#endif

// 1. Peinture délavée et farineuse : désaturée vers un brun-gris sombre (le rouge reste foncé, pas rose).
if ( usPeint > 0.5 && usNeuf > 0.5 ) {
  // Peinture neuve : couleur franche, lustre presque intact (la poussière et la boue le ternissent plus bas).
  usRug = mix( usRug, 0.42, 0.25 );
  usCC = 0.85;
}
if ( usPeint > 0.5 && usNeuf < 0.5 ) {
  float fade = clamp( 0.45 + 0.35 * ( nL - 0.5 ) * 2.0 + 0.25 * dessus, 0.0, 1.0 );
  float lum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 terne = mix( diffuseColor.rgb, vec3( lum ) * vec3( 1.05, 0.95, 0.85 ) + diffuseColor.rgb * 0.35, 0.32 * fade );
  diffuseColor.rgb = terne * mix( 1.0, 0.82, fade * ( 0.5 + 0.5 * nM ) );
  usRug = mix( usRug, 0.62, 0.55 + 0.35 * fade );
  usCC = 0.35 * ( 1.0 - fade * 0.7 );
}
if ( usNu > 0.5 ) {
  // Acier nu : terni, oxydé par plaques, sauf où ça frotte (plus bas).
  diffuseColor.rgb *= mix( mix( 0.55, 0.85, nM ), mix( 0.9, 1.0, nM ), usNeuf ) * mix( vec3( 1.0 ), vec3( 1.0, 0.93, 0.85 ), nL * usV );
  usRug = mix( usRug, 0.55, 0.6 * usV );
}
if ( usCaou > 0.5 ) {
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.03, 0.03, 0.029 ), 0.35 );
  usRug = max( usRug, 0.85 );
  usCC = 0.0;
}

// 2. Rayures (outils, roc) : traits clairs d'apprêt ou d'acier sur la peinture, polis sur l'acier nu.
float ray = smoothstep( 0.8, 0.86, usRay( sP, sW ) ) * smoothstep( 0.35, 0.6, nL ) * ( 1.0 - usCaou ) * usFace * usV;
diffuseColor.rgb = mix( diffuseColor.rgb, usPeint > 0.5 ? vec3( 0.2, 0.19, 0.18 ) : diffuseColor.rgb * 1.6, ray * 0.7 );
usRug = mix( usRug, 0.35, ray * usNu );

// 3. Éclats aux arêtes convexes (+ quelques-uns en plein panneau) : bord d'apprêt, acier nu, rouille si vieux.
float eBord = 1.0 - smoothstep( 0.0, 0.005 + 0.014 * nM, dBord );
float chF = eBord * 0.95 + ( nC - 0.5 ) * 0.7 + ( nT - 0.5 ) * 0.35;
float chPan = smoothstep( 0.9, 0.93, nC * 0.6 + nM * 0.35 + nT * 0.35 - 0.05 ) * 0.9;
float eclat = max( smoothstep( 0.5, 0.54, chF ), chPan ) * usFace * ( 1.0 - usCaou ) * usV;
float anneau = ( max( smoothstep( 0.46, 0.5, chF ), smoothstep( 0.87, 0.9, nC * 0.6 + nM * 0.35 + nT * 0.35 - 0.05 ) ) * usFace * ( 1.0 - usCaou ) ) * usV - eclat;
float frot = uUsure.z;
float vieux = smoothstep( 0.45, 0.65, nM * 0.6 + nL * 0.6 - 0.1 ) * ( 1.0 - frot );
vec3 acierNu = vec3( 0.2, 0.193, 0.183 ) * ( 0.85 + 0.3 * nT );
vec3 rouille = mix( vec3( 0.075, 0.026, 0.01 ), vec3( 0.17, 0.065, 0.022 ), nF );
if ( usPeint > 0.5 ) {
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.072, 0.068 ), clamp( anneau, 0.0, 1.0 ) * 0.75 );   // apprêt gris
  vec3 fond = mix( mix( acierNu, vec3( 0.5, 0.49, 0.47 ), frot ), rouille, vieux );
  diffuseColor.rgb = mix( diffuseColor.rgb, fond, eclat );
  usRug = mix( usRug, mix( mix( 0.42, 0.22, frot ), 0.9, vieux ), eclat );
  usMet = mix( 0.0, mix( 0.8, 0.0, vieux ), eclat );
  usCC *= 1.0 - max( eclat, anneau );
}
if ( usNu > 0.5 ) {
  // Arêtes de l'acier nu : polies et claires là où ça frotte, sinon rouille légère dans les creux.
  float poli = ( 1.0 - smoothstep( 0.0, 0.006 + 0.012 * nM, dBord ) ) * usFace * usV;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.55, 0.54, 0.52 ), poli * 0.8 );
  usRug = mix( usRug, 0.2, poli );
}

// 4. Rouille légère : petites taches et coulées sous les arêtes (peinture et acier nu).
float tache = smoothstep( 0.9, 0.95, nC * 0.6 + nM * 0.55 - 0.05 + ( nT - 0.5 ) * 0.2 ) * ( 1.0 - usCaou ) * usFace * usV;
float coulee = smoothstep( 0.72, 0.8, texture2D( uSurfTex, vec2( ( sP.x + sP.z ) * 6.0, sP.y * 0.35 ) + 0.47 ).b ) * vert
  * smoothstep( 0.55, 0.75, nL ) * ( 1.0 - usCaou ) * 0.55 * usV;
diffuseColor.rgb = mix( diffuseColor.rgb, rouille, max( tache, coulee * 0.6 ) );
usRug = mix( usRug, 0.88, tache );
if ( usMet >= 0.0 ) usMet *= 1.0 - tache;

// 5. Crasse : coulées sombres verticales, voile brunâtre dans le bas des faces.
float crasse = smoothstep( 0.45, 0.85, texture2D( uSurfTex, vec2( ( sP.x - sP.z ) * 3.0, sP.y * 0.25 ) + 0.13 ).b ) * vert;
// (neuve : un voile léger seulement)
float kCr = mix( 1.0, 0.35, usNeuf );
float kLav = mix( 0.25, 1.0, salFond );   // lavé : il ne reste qu'un quart de la crasse
diffuseColor.rgb *= ( 1.0 - kCr * ( 0.3 * crasse * ( 0.5 + 0.5 * nM ) * kLav + 0.25 * dessous ) ) * mix( 1.0, mix( mix( 0.78, 0.93, usNeuf ), 1.0, nL ) * mix( mix( 0.88, 0.96, usNeuf ), 1.0, nF ), kLav );

// 6. Graisse et huile près des pièces mobiles : taches sombres brillantes, coulées vers le bas, poussière collée.
float gr = uUsure.y * mix( 1.0, 0.55, usNeuf );   // neuve : un peu de graisse aux pièces mobiles
float graisse = smoothstep( 0.72, 0.77, nC * 0.45 + nM * 0.35 + nL * 0.25 + ( nT - 0.5 ) * 0.25 + 0.3 * eBord - 0.2 + 0.25 * gr + 0.15 * dessous ) * gr * usFace;
float goutte = smoothstep( 0.7, 0.78, texture2D( uSurfTex, vec2( ( sP.x + sP.z ) * 9.0, sP.y * 0.6 ) + 0.91 ).b ) * vert * gr * smoothstep( 0.4, 0.6, nL );
float huile = clamp( graisse + goutte * 0.8, 0.0, 1.0 );
vec3 gCol = mix( vec3( 0.014, 0.011, 0.008 ), vec3( 0.05, 0.045, 0.038 ) * usTon, smoothstep( 0.5, 0.8, nT ) * 0.6 );
diffuseColor.rgb = mix( diffuseColor.rgb, gCol, huile * 0.85 );
usRug = mix( usRug, 0.2 + 0.25 * nT, huile );
usCC *= 1.0 - huile;
if ( usMet >= 0.0 ) usMet *= 1.0 - huile;

// 7. Boue grise séchée : épaisse en bas (chenilles, bas du châssis), éclaboussures jusqu'à ≈ 1,2 m, dépôts sur les dessus.
// (neuve : un peu de boue dans le bas seulement, quelques éclaboussures, à peine de dépôts sur les dessus)
float hB = mix( 1.0, 0.5, usNeuf );
float bas = 1.0 - smoothstep( ( 0.05 + 0.2 * nL ) * hB, ( 0.45 + 0.35 * nL ) * hB, haut );
float ecla = smoothstep( 0.7 + 0.06 * usNeuf, 0.76 + 0.06 * usNeuf, nT * 0.6 + nF * 0.3 + nM * 0.2 + 0.35 * bas ) * ( 1.0 - smoothstep( 0.4 * hB, 1.3 * hB, haut ) ) * ( 0.4 + 0.6 * vert );
float depot = smoothstep( 0.6, 0.9, dessus ) * smoothstep( 0.45, 0.7, nL * 0.7 + nM * 0.5 - 0.05 + 0.2 * bas ) * mix( 0.7, 0.2, usNeuf );
float boue = clamp( max( max( mix( 0.92, 0.75, usNeuf ) * smoothstep( 0.3, 0.6, bas + ( nM - 0.5 ) * 0.5 + ( nT - 0.5 ) * 0.3 ), ecla * 0.85 ), depot ), 0.0, 1.0 ) * usFace;
boue *= ( 1.0 - 0.6 * huile ) * salFond;
float fissure = smoothstep( 0.62, 0.7, nT ) * smoothstep( 0.5, 0.9, boue );
float mouille = ( 1.0 - smoothstep( 0.0, 0.08, haut ) );
vec3 bCol = vec3( 0.105, 0.103, 0.099 ) * ( 0.82 + 0.3 * nF ) * mix( 1.0, 0.6, mouille ) * mix( 1.0, 0.72, fissure );
bCol *= mix( 1.0, 0.85, smoothstep( 0.4, 0.8, nL ) );   // boue plus brunâtre par plaques
bCol *= usTon;
diffuseColor.rgb = mix( diffuseColor.rgb, bCol, boue );
usRug = mix( usRug, mix( 0.96, 0.7, mouille ), boue );
usCC *= 1.0 - boue;
if ( usMet >= 0.0 ) usMet *= 1.0 - boue; else if ( boue > 0.01 ) usMet = metalness * ( 1.0 - boue );
usBosse = boue * ( 0.6 + 0.8 * nF );

// 8. Poussière de roc : voile léger partout, plus épais sur les dessus (pas de voile rose sur le rouge).
float pous = clamp( mix( 0.04, 0.02, usNeuf ) + mix( 0.3, 0.14, usNeuf ) * dessus * smoothstep( 0.35, 0.7, nL + ( nT - 0.5 ) * 0.3 ), 0.0, 1.0 ) * ( 1.0 - huile ) * usFace * salFond;
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.128, 0.124 ) * usTon, pous );
usRug = mix( usRug, 0.9, pous );
usCC *= 1.0 - pous;

#ifdef USURE_SALETE
// 9. Cuttings frais (forage) : boue grise et gravier fin soufflés du collet. Des éclaboussures éparses d'abord, qui
// grossissent, se rejoignent et finissent en croûte ; des grains isolés et un voile de fines entre elles. Plus épais sur
// les faces tournées vers le collet et sur les dessus (ce qui retombe). Le bruit des taches est lu dans le repère de la
// machine, étiré vers le bas (coulures sur les faces verticales), et mêlé à deux bruits de la pièce : aucun motif ne
// se répète.
vec3 salN = normalize( mat3( uSalMonde ) * nW );
float salExpo = mix( 1.0, clamp( 0.3 + 0.7 * max( dot( salN, normalize( uSalTrou.xyz - vSalP ) ), 0.0 ) + 0.45 * dessus, 0.0, 1.0 ), uSalTrou.w );
float salQ = sal.g * salExpo;
vec3 salWw = pow( abs( salN ), vec3( 4.0 ) );
salWw /= salWw.x + salWw.y + salWw.z + 1e-5;
float salB = usB( vSalP * vec3( 1.0, 0.42, 1.0 ), salWw, 4.1, 0.43 ) * 0.5 + nM * 0.28 + nC * 0.22 + ( nT - 0.5 ) * 0.3;
float salSeuil = 0.7 - 0.38 * pow( salQ, 0.75 );
float salTache = smoothstep( salSeuil - 0.035, salSeuil + 0.04, salB ) * step( 0.012, salQ );
float salGrain = smoothstep( 0.8, 0.87, nF * 0.5 + nT * 0.5 + 0.28 * salQ + ( salB - 0.5 ) * 0.6 ) * step( 0.012, salQ );
float salVoile = clamp( salQ * 0.45 * ( 0.5 + nT ), 0.0, 0.6 );
float frais = clamp( max( max( salTache * 0.95, salGrain * 0.85 ), salVoile ), 0.0, 1.0 ) * usFace;
vec3 fCol = vec3( 0.19, 0.186, 0.176 ) * ( 0.68 + 0.55 * nT ) * mix( 1.0, 0.85, smoothstep( 0.45, 0.75, nC ) ) * usTon;
diffuseColor.rgb = mix( diffuseColor.rgb, fCol, frais );
usRug = mix( usRug, 0.95, frais );
usCC *= 1.0 - frais;
if ( usMet >= 0.0 ) usMet *= 1.0 - frais; else if ( frais > 0.01 ) usMet = metalness * ( 1.0 - frais );
usBosse = max( usBosse, max( salTache, salGrain ) * ( 0.7 + 0.9 * nF ) );
// 10. Mouillé (jet d'eau, ruissellement) : les dépôts foncent, tout reluit ; ça sèche lentement.
// (jeu v50) On voit l'eau couler. Là où le jet frappe, l'eau blanche s'étale en étoile puis tombe en rideau ; dessous,
// une nappe descend la face (fronts de vagues) et emporte la saleté en traînées grises tant qu'il en reste ; quand le
// jet s'éloigne (sal.b redescend de 1 à 0,78 en quelques secondes), la nappe se défait en filets qui serpentent, où
// glissent des gouttes ; il reste enfin des gouttes accrochées à la peinture mouillée, jusqu'au séchage.
float salHum = smoothstep( 0.0, 0.7, sal.b ), salFlux = smoothstep( 0.79, 0.97, sal.b ), salNappe = smoothstep( 0.9, 0.995, sal.b );
float salPoreux = clamp( max( max( boue, pous * 2.0 ), frais ), 0.0, 1.0 );
float salVert = ( 1.0 - smoothstep( 0.7, 0.93, abs( salN.y ) ) ) * usFace;      // faces où l'eau descend
vec2 salPl = pow( abs( salN.xz ), vec2( 4.0 ) );
salPl /= salPl.x + salPl.y + 1e-5;
vec2 salCa = vSalP.zy, salCb = vSalP.xy + 3.7;                                  // les deux plans verticaux (travers, hauteur)
// filets et gouttes : lus sur le plan dominant (mêlés, un filet à demi-poids n'était plus qu'un trait sombre)
vec2 salF = ( salPl.x >= salPl.y ? salRuis( salCa, uSalTemps, salFlux ) : salRuis( salCb, uSalTemps, salFlux ) ) * salVert * smoothstep( 0.0, 0.2, salFlux );
// nappe : fronts de vagues qui descendent (bruit partagé : b larges bandes, a rides fines)
vec4 salWv = texture2D( uSurfTex, vec2( salCa.x * 1.3, ( salCa.y + uSalTemps * 0.85 ) * 5.0 ) ) * salPl.x
  + texture2D( uSurfTex, vec2( salCb.x * 1.3, ( salCb.y + uSalTemps * 0.85 ) * 5.0 ) ) * salPl.y;
// traînées étirées vers le bas, plus lentes : l'eau sale
vec4 salTr = texture2D( uSurfTex, vec2( salCa.x * 7.0, ( salCa.y + uSalTemps * 0.5 ) * 0.55 + 0.21 ) ) * salPl.x
  + texture2D( uSurfTex, vec2( salCb.x * 7.0, ( salCb.y + uSalTemps * 0.5 ) * 0.55 + 0.21 ) ) * salPl.y;
float salNap = salNappe * salVert;
// vagues de la nappe : une suite de fronts qui descendent (un tous les 9 cm, déformés par le bruit) ; l'eau est épaisse
// juste derrière le front (crête claire, l'eau fait loupe) et mince devant lui (trait sombre)
float salPh = fract( ( vSalP.y + uSalTemps * 0.85 ) * 11.0 + salWv.b * 2.4 );
float salFront = smoothstep( 0.0, 0.1, salPh ) * ( 1.0 - smoothstep( 0.1, 0.6, salPh ) ) * ( 0.6 + 0.8 * salWv.a );
float salCrete = salFront - 0.6 * smoothstep( 0.9, 1.0, salPh );
// saleté que l'eau peut encore emporter ici (fond plus épais dans le bas, cuttings frais)
float salDispo = clamp( sal.r * mix( 0.3, 1.0, bas ) + sal.g * 1.6, 0.0, 1.0 ) * ( 1.0 - 0.85 * uUsure.z );
float salSale = smoothstep( 0.8 - 0.5 * salDispo, 1.0 - 0.5 * salDispo, salTr.b * 0.75 + salTr.a * 0.4 ) * smoothstep( 0.02, 0.15, salDispo ) * salFlux * salVert;
// point frappé par le jet : eau blanche en étoile, puis rideau qui tombe dessous
vec3 salJd = vSalP - uSalJet.xyz;
float salJr = length( salJd ), salJh = length( salJd.xz );
float salImp = uSalJet.w * ( 1.0 - smoothstep( 0.02, 0.15, salJr ) ) * usFace;
float salCasc = uSalJet.w * smoothstep( 0.03, -0.05, salJd.y ) * ( 1.0 - smoothstep( 0.1, 0.6, - salJd.y ) )
  * ( 1.0 - smoothstep( 0.03 - 0.1 * salJd.y, 0.07 - 0.18 * salJd.y, salJh ) ) * salVert;
vec3 salT1 = normalize( cross( salN, abs( salN.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) ), salT2 = cross( salN, salT1 );
float salAng = atan( dot( salJd, salT1 ), dot( salJd, salT2 ) ) * 0.1591549;
float salRay = textureLod( uSurfTex, vec2( salAng * 3.0, salJr * 0.8 - uSalTemps * 2.6 ), 1.0 ).a * 0.65
  + textureLod( uSurfTex, vec2( salAng * 5.0 + 0.4, salJr * 1.3 - uSalTemps * 1.7 ), 2.0 ).b * 0.55;
float salBlanc = clamp( salImp * smoothstep( 0.25, 0.8, salRay + 0.35 * salImp ) + salCasc * smoothstep( 0.55, 0.95, salTr.a * 0.75 + salTr.b * 0.45 + salWv.a * 0.12 ) * 0.75, 0.0, 1.0 );
float salEau = max( max( salF.x * 0.7, salF.y ), salNap );
// gouttes accrochées (sur les trois plans), tant que c'est mouillé et que la nappe est passée
float salGoutte = ( salWw.x >= salWw.y && salWw.x >= salWw.z ? salPerles( vSalP.zy ) : ( salWw.y >= salWw.z ? salPerles( vSalP.xz ) : salPerles( vSalP.xy + 3.7 ) ) )
  * smoothstep( 0.15, 0.6, salHum ) * ( 1.0 - salPoreux ) * ( 1.0 - salFlux ) * usFace;
diffuseColor.rgb *= mix( 1.0, mix( 0.88, 0.6, salPoreux ), salHum );
vec3 salBoue = vec3( 0.125, 0.12, 0.108 ) * usTon;
diffuseColor.rgb = mix( diffuseColor.rgb, salBoue, clamp( salSale * 0.8 + max( salF.x, salF.y ) * salDispo * 0.5, 0.0, 0.85 ) );
diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.5, 0.52, 0.53 ), salBoue * 2.4, 0.55 * salDispo ), salBlanc * 0.7 );
// l'eau fait loupe : un filet ou une goutte a le bord sombre et le milieu clair, d'où que vienne la lumière
// (de loin, un filet ou une goutte plus fins que le pixel ne feraient que des points noirs : l'effet s'efface)
float salPx = length( fwidth( vSalP ) );                           // m par pixel
float salPres = 1.0 - smoothstep( 0.0008, 0.0024, salPx ), salPresF = 1.0 - smoothstep( 0.002, 0.006, salPx );
float salProfil = max( max( salF.x, salF.y ) * salPresF, salGoutte * salPres );
diffuseColor.rgb *= 1.0 - 0.5 * smoothstep( 0.0, 0.2, salProfil ) * ( 1.0 - smoothstep( 0.35, 0.8, salProfil ) );
diffuseColor.rgb *= 1.0 + 0.3 * smoothstep( 0.75, 1.0, salProfil ) + 0.2 * salNap * salCrete;
usRug = mix( usRug, mix( 0.07, 0.32, salPoreux ), salHum * 0.92 );
usRug = mix( usRug, 0.045, max( salEau, salGoutte ) );
usRug = mix( usRug, 0.4, salBlanc );
usCC = mix( usCC, 1.0, salHum * ( 1.0 - salPoreux ) * usPeint );
// épaisseur de l'eau (m) : c'est sa bosse qui accroche la lumière des lampes et montre qu'elle descend
float salRelief = max( salF.x * 0.0014, salF.y * 0.0022 ) + salNap * ( salFront * 0.0006 + ( salWv.a - 0.5 ) * 0.0005 )
  + salGoutte * salPres * 0.0011 + salImp * ( salRay - 0.5 ) * 0.0016;
#endif

roughnessFactor = clamp( usRug, 0.04, 1.0 );
sDelta *= 1.0 + 3.0 * usBosse;
#ifdef USURE_SALETE
#ifndef FLAT_SHADED
{   // bosse des filets et des gouttes : c'est elle qui accroche la lumière et montre que l'eau descend
  vec3 salSx = dFdx( - vViewPosition ), salSy = dFdy( - vViewPosition ), salNg = normalize( vNormal );
  vec2 salDh = vec2( dFdx( salRelief ), dFdy( salRelief ) );
  vec3 salR1 = cross( salSy, salNg ), salR2 = cross( salNg, salSx );
  float salDet = dot( salSx, salR1 );
  sDelta -= sign( salDet ) * ( salDh.x * salR1 + salDh.y * salR2 ) / max( abs( salDet ), 1e-10 );
}
#endif
#endif`;

// Métal (après metalnessmap_fragment) et vernis (après lights_physical_fragment).
export const USURE_METAL = /* glsl */`
if ( usMet >= 0.0 ) metalnessFactor = usMet;`;
export const USURE_CC = /* glsl */`
  material.clearcoat *= clamp( usCC, 0.0, 1.0 );
  material.clearcoatRoughness = max( material.clearcoatRoughness, 0.35 );`;

// Occlusion cuite (après aomap_fragment : toutes les lumières sont sommées).
export const USURE_AO = /* glsl */`
{
  float aoC = vAO.z > 0.9993 ? texture2D( uAOTex, vAO.xy ).r : 1.0 - vAO.z;
  float aoBrut = aoC;
  aoC = mix( 1.0, aoC, min( uAOReg.z, 1.0 ) );
  float aoI = mix( 1.0, aoC, uAOReg.x ), aoD = mix( 1.0, aoC, uAOReg.y );
  reflectedLight.indirectDiffuse *= aoI; reflectedLight.indirectSpecular *= aoI;
  // lumière directe : un peu (fond des recoins), reflets encore moins, pour garder l'éclat des arêtes
  reflectedLight.directDiffuse *= aoD; reflectedLight.directSpecular *= mix( 1.0, aoD, 0.5 );
  if ( uAOReg.z > 1.5 ) {   // ?ao=voir : l'occlusion seule, en gris
    reflectedLight.directDiffuse = vec3( 0.0 ); reflectedLight.directSpecular = vec3( 0.0 );
    reflectedLight.indirectDiffuse = vec3( 0.0 ); reflectedLight.indirectSpecular = vec3( 0.0 );
    totalEmissiveRadiance = vec3( aoBrut * aoBrut * 0.3 );
  }
}`;
