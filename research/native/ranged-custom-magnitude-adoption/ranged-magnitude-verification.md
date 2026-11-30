# Independent Native verification of Ranged custom magnitude

The five scoped claims cover nine shot modes for Bow, Shortbow, Longbow, Power Bow and Heavy Crossbow in the authenticated Windows x64 build of game version 1.17.0.0. The terminal is the signed binary32 result in XMM0 at the original Ranged calculation return `0x7b04c1`, upstream of Health application.

The holdout files and exact comparison criteria were frozen at `2026-11-30T06:22:51Z`. Independent Native execution matched all 51 terminal words and intermediate checkpoints against a rational round-to-nearest-even model. The adopted Domain returned the same words and classified all 145 guards as specified. The Native run also observed the out-of-range arithmetic in 10 selected guards. The SDK and Power effect replay separately checked all 268 distinct words in the pinned 269-row reference table.

## Authenticated inputs

The release index pins the Mojang manifest and its build. The official manifest authenticates the original Shipping EXE and chunk 4 PAK by whole-file size and SHA-1. The independent reader recalculated SHA-256, verified the mapped image against the retained reconstruction receipt and read all 46 individual Cooked members from the authenticated PAK. Each selected member's stored header and payload SHA-1, expanded size, decoded SHA-256 and equivalence to the historical extraction were checked. The historical Raw field ranges were compared to the re-read Cooked bytes. The [source read](./ranged-magnitude-source-read.json) records the selected offsets and baseline input words. The [build dossier](./authenticated-build.json) specifies the established source inputs and their digests.

The two reference SDK DLLs were independently re-read via bounded HTTPS requests for the selected members of Microsoft's NuGet SDK ZIP. The pinned member paths, CRC32, byte lengths and SHA-256 matched. The Native runner verified the export and forwarder, bound the actual SDK `powf` export, selected the SDK's SSE2 dispatch and set MXCSR to `0x1f80`. The loaded provider and FP environment of an actual game process remain unknown.

## Native arithmetic and explicit boundaries

- The selected Cooked weapon and projectile inheritance provide the exact baseline words. The oracle executes the charge selection and weapon factor store at `0xa19894`, the original default G store at `0x823589`, and the land collision arithmetic through `0x83b887`. The explicit ordinary-shot contract keeps the post-event magnitude equal to that value. It does not observe mutable game event behavior.
- The same declared bound FName key is used in the code that writes the hit at `0x82f7d1 → 0x3ca070` and the code that reads it at `0x3b5140 → 0x3b0b00`. The verified branches use a caller-provided existing entry in the Native map. The game runtime's FName numbering, allocation and gameplay-event state are outside the replay.
- The supplied internal ItemPower word passes through the Native spec writer and reader at `0x3c99f1` and `0x3b4ac0`. The oracle then executes `0x7b02e0 → 0xb88f20` and the actual SDK `powf`, the Native default custom scaling, the `0x3d2510` stack helper and `0x3d30e0` channel evaluator. The latter uses a single qualified Multiplicative record and a channel base of one. This scoped aggregation produces Q for the later capture.
- The original Ranged calculator runs continuously from `0x7b0370` through its own RET. The only execution hook that substitutes an external service is at `0x3d4120`, where it provides the declared resolved capture word after checking the original caller, exact descriptor offset, same effect spec, stack evaluation object and output pointer. The agreed source and target capture positions are recorded in the pinned Native evidence. The original signed hit lookup, Increase sign flip, add, all seven ordered products and return execute unchanged.
- The result covers the stated baseline, capture, provider and aggregation inputs. Weapon-derived effective attributes, capture writers, target acceptance, Health routing or loss, full shot cadence, and DPS require separate evidence.

## Reproducing the comparison

With the already authenticated private release inputs and the pinned reference SDK members available, run the following commands. The runner produces only a new scoped JSON report. The private source files stay outside the repository.

```sh
python3 -B research/native/ranged-final-20261101/fetch_crt.py --output-dir "$REF_CRT_DIR"
python3 -B research/native/ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py \
  --index "$RELEASE_INDEX" --manifest "$MOJANG_MANIFEST" --local-root "$MCD_LOCAL" \
  --sdk-root "$REF_CRT_DIR" --output-dir "$OUT_DIR"
```
