#!/usr/bin/env python3
"""Verify the exact Tome instance PAK members and detect CDO overrides."""

import json
from pathlib import Path
import runpy
import struct
import subprocess


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
ROOT = NATIVE.parents[1]
DURATION_DIR = NATIVE / "additional-artifact-duration-adoption"
DURATION_PATH = DURATION_DIR / "artifact-duration-oracle.py"
PAK_READER = NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"
PREVIOUS_DOSSIER = DURATION_DIR / "authenticated-build.json"
PREVIOUS_CDO = DURATION_DIR / "artifact-duration-cdo-provenance.json"
CDO_READER = HERE / "tome-distance-release-cdo.mjs"
DURATION = runpy.run_path(str(DURATION_PATH))
RANGED = runpy.run_path(str(PAK_READER))
require, digest = DURATION["require"], DURATION["digest"]
VERSION, BUILD, PLATFORM, PAK = (DURATION[key] for key in ("VERSION", "BUILD", "PLATFORM", "PAK"))
PROFILE = DURATION["PROFILES"][DURATION["TOME"]]
PACKAGE_DIR = PROFILE["packages"]
LEAF = "BP_EnchantersTomeInstance"
COOKED = {suffix: PROFILE["cooked"][suffix] for suffix in (LEAF + ".uasset", LEAF + ".uexp")}
RECOVERY_DIGEST = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
PINS = DURATION_PATH, PAK_READER, PREVIOUS_DOSSIER, PREVIOUS_CDO, CDO_READER


def authenticate(options):
    image, hashes = DURATION["authenticate"](options, {"packages": PACKAGE_DIR, "cooked": COOKED})
    prior = json.loads(PREVIOUS_DOSSIER.read_bytes())
    originals = prior["originals"]
    derived = {key: prior["derived"][key] for key in ("recoveredImage", *(PACKAGE_DIR + leaf for leaf in COOKED))}
    flat = {**{key: value for key, value in hashes.items() if isinstance(value, str)},
            **hashes["originalPak"], **hashes["cookedPackages"]}
    require((prior["gameVersion"], prior["build"], prior["platform"]) == (VERSION, BUILD, PLATFORM)
            and flat == {key: value["sha256"] for key, value in (originals | derived).items()},
            "fresh original hashes differ from authenticated Tome dossier")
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
    payloads = []
    with archive.open("rb") as stream:
        stream.seek(-189, 2)
        footer = stream.read(189)
        require(struct.unpack_from("<BII", footer, 16) == (1, 0x5A6F12E1, 8) and
                footer[41:61].hex() == "6a9dd0741f1ff7a165c87bfcedbbd802b6fcbcd3", "raw chunk 4 PAK footer")
        for leaf, (offset, size, expected) in COOKED.items():
            entry = entries[PACKAGE_DIR + leaf]
            require((entry["offset"], entry["size"], entry["method"]) == (offset, size, 0), "exact Cooked locator")
            payload = RANGED["stored_payload"](stream, entry, pak["methods"])
            require(digest(payload) == expected, f"exact Cooked value source: {leaf}")
            payloads.append(payload)
            derived[PACKAGE_DIR + leaf] = {
                **derived[PACKAGE_DIR + leaf],
                "locator": f"{PACKAGE_DIR + leaf} | stored entry at {offset}",
                "method": "Re-read named PAK entry from authenticated raw bytes, verify entry SHA-1 and SHA-256, parse strict CDO.",
            }
    cdo = json.loads(subprocess.run(
        ["node", "--disable-warning=ExperimentalWarning", str(CDO_READER), PACKAGE_DIR + LEAF, str(len(payloads[0]))],
        input=b"".join(payloads), check=True, capture_output=True).stdout)
    previous, = (row for row in json.loads(PREVIOUS_CDO.read_bytes())["records"] if row["packagePath"] == cdo["packagePath"])
    require(cdo["properties"] == previous["propertyNames"] and cdo["cdoName"] == previous["cdo"]
            and cdo["template"] == previous["template"] and not previous["unparsedByteRanges"],
            "strict Tome CDO agrees with separately pinned duration transcript")
    source_read = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
                   "runtimeReconstructionRecordSha256": RECOVERY_DIGEST,
                   "derivedPakIndexSha256": digest(index_bytes), "cookedDefaultObject": cdo}
    dossier = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM,
               "originals": originals, "derived": derived}
    return image, dossier, source_read
