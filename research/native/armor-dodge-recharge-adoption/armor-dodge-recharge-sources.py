"""Authenticate the scoped Dodge Cooldown armor CDOs, Registry record, and Windows image."""

from hashlib import file_digest, sha1, sha256
import json
from pathlib import Path
import runpy
import struct
import subprocess


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ARROW = runpy.run_path(str(HERE.parent / "armor-arrow-pickup-adoption/armor-arrow-bonus-oracle.py"))
VERSION, BUILD, PLATFORM = (ARROW[key] for key in ("VERSION", "BUILD", "PLATFORM"))
EXECUTABLE, REGISTRY = (ARROW[key] for key in ("EXE", "REGISTRY"))
INDEX_URL = "https://piston-meta.mojang.com/v1/products/dungeons/f4c685912beb55eb2d5c9e0713fe1195164bba27/windows-x64.json"
ID19_PACKAGE = "/Game/Components/ArmorProperties/DodgeCooldownIncrease/BP_DodgeCooldownIncrease"
BASE_PATH = "Dungeons/Content/Actors/Equipment/Armor/"
RECORD_NAME = "officialDodgeCooldownRegistryRecord"
EFF_PATH = "Dungeons/Content/Components/ArmorProperties/DodgeCooldownIncrease/BP_DodgeCooldownIncrease"
SOURCE_READER = "armor-dodge-recharge-cdo.mjs"
ARMOR = {
    "plate-armor": ("FullPlateArmor", "ArmorGearItemInstance", 4, 28860416, 28863807),
    "reinforced-mail": ("ReinforcedMail", "ArmorGearItemInstance", 4, 37453824, 37457211),
    "full-metal-armor": ("FullPlateArmor_Unique1", "BP_FullPlateArmorInstance_C", 4, 29575168, 29578816),
    "cauldron-armor": ("FullPlateArmor_Spooky2", "BP_FullPlateArmor_Unique1Instance_C", 0, 81356800, 81360434),
    "stalwart-armor": ("ReinforcedMail_Unique1", "BP_ReinforcedMailInstance_C", 4, 38160384, 38164363),
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(content):
    return sha256(content).hexdigest()


def pin(path):
    return {"path": path.relative_to(ROOT).as_posix(), "sha256": digest(path.read_bytes())}


def registry_record(raw):
    require(raw[:16].hex() == "e79e7f713a49b0e93291b3880781381b", "Registry GUID")
    version, name_boundary = struct.unpack_from("<IQ", raw, 16)
    require(version == 6 and 28 < name_boundary < len(raw), "Registry header")
    cursor = name_boundary

    def number():
        nonlocal cursor
        value, = struct.unpack_from("<i", raw, cursor)
        cursor += 4
        return value

    def string():
        nonlocal cursor
        count = number()
        length = abs(count) * (2 if count < 0 else 1)
        require(cursor + length <= len(raw), "Registry string")
        data = raw[cursor:cursor + length]
        cursor += length
        value = data.decode("utf-16le" if count < 0 else "utf-8")
        require(not count or value.endswith("\0"), "Registry terminator")
        return value[:-1] if count else value

    names = []
    for _ in range(number()):
        names.append(string())
        cursor += 4
    require(cursor == len(raw), "Registry name table terminal")

    def name():
        key, suffix = number(), number()
        require(0 <= key < len(names) and suffix >= 0, "Registry name reference")
        return names[key] + (f"_{suffix - 1}" if suffix else "")

    cursor = 28
    matches = []
    for _ in range(number()):
        start = cursor
        fields = [name() for _ in range(5)]
        tag_count = number()
        tags = {name(): string() for _ in range(tag_count)}
        require(len(tags) == tag_count, "duplicate Registry tag")
        chunks, flags = [number() for _ in range(number())], number()
        if fields[-1] == "BP_DodgeCooldownIncrease":
            matches.append(({"fields": fields, "tags": tags, "chunks": chunks, "flags": flags}, [start, cursor], digest(raw[start:cursor])))
    require(number() == number() == 0 and cursor == name_boundary, "Registry asset table terminal")
    require(len(matches) == 1, "exactly one DodgeCooldown record")
    result, range_, hash_ = matches[0]
    require( result["fields"][0] == ID19_PACKAGE + ".BP_DodgeCooldownIncrease" and
            result["fields"][2:4] == ["Blueprint", ID19_PACKAGE], "exact Registry object and package")
    require(result["tags"]["GeneratedClass"] == f"BlueprintGeneratedClass'{ID19_PACKAGE}.BP_DodgeCooldownIncrease_C'"
            and result["tags"]["ParentClass"] == result["tags"]["NativeParentClass"] ==
            "Class'/Script/Dungeons.DodgeCooldownIncrease'", "Registry class binding")
    return result, range_, hash_


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(digest(index) == ARROW["RELEASE_INDEX"] and digest(manifest) == ARROW["MANIFEST"], "release document digests")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"size": len(manifest), "sha1": sha1(manifest).hexdigest(),
                                     "url": ARROW["MANIFEST_URL"]}, "official build to manifest binding")
    originals_root = options.local_root / "archive-1.17.0.0/extracted"
    historical = options.local_root / "QuickBMS 1.17.0.0"
    manifest_files = json.loads(manifest)["files"]
    paths = {name: f"Dungeons/Content/Paks/pakchunk{name}-WindowsNoEditor.pak" for name in (0, 4, 5)}

    def official(path):
        source = originals_root / path
        with source.open("rb") as stream:
            actual_sha1 = file_digest(stream, "sha1").hexdigest()
            stream.seek(0)
            actual_sha256 = file_digest(stream, "sha256").hexdigest()
        published = manifest_files[path]["downloads"]["raw"]
        require((source.stat().st_size, actual_sha1) == (published["size"], published["sha1"]),
                f"official manifest mismatch: {path}")
        return {"locator": path, "sha256": actual_sha256,
                "authentication": "Whole-file length and SHA-1 match the official release manifest. Independent SHA-256 recorded."}

    exe = official(EXECUTABLE)
    require(exe["sha256"] == ARROW["EXE_DIGEST"], "Shipping executable identity")
    recovery = options.local_root / ARROW["RECOVERY_DIR"]
    image = (recovery / "mapped-image.bin").read_bytes()
    receipt = (recovery / "continuous-run.json").read_bytes()
    recovered = json.loads(receipt)
    require(digest(receipt) == ARROW["RECONSTRUCTION"] and digest(image) == ARROW["IMAGE"] ==
            recovered["mappedImageSha256"] and recovered["binarySha256"] == exe["sha256"], "mapped image correspondence")
    originals = {
        "releaseIndex": {"locator": INDEX_URL, "sha256": digest(index), "authentication": "Official Mojang HTTPS index for the pinned Windows release."},
        "manifest": {"locator": ARROW["MANIFEST_URL"], "sha256": digest(manifest), "authentication": "Size and SHA-1 verified against the matching official release index row."},
        "originalExecutable": exe,
        **{path: official(path) for path in paths.values()},
    }
    derived = {"recoveredImage": {"locator": "Mapped image 12688467:HEAD:cc0cfb975", "sha256": digest(image),
                "parents": ["originalExecutable"], "method": "Re-read the private reconstruction receipt and mapped image and checked their EXE and image hashes."}}
    index_bytes = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_bytes) == ARROW["PAK_INDEX_DIGEST"], "pinned verified PAK index")
    pak_entries = {}
    for pak in json.loads(index_bytes):
        pak_path = "Dungeons/Content/Paks/" + pak["pak"]
        if pak_path in paths.values():
            require(pak["indexSha1Verified"] and pak["version"] == 8, f"verified PAK index version: {pak_path}")
            pak_entries[pak_path] = {pak["mount"].removeprefix("../../../") + row["name"]: row for row in pak["entries"]}

    cdo_specs = []
    scoped = {0: [(REGISTRY, 5138432)], 4: [], 5: []}
    for name, parent, chunk, offset_u, offset_x in ARMOR.values():
        stem = f"{BASE_PATH}{name}/BP_{name}Instance"
        scoped[chunk] += [(stem + ".uasset", offset_u), (stem + ".uexp", offset_x)]
        cdo_specs.append((stem, parent, name))
    scoped[5] += [(EFF_PATH + ".uasset", 176128), (EFF_PATH + ".uexp", 177419)]
    cdo_specs.append((EFF_PATH, "DodgeCooldownIncrease", ""))

    readback = {}
    for chunk, members in scoped.items():
        pak_path = paths[chunk]
        with (originals_root / pak_path).open("rb") as pak:
            for name, offset in members:
                entry = pak_entries[pak_path][name]
                require(entry["offset"] == offset and entry["headerSize"] == 50, f"exact member interval: {name}")
                pak.seek(offset)
                _, stored, size, method, payload_sha1, flags, blocks = struct.unpack("<QQQB20sBI", pak.read(50))
                payload = pak.read(size)
                require(stored == size == len(payload) == entry["size"] and (method, flags, blocks) == (0, 0, 0)
                        and sha1(payload).digest() == payload_sha1 and payload_sha1.hex() == entry["sha1"],
                        f"stored file and SHA-1 confirmation: {name}")
                prior = (historical / name).read_bytes()
                payload_sha = digest(payload)
                if name == REGISTRY:
                    require(payload_sha == ARROW["OFFICIAL_REGISTRY"] and digest(prior) == ARROW["OLD_REGISTRY"] and payload != prior,
                            "official and historical Registry provenance")
                    record, range_, record_sha = registry_record(payload)
                    previous, previous_range, _ = registry_record(prior)
                    require(record == previous, "semantic equality of only the selected historical record")
                    readback[RECORD_NAME] = {"pak": pak_path, "offset": offset, "officialRange": range_, "historicalRange": previous_range,
                                             "officialRegistrySha256": payload_sha, "historicalRegistrySha256": digest(prior),
                                             "sha256": record_sha, "asset": record["fields"][0],
                                             "generatedClass": record["tags"]["GeneratedClass"], "nativeParent": record["tags"]["NativeParentClass"]}
                    derived[RECORD_NAME] = {"locator": f"{ID19_PACKAGE} from the official Registry member, bytes {range_[0]}..{range_[1]}",
                                             "sha256": record_sha, "parents": [pak_path],
                                             "method": "Read the exact official record, compare all parsed fields to the selected historical record, and hash only its official record range."}
                else:
                    require(payload == prior, f"Cooked readback matches strict parser input: {name}")
                    readback[name] = {"pak": pak_path, "offset": offset, "size": size, "sha256": payload_sha}
                    derived[name] = {"locator": f"{name} from {pak_path}, stored offset {offset}", "sha256": payload_sha,
                                     "parents": [pak_path], "method": "Individual authenticated PAK member payload; exact stored SHA-1 and expanded SHA-256."}

    parser = HERE / SOURCE_READER
    args = ["node", str(parser), str(historical)]
    for stem, parent, identity in cdo_specs:
        args.append("|".join((stem, parent, identity, readback[stem + ".uasset"]["sha256"], readback[stem + ".uexp"]["sha256"])))
    cdo_read = json.loads(subprocess.run(args, capture_output=True, check=True, text=True).stdout)
    proof = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "pakIndexSha256": ARROW["PAK_INDEX_DIGEST"],
             "reconstructionReceiptSha256": digest(receipt), "reads": readback, "cdo": cdo_read}
    proof_file = HERE / "armor-dodge-recharge-source-read.json"
    build_file = HERE / "authenticated-build.json"
    if options.write_authentication:
        proof_file.write_text(json.dumps(proof, indent=2) + "\n")
    else:
        require(json.loads(proof_file.read_bytes()) == proof, "source read receipt drift")
    records = [Path(__file__).resolve(), parser, proof_file, HERE.parent / "armor-arrow-pickup-adoption/armor-arrow-bonus-oracle.py",
               ROOT / "src/research/ue4/packageReader.ts", ROOT / "src/research/ue4/objectResolver.ts"]
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
               "originals": originals, "derived": derived, "records": [pin(path) for path in records]}
    if options.write_authentication:
        build_file.write_text(json.dumps(dossier, indent=2) + "\n")
    else:
        require(json.loads(build_file.read_bytes()) == dossier, "authenticated build dossier drift")
    return image, {key: record["sha256"] for key, record in {**originals, **derived}.items()}
