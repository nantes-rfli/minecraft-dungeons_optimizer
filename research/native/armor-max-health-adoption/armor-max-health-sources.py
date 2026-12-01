"""Authenticate individual Armor and Player Cooked inputs and the pinned x64 code."""

from hashlib import file_digest, sha1
import json
from pathlib import Path
import runpy
import subprocess
import sys
import zlib


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
ROOT = HERE.parents[2]
RANGED = runpy.run_path(str(NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"))
ARROW = runpy.run_path(str(NATIVE / "armor-arrow-pickup-adoption/armor-arrow-bonus-oracle.py"))
VERSION, BUILD, PLATFORM = (RANGED[k] for k in ("VERSION", "BUILD", "PLATFORM"))
require, digest, pin = (RANGED[k] for k in ("require", "digest", "repository_pin"))
ARMOR = {
    "mercenary-armor": ("MercenaryArmor", None, 4, 32628736, 32632166),
    "hunter-s-armor": ("ArchersStrappings", None, 4, 19150848, 19154047),
    "guard-s-armor": ("CowardsArmor", None, 4, 24672256, 24675571),
    "archer-s-armor": ("ArchersStrappings_Unique1", "hunter-s-armor", 4, 19789824, 19793453),
    "plate-armor": ("FullPlateArmor", None, 4, 28860416, 28863807),
    "reinforced-mail": ("ReinforcedMail", None, 4, 37453824, 37457211),
    "full-metal-armor": ("FullPlateArmor_Unique1", "plate-armor", 4, 29575168, 29578816),
    "cauldron-armor": ("FullPlateArmor_Spooky2", "full-metal-armor", 0, 81356800, 81360434),
    "stalwart-armor": ("ReinforcedMail_Unique1", "reinforced-mail", 4, 38160384, 38164363),
}
PLAYER = "Dungeons/Content/Actors/Characters/Player/BP_PlayerCharacter"
NATIVE_PARENT = "/Script/Dungeons.ArmorGearItemInstance"


def package_for(armor):
    item = ARMOR[armor][0]
    return f"Dungeons/Content/Actors/Equipment/Armor/{item}/BP_{item}Instance"


def package_parent(armor):
    parent = ARMOR[armor][1]
    if parent is None:
        return NATIVE_PARENT
    stem = package_for(parent)
    return stem.replace("Dungeons/Content", "/Game", 1) + "." + stem.split("/")[-1] + "_C"


def read_json(path):
    return json.loads(path.read_bytes())


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(digest(index) == RANGED["INDEX_DIGEST"] and digest(manifest) == RANGED["MANIFEST_DIGEST"],
            "pinned publisher release index and manifest")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"size": len(manifest), "sha1": sha1(manifest).hexdigest(),
                                     "url": RANGED["MANIFEST_URL"]}, "publisher manifest binding")
    payloads = options.local_root / "archive-1.17.0.0/extracted"
    historical = options.local_root / "QuickBMS 1.17.0.0"
    manifest_files = json.loads(manifest)["files"]
    apk = {chunk: f"Dungeons/Content/Paks/pakchunk{chunk}-WindowsNoEditor.pak" for chunk in (0, 4)}

    def original(name):
        source = payloads / name
        with source.open("rb") as stream:
            correct = file_digest(stream, "sha1").hexdigest()
            stream.seek(0)
            current = file_digest(stream, "sha256").hexdigest()
        published = manifest_files[name]["downloads"]["raw"]
        require((source.stat().st_size, correct) == (published["size"], published["sha1"]), f"publisher original {name}")
        return {"locator": name, "sha256": current,
                "authentication": "Original length and SHA-1 matched the official release manifest. SHA-256 independently computed."}

    exe = original(RANGED["EXECUTABLE"])
    require(exe["sha256"] == RANGED["EXE_DIGEST"], "Shipping executable identity")
    recovery = options.local_root / ARROW["RECOVERY_DIR"]
    image = (recovery / "mapped-image.bin").read_bytes()
    receipt = (recovery / "continuous-run.json").read_bytes()
    recovered = json.loads(receipt)
    require(digest(receipt) == ARROW["RECONSTRUCTION"] and digest(image) == recovered["mappedImageSha256"] ==
            RANGED["IMAGE_DIGEST"] and recovered["binarySha256"] == exe["sha256"], "mapped image provenance")
    originals = {
        "releaseIndex": {"locator": RANGED["INDEX_URL"], "sha256": digest(index), "authentication": "Pinned official Mojang Windows release index."},
        "manifest": {"locator": RANGED["MANIFEST_URL"], "sha256": digest(manifest), "authentication": "Length and SHA-1 matched the exact build row in the publisher release index."},
        "originalExecutable": exe,
        **{filename: original(filename) for filename in apk.values()},
    }
    for identifier, sdk_name in zip(RANGED["SDK_IDS"], RANGED["SDK_NAMES"], strict=True):
        row, = (record for record in read_json(RANGED["SDK_SOURCE"]) if Path(record["entry"]).name == sdk_name)
        item = (options.sdk_root / sdk_name).read_bytes()
        require((len(item), digest(item), zlib.crc32(item)) == (row["size"], row["sha256"], int(row["zipCrc32"], 16)),
                "reference SDK member bytes and CRC")
        originals[identifier] = {
            "locator": row["url"] + "#" + row["entry"], "sha256": row["sha256"],
            "authentication": "Re-read the pinned Microsoft NuGet SDK member and verified length, SHA-256 and CRC32 against the repository's independently authenticated SDK readback.",
        }
    derived = {"recoveredImage": {"locator": "Mapped image 12688467:HEAD:cc0cfb975", "sha256": digest(image),
                "parents": ["originalExecutable"], "method": "Rechecked the pinned continuous-run receipt and EXE/image SHA-256 correspondence."}}
    index_bytes = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_bytes) == RANGED["PAK_INDEX_DIGEST"], "independently verified PAK index")
    pak_entries, methods = {}, {}
    for pak in json.loads(index_bytes):
        name = "Dungeons/Content/Paks/" + pak["pak"]
        if name in apk.values():
            require(pak["indexSha1Verified"] and pak["version"] == 8, "known PAK index layout")
            pak_entries[name] = {pak["mount"].removeprefix("../../../") + row["name"]: row for row in pak["entries"]}
            methods[name] = pak["methods"]
    reads = {}
    specs = [(package_for(armor), *record[2:]) for armor, record in ARMOR.items()]
    for stem, chunk, asset_at, exp_at in [*specs, (PLAYER, 4, 13733888, 13869598)]:
        path = apk[chunk]
        with (payloads / path).open("rb") as archive:
            for extension, offset in ((".uasset", asset_at), (".uexp", exp_at)):
                member = stem + extension
                entry = pak_entries[path][member]
                require(entry["offset"] == offset, f"exact verified member offset: {member}")
                data = RANGED["stored_payload"](archive, entry, methods[path])
                require(data == (historical / member).read_bytes(), f"individual PAK readback disagrees with parser input: {member}")
                reads[member] = {"pak": path, "offset": offset, "size": len(data), "sha256": digest(data)}
                derived[member] = {"locator": f"{member} from {path}, stored offset {offset}", "sha256": digest(data),
                                   "parents": [path], "method": "Read the exact verified index/header entry from the authenticated PAK. Stored SHA-1 and expanded SHA-256 independently matched."}
    parser = HERE / "armor-max-health-cdo.mjs"
    args = ["node", str(parser), str(historical)]
    for armor, (item, _, *_remaining) in ARMOR.items():
        stem = package_for(armor)
        args.append("|".join((stem, package_parent(armor), armor, item,
                              reads[stem + ".uasset"]["sha256"], reads[stem + ".uexp"]["sha256"])))
    armor_cdos = json.loads(subprocess.run(args, capture_output=True, check=True, text=True).stdout)
    # Re-run the original Player Raw range and typed Native assertions against the exact individually checked copies.
    sys.path.insert(0, str(NATIVE / "scripts"))
    import check_armor_hp_final_path as legacy_final
    import check_armor_hp_connection as legacy_connection

    historical_final = read_json(NATIVE / "armor-hp-final-path.json")
    historical_armor = legacy_connection.raw_snapshot(ROOT)
    for old in [*historical_final["playerRaw"]["sourceFiles"], *historical_armor["sourceFiles"]]:
        require(reads[old["path"]]["sha256"] == old["sha256"], "independent Raw and publisher Cooked source correspondence")
    player = legacy_final.public_check(historical_final)
    require(legacy_final.private_check(options.local_root, historical_final, player) == image, "Native static health proof drift")
    proof = {"schemaVersion": 1, "version": VERSION, "build": BUILD, "reads": reads, "armorCdos": armor_cdos,
             "player": historical_final["playerRaw"], "mercenaryFormalIdentity": historical_armor["identityRef"],
             "pakIndexSha256": digest(index_bytes), "reconstructionReceiptSha256": digest(receipt)}
    proof_path = HERE / "armor-max-health-source-read.json"
    build_path = HERE / "authenticated-build.json"
    if options.write_authentication:
        proof_path.write_text(json.dumps(proof, indent=2) + "\n")
    else:
        require(read_json(proof_path) == proof, "source receipt drift")
    files = [Path(__file__).resolve(), parser, proof_path, ROOT / "src/research/ue4/packageReader.ts", ROOT / "src/research/ue4/objectResolver.ts",
             NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py",
             NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py",
             NATIVE / "armor-arrow-pickup-adoption/armor-arrow-bonus-oracle.py",
             NATIVE / "ranged-custom-magnitude-adoption/authenticated-build.json", RANGED["SDK_SOURCE"],
             NATIVE / "ranged-final-20261101/verification.json", NATIVE / "armor-hp-final-path.json", NATIVE / "armor-hp-connection.json",
             NATIVE / "ranged-final-20261101/pe_math.py",
             NATIVE / "scripts/check_armor_hp_final_path.py", NATIVE / "scripts/check_armor_hp_connection.py",
             ROOT / "research/domain/formal/identity-evidence-v1.json"]
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
               "originals": originals, "derived": derived, "records": [pin(file) for file in files]}
    if options.write_authentication:
        build_path.write_text(json.dumps(dossier, indent=2) + "\n")
    else:
        require(read_json(build_path) == dossier, "authenticated build dossier drift")
    return image, {key: row["sha256"] for key, row in {**originals, **derived}.items()}, armor_cdos
