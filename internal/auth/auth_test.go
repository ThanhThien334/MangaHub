package auth

import (
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestPasswordHashAndCheck(t *testing.T) {
	hash, err := HashPassword("correct-horse")
	if err != nil {
		t.Fatal(err)
	}
	if hash == "correct-horse" || !CheckPassword(hash, "correct-horse") {
		t.Fatal("password hash did not verify")
	}
	if CheckPassword(hash, "wrong-password") {
		t.Fatal("wrong password was accepted")
	}
}

func TestHashPasswordRejectsTooLongPassword(t *testing.T) {
	if _, err := HashPassword(strings.Repeat("a", 73)); err != ErrPasswordTooLong {
		t.Fatalf("error = %v, want ErrPasswordTooLong", err)
	}
}

func TestTokenRoundTripAndTampering(t *testing.T) {
	secret := "test-secret"
	value, err := NewToken("user-1", "alice", secret)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := ParseToken(value, secret)
	if err != nil {
		t.Fatal(err)
	}
	if claims.Subject != "user-1" || claims.Username != "alice" || claims.ExpiresAt == nil || claims.IssuedAt == nil {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	parts := strings.Split(value, ".")
	if parts[2][0] == 'A' {
		parts[2] = "B" + parts[2][1:]
	} else {
		parts[2] = "A" + parts[2][1:]
	}
	if _, err := ParseToken(strings.Join(parts, "."), secret); err == nil {
		t.Fatal("tampered token was accepted")
	}
}

func TestParseTokenRejectsExpiredAndNoneTokens(t *testing.T) {
	secret := "test-secret"
	expired := jwt.NewWithClaims(jwt.SigningMethodHS256, Claims{
		Username: "alice",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "user-1",
			IssuedAt:  jwt.NewNumericDate(time.Now().Add(-2 * time.Hour)),
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(-time.Hour)),
		},
	})
	expiredValue, err := expired.SignedString([]byte(secret))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ParseToken(expiredValue, secret); err == nil {
		t.Fatal("expired token was accepted")
	}

	none := jwt.NewWithClaims(jwt.SigningMethodNone, Claims{
		Username: "alice",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "user-1",
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		},
	})
	noneValue, err := none.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ParseToken(noneValue, secret); err == nil {
		t.Fatal("none algorithm token was accepted")
	}
}
