package mail

import (
	"io"
	"mime"
	"mime/quotedprintable"
	netmail "net/mail"
	"strings"
	"testing"
	"time"
)

func TestBuildEmail(t *testing.T) {
	from, err := netmail.ParseAddress("AgriNode <alerts@agrinode.it>")
	if err != nil {
		t.Fatal(err)
	}
	msg := Message{
		Subject: "[AgriNode] Frost at Südhang",
		Body:    "Temperature is -0.4 °C.\nSecond line.\n",
	}

	raw, err := buildEmail(from, "farmer@example.com", msg, time.Date(2026, 12, 5, 4, 15, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}

	// Parsing it back proves the headers and encoding are well-formed.
	parsed, err := netmail.ReadMessage(strings.NewReader(string(raw)))
	if err != nil {
		t.Fatalf("message does not parse: %v", err)
	}
	subject, err := new(mime.WordDecoder).DecodeHeader(parsed.Header.Get("Subject"))
	if err != nil {
		t.Fatal(err)
	}
	if subject != msg.Subject {
		t.Errorf("subject = %q, want %q", subject, msg.Subject)
	}
	if got := parsed.Header.Get("To"); got != "<farmer@example.com>" {
		t.Errorf("to = %q", got)
	}
	if got := parsed.Header.Get("From"); !strings.Contains(got, "alerts@agrinode.it") {
		t.Errorf("from = %q", got)
	}
	if got := parsed.Header.Get("Message-ID"); !strings.HasSuffix(got, "@agrinode.it>") {
		t.Errorf("message-id = %q", got)
	}
	body, err := io.ReadAll(quotedprintable.NewReader(parsed.Body))
	if err != nil {
		t.Fatal(err)
	}
	if want := "Temperature is -0.4 °C.\r\nSecond line.\r\n"; string(body) != want {
		t.Errorf("body = %q, want %q", body, want)
	}
}

func TestBuildEmailRejectsHeaderInjection(t *testing.T) {
	from := &netmail.Address{Address: "alerts@agrinode.it"}
	if _, err := buildEmail(from, "a@example.com", Message{Subject: "x\r\nBcc: evil@example.com"}, time.Now()); err == nil {
		t.Error("subject with a line break was accepted")
	}
	if _, err := buildEmail(from, "a@example.com\r\nBcc: evil@example.com", Message{Subject: "x"}, time.Now()); err == nil {
		t.Error("recipient with a line break was accepted")
	}
}
