"""Check bounded Shadow melee evidence using an already verified local image."""

import argparse
import hashlib
import json
import mmap
from pathlib import Path

from capstone import CS_ARCH_X86, CS_MODE_64, Cs
from capstone.x86_const import X86_OP_MEM, X86_REG_RIP
from unicorn import UC_ARCH_X86, UC_HOOK_CODE, UC_MODE_64, Uc
from unicorn.x86_const import UC_X86_REG_RAX, UC_X86_REG_RCX, UC_X86_REG_RDI, UC_X86_REG_RDX


IMAGE_SHA256 = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
BASE = 0x140000000


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_code(image):
    decoder = Cs(CS_ARCH_X86, CS_MODE_64)
    decoder.detail = True

    def instruction(address):
        return next(decoder.disasm(image[address:address + 15], address, count=1))

    def edge(address, operation, target):
        row = instruction(address)
        require((row.mnemonic, row.op_str) == (operation, target), f"Unexpected instruction at {address:#x}")

    def lea_target(address, expected_rva):
        row = instruction(address)
        operand = row.operands[1]
        require(row.mnemonic == "lea" and operand.type == X86_OP_MEM and operand.mem.base == X86_REG_RIP,
                f"No local reference at {address:#x}")
        resolved = row.address + row.size + operand.mem.disp
        require(resolved == expected_rva, f"Unexpected reference at {address:#x}")

    def literal(address, expected_rva, expected, encoding):
        lea_target(address, expected_rva)
        data = (expected + "\0").encode(encoding)
        require(image[expected_rva:expected_rva + len(data)] == data,
                f"Unexpected literal at {address:#x}")

    # The self-effect writes the same SetByCaller name used by its melee modifier.
    edge(0xB19769, "mov", "dword ptr [rdi + 0x4f0], 0x41000000")
    edge(0xB438C0, "call", "0xf7c400")
    literal(0xF7C43F, 0x349CDC2, "ShadowSplinterGameplayEffect", "utf-16le")
    lea_target(0xF7C463, 0xF7DA00)
    edge(0xF7DA0E, "jmp", "0xb20f20")
    edge(0xB43A00, "movss", "xmm6, dword ptr [rdi + 0x4f0]")
    literal(0xB43A0E, 0x32A6DE8, "Magnitude", "utf-16le")
    literal(0xB21123, 0x32A6DE8, "Magnitude", "utf-16le")
    edge(0xB43A29, "call", "0x3ca070")
    edge(0xB43A5B, "call", "qword ptr [rax + 0x590]")
    edge(0xB210EB, "call", "0x7c4970")
    edge(0xB21142, "mov", "byte ptr [rbp - 0x50], 3")
    edge(0xB21267, "mov", "byte ptr [rbp + 0x170], 1")
    edge(0xB212A9, "call", "0x796c70")
    literal(0xB2140F, 0x31BE6F0, "StatusEffect.Invisible", "ascii")
    edge(0xB2143E, "call", "0x3a79b0")
    edge(0x7A200B, "call", "0x7c4970")
    literal(0x7C49D2, 0x31B7430, "MeleeAttackDamageMultiplier", "utf-16le")
    edge(0x7A205F, "mov", "word ptr [r13 + 0x20], 0x100")
    edge(0x7B03E9, "lea", "rdx, [rdi + 0xe0]")
    edge(0x7B03F0, "lea", "rax, [rbp + 0x77]")
    edge(0x7B0403, "call", "0x3d4120")
    edge(0x7B044F, "mulss", "xmm7, dword ptr [rbp + 0x77]")

    # Ordinary target loop, spec construction and copy/reference dispatch.
    edge(0x9CDAE1, "call", "0x9befa0")
    edge(0x9BF055, "call", "0x3a0ba0")
    edge(0x3A0DBD, "call", "0x3b8c60")
    edge(0x3B8D41, "call", "0x3ac150")
    edge(0x3AC1DA, "call", "0x369400")
    edge(0x369442, "call", "0x3ac0e0")
    edge(0x3AC119, "cmp", "byte ptr [rdi + 0x21], 0")
    edge(0x3AC126, "call", "0x3d94b0")
    edge(0x3AC136, "call", "0x35b230")
    edge(0x9CDD4E, "call", "0xc14b20")
    edge(0x9CE15E, "call", "qword ptr [rax + 0x588]")
    edge(0x9CE46F, "call", "0xc13be0")
    edge(0x9CE4EA, "call", "qword ptr [rax + 0x48]")
    edge(0x9CE70F, "jne", "0x9cd5e0")
    edge(0x9CE855, "cmp", "byte ptr [rsp + 0x51], 3")
    edge(0x9CE85A, "jne", "0x9ce8cf")
    edge(0x9CE8BC, "cmp", "byte ptr [rdi + 0x1b0], 0")
    edge(0x9CE8C3, "je", "0x9ce8d3")
    edge(0x9CE8C8, "call", "0x7d1450")
    literal(0x7D146B, 0x31C2778, "StatusEffect.Invisible", "utf-16le")
    edge(0x7D14DB, "call", "qword ptr [rax + 0x608]")

    return {
        name: {"startRva": hex(start), "endExclusiveRva": hex(end),
               "sha256": hashlib.sha256(image[start:end]).hexdigest()}
        for name, start, end in (
            ("ordinaryMeleeTargetLoop", 0x9CD100, 0x9CEA41),
            ("shadowEffectConstructor", 0xB20F20, 0xB214E7),
            ("shadowSelfApply", 0xB43A00, 0xB43A61),
            ("captureStorageDispatch", 0x3AC0E0, 0x3AC146),
            ("invisibleRemovalRequest", 0x7D1450, 0x7D14E1),
        )
    }


def verify_dispatch(image):
    # Expose only the branch fragment and synthetic descriptor data to Unicorn.
    native = Uc(UC_ARCH_X86, UC_MODE_64)
    page = 0x3AC000
    storage = 0x52000000
    native.mem_map(BASE + page, 0x1000)
    native.mem_write(BASE + page, image[page:page + 0x1000])
    native.mem_map(storage, 0x1000)

    reached = []

    def stop_before_call(cpu, address, _size, _data):
        if address in (BASE + 0x3AC126, BASE + 0x3AC136):
            reached.append(address - BASE)
            cpu.emu_stop()

    native.hook_add(UC_HOOK_CODE, stop_before_call)
    results = []
    for index, (snapshot, expected) in enumerate(((1, 0x3AC126), (1, 0x3AC126), (0, 0x3AC136))):
        descriptor = storage + 0x40 * index
        source = storage + 0x400 + 0x40 * index
        native.mem_write(descriptor + 0x21, bytes([snapshot]))
        native.reg_write(UC_X86_REG_RDI, descriptor)
        # RAX is the already resolved aggregator storage returned by 0x3b1250.
        native.reg_write(UC_X86_REG_RAX, source)
        reached.clear()
        native.emu_start(BASE + 0x3AC119, 0, timeout=100000, count=10)
        require(reached == [expected], "Unexpected snapshot/reference dispatch")
        require(native.reg_read(UC_X86_REG_RCX) == descriptor + 0x28, "Wrong capture storage")
        require(native.reg_read(UC_X86_REG_RDX) == source, "Wrong source aggregator argument")
        results.append({"snapshotFlag": snapshot, "callSiteRva": hex(expected),
                        "storageAndSourceArguments": "matched"})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    arguments = parser.parse_args()
    with arguments.image.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as image:
        require(hashlib.sha256(image).hexdigest() == IMAGE_SHA256, "Local image SHA-256 mismatch")
        report = {
            "gameVersion": "1.17.0.0",
            "build": "12688467_cert_bugfixpatch1_2022-11-23",
            "imageSha256": IMAGE_SHA256,
            "originalCodeSpans": verify_code(image),
            "fragmentRuns": verify_dispatch(image),
            "runtimePromotion": False,
            "scope": "static writer, source capture, loop and cleanup; original storage dispatch to call site only",
            "unresolved": [
                "qualified effect state at each target's source capture",
                "state changes caused by callbacks between target iterations",
                "actual application, health, HUD, attack rate and profile-level DPS",
            ],
        }
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
