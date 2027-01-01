# Zyamir — One payment, one receipt

**Proposed for zHealth.** This describes the Zyamir website, not a change to the clinical protocol.

The external wallet’s sent transaction is the receipt. A visit starts with an independent key pair. The Zyamir identity key has no role in creating, authorising or spending a visitor’s transaction.

## From visit to settlement

1. The browser requests 64 random bytes from Web Crypto and creates a fresh BIP32 root. The private root stays in memory. A full reload creates a new visit. The wallet keeps its own spending keys.
2. The opening snapshot and each qualifying action create separate unsigned transaction **outputs**. Opening Bitcoin Education & Services, expanding the miner-fee lesson and visiting the trademark or Ayat Digital links count. Background clicks, dismissal and QR inspection do not count.
3. Each output uses the next child at `m/receiptIndex/outputIndex` and includes the SHA-256 digest of the preceding script, or 32 zero bytes at the start. Repeating an action produces a different key. A new QR supersedes the previous one. The server verifies the visit signature on the latest commitment and uses a conditional write to prevent older indices from replacing it.
4. The QR opens a review page for a compatible BRC-100 mainnet wallet. It contains public request details and the quoted fee rate. The address is a reference. Sending money to it separately cannot publish the receipt.
5. The wallet supplies existing UTXOs and returns change. The site checks for a single matching zero-satoshi data output, shows the exact proposed fee and requests approval. It reserves the current revision before signing. The wallet signs and broadcasts. When available, the same signed transaction is relayed to GorillaPool ARC. No second payment is required.
6. Keep the TXID from the wallet’s sent history. The site checks WhatsOnChain for a matching output and one mainnet confirmation before advancing the receipt index. Scanning, reserving and submitting a TXID do not constitute settlement.

## What is public

The zero-satoshi script contains `OP_FALSE OP_RETURN`, the 32-byte site digest, a ZYM3 version string with receipt index, output index and browser timestamp, the previous script digest, the compressed child public key, an optional action label and a child signature. The signature covers the UTF-8 string `zyamir.com/output/` followed by the lowercase hexadecimal script prefix preceding the signature push. The site digest is SHA-256 of a compact UTF-8 JSON manifest of the root HTML and sorted JS and CSS paths mapped to their respective SHA-256 hex digests.

Only the latest output is requested for publication. The application server receives public commitment metadata. Anyone with a QR can inspect that snapshot. An external party can still construct a separate transaction outside the app. The latest-only check applies to the Zyamir payment flow.

## Reconstructing and checking earlier outputs

Open the QR panel and select **Reconstruct local outputs** before closing or reloading the tab. The browser derives the child public keys again from the visit extended public key, rebuilds each prefix from the ordered events and timestamps, checks the stored child signatures and recalculates the digest chain. The original browser also retains a session-storage copy of the replay data when available. It contains no private keys. Treat it as sensitive activity history.

A hash alone cannot recover missing events. A matching reconstruction shows consistency with the committed history. The action signature proves control of the corresponding child key at signing. The wallet signatures authorise the spent inputs. None of these establishes legal ownership, a person’s identity or that a reported action really occurred. The private drafts are not funded transactions and have no independent on-chain TXIDs.

## Boundary for healthcare use


Keep patient identifiers, symptoms, diagnoses, clinical activity labels and other sensitive information out of public QR payloads and OP_RETURN records. Public keys and repeated activity can also link records. Any zHealth adaptation should keep clinical content in authorised private exchange and use only a separately reviewed, non-identifying commitment on-chain. A plain hash of predictable patient data can expose it to guessing.

[Zyamir receipt implementation notes](https://github.com/ayatdigital/zyamir/blob/main/BSV-receipts.md) · [zHealth technical specification](../spec/zhealth-technical-spec.md)
