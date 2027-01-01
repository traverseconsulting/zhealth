# zHealth

zHealth is a peer-to-peer healthcare data system. Every healthcare interaction is a small, independent, FHIR-formatted event, signed with a one-time key from a user-controlled identity chain and recorded as a BSV transaction. Nodes validate events and earn per-event micro-payments. There is no central health information exchange.

zHealth runs on **[BSV Teranode](https://bsv-blockchain.github.io/teranode/topics/architecture/teranode-microservices-overview/)**. A zHealth node is an overlay service that sits next to Teranode. It enforces zHealth protocol rules, then submits transactions through Teranode's Propagation Service and reads chain data through the Asset Server and the Blockchain `Subscribe` stream.

## Documents

| Document | Purpose |
|---|---|
| [Whitepaper](docs/whitepaper/Whitepaper-ZHEALTH.pdf) | **Normative source.** Defines how zHealth works. |
| [Technical spec](docs/spec/zhealth-technical-spec.md) | Event schemas, settlement flow, node validation rules, Teranode integration. |
| [ADR 0001: Build on Teranode](docs/adr/0001-build-on-teranode.md) | Platform decision. |
| [Zyamir® README](docs/zyamir/README.md) | Proposed single-transaction BSV receipts, wallet funding, OP_RETURN verification and privacy limits. |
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
7. Claim an eligible validation opportunity and commit a fresh reward key (see UPoV below).
8. Serve lookups, validate and propagate new records.

The existing overlay exposes tm_zhealth and ls_zhealth, with a paginated since/limit feed. See [overlay documentation](overlay/README.md). A single registrar currently controls device admission; dependency ordering and decentralized registrar governance remain open.

### Infrastructure fees, reward rounds and settlement

Separate Bitcoin mining fees from application infrastructure fees and healthcare service payments. A funded infrastructure wallet advances mining costs. Only actual collected fees can fund rewards; abandoned sessions require a subsidy or prepaid policy.

For each reward round (approximately ten minutes, defined by agreed block heights rather than local clocks), hosts commit fresh public keys through successful validation claims before a deterministic cutoff height. Freeze eligible claims before the next seed block is known. Each host independently computes:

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

## zHealth Infrastructure Reward Protocol (proposed)

Data availability becomes an economically rewarded service. Every application action is a brand-new independent event with a fresh key pair, funded BSV transaction and associated cost. Infrastructure hosts validate, store and distribute public protocol records; authorized clinical exchange remains subject to the privacy requirements above.

```mermaid
flowchart TD
  A[Application action] --> E[Independent signed event]
  E --> F[Collected infrastructure fee UTXOs]
  F --> R[Block-based reward round]
  B[BSV block headers] --> R
  K[Eligible node public keys] --> R
  R --> W[Deterministic winner]
  W --> P[Reward settlement transaction]
```

### Event economics

Proposed initial infrastructure charge: 1 sat per event, including Welcome, Patient, Get Help, Provider, Request service, Complete service, Continue and Settlement. This is a configurable testnet assumption, not a live fee quote.

- Bitcoin mining fees pay miners and cannot be redistributed by zHealth.
- zHealth infrastructure fees fund the reward pool.
- Healthcare service fees pay providers or devices separately.

An event creates a fee obligation; only actually collected, confirmed spendable funds enter the reward pool. Prepaid funding or a subsidy must cover unpaid sessions. If settlement occurs later, credit the fee to the round in which payment is confirmed, not retroactively to the event round. Deduplicate fee outpoints and prevent double allocation.

### Bitcoin block clock

BSV blocks arrive approximately every ten minutes on average, not at fixed wall-clock intervals. Use block heights and the valid best-work chain rather than a local timer.

| Block | Action |
|---|---|
| N | Open collection round |
| N+1 | Close round; freeze eligible registrations and confirmed fee outputs |
| N+2 | Use the next block hash as the selection seed |
| Subsequent confirmations | Authorize and broadcast reward payment |

Rounds pipeline continuously, closing one round per block after initialization. The proposed collection set comprises qualifying fee outputs confirmed in block N+1; registrations must be confirmed by the cutoff at N+1. Define eligibility and pool membership deterministically from canonical chain records, not a host's arrival order. Wait for a configured confirmation depth before payout; roll back provisional rounds on reorganizations. A paid reward cannot necessarily be recovered after a deep reorganization.

### Public node participation

The revised UPoV architecture below replaces mandatory node registration with one unique participation key per successful canonical validation claim. A node may earn multiple entries by claiming distinct events. Freeze eligible claims before the seed block is known. Private keys never enter public records.

### Deterministic winner selection

For each eligible compressed secp256k1 public key P, calculate:

```text
score = SHA256(seed_block_hash_bytes || compressed_public_key_bytes)
winner = eligible public key with the lowest unsigned 256-bit score
```

Proposed canonical encoding: decode the conventional displayed 64-character block hash directly into 32 bytes (no reversal), append the 33-byte compressed public key, interpret the SHA256 digest as an unsigned big-endian integer. Break score ties by lexicographic public key order. Validate keys, reject duplicate entries, and bind registrations to the network, protocol and round. All nodes using the same inputs calculate the same winner. No eligible participants means carry the pool forward under a deterministic rule.

For equally eligible keys and an approximately unbiased seed, each of k keys has probability 1/k of winning. Example: among five keys with illustrative score prefixes 8f21c4, 2a74d1, c921e8, 6b12a7 and e412b9, the second key wins. These are illustrative, not computed hashes.

### Reward economics

For E events, infrastructure fee f sats, collection fraction c, and k eligible nodes:

```text
collected_pool = E * f * c
distributable_reward = collected_pool - payout_costs
expected_reward_per_key = distributable_reward / k
expected_daily_wins_per_key = 144 / k
```

Use integer satoshi accounting for actual collections; the formulas are estimates. At 10,000 events per block, 1 sat per event, full collection and 10 eligible keys, the gross pool is 10,000 sats (0.0001 BSV), gross daily rewards average 0.0144 BSV, and each key has approximately 10% probability per round. Actual block counts, fees and rewards vary. One winner receives 100% of the distributable pool; no equal split among losers.

### Reward settlement

Collected fees must correspond to actual spendable UTXOs. A reward transaction spends the round's allocated fee outputs and pays the winning round key's receiving address, less agreed payout costs. Record the round, pool inputs, seed block, winner and payment txid. Independently verify amount, destination and confirmation; do not mark paid merely because a QR was displayed or broadcast accepted. Carry forward uneconomically small pools under a published rule.

| Custody model | Role |
|---|---|
| Single testnet settlement wallet | Initial prototype; centralized custody |
| Multisignature wallet | Independent signers verify and authorize the same payout |
| Enforceable Bitcoin contract | Research target; must validate eligibility, seed and spending conditions |

Deterministic selection does not itself enforce payment. At user settlement, show mining, infrastructure and service charges separately and generate a QR for the approved amount. Future multi-output settlement distributes provider, device and infrastructure payments.

### Fair participation and limitations

The following describes the earlier identity-based model's weakness; UPoV below replaces it with event-bound claims. Without Sybil controls, an operator registering 100 keys against three single-key nodes has about 100/103 (97.09%) of the chances. With four genuinely independent eligible entries, each has approximately 25%. Require proof of key ownership, synchronized records, unpredictable data availability challenges and useful service responses; investigate a registration bond or scarce-resource requirement. These measures do not by themselves prove one independent operator per entry. Miner withholding can bias block-hash randomness; confirmation depth does not eliminate this risk. Define challenge verification, eligibility, censorship resistance, custody and payout enforcement before production.

### Public reward protocol records

| Record | Purpose |
|---|---|
| ZH_GENESIS | Canonical infrastructure protocol reference, anchored to existing ROOT |
| ZH_NODE_REGISTER | Persistent node identity |
| ZH_NODE_PARTICIPATE | Round public key registration |
| ZH_NODE_PROOF | Infrastructure service evidence |
| ZH_EVENT | Independent application action |
| ZH_FEE | Verified collected fee outpoint |
| ZH_ROUND_CLOSE | Commitment to canonical participant and fee sets |
| ZH_WINNER | Deterministically computed winner |
| ZH_REWARD | Verified payout transaction |

Round-close and winner announcements are independently checked derived records, not authoritative claims by a coordinator. Define versioned schemas and admission rules; these names are proposed, not currently implemented.

### Local reward indexes

```text
data/
  genesis.dat
  peers.dat
  nodes.dat
  headers.dat
  events.dat
  participation.dat
  fees.dat
  rounds.dat
  winners.dat
  rewards.dat
```

These are logical local indexes, which can be backed by the existing SQL store. Peers exchange records and proofs rather than database files.

### Implementation roadmap

1. Establish the first infrastructure node.
2. Broadcast funded independent action transactions.
3. Collect infrastructure fees as spendable outputs.
4. Subscribe to BSV block notifications and validate headers.
5. Implement consumable validation outputs, claim verification and round eligibility.
6. Implement deterministic winner selection with shared test vectors.
7. Construct and verify reward settlement transactions.
8. Demonstrate independent synchronization and identical results across multiple nodes.
9. Introduce Sybil resistance and decentralized payout authorization.

Bitcoin miners are compensated for securing and processing the ledger; zHealth hosts are compensated for making healthcare protocol data available. This addresses fragmented healthcare systems and the lack of incentives to interoperate. The proposed model is one block-based collection round, one eligible key per successful validation claim, one winner and the full net pool paid to that winner. Test on BSV testnet with synthetic events only. Live funding, eligibility, randomness bias, privacy, payment enforcement and production deployment remain unresolved.

## UTXO-Based Proof of Validation (UPoV) — proposed

This is the revised reward eligibility architecture and supersedes the earlier one-entry-per-node-per-round proposal. Validation of a zHealth event is the useful work; no separate data retrieval challenge or mandatory node identity registration is required for reward participation. UPoV is an application-level mechanism, not Bitcoin consensus Proof of Work.

**One application action = one event = one consumable validation opportunity = at most one successful claim = one unique participation public key.**

### Event and claim transactions

Every application action creates a fresh event key pair, a funded BSV transaction, a non-sensitive event record and an associated cost. The event transaction creates exactly one designated spendable validation output and an infrastructure fee output. A validator independently checks the event and submits a signed claim spending the designated output and committing to a fresh compressed secp256k1 participation public key. The validator retains the corresponding private key securely until settlement.

```mermaid
flowchart TD
  A[Application action] --> E[Funded event transaction]
  E --> U[Unspent validation opportunity]
  E --> F[Infrastructure fee pool]
  U --> V[Competing validators]
  V --> C[One canonical successful claim]
  C --> K[One fresh participation public key]
  K --> R[Freeze round entries]
  F --> R
  B[Subsequent BSV block hash] --> W[Deterministic winner]
  R --> W
  W --> P[Pay full distributable pool to winning key]
```

| Transaction | Inputs | Outputs |
|---|---|---|
| Event creation | Funded UTXO | Event OP_RETURN, designated validation UTXO, infrastructure fee output |
| Validation claim | Designated validation UTXO and additional funding if needed | Signed validation receipt and unique participation key commitment |
| Reward settlement | Allocated collected fee UTXOs | Payment to winning participation key, less payout costs |

The validation receipt binds protocol version, network, event txid and output index, participation public key, validation result and signature. The confirmed claim height determines its reward round. Require proof of possession, canonical encoding and a unique participation key; reject repeated keys and multiple entries from one event, including claims with multiple outputs. Retries must not create additional eligible events for the same action.

### Validation and lifecycle

Validate transaction structure, signatures, schema, event rules, device authorization where applicable, contract transitions, fee outputs, duplicate status and blockchain inclusion. These checks establish protocol validity, not clinical truth.

```mermaid
stateDiagram-v2
  [*] --> Unvalidated
  Unvalidated --> Pending: Claim broadcast
  Pending --> Unvalidated: Claim rejected or dropped
  Pending --> Validated: Valid canonical spend
  Validated --> Participating: Eligible key indexed
  Participating --> Settled: Round resolved
```

A pending claim is not final. Competing claims spend the same outpoint; only one can survive on the canonical BSV chain. Reorganizations require rollback and replay. Other nodes remain free to verify the event and claim, but cannot earn another entry from that event. Settled means the round is resolved, not that every entry is paid.

Bitcoin Script spending conditions must prevent unauthorized consumption and bind the claim to its participation key. A freely spendable output would permit theft or invalid consumption. A signature alone does not prove independent validation work; arbitrary application validation may require additional proof or authorization mechanisms. An invalid spend accepted by Bitcoin could permanently consume an opportunity unless the locking conditions prevent it. This is an unresolved design requirement, not an implemented guarantee.

### Permissionless participation and synchronization

Anyone may start a node, discover peers through SHIP/SLAP or bootstrap endpoints, synchronize through GASP, find unclaimed validation outputs, validate events and broadcast claims. No central node registry or discretionary approval is required for reward participation. Optional peer identity keys are distinct from reward keys. Existing device authorization rules remain separate.

Each node reconstructs its own unclaimed-output and participation indexes from canonical event and claim transactions. Announce transaction IDs, request missing records and verify proofs independently. SPV inclusion proofs do not establish completeness; scan complete relevant blocks or use a verifiable completeness mechanism before finalizing the eligible set. Nodes exchange records, not database files.

```text
data/
  genesis.dat       canonical protocol reference
  peers.dat         discovered peers
  headers.dat       BSV headers
  events.dat        event records
  utxo.dat          unclaimed validation opportunities
  validation.dat    consumed opportunities and claim receipts
  participation.dat eligible unique public keys
  fees.dat          collected fee outputs
  rounds.dat        block-based rounds
  winners.dat       deterministic winners
  rewards.dat       verified payouts
```

These are logical indexes; existing SQL storage may implement them.

### Block-based lottery

Close one collection round per BSV block (approximately ten minutes on average). For round N, freeze confirmed valid claims and collected fees at block N+1; use block N+2 as the seed. Entries are committed before the seed is known. Use the canonical SHA256 scoring, encoding and tie-breaking rules described in the reward protocol above. Pay the entire distributable pool to the single winning public key after the configured confirmation depth. Pipeline rounds so one draw can occur per block after initialization. Carry forward funds when there are no eligible entries or the payout is uneconomical.

If node A claims 500 distinct events, B claims 300 and C claims 200, the 1,000 eligible keys give approximately 50%, 30% and 20% win probabilities respectively, assuming approximately unbiased randomness. For a node with m successful claims among T total claims, its probability is approximately m/T. Generating keys alone creates no additional entries.

### Security boundaries and implementation

UTXO uniqueness limits reward entries per event, not per operator. It does not prove that validation was performed, prevent fabricated funded events, prevent claim front-running or latency advantages, guarantee unbiased block hashes, or enforce payout custody. Design claim scripts/proofs, economic abuse controls, complete record discovery, reorganization handling and enforceable reward settlement before production. Miner ordering and withholding remain risks. No system is unhackable.

Test on BSV testnet with synthetic events: two independent nodes race to claim one output; only one valid canonical claim earns an entry. Test invalid claims, copied keys, duplicate entries, multiple outputs, late submissions, missing records, reorgs, deterministic selection and payout verification. Keep private keys and real patient data out of public records. No implementation or formal security audit is claimed here.

## Public script-hash healthcare contracts (proposed)

zHealth introduces a public registry of funded healthcare tasks. A healthcare sponsor, patient-authorized service, institution, device or authorized Trust treasury may publish a Bitcoin transaction output containing satoshis and a locking script for a defined task. Any conforming healthcare node can discover the contract, evaluate its criteria, perform the authorized work and compete to claim the associated funds. Discovery is public; spending is conditional. No mandatory node account or pre-registration is required merely to discover contracts.

### Script hash and contract identity

A script hash is a public fingerprint of a locking script, not a transaction, a public-key hash, an address, or proof of spend authority. In this proposed registry, use the SHA-256 digest of the exact serialized locking-script bytes (not the text of their hexadecimal representation), encoded in lowercase hexadecimal in digest byte order. External indexes may use different conventions; adapters must explicitly normalize them. Retrieve the actual output and recompute the hash before trusting a registry entry.

```text
script_hash = hex(SHA256(locking_script_bytes))
contract_id = network + ":" + funding_txid + ":" + vout
```

A single script hash can match multiple outputs and transactions. Each distinct contract funding output is identified by its TXID and VOUT; its amount is the satoshi value of that output. An origin VOUT group from The Zyamir Trust is a node-type allocation reference, not a unique outpoint or an individual node. Actual spendable funds must be verified per outpoint.

### Public contract record

| Field | Meaning |
|---|---|
| protocol_version / network | Version and BSV network (testnet initially) |
| contract_id | Network and funding TXID:VOUT |
| script_hash / locking_script_hex | Public fingerprint and exact funding output script |
| funded_satoshis | Value of the referenced output, verified against the transaction |
| task_type / criteria_version | Non-sensitive task category and versioned completion criteria |
| task_commitment | Randomized commitment to authorized task details and acceptance criteria |
| authorization_public_keys | Public keys of any required sponsor, device or attester; not their private keys |
| claim_rules | Required proof, signature or authorization; recipient binding, deadlines and refund terms |
| fee_policy | Reward, miner-fee responsibility and permitted change policy |
| status / claim_txid | Derived state and verified spend reference, when available |

The registry is an index of public transaction outputs and non-sensitive protocol metadata, not a bank or an authority that grants spending rights. A sponsor announces a funded contract through a versioned zHealth overlay record; peers fetch its transaction and proof, validate its registration and reconstruct the registry from canonical records. Extend the existing `tm_zhealth` topic and `ls_zhealth` lookup with explicit admission rules and queries by script hash, outpoint, task type and status. Proposed local indexes may be backed by SQL:

```text
data/
  scripthashes.dat  script hash → known funding outpoints
  contracts.dat    task, criteria, funding and claim policy
  utxo.dat         available contract outputs
  claims.dat       verified completion and spend references
```

### Locking, task execution and unlocking

```mermaid
flowchart TD
  A[Sponsor locks satoshis in a BSV output] --> B[Publish script hash and task metadata]
  B --> C[Healthcare nodes discover and verify the outpoint]
  C --> D[Eligible node performs authorized task]
  D --> E[Create completion evidence and fresh reward public key]
  E --> F[Construct and validate unlocking transaction]
  F --> G[Broadcast to BSV]
  G --> H[Canonical confirmed spend and settlement]
```

1. **Fund:** The sponsor creates a spendable output whose locking conditions implement the agreed task-claim policy. Publish the script hash, outpoint, value, criteria and public verification material.
2. **Discover:** Any node queries the registry, retrieves the actual transaction/script, checks the network, output amount, hash, confirmed inclusion and current unspent status, and verifies sponsor authorization and contract terms. A hash or inclusion proof alone does not establish that an output remains unspent.
3. **Perform:** The node obtains authorized access to the task and performs it, for example validating a synthetic FHIR event against its schema, checking signed device evidence, verifying a transaction or Merkle proof, or anchoring a batch of authorized commitments.
4. **Prove:** The node generates a fresh claim/reward key pair and a completion receipt bound to the network, contract outpoint, task commitment, result commitment and recipient public key. A task-specific proof or authorized attestation must establish the required conditions. A node signature alone proves control of its key, not that it performed valid work.
5. **Unlock:** The spending transaction references the funding TXID:VOUT and supplies the unlocking solution prescribed by the locking script (such as signatures or verifiable proof data). The node signs locally where required. Check the actual script and transaction, including payout destinations and fees, before broadcast.
6. **Settle:** After the configured confirmation depth, the canonical valid spend consumes that specific UTXO; other nodes can independently verify it and update their indexes. Conflicting claims are not multiple rewards. Any remaining authorized funds become a new output with its own outpoint and approved locking script. Reorganizations may reopen or change provisional contract state.

A public locking script can specify a signature requirement, a task-bound proof, or a combination of conditions. The exact secure script and proof mechanism remain research and testnet implementation work. Public discovery does not make an ordinary P2PKH output a permissionless task contract; such an output requires a signature for its matching key. An overlay rule by itself cannot prevent a consensus-valid but unauthorized spend.

### Key ownership and public access

Publish the locking script, script hash, public keys, task criteria and non-sensitive verification proofs. Private keys, WIFs and wallet seeds stay with their authorized owners and are used **locally to sign**; they are never published in GitHub, the registry or on-chain. A private key intentionally shared with the public gives everyone who possesses it the same signing ability. If it alone authorizes a spend, anybody can take the funds without completing the task. Public-key-based contracts should instead allow any qualifying node to use its own fresh key, with independent evidence or authorization and spending conditions binding the reward destination to the validated claim. Public demonstration keys may be used only in isolated, explicitly disposable testnet examples, never for Trust reserves or real service funds.

A public hash or raw healthcare record is not a substitute for consent or access control. Keep identifiable health data, credentials and clinical results off-chain in authorized exchange; use randomized commitments and non-sensitive task labels in the registry. Cryptographic proof of a transaction or commitment does not establish clinical truth.

### Illustrative funding and settlement (testnet design)

| Accounting item | Satoshis |
|---|---:|
| Public contract funding output | 10,000 |
| Task completion reward | 8,000 |
| Illustrative miner fee | 200 |
| Approved successor reserve output | 1,800 |
| Total accounted | 10,000 |

These are example amounts, not a live UTXO, fee quote or implemented transaction. The actual miner fee is determined from the signed transaction and applicable network policy. The sponsor-approved contract must enforce its payout/change requirements or use an explicitly trusted authorization mechanism. Nodes must not assume permission to spend every output matching a hash.

### Relationship to The Zyamir Trust and UPoV

The Stage II zHealth node-type reserve may, after trustee approval and verification of actual UTXOs, fund public healthcare task contracts and authorized data-anchoring budgets. Independent sponsors may also fund new contracts; validated service fees may replenish the operational reserve. Contract funds, node rewards, miner fees and reserve change are accounted for separately. The Trust's origin allocations and halving-inspired budget rules do not confer authority to spend ordinary historical outputs. Every funded task requires explicit authorization, and finite reserves cannot be guaranteed never to run out.

A funded task contract may be associated with an existing UPoV event/validation opportunity, but its service payment and any block-round infrastructure reward are distinct. Link the contract outpoint and claim receipt to the corresponding event; award at most one eligible validation entry per canonical event opportunity, and do not count the same funding output twice.

### Implementation and security milestones

- Specify versioned registration, lookup and claim schemas; pin the script-hash convention and test vectors.
- Define task-specific, objectively checkable completion rules or explicit authorized attestations; third-party attestation is a trust dependency.
- Design and audit the locking/unlocking scripts, claim-recipient binding, anti-front-running controls, expiry/refund and successor-output conditions. An open bounty must not be an unconditionally spendable output.
- Test two independent nodes discovering the same testnet contract, one successful canonical claim, wrong proof, copied claim, incorrect payout, spent output, duplicate registrations, fee mismatch and reorganization recovery.
- Keep the feature proposed until secure script enforcement, privacy review, authorization and end-to-end testnet settlement are demonstrated.

Technical background: [BSV transaction inputs and outputs](https://docs.bsvblockchain.org/guides/sdks/concepts/how_tx), [BSV Script](https://docs.bsvblockchain.org/important-concepts/details/script), and [script templates](https://docs.bsvblockchain.org/guides/sdks/concepts/templates).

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
