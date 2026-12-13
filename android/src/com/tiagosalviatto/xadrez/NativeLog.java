package com.tiagosalviatto.xadrez;

import android.util.Log;

import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Locale;

/**
 * Drop-in for android.util.Log that also keeps the last lines in memory, so the
 * game can show them (window.XadrezNative.logs(), in its ?diag panel) without
 * adb: the PC used to build this app has no admin rights to run adb.
 * The HCE service and the activity run in the same process, so both write here.
 */
final class NativeLog {

    private static final int MAX_LINES = 400;
    private static final ArrayDeque<String> LINES = new ArrayDeque<>();
    private static final SimpleDateFormat TIME = new SimpleDateFormat("HH:mm:ss.SSS", Locale.US);

    private NativeLog() {}

    static void d(String tag, String msg) { Log.d(tag, msg); add("D", msg, null); }
    static void w(String tag, String msg) { Log.w(tag, msg); add("W", msg, null); }
    static void w(String tag, String msg, Throwable t) { Log.w(tag, msg, t); add("W", msg, t); }
    static void e(String tag, String msg) { Log.e(tag, msg); add("E", msg, null); }
    static void e(String tag, String msg, Throwable t) { Log.e(tag, msg, t); add("E", msg, t); }

    private static synchronized void add(String level, String msg, Throwable t) {
        String line = TIME.format(new Date()) + " " + level + " " + msg
                + (t == null ? "" : " (" + t + ")");
        LINES.addLast(line);
        while (LINES.size() > MAX_LINES) {
            LINES.removeFirst();
        }
    }

    /** All kept lines, oldest first, one per line. */
    static synchronized String dump() {
        StringBuilder sb = new StringBuilder();
        for (String line : LINES) {
            sb.append(line).append('\n');
        }
        return sb.toString();
    }

    static synchronized void clear() {
        LINES.clear();
    }
}
