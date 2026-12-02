"""Read individually authenticated Cooked sources for ordinary Soul Knife primary Lunge."""

from hashlib import file_digest, sha1
import json
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile
import zlib

HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
SHARED = runpy.run_path(str(NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"))
require, digest, pin = (SHARED[key] for key in ("require", "digest", "repository_pin"))
ROOT, VERSION, BUILD, PLATFORM = (SHARED[key] for key in ("ROOT", "VERSION", "BUILD", "PLATFORM"))
RAW = ROOT / "research/raw/game-data-raw-structural-inventory/shards/part-019.json.gz"
WEAPONS = {
    "soul-knife": ("SoulKnife", "Player_Master_SpiritSwordStab1", 61, (76130304, 76133922, 76138496, 76143098, 76146688, 76151826)),
    "eternal-knife": ("SoulKnife_Unique2", "Player_Master_SpiritKnifeUnique2Stab1", 53, (77443072, 77446855, 77453312, 77457137, 77459456, 77464501)),
    "truthseeker": ("SoulKnife_Unique1", "Player_Master_SpiritKnifeUnique1Stab1", 46, (76787712, 76791367, 76795904, 76800797, 76804096, 76809121)),
}
PAKS = {
    0: "2b7d2687f57f79eff9a3dc6620e9060d695b6d3d1585247e989fdfae8dc7227a",
    4: SHARED["PAK_DIGEST"],
    5: "1a6ce545804cce926253dea96966cfe6a3d4cfd293cfdc093936ff7a980787d3",
}
EXT = (".uasset", ".uexp")
LOCALIZATION = "Dungeons/Content/Localization/Game/en/Game.locres"
COMMITTED = "Dungeons/Content/Components/Enchantments/Committed/BP_Committed"
SIPHON = "Dungeons/Content/Components/Enchantments/SoulSiphon/BP_SoulSiphon"


def family_paths(item_id, animation):
    root = "Dungeons/Content/Actors/Equipment/MeleeWeapons/" + item_id + "/"
    return root + "Animations/" + animation, root + "BP_" + item_id, root + "BP_" + item_id + "Instance"


def localization(data):
    require(digest(data) == "ad2c5866665bc87a6267b234a9cc5c373c5f4376f230abfe3638826134d7b5f6", "localization original")
    require(data[:17].hex() == "0e147475674a03fc4a15909dc3377f1b02", "localization file identity and version")
    offset, key_count, namespaces = struct.unpack_from("<qII", data, 17)

    def string_at(cursor):
        length, = struct.unpack_from("<i", data, cursor)
        end = cursor + 4 + abs(length) * (2 if length < 0 else 1)
        string = data[cursor + 4:end].decode("utf-16le" if length < 0 else "utf-8")
        require(string.endswith("\0"), "localization string terminator")
        return string[:-1], end

    cursor = 33
    keys = {}
    walked = 0
    for _ in range(namespaces):
        namespace, cursor = string_at(cursor + 4)
        count, = struct.unpack_from("<I", data, cursor)
        cursor += 4
        for _ in range(count):
            start = cursor
            key, cursor = string_at(cursor + 4)
            _, index = struct.unpack_from("<Ii", data, cursor)
            cursor += 8
            if namespace == "ItemType" and key in ("SoulKnife_Unique1", "SoulKnife_Unique2"):
                keys[key] = (index, start, cursor)
            walked += 1
    require(cursor == offset and walked == key_count, "localization key table terminal")

    count, = struct.unpack_from("<i", data, offset)
    cursor = offset + 4
    strings = []
    for _ in range(count):
        start = cursor
        value, end = string_at(cursor)
        cursor = end + 4
        strings.append((value, start, cursor))
    require(cursor == len(data), "localization string table terminal")
    results = {}
    for item, start, end, expected, string_range in (
        ("SoulKnife_Unique1", 143394, 143428, "Truthseeker", [346539, 346559]),
        ("SoulKnife_Unique2", 122542, 122576, "Eternal knife", [314879, 314901]),
    ):
        index, key_from, key_to = keys[item]
        require((key_from, key_to) == (start, end), "ItemType localization key record")
        name, begin, finish = strings[index]
        require(name == expected and [begin, finish] == string_range, "localization string index")
        results[item] = {"name": name, "keyRange": [start, end], "stringRange": string_range}
    return results


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require((digest(index), digest(manifest)) == (SHARED["INDEX_DIGEST"], SHARED["MANIFEST_DIGEST"]), "release documents")
    row, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(row["manifest"] == {"size": len(manifest), "sha1": sha1(manifest).hexdigest(), "url": SHARED["MANIFEST_URL"]},
            "release-to-manifest binding")
    downloads = json.loads(manifest)["files"]
    originals_root = options.local_root / "archive-1.17.0.0/extracted"
    pak_paths = {i: f"Dungeons/Content/Paks/pakchunk{i}-WindowsNoEditor.pak" for i in PAKS}
    exe = SHARED["EXECUTABLE"]

    def verify_original(path, expected):
        local = originals_root / path
        with local.open("rb") as archive:
            sha_1 = file_digest(archive, "sha1").hexdigest()
            archive.seek(0)
            sha_256 = file_digest(archive, "sha256").hexdigest()
        official = downloads[path]["downloads"]["raw"]
        require((local.stat().st_size, sha_1, sha_256) == (official["size"], official["sha1"], expected),
                "publisher original " + path)
        return {"locator": path, "sha256": expected, "authentication": "Official manifest raw size and SHA-1 and pinned SHA-256 verified."}

    originals = {
        "releaseIndex": {"locator": SHARED["INDEX_URL"], "sha256": digest(index), "authentication": "Pinned official HTTPS release index."},
        "manifest": {"locator": SHARED["MANIFEST_URL"], "sha256": digest(manifest), "authentication": "Release index pins this build's manifest size and SHA-1."},
        "originalExecutable": verify_original(exe, SHARED["EXE_DIGEST"]),
        **{p: verify_original(p, PAKS[i]) for i, p in pak_paths.items()},
    }
    recovery = options.local_root / "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a"
    receipt = json.loads((recovery / "continuous-run.json").read_bytes())
    image = (recovery / "mapped-image.bin").read_bytes()
    require(receipt["binarySha256"] == SHARED["EXE_DIGEST"] and digest(image) == receipt["mappedImageSha256"] ==
            SHARED["IMAGE_DIGEST"], "mapped image provenance")
    derived = {"recoveredImage": {"locator": "Mapped image 12688467:HEAD:cc0cfb975", "sha256": digest(image),
                "parents": ["originalExecutable"], "method": "Retained Native reconstruction receipt pins both original and mapped image."}}
    for filename, key in zip(SHARED["SDK_NAMES"], SHARED["SDK_IDS"], strict=True):
        record, = (row for row in json.loads(SHARED["SDK_SOURCE"].read_bytes()) if Path(row["entry"]).name == filename)
        data = (options.sdk_root / filename).read_bytes()
        require((len(data), digest(data), zlib.crc32(data)) == (record["size"], record["sha256"], int(record["zipCrc32"], 16)),
                "SDK ZIP member")
        originals[key] = {"locator": f'{record["url"]}#{record["entry"]}', "sha256": digest(data),
                          "authentication": "Bounded official NuGet HTTPS ZIP member response re-read; size, ZIP CRC32 and SHA-256 verified."}

    index_data = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_data) == SHARED["PAK_INDEX_DIGEST"], "verified PAK index digest")
    indexes = {row["pak"]: row for row in json.loads(index_data)}
    family = {}
    targets = {0: {LOCALIZATION: 1042886656}, 4: {}, 5: {COMMITTED + EXT[0]: 3870720, COMMITTED + EXT[1]: 3871818,
                                                       SIPHON + EXT[0]: 18477056, SIPHON + EXT[1]: 18478252}}
    for key, (item, animation, _, offsets) in WEAPONS.items():
        family[key] = family_paths(item, animation)
        files = [path + ext for path in family[key] for ext in EXT]
        targets[4].update(zip(files, offsets, strict=True))
    cooked, member_rows = {}, {}
    for chunk, members in targets.items():
        pak_path = pak_paths[chunk]
        parsed = indexes[Path(pak_path).name]
        entries = {parsed["mount"].removeprefix("../../../") + item["name"]: item for item in parsed["entries"]}
        require(parsed["version"] == 8 and parsed["indexSha1Verified"], "verified PAK index")
        with (originals_root / pak_path).open("rb") as archive:
            for name, expected_offset in members.items():
                entry = entries[name]
                require(entry["offset"] == expected_offset and entry["method"] == 0 and entry["headerSize"] == 50, "bounded member header")
                data = SHARED["stored_payload"](archive, entry, parsed["methods"])
                cooked[name] = data
                member_rows[name] = {"pak": pak_path, "offset": expected_offset, "bytes": len(data), "sha256": digest(data),
                                     "storedSha1": entry["sha1"]}
                derived[name] = {"locator": f"{name} from {pak_path} @ {expected_offset}", "sha256": digest(data),
                                 "parents": [pak_path], "method": "Individual stored member header, size and stored SHA-1 verified."}
    raw = json.loads(zlib.decompress(RAW.read_bytes(), wbits=31))
    for key, (_, _, ordinal, _) in WEAPONS.items():
        item = raw["packages"][ordinal]
        require(item["path"] == family[key][2] and all(digest(cooked[row["path"]]) == row["sha256"] for row in item["sourceFiles"]),
                "individual instance matches committed Raw package")
    cdo_specs = [paths[2] for paths in family.values()] + [SIPHON, COMMITTED]
    reader = HERE / "melee-primary-lunge-cdo.mjs"
    with tempfile.TemporaryDirectory() as tmp:
        for path in cdo_specs:
            for ext in EXT:
                out = Path(tmp) / (path + ext)
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(cooked[path + ext])
        completed = subprocess.run(["node", "--experimental-strip-types", str(reader), tmp, *cdo_specs],
                                   check=True, capture_output=True, text=True)
    values = json.loads(completed.stdout)
    resolved = {}
    for (key, (item, animation, ordinal, _)), info in zip(WEAPONS.items(), values[:3], strict=True):
        require(info["itemId"] == item and info["animation"] == animation and info["gearActor"] == f"BP_{item}_C" and
                info["parent"] == ("MeleeWeaponGearItemInstance" if key == "soul-knife" else "BP_SoulKnifeInstance_C") and
                info["damage"]["bits"] == "430c0000" and info["splash"]["bits"] == "3f800000", "own Lunge CDO")
        resolved[key] = {**info, "rawPackage": f"part-019#/packages/{ordinal}", "sources": [p + e for p in family[key] for e in EXT]}
    chance = int(values[3]["chance"]["bits"], 16)
    require(chance == 0x3e4ccccd, "Cooked Soul Siphon trigger chance")
    source_read = {"sourceVersion": VERSION, "build": BUILD, "pakIndexSha256": digest(index_data), "members": member_rows,
                   "localization": localization(cooked[LOCALIZATION]), "resolved": resolved, "soulSiphon": values[3], "committed": values[4]}
    read_file = HERE / "melee-primary-lunge-source-read.json"
    dossier_file = HERE / "authenticated-build.json"
    if options.write_authentication:
        read_file.write_text(json.dumps(source_read, indent=2) + "\n")
    else:
        require(json.loads(read_file.read_bytes()) == source_read, "source receipt")
    pinned = [RAW, reader, Path(__file__).resolve(), read_file, SHARED["SDK_SOURCE"],
              NATIVE / "ranged-final-20261101/fetch_crt.py", NATIVE / "ranged-final-20261101/verification.json",
              NATIVE / "ranged-final-20261101/pe_math.py",
              NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py",
              NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"]
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "originals": originals,
               "derived": derived, "records": [pin(path) for path in pinned]}
    if options.write_authentication:
        dossier_file.write_text(json.dumps(dossier, indent=2) + "\n")
    else:
        require(json.loads(dossier_file.read_bytes()) == dossier, "authenticated build dossier")
    return image, source_read, {key: item["sha256"] for key, item in {**originals, **derived}.items()}
