#!/usr/bin/env python3
"""Execute the pinned Shadow authority gates and observe the actual provider call argument."""

import argparse
import json
from pathlib import Path
import runpy
import struct
import sys


HERE = Path(__file__).resolve().parent
SOURCE = runpy.run_path(str(HERE / "shadow-manual-cancel-sources.py"))
RANGED = runpy.run_path(str(HERE.parent / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py"))
PRIOR = SOURCE["PRIOR"]
require, digest = SOURCE["require"], SOURCE["digest"]
add, mul, rational = (RANGED[key] for key in ("add", "mul", "rational"))
VERSION, BUILD, PLATFORM = (SOURCE[key] for key in ("VERSION", "BUILD", "PLATFORM"))
CLAIM = "artifact.shadow-shifter.manual-cancel-cooldown-provider-argument"
CONTEXT = "windows-x64-shadow-accepted-manual-cancel-provider"
TERMINAL = "shadow-manual-cancel-cooldown-provider-seconds"
HOLDOUT = "shadow-shifter-manual-cancel-holdout.json"
HOLDOUT_DIGEST = "4c320313a44eb160c8ad2fccedeef3a9292b47ce69397e699c24a1e687c17d01"
FROZEN_AT = "2026-12-02T05:50:14Z"
VERIFIER = "Codex armor_max_health_native_oracle"
NAMES = ("savedCooldownSeconds", "remainingTimerSeconds", "cooldownMultiplier", "cooldownOverrideSeconds")
SIGN, HALF, ONE, FIVE, INF = 0x80000000, 0x3F000000, 0x3F800000, 0x40A00000, 0x7F800000
ENTRY, TERMINAL_CALL = 0xB43819, 0xB62A29
NOT_MANUAL, AFTER_MANUAL = 0xB43843, 0xB43BE5
SHADOW_VTABLE = 0x3302058
SLOT_VTABLE = 0x32F7840


def word(value):
    return struct.unpack("<I", struct.pack("<f", value))[0]


def number(bits):
    return struct.unpack("<f", struct.pack("<I", bits))[0]


def hex_word(bits):
    return f"{bits:08x}"


def expected(saved, remaining, multiplier, override, refund):
    threshold = mul(saved, HALF)
    permits_refund = rational(remaining) >= rational(threshold)
    product = mul(FIVE, multiplier)
    uses_override = rational(override) > 0 and (product == INF or rational(override) < rational(product))
    cooldown = override if uses_override else product
    factor = add(ONE, refund ^ SIGN) if permits_refund else None
    provider = mul(cooldown, factor) if permits_refund else cooldown
    return threshold, permits_refund, product, uses_override, cooldown, factor, provider


class ShadowOracle(PRIOR["CooldownOracle"]):
    WORLD = PRIOR["CooldownOracle"].DATA + 0xF000
    TIMER_MANAGER = WORLD + 0x300
    TIMER_ENTRY = WORLD + 0x500
    CLEANUP_HANDLES = WORLD + 0x700
    TIMER_HANDLE = 0x18000000
    CLEANUP_HANDLE = 0xA7000000000000C9
    RETAINED_HANDLE = 0xA7000000000000CB
    CONTEXT_BYTES = bytes(range(0x21, 0x39))

    def __init__(self, image, engine, registers, cdo):
        self.recording = False
        self.observed = {}
        super().__init__(image, engine, registers, PRIOR["PROFILES"]["shadow-shifter"])
        self.refund = int(cdo["refund"]["effectiveRefundBits"], 16)
        for descriptor, field, offset in ((0x426CD10, cdo["threshold"]["field"], 0x4FC),
                                           (0x426CCE8, cdo["refund"]["field"], 0x500)):
            name = self.get(self.BASE + descriptor)
            require(bytes(self.vm.mem_read(name, len(field) + 1)) == field.encode() + b"\0" and
                    self.get(self.BASE + descriptor + 36, "I") == offset, "authenticated reflected name and offset")
        require(self.get(self.BASE + SHADOW_VTABLE + 0x680) == self.BASE + 0xB5EF80 and
                self.get(self.BASE + SHADOW_VTABLE + 0x140) == self.BASE + 0x1D50260 and
                self.get(self.BASE + SLOT_VTABLE + 0x40) == self.BASE + 0xB62AD0,
                "original Shadow cancellation, item world or artifact slot provider vtable")
        self.put(self.INSTANCE, self.BASE + SHADOW_VTABLE)
        self.put(self.PROVIDER, self.BASE + SLOT_VTABLE)
        self.put(self.PROVIDER - 0xF8 + 0x208, self.INSTANCE)
        self.write_reg("RCX", self.INSTANCE)
        self.write_reg("RDX", self.PROVIDER)
        self.run(0xB028E0, 0xB028EA)
        require(0xB028E3 in self.trace and self.get(self.INSTANCE + 0x4B8) == self.PROVIDER,
                "native same-slot interface store")
        self.write_reg("RDI", self.INSTANCE)
        self.run(0xB1977D, 0xB19798)
        require(self.get(self.INSTANCE + 0x4F8, "B") == 1 and self.get(self.INSTANCE + 0x4FC, "I") == HALF
                and self.get(self.INSTANCE + 0x500, "I") == HALF, "native Shadow default field writes")
        self.put(self.INSTANCE + 0x500, self.refund, "I")
        self.put(self.WORLD + 0x2E8, self.TIMER_MANAGER)
        self.put(self.TIMER_MANAGER + 8, self.TIMER_ENTRY)
        self.put(self.TIMER_MANAGER + 0x10, 1, "I")
        self.put(self.TIMER_MANAGER + 0x18, 1, "I")
        self.put(self.TIMER_ENTRY + 1, 1, "B")
        self.put(self.TIMER_ENTRY + 0x70, self.TIMER_HANDLE)
        self.put(self.ASC, self.ASC_VTABLE)
        self.put(self.ASC_VTABLE + 0x598, self.EXTERNAL + 0x20)
        self.vm.mem_write(self.INSTANCE + 0x510, self.CONTEXT_BYTES)

    def on_native_instruction(self, vm, address, size, user):
        at = address - self.BASE
        if at == 0x1D50260:
            require(self.read_reg("RCX") == self.INSTANCE, "item world lookup identity")
            self.write_reg("RAX", self.WORLD)
        elif at == 0x3B2450:
            require(self.read_reg("RCX") == self.OWNER and self.read_reg("RDX") & 0xFF == 0,
                    "cleanup owner ASC identity")
            self.write_reg("RAX", self.ASC)
        elif address == self.EXTERNAL + 0x20:
            require(self.read_reg("RCX") == self.ASC and self.read_reg("RDX") == self.CLEANUP_HANDLE and
                    self.read_reg("R8") & 0xFFFFFFFF == 0xFFFFFFFF, "cleanup removes its separate bound effect")
            self.observed["cleanupEffectRemoval"] = True
            self.put(self.TIMER_ENTRY + 8, number(self.remaining), "d")
            if self.diagnostic == "absent-handle":
                self.put(self.INSTANCE + 0x530, 0xFFFFFFFF, "I")
            elif self.diagnostic == "absent-timer-handle":
                self.put(self.INSTANCE + 0x508, 0)
            elif self.diagnostic == "absent-asc":
                self.put(self.INSTANCE + 0x528, 0)
        else:
            if self.recording:
                self.observe(at)
            return super().on_native_instruction(vm, address, size, user)
        self.trace.append(at)
        self.return_service()

    def observe(self, at):
        if at == 0xB4B78F:
            require(self.read_reg("RDX") == self.TIMER_ENTRY, "authenticated native timer-handle lookup")
            self.observed["remainingReads"].append(self.read_reg("XMM0") & 0xFFFFFFFF)
        elif at == 0xB4B7A4:
            self.observed["thresholdReads"].append(self.read_reg("XMM1") & 0xFFFFFFFF)
        elif at == 0xB629D0:
            self.observed["forwardedRefundGate"] = self.read_reg("RDX") & 0xFF
        elif at == 0xAECC5A:
            self.observed["getterProductBits"] = self.read_reg("XMM0") & 0xFFFFFFFF
        elif at == 0xB629E5:
            self.observed["getterReturnBits"] = self.read_reg("XMM0") & 0xFFFFFFFF
        elif at == 0xB629F9:
            self.observed["refundFactorBits"] = self.read_reg("XMM1") & 0xFFFFFFFF
        elif at == TERMINAL_CALL:
            require(self.read_reg("RCX") == self.PROVIDER and self.read_reg("RAX") == self.BASE + SLOT_VTABLE and
                    self.get(self.read_reg("RAX") + 0x40) == self.BASE + 0xB62AD0,
                    "actual same item-slot vtable call")
            require(bytes(self.vm.mem_read(self.read_reg("R8"), 24)) == self.CONTEXT_BYTES,
                    "actual call copied the same stored provider context")
            self.observed["providerBits"] = self.read_reg("XMM1") & 0xFFFFFFFF
        if at in (TERMINAL_CALL, NOT_MANUAL, AFTER_MANUAL):
            self.observed["endpoint"] = at
            self.vm.emu_stop()

    def evaluate(self, values, diagnostic=None):
        self.diagnostic = diagnostic
        saved, self.remaining, self.multiplier, self.override = values
        initial = 0 if diagnostic == "initial-rejected" else saved
        self.put(self.TIMER_ENTRY + 8, number(initial), "d")
        self.put(self.INSTANCE + 0x118, 3, "B")
        self.put(self.INSTANCE + 0x458, self.CLEANUP_HANDLES)
        self.put(self.INSTANCE + 0x460, 1, "I")
        self.put(self.INSTANCE + 0x464, 1, "I")
        self.put(self.CLEANUP_HANDLES, self.CLEANUP_HANDLE)
        self.put(self.INSTANCE + 0x508, self.TIMER_HANDLE)
        self.put(self.INSTANCE + 0x528, self.ASC)
        self.put(self.INSTANCE + 0x530, self.RETAINED_HANDLE)
        self.put(self.INSTANCE + 0x538, saved, "I")
        self.attribute_reads = []
        self.trace = []
        self.observed = {"remainingReads": [], "thresholdReads": []}
        self.write_reg("RCX", self.INSTANCE)
        self.write_reg("RDI", self.INSTANCE)
        self.write_reg("RDX", self.ACTIVATION_CONTEXT)
        self.write_reg("RSP", self.STACK + 0x8000)
        self.write_reg("MXCSR", 0x1F80)
        self.recording = True
        self.vm.emu_start(self.BASE + ENTRY, self.EXTERNAL, timeout=500000, count=12000)
        self.recording = False

        seen = set(self.trace)
        threshold, gate, product, uses_override, cooldown, factor, provider = expected(*values, self.refund)
        observed = self.observed
        require({0xB43819, 0xB43829, 0xB43830, 0xB4B78A, 0x2312BE9, 0x2312BF1, 0xB4B797, 0xB4B7A7} <= seen and
                0xAE8D21 not in seen, "actual authority first gate and no ordinary activation provider")
        if diagnostic == "initial-rejected":
            require(observed["endpoint"] == NOT_MANUAL and 0xB43838 not in seen and
                    observed["remainingReads"] == [initial] and observed["thresholdReads"] == [threshold],
                    "initial rejected cancellation branches away before dispatch")
        else:
            require({0xB43838, 0xB5EF89, 0xB01F4F, 0xB01F64, 0xB5EF8E} <= seen and observed["cleanupEffectRemoval"] and
                    self.get(self.INSTANCE + 0x460, "I") == 0, "actual cleanup before eligibility guards")
        if diagnostic in {"absent-handle", "absent-timer-handle"}:
            require(observed["endpoint"] == AFTER_MANUAL and 0xB5EFD7 in seen and 0xB5EFA4 not in seen and
                    (0xB5EF97 in seen) == (diagnostic == "absent-timer-handle") and not self.attribute_reads and
                    observed["remainingReads"] == [initial] and observed["thresholdReads"] == [threshold],
                    "actual post-cleanup early exit before second timer gate or getter")
        if diagnostic not in {"initial-rejected", "absent-handle", "absent-timer-handle"}:
            require(observed["endpoint"] == TERMINAL_CALL and
                    {0xB5EF97, 0xB5EFA4, 0xB5EFA9, 0xB629E0, 0xB66890, 0xAECBDB, 0xAECBF2,
                     0x6DF440, 0xAECC56, 0xAECC7C, 0xB62A1D} <= seen and 0xB62AD0 not in seen,
                    "authentic second gate, ordinary getter, and actual XMM1 argument write")
            require(self.attribute_reads == [self.ATTR_MULTIPLIER, self.ATTR_OVERRIDE] and
                    observed["remainingReads"] == [initial, self.remaining] and
                    observed["thresholdReads"] == [threshold, threshold] and observed["forwardedRefundGate"] == int(gate),
                    "same owner captures and exact first/second timer and compare words")
            require((0xAECC70 in seen) == uses_override and (0xB629F1 in seen) == gate and
                    (observed["getterProductBits"], observed["getterReturnBits"],
                     observed.get("refundFactorBits"), observed["providerBits"]) == (product, cooldown, factor, provider),
                    "actual native branches and words versus independent rational arithmetic")
        return observed


def audit_observation(observed):
    result = {"endpointRva": f"{observed['endpoint']:#x}",
              "nativeRemainingBits": list(map(hex_word, observed["remainingReads"])),
              "nativeThresholdBits": list(map(hex_word, observed["thresholdReads"]))}
    for key in ("cleanupEffectRemoval", "forwardedRefundGate"):
        if key in observed:
            result[key] = observed[key]
    for key in ("getterProductBits", "getterReturnBits", "refundFactorBits", "providerBits"):
        if key in observed:
            result[key] = hex_word(observed[key])
    return result


def write_json(lock, value):
    lock.write_text(json.dumps(value, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("local-root", "index", "manifest", "output-dir"):
        parser.add_argument("--" + name, type=Path, required=True)
    options = parser.parse_args()
    start = PRIOR["utc_now"]()
    fixture_bytes = (HERE / HOLDOUT).read_bytes()
    require(start > FROZEN_AT and digest(fixture_bytes) == HOLDOUT_DIGEST, "input-only holdout froze before execution")
    fixture = json.loads(fixture_bytes)
    require((fixture["gameVersion"], fixture["build"], fixture["platform"], fixture["context"], fixture["artifactId"],
             fixture["frozenAt"]) == (VERSION, BUILD, PLATFORM, CONTEXT, "shadow-shifter", FROZEN_AT), "fixture scope")
    image, auth, source_read = SOURCE["authenticate"](options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "pinned Native emulator version")
    oracle = ShadowOracle(image, unicorn, x86_const, source_read["cookedDefaultObject"])
    outputs, diagnostics, audit = [], [], []
    for case in fixture["nativeCases"]:
        observed = oracle.evaluate(tuple(word(case["input"][name]) for name in NAMES))
        bits = observed["providerBits"]
        magnitude = bits & ~SIGN
        require(magnitude == 0 or 0x00800000 <= magnitude < INF, "admitted exact provider result is normal or signed zero")
        outputs.append({"id": case["id"], "claim": CLAIM, "terminal": TERMINAL, "bits": hex_word(bits)})
        audit.append({"id": case["id"], **audit_observation(observed)})
    for case in fixture["guardCases"]:
        if "observeNative" not in case:
            continue
        values = tuple(word(case["input"][name]) for name in NAMES)
        observation = case["observeNative"]
        observed = oracle.evaluate(values, observation)
        diagnostics.append({"id": case["id"], "observation": observation, **audit_observation(observed)})
        if observation == "absent-asc":
            observed = oracle.evaluate(values, "absent-timer-handle")
            diagnostics.append({"id": case["id"], "observation": "absent-timer-handle", "supplemental": True,
                                **audit_observation(observed)})
    require(len(outputs) == 19 and len(diagnostics) == 7, "holdout and supplemental execution count")
    source_read["nativeFieldBindings"] = {
        "threshold": {"reflectedRva": "0x426cd10", "offset": "0x4fc", "constructorWriteRva": "0xb19784",
                      "nativeAndEffectiveBits": hex_word(HALF)},
        "refund": {"reflectedRva": "0x426cce8", "offset": "0x500", "constructorWriteRva": "0xb1978e",
                   "nativeBits": hex_word(HALF), "cookedEffectiveBits": hex_word(oracle.refund)},
    }
    report = {"schemaVersion": 1, "gameVersion": VERSION, "build": BUILD, "platform": PLATFORM, "context": CONTEXT,
              "artifactId": "shadow-shifter", "verifier": VERIFIER, "holdoutFrozenAt": FROZEN_AT,
              "holdoutSha256": HOLDOUT_DIGEST, "oracleSha256": digest(Path(__file__).read_bytes()), "startedAt": start,
              "verifiedAt": PRIOR["utc_now"](), "sourceSha256": {
                  key: row["sha256"] for key, row in (auth["originals"] | auth["derived"]).items()},
              "environment": {"engine": "Unicorn 2.1.4", "mxcsr": "0x1f80"}, "outputs": outputs,
              "nativeExecution": audit, "nativeGuardObservations": diagnostics}
    options.output_dir.mkdir(parents=True, exist_ok=True)
    source_filename = "shadow-manual-cancel-source-read.json"
    source_path = options.output_dir / source_filename
    write_json(source_path, source_read)
    native = HERE.parent
    root = SOURCE["ROOT"]
    auth["records"] = [{"path": (HERE / source_filename).relative_to(root).as_posix(),
                        "sha256": digest(source_path.read_bytes())}]
    for dependency in (Path(__file__).resolve(), HERE / "shadow-manual-cancel-sources.py",
                       HERE / "shadow-manual-cancel-cdo.mjs",
                       native / "additional-artifact-cooldown-adoption/artifact-cooldown-oracle.py",
                       native / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py",
                       native / "ranged-custom-magnitude-adoption/ranged-magnitude-sources.py"):
        auth["records"].append({"path": dependency.relative_to(root).as_posix(),
                                "sha256": digest(dependency.read_bytes())})
    write_json(options.output_dir / "authenticated-build.json", auth)
    write_json(options.output_dir / "shadow-shifter-manual-cancel-oracle-result.json", report)
    print(f"{len(outputs)} admitted provider arguments and {len(diagnostics)} diagnostic Native executions")


if __name__ == "__main__":
    main()
