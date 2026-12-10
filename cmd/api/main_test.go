package main

import "testing"

func TestGRPCTarget(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{input: ":9092", want: "passthrough:///127.0.0.1:9092"},
		{input: "0.0.0.0:9092", want: "passthrough:///127.0.0.1:9092"},
		{input: "localhost:9092", want: "passthrough:///localhost:9092"},
		{input: "dns:///catalog:9092", want: "dns:///catalog:9092"},
	}
	for _, test := range tests {
		if got := grpcTarget(test.input); got != test.want {
			t.Errorf("grpcTarget(%q) = %q, want %q", test.input, got, test.want)
		}
	}
}
