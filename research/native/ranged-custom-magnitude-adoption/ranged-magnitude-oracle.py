#!/usr/bin/env python3
"""Verify scoped Ranged holdouts with authenticated x64 and explicit captured words."""

import argparse
from datetime import datetime, timezone
from fractions import Fraction
import json
from pathlib import Path
import runpy
import struct
import sys


HERE = Path(__file__).resolve().parent
SRC = runpy.run_path(str(HERE / "ranged-magnitude-sources.py"))
NATIVE = HERE.parent
STUDY = NATIVE / "ranged-final-20261101"
AUTH_KEYS = ("VERSION", "BUILD", "PLATFORM", "WEAPONS")
VERSION, BUILD, PLATFORM, WEAPONS = (SRC[key] for key in AUTH_KEYS)
authenticate, digest, require = (SRC[key] for key in ("authenticate", "digest", "require"))
CONTEXT = "windows-x64-ranged-single-projectile-custom-magnitude"
TERMINAL = "ranged-signed-custom-magnitude-return"
VERIFIER = "Codex ranged_magnitude_native_oracle"
FROZEN_AT = "2026-11-30T06:22:51Z"
HOLDOUTS = {
    "bow": "1167a63aabf18b674f3dca230a7e0c86f42eeacff59782b2b1b142055cc7d359",
    "shortbow": "d3c5cc0fa2106c7697e83867844ea256ccf81a5fb06a14b90408b9931958a394",
    "longbow": "5539c04b23fc699e21366147d774df9b07c6ab22638a5bae022ed95a43e94ea0",
    "power-bow": "112be6b0645bb621553f6cfbf9fa2eaa29790f4314b44853ddc0438da4a8683d",
    "heavy-crossbow": "90afd3695e5646f4b25b33b5e3ac0172a10bf96cc9b2e28d8f1abb0a2371b6bb",
}
INPUTS = {"provider": "sdk-22621-sse2-mxcsr-1f80", "projectile": "normal-single-arrow-land-G1-no-event-changes",
          "powerEffect": "one-qualified-modifier-one-stack-one-channel-base1-custom-defaults"}
CAPTURES = (
    ("DifficultyDealDamageMultiplier", 0xB8, 0x7AF7C3, 0x67),
    ("DealDamageMul", 0x90, 0x7AEF90, 0x77),
    ("DamageMultiplier", 0x68, 0x7AF053, 0x67),
    ("TakeDamageMultiplier", 0x40, 0x7AF538, 0x67),
    ("RangedAttackDamageIncrease", 0x130, 0x7CF3AC, None),
    ("RangedAttackDamageMultipler", 0xE0, 0x7B0408, 0x77),
    ("RangedAttackItemPowerFactor", 0x108, 0x7B0427, 0x67),
    ("TakeRangeDamageMultiplier", 0x158, 0x7B0446, 0x7F),
)
STEPS = (
    ("signedHit", 0x7AF552, "XMM0"),
    ("signedIncrease", 0x7AF568, "XMM0"),
    ("sum", 0x7AF56F, "XMM7"),
    ("take", 0x7AF574, "XMM7"),
    ("damage", 0x7AF066, "XMM6"),
    ("deal", 0x7AF0D4, "XMM6"),
    ("difficulty", 0x7AF81F, "XMM0"),
    ("power", 0x7B044F, "XMM7"),
    ("ranged", 0x7B0454, "XMM7"),
    ("takeRange", 0x7B0459, "XMM7"),
)
SIGN, ONE, INF, MAX_ABS = 0x80000000, 0x3F800000, 0x7F800000, 0x7FFFFFFF


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def hex_word(word):
    return f"{word:08x}"


def rational(word):
    exponent, field = (word >> 23) & 0xFF, word & 0x7FFFFF
    require(exponent != 0xFF, "finite arithmetic word needed in independent model")
    return (-1 if word & SIGN else 1) * (field | (0x800000 if exponent else 0)) * Fraction(2) ** ((exponent or 1) - 150)


def round_word(value):
    if not value:
        return 0
    sign = SIGN if value < 0 else 0
    value = abs(value)
    exponent = value.numerator.bit_length() - value.denominator.bit_length()
    if value < Fraction(2) ** exponent:
        exponent -= 1
    unit = Fraction(2) ** max(exponent - 23, -149)
    scale = value / unit
    units, rest = divmod(scale.numerator, scale.denominator)
    if 2 * rest > scale.denominator or (2 * rest == scale.denominator and units & 1):
        units += 1
    if exponent < -126:
        return sign | units
    if units == 1 << 24:
        units >>= 1
        exponent += 1
    if exponent > 127:
        return sign | INF
    return sign | ((exponent + 127) << 23) | (units & 0x7FFFFF)


def add(left, right):
    value = rational(left) + rational(right)
    if not value:
        return SIGN if left == right == SIGN else 0
    return round_word(value)


def mul(left, right):
    negative = (left ^ right) & SIGN
    if (left & MAX_ABS) == INF or (right & MAX_ABS) == INF:
        require(left & MAX_ABS and right & MAX_ABS, "unexpected NaN in deliberate overflow fixture")
        return negative | INF
    if not left & MAX_ABS or not right & MAX_ABS:
        return negative
    return round_word(rational(left) * rational(right))


def calculate_independently(mode, baseline, captures, q):
    base, factor, charge, _ = baseline
    hit = mul(mul(charge if mode == "charged" else ONE, factor), base)
    words = {"signedHit": hit ^ SIGN, "signedIncrease": captures["RangedAttackDamageIncrease"] ^ SIGN}
    words["sum"] = add(words["signedIncrease"], words["signedHit"])
    current = words["sum"]
    for stage, factor in (
        ("take", captures["TakeDamageMultiplier"]), ("damage", captures["DamageMultiplier"]),
        ("deal", captures["DealDamageMul"]), ("difficulty", captures["DifficultyDealDamageMultiplier"]),
        ("power", q), ("ranged", captures["RangedAttackDamageMultipler"]), ("takeRange", captures["TakeRangeDamageMultiplier"]),
    ):
        words[stage] = current = mul(current, factor)
    return hit, words


class Native:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    STOP = 0x71000000
    RET = 0x7B04C1
    CALC = DATA
    SPEC = DATA + 0x1000
    MODIFIER = DATA + 0x2000
    AGGREGATOR = DATA + 0x3000
    RECORD = DATA + 0x4000
    ATTACK = DATA + 0x5000
    PROJECTILE = DATA + 0x6000
    IMPACT = DATA + 0x7000
    HIT_WORD = DATA + 0x7100
    SBC = DATA + 0x7200
    FRAME = DATA + 0x8000
    KEY_RVA = 0x4484498
    KEY = 0x0000000400000D6A

    def __init__(self, image, sdk, registers, engine):
        self.regs = registers
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        for address, payload in ((self.BASE, image), (sdk.base, bytes(sdk.im))):
            self.vm.mem_map(address, (len(payload) + 4095) & ~4095)
            self.vm.mem_write(address, payload)
        for address, size in ((self.DATA, 0x10000), (self.STACK, 0x10000), (self.STOP, 0x1000)):
            self.vm.mem_map(address, size)
        self.sdk_entry = sdk.base + sdk.exports["powf"]
        self.put(self.BASE + 0x3095E38, self.sdk_entry)
        self.put(sdk.base + 0x1007D4, 0, "I")
        self.put(self.BASE + self.KEY_RVA, self.KEY)
        require(self.get(self.BASE + 0x31B9888) == self.BASE + 0x7B0370 and
                self.get(self.BASE + 0x31B9898) == self.BASE + 0x7CF380 and
                self.get(self.BASE + 0x3443710) == self.BASE + 0x7B02E0,
                "original ranged virtual method correspondence")
        self.captures = {}
        self.trace = []
        self.checkpoints = {}
        self.reads = []
        self.sdk_called = False
        self.last_native_word = None
        self.step_points = {at: (label, reg) for label, at, reg in STEPS}
        self.vm.hook_add(engine.UC_HOOK_CODE, self.on_instruction)

    def reg(self, name, value=None):
        reg = getattr(self.regs, "UC_X86_REG_" + name)
        if value is not None:
            self.vm.reg_write(reg, value)
        else:
            return self.vm.reg_read(reg)

    def put(self, address, value, dtype="Q"):
        self.vm.mem_write(address, struct.pack("<" + dtype, value))

    def get(self, address, dtype="Q"):
        return struct.unpack("<" + dtype, self.vm.mem_read(address, struct.calcsize(dtype)))[0]

    def word(self, register):
        return self.reg(register) & 0xFFFFFFFF

    def run(self, start, end=None, aligned=False):
        stack = self.STACK + (0x8000 if aligned else 0x8008)
        self.reg("RSP", stack)
        self.put(stack, self.STOP)
        self.reg("MXCSR", 0x1F80)
        target = self.BASE + end if end else self.STOP
        self.vm.emu_start(self.BASE + start, target, count=18000, timeout=500000)
        require(self.reg("RIP") == target, f"native stage {start:#x} missed endpoint")

    def on_instruction(self, _vm, address, _size, _user):
        at = address - self.BASE
        self.trace.append(at)
        if address == self.sdk_entry:
            self.sdk_called = True
        if at in self.step_points:
            label, reg = self.step_points[at]
            self.checkpoints[label] = self.word(reg)
        if at == self.RET:
            self.last_native_word = self.word("XMM0")
        if at == 0x3D4120:
            stack = self.reg("RSP")
            return_to = self.get(stack)
            index = len(self.reads)
            require(index < len(CAPTURES), "unexpected capture query")
            name, offset, return_rva, frame_offset = CAPTURES[index]
            require((self.reg("RCX"), self.reg("RDX"), self.reg("R8"), return_to) ==
                    (self.CALC, self.CALC + offset, self.SPEC, self.BASE + return_rva),
                    f"changed Native caller, descriptor or spec for {name}")
            output = self.get(stack + 0x28)
            expected = stack + 0x48 if frame_offset is None else self.reg("RBP") + frame_offset
            require(output == expected and self.STACK <= output < self.STACK + 0x10000 and
                    self.STACK <= self.reg("R9") < self.STACK + 0x10000, f"changed capture output or evaluation payload for {name}")
            self.put(output, self.captures[name], "I")
            self.reads.append({"attribute": name, "descriptorOffset": hex(offset), "returnRva": hex(return_rva)})
            self.reg("RAX", 1)
            self.reg("RSP", stack + 8)
            self.reg("RIP", return_to)

    def calculate_power(self, power_word):
        self.reg("RCX", self.SPEC)
        self.reg("XMM1", power_word)
        self.run(0x3C99EE, 0x3C99F9)
        require(self.get(self.SPEC + 0x298, "I") == power_word, "Native ItemPower spec write")
        self.reg("RDX", self.SPEC)
        self.run(0x7B02E0)
        scalar = self.word("XMM0")
        require(self.sdk_called and 0x2F46EE5 in self.trace and 0x3B4AC0 in self.trace,
                "missing spec read, native trampoline or SDK powf entry")

        self.reg("RCX", self.MODIFIER)
        self.run(0x400BF0)
        require((self.get(self.MODIFIER + 0x110, "I"), self.get(self.MODIFIER + 0x130, "I"),
                 self.get(self.MODIFIER + 0x150, "I"), self.get(self.MODIFIER + 0x170)) == (ONE, 0, 0, 0),
                "changed custom coefficient, pre/post value or final curve defaults")
        self.reg("RSI", self.MODIFIER)
        self.reg("RBP", self.FRAME)
        self.reg("XMM7", scalar)
        self.reg("XMM8", power_word)
        self.run(0x3A9FBD, 0x3AA055, aligned=True)
        modifier = self.word("XMM6")
        require(modifier == scalar and all(at in self.trace for at in (0x3A9FE3, 0x3A9FFA, 0x3AA018, 0x1EEE9B8)),
                "default Native custom scaling paths")
        self.reg("XMM0", modifier)
        self.reg("EDX", 1)
        self.reg("R8D", 1)
        self.run(0x3D2510)
        stacked = self.word("XMM0")
        self.vm.mem_write(self.AGGREGATOR + 0x10, struct.pack("<Qii", self.RECORD, 1, 1))
        self.put(self.RECORD + 0x10, stacked, "I")
        self.put(self.RECORD + 0x21, 1, "B")
        self.reg("RCX", self.AGGREGATOR)
        self.reg("XMM1", ONE)
        self.run(0x3D30E0)
        q = self.word("XMM0")
        require(all(at in self.trace for at in (0x3D3164, 0x3D316A, 0x3D316F, 0x3D31CE)),
                "single qualified multiplicative record or channel return was not visited")
        model_m = add(0, mul(ONE, add(0, scalar)))
        model_s = add(mul(ONE, add(model_m, ONE ^ SIGN)), ONE)
        require((modifier, stacked, q) == (model_m, model_s, add(add(ONE, model_s), ONE ^ SIGN)),
                "independent Power effect arithmetic mismatch")
        return scalar, stacked, q

    def set_post_event_damage(self, mode, config):
        damage, factor, charge, _ = config
        self.put(self.ATTACK + 0x3F8, charge, "I")
        self.put(self.ATTACK + 0x404, factor, "I")
        self.reg("R13B", int(mode == "charged"))
        self.reg("R14", self.ATTACK)
        self.reg("RSI", self.PROJECTILE)
        self.run(0xA19774, 0xA1977C)
        self.run(0xA19894, 0xA198B8)
        self.reg("RDI", self.PROJECTILE)
        self.run(0x823589, 0x823593)
        self.put(self.PROJECTILE + 0x3FC, damage, "I")
        self.put(self.PROJECTILE + 0xC20, 0, "B")
        self.run(0x83B7A8, 0x83B88D, aligned=True)
        require(0x83B867 in self.trace and 0x83B7D8 not in self.trace, "unexpected water branch")
        hit = self.get(self.reg("RSP") + 0x70, "I")

        # A caller-supplied existing hash entry represents the same resolved
        # runtime FName for both authenticated writer and reader.
        self.put(self.SPEC + 0x1E0, self.SBC)
        self.put(self.SPEC + 0x1E8, 1, "I")
        self.put(self.SPEC + 0x218, 0, "I")
        self.put(self.SPEC + 0x228, 1, "I")
        self.put(self.SBC, self.KEY)
        self.put(self.SBC + 0xC, -1, "i")
        self.put(self.HIT_WORD, hit, "I")
        self.put(self.IMPACT + 8, self.HIT_WORD)
        self.reg("RCX", self.IMPACT)
        self.reg("RDX", self.SPEC)
        self.run(0x82F7A0, 0x82F7E7)
        require(self.get(self.SBC + 8, "I") == hit ^ SIGN and 0x3CA102 in self.trace,
                "signed damage was not written through the original set-by-caller map")
        return hit

    def compare(self, case, config, power_words):
        self.trace.clear()
        self.checkpoints.clear()
        self.reads.clear()
        self.sdk_called = False
        self.last_native_word = None
        request = case["input"]
        mode = request["mode"]
        require(mode in config[3] and all(request[key] == value for key, value in INPUTS.items()), "not scoped")
        item = int(request["internalPowerBits"], 16)
        require(item in power_words, "holdout Power is outside the reviewed provider set")
        captured = {key: int(word, 16) for key, word in request["attributes"].items()}
        require(set(captured) == {item[0] for item in CAPTURES} - {"RangedAttackItemPowerFactor"},
                "holdout is not seven captured words")
        require(all(known_normal(word) and (not word & SIGN or word == SIGN) for word in captured.values()),
                "holdout effective attribute is outside the declared representation")
        h = self.set_post_event_damage(mode, config)
        scalar, stacked, q = self.calculate_power(item)
        require((scalar, q) == power_words[item], "published exact provider table word drift")
        self.captures = {**captured, "RangedAttackItemPowerFactor": q}
        self.put(self.CALC, self.BASE + 0x31B9648)
        self.reg("RCX", self.CALC)
        self.reg("RDX", self.SPEC)
        self.run(0x7B0370)
        word = self.word("XMM0")
        expected_h, expected = calculate_independently(mode, config, captured, q)
        require(h == expected_h and self.checkpoints == expected and self.last_native_word == word == expected["takeRange"],
                f"independent path checkpoint or return mismatch: {case['id']}")
        require(len(self.reads) == len(CAPTURES) and 0x3B51B1 in self.trace and 0x3B51BF not in self.trace
                and 0x3B0B9F in self.trace, "actual registered capture and matching map reader paths")
        return word, {
            "id": case["id"], "mode": mode, "hitBaselineBits": hex_word(h),
            "nativeScalarBits": hex_word(scalar), "nativeStackedBits": hex_word(stacked), "nativeEffectiveQBits": hex_word(q),
            "checkpoints": {name: hex_word(value) for name, value in self.checkpoints.items()},
            "captureReads": self.reads.copy(), "instructionTraceSha256": digest(" ".join(map(hex, self.trace)).encode()),
        }


def known_normal(word):
    abs_word = word & MAX_ABS
    return abs_word == 0 or 0x00800000 <= abs_word < INF


def run_all(options):
    image, profiles, source = authenticate(options)
    sys.path[:0] = [str(STUDY), str(options.local_root / "phase6.8/native-stage2/tools")]
    from pe_math import PE, import_checksum
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "unexpected x64 engine version")
    sdk = PE(options.sdk_root / "ucrtbase.dll")
    forwarder = PE(options.sdk_root / "api-ms-win-crt-math-l1-1-0.dll")
    require(sdk.sha256 == source["referenceUcrt"] and forwarder.sha256 == source["referenceCrtForwarder"]
            and sdk.exports["powf"] == 0x34630 and forwarder.exports["powf"] == "ucrtbase.powf"
            and import_checksum("powf") == 0xC6B8F5FD, "reference provider export or forwarder drift")
    for at, next_rva in ((0x7AF543, 0x7AF54A), (0x82F7D8, 0x82F7DF)):
        require(next_rva + struct.unpack_from("<i", image, at + 3)[0] == Native.KEY_RVA,
                "writer and reader no longer use the same authentic damage key slot")
    established = json.loads((STUDY / "evidence.json").read_bytes())
    for span in established["nativeSpans"]:
        start, end = int(span["start"], 16), int(span["end"], 16)
        require(digest(image[start:end]) == span["sha256"], f"prior Native span drift: {span['role']}")
    for pointer in established["pointers"]:
        at, target = int(pointer["rva"], 16), int(pointer["target"], 16)
        require(struct.unpack_from("<Q", image, at)[0] == Native.BASE + target, "prior Native pointer drift")
    legacy = json.loads((STUDY / "verification.json").read_bytes())["completePowerCases"]
    power_words = {}
    for row in legacy:
        x, scalar, q = (int(row[k], 16) for k in ("itemPowerBits", "scalarBits", "effectiveQBits"))
        require(power_words.setdefault(x, (scalar, q)) == (scalar, q), "conflicting exact Power row")
    require(len(legacy) == 269 and len(power_words) == 268, "previously reviewed exact Power set changed")
    runner = Native(image, sdk, x86_const, unicorn)
    power_start = utc_now()
    verified_power_rows = []
    for x, expected in power_words.items():
        runner.trace.clear()
        runner.sdk_called = False
        scalar, stacked, q = runner.calculate_power(x)
        require((scalar, q) == expected, f"reviewed Power table mismatch at {x:08x}")
        verified_power_rows.append(struct.pack(">IIII", x, scalar, stacked, q))
    power_result = {
        "startedAt": power_start, "verifiedAt": utc_now(),
        "referenceRows": len(legacy), "nativeUniqueWordsVerified": len(verified_power_rows),
        "wordTraceFormat": "concatenated big endian records (ItemPower, scalar, stacked modifier, effective Q)",
        "wordTraceSha256": digest(b"".join(verified_power_rows)),
    }
    print("full reference provider table", len(legacy), len(verified_power_rows), flush=True)
    to_write = {}
    for weapon, holdout_hash in HOLDOUTS.items():
        raw = (HERE / f"{weapon}-magnitude-holdout.json").read_bytes()
        require(digest(raw) == holdout_hash, "frozen holdout digest")
        frozen = json.loads(raw)
        scope = {key: frozen[key] for key in ("rangedId", "gameVersion", "build", "platform", "context")}
        require(list(scope.values()) == [weapon, VERSION, BUILD, PLATFORM, CONTEXT]
                and frozen["frozenAt"] == FROZEN_AT, "frozen scope or time")
        started = utc_now()
        outputs, trace, rejected = [], [], []
        claim = f"ranged.{weapon}.single-projectile-custom-magnitude"
        for case in frozen["nativeCases"]:
            require(case["claim"] == claim, "frozen claim binding")
            bits, diagnostic = runner.compare(case, profiles[weapon], power_words)
            require(all(known_normal(int(word, 16)) for word in diagnostic["checkpoints"].values()),
                    f"unsupported intermediate in known row {case['id']}")
            outputs.append({"id": case["id"], "claim": claim, "terminal": TERMINAL, "bits": hex_word(bits)})
            trace.append(diagnostic)
        for case in frozen["guardCases"]:
            require(case["claim"] == claim, "frozen guard claim binding")
            if not case.get("observeNative"):
                continue
            bits, diagnostic = runner.compare(case, profiles[weapon], power_words)
            require(not known_normal(int(diagnostic["checkpoints"]["damage"], 16)), "negative-control range branch was not reached")
            rejected.append({"terminalBits": hex_word(bits), "state": "unsupported", **diagnostic})
        to_write[weapon] = {
            "schemaVersion": 1, **scope, "verifier": VERIFIER, "startedAt": started, "verifiedAt": utc_now(),
            "holdoutFrozenAt": FROZEN_AT, "holdoutSha256": holdout_hash, "oracleSha256": digest(Path(__file__).read_bytes()),
            "sourceSha256": source, "outputs": outputs, "nativeExecution": trace, "nativeArithmeticGuards": rejected,
            "authenticCalculationVirtualReturnRva": "0x7b04c1", "provider": INPUTS["provider"],
            "referenceProviderTableReplay": power_result,
        }
        print(weapon, len(outputs), len(frozen["guardCases"]), len(rejected), flush=True)
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for weapon, result in to_write.items():
        path = options.output_dir / f"{weapon}-magnitude-oracle-result.json"
        with path.open("x") as output:
            output.write(json.dumps(result, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ("index", "manifest", "local-root", "sdk-root", "output-dir"):
        parser.add_argument(f"--{field}", required=True, type=Path)
    parser.set_defaults(write_authentication=False)
    run_all(parser.parse_args())


if __name__ == "__main__":
    main()
