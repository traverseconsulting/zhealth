// Package upov derives reward entries from externally verified canonical claims.
// It does not validate Bitcoin scripts, chain completeness or event signatures.
package upov

import (
 "crypto/sha256"
 "encoding/hex"
 "errors"
 "math/big"
 "sort"
)

type Outpoint struct { TxID string; Index uint32 }
type Claim struct { Event Outpoint; Key string; Height uint64 }
type Round struct { Cutoff uint64; claims map[Outpoint]Claim; keys map[string]bool }

func NewRound(cutoff uint64) *Round {
 return &Round{Cutoff:cutoff, claims:make(map[Outpoint]Claim), keys:make(map[string]bool)}
}

func canonicalHex(s string, n int) bool {
 b,e:=hex.DecodeString(s)
 return e==nil && len(b)==n && hex.EncodeToString(b)==s
}

// ValidKey checks compressed secp256k1 point encoding and curve membership.
func ValidKey(s string) bool {
 if !canonicalHex(s,33) || (s[:2]!="02" && s[:2]!="03") { return false }
 p,_:=new(big.Int).SetString("fffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f",16)
 x,_:=new(big.Int).SetString(s[2:],16)
 if x.Cmp(p)>=0 { return false }
 y2:=new(big.Int).Exp(x,big.NewInt(3),p)
 y2.Add(y2,big.NewInt(7)).Mod(y2,p)
 y:=new(big.Int).ModSqrt(y2,p)
 return y!=nil && (y.Sign()!=0 || s[:2]=="02")
}

// AddVerifiedClaim requires an upstream verifier to establish canonical spend,
// event validity, proof of possession and designated output uniqueness.
// Replay in canonical block/transaction order. This index is not a verifier.
func (r *Round) AddVerifiedClaim(c Claim) error {
 if c.Height!=r.Cutoff || !canonicalHex(c.Event.TxID,32) || !ValidKey(c.Key) { return errors.New("invalid round or encoding") }
 if _,ok:=r.claims[c.Event];ok { return errors.New("event already claimed") }
 if r.keys[c.Key] { return errors.New("duplicate participation key") }
 r.claims[c.Event]=c
 r.keys[c.Key]=true
 return nil
}

// Winner uses displayed block hash bytes, not reversed wire bytes.
// Caller must verify seed is the canonical block at cutoff+1.
func (r *Round) Winner(seed string, height uint64) (string,error) {
 if r.Cutoff==^uint64(0) || height!=r.Cutoff+1 || !canonicalHex(seed,32) { return "",errors.New("invalid seed") }
 if len(r.keys)==0 { return "",errors.New("no eligible entries") }
 keys:=make([]string,0,len(r.keys))
 for k:=range r.keys { keys=append(keys,k) }
 sort.Strings(keys)
 b,_:=hex.DecodeString(seed)
 best,winner:="",""
 for _,k:=range keys {
  p,_:=hex.DecodeString(k)
  data:=append(append([]byte(nil),b...),p...)
  h:=sha256.Sum256(data)
  score:=hex.EncodeToString(h[:])
  if winner=="" || score<best { best,winner=score,k }
 }
 return winner,nil
}
