package com.tiagosalviatto.xadrez;

import java.nio.charset.StandardCharsets;

/**
 * Read-only NFC Forum Type 4 Tag (mapping version 2.0) with a single NDEF file
 * that holds one URI record.
 *
 * Pure Java on purpose (no android.* imports) so it can be tested with plain
 * javac/java: see test/Type4TagTest.java and "build.ps1 -Test".
 *
 * Not thread-safe. HostApduService calls process() on the main thread.
 */
public final class Type4Tag {

    /** NDEF Tag Application AID (mapping version 2.0). */
    static final byte[] NDEF_AID = hexToBytes("D2760000850101");
    static final int CC_FILE_ID = 0xE103;
    static final int NDEF_FILE_ID = 0xE104;
    /**
     * Size of the NDEF file (and the "max NDEF file size" in the CC), unless the
     * message needs more. The file is zero-padded up to it, so every offset the
     * CC promises can be read; NLEN still holds the real message length.
     */
    static final int DEFAULT_MAX_NDEF_SIZE = 0x0400;

    // ISO 7816-4 status words.
    static final int SW_OK = 0x9000;
    static final int SW_WRONG_LENGTH = 0x6700;
    static final int SW_SECURITY_NOT_SATISFIED = 0x6982;
    static final int SW_NO_CURRENT_EF = 0x6986;
    static final int SW_FILE_NOT_FOUND = 0x6A82;
    static final int SW_WRONG_P1P2 = 0x6A86;
    static final int SW_WRONG_OFFSET = 0x6B00;
    static final int SW_INS_NOT_SUPPORTED = 0x6D00;
    static final int SW_CLA_NOT_SUPPORTED = 0x6E00;

    private static final String HEX = "0123456789ABCDEF";

    private final byte[] ccFile;
    private final byte[] ndefFile;
    private boolean appSelected;
    private byte[] selectedFile; // null = no file selected

    public Type4Tag(String url) {
        byte[] message = ndefUriMessage(url);
        if (message.length > 0x7FFD) {
            throw new IllegalArgumentException("NDEF message too long: " + message.length + " bytes");
        }
        // Zero-padded to the size declared in the CC (Java zero-fills new arrays).
        ndefFile = new byte[Math.max(DEFAULT_MAX_NDEF_SIZE, 2 + message.length)];
        ndefFile[0] = (byte) (message.length >> 8); // NLEN, big-endian
        ndefFile[1] = (byte) message.length;
        System.arraycopy(message, 0, ndefFile, 2, message.length);

        int maxNdefSize = ndefFile.length;
        ccFile = new byte[] {
                0x00, 0x0F,                                    // CCLEN = 15
                0x20,                                          // mapping version 2.0
                0x00, (byte) 0xFF,                             // MLe: max bytes per READ BINARY
                0x00, (byte) 0xFF,                             // MLc: max bytes per UPDATE BINARY
                0x04, 0x06,                                    // NDEF File Control TLV (T=04, L=06)
                (byte) 0xE1, 0x04,                             //   NDEF file id
                (byte) (maxNdefSize >> 8), (byte) maxNdefSize, //   max NDEF file size
                0x00,                                          //   read access: free
                (byte) 0xFF                                    //   write access: none (read-only)
        };
    }

    /**
     * One NDEF message with one URI record (TNF 0x01 well-known, type "U").
     * Short record (MB|ME|SR) when the payload fits in 255 bytes, which is
     * always the case for room links; a long record otherwise.
     * The scheme is matched ignoring ASCII case ("HTTPS://" gets prefix 0x04 too),
     * so the reader always sees it in lowercase.
     */
    public static byte[] ndefUriMessage(String url) {
        if (url == null) {
            throw new IllegalArgumentException("url is null");
        }
        byte prefix = 0x00; // no abbreviation
        String rest = url;
        if (startsWithIgnoreAsciiCase(url, "https://")) {
            prefix = 0x04;
            rest = url.substring(8);
        } else if (startsWithIgnoreAsciiCase(url, "http://")) {
            prefix = 0x03;
            rest = url.substring(7);
        }
        byte[] restBytes = rest.getBytes(StandardCharsets.UTF_8);
        int payloadLength = 1 + restBytes.length;
        boolean shortRecord = payloadLength <= 255;

        // flags + type length + payload length (1 or 4 bytes) + type "U"
        int headerLength = shortRecord ? 4 : 7;
        byte[] message = new byte[headerLength + payloadLength];
        int i = 0;
        message[i++] = (byte) (shortRecord ? 0xD1 : 0xC1); // MB|ME|(SR)|TNF=0x01
        message[i++] = 0x01;                                // type length
        if (shortRecord) {
            message[i++] = (byte) payloadLength;
        } else {
            message[i++] = (byte) (payloadLength >>> 24);
            message[i++] = (byte) (payloadLength >>> 16);
            message[i++] = (byte) (payloadLength >>> 8);
            message[i++] = (byte) payloadLength;
        }
        message[i++] = 0x55; // 'U'
        message[i++] = prefix;
        System.arraycopy(restBytes, 0, message, i, restBytes.length);
        return message;
    }

    /** Handles one command APDU and returns the response APDU. Never throws. */
    public byte[] process(byte[] apdu) {
        if (apdu == null || apdu.length < 4) {
            return sw(SW_WRONG_LENGTH);
        }
        if (apdu[0] != 0x00) {
            return sw(SW_CLA_NOT_SUPPORTED);
        }
        int ins = apdu[1] & 0xFF;
        int p1 = apdu[2] & 0xFF;
        int p2 = apdu[3] & 0xFF;
        switch (ins) {
            case 0xA4:
                return select(apdu, p1, p2);
            case 0xB0:
                return readBinary(apdu, p1, p2);
            case 0xD6: // UPDATE BINARY: this tag is read-only (CC write access = FF)
                return sw(SW_SECURITY_NOT_SATISFIED);
            default:
                return sw(SW_INS_NOT_SUPPORTED);
        }
    }

    /**
     * True for SELECT by name (INS A4, P1 04): how every reader starts a session.
     * NdefHceService only swaps in a new URL at that point, never mid-read.
     */
    public static boolean isSelectByName(byte[] apdu) {
        return apdu != null && apdu.length >= 4 && (apdu[1] & 0xFF) == 0xA4 && (apdu[2] & 0xFF) == 0x04;
    }

    /** Forget the selected application/file (call when the reader goes away). */
    public void reset() {
        appSelected = false;
        selectedFile = null;
    }

    private byte[] select(byte[] apdu, int p1, int p2) {
        if (apdu.length < 5) {
            return sw(SW_WRONG_LENGTH);
        }
        int lc = apdu[4] & 0xFF;
        int dataEnd = 5 + lc;
        // Lc + data, optionally followed by a one-byte Le.
        if (apdu.length != dataEnd && apdu.length != dataEnd + 1) {
            return sw(SW_WRONG_LENGTH);
        }

        if (p1 == 0x04) { // SELECT by name (AID); P2 ignored
            if (lc != NDEF_AID.length || !regionEquals(apdu, 5, NDEF_AID)) {
                return sw(SW_FILE_NOT_FOUND);
            }
            appSelected = true;
            selectedFile = null;
            return sw(SW_OK);
        }

        if (p1 == 0x00 && (p2 == 0x0C || p2 == 0x00)) { // SELECT by file identifier
            if (lc != 2) {
                return sw(SW_WRONG_LENGTH);
            }
            if (!appSelected) {
                return sw(SW_FILE_NOT_FOUND);
            }
            int fileId = ((apdu[5] & 0xFF) << 8) | (apdu[6] & 0xFF);
            if (fileId == CC_FILE_ID) {
                selectedFile = ccFile;
                return sw(SW_OK);
            }
            if (fileId == NDEF_FILE_ID) {
                selectedFile = ndefFile;
                return sw(SW_OK);
            }
            return sw(SW_FILE_NOT_FOUND);
        }

        return sw(SW_WRONG_P1P2);
    }

    private byte[] readBinary(byte[] apdu, int p1, int p2) {
        if (apdu.length != 5) { // short APDU: header + Le, nothing else
            return sw(SW_WRONG_LENGTH);
        }
        if (selectedFile == null) {
            return sw(SW_NO_CURRENT_EF);
        }
        int offset = (p1 << 8) | p2;
        if (offset >= selectedFile.length) {
            return sw(SW_WRONG_OFFSET);
        }
        int le = apdu[4] & 0xFF;
        if (le == 0) {
            le = 256;
        }
        int count = Math.min(le, selectedFile.length - offset);
        byte[] response = new byte[count + 2];
        System.arraycopy(selectedFile, offset, response, 0, count);
        response[count] = (byte) 0x90;
        response[count + 1] = 0x00;
        return response;
    }

    /**
     * ASCII-only case folding on purpose: String.regionMatches(true, ...) would
     * also treat U+017F (long s) as 's'.
     */
    private static boolean startsWithIgnoreAsciiCase(String s, String lowercasePrefix) {
        if (s.length() < lowercasePrefix.length()) {
            return false;
        }
        for (int i = 0; i < lowercasePrefix.length(); i++) {
            char c = s.charAt(i);
            if (c >= 'A' && c <= 'Z') {
                c = (char) (c + ('a' - 'A'));
            }
            if (c != lowercasePrefix.charAt(i)) {
                return false;
            }
        }
        return true;
    }

    private static boolean regionEquals(byte[] data, int offset, byte[] expected) {
        if (data.length < offset + expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if (data[offset + i] != expected[i]) {
                return false;
            }
        }
        return true;
    }

    private static byte[] sw(int statusWord) {
        return new byte[] {(byte) (statusWord >> 8), (byte) statusWord};
    }

    /** "00 A4 04 00" style hex, for logs and tests. */
    static String hex(byte[] bytes) {
        if (bytes == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(bytes.length * 3);
        for (int i = 0; i < bytes.length; i++) {
            if (i > 0) {
                sb.append(' ');
            }
            sb.append(HEX.charAt((bytes[i] >> 4) & 0x0F)).append(HEX.charAt(bytes[i] & 0x0F));
        }
        return sb.toString();
    }

    /** Parses hex, spaces allowed: "00 A4 04 00" or "00A40400". */
    static byte[] hexToBytes(String hex) {
        String s = hex.replace(" ", "");
        if (s.length() % 2 != 0) {
            throw new IllegalArgumentException("odd number of hex digits: " + hex);
        }
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) {
            int hi = Character.digit(s.charAt(2 * i), 16);
            int lo = Character.digit(s.charAt(2 * i + 1), 16);
            if (hi < 0 || lo < 0) {
                throw new IllegalArgumentException("not hex: " + hex);
            }
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }
}
