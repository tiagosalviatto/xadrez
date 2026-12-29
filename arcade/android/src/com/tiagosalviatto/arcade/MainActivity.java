package com.tiagosalviatto.arcade;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.nfc.cardemulation.CardEmulation;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * The game app: a full-screen WebView with the published game, plus the NFC
 * invite. The game talks to the app through window.ArcadeNative (see
 * {@link ArcadeNative}); NdefHceService serves whatever invite is active.
 *
 * Only the game's own pages load in the WebView (everything else goes to the
 * system browser), so only the game can reach window.ArcadeNative.
 */
public class MainActivity extends Activity {

    private static final String TAG = NdefHceService.TAG;

    static final String GAME_URL = "https://tiagosalviatto.github.io/xadrez/arcade/";
    private static final String GAME_HOST = "tiagosalviatto.github.io";
    private static final String GAME_PATH = "/xadrez/arcade/";

    /**
     * Asks the game to handle back: Arcade.back() returns a truthy value when it
     * consumed the press (closed a dialog, left a screen). "exit" (the app closes)
     * when it returns false/undefined, throws, or the game is not up yet.
     */
    private static final String BACK_JS = "(function(){try{var A=window.Arcade;"
            + "if(!A||typeof A.back!=='function')return 'exit';"
            + "return A.back()?'ok':'exit';}catch(e){return 'exit';}})()";

    /** Sky blue of the game: also the window background and the splash (res/values/colors.xml). */
    private static final int SKY = 0xFF58C4FF;

    /**
     * The page's env(safe-area-inset-top) in CSS px. The game keeps its own HUD
     * clear of the camera with it, but older WebViews always answer 0.
     */
    private static final String SAFE_TOP_JS = "(function(){var d=document.createElement('div');"
            + "d.style.cssText='position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)';"
            + "document.documentElement.appendChild(d);var t=parseFloat(getComputedStyle(d).paddingTop)||0;"
            + "d.remove();return t;})()";
    /** After the page loads, time for the WebView to hand its insets to the page. */
    private static final long SAFE_TOP_CHECK_DELAY_MS = 500;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    /** Guards {@link #onScreen} + the stored invite, so a late setInvite cannot undo onStop's clear. */
    private final Object inviteLock = new Object();

    private FrameLayout root;
    private WebView webView;
    private NfcAdapter nfc;
    private String versionName = "";
    private boolean nfcReceiverRegistered;
    private boolean mainFrameFailed;
    /** Camera cutout height at the top, in px. */
    private int cutoutTop;
    /** True when this WebView does not report the cutout to the page: the app then pads it. */
    private boolean padCutout;
    /** Between onResume and onPause (a WebView rebuilt meanwhile must start paused). */
    private boolean resumed;
    /** Between onStart and onStop: only then may the game set an invite. */
    private boolean onScreen;

    /**
     * Turning NFC on from Quick Settings does not pause this activity, so
     * onResume alone would miss it: listen for the adapter state instead.
     */
    private final BroadcastReceiver nfcStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int state = intent.getIntExtra(NfcAdapter.EXTRA_ADAPTER_STATE, NfcAdapter.STATE_OFF);
            NativeLog.d(TAG, "NFC adapter state: " + state);
            if (state == NfcAdapter.STATE_ON) {
                setUpNfc(); // setUpNfc skipped the reader pause while NFC was off: ask now
            }
        }
    };

    // ------------------------------------------------------------ lifecycle ---

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Left over from a crash: never serve it.
        NdefHceService.clearActiveInvite(this);

        nfc = NfcAdapter.getDefaultAdapter(this);
        try {
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            NativeLog.w(TAG, "own package not found", e);
        }

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            // Draw beside the camera cutout too: the sky fills the whole screen.
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(SKY);
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                // System bars are hidden, so only the camera cutout matters. The page
                // handles it with env(safe-area-inset-*); see checkSafeArea for the fallback.
                DisplayCutout cutout = Build.VERSION.SDK_INT >= 28 ? insets.getDisplayCutout() : null;
                cutoutTop = cutout == null ? 0 : cutout.getSafeInsetTop();
                if (cutout == null || !padCutout) {
                    v.setPadding(0, 0, 0, 0);
                    return insets;
                }
                v.setPadding(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(),
                        cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
                return insets.consumeDisplayCutout(); // already handled: never inset twice
            }
        });
        setContentView(root);
        enterImmersive();

        createWebView();
        webView.loadUrl(GAME_URL);
    }

    @Override
    protected void onStart() {
        super.onStart();
        synchronized (inviteLock) {
            onScreen = true;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        enterImmersive();
        if (webView != null) {
            webView.onResume();
        }
        registerNfcStateReceiver();
        setUpNfc();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (webView != null) {
            webView.onPause();
        }
        unregisterNfcStateReceiver();
        if (nfc != null) {
            if (Build.VERSION.SDK_INT >= 35) {
                try {
                    nfc.resetDiscoveryTechnology(this);
                } catch (Exception e) {
                    NativeLog.w(TAG, "resetDiscoveryTechnology failed", e);
                }
            }
            try {
                CardEmulation.getInstance(nfc).unsetPreferredService(this);
            } catch (Exception e) {
                NativeLog.w(TAG, "unsetPreferredService failed", e);
            }
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        // The game is not on screen: stop offering the room. It sends the invite
        // again (every second) once its pairing screen is visible.
        synchronized (inviteLock) {
            onScreen = false;
            NdefHceService.clearActiveInvite(this);
        }
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        destroyWebView();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enterImmersive(); // pre-30 flags can be lost after dialogs / the keyboard
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null || mainFrameFailed) {
            finish();
            return;
        }
        webView.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                // value is JSON: "\"ok\"" / "\"exit\"" (or "null" if the script
                // could not run at all): anything but "ok" closes the app.
                if (!"\"ok\"".equals(value)) {
                    finish();
                }
            }
        });
    }

    // -------------------------------------------------------------- WebView ---

    private void createWebView() {
        webView = new WebView(this);
        webView.setBackgroundColor(SKY);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ArcadeApp/" + versionName);

        // Added before the first load, so the game's scripts see it at startup.
        webView.addJavascriptInterface(new ArcadeNative(), "ArcadeNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new GameClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                    String mimetype, long contentLength) {
                // e.g. a "download the app" button: the browser handles the APK.
                openExternally(url);
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    private void destroyWebView() {
        if (webView == null) {
            return;
        }
        WebView old = webView;
        webView = null;
        root.removeView(old);
        old.destroy();
    }

    /** https://tiagosalviatto.github.io/xadrez/arcade/... (no other host, scheme or port). */
    static boolean isGameUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
            return false;
        }
        if (!GAME_HOST.equalsIgnoreCase(uri.getHost()) || uri.getPort() != -1 || uri.getUserInfo() != null) {
            return false;
        }
        String path = uri.getPath();
        return path != null && (path.startsWith(GAME_PATH) || path.equals("/xadrez/arcade"));
    }

    private void openExternally(String url) {
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
            NativeLog.w(TAG, "blocked link with scheme " + scheme + ": " + url);
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            NativeLog.w(TAG, "no app to open " + url, e);
        }
    }

    private class GameClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isGameUrl(uri)) {
                return false; // load it here
            }
            if (request.isForMainFrame()) {
                openExternally(uri.toString());
            } else {
                NativeLog.w(TAG, "blocked frame navigation to " + uri);
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (isGameUrl(Uri.parse(url))) {
                mainFrameFailed = false;
            }
        }

        @Override
        public void onPageFinished(final WebView view, String url) {
            if (mainFrameFailed || !isGameUrl(Uri.parse(url))) {
                return;
            }
            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (view == webView && !mainFrameFailed) {
                        checkSafeArea();
                    }
                }
            }, SAFE_TOP_CHECK_DELAY_MS);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) {
                return;
            }
            NativeLog.w(TAG, "game failed to load: " + error.getErrorCode() + " " + error.getDescription());
            mainFrameFailed = true;
            view.loadDataWithBaseURL(null, offlineHtml(), "text/html", "utf-8", null);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            NativeLog.e(TAG, "WebView renderer gone (crashed=" + detail.didCrash() + "): reloading the game");
            if (view != webView) {
                return true; // an old WebView we already replaced
            }
            // This WebView is unusable now: replace it, or the app would crash.
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    destroyWebView();
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    NdefHceService.clearActiveInvite(MainActivity.this);
                    createWebView();
                    if (!resumed) {
                        webView.onPause();
                    }
                    webView.loadUrl(GAME_URL);
                }
            });
            return true;
        }
    }

    // --------------------------------------------------------- safe area ---

    /**
     * The game draws under the camera cutout and moves its HUD down by
     * env(safe-area-inset-top). When the phone has a cutout but this WebView
     * tells the page 0, the HUD would sit under the camera: pad the WebView
     * instead, leaving a sky blue band.
     */
    private void checkSafeArea() {
        if (padCutout || cutoutTop == 0) {
            return;
        }
        webView.evaluateJavascript(SAFE_TOP_JS, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                NativeLog.d(TAG, "cutout top " + cutoutTop + " px, page safe area " + value + " css px");
                if ("0".equals(value)) {
                    padCutout = true;
                    root.requestApplyInsets();
                }
            }
        });
    }

    // ------------------------------------------------------------ offline ---

    /** assets/offline.html with the game's own fonts inlined (there is no network to fetch them). */
    private String offlineHtml() {
        try {
            return new String(readAsset("offline.html"), "UTF-8")
                    .replace("{{URL}}", GAME_URL)
                    .replace("{{TITAN}}", Base64.encodeToString(readAsset("TitanOne-Regular.woff2"), Base64.NO_WRAP))
                    .replace("{{FREDOKA}}", Base64.encodeToString(readAsset("Fredoka-Bold.woff2"), Base64.NO_WRAP));
        } catch (IOException e) {
            NativeLog.e(TAG, "offline page missing from the APK", e);
            return "<body style='background:#58c4ff'><a href='" + GAME_URL + "'>Tentar de novo</a></body>";
        }
    }

    private byte[] readAsset(String name) throws IOException {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) > 0) {
                out.write(buffer, 0, n);
            }
            return out.toByteArray();
        }
    }

    // ----------------------------------------------------------- immersive ---

    private void enterImmersive() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN);
        }
    }

    // ----------------------------------------------------------------- NFC ---

    /**
     * Preferred HCE service + (Android 15+) reader pause. Runs in onResume and
     * again when NFC is switched on while the game is open.
     */
    private void setUpNfc() {
        if (nfc == null) {
            return;
        }
        try {
            boolean ok = CardEmulation.getInstance(nfc)
                    .setPreferredService(this, new ComponentName(this, NdefHceService.class));
            NativeLog.d(TAG, "preferred service: " + ok);
        } catch (Exception e) {
            NativeLog.w(TAG, "setPreferredService failed", e);
        }

        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15+ (API 35) only: stop this phone from polling as a reader
            // while the game is open, so it only acts as a tag for the other phone.
            // Listening (card emulation) keeps the default setup.
            if (!nfc.isEnabled()) {
                NativeLog.d(TAG, "NFC off: reader pause waits for it to turn on");
            } else {
                try {
                    nfc.setDiscoveryTechnology(this,
                            NfcAdapter.FLAG_READER_DISABLE, NfcAdapter.FLAG_LISTEN_KEEP);
                    NativeLog.d(TAG, "reader paused while the game is open");
                } catch (Exception e) {
                    NativeLog.w(TAG, "setDiscoveryTechnology failed", e);
                }
            }
        }
    }

    private void registerNfcStateReceiver() {
        if (nfc == null || nfcReceiverRegistered) {
            return;
        }
        IntentFilter filter = new IntentFilter(NfcAdapter.ACTION_ADAPTER_STATE_CHANGED);
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                // EXPORTED on purpose: this broadcast is sent by the NFC process
                // (uid "nfc"), not by system_server, and AOSP skips NOT_EXPORTED
                // receivers for senders other than root/system or this app. The
                // action is a protected broadcast, so other apps cannot send it.
                registerReceiver(nfcStateReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(nfcStateReceiver, filter);
            }
            nfcReceiverRegistered = true;
        } catch (RuntimeException e) {
            NativeLog.w(TAG, "cannot listen for NFC on/off", e);
        }
    }

    private void unregisterNfcStateReceiver() {
        if (!nfcReceiverRegistered) {
            return;
        }
        nfcReceiverRegistered = false;
        try {
            unregisterReceiver(nfcStateReceiver);
        } catch (RuntimeException e) {
            NativeLog.w(TAG, "unregisterReceiver failed", e);
        }
    }

    private void openNfcSettingsOnUi() {
        try {
            startActivity(new Intent(Settings.ACTION_NFC_SETTINGS));
            return;
        } catch (ActivityNotFoundException e) {
            NativeLog.w(TAG, "no NFC settings screen, trying wireless settings", e);
        }
        try {
            startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS));
        } catch (ActivityNotFoundException e) {
            NativeLog.w(TAG, "no wireless settings screen either", e);
        }
    }

    // ------------------------------------------------------------ bridge ---

    /**
     * window.ArcadeNative. Called on a WebView binder thread, not the main thread:
     * UI work is posted to the main thread. Every method returns a String.
     */
    final class ArcadeNative {

        /** Validates with UrlRules and makes it the active invite: "ok" or "error:<reason>". */
        @JavascriptInterface
        public String setInvite(String url) {
            UrlRules.Result rules = UrlRules.check(url);
            if (!rules.ok()) {
                NativeLog.w(TAG, "setInvite refused: " + rules.error);
                return "error:" + rules.error;
            }
            synchronized (inviteLock) {
                if (!onScreen) {
                    return "error:o jogo não está na tela.";
                }
                NdefHceService.saveActiveInvite(MainActivity.this, rules.url);
            }
            return "ok";
        }

        @JavascriptInterface
        public String clearInvite() {
            synchronized (inviteLock) {
                NdefHceService.clearActiveInvite(MainActivity.this);
            }
            return "ok";
        }

        /** "none" (no NFC), "nohce" (no card emulation), "off" or "on". */
        @JavascriptInterface
        public String nfcState() {
            if (nfc == null) {
                return "none";
            }
            if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) {
                return "nohce";
            }
            try {
                return nfc.isEnabled() ? "on" : "off";
            } catch (RuntimeException e) {
                NativeLog.w(TAG, "isEnabled failed", e);
                return "off";
            }
        }

        @JavascriptInterface
        public String openNfcSettings() {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    openNfcSettingsOnUi();
                }
            });
            return "ok";
        }

        @JavascriptInterface
        public String version() {
            return versionName == null ? "" : versionName;
        }

        /** The app's recent log lines (NFC APDUs, lifecycle), oldest first: replaces adb logcat. */
        @JavascriptInterface
        public String logs() {
            return NativeLog.dump();
        }

        @JavascriptInterface
        public String clearLogs() {
            NativeLog.clear();
            return "ok";
        }
    }
}
