# Independent Native verification of Soul Knife primary Lunge

The two claims cover the signed binary32 result of one accepted ordinary primary Lunge for Soul Knife and Eternal Knife. Both use Windows x64 game version 1.17.0.0, build `12688467_cert_bugfixpatch1_2022-11-23`. The verified terminal is XMM0 at the original `0x7b04c1` return, upstream of Health application.

The holdouts and exact comparison criteria were frozen at `2026-12-01T13:09:52Z`. Independent x64 execution and a rational round-to-nearest-even model agree on all 20 signed results and their ordered arithmetic checkpoints. The Domain returns the same 20 binary32 words and classifies all 58 guards as specified. Each item has explicit positive and negative zero cases and a case that rounds a nonzero product to negative zero at the final multiplication. The original arithmetic also reached two overflow cases and two nonzero subnormal cases. The reference SDK replay separately checks all 268 distinct ItemPower words in the pinned 269-row table.

## Source binding

The official Mojang release index selects the manifest, which pins the original executable and chunk 0, 4 and 5 PAKs by raw size and SHA-1. The reader recalculates those digests and SHA-256, verifies the retained executable-to-mapped-image receipt and reads only the 23 individually identified Cooked members through the authenticated PAK entry headers. The 23 members include the three items' own instance, actor and animation pairs, the Eternal Knife and Truthseeker fixed enchantment pairs and the English localization resource. The independent reader resolves the three own instance CDOs and both enchantment CDOs using their individual PAK bytes. The localization parser confirms Eternal Knife and Truthseeker in the `ItemType` namespace. Only the selected metadata and digests are recorded. [Authenticated build](./authenticated-build.json) · [Source read](./melee-primary-lunge-source-read.json)

The reference UCRT and its math forwarder were re-read from the official Microsoft.Windows.SDK.CPP 10.0.22621.1 ZIP by bounded HTTPS requests. Their size, ZIP CRC32, SHA-256, `powf` export and forwarder match the pinned provider. The oracle uses the actual DLL code with SSE2 dispatch and MXCSR `0x1f80`. The loaded CRT and FP environment of a live game process remain outside this reference contract.

## Native execution boundary

- Each authenticated item supplies its own single `TargetAndSplash` row with Damage word `430c0000`. The original Melee subtype and `+0x508` getter reach the Native component copy at `0x9f6660` and select index zero. Native instructions at `0x9d13d9` copy the selected row, and the original event prologue keeps that pointer. With the primary target explicitly bound, `0x9cd8d7` loads Damage and the equal-target branch at `0x9cda25` bypasses splash multiplication. Asset and montage resolution, object handles, allocation and imported memory copying use explicitly supplied bindings.
- The original `0x9cdaac` sign instruction carries the result into the ordinary `MeleeDamageGameplayEffect` path and Native `0x3ca070` writer. The oracle supplies the resolved source ASC context, accepted effect spec and existing FName entry. It confirms the original writer and `0x3b5140` reader use the same Native key slot, `0x4484498`, and the same bound spec. Live context selection and spec allocation are outside the execution interval.
- Eternal Knife executes the original fixed-entry installation for enchantment `0x16`, Tier I. The Cooked `TriggerChance` word `3e4ccccd` resolves to the Native reflected field at `+0x200`. With the equipped Melee item bound, the original event callback `0xab65d0` passes eligibility and executes the RNG, comparison and failed-proc return `0xac940a/0xac9411 → 0xac965d`. The same bound ordinary FName entry is unchanged. The larger runtime dispatcher, event ordering, successful proc and soul outcomes are outside this execution.
- The original ItemPower spec writer and `0x7b02e0 → 0xb88f20` invoke SDK `powf`. The Native custom defaults, `0x3d2510` stack helper and `0x3d30e0` channel evaluator use one qualified multiplicative record and a channel base of one. The Melee Power descriptor receives this verified Q.
- The class registration identifies `MeleeModDamageCalculation` and the original constructor's Melee vtable selection. The calculator runs from `0x7b0370` through the real return. At `0x3d4120` the oracle supplies the resolved capture words after checking the Native caller, same spec, descriptor offset, evaluation payload and output pointer. The original same-key read, signed Increase, sum, seven ordered multiplication stages and return execute in the mapped executable. The hit must have been accepted with the specified source, target, capture, provider and event conditions. Capture derivation, Health application, full Lunge timing and DPS require separate verification.

Truthseeker's identity and own Lunge are authenticated. Its fixed Committed I can read effective target HP and rewrite the same damage key at `0xa6a846/0xa6a859`. The target-health and Tier I coefficient path remains open, so Truthseeker stays outside both verified claims.

## Reproduce

Use the pinned private release inputs and reference SDK members. The commands produce scoped JSON results containing metadata and binary32 words.

```sh
python3 -B research/native/ranged-final-20261101/fetch_crt.py --output-dir "$REF_CRT_DIR"
python3 -B research/native/melee-soul-knife-adoption/melee-primary-lunge-oracle.py \
  --index "$RELEASE_INDEX" --manifest "$MOJANG_MANIFEST" --local-root "$MCD_LOCAL" \
  --sdk-root "$REF_CRT_DIR" --output-dir "$OUT_DIR"
```
