package com.tiagosalviatto.arcade;

/**
 * Plain-Java test for UrlRules (no JUnit, no Android). Run: .\build.ps1 -Test
 * Any failure throws AssertionError, so the JVM exits with a non-zero code.
 */
public final class UrlRulesTest {

    private static final String GAME = "https://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M";
    private static final String LAN = "http://192.168.6.117:8123/?room=K7XQ2M";

    private static int checks = 0;

    public static void main(String[] args) {
        testAccepted();
        testNormalisation();
        testInvisibleAndControlCharacters();
        testSchemeAndHost();
        testAllowlist();
        testArcadePaths();
        testRoomCode();
        System.out.println("ALL PASSED (" + checks + " checks)");
    }

    private static void testAccepted() {
        accept("game URL", GAME, GAME);
        accept("game URL via index.html",
                "https://tiagosalviatto.github.io/xadrez/arcade/index.html?room=K7XQ2M",
                "https://tiagosalviatto.github.io/xadrez/arcade/index.html?room=K7XQ2M");
        accept("game URL, other params around room",
                "https://tiagosalviatto.github.io/xadrez/arcade/?net&room=ABCDEF&x=1",
                "https://tiagosalviatto.github.io/xadrez/arcade/?net&room=ABCDEF&x=1");
        accept("LAN URL", LAN, LAN);
        accept("LAN URL without path", "http://192.168.6.117:8123?room=K7XQ2M", "http://192.168.6.117:8123?room=K7XQ2M");
        accept("localhost", "http://localhost:8123/?room=K7XQ2M", "http://localhost:8123/?room=K7XQ2M");
        accept("127.0.0.1", "http://127.0.0.1:8123/?room=K7XQ2M", "http://127.0.0.1:8123/?room=K7XQ2M");
        accept("10/8", "http://10.0.0.5/?room=K7XQ2M", "http://10.0.0.5/?room=K7XQ2M");
        reject("10/8, other path", "http://10.0.0.5/jogo/?room=K7XQ2M", "Caminho");
        accept("172.16/12 low end", "http://172.16.0.1/?room=K7XQ2M", "http://172.16.0.1/?room=K7XQ2M");
        accept("172.16/12 high end", "http://172.31.255.255/?room=K7XQ2M", "http://172.31.255.255/?room=K7XQ2M");
        accept("https on LAN", "https://192.168.0.10:8443/?room=K7XQ2M", "https://192.168.0.10:8443/?room=K7XQ2M");
        accept("*.local name", "http://meu-pc.local:8123/?room=K7XQ2M", "http://meu-pc.local:8123/?room=K7XQ2M");
        accept("port 65535", "http://localhost:65535/?room=K7XQ2M", "http://localhost:65535/?room=K7XQ2M");
    }

    private static void testNormalisation() {
        accept("uppercase HTTPS is accepted and lowercased",
                "HTTPS://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M", GAME);
        accept("mixed-case scheme and host are lowercased",
                "HtTpS://TiagoSalviatto.GitHub.IO/xadrez/arcade/?room=K7XQ2M", GAME);
        accept("uppercase HTTP on LAN", "HTTP://192.168.6.117:8123/?room=K7XQ2M", LAN);
        accept("surrounding spaces, tabs and newlines are trimmed", " \t" + GAME + "\n ", GAME);
        expectTrue("path case is kept (not lowercased)",
                !UrlRules.check("https://tiagosalviatto.github.io/XADREZ/ARCADE/?room=K7XQ2M").ok());

        // Type4Tag serves the normalised URL with the https prefix byte.
        String served = UrlRules.check("HTTPS://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M").url;
        expectEquals("normalised URL encodes with prefix 0x04", 0x04, Type4Tag.ndefUriMessage(served)[4] & 0xFF);
        String servedLan = UrlRules.check("HTTP://192.168.6.117:8123/?room=K7XQ2M").url;
        expectEquals("normalised LAN URL encodes with prefix 0x03", 0x03, Type4Tag.ndefUriMessage(servedLan)[4] & 0xFF);
    }

    private static void testInvisibleAndControlCharacters() {
        reject("NBSP at the end (trim() keeps it)", GAME + " ", "U+00A0");
        reject("NBSP inside", "https://tiagosalviatto.github.io/xad rez/?room=K7XQ2M", "U+00A0");
        reject("tab inside", "https://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M\t&x=1", "tab");
        reject("space inside", "https://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M &x=1", "espaço");
        reject("newline inside", "https://tiagosalviatto.github.io/xadrez/arcade/\n?room=K7XQ2M", "quebra de linha");
        reject("zero-width space", "https://tiagosalviatto.github.io​/xadrez/arcade/?room=K7XQ2M", "U+200B");
        reject("zero-width joiner", "https://tiagosalviatto.github.io/xadrez/arcade/?room=K7X‍Q2M", "U+200D");
        reject("BOM / zero-width no-break space", "﻿" + GAME, "U+FEFF");
        reject("U+FFFD from a broken %-escape", GAME + "&x=�", "U+FFFD");
        reject("DEL (0x7F)", GAME + "\u007F", "U+007F");
        reject("accented letter", "https://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M&n=é", "U+00E9");
        reject("backslash", "https://evil.com\\@tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M", "barra invertida");
        reject("null", null, "Nenhuma URL");
        reject("empty", "", "Nenhuma URL");
        reject("only spaces", "   \t ", "Nenhuma URL");
        reject("too long", GAME + "&x=" + repeat('a', UrlRules.MAX_LENGTH), "longa demais");
    }

    private static void testSchemeAndHost() {
        // "http://x" is 8 chars: it must not be refused for being short, only by the allowlist.
        reject("http://x is refused by the allowlist, not by its length", "http://x", "Endereço não permitido: x");
        reject("http://x?room=... too", "http://x/?room=K7XQ2M", "Endereço não permitido: x");
        reject("http:// with no host", "http://", "Falta o endereço");
        reject("https:// with no host", "https:///?room=K7XQ2M", "Falta o endereço");
        reject("no scheme", "tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M", "precisa começar");
        reject("javascript: scheme", "javascript:alert(1)", "precisa começar");
        reject("intent: scheme", "intent://x#Intent;end", "precisa começar");
        reject("ftp scheme", "ftp://192.168.0.1/?room=K7XQ2M", "precisa começar");
        reject("single slash", "https:/tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M", "precisa começar");
        reject("userinfo trick", "https://tiagosalviatto.github.io@evil.com/xadrez/arcade/?room=K7XQ2M", "usuário/senha");
        reject("IPv6", "http://[::1]:8123/?room=K7XQ2M", "IPv6");
        reject("empty port", "http://localhost:/?room=K7XQ2M", "Porta inválida");
        reject("port 0", "http://localhost:0/?room=K7XQ2M", "Porta inválida");
        reject("port too big", "http://localhost:65536/?room=K7XQ2M", "Porta inválida");
        reject("port not a number", "http://localhost:80a/?room=K7XQ2M", "Porta inválida");
        reject("fragment", GAME + "#x", "#");
    }

    private static void testAllowlist() {
        reject("evil.com", "https://evil.com/?room=K7XQ2M", "Endereço não permitido: evil.com");
        reject("evil.com with game path", "https://evil.com/xadrez/arcade/?room=K7XQ2M", "não permitido");
        reject("game host as a subdomain of evil.com",
                "https://tiagosalviatto.github.io.evil.com/xadrez/arcade/?room=K7XQ2M", "não permitido");
        reject("other github.io user", "https://evil.github.io/xadrez/arcade/?room=K7XQ2M", "não permitido");
        reject("game host in the path", "https://evil.com/tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M",
                "não permitido");
        reject("game over http", "http://tiagosalviatto.github.io/xadrez/arcade/?room=K7XQ2M", "https://");
        reject("game with a port", "https://tiagosalviatto.github.io:443/xadrez/arcade/?room=K7XQ2M", "porta");
        reject("game, other path", "https://tiagosalviatto.github.io/outro/?room=K7XQ2M", "Caminho");
        reject("game, path without trailing slash", "https://tiagosalviatto.github.io/xadrez/arcade?room=K7XQ2M",
                "Caminho");
        reject("game, deeper path", "https://tiagosalviatto.github.io/xadrez/arcade/x/?room=K7XQ2M", "Caminho");
        reject("public IPv4", "http://8.8.8.8/?room=K7XQ2M", "não permitido");
        reject("172.15.x is not private", "http://172.15.0.1/?room=K7XQ2M", "não permitido");
        reject("172.32.x is not private", "http://172.32.0.1/?room=K7XQ2M", "não permitido");
        reject("192.169.x is not private", "http://192.169.0.1/?room=K7XQ2M", "não permitido");
        reject("127.0.0.2 is not on the list", "http://127.0.0.2/?room=K7XQ2M", "não permitido");
        reject("leading zero (octal in browsers)", "http://010.0.0.1/?room=K7XQ2M", "não permitido");
        reject("octet > 255", "http://192.168.0.256/?room=K7XQ2M", "não permitido");
        reject("short IPv4 form", "http://192.168.1/?room=K7XQ2M", "não permitido");
        reject("hex IPv4", "http://0xC0.0xA8.0.1/?room=K7XQ2M", "não permitido");
        reject("trailing dot", "http://192.168.0.1./?room=K7XQ2M", "não permitido");
        reject("private IP as a subdomain", "http://192.168.0.1.evil.com/?room=K7XQ2M", "não permitido");
        reject("localhost as a subdomain", "http://localhost.evil.com/?room=K7XQ2M", "não permitido");
        reject("bare .local", "http://.local/?room=K7XQ2M", "não permitido");
        reject(".local with a bad label", "http://-x.local/?room=K7XQ2M", "não permitido");
        reject("localhost. (trailing dot)", "http://localhost./?room=K7XQ2M", "não permitido");

        // LAN: only the game's own page, never another page on a LAN device.
        reject("router admin page on LAN", "http://192.168.1.1/apply.cgi?action=reboot&room=K7XQ2M", "Caminho");
        reject("cgi path on LAN", "http://192.168.0.1/cgi-bin/reboot?x=1&room=K7XQ2M", "Caminho");
        reject("dev page on LAN", "http://192.168.6.117:8123/dev/duo.html?room=K7XQ2M", "Caminho");
        reject("deeper repo path on LAN", "http://localhost:8123/xadrez/arcade/x/?room=K7XQ2M", "Caminho");
        accept("LAN /index.html", "http://192.168.6.117:8123/index.html?room=K7XQ2M",
                "http://192.168.6.117:8123/index.html?room=K7XQ2M");
        accept("LAN repo folder", "http://localhost:8123/xadrez/arcade/?room=K7XQ2M",
                "http://localhost:8123/xadrez/arcade/?room=K7XQ2M");
        accept("LAN root with extra game flag", "http://192.168.6.117:8123/?portrait&room=K7XQ2M",
                "http://192.168.6.117:8123/?portrait&room=K7XQ2M");

        expectTrue("isPrivateIpv4 10.255.255.255", UrlRules.isPrivateIpv4("10.255.255.255"));
        expectTrue("isPrivateIpv4 0.0.0.0 is not", !UrlRules.isPrivateIpv4("0.0.0.0"));
        expectTrue("isPrivateIpv4 1000.0.0.1 is not", !UrlRules.isPrivateIpv4("1000.0.0.1"));
    }

    /** This app serves only the arcade: never the chess or axis games (same host), never another page. */
    private static void testArcadePaths() {
        expectEquals("GAME_PATH", "/xadrez/arcade/", UrlRules.GAME_PATH);
        reject("chess game", "https://tiagosalviatto.github.io/xadrez/?room=K7XQ2M", "Caminho");
        reject("chess game via index.html", "https://tiagosalviatto.github.io/xadrez/index.html?room=K7XQ2M",
                "Caminho");
        reject("chess game on LAN", "http://192.168.0.10:8000/xadrez/?room=K7XQ2M", "Caminho");
        reject("chess game through ..", "https://tiagosalviatto.github.io/xadrez/arcade/../?room=K7XQ2M", "Caminho");
        reject("axis game on the same host", "https://tiagosalviatto.github.io/axis-invaders/?room=K7XQ2M",
                "Caminho");
        reject("axis repo folder on LAN", "http://localhost:8123/axis-invaders/?room=K7XQ2M", "Caminho");
        reject("frame rate page is not an invite page",
                "https://tiagosalviatto.github.io/xadrez/arcade/medir.html?room=K7XQ2M", "Caminho");
        reject("APK is not an invite page",
                "https://tiagosalviatto.github.io/xadrez/arcade/apk/inflados.apk?room=K7XQ2M", "Caminho");
        reject("arcade as a prefix of another folder", "https://tiagosalviatto.github.io/xadrez/arcade2/?room=K7XQ2M",
                "Caminho");
        reject("arcade at the root of the host", "https://tiagosalviatto.github.io/arcade/?room=K7XQ2M", "Caminho");
        reject("root of the host", "https://tiagosalviatto.github.io/?room=K7XQ2M", "Caminho");
        accept("LAN repo folder index.html", "http://192.168.0.10:8000/xadrez/arcade/index.html?room=K7XQ2M",
                "http://192.168.0.10:8000/xadrez/arcade/index.html?room=K7XQ2M");
        accept("LAN test server (testes/servidor.mjs)", "http://127.0.0.1:8138/arcade/?room=K7XQ2M",
                "http://127.0.0.1:8138/arcade/?room=K7XQ2M");
        accept("LAN test server index.html", "http://192.168.0.10:8138/arcade/index.html?room=K7XQ2M",
                "http://192.168.0.10:8138/arcade/index.html?room=K7XQ2M");
    }

    private static void testRoomCode() {
        String base = "https://tiagosalviatto.github.io/xadrez/arcade/";
        reject("no query", base, "Falta ?room=");
        reject("query without room", base + "?net", "Falta ?room=");
        reject("room name in another case", base + "?ROOM=K7XQ2M", "Falta ?room=");
        reject("LAN URL without room", "http://192.168.6.117:8123/", "Falta ?room=");
        reject("room without value", base + "?room", "inválido");
        reject("empty room", base + "?room=", "inválido");
        reject("room too short", base + "?room=K7XQ2", "inválido");
        reject("room too long", base + "?room=K7XQ2MM", "inválido");
        reject("lowercase room", base + "?room=k7xq2m", "inválido");
        reject("room with 0", base + "?room=K7XQ0M", "inválido");
        reject("room with O", base + "?room=K7XQOM", "inválido");
        reject("room with 1", base + "?room=K7XQ1M", "inválido");
        reject("room with I", base + "?room=K7XQIM", "inválido");
        reject("room with L", base + "?room=K7XQLM", "inválido");
        reject("room %-encoded", base + "?room=K7XQ2%4D", "inválido");
        reject("the built-in default room TEST01 is not a real code", SERVICE_DEFAULT_URL, "inválido");
        reject("two room params", base + "?room=K7XQ2M&room=ABCDEF", "mais de um");
        // URLSearchParams decodes names: the game would join the first, %-encoded one.
        reject("%-encoded room name before the real one", base + "?r%6Fom=ABCDEF&room=K7XQ2M", "Nome de parâmetro com %");
        reject("%-encoded room name after the real one", base + "?room=K7XQ2M&%72oom=ABCDEF", "Nome de parâmetro com %");
        reject("%-encoded room name, lowercase code", base + "?%72oom=abcdef&room=K7XQ2M", "Nome de parâmetro com %");
        reject("%-encoded room name alone", base + "?r%6Fom=K7XQ2M", "Nome de parâmetro com %");
        reject("%-encoded room name on LAN", "http://192.168.6.117:8123/?r%6Fom=ABCDEF&room=K7XQ2M",
                "Nome de parâmetro com %");
        reject("% in another param name", base + "?room=K7XQ2M&x%20y=1", "Nome de parâmetro com %");
        accept("% in another param's value is fine", base + "?room=K7XQ2M&x=%20", base + "?room=K7XQ2M&x=%20");
        reject("room+ (decodes to \"room \", not room) leaves no room",
                base + "?room+=ABCDEF", "Falta ?room=");
        reject("%-encoded host", "https://tiagosalviatto%2Egithub.io/xadrez/arcade/?room=K7XQ2M", "não permitido");
        accept("room made of letters only", base + "?room=ABCDEF", base + "?room=ABCDEF");
        accept("room made of digits only", base + "?room=234567", base + "?room=234567");

        // Every alphabet char, in 6-char windows that wrap around.
        String a = UrlRules.ROOM_ALPHABET;
        for (int i = 0; i < a.length(); i += UrlRules.ROOM_LENGTH) {
            StringBuilder code = new StringBuilder();
            for (int j = 0; j < UrlRules.ROOM_LENGTH; j++) {
                code.append(a.charAt((i + j) % a.length()));
            }
            accept("room " + code, base + "?room=" + code, base + "?room=" + code);
        }
    }

    // NdefHceService has android imports (cannot load here), so its DEFAULT_URL is repeated.
    private static final String SERVICE_DEFAULT_URL = "https://tiagosalviatto.github.io/xadrez/arcade/?room=TEST01";

    // --- Helpers --------------------------------------------------------------

    private static void accept(String what, String input, String expectedUrl) {
        UrlRules.Result r = check(what, input);
        expectTrue(what + ": should be accepted, got " + r, r.ok());
        expectEquals(what + ": normalised URL", expectedUrl, r.url);
        expectTrue(what + ": no error", r.error == null);
    }

    private static void reject(String what, String input, String reasonContains) {
        UrlRules.Result r = check(what, input);
        expectTrue(what + ": should be rejected, got " + r, !r.ok());
        expectTrue(what + ": url is null when rejected", r.url == null);
        expectTrue(what + ": reason should mention \"" + reasonContains + "\", got: " + r.error,
                r.error != null && r.error.contains(reasonContains));
    }

    private static UrlRules.Result check(String what, String input) {
        try {
            return UrlRules.check(input);
        } catch (RuntimeException e) {
            throw new AssertionError(what + ": check() threw " + e, e);
        }
    }

    private static void expectEquals(String what, Object expected, Object actual) {
        checks++;
        if (expected == null ? actual != null : !expected.equals(actual)) {
            throw new AssertionError(what + "\n  expected: " + expected + "\n  actual:   " + actual);
        }
    }

    private static void expectTrue(String what, boolean condition) {
        checks++;
        if (!condition) {
            throw new AssertionError(what);
        }
    }

    private static String repeat(char c, int n) {
        char[] chars = new char[n];
        java.util.Arrays.fill(chars, c);
        return new String(chars);
    }
}
