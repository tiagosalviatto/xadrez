package com.tiagosalviatto.arcade;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Plain-Java test for Type4Tag (no JUnit, no Android). Run: .\build.ps1 -Test
 * Any failure throws AssertionError, so the JVM exits with a non-zero code.
 */
public final class Type4TagTest {

    private static final String DEFAULT_URL = "https://tiagosalviatto.github.io/xadrez/arcade/?room=TEST01";
    private static final String CC_FOR_SMALL_TAG = "00 0F 20 00 FF 00 FF 04 06 E1 04 04 00 00 FF";

    private static int checks = 0;

    public static void main(String[] args) {
        testNdefEncoding();
        testReaderSequence();
        testDefaultRoomUrlRoundTrip();
        testLongUrls();
        testPaddedNdefFile();
        testSelectByNameDetection();
        testErrors();
        System.out.println("ALL PASSED (" + checks + " checks)");
    }

    // --- NDEF message bytes, checked against hand-written expectations ------

    private static void testNdefEncoding() {
        expectBytes("https:// uses prefix 0x04",
                h("D1 01 06 55 04 61 2E 62 2F 63"), Type4Tag.ndefUriMessage("https://a.b/c"));
        expectBytes("http:// uses prefix 0x03",
                h("D1 01 04 55 03 78 2E 79"), Type4Tag.ndefUriMessage("http://x.y"));
        expectBytes("other schemes use prefix 0x00 and keep the whole string",
                h("D1 01 08 55 00 67 65 6F 3A 31 2C 32"), Type4Tag.ndefUriMessage("geo:1,2"));
        expectBytes("non-ASCII is UTF-8",
                h("D1 01 06 55 04 C3 A9 2E 62 72"), Type4Tag.ndefUriMessage("https://\u00e9.br"));

        // Scheme case does not matter; the reader always gets it lowercase (via the prefix).
        expectBytes("HTTPS:// uses prefix 0x04",
                h("D1 01 06 55 04 61 2E 62 2F 63"), Type4Tag.ndefUriMessage("HTTPS://a.b/c"));
        expectBytes("HtTpS:// uses prefix 0x04",
                h("D1 01 06 55 04 61 2E 62 2F 63"), Type4Tag.ndefUriMessage("HtTpS://a.b/c"));
        expectBytes("HTTP:// uses prefix 0x03",
                h("D1 01 04 55 03 78 2E 79"), Type4Tag.ndefUriMessage("HTTP://x.y"));
        expectBytes("only ASCII case folds: U+017F (long s) is not an 's'",
                h("D1 01 0B 55 00 68 74 74 70 C5 BF 3A 2F 2F 78"), Type4Tag.ndefUriMessage("http\u017f://x"));
        expectEquals("uppercase scheme decodes as lowercase",
                "https://a.b/c", decodeUri(Type4Tag.ndefUriMessage("HTTPS://a.b/c")));
    }

    // --- The exact sequence an NFC Forum / iOS reader sends ------------------

    private static void testReaderSequence() {
        Type4Tag tag = new Type4Tag("https://a.b/c");
        String ndefFile = "00 0A D1 01 06 55 04 61 2E 62 2F 63";

        expectApdu(tag, "SELECT NDEF app (with Le)", "00 A4 04 00 07 D2 76 00 00 85 01 01 00", "90 00");
        expectApdu(tag, "SELECT CC file", "00 A4 00 0C 02 E1 03", "90 00");
        expectApdu(tag, "READ BINARY CC 0..15", "00 B0 00 00 0F", CC_FOR_SMALL_TAG + " 90 00");
        expectApdu(tag, "SELECT NDEF file", "00 A4 00 0C 02 E1 04", "90 00");
        expectApdu(tag, "READ BINARY NLEN", "00 B0 00 00 02", "00 0A 90 00");
        expectApdu(tag, "READ BINARY message", "00 B0 00 02 0A", "D1 01 06 55 04 61 2E 62 2F 63 90 00");

        // Variants real readers use.
        expectApdu(tag, "READ BINARY Le=00 returns 256 bytes: message + zero padding", "00 B0 00 00 00",
                ndefFile + zeros(256 - 12) + " 90 00");
        expectApdu(tag, "READ BINARY chunk in the middle", "00 B0 00 05 03", "55 04 61 90 00");
        expectApdu(tag, "READ BINARY past the message returns the zero padding", "00 B0 00 0A 10",
                "2F 63" + zeros(14) + " 90 00");
        expectApdu(tag, "SELECT NDEF app without Le", "00 A4 04 00 07 D2 76 00 00 85 01 01", "90 00");
        expectApdu(tag, "SELECT by name resets the selected file", "00 B0 00 00 02", "69 86");
        expectApdu(tag, "SELECT NDEF app with P2=0C", "00 A4 04 0C 07 D2 76 00 00 85 01 01", "90 00");
        expectApdu(tag, "SELECT file with P2=00", "00 A4 00 00 02 E1 03", "90 00");
        expectApdu(tag, "SELECT file with trailing Le", "00 A4 00 0C 02 E1 04 00", "90 00");
        expectApdu(tag, "READ after re-select", "00 B0 00 00 02", "00 0A 90 00");
    }

    private static void testDefaultRoomUrlRoundTrip() {
        Type4Tag tag = new Type4Tag(DEFAULT_URL);
        expectApdu(tag, "default: SELECT app", "00 A4 04 00 07 D2 76 00 00 85 01 01 00", "90 00");
        expectApdu(tag, "default: SELECT NDEF", "00 A4 00 0C 02 E1 04", "90 00");
        // 51 bytes after "https://" -> payload 52 (0x34) -> message 56 (0x38).
        expectApdu(tag, "default: NLEN", "00 B0 00 00 02", "00 38 90 00");
        byte[] response = send(tag, "00 B0 00 02 38");
        expectSw("default: read message", 0x9000, response);
        byte[] message = Arrays.copyOf(response, response.length - 2);
        expectEquals("default: decoded URL", DEFAULT_URL, decodeUri(message));
    }

    private static void testLongUrls() {
        // 300 chars after https:// -> payload 301 -> long record (no SR flag).
        String url300 = "https://" + repeat('a', 300);
        byte[] m300 = Type4Tag.ndefUriMessage(url300);
        expectEquals("long record length", 308, m300.length);
        expectBytes("long record header", h("C1 01 00 00 01 2D 55 04 61"), Arrays.copyOf(m300, 9));
        expectEquals("long record decodes", url300, decodeUri(m300));

        Type4Tag tag300 = new Type4Tag(url300);
        selectFile(tag300, "E1 03");
        expectApdu(tag300, "CC keeps max size 0x0400 when the file fits", "00 B0 00 0B 02", "04 00 90 00");
        selectFile(tag300, "E1 04");
        expectApdu(tag300, "NLEN of long record", "00 B0 00 00 02", "01 34 90 00");
        expectApdu(tag300, "long record: last message byte", "00 B0 01 35 01", "61 90 00");
        expectApdu(tag300, "long record: padding right after the message", "00 B0 01 36 02", "00 00 90 00");

        // 2000 chars -> NDEF file 2010 bytes (0x07DA) > 0x0400, so the CC must grow.
        Type4Tag tag2000 = new Type4Tag("https://" + repeat('a', 2000));
        selectFile(tag2000, "E1 03");
        expectApdu(tag2000, "CC max size grows to the file size", "00 B0 00 0B 02", "07 DA 90 00");
        selectFile(tag2000, "E1 04");
        byte[] big = send(tag2000, "00 B0 00 00 00");
        expectSw("Le=00 on a big file", 0x9000, big);
        expectEquals("Le=00 means 256 bytes", 256 + 2, big.length);
        expectApdu(tag2000, "big file: last byte is the message (no padding needed)", "00 B0 07 D9 01", "61 90 00");
        expectApdu(tag2000, "big file: offset == declared size", "00 B0 07 DA 01", "6B 00");
        expectEquals("big file: whole declared size is readable", 0x07DA, readWholeNdefFile(tag2000, 0x07DA).length);
    }

    // --- The CC promises 0x0400 bytes: every one of them must be readable -----

    private static void testPaddedNdefFile() {
        Type4Tag tag = new Type4Tag("https://a.b/c");
        selectFile(tag, "E1 03");
        byte[] cc = send(tag, "00 B0 00 00 0F");
        expectSw("padded: read CC", 0x9000, cc);
        int declared = ((cc[11] & 0xFF) << 8) | (cc[12] & 0xFF);
        expectEquals("padded: CC declares 0x0400", 0x0400, declared);

        selectFile(tag, "E1 04");
        byte[] file = readWholeNdefFile(tag, declared);
        expectEquals("padded: file is exactly the declared size", declared, file.length);
        expectBytes("padded: NLEN still holds the real message length", h("00 0A"), Arrays.copyOf(file, 2));
        expectBytes("padded: message right after NLEN",
                h("D1 01 06 55 04 61 2E 62 2F 63"), Arrays.copyOfRange(file, 2, 12));
        boolean allZero = true;
        for (int i = 12; i < file.length; i++) {
            allZero &= file[i] == 0;
        }
        expectTrue("padded: everything after the message is zero", allZero);

        expectApdu(tag, "padded: last declared byte", "00 B0 03 FF 01", "00 90 00");
        expectApdu(tag, "padded: read crossing the declared end is capped", "00 B0 03 FE 10", "00 00 90 00");
        expectApdu(tag, "padded: offset == declared size", "00 B0 04 00 01", "6B 00");

        // Same for the room link the app serves by default.
        Type4Tag room = new Type4Tag(DEFAULT_URL);
        selectFile(room, "E1 04");
        byte[] roomFile = readWholeNdefFile(room, 0x0400);
        expectBytes("padded room link: NLEN", h("00 38"), Arrays.copyOf(roomFile, 2));
        expectEquals("padded room link: decodes", DEFAULT_URL, decodeUri(Arrays.copyOfRange(roomFile, 2, 2 + 0x38)));
    }

    // --- NdefHceService rebuilds the tag only on SELECT by name ---------------

    private static void testSelectByNameDetection() {
        expectTrue("SELECT NDEF app is SELECT by name",
                Type4Tag.isSelectByName(h("00 A4 04 00 07 D2 76 00 00 85 01 01 00")));
        expectTrue("SELECT by name with P2=0C", Type4Tag.isSelectByName(h("00 A4 04 0C 07 D2 76 00 00 85 01 01")));
        expectTrue("SELECT other AID is still SELECT by name",
                Type4Tag.isSelectByName(h("00 A4 04 00 07 A0 00 00 00 03 10 10")));
        expectTrue("SELECT file is not", !Type4Tag.isSelectByName(h("00 A4 00 0C 02 E1 04")));
        expectTrue("READ BINARY is not", !Type4Tag.isSelectByName(h("00 B0 00 00 02")));
        expectTrue("UPDATE BINARY is not", !Type4Tag.isSelectByName(h("00 D6 04 00 01 00")));
        expectTrue("null is not", !Type4Tag.isSelectByName(null));
        expectTrue("3 bytes is not", !Type4Tag.isSelectByName(h("00 A4 04")));
    }

    // --- Error handling: never throw, always a status word -------------------

    private static void testErrors() {
        Type4Tag tag = new Type4Tag("https://a.b/c");

        expectApdu(tag, "READ BINARY before any SELECT", "00 B0 00 00 0F", "69 86");
        expectApdu(tag, "SELECT CC before SELECT app", "00 A4 00 0C 02 E1 03", "6A 82");
        expectApdu(tag, "SELECT other AID", "00 A4 04 00 07 A0 00 00 00 03 10 10", "6A 82");

        expectApdu(tag, "SELECT app", "00 A4 04 00 07 D2 76 00 00 85 01 01 00", "90 00");
        expectApdu(tag, "READ BINARY with app but no file", "00 B0 00 00 0F", "69 86");
        expectApdu(tag, "SELECT unknown file", "00 A4 00 0C 02 E1 05", "6A 82");
        expectApdu(tag, "SELECT file, unsupported P1/P2", "00 A4 02 0C 02 E1 04", "6A 86");
        expectApdu(tag, "SELECT file with Lc=3", "00 A4 00 0C 03 E1 04 00", "67 00");

        selectFile(tag, "E1 04");
        expectApdu(tag, "offset == file size (0x0400)", "00 B0 04 00 01", "6B 00");
        expectApdu(tag, "offset far past the end", "00 B0 7F FF 01", "6B 00");
        expectApdu(tag, "READ BINARY without Le", "00 B0 00 00", "67 00");
        expectApdu(tag, "READ BINARY with extra bytes", "00 B0 00 00 02 00", "67 00");
        expectApdu(tag, "UPDATE BINARY (read-only tag): security status not satisfied",
                "00 D6 00 00 02 00 00", "69 82");
        expectApdu(tag, "UPDATE BINARY NLEN (read-only tag)", "00 D6 00 00 02 00 05", "69 82");
        expectApdu(tag, "READ after refused UPDATE: NLEN unchanged", "00 B0 00 00 02", "00 0A 90 00");
        expectApdu(tag, "unknown INS", "00 CA 00 00 00", "6D 00");
        expectApdu(tag, "bad CLA", "80 A4 04 00 07 D2 76 00 00 85 01 01", "6E 00");
        expectApdu(tag, "garbage FF FF FF FF", "FF FF FF FF", "6E 00");

        selectFile(tag, "E1 03");
        expectApdu(tag, "CC offset == 15", "00 B0 00 0F 01", "6B 00");

        expectBytes("null APDU", h("67 00"), tag.process(null));
        expectBytes("empty APDU", h("67 00"), tag.process(new byte[0]));
        expectApdu(tag, "1-byte APDU", "00", "67 00");
        expectApdu(tag, "2-byte APDU", "00 A4", "67 00");
        expectApdu(tag, "SELECT without Lc", "00 A4 04 00", "67 00");
        expectApdu(tag, "SELECT with truncated AID", "00 A4 04 00 07 D2 76", "67 00");
        expectApdu(tag, "SELECT with Lc bigger than data", "00 A4 04 00 FF D2 76 00 00 85 01 01", "67 00");
        expectApdu(tag, "SELECT with too many bytes", "00 A4 04 00 07 D2 76 00 00 85 01 01 00 00", "67 00");

        tag.reset();
        expectApdu(tag, "READ BINARY after reset()", "00 B0 00 00 02", "69 86");
        expectApdu(tag, "SELECT file after reset()", "00 A4 00 0C 02 E1 04", "6A 82");

        boolean threw = false;
        try {
            Type4Tag.ndefUriMessage(null);
        } catch (IllegalArgumentException expected) {
            threw = true;
        }
        expectTrue("ndefUriMessage(null) throws IllegalArgumentException", threw);
    }

    // --- Helpers --------------------------------------------------------------

    private static void selectFile(Type4Tag tag, String fileIdHex) {
        expectApdu(tag, "SELECT app", "00 A4 04 00 07 D2 76 00 00 85 01 01 00", "90 00");
        expectApdu(tag, "SELECT file " + fileIdHex, "00 A4 00 0C 02 " + fileIdHex, "90 00");
    }

    /** Reads [0, size) of the selected file in 255-byte chunks (MLe in the CC). */
    private static byte[] readWholeNdefFile(Type4Tag tag, int size) {
        byte[] out = new byte[size];
        int offset = 0;
        while (offset < size) {
            int le = Math.min(0xFF, size - offset);
            byte[] r = tag.process(new byte[] {0x00, (byte) 0xB0, (byte) (offset >> 8), (byte) offset, (byte) le});
            expectSw("chunk at offset " + offset, 0x9000, r);
            expectEquals("chunk length at offset " + offset, le + 2, r.length);
            System.arraycopy(r, 0, out, offset, le);
            offset += le;
        }
        return out;
    }

    private static String zeros(int n) {
        StringBuilder sb = new StringBuilder(n * 3);
        for (int i = 0; i < n; i++) {
            sb.append(" 00");
        }
        return sb.toString();
    }

    /** Minimal decoder for one URI record, independent of the encoder. */
    private static String decodeUri(byte[] message) {
        int flags = message[0] & 0xFF;
        expectTrue("record has MB and ME", (flags & 0xC0) == 0xC0);
        expectTrue("TNF is well-known (1)", (flags & 0x07) == 0x01);
        expectTrue("no ID field", (flags & 0x08) == 0);
        expectTrue("type length is 1", message[1] == 0x01);
        int i = 2;
        int payloadLength;
        if ((flags & 0x10) != 0) {
            payloadLength = message[i++] & 0xFF;
        } else {
            payloadLength = ((message[i] & 0xFF) << 24) | ((message[i + 1] & 0xFF) << 16)
                    | ((message[i + 2] & 0xFF) << 8) | (message[i + 3] & 0xFF);
            i += 4;
        }
        expectTrue("type is 'U'", message[i++] == 0x55);
        expectEquals("payload fills the message", message.length - i, payloadLength);
        int prefix = message[i++] & 0xFF;
        String rest = new String(message, i, payloadLength - 1, StandardCharsets.UTF_8);
        if (prefix == 0x04) {
            return "https://" + rest;
        }
        if (prefix == 0x03) {
            return "http://" + rest;
        }
        expectEquals("unexpected URI prefix", 0, prefix);
        return rest;
    }

    private static byte[] send(Type4Tag tag, String apduHex) {
        return tag.process(h(apduHex));
    }

    private static void expectApdu(Type4Tag tag, String what, String apduHex, String expectedHex) {
        byte[] actual;
        try {
            actual = send(tag, apduHex);
        } catch (RuntimeException e) {
            throw new AssertionError(what + ": process() threw " + e, e);
        }
        expectBytes(what + "  [" + apduHex + "]", h(expectedHex), actual);
    }

    private static void expectSw(String what, int expectedSw, byte[] response) {
        checks++;
        int n = response.length;
        int actualSw = n < 2 ? -1 : ((response[n - 2] & 0xFF) << 8) | (response[n - 1] & 0xFF);
        if (actualSw != expectedSw) {
            throw new AssertionError(what + ": expected SW " + Integer.toHexString(expectedSw)
                    + ", got " + Type4Tag.hex(response));
        }
    }

    private static void expectBytes(String what, byte[] expected, byte[] actual) {
        checks++;
        if (!Arrays.equals(expected, actual)) {
            throw new AssertionError(what
                    + "\n  expected: " + Type4Tag.hex(expected)
                    + "\n  actual:   " + Type4Tag.hex(actual));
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

    private static byte[] h(String hex) {
        return Type4Tag.hexToBytes(hex);
    }

    private static String repeat(char c, int n) {
        char[] chars = new char[n];
        Arrays.fill(chars, c);
        return new String(chars);
    }
}
