#!/usr/bin/env python3
"""Re-execute the single-channel Division holdouts against authenticated Windows x64 code."""
import argparse
from datetime import datetime, timezone
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import runpy
import struct
import sys
from types import SimpleNamespace


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
VERSION = "1.17.0.0"
BUILD = "12688467_cert_bugfixpatch1_2022-11-23"
PLATFORM = "windows-x64"
CONTEXT = "windows-x64-item-cooldown-single-division-channel"
TERMINAL = "qualified-item-cooldown-division-channel-return"
VERIFIER = "Codex native_promotion_merge_review"
FROZEN_AT = "2026-11-30T01:08:32Z"
HOLDOUTS = {
    "boots-of-swiftness": "86d9d4a1969c8834dfd784b6d46354ac8a48bd725a2914d1393c53dcf8f024ff",
    "gong-of-weakening": "168bd8b70e1d61b8347580a635dec25d402984c2c194fcf26f9f00e98b0ee2aa",
    "totem-of-shielding": "f27ca4b12f2fb2ef9f24b3c9c42e39a540a722909025e2a7dea155db88e15cee",
    "shadow-shifter": "f9d0dec37dd14fe88c48b446a2f3c15401e317d450842f3e0da0640175b2f2d4",
}
ROUTE_RESULTS = {
    "boots-of-swiftness": "717cba7b7da0a9197c4f338f5a614b49c7b5adccedbee71f6870ef1dd337f6e1",
    "gong-of-weakening": "21b7a0b458072f8e15d2730e51485457d2b5cf514e8a8c6b4fd91a23567f66b5",
    "totem-of-shielding": "90b3e64b076118a97091a3c425a97d19867fd18da9b9cebb19c44b8227f0d9f3",
    "shadow-shifter": "e78bf3d2089896d22f988b925061b0002b8f3e5ff72d7ec1266270f16412e6f9",
}
ROUTE_REVIEWS = {
    "boots-of-swiftness": "735e1d4e2a06c8e812aa8b8bdbd7c99ac544fcb583325e9e787efe79ccaf4de5",
    "gong-of-weakening": "a619cd246ff66a713f4523f73e9afa5d7ff4d2bd486a1ec1ac743c629ae59816",
    "totem-of-shielding": "eb6c9fde0ad576f07be7551994c0bd101362e2cfbd41fa0ed08471de8001624a",
    "shadow-shifter": "bfeacfa4326a58817d2af92fa06603e9230ac63e6981356acb930b889572f730",
}
BOOTS = "boots-of-swiftness"
BOOTS_DIR = "boots-timing-adoption"
EXTRA_DIR = "additional-artifact-cooldown-adoption"
ENTRY = 0x3D30E0
RET = 0x3D31CE
ONE = 0x3F800000
INFINITY = 0x7F800000
SIGN = 0x80000000
TOLERANCE = 0x322BCC77
CHANNEL_SPAN = "dcbf72f36bd28b181fb5135fb57a8de8f2ee5d5a3787ac94a1f74322d071c3c1"


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def pinned(path, expected):
    payload = path.read_bytes()
    require(digest(payload) == expected, f"source file drift: {path.name}")
    return payload


def read_dossier(directory, expected):
    dossier = json.loads(pinned(directory / "authenticated-build.json", expected))
    require((dossier["gameVersion"], dossier["build"], dossier["platform"]) == (VERSION, BUILD, PLATFORM),
            "prior route dossier build mismatch")
    root = NATIVE.parent.parent
    for record in dossier["records"]:
        pinned(root / record["path"], record["sha256"])
    return {key: record["sha256"] for group in ("originals", "derived") for key, record in dossier[group].items()}


def load_authentication(options):
    boots = NATIVE / BOOTS_DIR
    extra = NATIVE / EXTRA_DIR
    boots_oracle = boots / "boots-native-oracle.py"
    extra_oracle = extra / "artifact-cooldown-oracle.py"
    boots_pin = "bff3c36d8a36173f66bc4d60d2909ac4c3d812ef94598d5c7ca27e7f93d8bb25"
    extra_pin = "1f474de2ac0982f4036cfe195dc20f25be63070308f375b9df00f1a9315091ba"
    pinned(boots_oracle, boots_pin)
    pinned(extra_oracle, extra_pin)
    boots_source = read_dossier(boots, "aa867a0a71de4ba9344fa7ac7031925fbeeef1b647a622a93f1c3ffb79beed78")
    extra_source = read_dossier(extra, "86575711cb109880e2fa167a4724115e2fdaa1b18156fbca190f306a4bea5cd8")
    base_image, base_digests = runpy.run_path(str(boots_oracle))["authenticate"](options)
    extra_auth = runpy.run_path(str(extra_oracle))
    image, receipt = extra_auth["authenticate"](SimpleNamespace(
        index=options.index, manifest=options.manifest, local_root=options.local_root,
        source_receipt=extra / "artifact-cooldown-source-read.json",
    ))
    require(base_image == image, "prior source sets resolved different Native images")
    additional_digests = {
        "releaseIndex": receipt["releaseIndexSha256"],
        "manifest": receipt["manifestSha256"],
        "originalExecutable": receipt["originalExecutableSha256"],
        "recoveredImage": receipt["recoveredImageSha256"],
        "cookedPackages": {key: value["sha256"] for key, value in receipt["cookedPackages"].items()},
        "originalPak": {key: value for key, value in receipt["originals"].items() if key.endswith(".pak")},
    }

    scopes = {}
    for artifact, previous_sha in ROUTE_RESULTS.items():
        is_boots = artifact == BOOTS
        directory, label = (boots, "boots-native") if is_boots else (extra, f"{artifact}-cooldown")
        previous = json.loads(pinned(directory / f"{label}-oracle-result.json", previous_sha))
        review = json.loads(pinned(directory / f"{label}-contract-review.json", ROUTE_REVIEWS[artifact]))
        require(review["resultSha256"] == previous_sha and previous["oracleSha256"] == (boots_pin if is_boots else extra_pin),
                f"prior route proof chain: {artifact}")
        require(previous.get("artifactId", BOOTS) == artifact and
                (previous["gameVersion"], previous["build"], previous["platform"], previous["context"])
                == (VERSION, BUILD, PLATFORM, "windows-x64-reviewed-default-artifact-path"),
                f"prior route scope mismatch: {artifact}")
        prior_terminal = ("shadow-initial-cooldown-candidate-store" if artifact == "shadow-shifter"
                          else "ordinary-item-cooldown-getter-return")
        require(any(row["terminal"] == prior_terminal for row in previous["outputs"]), f"prior terminal missing: {artifact}")
        source = previous["sourceSha256"]
        dossier, fresh = (boots_source, base_digests) if is_boots else (extra_source, additional_digests)
        for key, value in source.items():
            if isinstance(value, str):
                require(value == fresh[key] == dossier[key], f"changed source {key} for {artifact}")
            else:
                require(all(digest_value == fresh[key][name] == dossier[name] for name, digest_value in value.items()),
                        f"changed source set {key} for {artifact}")
        scopes[artifact] = source
    return image, scopes, extra_auth["PROFILES"]


def require_call(image, at, target, opcode=0xE8):
    require(image[at] == opcode and at + 5 + struct.unpack_from("<i", image, at + 1)[0] == target,
            f"changed route edge {at:#x} to {target:#x}")


def check_paths(image, profiles):
    require(digest(image[ENTRY:0x3D31D6]) == CHANNEL_SPAN, "changed single-channel code")
    require(struct.unpack_from("<I", image, 0x30D9390)[0] == TOLERANCE and
            struct.unpack_from("<I", image, 0x30C7830)[0] == 0x7FFFFFFF and
            struct.unpack_from("<I", image, 0x3CC0548)[0] == ONE,
            "changed channel operand constants")
    name = "ItemCooldownMultiplier\0".encode("utf-16le")
    require(image[0x31B7250:0x31B7250 + len(name)] == name and
            0x7C3419 + struct.unpack_from("<i", image, 0x7C3415)[0] == 0x31B7250,
            "changed ordinary multiplier descriptor name")
    require_call(image, 0xAECBD0, 0x7C33B0)
    require_call(image, 0xAECBDB, 0x37C370)
    require_call(image, 0xAE8D0D, 0xAECAE0)
    require_call(image, 0xAE6070, 0xAE8C90)
    require_call(image, 0xB41318, 0xAE8C90, 0xE9)
    require_call(image, 0xB44EED, 0xAE8C90)
    require_call(image, 0xB43A76, 0xAECAE0)
    require(digest(image[0xB43A7B:0xB43A83]) == "9f553b2d5a6d1af7b43db49441cccf51a663babcd9a5049c95791e704c883c6f",
            "changed Shadow candidate store")
    for artifact, profile in profiles.items():
        require(struct.unpack_from("<Q", image, profile["vtableSlot"])[0] == 0x140000000 + profile["activationEntry"],
                f"changed activation vtable: {artifact}")


def rational(word):
    exponent = (word >> 23) & 0xFF
    fraction = word & 0x7FFFFF
    require(exponent != 0xFF, "nonfinite binary32 word has no rational value")
    scale = Fraction(2) ** ((exponent or 1) - 150)
    mantissa = fraction | (0x800000 if exponent else 0)
    return (-1 if word & SIGN else 1) * mantissa * scale


def rounded_binary32(value):
    if value == 0:
        return 0
    sign = SIGN if value < 0 else 0
    value = abs(value)
    exponent = value.numerator.bit_length() - value.denominator.bit_length()
    if value < Fraction(2) ** exponent:
        exponent -= 1
    spacing = Fraction(2) ** max(exponent - 23, -149)
    exact_steps = value / spacing
    steps, remainder = divmod(exact_steps.numerator, exact_steps.denominator)
    doubled = remainder * 2
    if doubled > exact_steps.denominator or (doubled == exact_steps.denominator and steps & 1):
        steps += 1
    if exponent < -126:
        return sign | steps
    if steps == 1 << 24:
        steps >>= 1
        exponent += 1
    if exponent > 127:
        return sign | INFINITY
    return sign | ((exponent + 127) << 23) | (steps & 0x7FFFFF)


def input_word(value):
    require(type(value) in (int, float), "oracle numeric case must have a JSON number")
    as_binary64 = float(value)
    if as_binary64 == 0:
        return SIGN if struct.pack(">d", as_binary64)[0] & 0x80 else 0
    return rounded_binary32(Fraction.from_float(as_binary64))


def model(base, records):
    denominator = ONE
    intermediate_overflow = False
    for word, qualified in records:
        if not qualified:
            continue
        if denominator & 0x7FFFFFFF == INFINITY:
            continue
        summed = rounded_binary32(rational(denominator) + rational(word))
        if summed & 0x7FFFFFFF == INFINITY:
            denominator = summed
            intermediate_overflow = True
            continue
        denominator = rounded_binary32(rational(summed) - 1)
    denominator_used = ONE if denominator & 0x7FFFFFFF <= TOLERANCE else denominator
    # The native Add array is empty, so the final ADDSS adds +0 before multiplying by +1.
    numerator = rational(base)
    negative_denominator = bool(denominator_used & SIGN)
    if denominator_used & 0x7FFFFFFF == INFINITY or numerator == 0:
        result = SIGN if negative_denominator else 0
    else:
        result = rounded_binary32(numerator / rational(denominator_used))
    magnitude = result & 0x7FFFFFFF
    if intermediate_overflow or negative_denominator or magnitude >= INFINITY or \
            (numerator != 0 and magnitude < 0x00800000):
        state = "unsupported"
    else:
        state = "known"
    return denominator, denominator_used, result, state


class NativeChannel:
    IMAGE_BASE = 0x140000000
    HEADER = 0x60000000
    RECORDS = 0x60001000
    STACK = 0x70000000
    STOP = 0x71000000

    def __init__(self, image, engine, regs):
        self.regs = regs
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        for page in (0x3D3000, 0x30C7000, 0x30D9000, 0x3CC0000):
            self.vm.mem_map(self.IMAGE_BASE + page, 0x1000)
            self.vm.mem_write(self.IMAGE_BASE + page, image[page:page + 0x1000])
            self.vm.mem_protect(self.IMAGE_BASE + page, 0x1000, engine.UC_PROT_READ | engine.UC_PROT_EXEC)
        self.vm.mem_map(self.HEADER, 0x2000)
        self.vm.mem_map(self.STACK, 0x10000)
        self.vm.mem_map(self.STOP, 0x1000)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.observe)

    def read(self, name):
        return self.vm.reg_read(getattr(self.regs, "UC_X86_REG_" + name))

    def seed(self, name, value):
        self.vm.reg_write(getattr(self.regs, "UC_X86_REG_" + name), value)

    def observe(self, _vm, address, _size, _unused):
        rva = address - self.IMAGE_BASE
        require(ENTRY <= rva <= RET, f"outside Native Division leaf: {rva:#x}")
        self.executed.add(rva)
        if rva in (0x3D3194, 0x3D319A):
            self.ordered_reads[rva].append((self.read("RDX") - self.RECORDS) // 0x28)
        if rva in (0x3D31AC, 0x3D31C2):
            self.denominators[rva] = self.read("XMM2") & 0xFFFFFFFF

    def run(self, base, records):
        self.executed = set()
        self.ordered_reads = {0x3D3194: [], 0x3D319A: []}
        self.denominators = {}
        headers = bytearray(0x40)
        struct.pack_into("<Qii", headers, 0x20, self.RECORDS, len(records), len(records))
        entries = bytearray(len(records) * 0x28)
        for index, (word, qualified) in enumerate(records):
            struct.pack_into("<I", entries, index * 0x28 + 0x10, word)
            entries[index * 0x28 + 0x21] = qualified
        self.vm.mem_write(self.HEADER, bytes(headers))
        if entries:
            self.vm.mem_write(self.RECORDS, bytes(entries))
        initial_stack = self.STACK + 0x8008
        self.vm.mem_write(initial_stack, struct.pack("<Q", self.STOP))
        self.seed("RCX", self.HEADER)
        self.seed("XMM1", base)
        self.seed("RSP", initial_stack)
        self.seed("MXCSR", 0x1F80)
        self.vm.emu_start(self.IMAGE_BASE + ENTRY, self.STOP, count=10000)
        require(self.read("RIP") == self.STOP and self.read("RSP") == initial_stack + 8 and RET in self.executed,
                "did not return through the Native normal-channel RET")
        require(self.ordered_reads[0x3D3194] == list(range(len(records))) and
                self.ordered_reads[0x3D319A] == [i for i, (_, qualified) in enumerate(records) if qualified],
                "Native record predicate or traversal order differs")
        require({0x3D31B6, 0x3D31BD, 0x3D31C2, 0x3D31C6, 0x3D31CA} <= self.executed,
                "missing native arithmetic or comparison instruction")
        return (self.denominators[0x3D31AC], self.denominators[0x3D31C2], self.read("XMM0") & 0xFFFFFFFF)


def evaluate(oracle, row, state):
    request = row["input"]
    require(request["otherOperationsAbsent"] is True and request["singleChannelConfirmed"] is True,
            "native fixture must explicitly confirm the supplied channel")
    base = input_word(request["baseMultiplier"])
    records = [(input_word(record["magnitude"]), record["qualified"]) for record in request["divisionRecords"]]
    expected = model(base, records)
    actual = oracle.run(base, records)
    require((*actual, state) == expected, f"exact binary32 model or guard state mismatch for {row['id']}")
    return {"id": row["id"], "claim": row["claim"], "terminal": TERMINAL, "bits": f"{actual[2]:08x}"}, {
        "id": row["id"], "rawDenominatorBits": f"{actual[0]:08x}", "divisorBits": f"{actual[1]:08x}",
        "fallbackExecuted": 0x3D31BF in oracle.executed,
        "qualifiedRecordIndices": oracle.ordered_reads[0x3D319A],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("local-root", "index", "manifest", "output-dir"):
        parser.add_argument("--" + flag, type=Path, required=True)
    options = parser.parse_args()
    started = utc_now()
    require(FROZEN_AT < started, "fixture must precede run")
    fixtures = {artifact: json.loads(pinned(HERE / f"{artifact}-division-holdout.json", expected))
                for artifact, expected in HOLDOUTS.items()}
    image, sources, profiles = load_authentication(options)
    check_paths(image, profiles)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected Unicorn version")
    oracle = NativeChannel(image, unicorn, x86_const)
    summaries = {}
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for artifact, fixture in fixtures.items():
        expected_scope = {"artifactId": artifact, "build": BUILD, "context": CONTEXT,
                          "gameVersion": VERSION, "platform": PLATFORM}
        require(all(fixture[key] == value for key, value in expected_scope.items()), f"fixture scope mismatch: {artifact}")
        outputs, trace = zip(*(evaluate(oracle, row, "known") for row in fixture["nativeCases"]))
        require(outputs[5]["bits"] != outputs[6]["bits"], f"fixture failed to discriminate record order: {artifact}")
        require(trace[3]["fallbackExecuted"] and trace[3]["rawDenominatorBits"] == "00000000" and
                trace[7]["qualifiedRecordIndices"] == [0, 2], f"fixture missed fallback or skip: {artifact}")
        raw_guards = []
        for row in fixture["guardCases"]:
            if row.get("observeNative"):
                output, detail = evaluate(oracle, row, "unsupported")
                raw_guards.append({**detail, "bits": output["bits"]})
        result = {
            "schemaVersion": 1, **expected_scope, "verifier": VERIFIER, "holdoutFrozenAt": FROZEN_AT,
            "holdoutSha256": HOLDOUTS[artifact], "oracleSha256": digest(Path(__file__).read_bytes()),
            "startedAt": started, "verifiedAt": utc_now(), "sourceSha256": sources[artifact],
            "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
            "method": "Authenticated Windows x64 leaf execution with explicit post-stack channel inputs and exact rational RN-even cross-check",
            "nativeLeafSpanSha256": CHANNEL_SPAN,
            "priorScopeEvidence": {"resultSha256": ROUTE_RESULTS[artifact], "contractReviewSha256": ROUTE_REVIEWS[artifact]},
            "outputs": outputs, "nativePathObservations": trace, "unsupportedNativeObservations": raw_guards,
        }
        path = options.output_dir / f"{artifact}-division-oracle-result.json"
        path.write_text(json.dumps(result, indent=2) + "\n")
        summaries[artifact] = {"outputs": len(outputs), "guardObservations": len(raw_guards), "sha256": digest(path.read_bytes())}
    print(json.dumps(summaries, indent=2))


if __name__ == "__main__":
    main()
