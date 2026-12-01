#!/usr/bin/env python3
"""Reproduce the scoped ID19 duration word written by the original Windows Native path."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import runpy
import struct
import sys


HERE = Path(__file__).resolve().parent
SOURCE = runpy.run_path(str(HERE / "armor-dodge-recharge-sources.py"))
authenticate, digest, require = (SOURCE[key] for key in ("authenticate", "digest", "require"))
VERSION, BUILD, PLATFORM = (SOURCE[key] for key in ("VERSION", "BUILD", "PLATFORM"))
CONTEXT = "windows-x64-dodge-recharge-id19-only"
TERMINAL = "id19-dodge-recharge-base-duration-write"
VERIFIER = "Codex ranged_magnitude_native_oracle"
FROZEN_AT = "2026-11-30T11:47:12Z"
HOLDOUT = {
    "plate-armor": "0c1fc85bb61a5074ff95a389267dccc941bc9b169b9f012d4b84ef6979b96d9d",
    "reinforced-mail": "19d465fae17e1adceaf23fd51c8abeaddd02b58ece0a393437967f72ec0992a6",
    "full-metal-armor": "9396f153f03bffe380fe982d18916116786c92ca2a7efdc758f5ad468a9ebbd2",
    "cauldron-armor": "11223d8807bb45d695eedad26d7941c2b01ea0f1b1d9ae44f1456f2b35a97643",
    "stalwart-armor": "8e17ac91894f3f4e949955a7227465945a03dedd75c2a39cf11942e92ffbed97",
}
PARENTS = {
    "plate-armor": (0x15C780, 0x15C78C, 0x30, 0x44AE600, (3, 2, 19), 0x15C864, 0x15C876, 0x15C881),
    "reinforced-mail": (0x16C584, 0x16C590, 0x34, 0x44AE4C8, (2, 3, 19), 0x16C677, 0x16C689, 0x16C694),
}
CHILDREN = {
    "full-metal-armor": ("plate-armor", 0x15CD05, 0x15CBB6, 0x15CBCC),
    "cauldron-armor": ("plate-armor", 0x15CACB, 0x15C976, 0x15C98C),
    "stalwart-armor": ("reinforced-mail", 0x16C907, None, None),
}
ONE, TWO = 0x3F800000, 0x40000000
KEY_RVA, KEY = 0x449AA20, 0x0000000300004819
DESCRIPTOR_RVA = 0x4485480
WRITE = 0x3A8CBC


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def float_word(number):
    try:
        return struct.unpack("<I", struct.pack("<f", number))[0]
    except OverflowError:
        return (0x80000000 if number < 0 else 0) | 0x7F800000


def number(word):
    return struct.unpack("<f", struct.pack("<I", word))[0]


def expected_duration(base):
    # Addition to the original +0 accumulators canonicalizes negative zero.
    return float_word((0.0 + number(base)) * 2)


class Native:
    BASE, DATA, STACK, STOP = 0x140000000, 0x60000000, 0x70000000, 0x71000000
    ITEM = DATA + 0x1000
    BUILDER = DATA + 0x2000
    PARENT = DATA + 0x3000
    COMPONENT = DATA + 0x4000
    OWNER = DATA + 0x5000
    OWNER_CLASS = DATA + 0x6000
    CLASS_CHAIN = DATA + 0x6100
    ASC = DATA + 0x7000
    ASC_VTABLE = DATA + 0x8200
    OWNER_INTERFACE = DATA + 0x8800
    ID19_EFFECT = DATA + 0x9000
    RECHARGE = DATA + 0xA000
    ACTIVE = DATA + 0xB000
    CAPTURE = DATA + 0xC000
    PROPERTY = DATA + 0xC100
    ATTR_CLASS = DATA + 0xC200
    ATTR_CHAIN = DATA + 0xC300
    DURATION_MAP_ROW = DATA + 0xD000
    AGGREGATOR = DATA + 0xE000
    CHANNEL = DATA + 0xF000
    MODIFIER = DATA + 0x10100
    EFFECT_SBC = DATA + 0x11000
    OWNER_HANDLE = DATA + 0x11200
    TEMP_RESULT = DATA + 0x11400
    GS = DATA + 0x12000
    TLS_TABLE = DATA + 0x13000
    TLS = DATA + 0x14000
    ALLOC = DATA + 0x16000
    RUNTIME_OWNER = STOP + 0x10
    RUNTIME_CONTEXT = STOP + 0x20
    RUNTIME_APPLY = STOP + 0x30
    HANDLE = 0x119
    BOUNDS = 30000

    def __init__(self, image, engine, registers):
        self.regs = registers
        self.vm = engine.Uc(engine.UC_ARCH_X86, engine.UC_MODE_64)
        self.vm.mem_map(self.BASE, (len(image) + 4095) & ~4095)
        self.vm.mem_write(self.BASE, image)
        for address, size in ((self.DATA, 0x20000), (self.STACK, 0x10000), (self.STOP, 0x1000)):
            self.vm.mem_map(address, size)
        self.vm.hook_add(engine.UC_HOOK_CODE, self.hook)
        self.trace = []
        self.reserved = []
        self.writes = []
        self.stage = ""
        self.endpoint = None
        self.proof = {}
        self.catalog_base = None
        self.check_classes(image)

    def reg(self, name, value=None):
        code = getattr(self.regs, "UC_X86_REG_" + name)
        if value is not None:
            self.vm.reg_write(code, value)
        return self.vm.reg_read(code)

    def put(self, address, value, code="Q"):
        self.vm.mem_write(address, struct.pack("<" + code, value))

    def get(self, address, code="Q"):
        return struct.unpack("<" + code, self.vm.mem_read(address, struct.calcsize(code)))[0]

    def word(self, name):
        return self.reg(name) & 0xFFFFFFFF

    def return_service(self, value=0):
        stack = self.reg("RSP")
        self.reg("RAX", value)
        self.reg("RSP", stack + 8)
        self.reg("RIP", self.get(stack))

    def check_classes(self, image):
        fname_rva = 0x12BA0D + struct.unpack_from("<i", image, 0x12BA09)[0]
        require(image[fname_rva:fname_rva + 28] == "DodgeCooldown\0".encode("utf-16le"), "authentic DodgeCooldown FName")
        for operand, instruction_end, source in ((0x12BA10, 0x12BA14, KEY_RVA),
                                                  (0x91BC69, 0x91BC6D, KEY_RVA),
                                                  (0x934EF2, 0x934EF6, KEY_RVA),
                                                  (0x79D88E, 0x79D892, fname_rva),
                                                  (0x79D0BD, 0x79D0C1, DESCRIPTOR_RVA)):
            require(instruction_end + struct.unpack_from("<i", image, operand)[0] == source, "native shared FName or descriptor slot")
        prop_name_rva = struct.unpack_from("<Q", image, 0x4250C40)[0] - self.BASE
        require(image[prop_name_rva:prop_name_rva + 14] == b"DodgeCooldown\0", "registered MovementAttributeSet property name")
        require(image[0x3A8CBC:0x3A8CC3] == bytes.fromhex("f3410f11442470"), "original duration writer byte pattern")
        self.put(self.BASE + KEY_RVA, KEY)
        self.put(self.BASE + DESCRIPTOR_RVA, self.PROPERTY)

    def run(self, entry, stop=None, aligned=False, prepared=None):
        stack = self.STACK + (0x8000 if aligned else 0x8008)
        self.reg("RSP", stack)
        self.put(stack, self.STOP)
        self.reg("MXCSR", 0x1F80)
        if prepared is not None:
            prepared(stack)
        target = self.BASE + stop if stop else self.STOP
        self.endpoint = target
        try:
            self.vm.emu_start(self.BASE + entry, target, count=self.BOUNDS, timeout=500000)
        except Exception as exc:
            raise RuntimeError(f"stage {self.stage}, {entry:#x}, last {[hex(at) for at in self.trace[-85:]]}: {exc}") from exc
        require(self.reg("RIP") == target, f"native endpoint from {entry:#x}")

    def hook(self, vm, address, _size, _user):
        if address == self.endpoint:
            vm.emu_stop()
            return
        at = address - self.BASE
        self.trace.append(at)
        if at in (0x351F30, 0x38CDF0, 0x38D010):
            target = self.reg("RCX")
            require(not self.get(target) and self.STACK <= target < self.STACK + 0x10000, "expected empty TArray backing store")
            slot = self.ALLOC + len(self.reserved) * 0x100
            require(slot + 0x100 < self.DATA + 0x20000, "temporary TArray allocation range")
            self.put(target, slot)
            self.put(target + 0xC, 8, "I")
            self.reserved.append(slot)
            self.return_service()
        elif at == 0xFE6E30 and self.reg("RCX") in self.reserved:
            self.return_service()
        elif at == 0xEA7DF0:
            require(self.stage == "owner" and self.get(self.COMPONENT + 0xE8) == self.OWNER, "resolved player class request")
            self.return_service(self.OWNER_CLASS)
        elif address == self.RUNTIME_OWNER:
            require(self.reg("RCX") == self.OWNER + 0x748, "same role-3 owner interface")
            self.return_service(self.ASC)
        elif address == self.RUNTIME_CONTEXT:
            require(self.reg("RCX") == self.ASC, "resolved effect context for the same ASC")
            self.return_service(self.DATA + 0x11800)
        elif at == 0x3A0BA0:
            out = self.reg("RCX")
            require(self.stage == "owner" and self.reg("RDX") == self.ID19_EFFECT
                    and self.reg("R8") == self.DATA + 0x11800, "resolved ID19 spec initialization inputs")
            self.put(out, self.ID19_EFFECT)
            self.put(out + 0x1E0, self.EFFECT_SBC)
            self.put(out + 0x1E8, 1, "I")
            self.put(out + 0x228, 1, "I")
            self.catalog_base = out
            self.return_service(out)
        elif address == self.RUNTIME_APPLY:
            require(self.stage == "owner" and self.reg("RCX") == self.ASC and self.reg("R8") == self.catalog_base
                    and self.get(self.EFFECT_SBC + 8, "I") == TWO, "resolved accepted ID19 effect for the same ASC")
            self.put(self.OWNER_HANDLE, self.HANDLE)
            self.return_service(self.OWNER_HANDLE)
        elif at == 0x3D96F0:
            out = self.reg("RDX")
            require(self.reg("RCX") in (self.catalog_base, self.ACTIVE + 0x18) and
                    self.STACK <= out < self.STACK + 0x10000, "optional effect debug label inputs")
            self.vm.mem_write(out, bytes(16))
            self.return_service(out)
        elif at == 0xFB8130:
            # A descriptive string used solely if a curve must issue a diagnostic.
            out = self.reg("RCX")
            require(self.stage in ("owner", "write") and self.STACK <= out < self.STACK + 0x10000,
                    "optional debug label copy inputs")
            self.vm.mem_write(out, bytes(16))
            self.return_service(out)
        elif at == WRITE:
            require(self.reg("R12") == self.ACTIVE, "writer destination is the same retained Recharge spec")
            self.writes.append(self.word("XMM0"))

    def bind_owner(self, image):
        self.put(self.OWNER + 0x118, 3, "B")
        self.put(self.COMPONENT + 0xE8, self.OWNER)
        self.put(self.OWNER + 0x10, self.OWNER_CLASS)
        self.put(self.OWNER_CLASS + 0x30, self.CLASS_CHAIN)
        self.put(self.CLASS_CHAIN, self.OWNER_CLASS + 0x30)
        self.put(self.OWNER + 0x748, self.OWNER_INTERFACE)
        self.put(self.OWNER_INTERFACE + 0x10, self.RUNTIME_OWNER)
        self.put(self.ASC, self.ASC_VTABLE)
        self.put(self.ASC_VTABLE + 0x5B0, self.RUNTIME_CONTEXT)
        self.put(self.ASC_VTABLE + 0x590, self.RUNTIME_APPLY)
        self.reg("GS_BASE", self.GS)
        self.put(self.GS + 0x58, self.TLS_TABLE)
        for operand, next_rva in ((0x3D9B20, 0x3D9B24), (0x3AB8F7, 0x3AB8FB)):
            rva = next_rva + struct.unpack_from("<i", image, operand)[0]
            index = self.get(self.BASE + rva, "I")
            require(index < 128, "fixture TLS index")
            self.put(self.TLS_TABLE + index * 8, self.TLS)
        self.put(self.TLS + 0x20, 0x7FFFFFFF, "I")

        self.reg("RBX", self.COMPONENT)
        self.run(0x91BB6F, 0x91BB79)
        self.run(0x91BB96, 0x91BB9D)
        require((self.get(self.COMPONENT + 0x120, "B"), self.get(self.COMPONENT + 0x128, "I")) == (19, TWO),
                "actual ID19 and multiplier constructor stores")
        self.put(self.COMPONENT + 0x130, self.DATA + 0x11A00)
        self.put(self.DATA + 0x11A00 + 0xF8, self.ID19_EFFECT)
        self.reg("RBP", self.DATA + 0x11C00)
        self.run(0x91BC66, 0x91BC77, aligned=True)
        stack = self.reg("RSP")
        require(self.get(stack + 0x20) == KEY and self.get(stack + 0x38, "B") == 3, "ID19 actual SBC kind and key")
        self.run(0x91BD72, 0x91BD79)
        require(self.get(self.DATA + 0x11C00 + 0xF0, "B") == 1, "ID19 native Multiplicative op")

        self.stage = "owner"
        self.reg("RDI", self.COMPONENT)
        self.reg("R14", 0)
        self.put(self.EFFECT_SBC, KEY)
        self.put(self.EFFECT_SBC + 0xC, -1, "i")
        self.run(0x934DF9, 0x934F55, aligned=True,
                 prepared=lambda stack: self.vm.mem_write(stack + 0x58, bytes(24)))
        require(self.get(self.COMPONENT + 0x138) == self.HANDLE and
                {0x934E00, 0x934EE7, 0x3CA070, 0x3CA102, 0x934F45, 0x934F4E} <= set(self.trace),
                "actual owner authority, SBC state and accepted self-effect branch")

        # Execute the kind-3 original magnitude reader on that same effect spec.
        magnitude = self.ID19_EFFECT + 0x1000
        self.put(magnitude, 3, "B")
        self.put(magnitude + 0x180, KEY)
        self.reg("RCX", magnitude)
        self.reg("RDX", self.catalog_base)
        self.reg("R8", self.TEMP_RESULT)
        self.reg("R9", 0)
        self.run(0x3A9C70, prepared=lambda stack: self.put(stack + 0x28, ONE, "I"))
        require(self.reg("AL") == 1 and self.get(self.TEMP_RESULT, "I") == TWO and 0x3A9EFD in self.trace,
                "kind 3 read must consume native set-by-caller write")
        self.reg("XMM0", self.get(self.TEMP_RESULT, "I"))
        self.reg("EDX", 1)
        self.reg("R8D", self.get(self.DATA + 0x11C00 + 0xF0, "B"))
        self.run(0x3D2510)
        stacked = self.word("XMM0")
        require(stacked == TWO and 0x3D2542 in self.trace, "original one-stack modifier")

        self.put(self.AGGREGATOR + 0x50, self.CHANNEL)
        for o in (0x08, 0x10, 0x28, 0x48):
            self.put(self.AGGREGATOR + 0x50 + o, 1, "I")
        self.put(self.CHANNEL + 0x18, self.MODIFIER)
        self.put(self.CHANNEL + 0x24, 1, "I")
        self.reg("RCX", self.AGGREGATOR)
        self.reg("XMM1", stacked)
        self.reg("R8", 1)
        self.reg("R9", 0)
        self.run(0x3D1130, 0x3D11CD, prepared=lambda stack: (
            self.put(stack + 0x28, 0), self.put(stack + 0x30, 0),
            self.put(stack + 0x38, 0), self.put(stack + 0x40, self.HANDLE)))
        require(self.get(self.MODIFIER + 0x10, "I") == stacked and self.get(self.MODIFIER + 0x18) == self.HANDLE
                and self.get(self.CHANNEL + 0x20, "I") == 1 and 0x3D11A8 in self.trace,
                "actual placement in the sole channel and Multiplicative operation")
        self.proof = {"role": 3, "propertyId": 19, "nativeConstructorWord": hex(TWO), "setByCallerKind": 3,
                      "operation": "Multiplicative", "nativeStackedWord": hex(stacked)}

    def catalog(self, armor):
        self.stage = "catalog"
        self.reserved.clear()
        self.trace.clear()
        parent_armor, child_site, child_literal, child_stop = CHILDREN.get(armor, (armor, None, None, None))
        start, end, offset, parent_rva, expected, copy_site, write_site, commit_site = PARENTS[parent_armor]
        self.run(start, end, aligned=True)
        parent_ids = tuple(self.vm.mem_read(self.reg("RSP") + offset, 3))
        require(parent_ids == expected, "actual independent parent packed property IDs")
        self.reg("RBX", self.PARENT)
        self.run(copy_site, 0xB6499F, aligned=True, prepared=lambda stack:
                 self.vm.mem_write(stack + 0x58, struct.pack("<Qii", self.ITEM, 3, 3)))
        require(tuple(self.vm.mem_read(self.ITEM, 3)) == parent_ids and {write_site, commit_site, 0xB64991} <= set(self.trace),
                "original catalog ID19 copy and fixed record writer")
        parent_records, = self.reserved
        require([self.get(parent_records + i * 2, "H") for i in range(3)] == list(parent_ids),
                "original fixed property record words")
        if child_site is None:
            return {"catalogLiteralRva": hex(start), "catalogCopyWriterRva": hex(write_site), "catalogCommitRva": hex(commit_site), "itemTypeOwnIds": list(parent_ids), "nativeParentIds": [],
                    "registeredId19Count": parent_ids.count(19)}
        self.put(self.PARENT + 0x1A8, parent_records)
        self.put(self.PARENT + 0x1B0, 3, "I")
        self.put(self.BASE + parent_rva, self.PARENT)
        self.run(child_site, child_site + 7, aligned=True)
        require(self.reg("RCX") == self.PARENT, "consumer's original catalog parent argument")
        self.reg("RSI", self.reg("RCX"))
        self.reg("RBX", self.BUILDER)
        self.run(0xB64AD0, 0xB6499F, aligned=True)
        inherited = [self.get(self.reserved[-1] + i * 2, "H") for i in range(3)]
        require(inherited == list(parent_ids) and
                {0xB64AD8, 0xB65F70, 0xB65FE0, 0xB64AE4, 0xB64991} <= set(self.trace),
                "native per-child inherited property transfer")
        own = []
        if child_literal:
            self.run(child_literal, child_stop, aligned=True)
            packed = self.get(self.reg("RSP") + 0x34, "H")
            require(packed == 0x0209, "native own Full Metal/Cauldron record distinct from ID19")
            own.append(packed & 255)
        require(own.count(19) + inherited.count(19) == 1, "exact one registered ID19 source")
        return {"catalogNativeParentSiteRva": hex(child_site), "nativeParentArmorId": parent_armor,
                "itemTypeOwnIds": own, "nativeParentIds": inherited, "registeredId19Count": 1}

    def bind_recharge(self, image):
        # Resolve the descriptor from the original initialized getter. The
        # synthesized UProperty class metadata models an already-resolved game object.
        tls_index = self.get(self.BASE + 0x7B7485 + struct.unpack_from("<i", image, 0x7B7481)[0], "I")
        require(tls_index < 128, "descriptor getter TLS index")
        self.put(self.TLS_TABLE + tls_index * 8, self.TLS)
        self.run(0x7B7470)
        attr_descriptor = self.reg("RAX")
        require(attr_descriptor == self.BASE + DESCRIPTOR_RVA - 0x10 and self.get(attr_descriptor + 0x10) == self.PROPERTY,
                "actual ID19 DodgeCooldown descriptor getter")
        self.put(self.BASE + 0x4474720, self.ATTR_CLASS)
        self.put(self.PROPERTY + 0x20, self.ATTR_CLASS)
        self.put(self.ATTR_CLASS + 0x30, self.ATTR_CHAIN)
        self.put(self.ATTR_CHAIN, self.ATTR_CLASS + 0x30)
        table = self.ASC + 0x838 + 0xF8
        self.put(table, self.DURATION_MAP_ROW)
        self.put(table + 8, 1, "I")
        self.put(table + 0x48, 1, "I")
        self.put(self.DURATION_MAP_ROW + 0x10, self.PROPERTY)
        self.put(self.DURATION_MAP_ROW + 0x20, self.AGGREGATOR)
        self.put(self.ACTIVE + 0x18, self.RECHARGE)
        self.put(self.ACTIVE + 0x48, self.CAPTURE)
        self.put(self.ACTIVE + 0x50, 1, "I")
        self.put(self.CAPTURE + 0x10, self.PROPERTY)
        self.put(self.CAPTURE + 0x20, 1, "B")

        # Stage the actual default constructor fields after the engine class
        # setup, then supply that captured descriptor to the retained spec.
        constructor = self.DATA + 0x15000
        self.reg("RBP", constructor)
        self.reg("RSI", self.RECHARGE)
        self.run(0x79CF92, 0x79D114, aligned=True)
        duration_kind = self.get(self.reg("RSP") + 0x30, "B")
        require((self.get(self.RECHARGE + 0x30, "B"), duration_kind,
                 self.get(constructor + 0xC0, "I"), self.get(constructor + 0xE0, "I"),
                 self.get(constructor + 0x100, "I"), self.get(constructor + 0x130),
                 self.get(constructor + 0x140, "H"), self.get(constructor + 0x148),
                 self.get(constructor + 0x158, "H")) == (2, 1, ONE, 0, 0, self.PROPERTY, 1, 0, 0),
                "actual Recharge constructor policy, default scaling and nonsnapshot target descriptor")
        self.put(self.RECHARGE + 0x38, duration_kind, "B")
        self.vm.mem_write(self.RECHARGE + 0x60, bytes(self.vm.mem_read(constructor + 0xC0, 0xD8)))
        self.put(self.DATA + 0x11F00 + 0xB8, self.ASC)
        self.reg("R12", self.ACTIVE)
        self.reg("R13", self.DATA + 0x11F00)
        self.run(0x3A8AF9, 0x3A8B0A, aligned=True)
        require(self.get(self.CAPTURE + 0x28) == self.AGGREGATOR and
                {0x3A8B05, 0x3AC060, 0x369400, 0x3AC0E0, 0x3B1250, 0x35B230} <= set(self.trace),
                "native capture construction uses the same owner's existing aggregator and descriptor")

    def evaluate(self, base, observation=None):
        self.stage = "write"
        self.trace.clear()
        self.writes.clear()
        self.put(self.AGGREGATOR + 0x4C, base, "I")
        self.put(self.ACTIVE + 0x70, 0, "I")
        lock = observation == "locked-write"
        self.put(self.ACTIVE + 0x1E4, 4 if lock else 0, "I")
        self.reg("R12", self.ACTIVE)
        self.reg("R15", 0)
        self.reg("XMM7", 0)
        stop = 0x3A8F02 if lock or observation in ("zero", "negative-zero", "negative") else 0x3A8CC3
        self.run(0x3A8C0F, stop, aligned=True, prepared=lambda stack: self.put(stack + 0x31, 1, "B"))
        required = {0x3A8C0F, 0x3A8C76, 0x3A9C70, 0x3AA065, 0x3AB6E0, 0x3AB820, 0x3D2C60, 0x3D31E0,
                    0x3D30E0, 0x3D316A, 0x3D31CE, 0x3AB9AC, 0x3AB9C9, 0x3AB9DE, 0x3A8CAD, 0x3A8CB7}
        require(required <= set(self.trace) and self.get(self.MODIFIER + 0x21, "B") == 1 and
                self.get(self.MODIFIER + 0x18) == self.HANDLE, "original qualified duration evaluation and write gate")
        require(0x3A8CF3 not in self.trace and 0x3A8D17 not in self.trace, "must stop before later Duration handling")
        stored = self.get(self.ACTIVE + 0x70, "I")
        if lock:
            require(not self.writes and stored == 0 and 0x3A8CE2 in self.trace, "original locked write bypass")
        else:
            require(self.writes == [stored] and stored == expected_duration(base), "original write and independent output bits")
        diagnostic = {"baseBits": f"{base:08x}", "rawDurationBits": f"{stored:08x}" if self.writes else None,
                      "nativeStoppedAtRva": hex(stop), "writerExecuted": bool(self.writes),
                      "instructionTraceSha256": digest(" ".join(map(hex, self.trace)).encode())}
        return stored, diagnostic


def run_all(options):
    image, sources = authenticate(options)
    sys.path.insert(0, str(options.local_root / "phase6.8/native-stage2/tools"))
    import unicorn
    from unicorn import x86_const

    require(unicorn.__version__ == "2.1.4", "Native engine version")
    to_write = {}
    for armor, sha in HOLDOUT.items():
        raw = (HERE / f"{armor}-dodge-recharge-holdout.json").read_bytes()
        require(digest(raw) == sha, "holdout digest")
        held = json.loads(raw)
        scope = {p: held[p] for p in ("gameVersion", "build", "platform", "context", "armorId")}
        require(tuple(scope.values()) == (VERSION, BUILD, PLATFORM, CONTEXT, armor) and
                held["frozenAt"] == FROZEN_AT, "frozen scope or time")
        started = now()
        native = Native(image, unicorn, x86_const)
        catalog = native.catalog(armor)
        native.bind_owner(image)
        native.bind_recharge(image)
        outputs, normal, guards = [], [], []
        claim = f"armor.{armor}.id19-dodge-recharge-base-duration"
        for row in held["nativeCases"] + [row for row in held["guardCases"] if row.get("observeNative")]:
            inputs = row["input"]
            observation = row.get("observeNative")
            require(row["claim"] == claim and inputs["soleId19ModifierConfirmed"] is True and
                    inputs["rechargeWriteConfirmed"] is (observation != "locked-write"), "frozen admitted state")
            base = int(inputs["baseSecondsBits"], 16) if "baseSecondsBits" in inputs else float_word(inputs["baseSeconds"])
            actual, detail = native.evaluate(base, observation)
            detail = {"id": row["id"], **detail}
            if observation:
                require(not detail["writerExecuted"] or not 0x00800000 <= actual < 0x7F800000,
                        "guard must reach an actual rejected write or bypass")
                guards.append({"observation": observation, **detail})
            else:
                require(0x00800000 <= actual < 0x7F800000, "known output must be positive normal binary32")
                outputs.append({"id": row["id"], "claim": claim, "terminal": TERMINAL, "bits": f"{actual:08x}"})
                normal.append(detail)
        print(armor, len(outputs), len(held["guardCases"]), len(guards), flush=True)
        to_write[armor] = {
            "schemaVersion": 1, **scope, "verifier": VERIFIER, "startedAt": started, "verifiedAt": now(),
            "holdoutFrozenAt": FROZEN_AT, "holdoutSha256": sha, "oracleSha256": digest(Path(__file__).read_bytes()),
            "sourceSha256": sources, "nativeCatalog": catalog, "ownerEffect": native.proof,
            "outputs": outputs, "nativeExecution": normal, "nativeArithmeticGuards": guards,
        }
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for armor, result in to_write.items():
        with (options.output_dir / f"{armor}-dodge-recharge-oracle-result.json").open("x") as out:
            out.write(json.dumps(result, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("index", "manifest", "local-root", "output-dir"):
        parser.add_argument("--" + flag, required=True, type=Path)
    parser.set_defaults(write_authentication=False)
    run_all(parser.parse_args())


if __name__ == "__main__":
    main()
