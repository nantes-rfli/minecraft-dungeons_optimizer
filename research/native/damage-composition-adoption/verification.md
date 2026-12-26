# Independent Damage Native replay

The development inputs were the published Native composition study and the pre-existing authenticated Cooked source reader for normal ranged weapons. The Product evaluator was developed separately. I did not read it or its browser fixtures. I chose the independently held values and the explicit boundary cases, wrote only `holdout.json`, and committed it before executing the Windows x64 Native replay.

- Frozen at `2026-12-21T04:50:18.380926Z`. Holdout-only commit `8bc22f745530d694e42eb1624137607c465a087d`, recorded at `2026-12-21T13:50:34+09:00`.
- Inputs SHA-256 `e1df883f1dc0daf02f8772b9d5650e770cf06bfcb8277df38329a57e8a66a805`.
- Of 169 input cases, 91 independently selected cases include 90 known outputs and one executed signed-HUD overflow. The 25 required-domain reconstructions reproduce the named tiers and closed-domain endpoints. The 53 contract guards cover unsupported or unknown requests and do not assert game behavior in malformed states. No stored expected output is present in the holdout.

| Family | Known | Unsupported | Unknown |
| --- | ---: | ---: | ---: |
| Coefficient | 16 | 8 | 2 |
| Hit | 37 | 17 | 4 |
| Card | 25 | 6 | 2 |
| Inverse card | 31 | 6 | 2 |
| Guardian | 6 | 6 | 1 |
| Total | 115 | 43 | 11 |

## Authenticated inputs and replay boundaries

The replay re-reads the publisher's release index and build manifest, verifies their linkage, verifies complete original EXE and PAKs 0, 4 and 5 against the manifest size and SHA-1 and authenticated SHA-256, and checks the continuous-run recovery receipt for the mapped game image. It independently re-reads relevant package headers and payloads from the original PAK indexes and requires binary equality when parsing CDOs. The existing `ranged-magnitude-sources.py` reader separately re-authenticates 46 related Cooked members and all source field ranges of its raw evidence, and checks the exact previous source receipt. The adopted ordinary ranged input binding is a dependency, while the present replay executes its new terminals and cases directly. `source-proof.json` includes paths, member ranges and checksums, English ItemType locators, native parent or Blueprint parent names, the resolved ranged parameters, and SDK checks. It contains no original binaries, raw package payloads, or decoded complete assets.

The independent machine loads the authenticated recovered image and the separately authenticated Microsoft reference SDK `ucrtbase.dll` 10.0.22621.1. The named `powf` forwarder and export are verified, with the SSE2 route selected and MXCSR `0x1f80`. The original copy path for fixed-enchantment rows uses the SDK `memcpy` export from the same pinned DLL. Allocators are supplied preallocated synthetic storage at the indicated call boundaries. The actual class checks, native record writes, keyed property evaluation, and arithmetic instructions execute. All supplied objects and states are synthetic. No runtime gameplay, world creation, game-owned allocation, active-effect lifecycle, saved player state, display rendering, or physical target HP consequences were measured.

## Native terminals

- Power ID51 uses separate tier 1–3 and Sharpness ID1 uses the already aggregated, eligible same-source level 1–12. The normal role3 callback branch is checked. Actual level assignment, registered functor `acffb0`, SDK `powf`, keyed spec write and read are executed. Role2 and Power's alternate mob path are separate Native controls. The previous normal-context aggregation claim is a dependency where Sharpness level is derived from multiple records. No effect-removal success or live callback count is inferred.
- The standard ranged damage modifier is ID11. Native ctor `9210df` emits the default, the authenticated Cooked override changes it to the 1.30f word, and `937981` writes that value. Native GE registration identifies operation 1, magnitude kind 3, and the matched attack attribute and source-specific key. Named Hunter's, Archer's, Phantom, and Frost Bite CDO identities and localized names were checked. Hunter's `[8,11]` and Phantom `[1,11]` are native parent records. Archer's child owns its additional aura ID13 record and inherits ID11. Frost Bite's named parent pointer loads Phantom and the original parent-property extract and append route yields the inherited ID11 once. The named catalog inputs are supplemental identity reconstruction, separate from independent input cases.
- A hit evaluates explicit signed pre-H, magnitude, positive flat increase, and ordered qualifying one-stack modifier records. The actual stack and channel routes execute `3d2510` and the `3d4120` capture evaluators within `7b0370`. Each known hit records all eight native capture successes and the effective attack and power channel bits. Nonqualifying records, native float rounding and the power channel at `2^24` are observed. Reversing two eligible attack multiplier records can change the displayed integer. The conditional Cue display uses the absolute signed custom word through the original `783aa0` setter. An executed overflow reaches the native negative int32 sentinel, and the direct-Cue contract withholds that integer. With no direct-Cue equality assertion, the known signed custom result is retained without a HUD value.
- Unchanting ID68 role, gear-kind, target resolution, and Mob class guards execute in the original melee and ranged callbacks. The resolved Enchanted-tag predicate is an explicit input at the call boundary, and the omitted notification is conditioned to leave the operands unchanged. The callback writes the negative melee spec or the positive ranged H followed by the native signed write. Both callback orders for melee Unchanting and Committed I were independently run. Committed uses the original binary32 division at `a5c0af`, the normal Tier-I coefficient path at `a5c0e0`, and keyed signed-spec update at `a6a831`. These are pre-Increase values. The model makes no claims about other target tags or callback orders beyond those explicit inputs.
- The card route uses the actual `a20e30` stat13/14/16 getter with the five authenticated normal, one-projectile Cooked profiles and no selected override class, conditioned on the explosion value not exceeding the direct projectile value. A supplemental alternate explosion control demonstrates that the original stat getter can change with this value. The card stat then follows `b81c81` (lower) or `b81cd1` (upper) and `c868f0`. Ordinary Bow, Shortbow, Longbow, Power Bow, and Heavy Crossbow are scoped. Heavy Crossbow has one reading, and the other four have two. The charged Shortbow stat word `42778000` differs from its combat baseline word `42777fff` obtained through the actual projectile initialization and H0 arithmetic. The source stat and hit base are separate. The 31 known inverse cases use the actual formatter for every binary-search comparison (3,408 queries in total), on the complete positive binary32 word interval `3f800000` through `4b800000`. The signed-int32-safe displays are monotonic in the magnitude word because the positive stat scaling, binary32 rounding, and positive integer rounding are nondecreasing. The intersection stores both endpoints, the count, and the in-domain adjacent Native readings. Empty means no reference-model match. It does not identify actual generated Power values or their probability.
- Guardian's named Native `Longbow_Unique1` entry writes fixed Supercharge ID66, Level 1, and separate Rarity 2 in a 20-byte record. The original catalog copy stages `b67390`, `b1bc40`, `b64dea`, and `b1b6a2` preserve those bytes. The actual charged flag and role guard on registered callback `ab8fd0` are tested. The two coefficient evaluations and projectile field writes to `+c24` and `+348` are observed, followed by conditional H0 arithmetic. Tier 2 has a supplemental distinct coefficient control and is not used as Guardian's fixed Tier. The authenticated Guardian arrow inherits the usual Longbow arrow but has an `ImpactActionHandler` override, and the weapon binds its own projectile. Its real full attack and neutral-card route were not established, so this scope withholds actual Guardian card inverse and hit composition. Elite Power Bow and Phantom Bow fixed Power neutral-card double-counting was not resolved by this study and their card cases remain unsupported.

## Reproduction

Run from the repository worktree, using the private original archive directory and the worktree as the authenticated-source-reader repository.

```sh
python3 -B research/native/damage-composition-adoption/oracle.py \
  --local-root /Users/nanto/Development/minecraft-dungeons_optimizer/local-game-data \
  --repo "$PWD" \
  --holdout research/native/damage-composition-adoption/holdout.json \
  --output /tmp/damage-native-replay
cmp /tmp/damage-native-replay/oracle-result.json research/native/damage-composition-adoption/oracle-result.json
cmp /tmp/damage-native-replay/source-proof.json research/native/damage-composition-adoption/source-proof.json
```

Final-code replay ran from `2026-12-21T10:54:55.521865Z` to `2026-12-21T10:55:10.362581Z`. The second complete independent replay ran from `2026-12-21T10:55:39.737013Z` to `2026-12-21T10:55:55.205435Z` with identical source-proof and result bytes (`cmp` exit 0 for both). The first pass before supplemental catalog-transfer improvements also yielded identical normalized cases.

- Oracle SHA-256 `9aedeeb800362a30dbfda45dc921e33efd03e436e3c83533e829efd1260c2f55`.
- Source-proof SHA-256 `c2b5f06434b0a4ea7221068343ae557d7e74c0a7e5e585a65a7f26fff3b89dbd`.
- Result SHA-256 `0ef3229024897d00ea274bb218d04459257ae4a5f9e2f948e9af1a2b12287894`.
