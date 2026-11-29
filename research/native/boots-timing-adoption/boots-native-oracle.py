#!/usr/bin/env python3
"""Conditional Boots claim oracle. Run with original client inputs and the frozen fixture."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct
import sys

HOLDOUT = "58efc9665c9f3e4b2adf9474a147cbe52f5659a5cb7fccf0eebb0ac951caa5fb"
BUILD = "12688467_cert_bugfixpatch1_2022-11-23"
VERSION = "1.17.0.0"
PLATFORM = "windows-x64"
CONTEXT = "windows-x64-reviewed-default-artifact-path"
INDEX = "7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST = "06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
MANIFEST_URL = "https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json"
EXE = "Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
EXE_DIGEST = "eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
PAK = "Dungeons/Content/Paks/pakchunk4-WindowsNoEditor.pak"
IMAGE = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECONSTRUCTION = "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a/mapped-image.bin"
PACKAGE = "Dungeons/Content/Actors/Items/BootsOfSwiftness/BP_BootsOfSwiftness"
COOKED = {
    "Instance.uasset": (125495296, "c46ec372c2d7d09f9ad8356af58da32871caca0328532c67adda2fa21e1bdf6d"),
    "Instance.uexp": (125498377, "b4441d73c8b449cb806368d1e6200119939f45157577664b7f3d5d11af79577f"),
    "GameplayEffect.uasset": (125493248, "9eead4c5cf4c3625fc6d5bbf3d42f79e550a77e9cf2728e85f3caeaf54aecc00"),
    "GameplayEffect.uexp": (125494840, "f687377ae42debf844640348a0bbaf3719cfac094f77a58f149fdab7a5b91818"),
}
FROZEN_AT = "2026-11-29T02:15:36Z"
TERMINALS = {
    "A": "status-duration-mod-calculation-return",
    "B": "ordinary-item-cooldown-getter-return",
}


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(digest(index) == INDEX and digest(manifest) == MANIFEST, "release document digest mismatch")
    releases = [row for row in json.loads(index)["dungeons"] if row["manifest"]["url"] == MANIFEST_URL]
    require(len(releases) == 1, "missing or ambiguous release")
    release = releases[0]
    require(release["version"]["name"] == BUILD and len(manifest) == release["manifest"]["size"]
            and hashlib.sha1(manifest).hexdigest() == release["manifest"]["sha1"], "release-to-manifest mismatch")
    files = json.loads(manifest)["files"]
    originals = options.local_root / "archive-1.17.0.0/extracted"

    def authenticate_original(name):
        expected = files[name]["downloads"]["raw"]
        source = originals / name
        sha1, sha256 = hashlib.sha1(), hashlib.sha256()
        with source.open("rb") as file:
            while block := file.read(1024 * 1024):
                sha1.update(block)
                sha256.update(block)
        require(source.stat().st_size == expected["size"] and sha1.hexdigest() == expected["sha1"],
                f"original archive entry mismatch: {name}")
        return sha256.hexdigest()

    original_exe, pak_digest = authenticate_original(EXE), authenticate_original(PAK)
    require(original_exe == EXE_DIGEST, "unexpected original executable digest")
    cooked = {}
    with (originals / PAK).open("rb") as pak:
        for suffix, (offset, expected) in COOKED.items():
            pak.seek(offset)
            _, stored, size, method, sha1, flags, block = struct.unpack("<QQQB20sBI", pak.read(50))
            require(stored == size and 0 < size < 16384 and (method, flags, block) == (0, 0, 0),
                    f"unexpected package entry header: {suffix}")
            data = pak.read(size)
            require(len(data) == size and hashlib.sha1(data).digest() == sha1 and digest(data) == expected,
                    f"cooked package digest mismatch: {suffix}")
            cooked[PACKAGE + suffix] = expected

    image = (options.local_root / RECONSTRUCTION).read_bytes()
    require(digest(image) == IMAGE, "unexpected reconstructed-image digest")
    return image, {
        "releaseIndex": INDEX,
        "manifest": MANIFEST,
        "originalExecutable": original_exe,
        "recoveredImage": IMAGE,
        "originalPak": {PAK: pak_digest},
        "cookedPackages": cooked,
    }


class BootsOracle:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    STOP = 0x71000000
    BUILDER = DATA + 0x1000
    ITEM_TYPE = DATA + 0x2000
    ITEM = DATA + 0x3000
    OWNER = DATA + 0x4000
    OWNER_UClass = DATA + 0x5000
    CLASS_CHAIN = DATA + 0x6000
    OWNER_ASC = DATA + 0x7000
    TAGS = DATA + 0x8000
    CALC = DATA + 0x9000
    TYPE_REGISTRY = DATA + 0xA000
    LOOKUP_ENTRY = DATA + 0xB000
    POWER_HOLDER = DATA + 0xC000
    POWER_CALLBACK = DATA + 0xD000
    SET_BY_CALLER_ENTRY = DATA + 0xE000
    ASC_INTERFACE_VTABLE = DATA + 0xF000
    ATTR_MULTIPLIER = DATA + 0x11000
    ATTR_OVERRIDE = DATA + 0x12000
    REGISTRY_KEY = 0x53
    DURATION_KEY = 0x31
    POSITIVE_TAG = 0x27
    MULTIPLIER = None
    OVERRIDE = None
    ATTR_CAPTURE = None

    def __init__(self, image, engine, registers):
        self.r = registers
        self.trace = []
        self.boundaries = []
        self.image = image
        self.attribute_reads = []
        self.spec = None
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        self.vm.mem_map(self.BASE, (len(image) + 4095) & ~4095)
        self.vm.mem_write(self.BASE, image)
        for base, size in ((self.DATA, 0x20000), (self.STACK, 0x10000), (self.STOP, 0x1000)):
            self.vm.mem_map(base, size)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.visit)
        self.initialize()

    def setreg(self, name, value):
        self.vm.reg_write(getattr(self.r, "UC_X86_REG_" + name), value)

    def reg(self, name):
        return self.vm.reg_read(getattr(self.r, "UC_X86_REG_" + name))

    def set64(self, address, value):
        self.vm.mem_write(address, struct.pack("<Q", value))

    def set32(self, address, value):
        self.vm.mem_write(address, struct.pack("<I", value))

    def uint32(self, address):
        return struct.unpack("<I", self.vm.mem_read(address, 4))[0]

    def uint64(self, address):
        return struct.unpack("<Q", self.vm.mem_read(address, 8))[0]

    def return_boundary(self):
        stack = self.reg("RSP")
        self.setreg("RSP", stack + 8)
        self.setreg("RIP", self.uint64(stack))

    def boundary(self, address, kind):
        self.boundaries.append((address, kind))
        self.return_boundary()

    def visit(self, vm, address, _size, _user):
        rva = address - self.BASE
        self.trace.append(rva)
        if rva == 0x3B2FC0:
            # The fixture is bound to the authenticated Boots effect's positive asset tag.
            require(self.reg("RCX") == self.spec, "tag transport: wrong spec identity")
            array = self.reg("RDX")
            self.set64(array, self.TAGS)
            self.set32(array + 8, 1)
            self.boundary(rva, "cooked-self-effect-asset-tags")
        elif rva == 0x1CB9610:
            self.vm.mem_write(self.reg("RCX"), bytes(self.vm.mem_read(self.reg("RDX"), 32)))
            self.boundary(rva, "tag-array-copy")
        elif rva == 0x10BCBA0:
            require(self.reg("RDX") == self.BASE + 0x31BDE08, "unexpected native status tag name lookup")
            self.set64(self.reg("RCX"), self.POSITIVE_TAG)
            self.setreg("RAX", self.reg("RCX"))
            self.boundary(rva, "resolve-StatusEffect.Positive-name")
        elif rva == 0x1CC2380:
            require(self.reg("RDX") == self.POSITIVE_TAG, "unexpected runtime status tag input")
            self.set64(self.reg("RCX"), self.POSITIVE_TAG)
            self.setreg("RAX", self.reg("RCX"))
            self.boundary(rva, "resolve-positive-runtime-tag-id")
        elif rva == 0xFE6E30:
            require(self.reg("RCX") == self.TAGS, "unexpected external disposal")
            self.boundary(rva, "dispose-fixture-owned-tag-array")
        elif rva == 0x3D4120:
            require(self.reg("RCX") == self.CALC and self.reg("RDX") == self.CALC + 0x40
                    and self.reg("R8") == self.spec, "non-positive or unrelated capture")
            self.set32(self.uint64(self.reg("RSP") + 0x28), self.ATTR_CAPTURE)
            self.setreg("RAX", 1)
            self.boundary(rva, "explicit-owner-positive-status-duration-capture")
        elif rva == 0xEA7DF0:
            self.setreg("RAX", self.OWNER_UClass)
            self.boundary(rva, "resolve-owner-class-descriptor")
        elif address == self.STOP + 8:
            require(self.reg("RCX") == self.OWNER + 0x748, "unexpected owner ASC provider")
            self.setreg("RAX", self.OWNER_ASC)
            self.boundary(rva, "resolve-owner-ASC-from-bound-identity")
        elif rva == 0xB7F050:
            require(self.reg("RCX") == self.ITEM + 0x4D0, "unexpected catalog key source")
            self.setreg("RAX", self.ITEM + 0x4D0)
            self.boundary(rva, "resolve-Boots-runtime-catalog-key")
        elif rva == 0xB54050:
            self.setreg("RAX", self.TYPE_REGISTRY)
            self.boundary(rva, "resolve-cooked-type-registry")
        elif rva == 0x7C33B0:
            self.setreg("RAX", self.ATTR_MULTIPLIER)
            self.boundary(rva, "resolve-ItemCooldownMultiplier-descriptor")
        elif rva == 0x7C3470:
            self.setreg("RAX", self.ATTR_OVERRIDE)
            self.boundary(rva, "resolve-ItemCooldownOverride-descriptor")
        elif rva == 0x37C370:
            require(self.reg("RCX") == self.OWNER_ASC, "unexpected cooldown capture owner")
            attribute = self.reg("RDX")
            require(attribute in (self.ATTR_MULTIPLIER, self.ATTR_OVERRIDE), "unbound cooldown attribute")
            self.attribute_reads.append(attribute)
            self.setreg("XMM0", self.MULTIPLIER if attribute == self.ATTR_MULTIPLIER else self.OVERRIDE)
            self.boundary(rva, "explicit-cooldown-attribute-capture")
        elif rva in (0x7CE9D0, 0x397E50):
            raise RuntimeError(f"out-of-scope native branch {rva:#x}")

    def start(self, start, stop=None, rsp=None):
        stop_at = self.STOP if stop is None else self.BASE + stop
        rsp = self.STACK + 0x8008 if rsp is None else rsp
        self.setreg("RSP", rsp)
        self.set64(rsp, self.STOP)
        self.setreg("MXCSR", 0x1F80)
        self.trace = []
        self.boundaries = []
        self.vm.emu_start(self.BASE + start, stop_at, timeout=500000, count=12000)
        require(self.reg("RIP") == stop_at, f"did not reach native terminal for {start:#x}")

    def initialize(self):
        require(self.image[0x31BDE08:0x31BDE1D] == b"StatusEffect.Positive", "positive tag locator mismatch")
        require(self.uint64(self.BASE + 0x3290FF0) == self.BASE + 0xA7A3A0, "Power vtable pointer mismatch")
        self.set64(self.BASE + 0x44844A8, self.DURATION_KEY)
        self.set64(self.BASE + 0x44AE780, self.ITEM_TYPE)
        self.set64(self.POWER_HOLDER + 0x68, self.POWER_CALLBACK)
        self.set64(self.POWER_CALLBACK, self.BASE + 0x3290FE0)
        self.set64(self.POWER_CALLBACK + 8, self.BASE + 0xB8A5F0)
        self.set64(self.ITEM + 0x108, self.OWNER)
        self.set64(self.ITEM + 0x4D0, self.REGISTRY_KEY)
        self.set64(self.OWNER + 0x10, self.OWNER_UClass)
        self.set64(self.OWNER_UClass + 0x30, self.CLASS_CHAIN)
        self.set64(self.CLASS_CHAIN, self.OWNER_UClass + 0x30)
        self.set64(self.OWNER + 0x748, self.ASC_INTERFACE_VTABLE)
        self.set64(self.ASC_INTERFACE_VTABLE + 0x10, self.STOP + 8)
        self.bind_map(self.TYPE_REGISTRY, self.LOOKUP_ENTRY, self.REGISTRY_KEY)
        self.set64(self.LOOKUP_ENTRY + 8, self.ITEM_TYPE)
        self.set64(self.TAGS, self.POSITIVE_TAG)

        # Execute the authenticated catalog initialization constants and builder transport.
        self.setreg("RAX", self.BUILDER)
        self.setreg("RSI", 0)
        self.start(0x14D96E, 0x14D996)
        self.setreg("RBX", self.BUILDER)
        self.start(0xB6500D, 0xB65029)
        self.setreg("RBP", self.reg("RSP") - 0x60)
        self.setreg("RBX", self.ITEM_TYPE)
        self.start(0xB1B5AB, 0xB1B5CB)
        require(self.uint32(self.ITEM_TYPE + 0x98) == 0x40A00000
                and self.uint32(self.ITEM_TYPE + 0x9C) == 0x3FC00000
                and self.uint32(self.ITEM + 0x488) == 0, "reviewed catalog or activation guard mismatch")

    def bind_map(self, mapping, entry, key):
        self.set64(mapping, entry)
        self.set32(mapping + 8, 1)
        self.set32(mapping + 0x34, 0)
        self.set32(mapping + 0x38, 0)
        self.set32(mapping + 0x48, 1)
        self.set64(entry, key)
        self.set32(entry + 0xC, 0xFFFFFFFF)
        self.set32(entry + 0x10, 0xFFFFFFFF)

    def duration(self, power, capture):
        self.ATTR_CAPTURE = capture
        self.set32(self.ITEM + 0x480, power)
        writer_stack = self.STACK + 0x6000
        self.spec = writer_stack + 0x80
        self.bind_map(self.spec + 0x1E0, self.SET_BY_CALLER_ENTRY, self.DURATION_KEY)
        self.set32(self.SET_BY_CALLER_ENTRY + 8, 0x7FC00000)
        self.setreg("RAX", self.POWER_HOLDER)
        self.setreg("RSI", self.ITEM)
        self.start(0xAE5FE1, 0xAE601B, writer_stack)
        require(not self.boundaries and {0xAE6016, 0xB903E0, 0xB8A5F0, 0x6DF400, 0x3CA102} <= set(self.trace),
                "duration writer or Power branch was bypassed")

        self.setreg("RCX", self.CALC)
        self.setreg("RDX", self.spec)
        self.start(0x7B0AB0)
        required = {0x3B51B1, 0x7BFA50, 0x7BFB7C, 0x7B0C51, 0x7B0CA7, 0x7B0CE8}
        require(required <= set(self.trace) and 0x7B0BAE not in self.trace, "custom calculation returned from a non-positive or fallback branch")
        return self.reg("XMM0") & 0xFFFFFFFF

    def cooldown(self, multiplier, override):
        self.MULTIPLIER, self.OVERRIDE = multiplier, override
        self.attribute_reads = []
        self.setreg("RCX", self.ITEM)
        self.start(0xAECAE0)
        required = {0xB66890, 0xAECBDB, 0xAECBF2, 0x6DF440, 0xAECC56, 0xAECC7C}
        require(required <= set(self.trace) and self.attribute_reads == [self.ATTR_MULTIPLIER, self.ATTR_OVERRIDE],
                "getter returned without both ordinary-item attribute reads")
        return self.reg("XMM0") & 0xFFFFFFFF


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started_at = utc_now()
    inputs = options.fixture.read_bytes()
    require(digest(inputs) == HOLDOUT, "the holdout fixture differs from the frozen digest")
    fixture = json.loads(inputs)
    require((fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
            == (VERSION, BUILD, PLATFORM, CONTEXT), "unexpected holdout build binding")
    image, source_digests = authenticate(options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected Unicorn version")
    oracle = BootsOracle(image, unicorn, x86_const)
    outputs = []
    for case in fixture["nativeCases"]:
        if case["claim"] == "A":
            fields = ("internalPowerBits", "statusDurationMagnitudeBits")
            evaluate = oracle.duration
        elif case["claim"] == "B":
            fields = ("multiplierBits", "overrideSecondsBits")
            evaluate = oracle.cooldown
        else:
            raise RuntimeError("unknown holdout claim")
        output = evaluate(*(int(case["input"][name], 16) for name in fields))
        outputs.append({
            "id": case["id"],
            "claim": case["claim"],
            "terminal": TERMINALS[case["claim"]],
            "bits": f"{output:08x}",
        })
    options.output.write_text(json.dumps({
        "schemaVersion": 1,
        "gameVersion": VERSION,
        "build": BUILD,
        "platform": PLATFORM,
        "context": CONTEXT,
        "holdoutSha256": HOLDOUT,
        "holdoutFrozenAt": FROZEN_AT,
        "oracleSha256": digest(Path(__file__).read_bytes()),
        "startedAt": started_at,
        "verifiedAt": utc_now(),
        "verifier": "Codex boots_native_oracle",
        "sourceSha256": source_digests,
        "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
        "method": "Authenticated Windows x64 native execution with synthetic object and explicit captured-attribute bindings",
        "outputs": outputs,
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
