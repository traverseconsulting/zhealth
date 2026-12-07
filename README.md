# zHealth

zHealth is a peer-to-peer healthcare data system. Every healthcare interaction is a small, independent, FHIR-formatted event, signed with a one-time key from a user-controlled identity chain and recorded as a BSV transaction. Nodes validate events and earn per-event micro-payments. There is no central health information exchange.

zHealth runs on **[BSV Teranode](https://bsv-blockchain.github.io/teranode/topics/architecture/teranode-microservices-overview/)**. A zHealth node is an overlay service that sits next to Teranode. It enforces zHealth protocol rules, then submits transactions through Teranode's Propagation Service and reads chain data through the Asset Server and the Blockchain `Subscribe` stream.

## Documents

| Document | Purpose |
|---|---|
| [Whitepaper](docs/whitepaper/Whitepaper-ZHEALTH.pdf) | **Normative source.** Defines how zHealth works. |
| [Technical spec](docs/spec/zhealth-technical-spec.md) | Event schemas, settlement flow, node validation rules, Teranode integration. |
| [ADR 0001: Build on Teranode](docs/adr/0001-build-on-teranode.md) | Platform decision. |
| [JSON schemas](schemas/) | Machine-readable event, consent, quote, and receipt formats. |

If the spec and the whitepaper disagree, the whitepaper wins.

## Repository layout

```
docs/          whitepaper, technical spec, architecture decision records
schemas/       JSON Schema (draft 2020-12) for protocol objects
node/          zHealth node (Go): fee/halving, validation rules, Teranode clients
client/web/    zHealth web client: welcome, HD key chain, OP_RETURN templates
overlay/       zHealth overlay: tm_zhealth topic manager + ls_zhealth lookup service (public database)
```


## Peer-to-peer data sharing architecture (proposed)

zHealth follows Bitcoin's principle of sharing verifiable data rather than sharing database files. It is an application overlay on BSV, not a separate blockchain. Each host independently validates and indexes public protocol records. Initially one host can bootstrap the network; additional hosts can discover peers and reconstruct the index.

```mermaid
flowchart TD
  P[Patient] --> T[Transaction layer]
  D[Provider] --> T
  M[Medical device] --> T
  T --> A[Node A]
  A <--> B[Node B]
  B <--> C[Node C]
  C <--> A
  A <--> BTC[BSV blockchain]
  B <--> BTC
  C <--> BTC
  A --> IA[Local index A]
  B --> IB[Local index B]
  C --> IC[Local index C]
```

### Protocol communication

The following names describe conceptual equivalents of Bitcoin messages, not a new implemented wire protocol. Prefer the existing BSV overlay transport.

| Bitcoin | zHealth equivalent | Purpose |
|---|---|---|
| version | VERSION | Introduce a node |
| verack | VERACK | Acknowledge connection |
| getaddr | GETPEERS | Discover peers |
| addr | PEERS | Share endpoints |
| inv | INV | Announce transaction IDs |
| getdata | GETDATA | Request missing records |
| tx | TX | Deliver transactions and available proofs |
| getheaders | GETHEADERS | Request Bitcoin headers |
| headers | HEADERS | Deliver headers |

Use SHIP/SLAP for discovery, GASP for synchronization, and SPV/BEEF for transaction inclusion verification against validated Bitcoin headers. SPV does not prove clinical accuracy, data availability or completeness of a peer's index.

### Event propagation

```mermaid
sequenceDiagram
  participant P as Patient app
  participant A as Node A
  participant B as BSV
  participant C as Node B
  P->>A: Signed funded transaction
  A->>A: Validate protocol and funding
  A->>B: Broadcast
  A->>C: Announce txid
  C->>A: Request transaction
  A->>C: Transaction and available proof
  C->>C: Validate and index independently
  B-->>C: Confirmation proof when available
```

Each click generates a fresh independent event key pair and a funded OP_FALSE OP_RETURN transaction with a non-sensitive interaction label. Clinical actions use generic labels where necessary. A funding wallet supplies real UTXOs; event keys sign their own inputs. Track pending, broadcast, confirmed, failed and reorganized states separately. Deduplicate by transaction ID/outpoint and handle retries without double charging. Never publish private keys or patient identifiers.

### Local storage

Illustrative logical layout; existing SQL storage can remain the implementation. Nodes exchange transactions and proofs, not these files.

```text
data/
  genesis.dat       canonical ROOT reference
  peers.dat         discovered endpoints
  headers.dat       Bitcoin headers
  zhblk00000.dat    validated application records
  zhblk00001.dat    additional records
  registry.dat      node and device registrations
  contracts.dat     derived contract state
  settlement.dat    verified payments
  rewards.dat       reward records
index/
wallet/             private, secured, never committed
protocol/
```

Indexes must support historical replay, dependency ordering, deduplication and rollback after chain reorganizations. The ROOT outpoint must be pinned through trusted protocol configuration, not accepted solely because a peer advertises it.

### Public records and private clinical exchange

| Event | Public representation |
|---|---|
| Click | Non-sensitive interaction label |
| Node registration | Public key and endpoint |
| Device registration | Public key and supported service identifiers |
| Healthcare request | Non-identifying reference |
| Healthcare result | Randomized cryptographic commitment |
| Contract completion | State transition |
| Settlement | Payment reference |
| Infrastructure reward | Recipient and amount |

Authorized participants exchange clinical records directly or through encrypted access-controlled storage. Use randomized commitments to prevent guessing low-entropy clinical values. Fresh keys alone do not guarantee anonymity: funding links, timing and metadata may correlate events. No real patient data should be used in the testnet prototype. This privacy-oriented proposal differs from the current readable RESULT format and the whitepaper's readable on-chain FHIR design; resolve spec issue O-2 before production.

### Transaction primitives

- **OP_RETURN:** immutable non-sensitive interaction records.
- **PushDrop:** spendable ROOT, DEVICE, REQUEST, RESULT, CLOSE and EVENT records under the existing overlay rules; proposed privacy changes require versioned schema updates.
- **P2PKH:** funding, payments and rewards.
- **SPV/BEEF:** inclusion evidence.
- **GASP:** record synchronization.
- **SHIP/SLAP:** discovery.

The current topic manager does not automatically admit arbitrary OP_RETURN click records. Add explicit versioned admission and indexing rules rather than assuming compatibility.

### Joining and synchronizing

1. Install the node software and configure the network and canonical ROOT outpoint.
2. Discover peers using SHIP/SLAP or a known bootstrap endpoint.
3. Synchronize and validate Bitcoin headers.
4. Request historical zHealth records and available BEEF proofs.
5. Validate each record against the topic rules, including dependencies and revocations.
6. Reconstruct the local database; compare inventories and request missing records from multiple peers.
7. Register a fresh reward key for the next eligible round.
8. Serve lookups, validate and propagate new records.

The existing overlay exposes tm_zhealth and ls_zhealth, with a paginated since/limit feed. See [overlay documentation](overlay/README.md). A single registrar currently controls device admission; dependency ordering and decentralized registrar governance remain open.

### Infrastructure fees, reward rounds and settlement

Separate Bitcoin mining fees from application infrastructure fees and healthcare service payments. A funded infrastructure wallet advances mining costs. Only actual collected fees can fund rewards; abandoned sessions require a subsidy or prepaid policy.

For each reward round (approximately ten minutes, defined by agreed block heights rather than local clocks), hosts register fresh public keys before a deterministic cutoff height. Freeze eligible registrations before the next seed block is known. Each host independently computes:

```text
score = SHA256(seed_block_hash_bytes || compressed_public_key_bytes)
winner = eligible registration with lowest score
```

Use a specified byte order and deterministic tie-breaker, deduplicate keys, verify proof of possession and wait for an agreed confirmation depth. One eligible host receives the available pool. Multiple hosts compete under the same rules. Sybil resistance, service eligibility, miner influence on randomness, reorg handling and enforceable payout authorization remain unresolved; a fresh key is not proof of a unique host.

At settlement, display service charges, actual mining fees and infrastructure fees separately. Generate a testnet payment QR only for an explicit approved amount. A future multi-output settlement transaction can distribute funds to providers, devices and infrastructure recipients. Verify outputs, amount and confirmation status before marking paid; a QR or broadcast response is not payment proof.

### Repository evolution and implementation status

| Path / component | Status |
|---|---|
| client/web/ | Existing web client; experimental click broadcasting and reimbursement QR on feature/testnet-click-settlement |
| node/ | Existing Go validation and fee scaffolding |
| overlay/ | Existing topic manager, lookup, SQL storage and ROOT/device/contract protocol |
| overlay production integration | SHIP/SLAP, GASP and SPV integration scaffolding |
| infrastructure/ | Proposed node registration, reward and funding protocol |
| settlement/ | Proposed verified payment distribution |
| schemas/ | Existing schemas; versioned changes needed |
| docs/ | Existing whitepaper and technical specification |

### First operational milestone

Run two independent nodes on BSV testnet with synthetic events only. Fund a test wallet, broadcast a real event through Node A, discover and retrieve it through Node B, independently verify its inclusion and reconstruct the same public index. Test duplicate delivery, missing dependencies, restart recovery, invalid proofs and reorganizations. Then verify settlement and add reward rounds. No claim of live deployment or completed decentralization is made here.

## Node quick start

Requires Go 1.23+.

```bash
cd node
go test ./...
go run ./cmd/zhealth-node   # serves http://localhost:8080/v1/info
```

Current endpoints are scaffolding: `GET /v1/info`, `GET /v1/elements/{element}?n=<count>` (fee at a given count), `POST /v1/validate` (envelope checks only).

## Overlay quick start

Requires Node 20+ (22+ for the OverlayExpress production entry). See `overlay/README.md`.

```bash
cd overlay
npm install
npm test
```

## Status

Draft protocol (spec v0.3). The open issues are listed in spec Section 12. The most important one is **O-2**: readable on-chain FHIR (whitepaper) vs. the thesis prototype's encrypted off-chain storage.

## Security

Never commit private keys, WIFs, seeds, or settlement receipts. Receipts contain private keys by design.
