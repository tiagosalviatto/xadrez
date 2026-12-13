package com.tiagosalviatto.xadrez;

import android.content.Context;
import android.content.SharedPreferences;
import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;

/**
 * Emulates an NFC Forum Type 4 Tag whose NDEF file holds the ACTIVE invite: the
 * room link the game hands over through window.XadrezNative.setInvite while its
 * pairing screen is up. With no active invite the NDEF application is "not
 * found" (6A 82), so a phone touching this one reads nothing.
 * Debug: the game's ?diag panel shows these lines (XadrezNative.logs()); adb logcat -s XadrezHCE also works where adb is allowed.
 */
public class NdefHceService extends HostApduService {

    static final String TAG = "XadrezHCE";
    static final String PREFS = "xadrez_nfc";
    static final String KEY_INVITE = "active_invite";
    /** Key used by the axis 0.1 spike this code comes from; never written here, still cleared. */
    static final String LEGACY_KEY_URL = "url";

    private static final byte[] SW_FILE_NOT_FOUND = {0x6A, (byte) 0x82};

    /**
     * The game re-sends the invite about once a second while its pairing
     * screen is up. An invite not refreshed for this long is ignored, so the
     * phone never keeps offering a room the game has moved on from (even if a
     * clearInvite() was missed). In-memory: after a restart nothing is served
     * until the game sends the invite again.
     */
    static final long INVITE_TTL_MS = 3000;
    private static volatile long inviteRefreshedAt = 0;

    private Type4Tag tag; // null = no invite: every command gets 6A 82
    private String tagUrl;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The active invite, or null when there is none (or it no longer passes UrlRules). */
    static String loadActiveInvite(Context context) {
        if (SystemClock.elapsedRealtime() - inviteRefreshedAt > INVITE_TTL_MS) {
            return null; // not refreshed by the game recently: stale
        }
        String saved = prefs(context).getString(KEY_INVITE, null);
        if (saved == null || saved.length() == 0) {
            return null;
        }
        UrlRules.Result rules = UrlRules.check(saved);
        if (!rules.ok()) {
            NativeLog.w(TAG, "stored invite not allowed (" + rules.error + "), ignoring: " + saved);
            return null;
        }
        return rules.url;
    }

    /**
     * Stores an already-validated (UrlRules.check) URL as the active invite.
     * Writes only when it changed: the game calls this about once a second.
     * apply() updates the in-memory copy at once, and this service reads that
     * same copy (same process), so the next tap already sees it.
     */
    static void saveActiveInvite(Context context, String url) {
        inviteRefreshedAt = SystemClock.elapsedRealtime();
        SharedPreferences p = prefs(context);
        if (url.equals(p.getString(KEY_INVITE, null))) {
            return;
        }
        p.edit().putString(KEY_INVITE, url).apply();
        NativeLog.d(TAG, "active invite: " + url);
    }

    static void clearActiveInvite(Context context) {
        inviteRefreshedAt = 0;
        SharedPreferences p = prefs(context);
        if (!p.contains(KEY_INVITE) && !p.contains(LEGACY_KEY_URL)) {
            return;
        }
        p.edit().remove(KEY_INVITE).remove(LEGACY_KEY_URL).apply();
        NativeLog.d(TAG, "active invite cleared");
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NativeLog.d(TAG, "service created");
    }

    @Override
    public byte[] processCommandApdu(byte[] commandApdu, Bundle extras) {
        NativeLog.d(TAG, "<- " + Type4Tag.hex(commandApdu));
        byte[] response;
        try {
            // Pick up a new invite only when a reader starts a session (SELECT of
            // the NDEF app). Rebuilding between SELECT and READ BINARY would forget
            // the selection and break that tap.
            if (tag == null || Type4Tag.isSelectByName(commandApdu)) {
                refreshTag();
            }
            response = tag == null ? SW_FILE_NOT_FOUND.clone() : tag.process(commandApdu);
        } catch (RuntimeException e) {
            // Type4Tag should never throw; this keeps the service alive if it does.
            NativeLog.e(TAG, "error handling APDU", e);
            response = new byte[] {0x6F, 0x00};
        }
        NativeLog.d(TAG, "-> " + Type4Tag.hex(response));
        return response;
    }

    @Override
    public void onDeactivated(int reason) {
        String why = reason == DEACTIVATION_LINK_LOSS ? "link loss"
                : reason == DEACTIVATION_DESELECTED ? "deselected"
                : String.valueOf(reason);
        NativeLog.d(TAG, "deactivated: " + why);
        if (tag != null) {
            tag.reset();
        }
    }

    @Override
    public void onDestroy() {
        NativeLog.d(TAG, "service destroyed");
        super.onDestroy();
    }

    /** (Re)builds the tag when the active invite changed; drops it when there is none. */
    private void refreshTag() {
        String url = loadActiveInvite(this);
        if (url == null) {
            if (tag != null) {
                NativeLog.d(TAG, "no active invite: answering 6A 82");
            }
            tag = null;
            tagUrl = null;
            return;
        }
        if (tag != null && url.equals(tagUrl)) {
            return;
        }
        try {
            tag = new Type4Tag(url);
            tagUrl = url;
            NativeLog.d(TAG, "tag ready for " + url);
        } catch (IllegalArgumentException e) {
            NativeLog.e(TAG, "cannot encode invite, serving nothing: " + url, e);
            tag = null;
            tagUrl = null;
        }
    }
}
