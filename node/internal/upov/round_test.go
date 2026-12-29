package upov

import (
 "strings"
 "testing"
)
const k1="0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"
const k2="0379be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"
func TestRound(t *testing.T) {
 a:=Claim{Outpoint{strings.Repeat("01",32),0},k1,101}
 b:=Claim{Outpoint{strings.Repeat("02",32),0},k2,101}
 r:=NewRound(101)
 if err:=r.AddVerifiedClaim(a);err!=nil {t.Fatal(err)}
 dup:=a;dup.Key=k2
 if r.AddVerifiedClaim(dup)==nil {t.Fatal("duplicate outpoint accepted")}
 dup=b;dup.Key=k1
 if r.AddVerifiedClaim(dup)==nil {t.Fatal("duplicate key accepted")}
 if err:=r.AddVerifiedClaim(b);err!=nil {t.Fatal(err)}
 s:=NewRound(101)
 if err:=s.AddVerifiedClaim(b);err!=nil {t.Fatal(err)}
 if err:=s.AddVerifiedClaim(a);err!=nil {t.Fatal(err)}
 seed:=strings.Repeat("ab",32)
 w,e:=r.Winner(seed,102);v,f:=s.Winner(seed,102)
 if e!=nil || f!=nil || w!=v || (w!=k1 && w!=k2) {t.Fatal("inconsistent winner",w,v,e,f)}
 if _,e=r.Winner(seed,101);e==nil {t.Fatal("early seed accepted")}
}
func TestInvalid(t *testing.T) {
 r:=NewRound(101)
 c:=Claim{Outpoint{strings.Repeat("01",32),0},k1,102}
 if r.AddVerifiedClaim(c)==nil {t.Fatal("late claim")}
 c.Height=101;c.Key="02"+strings.Repeat("ff",32)
 if r.AddVerifiedClaim(c)==nil {t.Fatal("invalid curve point")}
 if _,e:=r.Winner(strings.Repeat("00",32),102);e==nil {t.Fatal("empty round")}
}
