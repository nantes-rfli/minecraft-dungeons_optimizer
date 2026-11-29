#!/usr/bin/env python3
"""Verify the Shadow spec write and Positive custom duration from a frozen Native holdout."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import sys

SHARED = Path(__file__).with_name("artifact-duration-oracle.py")
SHARED_SHA = "3c0d768cf1da32ac88cfbbf9d1f923c623deaa2d8d55bc745bd4cd0127820d0a"
HOLDOUT = "53dd1a2e29807e8812ff00c568942f7c1b94792d08b1d477d9a6daf7015a730a"
FROZEN = "2026-11-29T08:10:34.008Z"
ARTIFACT = "shadow-shifter"
PAK_PATH = "Dungeons/Content/Paks/pakchunk0-WindowsNoEditor.pak"
PAK_SHA = "2b7d2687f57f79eff9a3dc6620e9060d695b6d3d1585247e989fdfae8dc7227a"
PROFILE = {
    "catalog": (0x16E908, 0x16E91C),
    "packages": "Dungeons/Content/Content_DLC6/Actors/Items/ShadowSplinter/",
    "cooked": {
        "BP_ShadowSplinterGameplayEffect.uasset": (186308737, 1552, "b3a9e4fc2f6d93f6422c2e40ca8869edbe90b624555e2be1a52b3e0575796cbd"),
        "BP_ShadowSplinterGameplayEffect.uexp": (186310339, 129, "edef76c9b77cde54705815da82c1593a5fbc83503b745bae081d6f5f588d0a45"),
        "BP_ShadowSplinterInstance.uasset": (186310656, 3800, "58663ce8fed1591c89bbec5969c4def5de59cc73c74fdc0a9793ba8bd1b7963d"),
        "BP_ShadowSplinterInstance.uexp": (186314506, 672, "a05451709c39f921aecc28380c766fbbc13a5737e4d0c79a92a7d5e7e6598d5e"),
    },
}
RAW = "shadow-self-effect-spec-duration"
CUSTOM = "shadow-positive-custom-duration-return"

if hashlib.sha256(SHARED.read_bytes()).hexdigest() != SHARED_SHA:
    raise RuntimeError("Native harness dependency differs from the independently reviewed bytes")
module_spec = importlib.util.spec_from_file_location("duration_oracle", SHARED)
common = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(common)
require = common.require
digest = common.digest


class ShadowOracle(common.DurationOracle):
    SPEC = common.DurationOracle.DATA + 0x15000
    ENTRY = common.DurationOracle.DATA + 0x16000
    TAGS = common.DurationOracle.DATA + 0x17000
    CALC = common.DurationOracle.DATA + 0x18000
    DURATION_KEY = 0x31
    POSITIVE_TAG = 0x27
    capture = None

    def __init__(self, image, engine, registers):
        super().__init__(image, engine, registers, PROFILE)
        require(image[0x31BDE08:0x31BDE1D] == b"StatusEffect.Positive", "positive tag locator mismatch")
        self.w64(self.BASE + 0x44844A8, self.DURATION_KEY)
        self.w64(self.TAGS, self.POSITIVE_TAG)

    def visit(self, vm, address, size, user):
        super().visit(vm, address, size, user)
        rva = address - self.BASE
        if rva == 0x3B2FC0:
            require(self.reg("RCX") == self.SPEC, "wrong spec identity")
            tags = self.reg("RDX")
            self.w64(tags, self.TAGS)
            self.w32(tags + 8, 1)
            self.return_boundary("transport-bound-Shadow-effect-positive-tag")
        elif rva == 0x1CB9610:
            self.vm.mem_write(self.reg("RCX"), bytes(self.vm.mem_read(self.reg("RDX"), 32)))
            self.return_boundary("copy-explicit-cooked-tag-array")
        elif rva == 0x10BCBA0:
            require(self.reg("RDX") == self.BASE + 0x31BDE08, "unexpected status tag name")
            self.w64(self.reg("RCX"), self.POSITIVE_TAG)
            self.setreg("RAX", self.reg("RCX"))
            self.return_boundary("resolve-native-StatusEffect.Positive-name")
        elif rva == 0x1CC2380:
            require(self.reg("RDX") == self.POSITIVE_TAG, "wrong tag registry lookup")
            self.w64(self.reg("RCX"), self.POSITIVE_TAG)
            self.setreg("RAX", self.reg("RCX"))
            self.return_boundary("resolve-native-positive-tag-descriptor")
        elif rva == 0xFE6E30:
            require(self.reg("RCX") == self.TAGS, "unexpected external disposal address")
            self.return_boundary("release-fixture-owned-tag-memory")
        elif rva == 0x3D4120:
            require(self.reg("RCX") == self.CALC and self.reg("RDX") == self.CALC + 0x40
                    and self.reg("R8") == self.SPEC and self.capture is not None, "unbound or non-positive capture")
            self.w32(self.u64(self.reg("RSP") + 0x28), self.capture)
            self.setreg("RAX", 1)
            self.return_boundary("bind-explicit-positive-owner-capture")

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
        self.setreg("RDI", self.ITEM)
        self.setreg("RBP", self.SPEC - 0x20)
        # Enter the normal post-Soul, bound self-spec writer and stop just after the Native write.
        self.start(0xB439BF, 0xB43A00)
        required = {0xAF7440, 0xAF74CC, 0xB903E0, 0xB8A5F0, 0xAF6440, 0x3B0BB0, 0xB439EC,
                    0xB439FB, 0x3CA070, 0x3CA102}
        require(required <= set(self.trace), "Shadow default duration writer was bypassed")
        raw = self.u32(self.ENTRY + 8)
        require(raw != 0x7FC00000, "Shadow did not overwrite the Duration entry")
        if capture is None:
            return raw
        self.capture = capture
        self.setreg("RCX", self.CALC)
        self.setreg("RDX", self.SPEC)
        self.start(0x7B0AB0)
        trace = set(self.trace)
        require({0x3B51B1, 0x7BFA50, 0x7BFB7C, 0x7B0C51, 0x7B0CA7, 0x7B0CE8} <= trace
                and 0x7B0BAE not in trace, "wrong Native custom-duration branch or terminal")
        return self.reg("XMM0") & 0xFFFFFFFF


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started = common.utc_now()
    fixture_bytes = options.fixture.read_bytes()
    fixture = json.loads(fixture_bytes)
    require(digest(fixture_bytes) == HOLDOUT, "frozen Shadow holdout digest mismatch")
    require((fixture["artifactId"], fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
            == (ARTIFACT, common.VERSION, common.BUILD, common.PLATFORM, common.CONTEXT), "release scope mismatch")

    # Retain the exact original verification algorithm while binding this artifact's actual PAK.
    common.PAK, common.PAK_DIGEST = PAK_PATH, PAK_SHA
    image, sources = common.authenticate(options, PROFILE)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected Unicorn version")
    oracle = ShadowOracle(image, unicorn, x86_const)
    outputs = []
    for case in fixture["nativeCases"]:
        row = case["input"]
        require(case["claim"] in (RAW, CUSTOM), "unrecognized Shadow claim group")
        magnitude = None if case["claim"] == RAW else int(row["statusDurationMagnitudeBits"], 16)
        result = oracle.duration(int(row["internalPowerBits"], 16), magnitude)
        outputs.append({"id": case["id"], "claim": case["claim"], "terminal": case["claim"], "bits": f"{result:08x}"})

    options.output.write_text(json.dumps({
        "schemaVersion": 1, "artifactId": ARTIFACT, "gameVersion": common.VERSION,
        "build": common.BUILD, "platform": common.PLATFORM, "context": common.CONTEXT,
        "holdoutSha256": HOLDOUT, "holdoutFrozenAt": FROZEN, "oracleSha256": digest(Path(__file__).read_bytes()),
        "startedAt": started, "verifiedAt": common.utc_now(), "verifier": "Codex native_promotion_merge_review",
        "sourceSha256": sources, "oracleDependencies": {SHARED.name: SHARED_SHA}, "outputs": outputs,
        "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80", "instructionLimit": 16000},
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
