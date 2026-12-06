package mail

import (
	"bytes"
	"io"
	"mime"
	"mime/quotedprintable"
	netmail "net/mail"
	"strings"
	"testing"
)

func testSMTP(t *testing.T) *SMTP {
	t.Helper()
	smtp, err := NewSMTP(SMTPConfig{Host: "smtp.example.com", From: "AgriNode <alerts@agrinode.it>"})
	if err != nil {
		t.Fatal(err)
	}
	return smtp
}

// written returns the message as it would go over the wire.
func written(t *testing.T, smtp *SMTP, to string, msg Message) string {
	t.Helper()
	m, err := smtp.build(to, msg)
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	if _, err := m.WriteTo(&buf); err != nil {
		t.Fatal(err)
	}
	return buf.String()
}

func TestMessageIsWellFormed(t *testing.T) {
	msg := Message{
		Subject: "[AgriNode] Frost at Südhang",
		Body:    "Temperature is -0.4 °C.\nSecond line.\n",
	}
	raw := written(t, testSMTP(t), "farmer@example.com", msg)

	// Parsing it back proves the headers and encoding are well-formed.
	parsed, err := netmail.ReadMessage(strings.NewReader(raw))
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
	if got := parsed.Header.Get("Auto-Submitted"); got != "auto-generated" {
		t.Errorf("auto-submitted = %q", got)
	}
	if parsed.Header.Get("Message-ID") == "" || parsed.Header.Get("Date") == "" {
		t.Error("message has no Message-ID or Date")
	}

	var body []byte
	switch encoding := parsed.Header.Get("Content-Transfer-Encoding"); encoding {
	case "quoted-printable":
		body, err = io.ReadAll(quotedprintable.NewReader(parsed.Body))
	default:
		t.Fatalf("unexpected body encoding %q", encoding)
	}
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.ReplaceAll(string(body), "\r\n", "\n"); strings.TrimSpace(got) != strings.TrimSpace(msg.Body) {
		t.Errorf("body = %q, want %q", got, msg.Body)
	}
}

func TestHeaderInjectionIsRejected(t *testing.T) {
	smtp := testSMTP(t)

	// A line break in the recipient is refused outright.
	if _, err := smtp.build("a@example.com\r\nBcc: evil@example.com", Message{Subject: "x"}); err == nil {
		t.Error("recipient with a line break was accepted")
	}

	// One in the subject must not start a header of its own.
	raw := written(t, smtp, "a@example.com", Message{Subject: "x\r\nBcc: evil@example.com", Body: "hello"})
	parsed, err := netmail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatalf("message does not parse: %v", err)
	}
	if got := parsed.Header.Get("Bcc"); got != "" {
		t.Errorf("subject smuggled in a Bcc header: %q", got)
	}
}

func TestNewSMTPRejectsBadConfig(t *testing.T) {
	if _, err := NewSMTP(SMTPConfig{From: "alerts@agrinode.it"}); err == nil {
		t.Error("config without a host was accepted")
	}
	if _, err := NewSMTP(SMTPConfig{Host: "smtp.example.com", From: "not an address"}); err == nil {
		t.Error("config with an invalid sender was accepted")
	}
}
