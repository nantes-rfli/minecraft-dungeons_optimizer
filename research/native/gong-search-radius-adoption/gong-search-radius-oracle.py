#!/usr/bin/env python3
"""Replay the original Gong activation through the call that receives the radius."""

import argparse
from fractions import Fraction
import json
from pathlib import Path
import runpy
import sys


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
SOURCE = runpy.run_path(str(HERE / "gong-search-radius-sources.py"))
EMU_HELPER = NATIVE / "additional-artifact-cooldown-adoption/artifact-cooldown-oracle.py"
MATH_HELPER = NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py"
PRIOR = runpy.run_path(str(EMU_HELPER))
MATH = runpy.run_path(str(MATH_HELPER))
require, digest = SOURCE["require"], SOURCE["digest"]
add, mul, rational, round_word = (MATH[key] for key in ("add", "mul", "rational", "round_word"))
VERSION, BUILD, PLATFORM = (SOURCE[key] for key in ("VERSION", "BUILD", "PLATFORM"))
CLAIM = "artifact.gong-of-weakening.target-search-radius-argument"
CONTEXT = "windows-x64-gong-ordinary-target-search"
TERMINAL = "gong-target-search-radius-argument"
HOLDOUT = "gong-target-search-radius-holdout.json"
HOLDOUT_DIGEST = "fcd0b29552933968d69ff060fcb9b69b7aea0b2f811a57e3fa3ce0bb05d0d525"
FROZEN_AT = "2026-12-02T06:13:47Z"
VERIFIER = "Codex native_promotion_merge_review"
HOLDOUT_AUTHOR = "Codex armor_max_health_native_oracle"
ACTIVATION_DISPATCH, ACTIVATION, SEARCH_CALL, SEARCH = 0xB06E38, 0xB41260, 0xB464D1, 0x8212D0
INSTANCE_VTABLE, FUNCTOR_VTABLE = 0x32F8F88, 0x330E6A8
ONE, SIGN, COUNT_18, THREE_QUARTERS = 0x3F800000, 0x80000000, 0x41900000, 0x3F400000
END_SCALE, PROGRESSION, DECAY = 0x3F151515, 0x3E1C9C9C, 0x3EA8F5C3
LITERALS = {0x331C410: PROGRESSION, 0x331C414: END_SCALE, 0x30CA84C: THREE_QUARTERS,
            0x3142B24: DECAY, 0x3CC0548: ONE}


def div(left, right):
    return round_word(rational(left) / rational(right))


def expected(power, radius_base):
    upper = add(mul(COUNT_18, END_SCALE), ONE)
    span = add(upper, ONE ^ SIGN)
    normalization = div(add(power, ONE ^ SIGN), span)
    coefficient = mul(COUNT_18, PROGRESSION)
    scaled = mul(normalization, coefficient)
    clamped = 0 if scaled & SIGN else scaled
    denominator = add(mul(clamped, DECAY), ONE)
    factor = add(add(THREE_QUARTERS, div(THREE_QUARTERS, denominator) ^ SIGN), ONE)
    raw = mul(factor, round_word(Fraction(radius_base)))
    integral = int(rational(raw))
    return {"boundCount": 19, "coefficientBits": coefficient, "normalizationLowerBits": ONE,
            "normalizationUpperBits": upper, "normalizationSpanBits": span, "normalizedPowerBits": normalization,
            "scaledPowerBits": scaled, "clampedPowerBits": clamped, "factorDenominatorBits": denominator,
            "factorBits": factor, "rawRadiusBits": raw, "presentationInputBits": raw, "searchWrapperInputBits": raw,
            "preservedRadiusBits": raw, "radiusInt32": integral, "queryRadiusBits": round_word(Fraction(integral))}


class GongOracle(PRIOR["CooldownOracle"]):
    DIAGNOSTICS_FLAG = PRIOR["CooldownOracle"].DATA + 0xF000
    CUE_TAG = 0x56210A

    def __init__(self, image, engine, registers, cooked_range):
        self.observed = {}
        self.bound = []
        self.recording = False
        super().__init__(image, engine, registers, {})
        self.cooked_range = cooked_range
        self.put(self.INSTANCE + 0x4F8, cooked_range, "i")

    def initialize(self):
        require(all(self.get(self.BASE + addr, "I") == bits for addr, bits in LITERALS.items()),
                "authenticated original binary32 literal words")
        field = self.get(self.BASE + 0x4221CA8)
        require(bytes(self.vm.mem_read(field, 12)) == b"WeakenRange\0" and
                self.get(self.BASE + 0x4221CA8 + 36, "I") == 0x4F8, "original reflection name and integer offset")
        require(self.get(self.BASE + INSTANCE_VTABLE + 0x6D8) == self.BASE + ACTIVATION,
                "authenticated Gong vtable entry")
        self.write_reg("RDI", self.INSTANCE)
        self.run(0xB18521, 0xB18559, call_aligned=True)
        require({0xB18528, 0xB18548} <= set(self.trace) and self.get(self.INSTANCE) == self.BASE + INSTANCE_VTABLE
                and self.get(self.INSTANCE + 0x4F8, "i") == 400, "original Gong constructor vtable and range")
        self.put(self.INSTANCE + 0x108, self.OWNER)
        self.put(self.INSTANCE + 0x118, 3, "B")
        self.put(self.INSTANCE + 0x4F0, self.CUE_TAG)
        self.put(self.OWNER + 0x10, self.OWNER_CLASS)
        self.put(self.OWNER_CLASS + 0x30, self.CLASS_CHAIN)
        self.put(self.CLASS_CHAIN, self.OWNER_CLASS + 0x30)
        self.put(self.OWNER + 0x748, self.ASC_VTABLE)
        self.put(self.ASC_VTABLE + 0x10, self.EXTERNAL + 8)
        self.put(self.BASE + 0x44ADF90, self.DIAGNOSTICS_FLAG)

    def bits(self, name):
        return self.read_reg(name) & 0xFFFFFFFF

    def on_native_instruction(self, vm, address, size, user):
        rva = address - self.BASE
        self.trace.append(rva)
        if not self.recording:
            return
        self.observe(rva)
        if self.bind_external(rva, address):
            self.return_service()

    def bind_external(self, rva, address):
        rcx, rdx = self.read_reg("RCX"), self.read_reg("RDX")
        return_to = self.get(self.read_reg("RSP")) - self.BASE
        if rva == 0xEA7DF0:
            require(return_to == 0xB412BF, "Gong equipped-owner class lookup")
            self.write_reg("RAX", self.OWNER_CLASS)
            self.bound.append("owner-class")
        elif address == self.EXTERNAL + 8:
            require(rcx == self.OWNER + 0x748 and return_to in (0xB51F66, 0xB46485), "same equipped-owner ASC lookup")
            self.write_reg("RAX", self.ASC)
            self.bound.append("same-owner-asc")
        elif rva == 0x373440:
            require(rcx == self.ASC and rdx == self.CUE_TAG and return_to == 0xB5200B, "visual cue delegate binding")
            self.bound.append("visual-cue-side-effect")
        elif rva == 0xB4E2C0:
            require(rcx == self.INSTANCE and self.read_reg("R8") == self.ASC and return_to == 0xB46499 and
                    self.STACK <= rdx < self.STACK + 0x10000, "same Gong and source ASC prepared effect-spec context")
            self.bound.append("prepared-gong-effect-spec")
        elif rva == 0x797100:
            require(return_to == 0xB464A6 and self.STACK <= rcx < self.STACK + 0x10000 and not rdx,
                    "nonnumeric controller-side context preparation")
            self.bound.append("prepared-controller-context")
        else:
            return False
        return True

    def observe(self, at):
        registers = {
            0xB949E6: (("boundCount", "EAX"),),
            0xB949FA: (("coefficientBits", "XMM6"),),
            0xB8F643: (("normalizationLowerBits", "XMM1"), ("normalizationUpperBits", "XMM2")),
            0xB8F66E: (("normalizationSpanBits", "XMM0"),),
            0xB949FF: (("normalizedPowerBits", "XMM0"),),
            0xB94A1B: (("scaledPowerBits", "XMM3"),),
            0xB94A1F: (("clampedPowerBits", "XMM3"),),
            0xB94A32: (("factorDenominatorBits", "XMM3"),),
            0xB41287: (("factorBits", "XMM0"),),
            0xB412A0: (("rawRadiusBits", "XMM6"),),
            0xB412E8: (("presentationInputBits", "XMM2"),),
            0xB412F9: (("searchWrapperInputBits", "XMM2"),),
            0xB46465: (("preservedRadiusBits", "XMM6"),),
            0xB464BE: (("radiusInt32", "EAX"),),
            SEARCH_CALL: (("queryRadiusBits", "XMM2"),),
        }
        for key, register in registers.get(at, ()):
            self.observed[key] = self.bits(register)
        if at == SEARCH_CALL:
            require(self.read_reg("RBX") == self.INSTANCE and self.read_reg("RDX") == self.OWNER and
                    self.get(self.INSTANCE + 0x108) == self.OWNER and
                    self.read_reg("RCX") == self.read_reg("RSP") + 0x70 and
                    self.get(self.read_reg("R9")) == self.BASE + FUNCTOR_VTABLE,
                    "target query retains the same item, owner and original native functor")

    def evaluate(self, power):
        self.write_reg("RCX", self.INSTANCE)
        self.write_reg("XMM1", power)
        self.run(0xB02900, 0xB02908)
        require(self.get(self.INSTANCE + 0x480, "I") == power, "native internal ItemPower field store")
        self.observed = {}
        self.bound = []
        self.write_reg("RDI", self.INSTANCE)
        self.write_reg("RBX", self.ACTIVATION_CONTEXT)
        self.recording = True
        self.run(ACTIVATION_DISPATCH, SEARCH, call_aligned=True)
        self.recording = False
        require(self.get(self.read_reg("RSP")) == self.BASE + 0xB464D6 and
                self.bits("XMM2") == self.observed["queryRadiusBits"], "native call reached the query entry with XMM2 intact")
        required = {0xB06E41, ACTIVATION, 0xB4126F, 0xB41282, 0xB949D0, 0xA3FA50, 0xB8F610, 0x753EF0,
                    0xB94A1B, 0xB94A32, 0xB4129C, 0xB51F30, 0xB52089, 0xB412F0, 0xB412F9, 0xB46420,
                    0xB46462, 0xB464BA, 0xB464BE, 0xB464C2, SEARCH_CALL}
        require(required <= set(self.trace) and SEARCH not in self.trace, "full original radius path before candidate search")
        require(self.bound == ["owner-class", "same-owner-asc", "visual-cue-side-effect", "same-owner-asc",
                               "prepared-gong-effect-spec", "prepared-controller-context"],
                "declared non-radius service calls matched the same owner/item in order")
        reference = expected(power, self.cooked_range)
        require(self.observed == reference,
                f"original radius stages differed from rational binary32 reference at power {power:08x}: "
                f"{self.observed} vs {reference}")
        return {key: f"{value:08x}" if key.endswith("Bits") else value for key, value in self.observed.items()}


def write_json(path, payload):
    path.write_text(json.dumps(payload, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "output-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    now = SOURCE["DURATION"]["utc_now"]
    start = now()
    data = (HERE / HOLDOUT).read_bytes()
    fixture = json.loads(data)
    require(start > FROZEN_AT and digest(data) == HOLDOUT_DIGEST, "input-only holdout frozen before Native replay")
    require((fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"], fixture["artifactId"],
             fixture["frozenAt"]) == (VERSION, BUILD, PLATFORM, CONTEXT, "gong-of-weakening", FROZEN_AT), "holdout scope")
    image, dossier, source_read = SOURCE["authenticate"](options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "pinned emulator version")
    oracle = GongOracle(image, unicorn, x86_const, source_read["cookedDefaultObject"]["range"]["effective"])
    outputs, audit, diagnostics = [], [], []
    for row in fixture["nativeCases"]:
        require(row["claim"] == CLAIM and row["input"]["searchContextConfirmed"] is True, "ordinary Gong scope")
        words = oracle.evaluate(int(row["input"]["internalPowerBits"], 16))
        outputs.append({"id": row["id"], "claim": CLAIM, "terminal": TERMINAL, "bits": words["queryRadiusBits"]})
        audit.append({"id": row["id"], **words})
    for row in fixture["guardCases"]:
        if "observeNative" in row:
            words = oracle.evaluate(int(row["input"]["internalPowerBits"], 16))
            diagnostics.append({"id": row["id"], "observation": row["observeNative"], **words})
    require(len(outputs) == 28 and len(diagnostics) == 3, "frozen and diagnostic case counts")
    source_read["nativeBindings"] = {
        "nativeConstructorWriteRva": "0xb18548", "nativeConstructorRange": 400,
        "weakenRangeDescriptorRva": "0x4221ca8", "instanceRangeOffset": "0x4f8", "effectiveCookedRange": oracle.cooked_range,
        "nativeVtableRva": f"{INSTANCE_VTABLE:#x}", "nativeActivationSlot": "0x6d8", "nativeActivationRva": f"{ACTIVATION:#x}",
        "originalActivationDispatchRva": "0xb06e41", "instancePowerOffset": "0x480", "originalCallRva": f"{SEARCH_CALL:#x}",
        "originalCallTargetRva": f"{SEARCH:#x}", "observedArgumentRegister": "XMM2", "originalSearchFunctorVtableRva": f"{FUNCTOR_VTABLE:#x}",
        "originalLiteralWords": {f"{address:#x}": f"{word:08x}" for address, word in LITERALS.items()},
        "externalBindings": oracle.bound,
    }
    report = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "context": CONTEXT,
              "artifactId": "gong-of-weakening", "verifier": VERIFIER, "holdoutAuthor": HOLDOUT_AUTHOR,
              "holdoutFrozenAt": FROZEN_AT,
              "holdoutSha256": HOLDOUT_DIGEST, "oracleSha256": digest(Path(__file__).read_bytes()), "startedAt": start,
              "verifiedAt": now(), "sourceSha256": {key: row["sha256"] for key, row in (dossier["originals"] | dossier["derived"]).items()},
              "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"}, "outputs": outputs,
              "nativeExecution": audit, "nativeGuardObservations": diagnostics}
    options.output_dir.mkdir(parents=True, exist_ok=True)
    source_name = "gong-search-radius-source-read.json"
    source_path = options.output_dir / source_name
    write_json(source_path, source_read)
    root = SOURCE["ROOT"]
    dossier["records"] = [{"path": (HERE / source_name).relative_to(root).as_posix(), "sha256": digest(source_path.read_bytes())}]
    for path in (Path(__file__).resolve(), HERE / "gong-search-radius-sources.py", HERE / "gong-search-radius-cdo.mjs",
                 EMU_HELPER, MATH_HELPER, *SOURCE["PINS"]):
        dossier["records"].append({"path": path.relative_to(root).as_posix(), "sha256": digest(path.read_bytes())})
    write_json(options.output_dir / "authenticated-build.json", dossier)
    write_json(options.output_dir / "gong-target-search-radius-oracle-result.json", report)
    print(f"{len(outputs)} admitted radius words and {len(diagnostics)} diagnostic native executions")


if __name__ == "__main__":
    main()
