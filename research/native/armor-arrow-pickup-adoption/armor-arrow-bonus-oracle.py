#!/usr/bin/env python3
"""Independently run the bounded Windows Native ordinary Arrow bonus delegate."""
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
CONTEXT = "windows-x64-reviewed-accepted-ordinary-arrow-pickup"
FROZEN_AT = "2026-11-30T00:38:03Z"
TERMINAL = "ordinary-arrow-bonus-current-stock-store"
RELEASE_INDEX = "7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST = "06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
MANIFEST_URL = "https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json"
IMAGE = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECONSTRUCTION = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
EXE_DIGEST = "eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
EXE = "Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
REGISTRY = "Dungeons/AssetRegistry.bin"
OFFICIAL_REGISTRY = "a287a23404106ed8d1fb16a2ad1a6e7019fc5468cd91f6a278fcb1e815138a69"
OLD_REGISTRY = "ce74ac3a7c7b348fc1a3b1dc20626a2e9a68764edb4ed97e80607333a69c3a67"
PAK_INDEX_DIGEST = "79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224"
RECOVERY_DIR = "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a"
COOKED_ROOT = "Dungeons/Content/"
TARGETS = {
    "hunter-s-armor": {
        "name": "ArchersStrappings",
        "catalog": 0x149C84,
        "holdout": "536f4364dc6954ef5e88168bc592586c0dbbd77d3aa5f5f843f9768f0e6aa717",
    },
    "guard-s-armor": {
        "name": "CowardsArmor",
        "catalog": 0x153364,
        "holdout": "ecb403ea24b73c7ccc03c8b2d8e6aa4c307bd146a2146d4ce7857fd14bb26867",
    },
}
COMMON_COOKED = [
    "Actors/Characters/Player/BP_PlayerCharacter",
    "Actors/Items/Arrow/BP_ArrowStorable",
    "Actors/Items/BP_BaseStorable",
    "Components/ArmorProperties/IncreasedArrowBundleSize/BP_IncreasedArrowBundleSize",
]
EXPECTED_REGISTRY_PACKAGE = "/Game/Components/ArmorProperties/IncreasedArrowBundleSize/BP_INcreasedArrowBundleSize"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha256(payload):
    return hashlib.sha256(payload).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def digests(source):
    h1, h2 = hashlib.sha1(), hashlib.sha256()
    with source.open("rb") as file:
        while block := file.read(4 * 1024 * 1024):
            h1.update(block)
            h2.update(block)
    return source.stat().st_size, h1.hexdigest(), h2.hexdigest()


def registry_record(raw):
    """Read the single ID 8 Blueprint record, with its full parsed semantics."""
    require(raw[:16].hex() == "e79e7f713a49b0e93291b3880781381b", "Registry GUID")
    version, name_table = struct.unpack_from("<IQ", raw, 16)
    require(version == 6 and 28 < name_table < len(raw), "Registry version")
    offset = name_table

    def integer():
        nonlocal offset
        number = struct.unpack_from("<i", raw, offset)[0]
        offset += 4
        return number

    def string():
        nonlocal offset
        count = integer()
        size = abs(count) * (2 if count < 0 else 1)
        require(offset + size <= len(raw), "Registry string boundary")
        data = raw[offset:offset + size]
        offset += size
        text = data.decode("utf-16le" if count < 0 else "utf-8")
        require(count == 0 or text.endswith("\0"), "Registry string terminator")
        return text[:-1] if count else ""

    names = []
    for _ in range(integer()):
        names.append(string())
        offset += 4
    require(offset == len(raw), "Registry name table boundary")

    def name():
        index, suffix = integer(), integer()
        require(0 <= index < len(names) and suffix >= 0, "Registry FName")
        return names[index] + (f"_{suffix - 1}" if suffix else "")

    offset = 28
    hits = []
    for _ in range(integer()):
        start = offset
        fields = [name() for _ in range(5)]
        tag_count = integer()
        tags = {name(): string() for _ in range(tag_count)}
        require(len(tags) == tag_count, "duplicate Registry tag")
        chunks = [integer() for _ in range(integer())]
        flags = integer()
        if fields[4].casefold() == "bp_increasedarrowbundlesize":
            hits.append(({ "fields": fields, "tags": tags, "chunks": chunks, "flags": flags }, start, offset))
    require(integer() == integer() == 0 and offset == name_table and len(hits) == 1,
            "Registry record count or asset table boundary")
    record, first, last = hits[0]
    obj, _long_package, asset_class, package, asset = record["fields"]
    require(asset_class == "Blueprint" and package == EXPECTED_REGISTRY_PACKAGE and obj == package + "." + asset,
            "Registry package and object identity")
    require(record["tags"]["GeneratedClass"] ==
            "BlueprintGeneratedClass'" + package + ".BP_IncreasedArrowBundleSize_C'"
            and record["tags"]["ParentClass"] == record["tags"]["NativeParentClass"]
            == "Class'/Script/Dungeons.IncreasedArrowBundleSize'", "Registry ID 8 class binding")
    return record, [first, last], sha256(raw[first:last])


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(sha256(index) == RELEASE_INDEX and sha256(manifest) == MANIFEST, "release document digest")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"url": MANIFEST_URL, "size": len(manifest),
                                  "sha1": hashlib.sha1(manifest).hexdigest()}, "release-to-manifest binding")
    files = json.loads(manifest)["files"]
    source_root = options.local_root / "archive-1.17.0.0/extracted"

    def original(path):
        expected = files[path]["downloads"]["raw"]
        size, sha1, digest = digests(source_root / path)
        require((size, sha1) == (expected["size"], expected["sha1"]), f"original manifest mismatch: {path}")
        return digest

    original_exe = original(EXE)
    require(original_exe == EXE_DIGEST, "Shipping executable digest")
    recovery = options.local_root / RECOVERY_DIR
    reconstruction = (recovery / "continuous-run.json").read_bytes()
    image = (recovery / "mapped-image.bin").read_bytes()
    provenance = json.loads(reconstruction)
    require(sha256(reconstruction) == RECONSTRUCTION and provenance["binarySha256"] == original_exe
            and provenance["mappedImageSha256"] == IMAGE == sha256(image), "Native reconstruction connection")

    all_stems = COMMON_COOKED + [f"Actors/Equipment/Armor/{target['name']}/BP_{target['name']}Instance"
                                 for target in TARGETS.values()]
    cooked_paths = {COOKED_ROOT + stem + ext for stem in all_stems for ext in (".uasset", ".uexp")}
    wanted = cooked_paths | {REGISTRY}
    saved_index = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(sha256(saved_index) == PAK_INDEX_DIGEST, "pinned archive locator digest")
    by_pak = {}
    for pak in json.loads(saved_index):
        require(pak["indexSha1Verified"], "archive locator was not positively verified")
        matches = {pak["mount"][9:] + row["name"]: row for row in pak["entries"]
                   if (pak["mount"][9:] + row["name"]) in wanted}
        if matches:
            by_pak["Dungeons/Content/Paks/" + pak["pak"]] = matches
    require(sum(len(x) for x in by_pak.values()) == len(wanted), "Cooked source locator is missing or ambiguous")

    pak_digests = {}
    cooked = {}
    registry_proof = None
    bonus = None
    for pak_path, entries in sorted(by_pak.items()):
        pak_digests[pak_path] = original(pak_path)
        with (source_root / pak_path).open("rb") as pak:
            for path, row in sorted(entries.items()):
                pak.seek(row["offset"])
                _, stored, size, method, sha1, flags, block = struct.unpack("<QQQB20sBI", pak.read(50))
                require(stored == size == row["size"] and row["headerSize"] == 50
                        and (method, flags, block) == (0, 0, 0), f"stored entry header: {path}")
                payload = pak.read(size)
                require(len(payload) == size and hashlib.sha1(payload).digest() == sha1
                        and sha1.hex() == row["sha1"], f"stored entry digest: {path}")
                digest = sha256(payload)
                if path == REGISTRY:
                    require(digest == OFFICIAL_REGISTRY, "authenticated Registry payload SHA-256")
                    prior = (options.local_root / "QuickBMS 1.17.0.0" / REGISTRY).read_bytes()
                    require(sha256(prior) == OLD_REGISTRY and prior != payload, "historical Registry boundary")
                    selected, window, row_hash = registry_record(payload)
                    old, old_window, _ = registry_record(prior)
                    require(selected == old, "the single ID 8 record differs across Registry snapshots")
                    registry_proof = {
                        "pak": pak_path, "offset": row["offset"], "officialSha256": digest,
                        "historicalSha256": OLD_REGISTRY, "recordSha256": row_hash,
                        "officialRange": window, "historicalRange": old_window, "binding": selected["fields"][0],
                        "generatedClass": selected["tags"]["GeneratedClass"], "nativeParent": selected["tags"]["NativeParentClass"],
                    }
                else:
                    quick = (options.local_root / "QuickBMS 1.17.0.0" / path).read_bytes()
                    require(digest == sha256(quick), f"strict Cooked parser source mismatch: {path}")
                    cooked[path] = {"pak": pak_path, "offset": row["offset"], "size": size, "sha256": digest}
                    if path.endswith("BP_IncreasedArrowBundleSize.uexp"):
                        bonus = struct.unpack_from("<i", payload, 101)[0]
    require(registry_proof is not None and bonus == 10 and set(cooked) == cooked_paths, "ID 8 source coverage")
    return image, bonus, {
        "schemaVersion": 1,
        "releaseIndexSha256": RELEASE_INDEX, "manifestSha256": MANIFEST,
        "originalExecutableSha256": original_exe, "recoveredImageSha256": IMAGE,
        "reconstructionRecordSha256": RECONSTRUCTION,
        "originalPak": pak_digests, "cookedPackages": cooked,
        "officialArrowRegistryRecord": registry_proof, "bonusCdoValue": bonus,
    }


class ArrowOracle:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    SLOT = DATA + 0x1000
    DELEGATE = DATA + 0x2000
    EFFECT = DATA + 0x3000
    OWNER = DATA + 0x4000
    SLOT_CLASS = DATA + 0x5000
    SLOT_CLASS_CHAIN = DATA + 0x6000
    ARROW_ITEM = DATA + 0x7000
    ITEM_TYPE = DATA + 0x9000
    TYPE_MAP = DATA + 0xA000
    TYPE_ENTRY = DATA + 0xB000
    ARROW_FNAME = 0x4291

    def __init__(self, image, bonus, engine, registers, catalog):
        self.registers = registers
        self.trace = []
        self.stock_writes = []
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        self.vm.mem_map(self.BASE, (len(image) + 4095) & ~4095)
        self.vm.mem_write(self.BASE, image)
        self.vm.mem_map(self.DATA, 0x10000)
        self.vm.mem_map(self.STACK, 0x10000)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.instruction)
        self.initialize(catalog, bonus)

    def reg(self, name, value=None):
        code = getattr(self.registers, "UC_X86_REG_" + name)
        if value is None:
            return self.vm.reg_read(code)
        self.vm.reg_write(code, value)

    def put(self, addr, value, code="Q"):
        self.vm.mem_write(addr, struct.pack("<" + code, value))

    def get(self, addr, code="Q"):
        return struct.unpack("<" + code, self.vm.mem_read(addr, struct.calcsize(code)))[0]

    def service(self, result):
        # Bind the external engine objects, not branch results or arithmetic.
        sp = self.reg("RSP")
        self.reg("RAX", result)
        self.reg("RSP", sp + 8)
        self.reg("RIP", self.get(sp))

    def instruction(self, _vm, addr, _size, _user):
        at = addr - self.BASE
        self.trace.append(at)
        if at == 0x1256770:
            require(self.reg("RCX") == self.DELEGATE + 8, "unexpected weak object reference")
            self.service(self.EFFECT)
        elif at == 0xEA2E80:
            self.service(self.SLOT_CLASS)
        elif at == 0xB54050:
            self.service(self.TYPE_MAP)
        elif at == 0xB50992:
            require(self.reg("RDI") == self.SLOT and self.reg("R14B") == 1,
                    "write must target the bound slot with bonus source 1")
        elif at == 0xB50999:
            self.stock_writes.append(self.get(self.SLOT + 0x1FC, "I"))

    def run(self, entry, stop):
        self.reg("RSP", self.STACK + 0x8000)
        self.reg("MXCSR", 0x1F80)
        self.trace = []
        self.vm.emu_start(self.BASE + entry, self.BASE + stop, count=30000, timeout=500000)
        require(self.reg("RIP") == self.BASE + stop, f"native endpoint from {entry:#x}")

    def initialize(self, catalog, bonus):
        self.run(catalog, catalog + 7)
        packed_ids = self.get(self.reg("RSP") + 0x34, "H")
        require(8 in (packed_ids & 255, packed_ids >> 8), "the authenticated armor catalog must own ID 8")
        self.run(0x935F36, 0x935F39)
        slot_type = self.reg("R8B")
        require(slot_type == 1, "the binder selector must be ordinary Arrow slot 1")
        require(self.get(self.BASE + 0x30D8E88 + 0x20) == self.BASE + 0x37FC00
                and self.get(self.BASE + 0x30D8E88 + 0x48) == self.BASE + 0x3735C0,
                "native delegate vtable")
        require(self.get(self.BASE + 0x32C0320 + 0x640) == self.BASE + 0xAF6420, "item identity accessor")
        self.put(self.SLOT + 0x10, self.SLOT_CLASS)
        self.put(self.SLOT_CLASS + 0x30, self.SLOT_CLASS_CHAIN)
        self.put(self.SLOT_CLASS_CHAIN, self.SLOT_CLASS + 0x30)
        self.put(self.SLOT + 0x188, self.DELEGATE)
        self.put(self.SLOT + 0x190, 1, "I")
        self.put(self.SLOT + 0x1F8, slot_type, "B")
        self.put(self.SLOT + 0x208, self.ARROW_ITEM)
        self.put(self.DELEGATE, self.BASE + 0x30D8E88)
        self.put(self.DELEGATE + 0x10, self.BASE + 0x940560)
        self.put(self.EFFECT + 0xE8, self.OWNER)
        self.put(self.OWNER + 0x118, 3, "B")
        self.put(self.EFFECT + 0x128, bonus, "I")
        self.put(self.ARROW_ITEM, self.BASE + 0x32C0320)
        self.put(self.ARROW_ITEM + 0x4D0, self.ARROW_FNAME)
        self.put(self.ARROW_ITEM + 0x4D8, 1, "B")
        self.put(self.ARROW_ITEM + 0x4DC, self.ARROW_FNAME)
        self.put(self.TYPE_MAP, self.TYPE_ENTRY)
        self.put(self.TYPE_MAP + 8, 1, "I")
        self.put(self.TYPE_MAP + 0x48, 1, "I")
        self.put(self.TYPE_ENTRY, self.ARROW_FNAME)
        self.put(self.TYPE_ENTRY + 8, self.ITEM_TYPE)
        self.put(self.TYPE_ENTRY + 0x10, 0xFFFFFFFF, "I")

    def evaluate(self, post_base_stock):
        self.put(self.SLOT + 0x1FC, post_base_stock, "I")
        self.reg("RDI", self.SLOT)
        self.reg("R14", 0)
        self.stock_writes = []
        self.run(0xB5099E, 0xB509B6)
        required = {
            0xB509B1, 0x63BA60, 0x37FC00, 0x3735C0, 0x940560, 0x94059E, 0x9405CF, 0xB53B70,
            0xB1ABE0, 0x94068A, 0x94069A, 0xAF13E0, 0xB5FE90, 0xB5FF2F, 0xAF1429, 0xAF14A0,
            0xB50870, 0xB50973, 0xB50992, 0xB50999, 0xB5C8B0, 0xB50B10, 0x940705, 0x37361E,
        }
        require(required <= set(self.trace), "oracle did not traverse the actual branch closure")
        require(self.trace.count(0xB509B1) == self.trace.count(0x940560) == len(self.stock_writes) == 1
                and 0xAF147B not in self.trace and 0xB509BB not in self.trace,
                "unexpected recursive notification, history write, or replacement")
        return self.stock_writes[0]


def main():
    args = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture-dir", "output-dir"):
        args.add_argument("--" + name, type=Path, required=True)
    options = args.parse_args()
    started_at = utc_now()
    require(started_at > FROZEN_AT, "holdout must be frozen before Native execution")
    image, bonus, source = authenticate(options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "pinned Unicorn version")
    (options.output_dir / "armor-arrow-source-read.json").write_text(json.dumps(source, indent=2) + "\n")
    oracle_sha = sha256(Path(__file__).read_bytes())
    for armor_id, target in TARGETS.items():
        frozen = (options.fixture_dir / f"{armor_id}-arrow-bonus-holdout.json").read_bytes()
        require(sha256(frozen) == target["holdout"], "frozen holdout digest")
        fixture = json.loads(frozen)
        require((fixture["armorId"], fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
                == (armor_id, VERSION, BUILD, PLATFORM, CONTEXT), "frozen target, build, or scope")
        oracle = ArrowOracle(image, bonus, unicorn, x86_const, target["catalog"])
        outputs = []
        for row in fixture["nativeCases"]:
            bits = oracle.evaluate(row["input"]["afterBaseBeforeBonus"])
            outputs.append({"id": row["id"], "claim": row["claim"], "terminal": TERMINAL, "bits": f"{bits:08x}"})

        cooked = {path: record["sha256"] for path, record in source["cookedPackages"].items()
                  if "/Armor/" not in path or f"/{target['name']}/" in path}
        report = {
            "schemaVersion": 1, "armorId": armor_id, "gameVersion": VERSION, "build": BUILD,
            "platform": PLATFORM, "context": CONTEXT, "holdoutSha256": target["holdout"],
            "holdoutFrozenAt": FROZEN_AT, "oracleSha256": oracle_sha, "startedAt": started_at,
            "verifiedAt": utc_now(), "verifier": "Codex boots_native_oracle",
            "sourceSha256": {
                "releaseIndex": RELEASE_INDEX, "manifest": MANIFEST, "originalExecutable": EXE_DIGEST,
                "recoveredImage": IMAGE, "originalPak": source["originalPak"], "cookedPackages": cooked,
                "officialArrowRegistryRecord": source["officialArrowRegistryRecord"]["recordSha256"],
            },
            "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
            "method": "Authenticated native original pickup notification and bonus stock write, with bound engine objects",
            "outputs": outputs,
        }
        (options.output_dir / f"{armor_id}-arrow-bonus-oracle-result.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f"{armor_id}: executed {len(outputs)} Native stock transitions")


if __name__ == "__main__":
    main()
