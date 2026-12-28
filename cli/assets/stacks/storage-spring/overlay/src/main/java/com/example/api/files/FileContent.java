package com.example.api.files;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** What a file may be and be called: the name and the type the client sends are only claims. */
final class FileContent {

    /** How many bytes "typeOf" looks at. */
    static final int HEAD_BYTES = 12;

    private FileContent() {}

    private static boolean starts(byte[] head, int at, int... expected) {
        if (head.length < at + expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if ((head[at + i] & 0xff) != expected[i]) {
                return false;
            }
        }
        return true;
    }

    /** By the first bytes; null when it is none of the accepted kinds. */
    static String typeOf(byte[] head) {
        if (starts(head, 0, 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n')) {
            return "image/png";
        }
        if (starts(head, 0, 0xff, 0xd8, 0xff)) {
            return "image/jpeg";
        }
        if (starts(head, 0, 'R', 'I', 'F', 'F') && starts(head, 8, 'W', 'E', 'B', 'P')) {
            return "image/webp";
        }
        return starts(head, 0, '%', 'P', 'D', 'F', '-') ? "application/pdf" : null;
    }

    /** Control characters, and the ones that make a name read backwards ("gnp.exe"). */
    private static boolean hidden(int c) {
        return Character.isISOControl(c)
                || c == 0x200e
                || c == 0x200f
                || (c >= 0x202a && c <= 0x202e)
                || (c >= 0x2066 && c <= 0x2069);
    }

    /** The name to show and to offer at download, never used as a path; null when it is refused. */
    static String cleanName(String value) {
        if (value == null) {
            return null;
        }
        int[] shown = value.codePoints()
                .filter(c -> !hidden(c))
                .map(c -> c == '/' || c == '\\' ? '_' : c)
                .toArray();
        String name = new String(shown, 0, shown.length).strip();
        boolean refused = name.isEmpty() || name.equals(".") || name.equals("..") || name.length() > 255;
        return refused ? null : name;
    }

    /** The Content-Disposition of a download, with the name in both forms of RFC 6266. */
    static String attachment(String name) {
        char[] plain = name.toCharArray();
        for (int i = 0; i < plain.length; i++) {
            if (plain[i] < ' ' || plain[i] > '~' || "\"\\%".indexOf(plain[i]) >= 0) {
                plain[i] = '_';
            }
        }
        String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
        return "attachment; filename=\"" + new String(plain) + "\"; filename*=UTF-8''" + encoded;
    }

    /** The first bytes of a file, kept while it arrives. */
    static byte[] grow(byte[] head, byte[] chunk, int length) {
        int added = Math.min(length, HEAD_BYTES - head.length);
        byte[] grown = Arrays.copyOf(head, head.length + added);
        System.arraycopy(chunk, 0, grown, head.length, added);
        return grown;
    }
}
