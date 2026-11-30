#!/usr/bin/env python3
"""Run Archer's own authenticated armor inheritance and ordinary Arrow bonus holdout."""
import argparse
import importlib.util
import json
from pathlib import Path
import struct
import sys

BASE_ORACLE_SHA256 = "79b66faac895e274164f3aa3ab8b071b2f594d54a5810b205ea24a1739d5f505"
FROZEN_AT = "2026-11-30T00:47:46Z"
HOLDOUT = "5604c983445b8f00211dc03f067f189311e80d32a0b3b9d5f10a3a63048480ea"
ARMOR = "archer-s-armor"
ARCHER_STEM = "Dungeons/Content/Actors/Equipment/Armor/ArchersStrappings_Unique1/BP_ArchersStrappings_Unique1Instance"
ARCHER_FILES = {
    ARCHER_STEM + ".uasset": "a7fcb762e87cc4911193455c9003323c1aa55262d86b6f242aa8d50669f6f34b",
    ARCHER_STEM + ".uexp": "03fe951cabbabd518d0f73be0fc77b2e05c597f2b671d2e8ac85fe8362054a2e",
}
PAK = "Dungeons/Content/Paks/pakchunk4-WindowsNoEditor.pak"


def load_base():
    path = Path(__file__).with_name("armor-arrow-bonus-oracle.py")
    import hashlib
    if hashlib.sha256(path.read_bytes()).hexdigest() != BASE_ORACLE_SHA256:
        raise RuntimeError("shared Native stock oracle digest")
    spec = importlib.util.spec_from_file_location("authenticated_arrow_oracle", path)
    base = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(base)
    return base


BASE = load_base()
require = BASE.require


def authenticate_archer(options, shared):
    saved_index = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(BASE.sha256(saved_index) == BASE.PAK_INDEX_DIGEST, "pinned archive locator digest")
    archive, = (pak for pak in json.loads(saved_index) if pak["pak"] == "pakchunk4-WindowsNoEditor.pak")
    require(archive["indexSha1Verified"], "archer PAK index proof")
    locations = {archive["mount"][9:] + e["name"]: e for e in archive["entries"]
                 if archive["mount"][9:] + e["name"] in ARCHER_FILES}
    require(set(locations) == set(ARCHER_FILES), "the two Archer cooked paths must have individual locators")
    root = options.local_root / "archive-1.17.0.0/extracted"
    additions = {}
    with (root / PAK).open("rb") as pak:
        for path, entry in locations.items():
            pak.seek(entry["offset"])
            _, packed, size, method, sha1, flags, block = struct.unpack("<QQQB20sBI", pak.read(50))
            require(packed == size == entry["size"] and entry["headerSize"] == 50
                    and (method, flags, block) == (0, 0, 0), "Archer Cooked entry header")
            payload = pak.read(size)
            import hashlib
            digest = BASE.sha256(payload)
            require(hashlib.sha1(payload).digest() == sha1 and sha1.hex() == entry["sha1"]
                    and digest == ARCHER_FILES[path], "Archer official Cooked identity")
            copy = (options.local_root / "QuickBMS 1.17.0.0" / path).read_bytes()
            require(BASE.sha256(copy) == digest, "Archer parser input differs from official Cooked bytes")
            additions[path] = {"pak": PAK, "offset": entry["offset"], "size": size, "sha256": digest}
    return {
        "schemaVersion": 1, "armorId": ARMOR, "baseOracleSha256": BASE_ORACLE_SHA256,
        "releaseIndexSha256": shared["releaseIndexSha256"], "manifestSha256": shared["manifestSha256"],
        "originalExecutableSha256": shared["originalExecutableSha256"],
        "recoveredImageSha256": shared["recoveredImageSha256"],
        "reconstructionRecordSha256": shared["reconstructionRecordSha256"],
        "originalPak": shared["originalPak"], "officialArrowRegistryRecord": shared["officialArrowRegistryRecord"],
        "cookedPackages": {
            **{path: row for path, row in shared["cookedPackages"].items() if "/CowardsArmor/" not in path},
            **additions,
        },
    }


class ArcherOracle(BASE.ArrowOracle):
    PARENT_TYPE = BASE.ArrowOracle.DATA + 0xC000
    PARENT_LIST = BASE.ArrowOracle.DATA + 0xC400
    CHILD = BASE.ArrowOracle.DATA + 0xD000
    CHILD_RECORDS = BASE.ArrowOracle.DATA + 0xD400
    ALLOCATIONS = BASE.ArrowOracle.DATA + 0xE000

    def __init__(self, image, bonus, engine, registers):
        self.reserved = []
        super().__init__(image, bonus, engine, registers, 0x149C84)
        self.inheritance = self.trace_inheritance()

    def instruction(self, vm, addr, size, user):
        at = addr - self.BASE
        if at not in (0x351F30, 0x38CDF0):
            return super().instruction(vm, addr, size, user)
        # Supply backing memory. All native record count, ID and append writes execute.
        self.trace.append(at)
        array = self.reg("RCX")
        require(self.get(array) == 0, "unexpected resizing of a populated array")
        buffer = self.ALLOCATIONS + len(self.reserved) * 0x100
        self.put(array, buffer)
        self.put(array + 0xC, 4, "I")
        self.reserved.append(buffer)
        self.service(0)

    def trace_inheritance(self):
        stack = self.STACK + 0x8000
        self.run(0x149C84, 0x149C8B)
        source_ids = self.get(stack + 0x34, "H")
        require(source_ids == 0x0B08, "native parent ID bytes")
        self.put(self.PARENT_LIST, self.PARENT_LIST + 0x10)
        self.put(self.PARENT_LIST + 8, 2, "I")
        self.put(self.PARENT_LIST + 0xC, 2, "I")
        self.put(self.PARENT_LIST + 0x10, source_ids, "H")
        # Reuse the genuine property writer to materialize the parent two-byte records.
        self.reg("RCX", self.PARENT_LIST)
        self.reg("RDX", self.PARENT_TYPE)
        self.run(0xB648A0, 0xB6499F)
        require({0xB64960, 0x91A270, 0xB64991} <= set(self.trace), "native parent property construction")
        parent_data, = self.reserved
        require(self.get(parent_data, "I") == 0x000B0008, "native parent record values")
        self.put(self.PARENT_TYPE + 0x1A8, parent_data)
        self.put(self.PARENT_TYPE + 0x1B0, 2, "I")

        self.run(0x149E76, 0x149E8C)
        child_own = self.get(stack + 0x34, "H")
        require(child_own == 0x020D, "actual Archer own-property literal")
        self.put(self.CHILD + 0x1A0, self.CHILD_RECORDS)
        self.put(self.CHILD + 0x1AC, 3, "I")
        self.put(stack + 0x60, stack + 0x34)
        self.put(stack + 0x68, 1, "I")
        self.reg("RAX", self.CHILD)
        self.run(0x149F90, 0x149F9D)
        require(self.get(self.CHILD + 0x1A8, "I") == 1
                and self.get(self.CHILD_RECORDS, "H") == child_own, "native append of Archer's own property")

        # Confirm the actual Archer catalog parent argument, then bind the already
        # prepared builder at the inheritance stage after unrelated config copies.
        self.put(self.BASE + 0x44AE548, self.PARENT_TYPE)
        self.run(0x149FC5, 0x149FCC)
        require(self.reg("RCX") == self.PARENT_TYPE, "Archer catalog uses the authenticated parent type")
        self.reg("RSI", self.reg("RCX"))
        self.reg("RBX", self.CHILD)
        self.run(0xB64AD0, 0xB649C7)
        required = {0xB64AD8, 0xB65F70, 0xB65FDD, 0xB65FE0, 0xB64AE4,
                    0xB648A0, 0x91A270, 0xB64991, 0xB649C2, 0xB64480, 0xB64518}
        require(required <= set(self.trace), "native inheritance extract and append")
        require(self.get(self.CHILD + 0x1A8, "I") == 3, "boundary must include all native child records")
        actual = [self.get(self.CHILD_RECORDS + i * 2, "H") for i in range(3)]
        require(actual == [0x020D, 0x0008, 0x000B], "Archer child must retain ID13 and inherit ID8 and ID11")
        return {
            "nativeParentArmorPropertyIds": [self.get(parent_data + i * 2, "H") & 255 for i in range(2)],
            "nativeChildArmorPropertyIds": [record & 255 for record in actual],
            "childPropertyId8Inherited": True,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "fixture-dir", "output-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    started_at = BASE.utc_now()
    require(started_at > FROZEN_AT, "the holdout must have been fixed before execution")
    image, bonus, shared = BASE.authenticate(options)
    source = authenticate_archer(options, shared)
    holdout_data = (options.fixture_dir / "archer-s-armor-arrow-bonus-holdout.json").read_bytes()
    require(BASE.sha256(holdout_data) == HOLDOUT, "Archer holdout digest")
    fixture = json.loads(holdout_data)
    require((fixture["armorId"], fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"])
            == (ARMOR, BASE.VERSION, BASE.BUILD, BASE.PLATFORM, BASE.CONTEXT), "Archer holdout scope")
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const
    require(unicorn.__version__ == "2.1.4", "pinned Unicorn version")
    oracle = ArcherOracle(image, bonus, unicorn, x86_const)
    outputs = [
        {"id": row["id"], "claim": row["claim"], "terminal": BASE.TERMINAL,
         "bits": f"{oracle.evaluate(row['input']['afterBaseBeforeBonus']):08x}"}
        for row in fixture["nativeCases"]
    ]
    (options.output_dir / "archer-arrow-bonus-source-read.json").write_text(json.dumps(source, indent=2) + "\n")
    result = {
        "schemaVersion": 1, "armorId": ARMOR, "gameVersion": BASE.VERSION, "build": BASE.BUILD,
        "platform": BASE.PLATFORM, "context": BASE.CONTEXT, "holdoutSha256": HOLDOUT, "holdoutFrozenAt": FROZEN_AT,
        "oracleSha256": BASE.sha256(Path(__file__).read_bytes()), "startedAt": started_at,
        "verifiedAt": BASE.utc_now(), "verifier": "Codex boots_native_oracle",
        "sourceSha256": {
            "releaseIndex": source["releaseIndexSha256"], "manifest": source["manifestSha256"],
            "originalExecutable": source["originalExecutableSha256"], "recoveredImage": source["recoveredImageSha256"],
            "originalPak": source["originalPak"], "officialArrowRegistryRecord": source["officialArrowRegistryRecord"]["recordSha256"],
            "cookedPackages": {path: entry["sha256"] for path, entry in source["cookedPackages"].items()},
        },
        "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
        "method": "Authenticated Native parent-property extract and child append, then Native ordinary Arrow bonus on the inherited ID 8 branch",
        "inheritance": oracle.inheritance,
        "outputs": outputs,
    }
    (options.output_dir / "archer-s-armor-arrow-bonus-oracle-result.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({"cases": len(outputs), "inheritance": oracle.inheritance}))


if __name__ == "__main__":
    main()
