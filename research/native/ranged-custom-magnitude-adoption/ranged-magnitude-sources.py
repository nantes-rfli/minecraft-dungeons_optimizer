"""Authenticate the files and read the individual Cooked values for the Ranged oracle."""

from hashlib import file_digest, sha1, sha256
import json
from pathlib import Path
import struct
import zlib


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
ROOT = NATIVE.parents[1]
VERSION = "1.17.0.0"
BUILD = "12688467_cert_bugfixpatch1_2022-11-23"
PLATFORM = "windows-x64"
MANIFEST_URL = "https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json"
INDEX_URL = "https://piston-meta.mojang.com/v1/products/dungeons/f4c685912beb55eb2d5c9e0713fe1195164bba27/windows-x64.json"
EXECUTABLE = "Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
PAK = "Dungeons/Content/Paks/pakchunk4-WindowsNoEditor.pak"
INDEX_DIGEST = "7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST_DIGEST = "06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
EXE_DIGEST = "eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
PAK_DIGEST = "2d83bbdc8d0408d035fcd9b63ed207f21be0067c262dd9c396da67c0d12cca72"
IMAGE_DIGEST = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
PAK_INDEX_DIGEST = "79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224"
SDK_NAMES = ("ucrtbase.dll", "api-ms-win-crt-math-l1-1-0.dll")
SDK_IDS = ("referenceUcrt", "referenceCrtForwarder")
SDK_SOURCE = NATIVE / "ranged-final-20261101" / "crt-download.json"
RANGED = "Dungeons/Content/Actors/Equipment/RangedWeapons/"
WEAPONS = {
    "bow": ("Bow/BP_BowInstance", "Bow/BP_BowArrow", ("uncharged", "charged")),
    "shortbow": ("Shortbow/BP_ShortbowInstance", "Shortbow/BP_ShortBow_Arrow", ("uncharged", "charged")),
    "longbow": ("LongBow/BP_LongbowInstance", "LongBow/BP_LongBowArrow", ("uncharged", "charged")),
    "power-bow": ("PowerBow/BP_PowerBowInstance", "PowerBow/BP_PlayerPowerBowArrow", ("uncharged", "charged")),
    "heavy-crossbow": ("HeavyCrossbow/BP_HeavyCrossbowInstance", "HeavyCrossbow/BP_HeavyCrossbow_Arrow", ("single",)),
}


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def digest(data):
    return sha256(data).hexdigest()


def read_json(path):
    return json.loads(path.read_bytes())


def repository_pin(path):
    return {"path": path.relative_to(ROOT).as_posix(), "sha256": digest(path.read_bytes())}


def stored_payload(source, entry, methods):
    offset = entry["offset"]
    source.seek(offset)
    _, stored, size, method, payload_digest = struct.unpack("<QQQB20s", source.read(45))
    require((stored, size, method, payload_digest.hex()) ==
            (entry["compressed"], entry["size"], entry["method"], entry["sha1"]), "PAK local header")
    blocks = []
    if method:
        count, = struct.unpack("<I", source.read(4))
        require(count == len(entry["blocks"]), "PAK block count")
        blocks = [list(struct.unpack("<QQ", source.read(16))) for _ in range(count)]
    flags, block_size = struct.unpack("<BI", source.read(5))
    require((flags, block_size) == (entry["flags"], entry["blocksize"]) and not flags and
            blocks == entry["blocks"] and source.tell() - offset == entry["headerSize"],
            "PAK stored header and compression layout")
    if method:
        require(methods[method - 1] == "Zlib", "PAK storage compression")
        compressed = []
        expanded = []
        for start, end in blocks:
            require(entry["headerSize"] <= start < end, "PAK compression range")
            source.seek(offset + start)
            block = source.read(end - start)
            require(len(block) == end - start, "truncated PAK compressed block")
            compressed.append(block)
            expanded.append(zlib.decompress(block))
        encoded, decoded = b"".join(compressed), b"".join(expanded)
    else:
        decoded = encoded = source.read(size)
    require(len(decoded) == size and len(encoded) == stored and sha1(encoded).digest() == payload_digest,
            "PAK payload size and stored SHA-1")
    return decoded


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(digest(index) == INDEX_DIGEST and digest(manifest) == MANIFEST_DIGEST, "official release document drift")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"size": len(manifest), "sha1": sha1(manifest).hexdigest(), "url": MANIFEST_URL},
            "release-to-manifest correspondence")
    originals_root = options.local_root / "archive-1.17.0.0/extracted"
    files = json.loads(manifest)["files"]
    for name, expected in ((EXECUTABLE, EXE_DIGEST), (PAK, PAK_DIGEST)):
        path = originals_root / name
        with path.open("rb") as stream:
            sha_1 = file_digest(stream, "sha1").hexdigest()
            stream.seek(0)
            sha_256 = file_digest(stream, "sha256").hexdigest()
        official = files[name]["downloads"]["raw"]
        require((path.stat().st_size, sha_1, sha_256) == (official["size"], official["sha1"], expected),
                f"publisher original authentication: {name}")

    recovery = options.local_root / "phase6.8/native-stage2/self-file-experiments/verified-copy-20261024-a"
    image = (recovery / "mapped-image.bin").read_bytes()
    receipt_bytes = (recovery / "continuous-run.json").read_bytes()
    receipt = json.loads(receipt_bytes)
    require(digest(image) == receipt["mappedImageSha256"] == IMAGE_DIGEST and receipt["binarySha256"] == EXE_DIGEST,
            "Shipping executable to mapped image provenance")
    originals = {
        "releaseIndex": {"locator": INDEX_URL, "sha256": INDEX_DIGEST, "authentication": "Official Mojang HTTPS release index pinned in the previously authenticated Windows build."},
        "manifest": {"locator": MANIFEST_URL, "sha256": MANIFEST_DIGEST, "authentication": "Publisher release index selects exactly this build and pins manifest size and SHA-1."},
        "originalExecutable": {"locator": EXECUTABLE, "sha256": EXE_DIGEST, "authentication": "Whole raw size and SHA-1 compared with the official manifest, plus independent SHA-256."},
        PAK: {"locator": PAK, "sha256": PAK_DIGEST, "authentication": "Whole raw size and SHA-1 compared with the official manifest, plus independent SHA-256."},
    }
    derived = {"recoveredImage": {"locator": "Mapped image 12688467:HEAD:cc0cfb975", "sha256": IMAGE_DIGEST,
                 "parents": ["originalExecutable"], "method": "Mapped game image and original/recovered digest correspondence verified against the retained continuous-run record."}}
    for identifier, filename in zip(SDK_IDS, SDK_NAMES, strict=True):
        record, = (row for row in read_json(SDK_SOURCE) if Path(row["entry"]).name == filename)
        candidate = (options.sdk_root / filename).read_bytes()
        require((len(candidate), digest(candidate), zlib.crc32(candidate)) ==
                (record["size"], record["sha256"], int(record["zipCrc32"], 16)), f"SDK reference {filename}")
        originals[identifier] = {
            "locator": f'{record["url"]}#{record["entry"]}', "sha256": record["sha256"],
            "authentication": "Independent bounded HTTPS readback of the selected ZIP member from Microsoft.Windows.SDK.CPP 10.0.22621.1 on NuGet. Member CRC32, size, and SHA-256 verified. Reference SDK provider only.",
        }

    index_bytes = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_bytes) == PAK_INDEX_DIGEST, "previously verified index digest")
    pak_index, = (row for row in json.loads(index_bytes) if row["pak"] == Path(PAK).name)
    require(pak_index["indexSha1Verified"] and pak_index["version"] == 8, "prior index integrity")
    entries = {pak_index["mount"].removeprefix("../../../") + row["name"]: row for row in pak_index["entries"]}
    entries_by_lower = {name.lower(): row for name, row in entries.items()}
    raw_file = NATIVE / "ranged-20261031/raw-evidence.json"
    bp_file = NATIVE / "ranged-20261031/blueprint-review.json"
    raw_rows = read_json(raw_file)
    known_sources = {}
    for row in raw_rows + read_json(bp_file)["results"]:
        for member in row["sources"]:
            prev = known_sources.setdefault(member["path"], member["sha256"])
            require(prev == member["sha256"], "conflicting Cooked provenance")
    require(len(known_sources) == 46, "expected 46 scoped Cooked members")
    cooked, cook_receipt = {}, {}
    with (originals_root / PAK).open("rb") as archive:
        archive.seek(-189, 2)
        footer = archive.read(189)
        require(struct.unpack_from("<II", footer, 17) == (0x5A6F12E1, 8), "authentic PAK footer")
        for name, expected in sorted(known_sources.items()):
            record = entries_by_lower[name.lower()]
            data = stored_payload(archive, record, pak_index["methods"])
            require(digest(data) == expected, f"scoped Cooked payload: {name}")
            historical = (options.local_root / "QuickBMS 1.17.0.0" / name).read_bytes()
            require(data == historical, f"historical Cooked byte drift: {name}")
            cooked[name] = data
            cook_receipt[name] = {"offset": record["offset"], "bytes": record["size"], "storedSha1": record["sha1"],
                                  "sha256": expected, "compression": record["method"]}
            derived[name] = {"locator": f"{name} from {PAK} @ {record['offset']}", "sha256": expected,
                             "parents": [PAK], "method": "Read the individual unencrypted Cooked member; verified the local header, stored SHA-1, expanded size and extracted SHA-256."}
    raw_by_path = {row["path"]: row for row in raw_rows}
    for row in raw_rows:
        for leaf in row["leaves"]:
            source_range = leaf.get("range")
            if source_range and leaf["hex"]:
                data = cooked[source_range["file"]][source_range["start"]:source_range["end"]]
                require(data.hex() == leaf["hex"], f"canonical Raw value range drift: {row['path']}:{leaf['path']}")

    def select(path, field):
        return [row for row in raw_by_path[path]["leaves"] if row["path"] == field]

    def config_word(path, field):
        leaf, = select(path, field)
        loc = leaf["range"]
        return struct.unpack("<I", cooked[loc["file"]][loc["start"]:loc["end"]])[0]

    parent_weapon = RANGED + "BP_ArrowBaseRangedWeapon"
    factor_key = "AttackDefintion.ProjectileDamageFactor"
    charge_key = "AttackDefintion.ChargeDamageMultiplier"
    require(not select(parent_weapon, factor_key) and not select(parent_weapon, charge_key),
            "unexpected parent weapon override")
    params = {}
    for weapon, (weapon_rel, projectile_rel, modes) in WEAPONS.items():
        instance, projectile = RANGED + weapon_rel, RANGED + projectile_rel
        require(raw_by_path[instance]["inheritance"][0]["hops"][0]["targetPackage"] == parent_weapon,
                f"unexpected weapon inheritance: {weapon}")
        leaf, = select(instance, "AttackDefintion.ProjectileDefinition[0].Projectile")
        require(leaf["value"]["objectName"] == Path(projectile).name + "_C" and
                config_word(instance, "AttackDefintion.ProjectileDefinition[0].NumberOfProjectiles") == 1,
                f"ordinary single projectile binding: {weapon}")
        damage_source = projectile
        if weapon == "power-bow":
            require(not select(projectile, "damage"), "Power Bow projectile unexpectedly overrides damage")
            damage_source = RANGED + "Bow/BP_BowArrow"
            require(raw_by_path[projectile]["inheritance"][0]["hops"][0]["targetPackage"] == damage_source,
                    "Power Bow projectile inheritance drift")
        factor = config_word(instance, factor_key) if weapon != "bow" else struct.unpack_from("<I", image, 0xB1941E)[0]
        charge = config_word(instance, charge_key) if weapon != "heavy-crossbow" else struct.unpack_from("<I", image, 0xB19400)[0]
        require((weapon != "bow" or not select(instance, factor_key)) and
                (weapon != "heavy-crossbow" or not select(instance, charge_key)), "unexpected constructor default override")
        params[weapon] = (config_word(damage_source, "damage"), factor, charge, modes)

    source_file = HERE / "ranged-magnitude-source-read.json"
    source_read = {
        "sourceVersion": VERSION, "build": BUILD, "mappedImageReceiptSha256": digest(receipt_bytes),
        "pakIndexSha256": PAK_INDEX_DIGEST, "pakFooterIndexSha1": footer[41:61].hex(),
        "cooked": cook_receipt,
        "resolvedSourceBits": {
            weapon: {"projectileBaseDamage": f"{values[0]:08x}", "projectileDamageFactor": f"{values[1]:08x}",
                     "chargeDamageMultiplier": f"{values[2]:08x}", "modes": list(values[3])}
            for weapon, values in params.items()
        },
    }
    records = [raw_file, bp_file, SDK_SOURCE, NATIVE / "ranged-final-20261101/evidence.json",
               NATIVE / "ranged-final-20261101/pe_math.py", NATIVE / "ranged-final-20261101/fetch_crt.py",
               NATIVE / "ranged-final-20261101/verification.json", Path(__file__), source_file]
    dossier_file = HERE / "authenticated-build.json"
    if options.write_authentication:
        source_file.write_text(json.dumps(source_read, indent=2) + "\n")
    else:
        require(read_json(source_file) == source_read, "official source receipt drift")
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "originals": originals,
               "derived": derived, "records": [repository_pin(path) for path in records]}
    if options.write_authentication:
        dossier_file.write_text(json.dumps(dossier, indent=2) + "\n")
    else:
        require(read_json(dossier_file) == dossier, "authenticated build dossier drift")
    return image, params, {name: row["sha256"] for name, row in {**originals, **derived}.items()}
