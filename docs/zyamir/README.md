# Zyamir® — One payment, one receipt

[Back to zHealth](../../README.md) · [Zyamir](https://zyamir.com/)

**Proposed application to zHealth.** This document describes the Zyamir website receipt model. It does not change the zHealth whitepaper, clinical event protocol or node rewards.

The payer’s transaction is the receipt. A visitor can review the website record before deciding whether to publish it. Their wallet supplies the funds, pays the miner fee and returns any change to the payer. Zyamir receives zero satoshis.

## What stays open

The QR opens an **unfunded transaction template**. It specifies the data output and includes a public fee quote. The template has no spendable balance, transaction ID or on-chain status. An unspent transaction output (UTXO) comes from an existing transaction. The wallet chooses which of its UTXOs to spend.

Scanning opens a review. It does not spend funds. An unpaid request has no time limit, though the fee quote can change. Sending funds to the displayed reference address alone cannot publish the requested data.

## From a visit to a receipt

1. **Visit.** Each page load starts a fresh visit with a public key derived from Zyamir’s original public key using hierarchical deterministic (HD) derivation. Each receipt under that visit has its own child public key.
2. **Activity.** Opening Bitcoin Education & Services, expanding the miner-fee lesson or following the UK trademark or Ayat Digital link appends a label and a distinct child public key. Repeated actions keep their order. Background clicks, closing panels and QR controls add nothing. Each updated QR represents a snapshot of the list, up to 48 actions.
3. **Review.** A compatible external BSV wallet opens the request through the QR flow. The visitor reviews the actions and website hash. The app checks the public GorillaPool ARC fee policy again. The wallet selects inputs and proposes change, allowing the visitor to review the actual fee before signing.
4. **Sign and broadcast.** After approval, the wallet signs and submits a single mainnet transaction. When signed bytes are available, Zyamir can also relay the identical transaction to GorillaPool ARC. Relaying the same signed bytes does not create another payment.
5. **Settle.** A transaction ID (TXID) allows the payer to track the broadcast. Zyamir treats it as pending until WhatsOnChain reports a matching zero-value output and at least one block confirmation. Only then does the open page advance to a new receipt key. A scan, cancellation or failed broadcast does not establish settlement.

## Transaction structure

| Component | Contents |
|---|---|
| Inputs | Existing wallet UTXOs identified by previous TXID and output index |
| Data output | 0 satoshis, with an unspendable `OP_FALSE OP_RETURN` script |
| Change | Any remaining value returned to the payer’s wallet |
| Miner fee | Sum of input values minus sum of output values |
| Receipt | The confirmed transaction, located by TXID |

For example, if inputs total 1,000 sats and the wallet returns 950 sats in change, the fee is 50 sats. The data output carries zero sats. The fee is an example, not a fixed price. The OP_RETURN output never needs to be spent to make the receipt valid.

## What the payer can verify

The data pushes after `OP_FALSE OP_RETURN` contain the 32-byte website SHA-256 digest, the compressed visit public key, the compressed receipt public key and one UTF-8 label and compressed child public key per recorded action. The request timestamp and fee quote are off-chain. The block establishes inclusion, not the exact time of a click.

Use the wallet TXID to locate the transaction on BSV mainnet. Check its confirmation, locate the zero-satoshi output by script and compare the digest, labels and keys with the reviewed request. Check the fee against the values of the spent outputs and the new outputs. The transaction proves which data was published. It cannot independently prove who clicked or whether a reported event happened.

## Boundary for healthcare use

Keep patient identifiers, symptoms, diagnoses, clinical activity labels and other sensitive information out of public QR payloads and OP_RETURN records. Public keys and repeated activity can also link records. Any zHealth adaptation should keep clinical content in authorised private exchange and use only a separately reviewed, non-identifying commitment on-chain. A plain hash of predictable patient data can expose it to guessing.

[Zyamir receipt implementation notes](https://github.com/ayatdigital/zyamir/blob/main/BSV-receipts.md) · [zHealth technical specification](../spec/zhealth-technical-spec.md)
