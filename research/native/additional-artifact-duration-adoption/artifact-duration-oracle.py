#!/usr/bin/env python3
"""Read authenticated local release data and check two conditional Native duration terminals."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct
import sys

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
PAK_DIGEST = "2d83bbdc8d0408d035fcd9b63ed207f21be0067c262dd9c396da67c0d12cca72"
IMAGE = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECONSTRUCTION = "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a/mapped-image.bin"
FROZEN_AT = "2026-11-29T08:02:47.591Z"
TOME = "enchanters-tome"
TOTEM = "totem-of-shielding"
PROFILES = {
    TOME: {
        "holdout": "a07b71624cbcab57825d947494849ef6e1275660cc46c85c1dac502d74b2c014",
        "group": "tome-maintenance-rate",
        "terminal": "tome-maintenance-timer-rate-argument",
        "catalog": (0x158C54, 0x158C68),
        "packages": "Dungeons/Content/Content_DLC3/Actors/Items/EnchantersTome/",
        "cooked": {
            "BP_EnchantersTomeInstance.uasset": (603265024, 3405, "86bf405875f51eee89c5f257271cf2cb0727dff0f5ad690aa7bc49ef04757f03"),
            "BP_EnchantersTomeInstance.uexp": (603268479, 585, "b6a32ba0e5c63c14d5e4af3edd40f72e90d061bee4c5d23dd88c9e56ce4de961"),
            "BP_TomeActor.uasset": (603279360, 7917, "c80548e2f5ddcdb3dae00aa79d967698ba97584a6eb3363de6b186f475bf888a"),
            "BP_TomeActor.uexp": (603287327, 2477, "e52273974b8775fe3399aa33fecd93f4b689a54052a9332920e267d99ffa05ed"),
        },
    },
    TOTEM: {
        "holdout": "23781eb5f47fabd5840827f175ae23312964e300caf2821b39aa56c5fa643779",
        "group": "shield-actor-duration",
        "terminal": "shield-actor-duration-write",
        "catalog": (0x179125, 0x179139),
        "packages": "Dungeons/Content/Actors/Items/TotemOfShielding/",
        "cooked": {
            "BP_TotemOfShieldingInstance.uasset": (175798272, 3804, "24a68e5e8dc8e5133cb4f0b4c309b92a878cb1292391fb3eacb5c9167f1e3e59"),
            "BP_TotemOfShieldingInstance.uexp": (175802126, 585, "e25b74738ed86e354bbd0d5153e14e71bc8879bc35803ab26b6a3434b38ba197"),
            "BP_TotemOfShieldingShield.uasset": (175804416, 19037, "ae3de5877d370f3e6f7ea6934ce84fd6ad86e1d1a9e868d728667b0876de8730"),
            "BP_TotemOfShieldingShield.uexp": (175823503, 13777, "d8b855a57cffe00df4b5ec891466833f43c061563b26d7358fd578819a3dac20"),
        },
    },
}


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def authenticate(options, profile):
    index = options.index.read_bytes()
    manifest = options.manifest.read_bytes()
    require(digest(index) == INDEX and digest(manifest) == MANIFEST, "release document digest mismatch")
    matches = [release for release in json.loads(index)["dungeons"] if release["manifest"]["url"] == MANIFEST_URL]
    require(len(matches) == 1, "expected one official release matching the manifest URL")
    release = matches[0]
    require(release["version"]["name"] == BUILD and len(manifest) == release["manifest"]["size"]
            and hashlib.sha1(manifest).hexdigest() == release["manifest"]["sha1"], "release-to-manifest mismatch")
    files = json.loads(manifest)["files"]
    originals = options.local_root / "archive-1.17.0.0/extracted"
    cooked_copy = options.local_root / "QuickBMS 1.17.0.0"

    def authenticate_file(name, expected_sha256):
        original = originals / name
        expected = files[name]["downloads"]["raw"]
        sha1 = hashlib.sha1()
        sha256 = hashlib.sha256()
        with original.open("rb") as stream:
            while chunk := stream.read(1024 * 1024):
                sha1.update(chunk)
                sha256.update(chunk)
        require(original.stat().st_size == expected["size"] and sha1.hexdigest() == expected["sha1"]
                and sha256.hexdigest() == expected_sha256, f"original release file mismatch: {name}")
        return sha256.hexdigest()

    original_exe = authenticate_file(EXE, EXE_DIGEST)
    original_pak = authenticate_file(PAK, PAK_DIGEST)
    cooked = {}
    with (originals / PAK).open("rb") as pak:
        for leaf, (offset, size_expected, sha256_expected) in profile["cooked"].items():
            name = profile["packages"] + leaf
            pak.seek(offset)
            _, stored, size, method, sha1, flags, block = struct.unpack("<QQQB20sBI", pak.read(50))
            require(stored == size == size_expected and (method, flags, block) == (0, 0, 0),
                    f"cooked PAK entry mismatch: {name}")
            data = pak.read(size)
            require(len(data) == size and hashlib.sha1(data).digest() == sha1 and digest(data) == sha256_expected
                    and data == (cooked_copy / name).read_bytes(), f"cooked PAK/copy mismatch: {name}")
            cooked[name] = sha256_expected

    image = (options.local_root / RECONSTRUCTION).read_bytes()
    require(digest(image) == IMAGE, "recovered image digest mismatch")
    return image, {
        "releaseIndex": INDEX,
        "manifest": MANIFEST,
        "originalExecutable": original_exe,
        "recoveredImage": IMAGE,
        "originalPak": {PAK: original_pak},
        "cookedPackages": cooked,
    }


class DurationOracle:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    STOP = 0x71000000
    BUILDER = DATA + 0x1000
    TYPE = DATA + 0x2000
    ITEM = DATA + 0x3000
    CLASS_SLOTS = DATA + 0x4000
    DURATION_CLASS = DATA + 0x5000
    DURATION_CHAIN = DATA + 0x6000
    POWER_EFFECT = DATA + 0x7000
    CALLBACK = DATA + 0x8000
    KEY_MAP = DATA + 0x9000
    KEY_ENTRY = DATA + 0xA000
    SHIELD = DATA + 0xB000
    SHIELD_BASE_CLASS = DATA + 0xC000
    COOKED_SHIELD_CLASS = DATA + 0xD000
    SHIELD_CHAIN = DATA + 0xE000
    ITEM_VTABLE = DATA + 0xF000
    WORLD = DATA + 0x10000
    GAME_INSTANCE = DATA + 0x11000
    TIMER_MANAGER = DATA + 0x12000
    ALLOCATOR = DATA + 0x13000
    KEY = 0x61

    def __init__(self, image, engine, registers, profile):
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        self.r = registers
        self.trace = []
        self.boundaries = []
        self.allocations = 0
        self.vm.mem_map(self.BASE, (len(image) + 4095) & ~4095)
        self.vm.mem_write(self.BASE, image)
        for addr, length in ((self.DATA, 0x20000), (self.STACK, 0x10000), (self.STOP, 0x1000)):
            self.vm.mem_map(addr, length)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.visit)

        self.w64(self.BASE + 0x4508F78, self.DURATION_CLASS)
        self.w64(self.CLASS_SLOTS, self.DURATION_CLASS)
        self.w64(self.ITEM + 0x470, self.CLASS_SLOTS)
        self.w64(self.DURATION_CLASS + 0x30, self.DURATION_CHAIN)
        self.w64(self.DURATION_CHAIN, self.DURATION_CLASS + 0x30)
        self.w64(self.DURATION_CLASS + 0xF8, self.POWER_EFFECT)
        self.w64(self.POWER_EFFECT + 0x10, self.DURATION_CLASS)
        self.w64(self.POWER_EFFECT + 0x68, self.CALLBACK)
        self.w64(self.CALLBACK, self.BASE + 0x3290FE0)
        self.w64(self.CALLBACK + 8, self.BASE + 0xB8A5F0)
        require(self.u64(self.BASE + 0x3290FF0) == self.BASE + 0xA7A3A0, "native Power vtable drift")

        self.w64(self.ITEM + 0x4D0, self.KEY)
        self.w64(self.KEY_MAP, self.KEY_ENTRY)
        self.w32(self.KEY_MAP + 8, 1)
        self.w32(self.KEY_MAP + 0x48, 1)
        self.w64(self.KEY_ENTRY, self.KEY)
        self.w64(self.KEY_ENTRY + 8, self.TYPE)
        self.w32(self.KEY_ENTRY + 0x10, 0xFFFFFFFF)
        self.w64(self.BASE + 0x44AE780, self.TYPE)
        self.w64(self.BASE + 0x4511A30, self.SHIELD_BASE_CLASS)
        self.w64(self.SHIELD + 0x10, self.COOKED_SHIELD_CLASS)
        self.w64(self.COOKED_SHIELD_CLASS + 0x30, self.SHIELD_CHAIN)
        self.w64(self.SHIELD_CHAIN, self.SHIELD_BASE_CLASS + 0x30)
        self.w64(self.ITEM, self.ITEM_VTABLE)
        self.w64(self.ITEM_VTABLE + 0x140, self.STOP + 8)
        self.w32(self.ITEM + 0x0C, 47)
        self.w32(self.ITEM + 0x118, 3)
        self.w64(self.GAME_INSTANCE + 0x90, self.TIMER_MANAGER)
        self.w64(self.WORLD + 0x2E8, self.TIMER_MANAGER)

        # Both immediate writes, then the real builder transport and ItemType constructor write.
        self.setreg("RAX", self.BUILDER)
        self.start(*profile["catalog"])
        self.setreg("RBX", self.BUILDER)
        self.start(0xB6500D, 0xB65029)
        self.setreg("RBP", self.reg("RSP") - 0x60)
        self.setreg("RBX", self.TYPE)
        self.start(0xB1B5AB, 0xB1B5CB)
        require(self.u32(self.TYPE + 0x9C) == self.u32(self.BUILDER + 0xAC) != 0, "native duration transport")

    def setreg(self, name, value):
        self.vm.reg_write(getattr(self.r, "UC_X86_REG_" + name), value)

    def reg(self, name):
        return self.vm.reg_read(getattr(self.r, "UC_X86_REG_" + name))

    def w64(self, address, value):
        self.vm.mem_write(address, struct.pack("<Q", value))

    def w32(self, address, value):
        self.vm.mem_write(address, struct.pack("<I", value))

    def u64(self, address):
        return struct.unpack("<Q", self.vm.mem_read(address, 8))[0]

    def u32(self, address):
        return struct.unpack("<I", self.vm.mem_read(address, 4))[0]

    def return_boundary(self, label):
        self.boundaries.append(label)
        rsp = self.reg("RSP")
        self.setreg("RSP", rsp + 8)
        self.setreg("RIP", self.u64(rsp))

    def visit(self, vm, address, _size, _user):
        rva = address - self.BASE
        self.trace.append(rva)
        if address == self.STOP + 8:
            require(self.reg("RCX") == self.ITEM, "unbound authority World lookup")
            self.setreg("RAX", self.WORLD)
            self.return_boundary("resolve-bound-authority-world")
        elif rva == 0xB7F050:
            require(self.reg("RCX") == self.ITEM + 0x4D0, "unbound item key")
            self.setreg("RAX", self.ITEM + 0x4D0)
            self.return_boundary("resolve-bound-catalog-name")
        elif rva == 0xB54050:
            self.setreg("RAX", self.KEY_MAP)
            self.return_boundary("resolve-bound-catalog-registry-storage")
        elif rva == 0xFF3310:
            require(self.reg("RCX") == 0 and self.reg("EDX") == 48 and self.reg("R8") == 0
                    and self.allocations < 8, "unexpected delegate allocator arguments")
            block = self.ALLOCATOR + self.allocations * 0x100
            self.vm.mem_write(block, bytes(0x100))
            self.allocations += 1
            self.setreg("RAX", block)
            self.return_boundary("allocate-explicit-delegate-buffer")
        elif rva == 0x12360E0:
            require(self.reg("EDX") == 47, "unexpected weak-reference owner index")
            self.setreg("RAX", 31)
            self.return_boundary("resolve-bound-owner-weak-serial")

    def start(self, start, end=None):
        end_addr = self.BASE + end if end is not None else self.STOP
        self.trace = []
        self.boundaries = []
        self.w64(self.STACK + 0x8008, self.STOP)
        self.setreg("RSP", self.STACK + 0x8008)
        self.setreg("MXCSR", 0x1F80)
        try:
            self.vm.emu_start(self.BASE + start, end_addr, timeout=500000, count=16000)
        except Exception as error:
            tail = ", ".join(hex(pc) for pc in self.trace[-7:])
            raise RuntimeError(f"execution did not reach {end_addr:#x}; tail={tail}") from error
        require(self.reg("RIP") == end_addr, f"native terminal was not reached: {end_addr:#x}")

    def tome(self, power, use_game_instance):
        self.allocations = 0
        self.w32(self.ITEM + 0x480, power)
        self.w64(self.WORLD + 0x160, self.GAME_INSTANCE if use_game_instance else 0)
        self.setreg("RCX", self.ITEM)
        # Step through the genuine caller and into the real timer entry through its rate reception.
        self.start(0xB00650, 0x2312C33)
        required = {0xB00697, 0xB006D3, 0xAF7440, 0xAF74CC, 0xB903E0, 0xB8A5F0, 0xAF6440,
                    0x3B0BB0, 0x6DF400, 0xB006FB, 0xB00764, 0xB0079A, 0x3A4002, 0xB007DB, 0x2312C30}
        require(required <= set(self.trace), "Tome route or timer rate reception was bypassed")
        require((0xB0070B if use_game_instance else 0xB00714) in self.trace, "wrong manager route")
        require(self.reg("RCX") == self.TIMER_MANAGER and self.reg("RDX") == self.ITEM + 0x500,
                "timer entry did not receive the bound manager and item handle")
        delegate = self.u64(self.reg("R8"))
        require(delegate != 0 and self.u64(delegate + 0x10) == self.BASE + 0x848810,
                "timer delegate did not retain the Native callback")
        result = self.reg("XMM6") & 0xFFFFFFFF
        require(self.reg("XMM3") & 0xFFFFFFFF == result, "timer entry altered rate argument")
        return result

    def totem(self, power, check_class=True):
        self.w32(self.ITEM + 0x480, power)
        self.w64(self.SHIELD_CHAIN, self.SHIELD_BASE_CLASS + 0x30 if check_class else 0)
        self.w32(self.SHIELD + 0x37C, 0x7FC00000)
        self.setreg("RCX", self.ITEM)
        self.setreg("RDX", self.SHIELD)
        self.start(0xB5DB90)
        if not check_class:
            require(0xB5DC0E not in self.trace and self.u32(self.SHIELD + 0x37C) == 0x7FC00000,
                    "wrong shield Actor class unexpectedly wrote duration")
            return None
        required = {0xAF6440, 0x3B0BB0, 0xF94490, 0xB5DBD0, 0xB5DBDA, 0xAF7440, 0xAF74CC, 0xB903E0,
                    0xB8A5F0, 0xB5DC0E, 0xB5DC25}
        require(required <= set(self.trace) and self.u32(self.SHIELD + 0x378) == power,
                "Totem Shield type or expected Native write was bypassed")
        return self.u32(self.SHIELD + 0x37C)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started_at = utc_now()
    fixture_bytes = options.fixture.read_bytes()
    fixture = json.loads(fixture_bytes)
    artifact = fixture["artifactId"]
    profile = PROFILES[artifact]
    require(digest(fixture_bytes) == profile["holdout"], "frozen holdout digest mismatch")
    require((fixture["schemaVersion"], fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
            == (1, VERSION, BUILD, PLATFORM, CONTEXT), "holdout release scope mismatch")
    image, source = authenticate(options, profile)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected Unicorn version")
    oracle = DurationOracle(image, unicorn, x86_const, profile)
    outputs = []
    for case in fixture["nativeCases"]:
        require(case["claim"] == profile["group"], "holdout claim group mismatch")
        power = int(case["input"]["internalPowerBits"], 16)
        if artifact == TOME:
            output = oracle.tome(power, True)
            require(oracle.tome(power, False) == output, "owner timer manager branch changes the rate")
        else:
            output = oracle.totem(power)
        outputs.append({"id": case["id"], "claim": case["claim"], "terminal": profile["terminal"],
                        "bits": f"{output:08x}"})
    if artifact == TOTEM:
        oracle.totem(int(fixture["nativeCases"][-1]["input"]["internalPowerBits"], 16), False)
    options.output.write_text(json.dumps({
        "schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "context": CONTEXT,
        "artifactId": artifact, "holdoutSha256": digest(fixture_bytes), "holdoutFrozenAt": FROZEN_AT,
        "oracleSha256": digest(Path(__file__).read_bytes()), "startedAt": started_at, "verifiedAt": utc_now(),
        "verifier": "Codex native_promotion_merge_review", "sourceSha256": source, "outputs": outputs,
        "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80", "instructionLimit": 16000},
    }, indent=2) + "\n")


if __name__ == "__main__":
    main()
