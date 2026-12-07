package ca.cubex.chantier;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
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
 * sous une adresse https fixe (aucune requête réseau). Le jeu est ouvert en qualité maximale (?qualite=max) ;
 * s'il manque de mémoire graphique, la page redescend d'elle-même (qualité tablette, puis allégée).
 */
public class Principale extends Activity {
    static final String HOTE = "appassets.androidplatform.net";
    static final String DEPART = "https://" + HOTE + "/index.html?qualite=max";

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

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        vue = new WebView(this);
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

            // liens hors de l'appli (ex. version Unreal en ligne) : ouverts dans le navigateur
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOTE.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignore) { }
                return true;
            }
        });
        setContentView(vue);
        pleinEcran();
        if (etat != null) vue.restoreState(etat);
        else vue.loadUrl(DEPART);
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
        vue.saveState(etat);
    }

    @Override
    protected void onPause() { super.onPause(); vue.onPause(); }

    @Override
    protected void onResume() { super.onResume(); vue.onResume(); }

    @Override
    public void onBackPressed() {
        if (vue.canGoBack()) vue.goBack();
        else super.onBackPressed();
    }
}
