package ca.cubex.chantier;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Jeu Chantier Cubex ITH hors ligne : le site est dans les assets de l'APK (dossier « site ») et servi par la WebView
 * sous une adresse https fixe (aucune requête réseau). Le jeu est ouvert en qualité maximale (?qualite=max).
 * (v58) Si l'appareil manque de mémoire (moteur de la WebView tué pendant l'envoi des textures, ou appli fermée par
 * Android pendant le chargement), le jeu est relancé un cran plus bas : max → tablette → allégée. La qualité qui a
 * chargé est retenue pour les lancements suivants ; une nouvelle version de l'appli réessaie la qualité maximale.
 */
public class Principale extends Activity {
    static final String HOTE = "appassets.androidplatform.net";
    static final String[] NIVEAUX = { "max", "mobile", "legere" };
    static final String[] NOMS = { "maximale", "tablette", "allégée" };

    static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("mjs", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("json", "application/json");
        TYPES.put("glb", "model/gltf-binary");
        TYPES.put("gltf", "model/gltf+json");
        TYPES.put("bin", "application/octet-stream");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("jpeg", "image/jpeg");
        TYPES.put("png", "image/png");
        TYPES.put("webp", "image/webp");
        TYPES.put("ktx2", "image/ktx2");
        TYPES.put("hdr", "application/octet-stream");
        TYPES.put("wasm", "application/wasm");
        TYPES.put("gz", "application/gzip");
        TYPES.put("svg", "image/svg+xml");
    }

    WebView vue;
    FrameLayout cadre;
    SharedPreferences pref;
    int version;
    volatile boolean charge;   // le jeu a fini de charger
    boolean devant;            // l'appli est à l'écran
    boolean aRelancer;         // moteur repris en arrière-plan : à relancer au retour

    int niveau() {
        String n = pref.getString("niveau", "max");
        for (int i = 0; i < NIVEAUX.length; i++) if (NIVEAUX[i].equals(n)) return i;
        return 0;
    }

    void retiens(String n, boolean enCours) {
        pref.edit().putString("niveau", n).putBoolean("enCours", enCours).putInt("version", version).commit();
    }

    /** appelé par le jeu (js/main.js) quand il a fini de charger, avec la qualité réellement utilisée */
    public class Pont {
        @JavascriptInterface
        public void charge(String qualite) { charge = true; retiens(qualite == null ? "max" : qualite, false); }
    }

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        pref = getSharedPreferences("cubex", MODE_PRIVATE);
        try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception ignore) { }
        // nouvelle version de l'appli : on réessaie la qualité maximale
        if (pref.getInt("version", -1) != version) retiens("max", false);
        // le chargement précédent ne s'est pas terminé (appli fermée par Android faute de mémoire) : un cran plus bas
        else if (pref.getBoolean("enCours", false)) {
            int i = Math.min(niveau() + 1, NIVEAUX.length - 1);
            retiens(NIVEAUX[i], false);
            Toast.makeText(this, "Mémoire insuffisante au dernier lancement : qualité " + NOMS[i], Toast.LENGTH_LONG).show();
        }
        cadre = new FrameLayout(this);
        cadre.setBackgroundColor(0xFF000000);
        setContentView(cadre);
        pleinEcran();
        creeVue(etat);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    void creeVue(Bundle etat) {
        vue = new WebView(this);
        vue.addJavascriptInterface(new Pont(), "CubexAndroid");
        vue.setBackgroundColor(0xFF000000);
        WebSettings r = vue.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setDatabaseEnabled(true);
        r.setMediaPlaybackRequiresUserGesture(false);
        r.setAllowFileAccess(false);
        r.setAllowContentAccess(false);
        r.setCacheMode(WebSettings.LOAD_NO_CACHE);   // les fichiers sont déjà sur l'appareil
        String ver = "?";
        try { ver = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignore) { }
        r.setUserAgentString(r.getUserAgentString() + " CubexAPK/" + ver);
        r.setOffscreenPreRaster(false);
        vue.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOTE.equals(u.getHost())) return null;
                String chemin = u.getPath();
                if (chemin == null || chemin.equals("/") || chemin.isEmpty()) chemin = "/index.html";
                try {
                    InputStream in = getAssets().open("site" + chemin);
                    int p = chemin.lastIndexOf('.');
                    String ext = p >= 0 ? chemin.substring(p + 1).toLowerCase() : "";
                    String type = TYPES.containsKey(ext) ? TYPES.get(ext) : "application/octet-stream";
                    String cs = type.startsWith("text/") || type.equals("application/json") ? "utf-8" : null;
                    WebResourceResponse rep = new WebResourceResponse(type, cs, in);
                    Map<String, String> ent = new HashMap<>();
                    ent.put("Access-Control-Allow-Origin", "*");
                    ent.put("Cache-Control", "no-cache");
                    rep.setResponseHeaders(ent);
                    return rep;
                } catch (IOException e) {
                    WebResourceResponse rep = new WebResourceResponse("text/plain", "utf-8", null);
                    rep.setStatusCodeAndReasonPhrase(404, "Not Found");
                    return rep;
                }
            }

            // le moteur de la WebView a été tué (mémoire pleine) : sans ceci, Android ferme toute l'appli.
            // On remplace la vue et on relance le jeu un cran plus bas.
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                cadre.removeView(v);
                v.destroy();
                if (v != vue) return true;
                vue = null;
                // appli à l'arrière-plan : Android a repris la mémoire pour une autre appli, le jeu tenait très bien. Il
                // reprend à la même qualité, au retour (même règle que js/contexte.js dans la page).
                if (!devant) { aRelancer = true; return true; }
                int i = Math.min(niveau() + 1, NIVEAUX.length - 1);
                retiens(NIVEAUX[i], false);
                Toast.makeText(Principale.this, "Mémoire graphique pleine : relance en qualité " + NOMS[i], Toast.LENGTH_LONG).show();
                cadre.postDelayed(() -> { if (vue == null && !isDestroyed()) creeVue(null); }, 400);
                return true;
            }

            // liens hors de l'appli (ex. version Unreal en ligne) : ouverts dans le navigateur
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOTE.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignore) { }
                return true;
            }
        });
        cadre.addView(vue, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (etat != null && vue.restoreState(etat) != null) return;
        String n = NIVEAUX[niveau()];
        charge = false;
        retiens(n, true);
        vue.loadUrl("https://" + HOTE + "/index.html?qualite=" + n);
    }

    void pleinEcran() {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) pleinEcran();
    }

    @Override
    protected void onSaveInstanceState(Bundle etat) {
        super.onSaveInstanceState(etat);
        if (vue != null) vue.saveState(etat);
    }

    @Override
    protected void onPause() {
        super.onPause();
        devant = false;
        // appli quittée (bouton retour, autre appli) pendant le chargement : ce n'est pas un manque de mémoire. Sans ceci,
        // le lancement suivant descendait d'un cran de qualité pour rien, et y restait jusqu'à la version suivante.
        if (!charge) retiens(NIVEAUX[niveau()], false);
        if (vue != null) vue.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        devant = true;
        if (aRelancer) { aRelancer = false; creeVue(null); return; }
        if (!charge && vue != null) retiens(NIVEAUX[niveau()], true);   // le chargement continue : de nouveau surveillé
        if (vue != null) vue.onResume();
    }

    @Override
    public void onBackPressed() {
        if (vue != null && vue.canGoBack()) vue.goBack();
        else super.onBackPressed();
    }
}
