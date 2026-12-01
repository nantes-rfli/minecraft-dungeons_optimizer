#!/usr/bin/env python3
"""Replay same-owner MaxHealth writes with scoped captured state and pinned original x64."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import runpy
import struct
import sys


HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent
SOURCE = runpy.run_path(str(HERE / "armor-max-health-sources.py"))
RANGED = runpy.run_path(str(NATIVE / "ranged-custom-magnitude-adoption/ranged-magnitude-oracle.py"))
STUDY = NATIVE / "ranged-final-20261101"
authenticate, digest, require = (SOURCE[key] for key in ("authenticate", "digest", "require"))
add, mul = RANGED["add"], RANGED["mul"]
VERSION, BUILD, PLATFORM = (SOURCE[key] for key in ("VERSION", "BUILD", "PLATFORM"))
PROVIDER = "sdk-22621-sse2-mxcsr-1f80"
CONTEXT = "windows-x64-armor-max-health-sole-power-effect"
TERMINAL = "max-health-float-property-write"
FROZEN_AT = "2026-12-01T00:20:10Z"
VERIFIER = "Codex armor_max_health_native_oracle"
HOLDOUTS = {
    "mercenary-armor": "cd3c2872f895c04c136a47840814e3dbfbfd32b3f0d6150732ff0add9879ee68",
    "hunter-s-armor": "818925b4cc541f011977726aafe9fa0e3d4a052edf3f14d7e986357b654707b3",
    "guard-s-armor": "f257c560365074db047a40ccd7732699819ad68caeddf142c1c4e7367ae74ad8",
    "archer-s-armor": "7332e43d7010d000a4d51cb8b92361016c98bd769c8ed4b3cb066e54be3010a9",
    "plate-armor": "a6580c623f2fc01e8e61ebbcebd849d03f9e40c70cf4e01580c6fad3ba2b0950",
    "reinforced-mail": "faa2dd47da08d059eabf7de1ecd840c4ede34fc8a6489a970495d3ba44435634",
    "full-metal-armor": "4a4fb4311b7b7b2caf7881e26f3005ac1dedd377b51e7cdaffddcba61fb57e8a",
    "cauldron-armor": "5ba52104e8b5aeebf7fdcecc8e2b5592346dd3f3589f9f7f69b4df89d00f8a98",
    "stalwart-armor": "f135b672c014f5a9fd365963b0359e0b5dee6a35d5c8eb722dafb628352119fa",
}
ONE, NEG_ONE, THREE_QUARTERS, SIGN = 0x3F800000, 0xBF800000, 0x3F400000, 0x80000000
FIELD = 0x38
MAX_DESCRIPTOR = 0x4484AB0
OTHER_DESCRIPTORS = (0x4484A88, 0x4484A60, 0x4484C90, 0x4484AD8, 0x4484B28)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def word(value):
    return struct.unpack("<I", struct.pack("<f", value))[0]


def hx(value):
    return f"{value:08x}"


def expected(power_word, base):
    shift = add(mul(power_word, THREE_QUARTERS), THREE_QUARTERS ^ SIGN)
    scalar = add(ONE, 0 if shift & SIGN else shift)
    stack = add(mul(ONE, add(scalar, NEG_ONE)), ONE)
    effective = add(add(ONE, stack), NEG_ONE)
    return scalar, stack, effective, mul(add(0, base), effective)


def trace_digest(trace):
    return digest(" ".join(map(hex, trace)).encode())


class Replay:
    BASE = 0x140000000
    DATA = 0x60000000
    STACK = 0x70000000
    STOP = 0x71000000
    ITEM = DATA + 0x0000
    OWNER = DATA + 0x1000
    ASC = DATA + 0x2000
    HEALTH = DATA + 0x3000
    DECOY = DATA + 0x4000
    SPEC = DATA + 0x5000
    MODIFIER = DATA + 0x6000
    EFFECT = DATA + 0x7000
    CLASSES = DATA + 0x8000
    DESC = DATA + 0x9000
    ARRAYS = DATA + 0xA000
    CHANNEL = DATA + 0xB000
    RECORD = DATA + 0xC000
    FRAME = DATA + 0xD000
    CALC = DATA + 0xE000
    TLS = DATA + 0xF000
    NUMERIC = CLASSES + 0x000
    FLOAT = CLASSES + 0x100
    ATTRIBUTE = CLASSES + 0x200
    HEALTH_CLASS = CLASSES + 0x300
    DECOY_CLASS = CLASSES + 0x400
    PLAYER_CLASS = CLASSES + 0x500
    INTERFACE = CLASSES + 0x600
    UObject = CLASSES + 0x700
    GE_CLASS = CLASSES + 0x800
    HP_CDO_CLASS = CLASSES + 0x900
    DAMAGE_CDO_CLASS = CLASSES + 0xA00
    POWER_CDO_PARENT = CLASSES + 0xB00
    HEALTH_POWER_CALC_CLASS = CLASSES + 0xC00
    GE_PARENT_CLASS = CLASSES + 0xD00
    HP_POWER_CDO = EFFECT + 0x800
    DAMAGE_POWER_CDO = EFFECT + 0x900
    PROPERTY = DESC + 0x000
    BAD_DESCRIPTOR = DESC + 0x800
    VALUE = FRAME + 0x200
    CSETTING = FRAME + 0x400
    HEAP = 0x62000000

    def __init__(self, image, sdk, registers, engine):
        self.regs = registers
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        for address, data in ((self.BASE, image), (sdk.base, bytes(sdk.im))):
            self.vm.mem_map(address, (len(data) + 4095) & ~4095)
            self.vm.mem_write(address, data)
        for address, size in ((self.DATA, 0x10000), (self.STACK, 0x10000), (self.STOP, 0x1000), (self.HEAP, 0x10000)):
            self.vm.mem_map(address, size)
        self.sdk_entry = sdk.base + sdk.exports["powf"]
        self.put(self.BASE + 0x3095E38, self.sdk_entry)
        self.put(sdk.base + 0x1007D4, 0, "I")
        self.trace = []
        self.writes = []
        self.math = {}
        self.heap_used = 0
        self.register_typed_state()
        self.vm.hook_add(engine.UC_HOOK_CODE, self.on_instruction)
        self.vm.hook_add(engine.UC_HOOK_MEM_WRITE, self.on_write,
                         begin=self.HEALTH, end=self.HEALTH + 0x3FF)
        for at, target in ((0x32C2A00 + 0x678, 0xAEA3A0), (0x33F5530 + 0x590, 0x362CE0),
                           (0x31D32F0 + 0x10, 0x7B9F50), (0x3443720 + 0x240, 0x7B0300),
                           (0x342F8C0 + 0x250, 0x7CEBC0), (0x351FA80 + 0x350, 0x1230D60)):
            require(self.get(self.BASE + at) == self.BASE + target, f"original virtual binding {at:#x}")

    def reg(self, name, value=None):
        which = getattr(self.regs, "UC_X86_REG_" + name)
        if value is None:
            return self.vm.reg_read(which)
        self.vm.reg_write(which, value)

    def put(self, address, value, fmt="Q"):
        self.vm.mem_write(address, struct.pack("<" + fmt, value))

    def get(self, address, fmt="Q"):
        return struct.unpack("<" + fmt, self.vm.mem_read(address, struct.calcsize(fmt)))[0]

    def word(self, name):
        return self.reg(name) & 0xFFFFFFFF

    def run(self, entry, end=None, aligned=False, prepared=None):
        stack = self.STACK + (0x8000 if aligned else 0x8008)
        self.reg("RSP", stack)
        self.put(stack, self.STOP)
        self.reg("MXCSR", 0x1F80)
        if prepared:
            prepared(stack)
        target = self.BASE + end if end else self.STOP
        try:
            self.vm.emu_start(self.BASE + entry, target, count=18000, timeout=500000)
        except Exception as exception:
            raise RuntimeError(f"Native {entry:#x}: {exception}; next {self.reg('RIP'):#x}, last RVAs {[hex(v) for v in self.trace[-30:]]}") from exception
        require(self.reg("RIP") == target, f"Native entry {entry:#x} missed endpoint {target:#x}")

    def class_chain(self, address, chain):
        table = address + 0xE0
        self.put(address + 0x30, table)
        self.put(address + 0x38, len(chain) - 1, "i")
        for index, part in enumerate(chain):
            self.put(table + index * 8, part + 0x30)

    def register_typed_state(self):
        # Each slot represents an already-initialized original engine object.
        # The Native inheritance, interface, lookup and writer branches read it.
        for cache, class_ in ((0x46520C0, self.NUMERIC), (0x4474EF8, self.ATTRIBUTE),
                              (0x44747A0, self.INTERFACE), (0x4651AD8, self.UObject),
                              (0x4475898, self.GE_PARENT_CLASS),
                              (0x4509018, self.HP_CDO_CLASS), (0x4509028, self.DAMAGE_CDO_CLASS),
                              (0x4508F78, self.POWER_CDO_PARENT), (0x45091F8, self.HEALTH_POWER_CALC_CLASS)):
            self.put(self.BASE + cache, class_)
        self.class_chain(self.NUMERIC, (self.NUMERIC,))
        self.class_chain(self.FLOAT, (self.NUMERIC, self.FLOAT))
        self.class_chain(self.ATTRIBUTE, (self.ATTRIBUTE,))
        self.class_chain(self.HEALTH_CLASS, (self.ATTRIBUTE, self.HEALTH_CLASS))
        self.class_chain(self.DECOY_CLASS, (self.ATTRIBUTE, self.DECOY_CLASS))
        self.class_chain(self.INTERFACE, (self.INTERFACE,))
        self.class_chain(self.GE_PARENT_CLASS, (self.GE_PARENT_CLASS,))
        self.class_chain(self.GE_CLASS, (self.GE_PARENT_CLASS, self.GE_CLASS))
        self.class_chain(self.POWER_CDO_PARENT, (self.POWER_CDO_PARENT,))
        self.class_chain(self.HP_CDO_CLASS, (self.POWER_CDO_PARENT, self.HP_CDO_CLASS))
        self.class_chain(self.DAMAGE_CDO_CLASS, (self.POWER_CDO_PARENT, self.DAMAGE_CDO_CLASS))
        self.put(self.INTERFACE + 0xB4, 0x4080, "I")
        self.put(self.PLAYER_CLASS + 0x1A8, self.ARRAYS + 0x40)
        self.put(self.PLAYER_CLASS + 0x1B0, 1, "I")
        self.put(self.ARRAYS + 0x40, self.INTERFACE)
        self.put(self.ARRAYS + 0x48, 0x748, "i")
        self.put(self.OWNER + 0x10, self.PLAYER_CLASS)
        self.put(self.OWNER + 0x748, self.BASE + 0x31D32F0)
        self.put(self.OWNER + 0x8B0, self.ASC)
        self.put(self.ASC, self.BASE + 0x33F5530)
        self.put(self.ASC + 0x188, self.ARRAYS + 0x80)
        self.put(self.ASC + 0x190, 2, "I")
        self.put(self.ARRAYS + 0x80, self.DECOY)
        self.put(self.ARRAYS + 0x88, self.HEALTH)
        self.put(self.HEALTH + 0x10, self.HEALTH_CLASS)
        self.put(self.HEALTH + 0x20, self.OWNER)
        self.put(self.HEALTH, self.BASE + 0x342F8C0)
        self.put(self.DECOY + 0x10, self.DECOY_CLASS)
        self.put(self.CALC, self.BASE + 0x3443720)
        self.put(self.PROPERTY, self.BASE + 0x351FA80)
        self.put(self.PROPERTY + 0x10, self.FLOAT)
        self.put(self.PROPERTY + 0x20, self.HEALTH_CLASS)
        self.put(self.PROPERTY + 0x44, self.get(self.BASE + 0x42234EC, "I"), "I")
        require(self.get(self.BASE + 0x42234C8 + 0x18, "I") & 0x1F == 10 and
                self.get(self.PROPERTY + 0x44, "I") == FIELD, "original FloatProperty registration type and offset")
        self.put(self.BASE + MAX_DESCRIPTOR + 0x10, self.PROPERTY)
        for index, descriptor in enumerate(OTHER_DESCRIPTORS, 1):
            self.put(self.BASE + descriptor + 0x10, self.DESC + index * 0x100)
        self.reg("GS_BASE", self.TLS)
        self.put(self.TLS + 0x58, self.TLS + 0x100)
        tls_index = self.get(self.BASE + 0x4792398, "I")
        require(tls_index < 8, "unexpected Native TLS slot")
        self.put(self.TLS + 0x100 + tls_index * 8, self.TLS + 0x200)
        self.put(self.TLS + 0x220, 0x7FFFFFFF, "i")
        self.put(self.BASE + 0x44B0938, self.CSETTING)
        # The command-line option queried by the modifier constructor is
        # already initialized and disabled in this supplied engine state.
        self.put(self.BASE + 0x44740D8, self.CSETTING + 8)
        self.put(self.BASE + 0x44740E0, 0, "B")

        self.put(self.HP_CDO_CLASS + 0xF8, self.HP_POWER_CDO)
        self.put(self.DAMAGE_CDO_CLASS + 0xF8, self.DAMAGE_POWER_CDO)
        self.put(self.HP_POWER_CDO + 0x28, self.GE_CLASS)
        self.put(self.GE_CLASS + 0xF8, self.EFFECT)
        self.put(self.ITEM + 0x470, self.ARRAYS)
        self.put(self.ITEM + 0x47C, 2, "I")
        self.put(self.ITEM + 0x108, self.OWNER)
        self.put(self.ITEM + 0x118, 3, "B")
        self.put(self.EFFECT + 0x1F0, self.MODIFIER)
        self.put(self.EFFECT + 0x1FC, 1, "I")
        self.put(self.SPEC, self.EFFECT)

    def on_instruction(self, _, address, _size, _data):
        at = address - self.BASE
        self.trace.append(at)
        if address == self.sdk_entry:
            self.math["powfBase"] = self.word("XMM0")
            self.math["exponent"] = self.word("XMM1")
        elif at == 0xB9498B:
            self.math["powf"] = self.word("XMM0")
        elif at == 0xFF13B0:
            # Back only original constructor allocations from a private pool.
            size = self.reg("RCX")
            require(0 < size <= 0x1000 and self.heap_used + size <= 0x10000, "unexpected constructor allocation")
            result = self.HEAP + self.heap_used
            self.heap_used += (size + 15) & ~15
            self.return_boundary(result)
        elif at == 0xFE6E30:
            require(self.HEAP <= self.reg("RCX") < self.HEAP + self.heap_used, "unexpected constructor free")
            self.return_boundary(0)
        elif at == 0x380930:
            # EffectContext factory is external to the admitted numeric path.
            # Bind its already-resolved owner context. The original dispatcher
            # still selects and passes the actual ASC, effect and ItemPower.
            require(self.reg("RCX") == self.ASC, "effect context owner does not match the selected Armor")
            self.vm.mem_write(self.reg("RDX"), bytes(24))
            self.return_boundary(self.reg("RDX"))

    def return_boundary(self, value):
        self.reg("RAX", value)
        stack = self.reg("RSP")
        self.reg("RIP", self.get(stack))
        self.reg("RSP", stack + 8)

    def on_write(self, _, _kind, address, size, value, _data):
        self.writes.append((self.reg("RIP") - self.BASE, address - self.HEALTH, size, value))

    def bind_effect(self):
        self.reg("RDI", self.ITEM)
        self.run(0xAD8030, 0xAD808D, aligned=True)
        require(self.get(self.ITEM) == self.BASE + 0x32C2A00 and self.get(self.ITEM + 0x478, "I") == 2 and
                self.get(self.ARRAYS) == self.HP_CDO_CLASS and self.get(self.ARRAYS + 8) == self.DAMAGE_CDO_CLASS,
                "Native armor constructor default PowerEffects ordered stores")
        self.run(0x7C45B0)
        require(self.reg("RAX") == self.BASE + MAX_DESCRIPTOR, "read the exact registered MaxHealth descriptor")
        self.reg("RSI", self.EFFECT)
        self.reg("RBP", self.FRAME)
        self.run(0x7A1476, 0x7A1671, aligned=True)
        actual = (self.get(self.EFFECT + 0x30, "B"), self.get(self.EFFECT + 0x1F8, "I"),
                  self.get(self.MODIFIER + 0x10), self.get(self.MODIFIER + 0x20, "B"),
                  self.get(self.MODIFIER + 0x48, "B"), self.get(self.MODIFIER + 0x150))
        require(actual == (1, 1, self.PROPERTY, 1, 2, self.HEALTH_POWER_CALC_CLASS),
                "original MaxHealth GE modifier descriptor, operation or Custom class construction: " + str(actual))

    def power(self, item_power, table, dispatch):
        self.math.clear()
        if dispatch:
            self.put(self.ITEM + 0x480, item_power, "I")
            self.reg("RCX", self.ITEM)
            self.run(0xAEA3A0, 0xAEA790)
            require((self.reg("RCX"), self.reg("R8"), self.word("XMM3")) == (self.ASC, self.EFFECT, item_power) and
                    {0xAEA3AD, 0xAEA5EE, 0xAEA616, 0x123EAE4, 0x7B9F50, 0xAEA627,
                     0xAEA66E, 0xAEA743, 0xAEA77F} <= set(self.trace),
                    "original equipped-owner ASC and MaxHealth effect dispatch")
            effective_input = self.word("XMM3")
        else:
            effective_input = item_power
        self.reg("RCX", self.SPEC)
        self.reg("XMM1", effective_input)
        self.run(0x3C99EE, 0x3C99F9)
        require(self.get(self.SPEC + 0x298, "I") == item_power, "original ItemPower spec write")
        self.reg("RCX", self.CALC)
        self.reg("RDX", self.SPEC)
        self.run(0x7B0300)
        scalar = self.word("XMM0")
        require(self.math == {"powfBase": 0x3FA00000, "exponent": table[0], "powf": table[1]} and
                {0x3B4AC0, 0x2F46EE5, 0xB9498B, 0xB949A9} <= set(self.trace),
                "Native exact SDK call, normalization and Health suffix")
        self.reg("RSI", self.MODIFIER + 0x48)
        self.reg("RBP", self.FRAME)
        self.reg("XMM7", scalar)
        self.reg("XMM8", item_power)
        self.run(0x3A9FBD, 0x3AA055, aligned=True)
        custom = self.word("XMM6")
        require(custom == scalar and {0x3A9FE3, 0x3A9FFA, 0x3AA018} <= set(self.trace),
                "Native default Custom magnitude computation")
        self.reg("XMM0", custom)
        self.reg("EDX", 1)
        self.reg("R8D", self.get(self.MODIFIER + 0x20, "B"))
        self.run(0x3D2510)
        return scalar, self.word("XMM0")

    def aggregate(self, stacked, base):
        self.vm.mem_write(self.CHANNEL, bytes(0x60))
        self.vm.mem_write(self.RECORD, bytes(0x40))
        aggregator = self.FRAME + 0x800
        self.vm.mem_write(aggregator, bytes(0xA0))
        self.put(aggregator + 0x4C, base, "I")
        self.put(aggregator + 0x50, self.CHANNEL)
        for at in (0x08, 0x10, 0x28, 0x48):
            self.put(aggregator + 0x50 + at, 1, "I")
        self.put(self.CHANNEL + 0x18, self.RECORD)
        self.put(self.CHANNEL + 0x24, 1, "I")
        self.reg("RCX", aggregator)
        self.reg("XMM1", stacked)
        self.reg("R8", 1)
        self.reg("R9", 0)
        self.run(0x3D1130, 0x3D11CD, prepared=lambda stack: (
            self.put(stack + 0x28, 0), self.put(stack + 0x30, 0),
            self.put(stack + 0x38, 0), self.put(stack + 0x40, 0x1358)))
        require(self.get(self.RECORD + 0x10, "I") == stacked and self.get(self.RECORD + 0x18) == 0x1358 and
                self.get(self.CHANNEL + 0x20, "I") == 1 and 0x3D11A8 in self.trace,
                "Native Multiplicative modifier insertion in the one channel")
        # Qualification is supplied as part of the admitted already-resolved engine state.
        self.put(self.RECORD + 0x21, 1, "B")
        self.reg("RCX", self.CHANNEL + 8)
        self.reg("XMM1", self.get(aggregator + 0x4C, "I"))
        self.run(0x3D30E0)
        require({0x3D3164, 0x3D316A, 0x3D316F, 0x3D31CE} <= set(self.trace), "actual qualified channel and return")
        # Transport the actual returned register through the original delegate's
        # value store. No product or model result is written into the input cell.
        self.reg("XMM2", self.word("XMM0"))
        self.reg("RAX", self.VALUE - 0x18)
        self.run(0x3BA193, 0x3BA198)
        return self.get(self.VALUE, "I")

    def compare(self, request, table, mode):
        self.trace.clear()
        self.writes.clear()
        self.vm.mem_write(self.HEALTH + 0x30, bytes.fromhex("13579bdf02468ace785634128877665544332211"))
        self.reg("RCX", self.ITEM)
        before = bytes(self.vm.mem_read(self.HEALTH + 0x30, 20))
        before_decoy = bytes(self.vm.mem_read(self.DECOY + 0x30, 20))
        item_power = int(request["internalPowerBits"], 16)
        base = int(request["baseHpBits"], 16) if "baseHpBits" in request else word(request["baseHp"])
        scalar, stacked = self.power(item_power, table[item_power], dispatch=True)
        computed = self.aggregate(stacked, base)
        scalar_expected, stack_expected, effective_expected, output = expected(table[item_power][1], base)
        require((scalar, stacked, computed) == (scalar_expected, stack_expected, output),
                "exact rational model mismatch before typed writer")

        self.reg("RCX", self.ASC)
        self.reg("RDX", self.BASE + MAX_DESCRIPTOR)
        self.reg("R8", self.VALUE)
        if mode == "off-owner":
            self.put(self.ASC + 0x190, 1, "I")
            # The valid caller expects a resolved set. Observe its original
            # internal lookup return independently for this out-of-scope list.
            self.reg("RDX", self.get(self.PROPERTY + 0x20))
            self.run(0x3764F0)
            self.put(self.ASC + 0x190, 2, "I")
            require(self.reg("RAX") == 0 and 0x37657F in self.trace, "actual typed lookup rejected nonowner list")
        elif mode == "null-descriptor":
            self.reg("RCX", self.BAD_DESCRIPTOR)
            self.reg("RDX", self.VALUE)
            self.reg("R8", self.HEALTH)
            self.run(0x3C9BD0)
            require({0x3C9C55, 0x3BAEE0} <= set(self.trace) and 0x1230D67 not in self.trace,
                    "actual property writer rejected unresolved descriptor")
        else:
            self.put(self.CSETTING, int(bool(base & 1)), "I")
            self.run(0x38F150)
            require(self.writes == [(0x1230D67, FIELD, 4, output)] and
                    bytes(self.vm.mem_read(self.HEALTH + 0x30, 20)) == before[:8] + struct.pack("<I", output) + before[12:] and
                    {0x3764F0, 0x376596, 0x3C9C32, 0x7CEBC0, 0x7CED77, 0x3C9C49, 0x1230D67} <= set(self.trace),
                    "real same-owner FloatProperty terminal and exclusivity")
        require(bytes(self.vm.mem_read(self.DECOY + 0x30, 20)) == before_decoy, "decoy attribute writes")
        if mode in ("off-owner", "null-descriptor"):
            require(not self.writes and bytes(self.vm.mem_read(self.HEALTH + 0x30, 20)) == before,
                    "nonmatching writer changed MaxHealth")
        return {
            "internalPowerBits": hx(item_power), "baseHpBits": hx(base),
            "nativePowerBits": hx(scalar), "nativeStackedBits": hx(stacked),
            "rationalEffectiveMultiplierBits": hx(effective_expected), "nativeAggregatorBits": hx(computed),
            "nativeTerminalBits": hx(self.get(self.HEALTH + FIELD, "I")) if self.writes else None,
            "wroteMaxHealth": bool(self.writes),
            "nativeInstructionTraceSha256": trace_digest(self.trace),
        }


def run_all(options):
    # Verify frozen input hashes before the first Native instruction.
    available = {}
    for armor, hash_ in HOLDOUTS.items():
        payload = (HERE / f"{armor}-max-health-holdout.json").read_bytes()
        require(digest(payload) == hash_, f"frozen input drift: {armor}")
        frozen = json.loads(payload)
        scope = {key: frozen[key] for key in ("armorId", "gameVersion", "build", "platform", "context")}
        require(list(scope.values()) == [armor, VERSION, BUILD, PLATFORM, CONTEXT] and frozen["frozenAt"] == FROZEN_AT,
                "frozen scope/time drift")
        available[armor] = frozen, scope, hash_

    image, sources, armor_records = authenticate(options)
    sys.path[:0] = [str(STUDY), str(options.local_root / "phase6.8/native-stage2/tools")]
    from pe_math import PE, import_checksum
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "x64 engine identity")
    sdk = PE(options.sdk_root / "ucrtbase.dll")
    fwd = PE(options.sdk_root / "api-ms-win-crt-math-l1-1-0.dll")
    require(sdk.sha256 == sources["referenceUcrt"] and fwd.sha256 == sources["referenceCrtForwarder"] and
            sdk.exports["powf"] == 0x34630 and fwd.exports["powf"] == "ucrtbase.powf" and
            import_checksum("powf") == 0xC6B8F5FD, "original SDK export/forwarder identity")
    power_rows = json.loads((STUDY / "verification.json").read_text())["completePowerCases"]
    table = {}
    for row in power_rows:
        item, exponent, powf = (int(row[name], 16) for name in ("itemPowerBits", "exponentBits", "powfBits"))
        require(table.setdefault(item, (exponent, powf)) == (exponent, powf), "conflicting pinned provider row")
    require(len(power_rows) == 269 and len(table) == 268, "exact provider population")
    verified_words = []
    replay = Replay(image, sdk, x86_const, unicorn)
    replay.bind_effect()
    for item, captured in table.items():
        replay.trace.clear()
        scalar, stacked = replay.power(item, captured, dispatch=False)
        check_scalar, check_stack, _, _ = expected(captured[1], ONE)
        require((scalar, stacked) == (check_scalar, check_stack), "independent SDK health profile")
        verified_words.append(struct.pack(">IIIII", item, captured[0], captured[1], scalar, stacked))
    provider_replay = {"pinnedRows": len(power_rows), "distinctWords": len(table),
                       "format": "concatenated big endian (ItemPower, exponent, powf, Health scalar, stacked Health modifier)",
                       "sha256": digest(b"".join(verified_words))}
    print("reference SDK health words", len(verified_words), flush=True)

    results = {}
    for armor, (frozen, scope, holdout_hash) in available.items():
        if options.only_armor and options.only_armor != armor:
            continue
        armor_record, = (record for record in armor_records if record["scopeId"] == armor)
        # Separate initialized state per independently authenticated armor CDO.
        # Shared Native instructions implement the reviewed inherited route.
        replay = Replay(image, sdk, x86_const, unicorn)
        started = now()
        replay.bind_effect()
        setup_trace = trace_digest(replay.trace)
        claim = f"armor.{armor}.max-health-property-write"
        outputs, trace, negative = [], [], []
        for case in frozen["nativeCases"]:
            args = case["input"]
            require(case["claim"] == claim and args["provider"] == PROVIDER and
                    args["soleMaxHealthEffectConfirmed"] is args["targetWriteConfirmed"] is True, "frozen admitted inputs")
            state = replay.compare(args, table, None)
            bits = int(state["nativeTerminalBits"], 16)
            require(0x00800000 <= bits < 0x7F800000, "admitted native positive normal result")
            outputs.append({"id": case["id"], "claim": claim, "terminal": TERMINAL, "bits": hx(bits)})
            trace.append({"id": case["id"], **state})
        for case in frozen["guardCases"]:
            require(case["claim"] == claim, "frozen guard claim binding")
            if mode := case.get("observeNative"):
                state = replay.compare(case["input"], table, mode)
                negative.append({"id": case["id"], "experiment": mode, "state": "unsupported", **state})
        results[armor] = {"schemaVersion": 1, **scope, "verifier": VERIFIER, "startedAt": started, "verifiedAt": now(),
                          "holdoutFrozenAt": FROZEN_AT, "holdoutSha256": holdout_hash,
                          "oracleSha256": digest(Path(__file__).read_bytes()), "sourceSha256": sources,
                          "outputs": outputs, "nativeExecution": trace, "nativeGuardObservations": negative,
                          "nativeDestinationRva": "0x1230d67", "nativeDestinationOffset": "0x38",
                          "provider": PROVIDER, "providerHealthTableReplay": provider_replay, "authenticatedArmor": armor_record,
                          "nativeDefaultSetupTraceSha256": setup_trace}
        print(armor, len(outputs), len(frozen["guardCases"]), len(negative), flush=True)
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for armor, proof in results.items():
        with (options.output_dir / f"{armor}-max-health-oracle-result.json").open("x") as result:
            result.write(json.dumps(proof, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("index", "manifest", "local-root", "sdk-root", "output-dir"):
        parser.add_argument(f"--{key}", required=True, type=Path)
    parser.add_argument("--only-armor", choices=HOLDOUTS)
    parser.set_defaults(write_authentication=False)
    run_all(parser.parse_args())


if __name__ == "__main__":
    main()
