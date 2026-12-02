#!/usr/bin/env python3
"""Reauthenticate the Gong Cooked item with the original records and stored PAK bytes."""

import json
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
ROOT = NATIVE.parents[1]
DURATION_DIR = NATIVE / "additional-artifact-duration-adoption"
DURATION_PATH = DURATION_DIR / "artifact-duration-oracle.py"
PAK_READER = NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"
PREVIOUS_DOSSIER = DURATION_DIR / "authenticated-gong-build.json"
DURATION = runpy.run_path(str(DURATION_PATH))
RANGED = runpy.run_path(str(PAK_READER))
require, digest = DURATION["require"], DURATION["digest"]
VERSION, BUILD, PLATFORM, PAK = (DURATION[key] for key in ("VERSION", "BUILD", "PLATFORM", "PAK"))
PACKAGE_DIR = "Dungeons/Content/Actors/Items/GongOfWeakening/"
LEAF = "BP_GongOfWeakeningInstance"
COOKED = {
    LEAF + ".uasset": (142673920, 3418, "a77f775a32568bd9106ec4297733e11e5b25e010c8ec6fbcdd31c09bf0934d4c"),
    LEAF + ".uexp": (142677388, 643, "c5dee720479131fb308abf8d88c87766fa06d6aa2ba40b6e304b63db67d4aea2"),
}
RECOVERY_DIGEST = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
PINS = DURATION_PATH, PAK_READER, PREVIOUS_DOSSIER


def authenticate(options):
    image, hashes = DURATION["authenticate"](options, {"packages": PACKAGE_DIR, "cooked": COOKED})
    prior = json.loads(PREVIOUS_DOSSIER.read_bytes())
    originals, derived = prior["originals"], prior["derived"]
    flat = {**{key: value for key, value in hashes.items() if isinstance(value, str)},
            **hashes["originalPak"], **hashes["cookedPackages"]}
    require((prior["gameVersion"], prior["build"], prior["platform"]) == (VERSION, BUILD, PLATFORM)
            and flat == {key: value["sha256"] for key, value in (originals | derived).items()},
            "fresh original hashes differ from authenticated Gong dossier")
    recovery = (options.local_root / DURATION["RECONSTRUCTION"]).parent / "continuous-run.json"
    recovery_bytes = recovery.read_bytes()
    recovered = json.loads(recovery_bytes)
    require(digest(recovery_bytes) == RECOVERY_DIGEST and recovered["binarySha256"] == flat["originalExecutable"]
            and recovered["mappedImageSha256"] == flat["recoveredImage"], "original-to-mapped image provenance")

    index_bytes = (options.local_root / "phase6.8/pak-indexes.json").read_bytes()
    require(digest(index_bytes) == RANGED["PAK_INDEX_DIGEST"], "pinned PAK index")
    pak, = (row for row in json.loads(index_bytes) if row["pak"] == Path(PAK).name)
    require(pak["version"] == 8 and pak["indexEncrypted"] and pak["indexSha1Verified"] and pak["mount"] == "../../../",
            "derived PAK index provenance")
    names = {PACKAGE_DIR + leaf for leaf in COOKED}
    entries = {row["name"]: row for row in pak["entries"] if row["name"] in names}
    archive = options.local_root / "archive-1.17.0.0/extracted" / PAK
    with archive.open("rb") as stream, tempfile.TemporaryDirectory() as directory:
        stream.seek(-189, 2)
        footer = stream.read(189)
        require(struct.unpack_from("<BII", footer, 16) == (1, 0x5A6F12E1, 8) and
                footer[41:61].hex() == "6a9dd0741f1ff7a165c87bfcedbbd802b6fcbcd3", "raw chunk 4 PAK footer")
        paths = []
        for leaf, (offset, size, expected) in COOKED.items():
            entry = entries[PACKAGE_DIR + leaf]
            require((entry["offset"], entry["size"], entry["method"]) == (offset, size, 0), "exact Cooked locator")
            payload = RANGED["stored_payload"](stream, entry, pak["methods"])
            require(digest(payload) == expected, f"exact Cooked value source: {leaf}")
            target = Path(directory) / leaf
            target.write_bytes(payload)
            paths.append(str(target))
        cdo = json.loads(subprocess.run(
            ["node", "--disable-warning=ExperimentalWarning", str(HERE / "gong-search-radius-cdo.mjs"),
             PACKAGE_DIR + LEAF, *paths], check=True, capture_output=True, text=True).stdout)

    source_read = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
                   "runtimeReconstructionRecordSha256": RECOVERY_DIGEST,
                   "derivedPakIndexSha256": digest(index_bytes), "cookedDefaultObject": cdo}
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
               "originals": originals, "derived": derived}
    return image, dossier, source_read
