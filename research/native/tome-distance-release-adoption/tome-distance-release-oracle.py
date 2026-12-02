#!/usr/bin/env python3
"""Replay one already tracked Tome target from the original dispatch to its release flag."""

import argparse
from fractions import Fraction
import json
from pathlib import Path
import runpy
import sys


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
SOURCE_PATH = HERE / "tome-distance-release-sources.py"
EMU_HELPER = NATIVE / "additional-artifact-cooldown-adoption/artifact-cooldown-oracle.py"
MATH_HELPER = NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py"
SOURCE = runpy.run_path(str(SOURCE_PATH))
PRIOR = runpy.run_path(str(EMU_HELPER))
MATH = runpy.run_path(str(MATH_HELPER))
require, digest = SOURCE["require"], SOURCE["digest"]
add, mul, rational, round_word = (MATH[key] for key in ("add", "mul", "rational", "round_word"))
VERSION, BUILD, PLATFORM = (SOURCE[key] for key in ("VERSION", "BUILD", "PLATFORM"))
ARTIFACT = "enchanters-tome"
CLAIM = "artifact.enchanters-tome.tracked-target-distance-release-request"
CONTEXT = "windows-x64-tome-authority-single-tracked-target-distance-sweep"
TERMINAL = "tome-tracked-target-distance-release-flag"
HOLDOUT = "tome-tracked-target-distance-release-holdout.json"
HOLDOUT_DIGEST = "e51fce0aaae3f8d84de5f1c6f91938081c7cfb448144cc99130c53546613c065"
FROZEN_AT = "2026-12-02T11:47:30.622Z"
VERIFIER = "Codex native_promotion_merge_review"
FIELDS = ("ownerX", "ownerY", "targetX", "targetY")
VTABLE, DISPATCH, SWEEP = 0x32C9760, 0x1D5C890, 0xB05080
FLAG, RELEASE_CALL, RELEASE, REFILL = 0xB051CE, 0xB0525E, 0xAF0560, 0xB052E5
SIGN, INFINITY = 0x80000000, 0x7F800000
RANGE, BREAK_RANGE = 0x44AF0000, 0x44BB8000
RANGE_FIELDS = (("TargetRange", 0x4214258, 0x56C, 0xAD8A0D, RANGE),
                ("TargetBreakRange", 0x4214230, 0x570, 0xAD8A17, BREAK_RANGE))
STAGES = {
    0x1D4CBB3: ("deltaYBits", "XMM1"),
    0x1D4CBB9: ("deltaXBits", "XMM2"),
    0x1D4CBBD: ("squareYBits", "XMM1"),
    0x1D4CBC1: ("squareXBits", "XMM2"),
    0x1D4CBC5: ("sumBits", "XMM1"),
    0x1D4CBC9: ("distanceBits", "XMM0"),
    0xB051C3: ("thresholdBits", "XMM6"),
}


def coordinate_word(value):
    number = float(value)
    if not number:
        return SIGN if str(number) == "-0.0" else 0
    return round_word(Fraction.from_float(number))


def square_root_word(word):
    if word in (0, INFINITY):
        return word
    value = rational(word)
    lower, upper = 0, INFINITY - 1
    while lower < upper:
        midpoint = (lower + upper + 1) // 2
        if rational(midpoint) ** 2 <= value:
            lower = midpoint
        else:
            upper = midpoint - 1
    midpoint_squared = ((rational(lower) + rational(lower + 1)) / 2) ** 2
    return lower + (value > midpoint_squared or (value == midpoint_squared and lower & 1))


def expected(words):
    owner_x, owner_y, target_x, target_y = words
    dy, dx = add(target_y, owner_y ^ SIGN), add(target_x, owner_x ^ SIGN)
    yy, xx = mul(dy, dy), mul(dx, dx)
    total = INFINITY if INFINITY in (yy, xx) else add(yy, xx)
    distance = square_root_word(total)
    return {"deltaYBits": dy, "deltaXBits": dx, "squareYBits": yy, "squareXBits": xx,
            "sumBits": total, "distanceBits": distance, "thresholdBits": BREAK_RANGE,
            "flagBits": int(distance > BREAK_RANGE)}


class TomeOracle(PRIOR["CooldownOracle"]):
    TARGET = PRIOR["CooldownOracle"].DATA + 0x7000
    OWNER_ROOT = TARGET + 0x1000
    TARGET_ROOT = TARGET + 0x2000
    LEVEL = TARGET + 0x3000
    WORLD = TARGET + 0x4000
    LEVEL_CLASS = TARGET + 0x5000
    LEVEL_CLASS_CHAIN = TARGET + 0x5100
    TOME_CLASS = TARGET + 0x6000
    CHUNKS = TARGET + 0x7000
    OBJECTS = CHUNKS + 0x1000
    RETAINED = CHUNKS + 0x400
    RELEASE_BUFFER = RETAINED + 0x100
    TOME_INDEX = 2
    LEVEL_INDEX = 5
    TARGET_INDEX = 13
    TARGET_SERIAL = 0x65A4

    def __init__(self, image, engine, registers):
        self.recording = False
        self.observed = {}
        self.service_calls = []
        self.reached = None
        super().__init__(image, engine, registers, {})

    def initialize(self):
        base = self.BASE
        for name, descriptor, offset, _, _ in RANGE_FIELDS:
            ptr = self.get(base + descriptor)
            literal = name.encode() + b"\0"
            require(bytes(self.vm.mem_read(ptr, len(literal))) == literal
                    and self.get(base + descriptor + 36, "I") == offset, "native reflected field " + name)
        self.write_reg("RDI", self.INSTANCE)
        self.run(0xAD89A1, 0xAD8A21)
        require(self.get(self.INSTANCE) == base + VTABLE and
                self.get(base + VTABLE + 0x420) == base + SWEEP and
                self.get(base + VTABLE + 0x140) == base + 0x1D50260, "original Tome vtable and World slot")
        require(all(writer in self.trace and self.get(self.INSTANCE + offset, "I") == word
                    for _, _, offset, writer, word in RANGE_FIELDS), "original Tome range writes")

        for actor in (self.INSTANCE, self.OWNER, self.TARGET):
            self.put(actor + 0x20, self.LEVEL)
        self.put(self.INSTANCE + 0x118, 3, "B")
        self.put(self.OWNER + 0x118, 3, "B")
        self.put(self.INSTANCE + 0x108, self.OWNER)
        self.put(self.INSTANCE + 0x10, self.TOME_CLASS)
        self.put(self.INSTANCE + 0xC, self.TOME_INDEX, "I")
        self.put(self.TOME_CLASS + 0xB4, 0x40000, "I")
        self.put(self.OWNER + 0x10, self.OWNER_CLASS)
        self.put(self.OWNER_CLASS + 0x30, self.CLASS_CHAIN)
        self.put(self.CLASS_CHAIN, self.OWNER_CLASS + 0x30)
        self.put(base + 0x450D970, self.OWNER_CLASS)
        self.put(self.OWNER + 0x158, self.OWNER_ROOT)
        self.put(self.TARGET + 0x158, self.TARGET_ROOT)

        self.put(self.LEVEL + 0x10, self.LEVEL_CLASS)
        self.put(self.LEVEL + 0xC, self.LEVEL_INDEX, "I")
        self.put(self.LEVEL + 0xB8, self.WORLD)
        self.put(self.LEVEL_CLASS + 0x30, self.LEVEL_CLASS_CHAIN)
        self.put(self.LEVEL_CLASS_CHAIN, self.LEVEL_CLASS + 0x30)
        self.put(base + 0x475AAD8, self.LEVEL_CLASS)

        self.put(base + 0x4653588, self.CHUNKS)
        self.put(base + 0x465359C, self.TARGET_INDEX + 1, "I")
        self.put(self.CHUNKS, self.OBJECTS)
        for index, obj in ((self.TOME_INDEX, self.INSTANCE), (self.LEVEL_INDEX, self.LEVEL),
                           (self.TARGET_INDEX, self.TARGET)):
            self.put(self.OBJECTS + index * 24, obj)
        self.put(self.OBJECTS + self.TOME_INDEX * 24 + 0x10, self.TARGET_SERIAL + 1, "I")
        self.put(self.OBJECTS + self.TARGET_INDEX * 24 + 0x10, self.TARGET_SERIAL, "I")
        self.put(self.INSTANCE + 0x558, self.RETAINED)
        self.put(self.INSTANCE + 0x560, 1, "I")
        self.put(self.INSTANCE + 0x564, 1, "I")
        self.put(self.RETAINED, self.TARGET_INDEX, "I")
        self.put(self.RETAINED + 4, self.TARGET_SERIAL, "I")
        require(not self.get(base + 0x454CF28), "require original no-allocator size quantization fallback")

    def observe_word(self, register):
        return self.read_reg(register) & 0xFFFFFFFF

    def same_handle(self, pointer):
        return (self.get(pointer, "I"), self.get(pointer + 4, "I")) == (self.TARGET_INDEX, self.TARGET_SERIAL)

    def on_native_instruction(self, vm, address, _size, _user):
        at = address - self.BASE
        self.trace.append(at)
        if not self.recording:
            return
        if at in STAGES:
            key, register = STAGES[at]
            self.observed[key] = self.observe_word(register)
        if at == 0x1D5C8F0:
            require(self.read_reg("RAX") == self.WORLD, "original World resolution")
        elif at in (0xB050DA, 0xB05163, 0xB051A1):
            ptr = self.read_reg("RCX")
            require(ptr == self.RETAINED and self.same_handle(ptr), "same stable retained target inspected")
        elif at in (0xB050DF, 0xB05168):
            require(self.read_reg("AL") == 1, "original weak validity true")
        elif at == 0xB051BE:
            require(self.read_reg("RCX") == self.TARGET and self.read_reg("RDX") == self.OWNER,
                    "original weak resolution and owner type check select the explicit roots")
        elif at == FLAG:
            self.observed["flagBits"] = self.read_reg("AL")
        elif at == 0xFF3310:
            return_to = self.get(self.read_reg("RSP"))
            require(return_to == self.BASE + 0x3519BA and self.read_reg("RCX") == 0
                    and self.read_reg("RDX") == 32 and self.read_reg("R8D") == 0,
                    "allocator binding limited to empty four-slot local weak-handle buffer")
            self.service_calls.append("temporary-weak-buffer-allocation")
            self.write_reg("RAX", self.RELEASE_BUFFER)
            self.return_service()
        elif at == 0xB0520B:
            require(self.same_handle(self.RELEASE_BUFFER), "original release list writes retain both handle words")
        elif at == RELEASE:
            require(self.read_reg("RCX") == self.INSTANCE and self.same_handle(self.read_reg("RDX"))
                    and self.get(self.read_reg("RSP")) == self.BASE + 0xB05263,
                    "original removal call entry receives the same Tome and retained weak handle")
            self.reached = "distance-release-call-entry"
            vm.emu_stop()
        elif at == REFILL:
            self.reached = "pre-refill-without-distance-release"
            vm.emu_stop()

    def evaluate(self, values, extra_roots):
        words = tuple(coordinate_word(values[name]) for name in FIELDS)
        z_words = tuple(coordinate_word(extra_roots.get(name, 0)) for name in ("ownerZ", "targetZ"))
        for root, x, y, z in ((self.OWNER_ROOT, *words[:2], z_words[0]),
                              (self.TARGET_ROOT, *words[2:], z_words[1])):
            for offset, word in enumerate((x, y, z)):
                self.put(root + 0x1A0 + 4 * offset, word, "I")
        self.put(self.RELEASE_BUFFER, 0)
        self.write_reg("RCX", self.INSTANCE)
        self.write_reg("XMM1", 0)
        stack = self.STACK + 0x8008
        self.write_reg("RSP", stack)
        self.put(stack, self.EXTERNAL)
        self.write_reg("MXCSR", 0x1F80)
        self.trace, self.observed, self.service_calls = [], {}, []
        self.reached = None
        self.recording = True
        self.vm.emu_start(self.BASE + DISPATCH, self.EXTERNAL, timeout=500000, count=15000)
        self.recording = False
        reference = expected(words)
        require(self.observed == reference, f"native stage mismatch for {values}: {self.observed} vs {reference}")
        trace = set(self.trace)
        required = {DISPATCH, 0x1D5C8FE, 0x1D50260, SWEEP, 0x1D5C5B0,
                    0xB050DA, 0xB05163, 0x1257C70, 0xB05199, 0xB051A1, 0x1256770,
                    0xB051A6, 0xB051AF, 0xB051BE, 0x1D4CB00, 0x1D4CB27, 0x1D4CB6F,
                    0x1D4CBAD, 0xB051C3, 0xB051C6, FLAG, *STAGES}
        require(required <= trace and self.trace.count(0x1257C70) == 2, "complete native dispatch and valid weak-handle path")
        if reference["flagBits"]:
            require(self.reached == "distance-release-call-entry" and self.read_reg("RIP") == self.BASE + RELEASE
                    and {0xB051C8, 0xB05200, 0xB05207, RELEASE_CALL, RELEASE} <= trace
                    and self.service_calls == ["temporary-weak-buffer-allocation"], "same-target native request path")
        else:
            require(self.reached == "pre-refill-without-distance-release" and self.read_reg("RIP") == self.BASE + REFILL
                    and {0xB051CC, REFILL} <= trace and not {RELEASE_CALL, RELEASE}.intersection(trace)
                    and not self.service_calls, "native retain branch settles before refill")
        return {**{key: f"{value:08x}" for key, value in self.observed.items()},
                "rootCoordinateBits": {key: f"{value:08x}" for key, value in zip((*FIELDS, "ownerZ", "targetZ"),
                                                                                 (*words, *z_words))},
                "downstreamPath": self.reached}


def write_json(path, payload):
    path.write_text(json.dumps(payload, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "output-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    now = SOURCE["DURATION"]["utc_now"]
    started = now()
    raw = (HERE / HOLDOUT).read_bytes()
    fixture = json.loads(raw)
    require(started > FROZEN_AT and digest(raw) == HOLDOUT_DIGEST, "input-only holdout frozen before native replay")
    scope = {"gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "context": CONTEXT, "artifactId": ARTIFACT}
    require(all(fixture[key] == value for key, value in scope.items()) and fixture["frozenAt"] == FROZEN_AT,
            "frozen holdout scope")
    image, dossier, source_read = SOURCE["authenticate"](options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "pinned emulator version")
    machine = TomeOracle(image, unicorn, x86_const)
    outputs, stages, diagnostics = [], [], []
    for row in fixture["nativeCases"]:
        require(row["claim"] == CLAIM and row["input"]["distanceSweepContextConfirmed"] is True, "qualified Tome scope")
        observed = machine.evaluate(row["input"], row.get("nativeOnlyRoots", {}))
        require(int(observed["distanceBits"], 16) < INFINITY, "known result requires finite distance arithmetic")
        outputs.append({"id": row["id"], "claim": CLAIM, "terminal": TERMINAL, "bits": observed["flagBits"]})
        stages.append({"id": row["id"], **observed})
    for row in fixture["guardCases"]:
        if "observeNative" in row:
            observed = machine.evaluate(row["input"], {})
            require(int(observed["distanceBits"], 16) == INFINITY, "raw guard must actually overflow")
            diagnostics.append({"id": row["id"], "observation": row["observeNative"], **observed})
    require(len(outputs) == 31 and len(fixture["guardCases"]) == 30 and len(diagnostics) == 3, "frozen case counts")
    source_read["nativeBindings"] = {
        "vtableRva": f"{VTABLE:#x}", "dispatchRva": f"{DISPATCH:#x}", "dispatchCallRva": "0x1d5c8fe",
        "sweepSlot": "0x420", "sweepRva": f"{SWEEP:#x}", "authorityRolePrecondition": 3,
        "rangeFields": [{"name": name, "reflectionRva": f"{descriptor:#x}", "fieldOffset": f"{offset:#x}",
                         "constructorWriteRva": f"{writer:#x}", "constructorBits": f"{word:08x}"}
                        for name, descriptor, offset, writer, word in RANGE_FIELDS],
        "retainedTargetArrayOffset": "0x558", "weakValidityRva": "0x1257c70", "weakResolveRva": "0x1256770",
        "horizontalDistanceRva": "0x1d4cb00", "flagRegister": "AL", "flagRva": f"{FLAG:#x}",
        "releaseCallRva": f"{RELEASE_CALL:#x}", "releaseEntryRva": f"{RELEASE:#x}", "refillBoundaryRva": f"{REFILL:#x}",
        "separateMaintenanceCallbackRva": "0x848810",
        "engineBindings": ["already active authority-side sweep", "same-World object graph and initialized class caches",
                           "stable registered weak handle and explicit root locations", "temporary weak buffer allocator"],
    }
    report = {"schemaVersion": 1, **scope, "verifier": VERIFIER, "holdoutFrozenAt": FROZEN_AT,
              "holdoutSha256": HOLDOUT_DIGEST, "oracleSha256": digest(Path(__file__).read_bytes()), "startedAt": started,
              "verifiedAt": now(), "sourceSha256": {key: row["sha256"] for key, row in (dossier["originals"] | dossier["derived"]).items()},
              "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"},
              "outputs": outputs, "nativeExecution": stages, "nativeGuardObservations": diagnostics}
    options.output_dir.mkdir(parents=True, exist_ok=True)
    source_name = "tome-distance-release-source-read.json"
    source_output = options.output_dir / source_name
    write_json(source_output, source_read)
    root = SOURCE["ROOT"]
    dossier["records"] = [{"path": (HERE / source_name).relative_to(root).as_posix(), "sha256": digest(source_output.read_bytes())}]
    for path in (Path(__file__).resolve(), SOURCE_PATH, EMU_HELPER, MATH_HELPER, *SOURCE["PINS"]):
        dossier["records"].append({"path": path.relative_to(root).as_posix(), "sha256": digest(path.read_bytes())})
    write_json(options.output_dir / "authenticated-build.json", dossier)
    write_json(options.output_dir / "tome-tracked-target-distance-release-oracle-result.json", report)
    print(f"{len(outputs)} admitted release flags and {len(diagnostics)} diagnostic native executions")


if __name__ == "__main__":
    main()
