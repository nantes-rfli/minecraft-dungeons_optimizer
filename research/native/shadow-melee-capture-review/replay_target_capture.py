"""Replay native capture copies with explicitly supplied between-target state."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
import sys

from capstone import CS_ARCH_X86, CS_MODE_64, Cs
from unicorn import UC_ARCH_X86, UC_HOOK_CODE, UC_MODE_64, Uc
from unicorn.x86_const import (
    UC_X86_REG_MXCSR, UC_X86_REG_RAX, UC_X86_REG_RCX, UC_X86_REG_RDX,
    UC_X86_REG_RIP, UC_X86_REG_RSP, UC_X86_REG_XMM0, UC_X86_REG_XMM1,
)

from check import BASE, IMAGE_SHA256, require


REFERENCE_SHA256 = "fbed69a52fdcf571dd37fe4cc63cb86ed3732b5b998807f14968788027c00754"
READER_SHA256 = "05c657cd5a1f73577fdaaaa6ab25e5fe9bf9070b9cc88970c95095658c6f9a2d"
FIXTURE = 0x52000000
SIZE = 0x60000
RETURN = FIXTURE + 0x1000
STACK = FIXTURE + 0x41008
SOURCE = FIXTURE + 0x4000
SOURCE_HANDLE = FIXTURE + 0x5000
FIRST = FIXTURE + 0x5010
SECOND = FIXTURE + 0x5020
CHANNEL = FIXTURE + 0x6000
MODIFIER = FIXTURE + 0x7000
ONE = 0x3F800000
EIGHT = 0x41000000


def digest(data):
    return hashlib.sha256(data).hexdigest()


def reference_memory_functions(path):
    reader = Path(__file__).resolve().parents[1] / "ranged-final-20261101" / "pe_math.py"
    require(digest(reader.read_bytes()) == READER_SHA256, "PE reader SHA-256 mismatch")
    require(digest(path.read_bytes()) == REFERENCE_SHA256, "Reference UCRT SHA-256 mismatch")
    sys.path.insert(0, str(reader.parent))
    from pe_math import PE
    crt = PE(path)
    require(crt.exports["memcpy"] == 0x511F0 and crt.exports["memset"] == 0x50EB0,
            "Reference UCRT memory exports drift")
    return crt


def target_application_binding(image):
    decoder = Cs(CS_ARCH_X86, CS_MODE_64)
    for address, operation, operands in (
        (0x9CE15E, "call", "qword ptr [rax + 0x588]"),
        (0x7B9F50, "mov", "rax, qword ptr [rcx + 0x168]"),
        (0x794F42, "call", "0xed3670"),
        (0x794F62, "call", "0x1207580"),
        (0x794F67, "mov", "qword ptr [rsi + 0x8b0], rax"),
        (0xED4890, "mov", "qword ptr [rbx], rax"),
        (0x3635AF, "mov", "rbx, r9"),
        (0x3635B8, "call", "0x3756d0"),
        (0x36360C, "mov", "rcx, rbx"),
        (0x363615, "call", "qword ptr [rax + 0x590]"),
        (0x3D967C, "mov", "dword ptr [rcx + 0x4c], eax"),
        (0x3D9683, "call", "0x3d0c90"),
        (0x3A4B41, "call", "0x39ecf0"),
        (0x3D314C, "movss", "xmm4, dword ptr [rip + 0x38ed3f4]"),
        (0x3D3154, "movaps", "xmm3, xmm4"),
        (0x3D316A, "addss", "xmm3, dword ptr [rdx + 0x10]"),
        (0x3D316F, "subss", "xmm3, xmm4"),
        (0x3D31C6, "mulss", "xmm0, xmm3"),
    ):
        instruction = next(decoder.disasm(image[address:address + 15], address, count=1))
        require((instruction.mnemonic, instruction.op_str) == (operation, operands),
                f"Unexpected instruction at {address:#x}")
    for address, target in (
        (0x31B6388, 0x7B9F50), (0x31D3300, 0x7B9F50),
        (0x33F5530 + 0x588, 0x3635A0), (0x33F5530 + 0x590, 0x362CE0),
    ):
        require(struct.unpack_from("<Q", image, address)[0] == BASE + target,
                f"Unexpected vtable binding at {address:#x}")
    ctor_table = 0xED4890 + struct.unpack_from("<i", image, 0xED488C)[0]
    require(ctor_table == 0x33F5530, "Default ASC constructor vtable drift")
    require(struct.unpack_from("<I", image, 0x3D3154 + 0x38ED3F4)[0] == ONE,
            "Native accumulation start is not binary32 one")
    return {
        "defaultPlayerSourceAscSlot": "0x588",
        "defaultPlayerSourceAscEntry": "0x3635a0",
        "currentTargetAscApplicationCall": "0x363615",
        "currentTargetAscVirtualSlot": "0x590",
        "unresolved": "concrete runtime target ASC and effect-application/delegate state",
    }


class CaptureReplay:
    def __init__(self, image, crt):
        self.native = Uc(UC_ARCH_X86, UC_MODE_64)
        self.native.mem_map(BASE, (len(image) + 0xFFF) & ~0xFFF)
        self.native.mem_write(BASE, image)
        self.native.mem_map(crt.base, (len(crt.im) + 0xFFF) & ~0xFFF)
        self.native.mem_write(crt.base, bytes(crt.im))
        for slot, export in ((0x3095770, "memcpy"), (0x3095780, "memset")):
            self.put(BASE + slot, "Q", crt.base + crt.exports[export])
        self.native.mem_map(FIXTURE, SIZE)
        self.native.hook_add(UC_HOOK_CODE, self.allocate, begin=BASE + 0x49A940, end=BASE + 0x49A940)
        self.native.hook_add(UC_HOOK_CODE, self.allocate, begin=BASE + 0xFF3310, end=BASE + 0xFF3310)

    def put(self, address, kind, value):
        self.native.mem_write(address, struct.pack("<" + kind, value))

    def get(self, address, kind):
        return struct.unpack("<" + kind, self.native.mem_read(address, struct.calcsize("<" + kind)))[0]

    def allocate(self, cpu, address, _size, _data):
        stack = cpu.reg_read(UC_X86_REG_RSP)
        return_address = self.get(stack, "Q")
        if address == BASE + 0x49A940:
            size = cpu.reg_read(UC_X86_REG_RCX)
            expected_size = {0x3D94E3: 0xB8, 0x3D956C: 0x18}
        else:
            require(cpu.reg_read(UC_X86_REG_RCX) == 0, "Unexpected realloc of live storage")
            size = cpu.reg_read(UC_X86_REG_RDX)
            expected_size = {0x3C80BA: 0x50, 0x38CCCE: 0x28}
        require(expected_size.get(return_address - BASE) == size, "Unexpected allocation boundary")
        result = self.heap
        self.heap += (size + 15) & ~15
        require(self.heap < STACK - 0x1000, "Replay heap overflow")
        cpu.reg_write(UC_X86_REG_RAX, result)
        cpu.reg_write(UC_X86_REG_RIP, return_address)
        cpu.reg_write(UC_X86_REG_RSP, stack + 8)

    def execute(self, entry, rcx, rdx=0):
        self.put(STACK, "Q", RETURN)
        for register, value in (
            (UC_X86_REG_RSP, STACK), (UC_X86_REG_RCX, rcx), (UC_X86_REG_RDX, rdx),
            (UC_X86_REG_MXCSR, 0x1F80), (UC_X86_REG_XMM1, ONE),
        ):
            self.native.reg_write(register, value)
        self.native.emu_start(BASE + entry, RETURN, timeout=1_000_000, count=100_000)
        require(self.native.reg_read(UC_X86_REG_RIP) == RETURN, "Original routine did not return")
        return self.native.reg_read(UC_X86_REG_XMM0) & 0xFFFFFFFF

    def set_modifier(self, state):
        # One native-format active sparse channel, with zero or one modifier row.
        self.put(CHANNEL + 0x20, "I", int(state is not None))
        if state is not None:
            magnitude, qualified = state
            self.put(MODIFIER + 0x10, "I", magnitude)
            self.put(MODIFIER + 0x21, "B", int(qualified))

    def clone(self, destination):
        self.execute(0x3D94B0, destination, SOURCE_HANDLE)
        aggregator = self.get(destination, "Q")
        channel = self.get(aggregator + 0x50, "Q")
        require(aggregator != SOURCE and channel != CHANNEL, "Capture aliases the source")
        require(self.get(aggregator + 0x4C, "I") == ONE, "Capture base-value drift")
        if self.get(channel + 0x20, "I"):
            require(self.get(channel + 0x18, "Q") != MODIFIER, "Capture aliases the source modifier")
        return channel

    def case(self, first, second):
        self.native.mem_write(FIXTURE, bytes(SIZE))
        self.heap = FIXTURE + 0x10000
        self.put(SOURCE_HANDLE, "Q", SOURCE)
        self.put(SOURCE + 0x4C, "I", ONE)
        self.put(SOURCE + 0x50, "Q", CHANNEL)
        # One sparse slot, both count and allocation set, 32 bits of inline capacity.
        for offset, value in ((0x58, 1), (0x5C, 1), (0x60, 1), (0x78, 1), (0x7C, 32)):
            self.put(SOURCE + offset, "I", value)
        self.put(SOURCE + 0x80, "i", -1)
        self.put(CHANNEL + 0x18, "Q", MODIFIER)
        self.put(CHANNEL + 0x24, "I", 1)
        self.set_modifier(first)
        before = self.clone(FIRST)
        first_read = self.execute(0x3D30E0, before + 8)
        self.set_modifier(second)
        after = self.clone(SECOND)
        require(before != after, "Target captures unexpectedly share storage")
        first_reread = self.execute(0x3D30E0, before + 8)
        second_read = self.execute(0x3D30E0, after + 8)
        require(first_read == first_reread, "Later source mutation changed first capture")
        return first_reread, second_read


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("reference_ucrt", type=Path)
    arguments = parser.parse_args()
    image = arguments.image.read_bytes()
    require(digest(image) == IMAGE_SHA256, "Local image SHA-256 mismatch")
    crt = reference_memory_functions(arguments.reference_ucrt)
    binding = target_application_binding(image)
    replay = CaptureReplay(image, crt)
    matrix = (
        ("qualified_at_both_captures", (EIGHT, True), (EIGHT, True), (EIGHT, EIGHT)),
        ("modifier_removed_between_captures", (EIGHT, True), None, (EIGHT, ONE)),
        ("modifier_loses_qualification", (EIGHT, True), (EIGHT, False), (EIGHT, ONE)),
        ("modifier_magnitude_changes", (EIGHT, True), (0x40200000, True), (EIGHT, 0x40200000)),
        ("modifier_added_after_first_capture", None, (EIGHT, True), (ONE, EIGHT)),
        ("adjacent_magnitudes_round_in_channel", (0x3F800001, True), (0x3F800002, True), (ONE, 0x3F800002)),
    )
    results = {}
    for name, first, second, expected in matrix:
        data = replay.case(first, second)
        require(data == expected, f"Native capture mismatch: {name}")
        results[name] = [f"{word:08x}" for word in data]
    print(json.dumps({
        "gameVersion": "1.17.0.0",
        "imageSha256": IMAGE_SHA256,
        "referenceUcrtSha256": REFERENCE_SHA256,
        "targetApplicationBinding": binding,
        "scope": "native source aggregator copy and already qualified single-channel multiplication",
        "rounding": "one eligible multiplicative row with base one: binary32(binary32(1 + magnitude) - 1)",
        "runtimePromotion": False,
        "firstAndSecondCaptureMultiplierBits": results,
        "unresolved": [
            "whether the live target application or another callback changes the source Shadow effect",
            "whether the same Shadow effect handle is eligible at both live captures",
        ],
    }, indent=2))


if __name__ == "__main__":
    main()
