"""Execute bounded Windows x64 enchant routines using local authenticated game data."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from struct import pack, unpack
import sys


IMAGE_BASE = 0x140000000
HEAP = 0x40000000
STACK = 0x41010000
RETURN = 0x42000000
HOLDOUT = "5048fe2dead2be0ed91a889e33334217e6161c83d52cc6a90da64bf2b6e7c380"
AUTH = "d2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93"
RECEIPT = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"

# Ranges taken from the bounded original registration dispatch.
# The first range writes the tag to a compiler local. The second copies it and sets the ID.
TAG_REGISTRATION = {
    1: (0x142c4b, 0x142d31),
    3: (0x13ef5b, 0x13f041),
    4: (0x14089b, 0x140981),
    12: (0x13ec2b, 0x13ed11),
    16: (0x137b7b, 0x137c61),
    22: (0x143afb, 0x143be1),
    61: (0x137d3b, 0x137e21),
    66: (0x1442ab, 0x144391),
    94: (0x13992b, 0x139a11),
}
DEFAULT_REGISTRATION = {8: 0x13a95b, 37: 0x13df73, 51: 0x1406d3, 53: 0x13e6ad, 135: 0x13bfd3}
IDS = TAG_REGISTRATION.keys() | DEFAULT_REGISTRATION.keys()


def require_match(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: got {actual!r}, expected {expected!r}")


def pinned(path, expected):
    data = path.read_bytes()
    require_match(sha256(data).hexdigest(), expected, path.name)
    return data


def num(value, lo, hi):
    return type(value) is int and lo <= value <= hi


def partial(value):
    return value is None or isinstance(value, list) and any(partial(field) for field in value)


def row_supported(row, length, has_source):
    return (isinstance(row, list) and len(row) == length and type(row[0]) is int and row[0] in IDS
            and num(row[1], 0, 3) and (not has_source or num(row[2], 0, 3))
            and (length < 4 or num(row[3], 0, 100)) and (length < 5 or num(row[4], 0, 3)))


def known_inputs(family, case):
    fields = case[1:7] if family == "selection" else case[1:5] if family == "enumeration" else case[1:4]
    if family == "enumeration" and fields[2] is False:
        fields[3] = []
    if partial(fields):
        return "unknown"
    if family == "selection":
        index, point_balance, spent, gilded, owner, rows = fields
        valid = (num(index, 0, 100) and num(spent, 0, 1000) and num(point_balance, spent, 1000)
                 and num(gilded, 0, 1) and type(owner) is bool and isinstance(rows, list)
                 and len(rows) == 9 and all(row_supported(row, 3, False) and row[0] in {1, 3, 4, 8} and num(row[2], 0, 100) for row in rows))
    elif family == "enumeration":
        generated, fixed, gilded, gold = fields
        valid = (type(gilded) is bool and isinstance(generated, list) and len(generated) <= 9
                 and isinstance(fixed, list) and len(fixed) <= 4
                 and all(row_supported(row, 4, True) for row in generated)
                 and all(row_supported(row, 5, True) for row in fixed)
                 and (not gilded or row_supported(gold, 4, True)))
    else:
        incoming, instance, existing = fields
        valid = (num(instance, 1, 9) and isinstance(incoming, list) and isinstance(existing, list)
                 and len(incoming) + len(existing) <= 16
                 and all(row_supported(row, 3, True) for row in incoming)
                 and all(isinstance(row, list) and len(row) == 5 and type(row[0]) is int and row[0] in IDS and num(row[1], 1, 12)
                         and num(row[2], 1, 3) and num(row[3], 1, 9) and type(row[4]) is bool for row in existing))
    return "supported" if valid else "unsupported"


def packed_row(enchantment, level, source, invested):
    return pack("<B3xi xB2xi", enchantment, level, source, invested)


def read_row(data):
    return list(unpack("<B3xi xB2xi", data))


class NativeOracle:
    def __init__(self, image, tools):
        sys.path.insert(0, str(tools))
        import unicorn
        from unicorn import x86_const
        require_match(unicorn.__version__, "2.1.4", "Unicorn version")
        self.regs = x86_const
        self.machine = unicorn.Uc(unicorn.UC_ARCH_X86, unicorn.UC_MODE_64)
        self.machine.mem_map(IMAGE_BASE, (len(image) + 4095) & ~4095)
        self.machine.mem_write(IMAGE_BASE, image)
        self.machine.mem_map(HEAP, 0x20000)
        self.machine.mem_map(STACK - 0x10000, 0x20000)
        self.machine.mem_map(RETURN, 0x1000)
        self.machine.hook_add(unicorn.UC_HOOK_MEM_INVALID, self.invalid_memory)
        self.machine.mem_write(RETURN + 0x10, b"\xc3")
        self.machine.mem_write(RETURN + 0x20, b"\xc3")
        self.callbacks = []
        self.machine.hook_add(unicorn.UC_HOOK_CODE, self.note_callback, begin=RETURN + 0x10, end=RETURN + 0x20)
        for rva in (0x3517f0, 0x351bd0, 0x351ec0, 0x3fe070, 0x2f46e2b, 0xFE6E30, 0xB54050, 0xB7F050):
            self.machine.hook_add(unicorn.UC_HOOK_CODE, self.external_service,
                                  begin=IMAGE_BASE + rva, end=IMAGE_BASE + rva)
        self.tags = self.register()

    def write(self, address, fmt, *values):
        self.machine.mem_write(address, pack("<" + fmt, *values))

    def read(self, address, fmt, size):
        return unpack("<" + fmt, self.machine.mem_read(address, size))[0]

    def reg(self, name):
        return self.machine.reg_read(getattr(self.regs, "UC_X86_REG_" + name))

    def set_reg(self, name, value):
        self.machine.reg_write(getattr(self.regs, "UC_X86_REG_" + name), value)

    def execute(self, start, stops=(), *, resume=False, **registers):
        if not resume:
            self.write(STACK + 8, "Q", RETURN)
            self.set_reg("RSP", STACK + 8)
        for name, value in registers.items():
            self.set_reg(name, value)
        start = IMAGE_BASE + start
        endpoints = {IMAGE_BASE + rva for rva in stops} if stops else {RETURN}
        # Unicorn has multiple possible stops only via a hook.
        import unicorn
        def stop(machine, address, _size, _data):
            if address in endpoints:
                machine.emu_stop()
        hook = self.machine.hook_add(unicorn.UC_HOOK_CODE, stop, begin=min(endpoints), end=max(endpoints))
        try:
            self.machine.emu_start(start, 0, count=10000)
        finally:
            self.machine.hook_del(hook)
        terminal = self.reg("RIP")
        if terminal not in endpoints:
            raise ValueError(f"Native start {start:#x} reached unexpected endpoint {terminal:#x}")
        return terminal - IMAGE_BASE

    def invalid_memory(self, _machine, _access, address, _size, _value, _data):
        print(f"Native memory fault at PC {self.reg('RIP') - IMAGE_BASE:#x}, address {address:#x}",
              file=sys.stderr)
        return False

    def note_callback(self, _machine, address, _size, _data):
        label = "release" if address == RETURN + 0x10 else "reattach"
        obj = self.reg("RCX")
        self.callbacks.append([label, self.instance_number(self.read(obj + 0x108, "Q", 8)),
                               self.read(obj + 0x1dc, "B", 1), self.read(obj + 0x1d8, "i", 4)])

    def external_service(self, machine, address, _size, _data):
        rva = address - IMAGE_BASE
        argument = self.reg("RCX")
        if rva in (0x3517f0, 0x351bd0, 0x351ec0, 0x3fe070):
            count = self.read(argument + 8, "i", 4)
            if not 0 < count <= 16 or self.read(argument, "Q", 8):
                raise ValueError("Unexpected TArray allocation")
            self.write(argument, "Q", self.next_allocation)
            self.write(argument + 12, "i", 16)
            self.next_allocation += 0x200
        elif rva == 0x2f46e2b:
            size = self.reg("R8")
            if not 0 < size <= 16 * 16:
                raise ValueError("Unexpected external copy")
            machine.mem_write(argument, bytes(machine.mem_read(self.reg("RDX"), size)))
            self.set_reg("RAX", argument)
        elif rva in (0xB54050, 0xB7F050):
            self.set_reg("RAX", self.catalog_map if rva == 0xB54050 else self.catalog_key)
        stack = self.reg("RSP")
        self.set_reg("RIP", self.read(stack, "Q", 8))
        self.set_reg("RSP", stack + 8)

    def register(self):
        dispatch = HEAP + 0x1000
        self.write(IMAGE_BASE + 0x44ac430, "Q", dispatch)
        tags = {}
        for enchantment in sorted(IDS):
            row = HEAP + 0x2000 + enchantment * 0x180
            self.write(dispatch + enchantment * 8, "Q", row)
            if enchantment in TAG_REGISTRATION:
                set_tag, copy_tag = TAG_REGISTRATION[enchantment]
                frame = STACK - 0x600
                self.write(frame - 0x59, "Q", row + 0x120)
                self.execute(set_tag, (set_tag + 4,), RBP=frame)
                self.execute(copy_tag, (copy_tag + 12,), RBP=frame)
                require_match(self.reg("CL"), enchantment, "tag registration ID")
                tag = self.read(row + 0x120, "B", 1)
                self.write(row + 8, "Qi", row + 0x120, 1)
                tags[str(enchantment)] = tag
            else:
                call = DEFAULT_REGISTRATION[enchantment]
                self.execute(call - 2, (call,))
                require_match(self.reg("CL"), enchantment, "default registration ID")
                self.execute(0xa44f91, (0xa44fab,), RCX=row, EDX=enchantment)
                if enchantment == 8:
                    self.execute(0x13a960, (0x13a969,), RAX=row)
                tags[str(enchantment)] = None
        return tags

    def selection(self, case):
        label, index, balance, spent, gilded, owner_present, rows, allowed, expected_row = case
        screen, array, owner, point_flag = (HEAP + offset for offset in (0xc000, 0xc400, 0xc800, 0xcc00))
        self.write(IMAGE_BASE + 0x44adfa8, "Q", point_flag)
        require_match(self.read(IMAGE_BASE + 0x41da8f0, "i", 4), 3, "selection group count")
        self.next_allocation = HEAP + 0xe000
        self.write(screen + 0x40, "Qi", array, len(rows))
        self.write(screen + 0x88, "B", gilded)
        self.write(screen + 0x130, "Q", owner if owner_present else 0)
        self.write(owner + 0x298, "ii", balance, spent)
        for position, (enchantment, level, invested) in enumerate(rows):
            self.machine.mem_write(array + position * 16, packed_row(enchantment, level, 2, invested))
        before = bytes(self.machine.mem_read(array, len(rows) * 16))
        self.execute(0xaece90, RCX=screen, EDX=index)
        actual = self.reg("AL")
        require_match(actual, int(allowed), label + " CanEnchant")
        terminal = self.execute(0xaf0910, (0xaf0a7c, 0xaf0b66), RCX=screen, EDX=index)
        require_match(terminal, 0xaf0a7c if allowed else 0xaf0b66, label + " write path")
        expected = bytearray(before)
        if expected_row is not None:
            enchantment, level, invested = expected_row
            expected[index * 16:index * 16 + 16] = packed_row(enchantment, level, 2, invested)
        after = bytes(self.machine.mem_read(array, len(before)))
        require_match(after.hex(), expected.hex(), label + " all nine records")
        return {"case": label, "canEnchant": bool(actual), "terminalRva": hex(terminal),
                "rows": [read_row(after[i:i + 16]) for i in range(0, len(after), 16)]}

    def enumeration(self, case):
        label, normal, fixed, gilded, gold, expected = case
        self.next_allocation = HEAP + 0xe000
        item, result, generated_array, fixed_array, catalog, catalog_entry = (
            HEAP + offset for offset in (0xc000, 0xc100, 0xc200, 0xc300, 0xc500, 0xc700))
        self.catalog_map = HEAP + 0xc800
        self.catalog_key = HEAP + 0xc900
        key = 0x4216
        self.machine.mem_write(item, bytes(0x100))
        self.machine.mem_write(self.catalog_map, bytes(0x70))
        self.write(self.catalog_map, "Qi", catalog_entry, 1)
        self.write(self.catalog_map + 0x48, "i", 1)
        self.write(self.catalog_key, "Q", key)
        self.write(catalog_entry, "QQii", key, catalog, -1, -1)
        self.write(item + 0x18, "Qi", generated_array, len(normal))
        self.write(catalog + 0x1b8, "Qi", fixed_array, len(fixed))
        for pos, row in enumerate(normal):
            self.machine.mem_write(generated_array + 16 * pos, packed_row(*row))
        for pos, row in enumerate(fixed):
            self.machine.mem_write(fixed_array + 20 * pos, packed_row(*row[:4]) + pack("<B3x", row[4]))
        self.write(item + 0x60, "B", gilded)
        if gold is not None:
            self.machine.mem_write(item + 0x64, packed_row(*gold))
        self.execute(0xb45dc0, RCX=item, RDX=result)
        address = self.read(result, "Q", 8)
        count = self.read(result + 8, "i", 4)
        require_match(count, len(expected), label + " result length")
        rows = [read_row(self.machine.mem_read(address + pos * 16, 16)) for pos in range(count)]
        require_match(rows, expected, label + " ordered rows")
        return {"case": label, "rows": rows}

    @staticmethod
    def instance(number):
        return HEAP + 0x10000 + number * 0x100

    @staticmethod
    def instance_number(address):
        return (address - HEAP - 0x10000) // 0x100

    def dispatch(self, case):
        label, incoming, owner_item, existing, operations, expected = case
        component, entry, context, vtable, array = (HEAP + offset for offset in (0xc000, 0xc400, 0xc500, 0xd000, 0xe000))
        self.machine.mem_write(component, bytes(0x600))
        self.write(component + 0x110, "Qii", array, len(existing), 16)
        self.write(context, "QQ", self.instance(owner_item), 0)
        self.write(vtable + 0x4f8, "Q", RETURN + 0x10)
        self.write(vtable + 0x4f0, "Q", RETURN + 0x20)

        def make_object(position, enchantment):
            obj = HEAP + 0x12000 + position * 0x300
            self.machine.mem_write(obj, bytes(0x300))
            self.write(obj, "Q", vtable)
            self.write(obj + 0x1dc, "B", enchantment)
            return obj

        for pos, (enchantment, level, source, item, flag) in enumerate(existing):
            obj = make_object(pos, enchantment)
            self.write(array + 8 * pos, "Q", obj)
            self.write(obj + 0x108, "Q", self.instance(item))
            self.write(obj + 0x1d8, "i", level)
            self.write(obj + 0x1dd, "B", source)
            self.write(obj + 0x1e3, "B", flag)

        self.callbacks.clear()
        observed = []
        for index, (enchantment, level, source) in enumerate(incoming):
            count = self.read(component + 0x118, "i", 4)
            self.machine.mem_write(entry, packed_row(enchantment, level, source, 0))
            # The two early exits share a cleanup block, so record a PC before that block.
            endpoint = self.execute(0x9b4100, (0x9b4147, 0x9b42eb, 0x9b4306, 0x9b442b),
                                    RCX=component, RDX=entry, R8=context)
            if endpoint in (0x9b4147, 0x9b42eb):
                self.execute(endpoint, (0x9b4442,), resume=True)
                require_match(self.reg("RAX"), 0, "early exit return register")
                operation = "ignore" if endpoint == 0x9b4147 else "blocked"
            elif endpoint == 0x9b4306:
                # Bind the explicitly resolved class and object at the native allocation return.
                obj = make_object(count, enchantment)
                self.execute(0x9b438a, (0x9b440a,), resume=True, RAX=obj)
                operation = "new"
            else:
                operation = "release+reattach"
                calls = self.callbacks[-2:]
                require_match([call[:3] for call in calls],
                              [["release", owner_item, enchantment], ["reattach", owner_item, enchantment]],
                              label + " callback receiver and order")
                require_match(calls[1][3] - calls[0][3], level, label + " level between callbacks")
            require_match(operation, operations[index], label + " dispatch branch")
            observed.append(operation)
        objects = []
        for pos in range(self.read(component + 0x118, "i", 4)):
            obj = self.read(array + pos * 8, "Q", 8)
            objects.append([self.read(obj + 0x1dc, "B", 1), self.read(obj + 0x1d8, "i", 4),
                            self.read(obj + 0x1dd, "B", 1), self.instance_number(self.read(obj + 0x108, "Q", 8)),
                            bool(self.read(obj + 0x1e3, "B", 1))])
        require_match(objects, expected, label + " final object list")
        require_match(len(self.callbacks), operations.count("release+reattach") * 2, label + " callback count")
        return {"case": label, "operations": observed, "objects": objects, "callbacks": self.callbacks.copy()}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--local-root", required=True, type=Path)
    args = cli.parse_args()
    here = Path(__file__).resolve().parent
    holdout = json.loads(pinned(here / "holdout.json", HOLDOUT))
    auth_path = here.parent / "melee-soul-knife-adoption" / "authenticated-build.json"
    auth = json.loads(pinned(auth_path, AUTH))
    for field in ("gameVersion", "build", "platform"):
        require_match(holdout[field], auth[field], field)
    executable = auth["originals"]["originalExecutable"]
    pinned(args.local_root / "archive-1.17.0.0/extracted" / executable["locator"], executable["sha256"])
    stage = args.local_root / "phase6.8/native-stage2"
    capture = stage / "self-file-experiments/verified-copy-20261024-a"
    receipt = json.loads(pinned(capture / "continuous-run.json", RECEIPT))
    require_match(receipt["binarySha256"], executable["sha256"], "restoration input")
    image_sha = auth["derived"]["recoveredImage"]["sha256"]
    require_match(receipt["mappedImageSha256"], image_sha, "restoration output")
    image = pinned(capture / "mapped-image.bin", image_sha)

    rejects = []
    for family, case_index, field_index, replacement, expected in holdout["rejection"]:
        modified = deepcopy(holdout[family][case_index])
        modified[field_index] = replacement
        actual = known_inputs(family, modified)
        require_match(actual, expected, "pre-execution boundary check")
        rejects.append({"family": family, "index": case_index, "field": field_index, "classification": actual})

    oracle = NativeOracle(image, stage / "tools")
    result = {"holdoutSha256": HOLDOUT, "authSha256": AUTH, "executableSha256": executable["sha256"],
              "imageSha256": image_sha, "receiptSha256": RECEIPT, "registryTags": oracle.tags, "inputBoundary": rejects}
    for family in ("selection", "enumeration", "dispatch"):
        for case in holdout[family]:
            require_match(known_inputs(family, case), "supported", case[0])
        result[family] = [getattr(oracle, family)(case) for case in holdout[family]]
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
