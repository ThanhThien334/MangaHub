package chat

import (
	"strings"
	"testing"
)

func TestValidateMessage(t *testing.T) {
	tests := []struct {
		name  string
		input InboundMessage
		want  string
	}{
		{name: "valid and trimmed", input: InboundMessage{Type: "chat", Room: "general", Text: "  hello  "}, want: "hello"},
		{name: "wrong type", input: InboundMessage{Type: "system", Room: "general", Text: "hello"}},
		{name: "wrong room", input: InboundMessage{Type: "chat", Room: "other", Text: "hello"}},
		{name: "blank", input: InboundMessage{Type: "chat", Room: "general", Text: "  "}},
		{name: "control character", input: InboundMessage{Type: "chat", Room: "general", Text: "line\nbreak"}},
		{name: "too long", input: InboundMessage{Type: "chat", Room: "general", Text: strings.Repeat("界", 501)}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			text, code, _ := validateMessage(test.input, "general")
			if test.want != "" {
				if code != "" || text != test.want {
					t.Fatalf("result = %q, %q", text, code)
				}
				return
			}
			if code == "" {
				t.Fatalf("invalid message accepted: %q", text)
			}
		})
	}
}

func TestRoomAndConnectionLimits(t *testing.T) {
	hub := NewHub()
	reservations := make([]*Reservation, 0, maxRoomConnections)
	for i := 0; i < maxRoomConnections; i++ {
		reservation, ok := hub.Reserve("general")
		if !ok {
			t.Fatalf("reservation %d rejected", i)
		}
		reservations = append(reservations, reservation)
	}
	if _, ok := hub.Reserve("general"); ok {
		t.Fatal("reservation over room limit succeeded")
	}
	hub.Cancel(reservations[0])
	if _, ok := hub.Reserve("general"); !ok {
		t.Fatal("reservation after cancellation was rejected")
	}
	hub.Close()
}
