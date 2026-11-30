# Independent Native verification of a single ItemCooldownMultiplier Division channel

`Codex native_promotion_merge_review` froze the four holdouts on 2026-11-30 at 01:08:32 UTC and shared their SHA-256 digests before execution. The verified run used Unicorn 2.1.4 from 01:12:11 to 01:12:24 UTC. For each of Boots of Swiftness, Gong of Weakening, Totem of Shielding and Shadow Shifter, 11 supported binary32 returns and six raw returns at excluded arithmetic boundaries matched an independent exact-rational round-to-nearest-even check. All 44 supported results and 108 input and arithmetic guard decisions also matched the Domain evaluator. The four contract-review records bind the result and contract digests separately.

## Original sources and artifact routes

The oracle independently re-authenticates the publisher's release index, file manifest, Shipping executable, relevant PAKs and the individual Cooked entries. It checks the recovered image against its reconstruction receipt and verifies the same image and source digests against the previous Boots and additional Artifact build dossiers. The authenticated single-channel leaf at `0x3d30e0..0x3d31d5` has SHA-256 `dcbf72f36bd28b181fb5135fb57a8de8f2ee5d5a3787ac94a1f74322d071c3c1`. The four new result files also identify the previously reviewed route result and contract review by digest. The calculation uses Windows x64 build `12688467_cert_bugfixpatch1_2022-11-23`, game version 1.17.0.0. [Boots dossier](../boots-timing-adoption/authenticated-build.json) · [Additional Artifact dossier](../additional-artifact-cooldown-adoption/authenticated-build.json)

| Artifact | Resolved consumer of the channel value |
| --- | --- |
| Boots of Swiftness | `0xae6070 → 0xae8c90` reaches the ordinary getter via `0xae8d0d`. |
| Gong of Weakening | `0xb41318` dispatches to common activation after target handling, then takes the same ordinary getter route. |
| Totem of Shielding | Activation calls `0xae8c90` at `0xb44eed` and takes the same getter route before creating the shield Actor. |
| Shadow Shifter | `0xb43a76` invokes the ordinary getter after the accepted self-effect branch. `0xb43a7b` stores the initial candidate in item `+0x538`. |

For each route the ordinary getter selects the named `ItemCooldownMultiplier` descriptor through `0xaecbd0 → 0x7c33b0`, reads the resolved owner's attribute at `0xaecbdb → 0x37c370`, and uses it at `0xaecc56`. The earlier route proofs exercise these consumers with explicit supplied captures. The new oracle checks the source bindings and executes the complete channel leaf. Tome's artifact-specific getter route remains held. [Boots route proof](../boots-timing-adoption/boots-native-verification.md) · [Gong, Totem and Shadow route proofs](../additional-artifact-cooldown-adoption/artifact-cooldown-verification.md)

## Executed boundary

At the native entry, RCX points to four operation-array headers and XMM1 carries the explicitly supplied binary32 base. Additive, Multiplicative and Override have zero count. The Division header at `RCX+0x20` points to ordered 40-byte records. The native comparison at `0x3d3194` reads each record's resolved qualification at `+0x21`. The add at `0x3d319a` reads the post-stack magnitude at `+0x10` only for qualified records. The instruction observer records the order and the indices that reach that add. The four holdouts include an interleaved skipped record and an order pair with distinct result bits in every artifact scope.

The denominator starts at binary32 one. Each qualified entry performs `F(F(D + m) - 1)`, where `F` is the x64 SSE rounding under MXCSR `0x1f80`. The native near-zero branch at `0x3d31ac..0x3d31bf` changes a reachable zero denominator to one. The cases include that actual transition and a positive nonzero denominator reached by the same loop. The evaluator computes `F(F(F(+0 + base) * 1) / D)` and returns at `0x3d31ce`. The holdouts verify a `-0` base returns `+0` with a positive divisor. The emulator starts at the original entry, reports the result from XMM0 after the original `RET`, and performs no service calls or intermediate register writes. The supplied state starts after qualification, stack adjustment and the owner/channel selection. Deriving records from equipment, actual effect application, the separate `ItemCooldownOverride` attribute and subsequent use timing are outside this terminal.

The reported `outputs` contain supported dimensionless multipliers. `unsupportedNativeObservations` records raw leaf results for negative divisor, intermediate overflow, result overflow and underflow boundaries. The Product contract returns Unsupported for those cases. The independent program uses the earlier source authenticators for provenance and derives expectations from an exact rational calculation on the new frozen cases.

## Reproduction

Run the following with the retained, authenticated local originals and release documents. The four result digests will differ on a new run because the recorded execution timestamps change. The fixture digests, source digests, outputs, route evidence and native observations should match.

```sh
python3 -B research/native/qualified-item-cooldown-division-adoption/qualified-item-cooldown-division-oracle.py \
  --local-root "$MCD_LOCAL" --index "$RELEASE_INDEX" --manifest "$RELEASE_MANIFEST" --output-dir "$OUTPUT_DIR"
```
