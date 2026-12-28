package files

import (
	"bytes"
	"net/url"
	"strings"
	"unicode"
	"unicode/utf8"
)

// headBytes is how many bytes typeOf looks at.
const headBytes = 12

// typeOf decides what a file is by its first bytes: the name and the type the client sends are only claims.
func typeOf(head []byte) string {
	switch {
	case bytes.HasPrefix(head, []byte("\x89PNG\r\n\x1a\n")):
		return "image/png"
	case bytes.HasPrefix(head, []byte("\xff\xd8\xff")):
		return "image/jpeg"
	case len(head) >= 12 && string(head[:4]) == "RIFF" && string(head[8:12]) == "WEBP":
		return "image/webp"
	case bytes.HasPrefix(head, []byte("%PDF-")):
		return "application/pdf"
	}
	return ""
}

// cleanName is the name to show and to offer at download. It is never used as a path. Empty means refused.
func cleanName(value string) string {
	if !utf8.ValidString(value) {
		return ""
	}
	name := strings.Map(func(r rune) rune {
		switch {
		// Control characters, and the ones that make a name read backwards ("gnp.exe").
		case unicode.IsControl(r), r == '\u200e', r == '\u200f', r >= '\u202a' && r <= '\u202e', r >= '\u2066' && r <= '\u2069':
			return -1
		case r == '/', r == '\\':
			return '_'
		}
		return r
	}, value)
	name = strings.TrimSpace(name)
	if name == "." || name == ".." || utf8.RuneCountInString(name) > 255 {
		return ""
	}
	return name
}

// attachment is the Content-Disposition of a download, with the name in both forms of RFC 6266.
func attachment(name string) string {
	plain := strings.Map(func(r rune) rune {
		if r < ' ' || r > '~' || strings.ContainsRune(`"\%`, r) {
			return '_'
		}
		return r
	}, name)
	encoded := strings.ReplaceAll(url.QueryEscape(name), "+", "%20")
	return `attachment; filename="` + plain + `"; filename*=UTF-8''` + encoded
}
