#!/usr/bin/env python3
"""Verify Gong's duration write and Negative return with an already-resolved eligible target spec."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

SHARED = Path(__file__).with_name("artifact-duration-oracle.py")
SHARED_SHA = "3c0d768cf1da32ac88cfbbf9d1f923c623deaa2d8d55bc745bd4cd0127820d0a"
HOLDOUT_SHA = "51de089679864b071eb3d8f4e1fb555111a40a4d861199f6728814e492a1a184"
FROZEN = "2026-11-29T14:12:23.671Z"
ARTIFACT = "gong-of-weakening"
RAW = "gong-target-debuff-spec-duration"
CUSTOM = "gong-negative-custom-duration-return"
PROFILE = {
    "catalog": (0x15F4C4, 0x15F4D8),
    "packages": "Dungeons/Content/Actors/Items/GongOfWeakening/",
    "cooked": {
        "BP_GongOfWeakeningInstance.uasset": (142673920, 3418, "a77f775a32568bd9106ec4297733e11e5b25e010c8ec6fbcdd31c09bf0934d4c"),
        "BP_GongOfWeakeningInstance.uexp": (142677388, 643, "c5dee720479131fb308abf8d88c87766fa06d6aa2ba40b6e304b63db67d4aea2"),
    },
}
if hashlib.sha256(SHARED.read_bytes()).hexdigest() != SHARED_SHA:
    raise RuntimeError("Native harness dependency differs from the independently reviewed bytes")
module_spec = importlib.util.spec_from_file_location("duration_oracle", SHARED)
common = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(common)
require = common.require
digest = common.digest


class GongOracle(common.DurationOracle):
    SPEC = common.DurationOracle.DATA + 0x15000
    ENTRY = common.DurationOracle.DATA + 0x16000
    TAGS = common.DurationOracle.DATA + 0x17000
    CALC = common.DurationOracle.DATA + 0x18000
    SOURCE_ASC = common.DurationOracle.DATA + 0x19000
    ASC_VTABLE = common.DurationOracle.DATA + 0x1A000
    EFFECT_CLASS = common.DurationOracle.DATA + 0x1B000
    EFFECT_CHAIN = common.DurationOracle.DATA + 0x1C000
    EFFECT_OBJECT = common.DurationOracle.DATA + 0x1D000
    DURATION_KEY = 0x31
    POSITIVE_TAG = 0x27
    NEGATIVE_TAG = 0x28
    capture = None

    def __init__(self, image, engine, registers):
        super().__init__(image, engine, registers, PROFILE)
        require(image[0x31BDE08:0x31BDE1D] == b"StatusEffect.Positive"
                and image[0x31BDE20:0x31BDE35] == b"StatusEffect.Negative", "status tags drifted")
        self.w64(self.BASE + 0x44AE768, self.TYPE)
        self.w64(self.BASE + 0x44844C0, self.DURATION_KEY)
        self.w64(self.BASE + 0x44844A8, self.DURATION_KEY)
        self.w64(self.ITEM + 0x500, self.EFFECT_CLASS)
        self.w64(self.BASE + 0x4512C60, self.EFFECT_CLASS)
        self.w64(self.EFFECT_CLASS + 0x30, self.EFFECT_CHAIN)
        self.w64(self.EFFECT_CHAIN, self.EFFECT_CLASS + 0x30)
        self.w64(self.EFFECT_CLASS + 0xF8, self.EFFECT_OBJECT)
        self.w64(self.EFFECT_OBJECT + 0x10, self.EFFECT_CLASS)
        self.w64(self.SOURCE_ASC, self.ASC_VTABLE)
        self.w64(self.ASC_VTABLE + 0x5B0, self.STOP + 0x10)
        self.w64(self.TAGS, self.NEGATIVE_TAG)

    def visit(self, vm, address, size, user):
        super().visit(vm, address, size, user)
        rva = address - self.BASE
        if address == self.STOP + 0x10:
            require(self.reg("RCX") == self.SOURCE_ASC, "wrong source ASC")
            context = self.reg("RDX")
            self.vm.mem_write(context, bytes(0x18))
            self.setreg("RAX", context)
            self.return_boundary("bind-resolved-source-effect-context-identity")
        elif rva == 0x3A0BA0:
            # Generic GE construction is a precondition: use the explicitly resolved
            # Gong target spec. Check the concrete class selected by the Native caller.
            require(self.reg("RCX") == self.SPEC and self.reg("RDX") == self.EFFECT_OBJECT,
                    "Gong did not select the bound Gong effect definition/spec")
            self.return_boundary("use-explicitly-resolved-Gong-target-spec")
        elif rva == 0x3B2FC0:
            require(self.reg("RCX") == self.SPEC, "wrong target spec identity")
            tags = self.reg("RDX")
            self.w64(tags, self.TAGS)
            self.w32(tags + 8, 1)
            self.return_boundary("transport-bound-Gong-effect-negative-tag")
        elif rva == 0x1CB9610:
            self.vm.mem_write(self.reg("RCX"), bytes(self.vm.mem_read(self.reg("RDX"), 32)))
            self.return_boundary("copy-declared-native-tag-array")
        elif rva == 0x10BCBA0:
            offset = self.reg("RDX") - self.BASE
            ids = {0x31BDE08: self.POSITIVE_TAG, 0x31BDE20: self.NEGATIVE_TAG}
            require(offset in ids, "unexpected status tag name")
            self.w64(self.reg("RCX"), ids[offset])
            self.setreg("RAX", self.reg("RCX"))
            self.return_boundary("resolve-native-status-tag-names")
        elif rva == 0x1CC2380:
            name_id = self.reg("RDX")
            require(name_id in (self.POSITIVE_TAG, self.NEGATIVE_TAG), "wrong tag registry lookup")
            self.w64(self.reg("RCX"), name_id)
            self.setreg("RAX", self.reg("RCX"))
            self.return_boundary("resolve-native-tag-registry-id")
        elif rva == 0xFE6E30:
            require(self.reg("RCX") == self.TAGS, "unexpected external disposal address")
            self.return_boundary("release-fixture-owned-tag-memory")
        elif rva == 0x3D4120:
            require(self.reg("RCX") == self.CALC and self.reg("RDX") == self.CALC + 0x68
                    and self.reg("R8") == self.SPEC and self.capture is not None, "unbound or non-negative capture")
            self.w32(self.u64(self.reg("RSP") + 0x28), self.capture)
            self.setreg("RAX", 1)
            self.return_boundary("bind-explicit-negative-target-capture")

    def duration(self, power, capture=None):
        self.w32(self.ITEM + 0x480, power)
        mapping = self.SPEC + 0x1E0
        self.w64(mapping, self.ENTRY)
        self.w32(mapping + 8, 1)
        self.w32(mapping + 0x48, 1)
        self.w64(self.ENTRY, self.DURATION_KEY)
        self.w32(self.ENTRY + 8, 0x7FC00000)
        self.w32(self.ENTRY + 0xC, 0xFFFFFFFF)
        self.w32(self.ENTRY + 0x10, 0xFFFFFFFF)
        self.setreg("RCX", self.ITEM)
        self.setreg("RDX", self.SPEC)
        self.setreg("R8", self.SOURCE_ASC)
        self.start(0xB4E2C0, 0xB4E429)
        required = {0xB4E301, 0xAF7440, 0xAF74CC, 0xB903E0, 0xB8A5F0, 0xB4E323,
                    0xB4E36E, 0xB4E3B7, 0xB4E3D1, 0xB4E424, 0x3CA070, 0x3CA102}
        require(required <= set(self.trace), "Gong's real eligible-target duration write was bypassed")
        raw = self.u32(self.ENTRY + 8)
        require(raw != 0x7FC00000, "Gong did not overwrite the named Duration entry")
        if capture is None:
            return raw
        self.capture = capture
        self.setreg("RCX", self.CALC)
        self.setreg("RDX", self.SPEC)
        self.start(0x7B0AB0)
        trace = set(self.trace)
        require({0x3B51B1, 0x7BFA50, 0x7BFAF0, 0x7BFBA1, 0x7B0BAE, 0x7B0CA7, 0x7B0CE8} <= trace
                and 0x7B0C51 not in trace, "wrong Native custom-duration branch or terminal")
        return self.reg("XMM0") & 0xFFFFFFFF


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started = common.utc_now()
    fixture_bytes = options.fixture.read_bytes()
    fixture = json.loads(fixture_bytes)
    require(digest(fixture_bytes) == HOLDOUT_SHA, "frozen Gong holdout digest mismatch")
    require((fixture["artifactId"], fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
            == (ARTIFACT, common.VERSION, common.BUILD, common.PLATFORM, common.CONTEXT), "release scope mismatch")
    image, sources = common.authenticate(options, PROFILE)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected Unicorn version")
    oracle = GongOracle(image, unicorn, x86_const)
    outputs = []
    for case in fixture["nativeCases"]:
        row = case["input"]
        require(case["claim"] in (RAW, CUSTOM), "unrecognized Gong claim group")
        magnitude = None if case["claim"] == RAW else int(row["statusDurationMagnitudeBits"], 16)
        result = oracle.duration(int(row["internalPowerBits"], 16), magnitude)
        outputs.append({"id": case["id"], "claim": case["claim"], "terminal": case["claim"], "bits": f"{result:08x}"})
    options.output.write_text(json.dumps({
        "schemaVersion": 1, "artifactId": ARTIFACT, "gameVersion": common.VERSION,
        "build": common.BUILD, "platform": common.PLATFORM, "context": common.CONTEXT,
        "holdoutSha256": HOLDOUT_SHA, "holdoutFrozenAt": FROZEN, "oracleSha256": digest(Path(__file__).read_bytes()),
        "startedAt": started, "verifiedAt": common.utc_now(), "verifier": "Codex native_promotion_merge_review",
        "sourceSha256": sources, "oracleDependencies": {SHARED.name: SHARED_SHA}, "outputs": outputs,
        "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80", "instructionLimit": 16000},
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
