package com.tiagosalviatto.xadrez;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.nfc.cardemulation.CardEmulation;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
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

/**
 * The game app: a full-screen WebView with the published game, plus the NFC
 * invite. The game talks to the app through window.XadrezNative (see
 * {@link XadrezNative}); NdefHceService serves whatever invite is active.
 *
 * Only the game's own pages load in the WebView (everything else goes to the
 * system browser), so only the game can reach window.XadrezNative.
 */
public class MainActivity extends Activity {

    private static final String TAG = NdefHceService.TAG;

    static final String GAME_URL = "https://tiagosalviatto.github.io/xadrez/";
    private static final String GAME_HOST = "tiagosalviatto.github.io";
    private static final String GAME_PATH = "/xadrez/";

    /**
     * Asks the game to handle back: Xadrez.back() returns a truthy value when it
     * consumed the press (closed a dialog, left a screen). "exit" (the app closes)
     * when it returns false/undefined, throws, or the game is not up yet.
     */
    private static final String BACK_JS = "(function(){try{var X=window.Xadrez;"
            + "if(!X||typeof X.back!=='function')return 'exit';"
            + "return X.back()?'ok':'exit';}catch(e){return 'exit';}})()";

    /** Shown when the game page cannot load (offline). Tapping reloads the game. */
    private static final String OFFLINE_HTML = "<!DOCTYPE html><html><head>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>html,body{margin:0;height:100%;background:#000;color:#fff;"
            + "font:18px sans-serif;display:flex;align-items:center;justify-content:center;"
            + "text-align:center}a{color:#7cf;display:block;padding:24px}</style></head><body>"
            + "<a href='" + GAME_URL + "'>Sem conexão com o jogo.<br><br>Toque para tentar de novo.</a>"
            + "</body></html>";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    /** Guards {@link #onScreen} + the stored invite, so a late setInvite cannot undo onStop's clear. */
    private final Object inviteLock = new Object();

    private FrameLayout root;
    private WebView webView;
    private NfcAdapter nfc;
    private String versionName = "";
    private boolean nfcReceiverRegistered;
    private boolean mainFrameFailed;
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
            // Draw beside the camera cutout too; the root pads the WebView out of it.
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                // System bars are hidden; only keep the game clear of the camera cutout.
                int left = 0, top = 0, right = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= 28) {
                    DisplayCutout cutout = insets.getDisplayCutout();
                    if (cutout != null) {
                        left = cutout.getSafeInsetLeft();
                        top = cutout.getSafeInsetTop();
                        right = cutout.getSafeInsetRight();
                        bottom = cutout.getSafeInsetBottom();
                    }
                }
                v.setPadding(left, top, right, bottom);
                return insets;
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
        webView.setBackgroundColor(Color.BLACK);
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
        s.setUserAgentString(s.getUserAgentString() + " XadrezApp/" + versionName);

        // Added before the first load, so the game's scripts see it at startup.
        webView.addJavascriptInterface(new XadrezNative(), "XadrezNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new GameClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                    String mimetype, long contentLength) {
                // e.g. the game's "download the app" button: the browser handles the APK.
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

    /** https://tiagosalviatto.github.io/xadrez/... (no other host, scheme or port). */
    static boolean isGameUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
            return false;
        }
        if (!GAME_HOST.equalsIgnoreCase(uri.getHost()) || uri.getPort() != -1 || uri.getUserInfo() != null) {
            return false;
        }
        String path = uri.getPath();
        return path != null && (path.startsWith(GAME_PATH) || path.equals("/xadrez"));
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
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) {
                return;
            }
            NativeLog.w(TAG, "game failed to load: " + error.getErrorCode() + " " + error.getDescription());
            mainFrameFailed = true;
            view.loadDataWithBaseURL(null, OFFLINE_HTML, "text/html", "utf-8", null);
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
     * window.XadrezNative. Called on a WebView binder thread, not the main thread:
     * UI work is posted to the main thread. Every method returns a String.
     */
    final class XadrezNative {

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
