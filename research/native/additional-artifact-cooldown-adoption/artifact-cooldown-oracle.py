#!/usr/bin/env python3
"""Independently execute the frozen artifact cooldown holdouts in pinned native code."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct
import sys

VERSION = "1.17.0.0"
BUILD = "12688467_cert_bugfixpatch1_2022-11-23"
PLATFORM = "windows-x64"
CONTEXT = "windows-x64-reviewed-default-artifact-path"
FROZEN_AT = "2026-11-29T08:02:43Z"
SOURCE_RECEIPT = "1804df70af5f7ad830bac315a62d6512a18255c7ff4824166372995aa1540ba7"
MANIFEST_URL = "https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json"
RECOVERY_DIR = "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a"
ORIGINAL_EXE = "Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
PROFILES = {
    "gong-of-weakening": {
        "holdout": "4a5d51ff3734f68740c709ae7795fac385861d0a76b861c8f479b0442ea278fb",
        "cookedName": "GongOfWeakening",
        "catalog": (0x15F4BE, 0x15F4E6),
        "baseBits": 0x41A00000,
        "vtableSlot": 0x32F8F88 + 0x6D8,
        "activationEntry": 0xB41260,
        "entry": 0xB41318,    # Tail dispatch from actual Gong activation, after target handling.
        "exit": 0xAE8D12,     # Immediately after the getter's native RET.
        "terminal": "ordinary-item-cooldown-getter-return",
    },
    "totem-of-shielding": {
        "holdout": "817535587879e62c91f5de275af74485e080b3d33435b0be14d633445fc00e48",
        "cookedName": "TotemOfShielding",
        "catalog": (0x17911F, 0x179147),
        "baseBits": 0x41A00000,
        "vtableSlot": 0x330BF08 + 0x6D8,
        "activationEntry": 0xB44EE0,
        "entry": 0xB44EE0,   # Native activation dispatch before actor creation.
        "exit": 0xAE8D12,
        "terminal": "ordinary-item-cooldown-getter-return",
    },
    "shadow-shifter": {
        "holdout": "747f9f6e54fa547320152d928fe89937c4d162daf6e918d355f881fc1fcee67c",
        "cookedName": "ShadowSplinter",
        "catalog": (0x16E902, 0x16E92A),
        "baseBits": 0x40A00000,
        "vtableSlot": 0x3302058 + 0x6D8,
        "activationEntry": 0xB437D0,
        "entry": 0xB43A73,    # Initial-activation candidate, after the accepted self-effect path.
        "exit": 0xB43A83,     # Immediately after the candidate write at 0xB43A7B.
        "terminal": "shadow-initial-cooldown-candidate-store",
    },
}


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def sha256(payload):
    return hashlib.sha256(payload).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def original_digests(path):
    sha1, sha2 = hashlib.sha1(), hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(4 * 1024 * 1024):
            sha1.update(block)
            sha2.update(block)
    return path.stat().st_size, sha1.hexdigest(), sha2.hexdigest()


def authenticate(options):
    raw_receipt = options.source_receipt.read_bytes()
    require(sha256(raw_receipt) == SOURCE_RECEIPT, "source receipt digest")
    receipt = json.loads(raw_receipt)
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(sha256(index) == receipt["releaseIndexSha256"]
            and sha256(manifest) == receipt["manifestSha256"], "official document digest")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"size": len(manifest), "sha1": hashlib.sha1(manifest).hexdigest(),
                                    "url": MANIFEST_URL}, "release-to-manifest authentication")
    originals = options.local_root / "archive-1.17.0.0/extracted"
    files = json.loads(manifest)["files"]
    for name, expected in receipt["originals"].items():
        official = files[name]["downloads"]["raw"]
        require(original_digests(originals / name) == (official["size"], official["sha1"], expected),
                f"official original mismatch: {name}")

    for name, record in receipt["cookedPackages"].items():
        with (originals / record["pak"]).open("rb") as pak:
            pak.seek(record["offset"])
            _, stored, size, method, sha1, flags, block = struct.unpack("<QQQB20sBI", pak.read(50))
            require(stored == size == record["size"] and (method, flags, block) == (0, 0, 0),
                    f"stored Cooked header mismatch: {name}")
            payload = pak.read(size)
            require(len(payload) == size and hashlib.sha1(payload).digest() == sha1
                    and sha256(payload) == record["sha256"], f"Cooked digest mismatch: {name}")
    recovery = options.local_root / RECOVERY_DIR
    image = (recovery / "mapped-image.bin").read_bytes()
    recovery_receipt = (recovery / "continuous-run.json").read_bytes()
    recovered = json.loads(recovery_receipt)
    require(sha256(recovery_receipt) == receipt["reconstructionRecordSha256"]
            and sha256(image) == receipt["recoveredImageSha256"] == recovered["mappedImageSha256"]
            and receipt["originalExecutableSha256"] == recovered["binarySha256"],
            "authenticated Shipping executable to mapped-image connection")
    return image, receipt


class CooldownOracle:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    EXTERNAL = 0x71000000
    BUILDER = DATA + 0x1000
    TYPE = DATA + 0x2000
    INSTANCE = DATA + 0x3000
    OWNER = DATA + 0x4000
    OWNER_CLASS = DATA + 0x5000
    CLASS_CHAIN = DATA + 0x6000
    ASC = DATA + 0x7000
    ASC_VTABLE = DATA + 0x8000
    TYPE_REGISTRY = DATA + 0x9000
    TYPE_ENTRY = DATA + 0xA000
    ATTR_MULTIPLIER = DATA + 0xB000
    ATTR_OVERRIDE = DATA + 0xC000
    PROVIDER = DATA + 0xD000
    ACTIVATION_CONTEXT = DATA + 0xE000
    REGISTRY_KEY = 0x53

    def __init__(self, image, engine, registers, profile):
        self.registers = registers
        self.trace = []
        self.attribute_reads = []
        self.profile = profile
        self.multiplier = self.override = None
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        self.vm.mem_map(self.BASE, (len(image) + 4095) & ~4095)
        self.vm.mem_write(self.BASE, image)
        for base, size in ((self.DATA, 0x10000), (self.STACK, 0x10000), (self.EXTERNAL, 0x1000)):
            self.vm.mem_map(base, size)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.on_native_instruction)
        self.initialize()

    def write_reg(self, name, value):
        self.vm.reg_write(getattr(self.registers, "UC_X86_REG_" + name), value)

    def read_reg(self, name):
        return self.vm.reg_read(getattr(self.registers, "UC_X86_REG_" + name))

    def put(self, address, value, code="Q"):
        self.vm.mem_write(address, struct.pack("<" + code, value))

    def get(self, address, code="Q"):
        return struct.unpack("<" + code, self.vm.mem_read(address, struct.calcsize(code)))[0]

    def return_service(self):
        stack = self.read_reg("RSP")
        self.write_reg("RSP", stack + 8)
        self.write_reg("RIP", self.get(stack))

    def on_native_instruction(self, _vm, address, _size, _user):
        at = address - self.BASE
        self.trace.append(at)
        if at == 0xEA7DF0:
            self.write_reg("RAX", self.OWNER_CLASS)
        elif address == self.EXTERNAL + 8:
            require(self.read_reg("RCX") == self.OWNER + 0x748, "owner ASC identity")
            self.write_reg("RAX", self.ASC)
        elif at == 0xB7F050:
            require(self.read_reg("RCX") == self.INSTANCE + 0x4D0, "item registry identity")
            self.write_reg("RAX", self.INSTANCE + 0x4D0)
        elif at == 0xB54050:
            self.write_reg("RAX", self.TYPE_REGISTRY)
        elif at == 0x7C33B0:
            self.write_reg("RAX", self.ATTR_MULTIPLIER)
        elif at == 0x7C3470:
            self.write_reg("RAX", self.ATTR_OVERRIDE)
        elif at == 0x37C370:
            require(self.read_reg("RCX") == self.ASC, "attribute captured from wrong ASC")
            descriptor = self.read_reg("RDX")
            require(descriptor in (self.ATTR_MULTIPLIER, self.ATTR_OVERRIDE), "unexpected captured attribute")
            self.attribute_reads.append(descriptor)
            self.write_reg("XMM0", self.multiplier if descriptor == self.ATTR_MULTIPLIER else self.override)
        elif at == 0x7CE9D0:
            raise RuntimeError("Potion attribute path is outside this oracle")
        else:
            return
        self.return_service()

    def run(self, entry, exit_rva, call_aligned=False):
        stack = self.STACK + (0x8000 if call_aligned else 0x8008)
        self.write_reg("RSP", stack)
        self.put(stack, self.EXTERNAL)
        self.write_reg("MXCSR", 0x1F80)
        self.trace = []
        self.vm.emu_start(self.BASE + entry, self.BASE + exit_rva, timeout=500000, count=12000)
        require(self.read_reg("RIP") == self.BASE + exit_rva, f"native endpoint not reached from {entry:#x}")

    def initialize(self):
        require(self.get(self.BASE + self.profile["vtableSlot"]) == self.BASE + self.profile["activationEntry"],
                "native artifact activation vtable slot")
        self.put(self.INSTANCE + 0x108, self.OWNER)
        self.put(self.INSTANCE + 0x4D0, self.REGISTRY_KEY)
        self.put(self.INSTANCE + 0x4B8, self.PROVIDER)
        self.put(self.PROVIDER, self.PROVIDER + 0x100)
        self.put(self.OWNER + 0x10, self.OWNER_CLASS)
        self.put(self.OWNER_CLASS + 0x30, self.CLASS_CHAIN)
        self.put(self.CLASS_CHAIN, self.OWNER_CLASS + 0x30)
        self.put(self.OWNER + 0x748, self.ASC_VTABLE)
        self.put(self.ASC_VTABLE + 0x10, self.EXTERNAL + 8)
        self.put(self.TYPE_REGISTRY, self.TYPE_ENTRY)
        self.put(self.TYPE_REGISTRY + 8, 1, "I")
        self.put(self.TYPE_REGISTRY + 0x48, 1, "I")
        self.put(self.TYPE_ENTRY, self.REGISTRY_KEY)
        self.put(self.TYPE_ENTRY + 8, self.TYPE)
        self.put(self.TYPE_ENTRY + 0x10, 0xFFFFFFFF, "I")

        # Execute parent constructor's actual bypass flag writes.
        self.write_reg("RBX", self.INSTANCE)
        self.run(0xAD91E9, 0xAD91F9)
        if self.profile["terminal"] == "shadow-initial-cooldown-candidate-store":
            self.write_reg("RDI", self.INSTANCE)
            self.run(0xB1981B, 0xB19824)
            require(self.get(self.INSTANCE + 0x489, "B") == 1, "Shadow bypass flag")
        else:
            require(self.get(self.INSTANCE + 0x489, "B") == 0, "common activation bypass flag")

        # Execute the authenticated artifact-specific literal writes and native data transfers.
        self.write_reg("RAX", self.BUILDER)
        self.write_reg("RSI", 0)
        self.run(*self.profile["catalog"])
        self.write_reg("RBX", self.BUILDER)
        self.run(0xB6500D, 0xB65057)
        builder_frame = self.read_reg("RSP") - 0x60
        self.write_reg("RBP", builder_frame)
        self.write_reg("RBX", self.TYPE)
        self.run(0xB1B575, 0xB1B582)
        self.run(0xB1B5AB, 0xB1B5CB)
        require(self.get(self.TYPE + 0x89, "B") == 0x0E
                and self.get(self.TYPE + 0x98, "I") == self.profile["baseBits"],
                "derived native item subtype or catalog base")

    def evaluate(self, multiplier, override, boundary):
        self.multiplier, self.override = multiplier, override
        self.attribute_reads = []
        self.write_reg("RCX", self.INSTANCE)
        self.write_reg("RDX", self.ACTIVATION_CONTEXT)
        self.write_reg("RDI", self.INSTANCE)
        shadow = self.profile["terminal"] == "shadow-initial-cooldown-candidate-store"
        self.put(self.INSTANCE + 0x538, 0x7FC00000, "I")
        self.run(self.profile["entry"], self.profile["exit"], call_aligned=shadow)
        trace = set(self.trace)
        required = {0xAECAE0, 0xB66890, 0xAECBDB, 0xAECBF2, 0x6DF440, 0xAECC56, 0xAECC7C}
        require(required <= trace and self.attribute_reads == [self.ATTR_MULTIPLIER, self.ATTR_OVERRIDE],
                "ordinary getter missed native subtype, both attributes, base, or native return")
        smaller_override = boundary in {"lower-positive-override", "normal-minimum-boundary-override", "override-predecessor"}
        require((0xAECC70 in trace) == smaller_override, f"incorrect native compare branch for {boundary}")
        register_bits = self.read_reg("XMM0") & 0xFFFFFFFF
        if shadow:
            require({0xB43A76, 0xB43A7B} <= trace and 0xAE8CE3 not in trace, "Shadow path missed native store")
            stored = self.get(self.INSTANCE + 0x538, "I")
            require(stored == register_bits, "stored terminal differs from returned getter bits")
            return stored
        require({0xAE8C90, 0xAE8CE3, 0xAE8D0D} <= trace and 0xAE8D21 not in trace,
                "common activation missed native getter boundary or reached provider")
        return register_bits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "source-receipt", "fixture-dir", "output-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started_at = utc_now()
    require(started_at > FROZEN_AT, "holdout fixture must be frozen first")
    image, source = authenticate(options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "pinned Unicorn version")
    oracle_digest = sha256(Path(__file__).read_bytes())
    for artifact_id, profile in PROFILES.items():
        data = (options.fixture_dir / f"{artifact_id}-cooldown-holdout.json").read_bytes()
        require(sha256(data) == profile["holdout"], f"frozen holdout digest mismatch for {artifact_id}")
        fixture = json.loads(data)
        scope = fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"], fixture["artifactId"]
        require(scope == (VERSION, BUILD, PLATFORM, CONTEXT, artifact_id), "artifact identity scope mismatch")
        oracle = CooldownOracle(image, unicorn, x86_const, profile)
        outputs = []
        for row in fixture["nativeCases"]:
            values = row["input"]
            result = oracle.evaluate(int(values["multiplierBits"], 16), int(values["overrideSecondsBits"], 16),
                                     row["boundary"])
            outputs.append({"id": row["id"], "claim": row["claim"], "terminal": profile["terminal"], "bits": f"{result:08x}"})
        cooked = {name: row["sha256"] for name, row in source["cookedPackages"].items() if profile["cookedName"] in name}
        pak_names = {row["pak"] for name, row in source["cookedPackages"].items() if name in cooked}
        report = {
            "schemaVersion": 1,
            "gameVersion": VERSION,
            "build": BUILD,
            "platform": PLATFORM,
            "context": CONTEXT,
            "artifactId": artifact_id,
            "holdoutSha256": profile["holdout"],
            "holdoutFrozenAt": FROZEN_AT,
            "oracleSha256": oracle_digest,
            "startedAt": started_at,
            "verifiedAt": utc_now(),
            "verifier": "Codex boots_native_oracle",
            "sourceSha256": {
                "releaseIndex": source["releaseIndexSha256"],
                "manifest": source["manifestSha256"],
                "originalExecutable": source["originalExecutableSha256"],
                "recoveredImage": source["recoveredImageSha256"],
                "originalPak": {name: source["originals"][name] for name in sorted(pak_names)},
                "cookedPackages": cooked,
            },
            "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
            "method": "Authenticated Windows x64 native execution with explicit owner/registry/captured-attribute bindings",
            "outputs": outputs,
        }
        (options.output_dir / f"{artifact_id}-cooldown-oracle-result.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f"{artifact_id}: native oracles {len(outputs)}; terminal {profile['terminal']}")


if __name__ == "__main__":
    main()
