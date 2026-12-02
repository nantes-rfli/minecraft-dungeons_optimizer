#!/usr/bin/env python3
"""Replay original bounded x64 primary Lunge paths and verify frozen signed return words."""

import argparse
import json
from pathlib import Path
import re
import runpy
import struct
import sys

HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
SRC = runpy.run_path(str(HERE / "melee-primary-lunge-sources.py"))
AUTH = runpy.run_path(str(NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py"))
require, digest, authenticate = (SRC[key] for key in ("require", "digest", "authenticate"))
Base, utc_now, hex_word, known_normal, add, mul = (AUTH[key] for key in
    ("Native", "utc_now", "hex_word", "known_normal", "add", "mul"))
VERSION, BUILD, PLATFORM = (SRC[key] for key in ("VERSION", "BUILD", "PLATFORM"))
SIGN, ONE = AUTH["SIGN"], AUTH["ONE"]
HOLDOUTS = {
    "soul-knife": "7a60707fb7d0992744783084fdd2288c6337b57f3f6ed96a51f820e8e1d61e9a",
    "eternal-knife": "c484e59b0ee301aa4ad6c7dd65d78edac26423f31d99d7c5aeea039eb3b6dcfd",
}
FROZEN_AT = "2026-12-01T13:09:52Z"
CONTEXT = "windows-x64-soul-knife-ordinary-primary-lunge"
TERMINAL = "melee-signed-custom-magnitude-return"
VERIFIER = "Codex ranged_magnitude_native_oracle"
PROVIDER = AUTH["INPUTS"]["provider"]
POWER = AUTH["INPUTS"]["powerEffect"]
ATTACKS = {"soul-knife": "ordinary-primary-lunge-no-damage-rewrite",
           "eternal-knife": "ordinary-primary-lunge-siphon-no-proc-no-damage-rewrite"}
CAPTURES = tuple((name, offset, ret, output) for name, (_, offset, ret, output)
                 in zip(("DifficultyDealDamageMultiplier", "DealDamageMul", "DamageMultiplier", "TakeDamageMultiplier",
                         "MeleeAttackDamageIncrease", "MeleeAttackDamageMultiplier", "MeleeAttackItemPowerFactor",
                         "TakeMeleeDamageMultiplier"), AUTH["CAPTURES"], strict=True))
ATTRIBUTES = tuple(name for name, _, _, _ in CAPTURES if name != "MeleeAttackItemPowerFactor")
STEPS = tuple(({"ranged": "melee", "takeRange": "takeMelee"}.get(label, label), rva, reg)
              for label, rva, reg in AUTH["STEPS"])


def independent(hit, values, q):
    words = {"signedHit": hit ^ SIGN, "signedIncrease": values["MeleeAttackDamageIncrease"] ^ SIGN}
    words["sum"] = current = add(words["signedHit"], words["signedIncrease"])
    for label, factor in (("take", values["TakeDamageMultiplier"]), ("damage", values["DamageMultiplier"]),
                          ("deal", values["DealDamageMul"]), ("difficulty", values["DifficultyDealDamageMultiplier"]),
                          ("power", q), ("melee", values["MeleeAttackDamageMultiplier"]),
                          ("takeMelee", values["TakeMeleeDamageMultiplier"])):
        words[label] = current = mul(current, factor)
    return words


class Native(Base):
    SPEC = Base.STACK + 0x5C80
    ITEM = Base.DATA + 0x9000
    COMPONENT = Base.DATA + 0x9800
    SOURCE_ROW = Base.DATA + 0xA000
    VARIANT = Base.DATA + 0xA200
    TARGET = Base.DATA + 0xA400
    OWNER = Base.DATA + 0xA600
    ASC = Base.DATA + 0xA800
    ASC_TABLE = Base.DATA + 0xB000
    ASC_GETTER = Base.STOP + 0x20
    CLASS_MELEE = Base.DATA + 0xB800
    CLASS_EFFECT = Base.DATA + 0xB900
    ORDINARY_CLASS = Base.DATA + 0xBA00
    CARRIER = Base.DATA + 0xBB00
    ORDINARY_CDO = Base.DATA + 0xBB80
    BONE_CONTEXT = Base.DATA + 0xBC00
    GEAR_CLASS = Base.DATA + 0xBD00
    ENCHANT = Base.DATA + 0xC000
    RNG = Base.DATA + 0xC800
    ENCHANT_CLEANUP = Base.DATA + 0xC820
    ENCHANT_CATALOG = Base.DATA + 0xD000
    ENCHANT_ENTRY = Base.DATA + 0xD200
    ENCHANT_INSTALLED = Base.DATA + 0xD400
    GEAR = Base.DATA + 0xD600
    EFFECT_CONTEXT = Base.DATA + 0xD900
    CALC_CLASS = Base.DATA + 0xDA00

    def __init__(self, image, sdk, registers, engine):
        super().__init__(image, sdk, registers, engine)
        self.step_points = {at: (label, reg) for label, at, reg in STEPS}
        self.bound = []
        self.put(self.ASC, self.ASC_TABLE)
        self.put(self.ASC_TABLE + 0x5B0, self.ASC_GETTER)
        self.put(self.BASE + 0x450A960, self.CLASS_MELEE)
        self.put(self.BASE + 0x450A870, self.ORDINARY_CLASS)
        self.put(self.BASE + 0x4475898, self.CLASS_EFFECT)
        self.put(self.BASE + 0x44FFD98, self.GEAR_CLASS)
        self.put(self.BASE + 0x4503208, self.CALC_CLASS)
        self.put(self.ITEM + 0x10, self.CLASS_MELEE)
        self.put(self.CLASS_MELEE + 0x30, self.CARRIER)
        self.put(self.CARRIER, self.CLASS_MELEE + 0x30)
        self.put(self.CARRIER + 8, self.CLASS_EFFECT + 0x30)
        self.put(self.CARRIER + 16, self.GEAR_CLASS + 0x30)
        self.put(self.CLASS_EFFECT + 0x38, 1, "I")
        self.put(self.GEAR_CLASS + 0x38, 2, "I")
        self.put(self.ORDINARY_CLASS + 0xF8, self.ORDINARY_CDO)
        self.put(self.ORDINARY_CDO + 0x10, self.ORDINARY_CLASS)
        self.put(self.ORDINARY_CLASS + 0x30, self.CARRIER)
        self.put(self.ORDINARY_CLASS + 0x38, 1, "I")
        self.put(self.GEAR + 0x10, self.GEAR_CLASS)
        self.put(self.GEAR_CLASS + 0x30, self.CARRIER)
        self.put(self.ENCHANT + 0x108, self.GEAR)
        self.put(self.GEAR + 0x19C, 0x0E, "B")
        self.put(self.EFFECT_CONTEXT, self.OWNER)

    def accept_selected_variant(self):
        stack = self.STACK + 0x6000
        self.reg("RSP", stack)
        self.reg("MXCSR", 0x1F80)
        target = self.BASE + 0x9CD17C
        self.vm.emu_start(self.BASE + 0x9D1491, target, count=256, timeout=500000)
        require(self.reg("RIP") == target, "selected row did not reach the original hit event")

    def ret(self, name, value=None):
        if value is not None:
            self.reg("RAX", value)
        stack = self.reg("RSP")
        self.bound.append({"operation": name, "returnRva": hex(self.get(stack) - self.BASE)})
        self.reg("RSP", stack + 8)
        self.reg("RIP", self.get(stack))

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
        stack = self.reg("RSP")
        if at == 0x3D4120:
            require(len(self.reads) < len(CAPTURES), "unexpected resolved capture query")
            name, offset, return_rva, frame_offset = CAPTURES[len(self.reads)]
            require((self.reg("RCX"), self.reg("RDX"), self.reg("R8"), self.get(stack)) ==
                    (self.CALC, self.CALC + offset, self.SPEC, self.BASE + return_rva), f"capture identity {name}")
            output = self.get(stack + 0x28)
            expected = stack + 0x48 if frame_offset is None else self.reg("RBP") + frame_offset
            require(output == expected and self.STACK <= output < self.STACK + 0x10000 and
                    self.STACK <= self.reg("R9") < self.STACK + 0x10000, f"capture output/evaluation {name}")
            self.put(output, self.captures[name], "I")
            self.reads.append({"attribute": name, "descriptorOffset": hex(offset), "returnRva": hex(return_rva)})
            self.ret("resolved capture", 1)
        elif at in (0x948370, 0x6E7A50):
            rcx, caller = self.reg("RCX"), self.get(stack) - self.BASE
            allocator = {
                0x9F6777: (self.COMPONENT + 0x1E0, self.VARIANT),
                0x172D8C: (stack + 8 + 0x50, self.ENCHANT_ENTRY),
                0xB673E5: (self.ENCHANT_CATALOG + 0x70, self.ENCHANT_INSTALLED),
            }
            require(caller in allocator and (rcx, self.reg("EDX")) == (allocator[caller][0], 1), "one record backing allocation")
            self.put(rcx, allocator[caller][1])
            self.put(rcx + 12, 1, "I")
            self.ret("one row backing allocation")
        elif at == 0x2F46E2B:
            parameters = (self.reg("RCX"), self.reg("RDX"), self.reg("R8"))
            require(parameters in ((self.VARIANT, self.SOURCE_ROW, 0xB0),
                                   (self.ENCHANT_INSTALLED, self.ENCHANT_ENTRY, 0x14)), "original bounded transfer arguments")
            dest, source, length = parameters
            self.vm.mem_write(dest, bytes(self.vm.mem_read(source, length)))
            self.ret("memory copy import", dest)
        elif at == 0xFE6E30:
            require(self.reg("RCX") == self.ENCHANT_ENTRY and self.get(stack) == self.BASE + 0xB6740D, "fixed-entry transfer cleanup")
            self.ret("backing allocation release")
        elif at == 0x1254BA0:
            require((self.get(stack) - self.BASE, self.reg("RDX"), self.reg("RCX")) ==
                    (0x9EF4B0, self.ITEM, self.COMPONENT + 0x248), "item identity through weak object binding")
            self.put(self.reg("RCX"), self.ITEM)
            self.ret("resolved item object handle")
        elif address == self.ASC_GETTER:
            require(self.reg("RCX") == self.ASC and self.get(stack) == self.BASE + 0x9BEFEA, "ordinary effect owner ASC")
            self.vm.mem_write(self.reg("RDX"), struct.pack("<QQQ", self.BASE + 0x30CB1F8, self.EFFECT_CONTEXT, 0))
            self.ret("ordinary ASC effect context", self.reg("RDX"))
        elif at == 0x3A0BA0:
            require((self.reg("RCX"), self.reg("RDX"), self.reg("R8"), self.get(stack)) ==
                    (self.SPEC, self.ORDINARY_CDO, stack + 8 + 0x40, self.BASE + 0x9BF05A),
                    "ordinary effect class/CDO, Native caller, context, and spec")
            require(self.get(self.reg("R8") + 8) == self.EFFECT_CONTEXT and
                    self.get(self.EFFECT_CONTEXT) == self.OWNER, "same ordinary spec context and source")
            self.put(self.SPEC + 0x288, self.EFFECT_CONTEXT)
            self.put(self.SPEC + 0x290, 0)
            self.put(self.SPEC + 0x1E0, self.SBC)
            self.put(self.SPEC + 0x1E8, 1, "I")
            self.put(self.SPEC + 0x218, 0, "I")
            self.put(self.SPEC + 0x228, 1, "I")
            self.put(self.SBC, self.KEY)
            self.put(self.SBC + 8, 0x42F7E000, "I")
            self.put(self.SBC + 0xC, -1, "i")
            self.ret("resolved existing ordinary spec and same-key map")
        elif at == 0xAF6440:
            require(self.reg("RCX") == self.GEAR and self.get(stack) == self.BASE + 0xA64E1D,
                    "same equipped melee actor for Soul Siphon eligibility")
            self.ret("resolved equipped melee item type", self.GEAR)

    def select_and_write(self, data):
        item_word, splash_word = (int(data[name]["bits"], 16) for name in ("damage", "splash"))
        self.put(self.ITEM + 0x208, self.ITEM)
        self.vm.mem_write(self.ITEM + 0x508, struct.pack("<Qii", self.SOURCE_ROW, 1, 1))
        self.vm.mem_write(self.SOURCE_ROW, bytes(0xB0))
        self.put(self.SOURCE_ROW + 8, self.OWNER)
        self.put(self.SOURCE_ROW + 0x30, 0, "B")
        self.put(self.SOURCE_ROW + 0x54, item_word, "I")
        self.put(self.SOURCE_ROW + 0x60, splash_word, "I")
        self.put(self.SOURCE_ROW + 0x80, self.TARGET)
        self.reg("RBP", self.ITEM)
        self.reg("RBX", self.COMPONENT)
        self.run(0x9EF471, 0x9EF4C3, aligned=True)
        require(self.get(self.COMPONENT + 0x1E0) == self.VARIANT and
                self.get(self.COMPONENT + 0x1E8, "I") == 1 and self.get(self.COMPONENT + 0x1F4, "I") == 0,
                "own one-row attack component and Native selected index")
        self.reg("RBX", self.COMPONENT)
        self.reg("R13D", self.get(self.COMPONENT + 0x1F4, "I"))
        self.run(0x9D0BC7, 0x9D0BD8, aligned=True)
        require(self.reg("RSI") == self.VARIANT, "Native index uses copied row")
        self.reg("RBP", self.FRAME)
        self.run(0x9D13D9, 0x9D1445, aligned=True)
        self.accept_selected_variant()
        native_frame = self.reg("RBP")
        require(self.get(native_frame - 0x80) == self.FRAME + 0x50 and self.get(native_frame - 0x5C, "I") == 0,
                "original event holds the copied primary index and row")
        require(native_frame + 0x3E0 == self.SPEC, "original ordinary hit spec slot")
        self.put(native_frame - 0x68, self.TARGET)
        self.reg("R15", self.TARGET)
        self.run(0x9CD5BE, 0x9CD5C7, aligned=True)
        require(self.word("XMM12") == SIGN, "original sign mask")
        self.run(0x9CD8D3, 0x9CDA2D, aligned=True)
        hit = self.word("XMM8")
        require(hit == item_word and 0x9CDA25 in self.trace and 0x9CDA27 not in self.trace,
                "original protected primary load and same-target branch")
        self.put(native_frame + 0x110, self.ASC)
        self.reg("RBX", self.OWNER)
        self.reg("R13", self.OWNER)
        self.run(0x9CDAA0, 0x9BF0B9, aligned=True)
        require(self.get(self.SBC + 8, "I") == hit ^ SIGN and 0x3CA102 in self.trace and
                0x9BF036 in self.trace and 0x9BF03C not in self.trace,
                "original ordinary effect class and same-key signed writer")
        return hit

    def eternal_no_proc(self, chance):
        self.reg("RBP", self.FRAME)
        self.run(0x172C95, 0x172CCC, aligned=True)
        catalog_stack = self.reg("RSP")
        require(self.get(catalog_stack + 0x78, "B") == 0x16 and self.get(catalog_stack + 0x7C, "I") == 1,
                "original fixed catalog ID/Tier")
        self.run(0x172D6E, 0x172D9F, aligned=True)
        self.reg("RAX", self.ENCHANT_CATALOG)
        self.run(0x172DD8, 0x172DE5, aligned=True)
        require(self.get(self.ENCHANT_CATALOG + 0x78, "I") == 1 and self.get(self.ENCHANT_INSTALLED, "B") == 0x16 and
                self.get(self.ENCHANT_INSTALLED + 4, "I") == 1, "original single installed Soul Siphon I")
        self.reg("RBX", self.ENCHANT)
        self.run(0xA98975, 0xA989EB, aligned=True)
        require(self.get(self.ENCHANT + 0x1DC, "B") == 0x16 and self.get(self.ENCHANT + 0x200, "I") == 0x3D4CCCCD,
                "original USoulSiphon identity and ctor default")
        self.put(self.ENCHANT + 0x1D8, self.get(self.ENCHANT_INSTALLED + 4, "I"), "I")
        self.put(self.ENCHANT + 0x200, chance, "I")

        self.put(self.RNG + 4, 1, "I")
        before = bytes(self.vm.mem_read(self.SBC, 0x10))
        self.reg("RCX", self.ENCHANT)
        self.reg("R9", self.OWNER)
        initial_sp = self.STACK + 0x8008
        self.put(initial_sp + 0x40, self.RNG)
        self.put(initial_sp + 0x48, self.ENCHANT_CLEANUP)
        callback = self.get(self.get(self.ENCHANT) + 0x3D8) - self.BASE
        require(callback == 0xAB65D0, "original Soul Siphon event vtable entry")
        self.run(callback)
        require(all(at in self.trace for at in (0xA64E25, 0xAB65FE, 0xAC93D8, 0xAC940A, 0xAC9411, 0xAC965D, 0xAC9674)) and
                0xAC9417 not in self.trace, "actual Soul Siphon event took the ordinary no-proc branch")
        require(bytes(self.vm.mem_read(self.SBC, 0x10)) == before and self.get(self.RNG + 4, "I") == 0x41CCE7A0,
                "same-key map preserved across original no-proc dispatch")
        return {"tier": 1, "fixedId": "16", "chanceBits": hex_word(chance), "seedBefore": "00000001",
                "seedAfter": hex_word(self.get(self.RNG + 4, "I")), "branchRva": "0xac965d", "signedWordPreserved": True}

    def compare(self, scope, case, values, power_words, chance):
        self.trace.clear()
        self.checkpoints.clear()
        self.reads.clear()
        self.bound.clear()
        self.sdk_called = False
        self.last_native_word = None
        request = case["input"]
        require(request["attack"] == ATTACKS[scope] and request["provider"] == PROVIDER and request["powerEffect"] == POWER,
                "frozen accepted ordinary primary-event scope")
        item = int(request["internalPowerBits"], 16)
        require(item in power_words, "frozen exact Power word")
        attrs = request["attributes"]
        require(set(attrs) == set(ATTRIBUTES) and all(re.fullmatch(r"[0-9a-f]{8}", word) for word in attrs.values()),
                "seven exact capture words")
        captured = {key: int(word, 16) for key, word in attrs.items()}
        require(all(known_normal(word) and (not word & SIGN or word == SIGN) for word in captured.values()),
                "effective nonnegative normals or signed zeros")
        hit = self.select_and_write(values)
        siphon = self.eternal_no_proc(chance) if scope == "eternal-knife" else None
        scalar, stacked, q = self.calculate_power(item)
        require((scalar, q) == power_words[item], "official SDK exact Power entry")
        self.captures = {**captured, "MeleeAttackItemPowerFactor": q}
        self.run(0x9C7276, 0x9C727B, aligned=True)
        require(self.reg("RAX") == self.CALC_CLASS, "ordinary effect selects the Melee calculator class")
        self.reg("R12", self.CALC)
        self.run(0x7A2000, 0x7A200B)
        self.reg("RCX", self.CALC)
        self.reg("RDX", self.SPEC)
        self.run(self.get(self.get(self.CALC) + 0x240) - self.BASE)
        expected = independent(int(values["damage"]["bits"], 16), captured, q)
        require(self.checkpoints == expected and self.last_native_word == self.word("XMM0") == expected["takeMelee"],
                f"independent checkpoints and Native return {case['id']}")
        require(len(self.reads) == len(CAPTURES) and 0x3B51B1 in self.trace and 0x3B51BF not in self.trace,
                "matching Native same-key read")
        return self.last_native_word, {
            "id": case["id"], "hitBaselineBits": hex_word(hit), "nativeScalarBits": hex_word(scalar),
            "nativeStackedBits": hex_word(stacked), "nativeEffectiveQBits": hex_word(q),
            "checkpoints": {label: hex_word(word) for label, word in self.checkpoints.items()},
            "captureReads": self.reads.copy(), "externalBindings": self.bound.copy(),
            **({"soulSiphon": siphon} if siphon else {}),
            "instructionTraceSha256": digest(" ".join(map(hex, self.trace)).encode()),
        }


def verify_image(image):
    base = Native.BASE
    bindings = (
        ("MeleeModDamageCalculation", 0xEC70AF),
        ("MeleeDamageGameplayEffect", 0xF325DF),
        ("MeleeDamageItemPowerGameplayEffect", 0xF1AFCF),
        ("ItemPowerMeleeDamageModCalculation", 0xF1BA0F),
        ("MeleeAttackDamageIncrease", 0x7A240C),
        ("MeleeAttackDamageMultiplier", 0x7C49D2),
        ("MeleeAttackItemPowerFactor", 0x7C4B52),
        ("TakeMeleeDamageMultiplier", 0x7A239D),
        ("DifficultyDealDamageMultiplier", 0x7B23B2),
        ("DealDamageMul", 0x7B21E2),
        ("DamageMultiplier", 0x797ABF),
        ("TakeDamageMultiplier", 0x7BC532),
    )
    records = {}
    for name, at in bindings:
        require(image[at:at + 3] == b"\x48\x8d\x15", "changed Native name reference")
        resolved = at + 7 + struct.unpack_from("<i", image, at + 3)[0]
        expected = (name + "\0").encode("utf-16le")
        require(image[resolved:resolved + len(expected)] == expected, "original Native descriptor " + name)
        records[name] = {"referenceRva": hex(at), "stringRva": hex(resolved)}
    for at, target in ((0x9CDACC, Native.KEY_RVA), (0x7AF543, Native.KEY_RVA),
                       (0x7A2000, 0x31B9648), (0xEC70D3, 0xEC8EF0), (0xF1BA33, 0xF1D990),
                       (0xF1D9A9, 0x34434D0)):
        require(at + 7 + struct.unpack_from("<i", image, at + 3)[0] == target, "Native binding reference")
    for at, target in ((0x9C7276, 0xEC7070), (0x7A1884, 0x7C4AF0), (0x7A1768, 0xF1B9D0),
                       (0x9EF4B3, 0xB52C90), (0x9EF4BE, 0x9F6660),
                       (0x9D149F, 0x9CD100), (0x9CDAE1, 0x9BEFA0), (0x9BEFED, 0xF325A0),
                       (0x9BF0B4, 0x3CA070), (0x7AF54D, 0x3B5140), (0xAB65FE, 0xAC93B0)):
        require(image[at] == 0xE8 and at + 5 + struct.unpack_from("<i", image, at + 1)[0] == target, "Native caller binding")
    for at, target in ((0x31B9888, 0x7B0370), (0x31B9898, 0x7CF380), (0x3443710, 0x7B02E0),
                       (0x32AC798 + 0x3D8, 0xAB65D0)):
        require(struct.unpack_from("<Q", image, at)[0] == base + target, "original Native vtable slot")
    chance_property = struct.unpack_from("<Q", image, 0x34A4B60)[0] - base
    chance_name = struct.unpack_from("<Q", image, chance_property)[0] - base
    require(chance_property == 0x4271270 and image[chance_name:chance_name + 14] == b"TriggerChance\0" and
            struct.unpack_from("<I", image, chance_property + 0x24)[0] == 0x200,
            "generated Soul Siphon TriggerChance property and original proc operand agree")
    records["SoulSiphon.TriggerChance"] = {"propertyRva": hex(chance_property), "offset": "0x200"}
    return records


def main(options):
    image, source_read, source = authenticate(options)
    descriptors = verify_image(image)
    study = NATIVE / "ranged-final-20261101"
    sys.path[:0] = [str(study), str(options.local_root / "phase6.8/native-stage2/tools")]
    from pe_math import PE, import_checksum
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "x64 emulation engine version")
    sdk = PE(options.sdk_root / "ucrtbase.dll")
    forwarder = PE(options.sdk_root / "api-ms-win-crt-math-l1-1-0.dll")
    require((sdk.sha256, forwarder.sha256) == (source["referenceUcrt"], source["referenceCrtForwarder"]) and
            sdk.exports["powf"] == 0x34630 and forwarder.exports["powf"] == "ucrtbase.powf" and
            import_checksum("powf") == 0xC6B8F5FD, "authentic SDK export and forwarder")
    table = json.loads((study / "verification.json").read_bytes())["completePowerCases"]
    power = {}
    for row in table:
        key, scalar, q = (int(row[name], 16) for name in ("itemPowerBits", "scalarBits", "effectiveQBits"))
        require(power.setdefault(key, (scalar, q)) == (scalar, q), "conflicting exact Power word")
    require(len(table) == 269 and len(power) == 268, "pinned exact Q domain")
    runner = Native(image, sdk, x86_const, unicorn)
    power_start = utc_now()
    serialized = []
    for key, expected in power.items():
        runner.trace.clear()
        runner.sdk_called = False
        scalar, stacked, q = runner.calculate_power(key)
        require((scalar, q) == expected, f"reference provider replay mismatch {key:08x}")
        serialized.append(struct.pack(">IIII", key, scalar, stacked, q))
    replay = {"startedAt": power_start, "verifiedAt": utc_now(), "referenceRows": len(table),
              "nativeUniqueWordsVerified": len(serialized), "wordTraceSha256": digest(b"".join(serialized)),
              "wordTraceFormat": "concatenated big-endian ItemPower, scalar, stacked, effective Q words"}
    chance = int(source_read["soulSiphon"]["chance"]["bits"], 16)
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for item, expected_hash in HOLDOUTS.items():
        holdout = (HERE / (item + "-primary-lunge-holdout.json")).read_bytes()
        require(digest(holdout) == expected_hash, "frozen holdout digest")
        frozen = json.loads(holdout)
        scope = {key: frozen[key] for key in ("meleeId", "gameVersion", "build", "platform", "context")}
        require(list(scope.values()) == [item, VERSION, BUILD, PLATFORM, CONTEXT] and frozen["frozenAt"] == FROZEN_AT,
                "scope or freeze time")
        claim = f"melee.{item}.ordinary-primary-lunge-custom-magnitude"
        started = utc_now()
        outputs, native, guards = [], [], []
        for case in frozen["nativeCases"]:
            require(case["claim"] == claim, "frozen claim")
            word, result = runner.compare(item, case, source_read["resolved"][item], power, chance)
            require(all(known_normal(int(value, 16)) for value in result["checkpoints"].values()),
                    f"known arithmetic checkpoint is outside scoped range {case['id']}")
            if case["id"].endswith("-N10"):
                require(word == SIGN and int(result["checkpoints"]["melee"], 16) & (SIGN - 1),
                        "nonzero input rounded to negative zero at the last multiply")
            outputs.append({"id": case["id"], "claim": claim, "terminal": TERMINAL, "bits": hex_word(word)})
            native.append(result)
        for case in frozen["guardCases"]:
            require(case["claim"] == claim, "frozen guard claim")
            if case.get("observeNative"):
                word, result = runner.compare(item, case, source_read["resolved"][item], power, chance)
                failure = case["observeNative"]
                invalid = int(result["checkpoints"]["damage"], 16) & (SIGN - 1)
                require((failure == "overflow" and invalid == 0x7F800000) or
                        (failure == "subnormal" and 0 < invalid < 0x00800000), f"missing diagnostic at {failure}")
                guards.append({"terminalBits": hex_word(word), "state": "unsupported", **result})
        require(len(outputs) == 10 and len(frozen["guardCases"]) == 29 and len(guards) == 2, "frozen holdout coverage")
        records = {"schemaVersion": 1, **scope, "verifier": VERIFIER, "startedAt": started, "verifiedAt": utc_now(),
                   "holdoutFrozenAt": FROZEN_AT, "holdoutSha256": expected_hash, "oracleSha256": digest(Path(__file__).read_bytes()),
                   "sourceSha256": source, "outputs": outputs, "nativeExecution": native, "nativeArithmeticGuards": guards,
                   "authenticCalculationVirtualReturnRva": "0x7b04c1", "provider": PROVIDER,
                   "referenceProviderTableReplay": replay, "descriptorIdentities": descriptors}
        path = options.output_dir / (item + "-primary-lunge-oracle-result.json")
        with path.open("x") as output:
            output.write(json.dumps(records, indent=2) + "\n")
        print(item, len(outputs), len(frozen["guardCases"]), len(guards), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("index", "manifest", "local-root", "sdk-root", "output-dir"):
        parser.add_argument("--" + option, type=Path, required=True)
    parser.add_argument("--write-authentication", action="store_true")
    main(parser.parse_args())
