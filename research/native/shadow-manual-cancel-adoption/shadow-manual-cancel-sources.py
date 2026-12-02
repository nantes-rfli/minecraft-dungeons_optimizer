#!/usr/bin/env python3
"""Read the Shadow CDO from the publisher-authenticated Windows release."""

import hashlib
import json
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
ROOT = NATIVE.parents[1]
PRIOR = runpy.run_path(str(NATIVE / "additional-artifact-cooldown-adoption/artifact-cooldown-oracle.py"))
RANGED = runpy.run_path(str(NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"))
require, digest = PRIOR["require"], PRIOR["sha256"]
VERSION, BUILD, PLATFORM = (PRIOR[key] for key in ("VERSION", "BUILD", "PLATFORM"))
PAK = "Dungeons/Content/Paks/pakchunk0-WindowsNoEditor.pak"
PACKAGE = "Dungeons/Content/Content_DLC6/Actors/Items/ShadowSplinter/BP_ShadowSplinterInstance"
COOKED = {PACKAGE + ".uasset": (186310656, "58663ce8fed1591c89bbec5969c4def5de59cc73c74fdc0a9793ba8bd1b7963d"),
          PACKAGE + ".uexp": (186314506, "a05451709c39f921aecc28380c766fbbc13a5737e4d0c79a92a7d5e7e6598d5e")}
PAK_DIGEST = "2b7d2687f57f79eff9a3dc6620e9060d695b6d3d1585247e989fdfae8dc7227a"
RECOVERY_DIGEST = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"


def authenticate(options):
    index, manifest = options.index.read_bytes(), options.manifest.read_bytes()
    require(digest(index) == RANGED["INDEX_DIGEST"] and digest(manifest) == RANGED["MANIFEST_DIGEST"],
            "official release index or manifest SHA-256")
    release, = (row for row in json.loads(index)["dungeons"] if row["version"]["name"] == BUILD)
    require(release["manifest"] == {"size": len(manifest), "sha1": hashlib.sha1(manifest).hexdigest(),
                                    "url": PRIOR["MANIFEST_URL"]}, "publisher release-to-manifest correspondence")
    archive = options.local_root / "archive-1.17.0.0/extracted"
    publisher = json.loads(manifest)["files"]
    for name, expected in ((PRIOR["ORIGINAL_EXE"], RANGED["EXE_DIGEST"]), (PAK, PAK_DIGEST)):
        official = publisher[name]["downloads"]["raw"]
        require(PRIOR["original_digests"](archive / name) == (official["size"], official["sha1"], expected),
                f"publisher original SHA-1, SHA-256 or size: {name}")
    recovery = options.local_root / PRIOR["RECOVERY_DIR"]
    image = (recovery / "mapped-image.bin").read_bytes()
    recovery_bytes = (recovery / "continuous-run.json").read_bytes()
    recovery_record = json.loads(recovery_bytes)
    require(digest(recovery_bytes) == RECOVERY_DIGEST and
            digest(image) == RANGED["IMAGE_DIGEST"] == recovery_record["mappedImageSha256"] and
            recovery_record["binarySha256"] == RANGED["EXE_DIGEST"], "original-to-mapped image provenance")

    index_bytes = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_bytes) == RANGED["PAK_INDEX_DIGEST"], "authenticated derived PAK index")
    pak_index, = (row for row in json.loads(index_bytes) if row["pak"] == Path(PAK).name)
    require(pak_index["indexSha1Verified"] and pak_index["indexEncrypted"] and pak_index["version"] == 8
            and pak_index["mount"] == "../../../", "published PAK layout")
    entries = {row["name"]: row for row in pak_index["entries"] if row["name"] in COOKED}
    cooked = {}
    with (archive / PAK).open("rb") as stream, tempfile.TemporaryDirectory() as source_dir:
        stream.seek(-189, 2)
        footer = stream.read(189)
        require(struct.unpack_from("<BII", footer, 16) == (1, 0x5A6F12E1, 8)
                and footer[41:61].hex() == "e9f243149396c4ab40a1853ea2d2a850b7bef76f", "official PAK footer")
        payload_paths = []
        for name, (offset, expected) in COOKED.items():
            entry = entries[name]
            require(entry["offset"] == offset and entry["method"] == 0, f"stored Cooked locator: {name}")
            payload = RANGED["stored_payload"](stream, entry, pak_index["methods"])
            require(digest(payload) == expected, f"Cooked digest: {name}")
            target = Path(source_dir) / Path(name).name
            target.write_bytes(payload)
            payload_paths.append(str(target))
            cooked[name] = {"locator": f"{PAK} header offset {offset}", "sha256": expected,
                            "parents": [PAK], "size": len(payload), "storedSha1": entry["sha1"],
                            "method": "Verified authenticated derived PAK index, raw stored header and payload SHA-1, and independent SHA-256."}
        cdo = json.loads(subprocess.run(
            ["node", "--disable-warning=ExperimentalWarning", str(HERE / "shadow-manual-cancel-cdo.mjs"), PACKAGE,
             *payload_paths], check=True, capture_output=True, text=True).stdout)

    originals = {
        "releaseIndex": {"locator": RANGED["INDEX_URL"], "sha256": digest(index),
                         "authentication": "Pinned Mojang Windows x64 release index; unique build match."},
        "manifest": {"locator": PRIOR["MANIFEST_URL"], "sha256": digest(manifest),
                     "authentication": "Size and SHA-1 from the selected official release, plus independent SHA-256."},
        "originalExecutable": {"locator": PRIOR["ORIGINAL_EXE"], "sha256": RANGED["EXE_DIGEST"],
                               "authentication": "Publisher manifest raw size and SHA-1, plus independent SHA-256."},
        PAK: {"locator": PAK, "sha256": PAK_DIGEST,
              "authentication": "Publisher manifest raw size and SHA-1, plus independent SHA-256."},
    }
    derived = {
        "recoveredImage": {"locator": "Mapped image 12688467:HEAD:cc0cfb975", "sha256": digest(image),
                           "parents": ["originalExecutable"],
                           "method": "Checked runtime image and original SHA-256 against the pinned continuous-run record."},
        **cooked,
    }
    source_read = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
                   "runtimeReconstructionRecordSha256": RECOVERY_DIGEST,
                   "derivedPakIndexSha256": digest(index_bytes), "cookedDefaultObject": cdo}
    authentication = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
                      "originals": originals, "derived": derived}
    return image, authentication, source_read
