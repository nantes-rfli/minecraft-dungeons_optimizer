"""Replay an independently frozen Truthseeker ordinary Lunge holdout.

The game performs primary damage selection, the original signed spec write,
fresh Committed installation and dispatch, the owner/HealthComponent and
attribute resolution, reference UCRT calculation, and the Melee Native
signed return. Resolved event, engine storage, service fixtures and capture
words delimit each execution. The game files stay in the caller's local root.
"""
import hashlib
import json
from pathlib import Path
from collections import deque
from fractions import Fraction
from datetime import datetime, timezone
from subprocess import check_output
import struct
import sys

LOCAL = Path(sys.argv[1]).resolve()
THIS = Path(__file__).resolve().parent
FROZEN = "a2587c98f9144d0077cd6df42a192cacd3316f04b91724d8a69d7ef309d0b962"
GAME_REVISION = "6f575fd5f8a51566e74eee5ac6b1fc72f748c1e5"
HOLDOUT = THIS / "truthseeker-primary-lunge-holdout.json"
CLAIM = "melee.truthseeker.ordinary-primary-lunge-custom-magnitude"
TERMINAL = "melee-signed-custom-magnitude-return"
VERIFIER = "Codex independent_held_review"
SCOPE = ("meleeId", "gameVersion", "build", "platform", "context")
CAPTURE_ORDER = ("DifficultyDealDamageMultiplier", "DealDamageMul", "DamageMultiplier", "TakeDamageMultiplier",
                 "MeleeAttackDamageIncrease", "MeleeAttackDamageMultiplier", "TakeMeleeDamageMultiplier")
POWER_EFFECT = "one-qualified-modifier-one-stack-one-channel-base1-custom-defaults"
PROVIDER = "sdk-22621-sse2-mxcsr-1f80"
ATTACK = "ordinary-primary-lunge-committed-tier1-same-target"
EXE = "eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
IMAGE = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECEIPT = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
STAGE = LOCAL / "phase6.8/native-stage2"
sys.path.insert(0, str(STAGE / "tools"))
from unicorn import Uc, UC_ARCH_X86, UC_MODE_64, UC_HOOK_CODE, UC_HOOK_MEM_INVALID
from unicorn import x86_const

BASE = 0x140000000
FIX = 0x52000000
STACK = FIX + 0x20008
STOP = FIX + 0x38000
KEY = 0x6000029bc
READS = ((0x7af7c3,0xb8),(0x7aef90,0x90),(0x7af053,0x68),(0x7af538,0x40),
         (0x7cf3ac,0x130),(0x7b0408,0xe0),(0x7b0427,0x108),(0x7b0446,0x158))
MAGNITUDE_POINTS = {
    0x7af552: ("signedHit", "XMM0"), 0x7af568: ("signedIncrease", "XMM0"),
    0x7af56f: ("sum", "XMM7"), 0x7af574: ("take", "XMM7"),
    0x7af066: ("damage", "XMM6"), 0x7af0d4: ("deal", "XMM6"),
    0x7af81f: ("difficulty", "XMM0"), 0x7b044f: ("power", "XMM7"),
    0x7b0454: ("melee", "XMM7"), 0x7b0459: ("takeMelee", "XMM7"),
}
CALC, COMPONENT, REGISTRY_LIST = (FIX + n for n in (0x28000, 0x3a000, 0x3c000))
CALL_DATA = FIX + 0x3d000
CATALOG = FIX + 0x3d900
TEMP_RECORD = FIX + 0x3da80
COOKED_RECORD = FIX + 0x3db00
ATTACH_OWNER = FIX + 0x3dc00
RECEIVER_ARRAY = FIX + 0x3de00
EQUIPPED_LIST = FIX + 0x3df00
EQUIPPED_RECORD = FIX + 0x3df80
EQUIPPED_DEST = FIX + 0x3e680
MODIFIER, AGGREGATOR, POWER_RECORD = FIX+0x34000, FIX+0x34800, FIX+0x34c00

def digest(data):
    return hashlib.sha256(data).hexdigest()

def unpack_word(float_value):
    return struct.unpack("<I", struct.pack("<f", float_value))[0]

def from_word(word):
    return struct.unpack(">f", struct.pack(">I", word))[0]

def date_now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def relative_checkout_bytes(repository_path):
    return check_output(["git", "show", GAME_REVISION + ":" + repository_path], cwd=LOCAL.parent)

def exact_round(value):
    """Encode normal rational with RN-even or zero. Frozen samples stay normal."""
    if not value:
        return 0
    sign = 0x80000000 if value < 0 else 0
    value = abs(value)
    exp = value.numerator.bit_length() - value.denominator.bit_length()
    if value < Fraction(2) ** exp:
        exp -= 1
    assert -126 <= exp <= 127
    position = value / Fraction(2) ** (exp - 23)
    bits, remainder = divmod(position.numerator, position.denominator)
    if 2 * remainder > position.denominator or 2 * remainder == position.denominator and bits % 2:
        bits += 1
    if bits == 1 << 24:
        bits >>= 1
        exp += 1
    return sign | ((exp + 127) << 23) | (bits - (1 << 23))

def exact_decode(word):
    if word & 0x7fffffff == 0:
        return Fraction(0)
    sign = -1 if word >> 31 else 1
    exp = (word & 0x7fffffff) >> 23
    return sign * ((word & 0x7fffff) | 0x800000) * Fraction(2) ** (exp - 150)

def multiply_words(left, right):
    if not left & 0x7fffffff or not right & 0x7fffffff:
        return (left ^ right) & 0x80000000
    return exact_round(exact_decode(left) * exact_decode(right))

def reference_factor(current, maximum):
    current_word = unpack_word(current)
    maximum_word = unpack_word(maximum)
    hp_ratio = exact_decode(exact_round(exact_decode(current_word) / exact_decode(maximum_word)))
    missing = exact_decode(exact_round(1 - hp_ratio))
    bonus = exact_decode(exact_round(missing / 2))
    return exact_round(1 + bonus)

class VM:
    def __init__(self, image):
        self.u = Uc(UC_ARCH_X86, UC_MODE_64)
        self.u.mem_map(BASE, (len(image) + 4095) & -4096)
        self.u.mem_write(BASE, image)
        self.u.mem_map(FIX, 0x40000)
        self.u.hook_add(UC_HOOK_MEM_INVALID, self.unmapped)
        self.u.hook_add(UC_HOOK_CODE, self.observe)
        self.data = {}
        self.offset = 0
        self.trace = []
        self.last = deque(maxlen=20)
        self.bindings = {}
        self.dispatch_fixture = False
        self.install_fixture = False
        self.sdk_power_inputs = None
        self.sdk_entry = None
        self.captures = []
        self.magnitude = {}
    def allocate(self, name):
        self.offset += 0x1000
        assert self.offset < 0x20000
        self.data[name] = FIX + self.offset
        return self.data[name]
    def reg(self, name, value=None):
        r = getattr(x86_const, "UC_X86_REG_" + name)
        if value is None:
            return self.u.reg_read(r)
        self.u.reg_write(r, value)
    def put(self, address, value, fmt="Q"):
        self.u.mem_write(address, struct.pack("<" + fmt, value))
    def read(self, address, fmt="Q"):
        return struct.unpack("<" + fmt, self.u.mem_read(address, struct.calcsize(fmt)))[0]
    def d(self, name):
        return self.data[name]
    def x(self):
        return self.reg("XMM0") & 0xffffffff
    def observe(self, _u, address, _size, _opaque):
        a = address - BASE
        self.last.append(a)
        if a in (0xa7ab30, 0xa5c0d6, 0xa6a710, 0x99c180, 0x99e4f0, 0x99e53f,
                 0x9b43e1, 0xa6a841, 0xa6a859, 0x7af54d, 0xa5c105, 0x99c19d,
                 0xa6a771, 0xa6a79e, 0x12567c3, 0x12567c7, 0xa6a7e5, 0xa6a80e, 0x7ba4b0, 0x353f60, 0x7b9af0, 0x7b9be9,
                 0xc14b20, 0xc14bd5, 0x9a6e50, 0x9a6fb5, 0x7b0370, 0x7b04c1,
                 0x172a08, 0x172b09, 0xb67390, 0x9856d8, 0x9b4100, 0x9b4385, 0x9b43a9, 0x9a0120,
                 0x3d3164, 0x3d316f, 0x7b02e0, 0x2f46ee5, 0x9cd8d7, 0x9cda25, 0x9cda27, 0x9bf0b4, 0x3ca102):
            self.trace.append(a)
        if a in (0x99c180, 0x99e4f0, 0x99e53f):
            self.bindings.setdefault(a, []).append(self.reg("RCX") if a != 0x99e53f else self.reg("RBX"))
        if a in (0xa6a841, 0xa6a859, 0x7af54d):
            self.bindings.setdefault(a, []).append((self.reg("RCX"), self.reg("RDX")))
        if a in (0xa5c105,0xa5c12e):
            self.bindings[a] = self.x()
        if a in MAGNITUDE_POINTS:
            label, register = MAGNITUDE_POINTS[a]
            self.magnitude[label] = self.reg(register) & 0xffffffff
        if address == self.sdk_entry:
            self.bindings["sdkPowf"] = self.x(), self.reg("XMM1") & 0xffffffff
        if a == 0xa6a710:
            self.bindings.setdefault(a,[]).append((self.reg("RCX"), self.reg("R8"), self.reg("R9")))
        if self.install_fixture and self.install_services(a):
            return
        if self.dispatch_fixture and self.dispatch_services(address, a):
            return
        if a in (0x10bcba0, 0x1cc2380):
            # Only the localized feedback-tag interning service inside a5c070.
            expected = self.read(self.reg("RSP"))-BASE
            assert expected in (0xa5c165, 0xa5c175), hex(expected)
            pointer = self.reg("RCX")
            self.put(pointer, 0x100001018)
            self.reg("RAX", pointer)
            self.reg("RIP", self.read(self.reg("RSP")))
            self.reg("RSP", self.reg("RSP") + 8)
        if a == 0x7b9af0:
            assert (self.reg("RCX"), self.reg("RDX")) == (self.d("owner"), self.d("health_class"))
            assert self.read(self.reg("RSP")) == BASE + 0xa6a7ec
    def ret(self, result=None):
        if result is not None:
            self.reg("RAX", result)
        rsp = self.reg("RSP")
        self.reg("RIP", self.read(rsp))
        self.reg("RSP", rsp + 8)
    def dispatch_services(self, address, a):
        if a == 0x2f46e31:
            assert self.read(self.reg("RSP")) == BASE + 0x354129
            dest, source, length = (self.reg(r) for r in ("RCX","RDX","R8"))
            assert length == 8
            self.u.mem_write(dest, bytes(self.u.mem_read(source, length)))
            self.ret(dest)
            return True
        if a == 0x351950:
            caller = self.read(self.reg("RSP")) - BASE
            assert caller in (0xbf05bf, 0x9a020f)
            assert self.reg("EDX") == 0
            out = self.reg("RCX")
            self.put(out, REGISTRY_LIST if caller == 0xbf05bf else RECEIVER_ARRAY)
            self.put(out + 0xc, 4, "i")
            self.ret()
            return True
        if a == 0xfe6e30:
            caller = self.read(self.reg("RSP")) - BASE
            assert caller in (0xc14bf0, 0x9a6fef), hex(caller)
            self.ret()
            return True
        if a in (0x10bcba0, 0x1cc2380):
            caller = self.read(self.reg("RSP")) - BASE
            assert caller in (0xa5c165, 0xa5c175, 0xa6a875, 0xa6a885)
            out = self.reg("RCX")
            self.put(out, 0 if caller in (0xa6a875, 0xa6a885) else 0x100001018)
            self.ret(out)
            return True
        if a == 0x3d4120 and self.capture_words is not None:
            i = len(self.captures)
            return_rva, descriptor = READS[i]
            assert self.read(self.reg("RSP")) == BASE + return_rva
            assert self.reg("R8") == self.d("spec")
            assert self.reg("RCX") == CALC and self.reg("RDX") == CALC + descriptor
            out = self.read(self.reg("RSP")+0x28)
            assert FIX+0x1e000 <= out < FIX+0x22000
            assert FIX+0x1e000 <= self.reg("R9") < FIX+0x22000
            self.captures.append(descriptor)
            self.put(out, self.capture_words[i], "I")
            self.ret(1)
            return True
        return False
    def install_services(self, a):
        caller = self.read(self.reg("RSP")) - BASE
        if a == 0x6e7a50:
            assert caller in (0x172b0e,0xb673e5) and self.reg("EDX") == 1
            out = self.reg("RCX")
            self.put(out, TEMP_RECORD if caller == 0x172b0e else COOKED_RECORD)
            self.put(out + 0xc, 1, "i")
            self.ret()
            return True
        if a == 0x2f46e2b:
            assert caller in (0xb673ff,0xb45f6f), hex(caller)
            dest, source, length = (self.reg(r) for r in ("RCX","RDX","R8"))
            assert length in (16,20)
            self.u.mem_write(dest, bytes(self.u.mem_read(source, length)))
            self.ret(dest)
            return True
        if a in (0x351bd0, 0x351ec0):
            dest = self.reg("RCX")
            assert self.reg("EDX") in (0,1)
            self.put(dest, EQUIPPED_RECORD if a == 0x351bd0 else EQUIPPED_DEST)
            self.put(dest + 0xc, 4, "i")
            self.ret()
            return True
        if a == 0xfe6e30:
            assert caller in (0xb6740d,0xb45fb1), hex(caller)
            self.ret()
            return True
        if a == 0x9bdce0:
            # Existing-registration notification/cleanup in a fresh empty array.
            assert caller == 0x9b4316 and self.read(COMPONENT+0x118,"I") == 0
            assert self.reg("EDX") == 0x15
            self.ret()
            return True
        if a == 0x1236450:
            assert caller == 0x9b4360 and self.reg("RCX") == self.d("source")
            self.ret()
            return True
        if a == 0x1249050:
            # UObject allocator for the resolved BP_Committed CDO. Caller-side class,
            # owning source, fresh Tier install and production list write still execute.
            assert caller == 0x9b438a
            assert self.reg("RCX") == self.d("asc_class") + 0x600 and self.reg("RDX") == self.d("source")
            self.ret(self.d("enchant"))
            return True
        return False

    def unmapped(self, _u, access, address, _size, _value, _opaque):
        print("unmapped", access, hex(address), "RIP", hex(self.reg("RIP")-BASE), "return", hex(self.read(self.reg("RSP"))-BASE), list(map(hex,self.last)), self.trace)
        return False
    def execute(self, start, end=STOP, **registers):
        self.reg("RSP", STACK)
        self.reg("MXCSR", 0x1f80)
        self.put(STACK, STOP)
        for r, value in registers.items():
            self.reg(r, value)
        address = end if end == STOP else BASE + end
        self.u.emu_start(BASE + start, address, count=10000)
        assert self.reg("RIP") == address, (hex(start), hex(self.reg("RIP")))
    def classinfo(self, name, inherited, cache_address=None):
        obj = self.allocate(name)
        full = inherited + [obj]
        self.put(obj + 0x30, obj + 0x100)
        self.put(obj + 0x38, len(inherited), "I")
        for index, entry in enumerate(full):
            self.put(obj + 0x100 + 8*index, entry + 0x30)
        if cache_address:
            self.put(BASE + cache_address, obj)
        return obj
    def configure(self):
        parent = self.classinfo("attribute", [], 0x4474ef8)
        proper = self.classinfo("health_attribute", [parent])
        decoy = self.classinfo("decoy_attribute", [parent])
        number = self.classinfo("number", [], 0x46520c0)
        floating = self.classinfo("float", [number])
        hero = self.classinfo("character", [], 0x4500e68)
        self.classinfo("mob", [hero], 0x450c2e0)
        self.classinfo("asc_class", [], 0x4474720)
        component = self.classinfo("actor_component_class", [], 0x4752860)
        self.classinfo("health_class", [component], 0x4507cc0)
        for idx, cache in enumerate((0x4754e68, 0x475c470, 0x4505e30, 0x4507b28, 0x450e918)):
            self.classinfo("other_component_" + str(idx), [component], cache)
        gear_class = self.classinfo("gear_class", [], 0x44ffd98)
        for s in ("enchant", "source", "owner", "target", "asc", "set", "property", "tls", "spec", "gear",
                  "gear_descriptor", "event", "weak_registry", "ctx"):
            self.allocate(s)
        self.put(self.d("owner"), BASE + 0x31d27d0)
        assert self.read(BASE + 0x31d27d0 + 0x5e8) == BASE + 0x7b9af0
        self.put(self.d("owner") + 0xa24, 4, "i")
        self.put(self.d("owner") + 0xa28, 601, "i")
        self.put(self.d("owner") + 0x10, hero)
        self.put(self.d("owner") + 0x118, 3, "B")
        self.put(self.d("owner") + 0x748, BASE + 0x31d32f0)
        self.put(self.d("owner") + 0x8b0, self.d("asc"))
        self.put(self.d("target") + 0xE8, self.d("owner"))
        self.put(self.d("target") + 0x2B4, 1, "B")
        self.put(self.d("asc") + 0x188, self.d("asc") + 0x410)
        self.put(self.d("asc") + 0x190, 2, "I")
        self.put(self.d("asc") + 0x410, self.d("set") + 0x180)
        self.put(self.d("asc") + 0x418, self.d("set"))
        self.put(self.d("set") + 0x180 + 0x10, decoy)
        self.put(self.d("set") + 0x180 + 0x38, 2719., "f")
        self.put(self.d("set") + 0x10, proper)
        self.put(self.d("property"), BASE + 0x351fa80)
        self.put(self.d("property") + 0x10, floating)
        self.put(self.d("property") + 0x20, proper)
        assert self.read(BASE + 0x42234ec, "I") == 0x38
        self.put(self.d("property") + 0x44, 0x38, "I")
        self.put(BASE + 0x4484ab0 + 0x10, self.d("property"))
        tls = self.d("tls")
        slot = self.read(BASE + 0x4792398, "I")
        assert 0 <= slot < 8
        self.reg("GS_BASE", tls)
        self.put(tls + 0x58, tls + 0x370)
        self.put(tls + 0x370 + 8*slot, tls + 0x420)
        self.put(tls + 0x420 + 0x20, 0x7fffffff, "i")

        self.put(self.d("enchant") + 0xE8, self.d("source"))
        self.put(self.d("enchant") + 0x108, self.d("gear"))
        self.put(self.d("gear") + 0x10, gear_class)
        gear_name = 0x023871
        self.put(self.d("gear") + 0x4d0, gear_name)
        self.put(self.d("gear") + 0x4d8, 1, "B")
        self.put(self.d("gear_descriptor") + 0x19c, 0xE, "B")
        catalog = BASE + 0x41db770
        self.put(catalog, self.d("gear_descriptor") + 0x500)
        self.put(catalog + 8, 1, "i")
        self.put(catalog + 0x34, 0, "i")
        self.put(catalog + 0x38, 0, "i")
        self.put(catalog + 0x40, 0)
        self.put(catalog + 0x48, 1, "i")
        self.put(self.d("gear_descriptor") + 0x500, gear_name)
        self.put(self.d("gear_descriptor") + 0x508, self.d("gear_descriptor"))
        self.put(self.d("gear_descriptor") + 0x510, -1, "i")
        registry = self.d("weak_registry")
        self.put(BASE + 0x4653588, registry + 0x100)
        self.put(BASE + 0x465359c, 32, "i")
        self.put(registry + 0x100, registry + 0x260)
        self.put(registry + 0x260 + 3 * 24, self.d("owner"))
        self.put(registry + 0x260 + 3 * 24 + 0x10, 491, "i")
        self.put(registry + 0x260 + 4 * 24, self.d("target"))
        self.put(registry + 0x260 + 4 * 24 + 0x10, 601, "i")
        self.put(self.d("event") + 0x448, self.d("event") + 0xcb0)
        self.put(self.d("event") + 0xcc0, 3, "i")
        self.put(self.d("event") + 0xcc4, 491, "i")
        self.put(self.d("spec") + 0x288, self.d("ctx"))

        self.put(BASE + 0x4484498, KEY)
        spec = self.d("spec")
        entry = spec + 0x550
        self.put(spec + 0x1e0, entry)
        self.put(spec + 0x1e8, 1, "I")
        self.put(spec + 0x218, 0, "I")
        self.put(spec + 0x228, 1, "I")
        self.put(entry, KEY)
        self.put(entry + 12, -1, "i")

    def run_dispatch(self, inputs, q):
        self.dispatch_fixture = True
        self.trace, self.bindings = [], {}
        self.captures = []
        self.magnitude = {}
        attributes = tuple(int(inputs["attributes"][name], 16) for name in CAPTURE_ORDER)
        self.capture_words = attributes[:6] + (q,) + attributes[6:]
        current, maximum = (from_word(int(inputs[key], 16)) for key in ("targetHealthBits", "targetMaxHealthBits"))
        assert 0 <= current <= maximum and maximum > 0
        assert self.read(self.d("spec")+0x298, "I") == int(inputs["internalPowerBits"], 16)
        spec, enchant, source, asc = (self.d(key) for key in ("spec","enchant","source","asc"))
        self.put(self.d("owner") + 0x10, self.d("character"))
        self.put(self.d("source") + 0x10, self.d("character"))
        assert self.read(enchant + 0x1d8,"I") == 1
        self.put(self.d("target") + 0x2b0, current, "f")
        self.put(self.d("set") + 0x38, maximum, "f")
        self.set_cooked_primary_hit(-140.)
        self.put(asc + 0x448, self.d("event") + 0xcb0)
        self.put(self.d("event") + 0xcc4, 491, "i")
        self.put(CALC, BASE + 0x31b9648)
        assert self.read(BASE + 0x31b9648 + 0x240) == BASE + 0x7b0370
        assert self.read(self.read(enchant) + 0x3d0) == BASE + 0xa6a710

        ctype = self.d("gear_class") + 0x600
        self.put(BASE + 0x4507580, ctype)
        self.put(ctype + 0x30, ctype + 0x100)
        self.put(ctype + 0x38, 0, "I")
        self.put(ctype + 0x100, ctype + 0x30)
        self.put(COMPONENT + 0x10, ctype)
        assert self.read(COMPONENT) == BASE + 0x322ed78
        assert self.read(COMPONENT + 0x118, "I") == 1
        self.put(source + 0x2b0, source + 0x550)
        self.put(source + 0x2c0, 1, "i")
        self.put(source + 0x2d8, 1, "i")
        self.put(source + 0x550, COMPONENT)

        ctx = self.d("ctx") + 0x70
        self.u.mem_write(ctx, bytes(0x50))
        self.put(ctx, self.d("ctx") + 0x850)
        self.put(ctx + 0xc, 3, "i")
        self.put(ctx + 0x2c, 32, "i")
        self.put(ctx + 0x38, -1, "i")
        self.put(ctx + 0x48, 1, "i")
        self.put(STACK + 0x28, CALL_DATA)
        self.put(STACK + 0x30, CALL_DATA + 0x40)
        self.execute(0xc14b20, STOP, RCX=source, RDX=CALL_DATA + 0x80, R8=spec, R9=asc)
        assert self.trace.count(0xc14bd5) == 1
        assert self.trace.count(0xa6a710) == self.trace.count(0xa6a859) == self.trace.count(0x9a6fb5) == 1
        assert self.bindings[0xa6a710] == [(enchant,spec,asc)]
        target = self.d("target")
        assert self.bindings[0x99c180] == self.bindings[0x99e4f0] == [target]
        assert self.bindings[0x99e53f] == [asc] and self.trace.count(0xa7ab30) == 1
        assert self.bindings[0xa5c105] == 0x3f000000
        assert self.bindings[0xa6a841] == self.bindings[0xa6a859] == [(spec, KEY)]
        rewritten = self.read(spec + 0x558, "I")
        factor = reference_factor(current, maximum)
        assert self.bindings[0xa5c12e] == factor
        assert rewritten == multiply_words(unpack_word(-140.), factor)
        self.execute(0x7b0370, STOP, RCX=CALC, RDX=spec)
        assert self.trace.count(0x7b04c1) == 1 and self.bindings[0x7af54d] == [(spec,KEY)]
        difficulty, deal, damage, take, increase, melee, q, take_melee = self.capture_words
        expected = exact_round(exact_decode(rewritten) - exact_decode(increase))
        checkpoints = {"signedHit": rewritten, "signedIncrease": increase ^ 0x80000000, "sum": expected}
        for stage, term in (("take",take),("damage",damage),("deal",deal),("difficulty",difficulty),
                            ("power",q),("melee",melee),("takeMelee",take_melee)):
            expected = multiply_words(expected, term)
            checkpoints[stage] = expected
        assert self.x() == expected and len(self.captures) == len(READS) and self.magnitude == checkpoints
        return {"entries":1, "callbacks":self.trace.count(0xa6a710),
                "rewritten":f"{rewritten:08x}", "factor":f"{factor:08x}", "customReturn":f"{self.x():08x}",
                "checkpoints":{name:f"{word:08x}" for name,word in self.magnitude.items()},
                "trace":[f"{i:x}" for i in self.trace]}

    def set_cooked_primary_hit(self, expected):
        source_bytes = (THIS/"truthseeker-primary-lunge-source-read.json").read_bytes()
        assert digest(source_bytes) == "615e5f70c3b7c06099ec20e6c2a4205cbf5c0d5c8a32e9466470ca795b2dec84"
        source = json.loads(source_bytes)["cooked"][0]
        assert source["itemId"] == "SoulKnife_Unique1" and source["type"] == "EMeleeAttackVariantType::TargetAndSplash"
        fp_word = int(source["damage"]["bits"],16)
        ratio_word = int(source["splash"]["bits"],16)
        frame, row = FIX+0x31000,FIX+0x31500
        target_owner, spec = self.d("owner"),self.d("spec")
        self.put(frame-0x80,row)
        self.put(frame-0x68,target_owner)
        self.put(row+0x30,0,"B")
        self.put(row+0x54,fp_word,"I")
        self.put(row+0x60,ratio_word,"I")
        self.execute(0x9cd5be,0x9cd5c7)
        self.execute(0x9cd8d3,0x9cda2d,RBP=frame,R15=target_owner)
        self.execute(0x9cdaa8,0x9cdab0)
        signed_hp = self.reg("XMM3") & 0xffffffff
        assert signed_hp == unpack_word(expected)
        self.execute(0x9bf0ab,0x9bf0b9,RSP=STACK-8,RDI=spec,RBX=KEY,XMM6=signed_hp)
        assert self.read(spec+0x558,"I") == signed_hp
        assert all(point in self.trace for point in (0x9cd8d7,0x9cda25,0x9bf0b4,0x3ca102))
        assert 0x9cda27 not in self.trace

    def attached_once(self):
        self.dispatch_fixture = False
        self.install_fixture = True
        self.trace = []
        gear, source, receiver = [self.d(k) for k in ("gear","source","enchant")]
        self.u.mem_write(receiver,bytes(0x400))
        self.execute(0xa49525, 0xa495a7, RBX=receiver)
        self.put(receiver+0xe8,source)
        assert self.read(receiver + 0x1dc, "B") == 0x15
        item_name_offset = 0x172a68 + 7 + self.read(BASE+0x172a6b,"i")
        assert self.u.mem_read(BASE+item_name_offset, 34) == "SoulKnife_Unique1".encode("utf-16le")
        native_rsp = STACK - 8
        native_rbp = native_rsp + 0x100
        self.execute(0x1729e0,0x172a25,RSP=native_rsp,RBP=native_rbp)
        self.execute(0x172af1,0x172b21,RSP=native_rsp,RBP=native_rbp)
        assert self.read(TEMP_RECORD,"B") == 0x15 and self.read(TEMP_RECORD+4,"I") == 1
        self.execute(0xb67390,STOP,RCX=CATALOG,RDX=native_rsp+0x50)
        assert self.read(CATALOG+0x78,"I") == 1
        assert self.read(COOKED_RECORD,"B") == 0x15 and self.read(COOKED_RECORD+4,"I") == 1
        assert self.read(CATALOG+0x70) == COOKED_RECORD

        self.put(self.d("gear_descriptor")+0x1b8,self.read(CATALOG+0x70))
        self.put(self.d("gear_descriptor")+0x1c0,self.read(CATALOG+0x78,"I"),"I")
        self.put(ATTACH_OWNER+0x4d0,self.read(gear+0x4d0))
        self.put(ATTACH_OWNER+0x4d8,1,"B")
        self.execute(0xb45dc0,STOP,RCX=ATTACH_OWNER+0x4d0,RDX=EQUIPPED_LIST)
        assert self.read(EQUIPPED_LIST+8,"I") == 1
        row = self.read(EQUIPPED_LIST)
        assert self.read(row,"B") == 0x15 and self.read(row+4,"I") == 1 and self.read(row+9,"B") == 1

        self.put(COMPONENT,BASE+0x322ed78)
        assert self.read(BASE+0x322ed78+0x3c8) == BASE+0x9a0120
        assert self.read(BASE+0x322ed78+0x3d8) == BASE+0x9b4100
        self.put(COMPONENT+0xe8, source)
        self.put(COMPONENT+0x110,COMPONENT+0x300)
        self.put(COMPONENT+0x118,0,"I")
        self.put(COMPONENT+0x11c,1,"I")
        self.put(ATTACH_OWNER,gear)
        self.put(ATTACH_OWNER+8,1,"B")
        self.put(BASE+0x44ac430,ATTACH_OWNER+0x500)
        metadata = ATTACH_OWNER+0x600
        self.put(ATTACH_OWNER+0x500+0x15*8,metadata)
        self.put(metadata+8,0)
        self.put(metadata+0x10,0,"I")
        self.put(BASE+0x44ac420,ATTACH_OWNER+0x700)
        self.put(ATTACH_OWNER+0x700+0x15*8,self.d("asc_class")+0x600)
        self.execute(0x985630,0x9b43e6,RCX=COMPONENT,RDX=EQUIPPED_LIST,R8=ATTACH_OWNER)
        assert self.trace.count(0x9856d8) == 1 and self.trace.count(0x9b43a9) == 1
        assert self.read(COMPONENT+0x118,"I") == 1
        assert self.read(COMPONENT+0x300) == receiver
        assert self.read(receiver+0x108) == gear and self.read(receiver+0x1d8,"I") == 1

        self.put(BASE+0x4507580,COMPONENT+0x600)
        enchant_base = self.d("asc_class")+0x700
        self.put(BASE+0x4507560,enchant_base)
        self.put(enchant_base+0x30,enchant_base+0x100)
        self.put(enchant_base+0x100,enchant_base+0x30)
        self.put(receiver+0x10,enchant_base)
        self.put(receiver+0xc,5,"i")
        registry_chunk = self.d("weak_registry")+0x260
        self.put(registry_chunk+5*24,receiver)
        self.put(registry_chunk+5*24+0x10,602,"i")
        self.install_fixture = False
        return {"item":"SoulKnife_Unique1","fixedCatalogCount":1,"equippedRecordCount":1,
                "attachedCount":1,"tier":1,"effectId":21,"trace":[f"{i:x}" for i in self.trace]}

    def load_sdk(self):
        from types import ModuleType
        reader_path = "research/native/ranged-final-20261101/pe_math.py"
        raw_reader = relative_checkout_bytes(reader_path)
        assert digest(raw_reader) == "05c657cd5a1f73577fdaaaa6ab25e5fe9bf9070b9cc88970c95095658c6f9a2d"
        power_table_path = "research/native/ranged-final-20261101/verification.json"
        power_table = relative_checkout_bytes(power_table_path)
        assert digest(power_table) == "47f76e7c6b1e10b7cec4b51cbb8afc086811234d631bc056b4e12e3434cc43b9"
        self.sdk_power_inputs = {row["itemPowerBits"]:row for row in json.loads(power_table)["completePowerCases"]}
        assert len(self.sdk_power_inputs) == 268
        reader = ModuleType("pinned_reference_pe_parser")
        exec(compile(raw_reader,reader_path,"exec"),reader.__dict__)
        mods = LOCAL/"ranged-final-20261101/crt-sdk"
        sdk = reader.PE(mods/"ucrtbase.dll")
        fwd = reader.PE(mods/"api-ms-win-crt-math-l1-1-0.dll")
        assert sdk.sha256 == "fbed69a52fdcf571dd37fe4cc63cb86ed3732b5b998807f14968788027c00754"
        assert fwd.sha256 == "6ea15153e8948e7fc9e0aee7cfc5cb7b9b8f872f94e6714bc510b9bc7291ad9b"
        assert sdk.exports["powf"] == 0x34630 and fwd.exports["powf"] == "ucrtbase.powf"
        self.u.mem_map(sdk.base,(len(sdk.im)+4095)&-4096)
        self.u.mem_write(sdk.base,bytes(sdk.im))
        self.put(BASE+0x3095e38,sdk.base+sdk.exports["powf"])
        self.put(sdk.base+0x1007d4,0,"I")
        mp_entry = sdk.base + sdk.exports["powf"]
        self.sdk_entry = mp_entry
        assert reader.import_checksum("powf") == 0xc6b8f5fd

    def reference_power(self, internal_word):
        if self.sdk_power_inputs is None:
            self.load_sdk()
        pin = self.sdk_power_inputs[internal_word]
        approved_input = int(internal_word,16)
        self.trace = []
        self.bindings = {}
        self.execute(0x3c99ee,0x3c99f9,RCX=self.d("spec"),XMM1=approved_input)
        assert self.read(self.d("spec")+0x298,"I") == approved_input
        self.execute(0x7b02e0,STOP,RDX=self.d("spec"))
        scalar = self.x()
        assert 0x2f46ee5 in self.trace
        base, exponent = self.bindings["sdkPowf"]
        assert base == unpack_word(1.25) and 0 <= from_word(exponent) <= 57
        self.execute(0x400bf0,STOP,RCX=MODIFIER)
        assert self.read(MODIFIER+0x110,"I") == 0x3f800000
        self.execute(0x3a9fbd,0x3aa055,RSP=STACK-8,RSI=MODIFIER,RBP=FIX+0x31000,XMM7=scalar,XMM8=approved_input)
        modified = self.reg("XMM6") & 0xffffffff
        self.execute(0x3d2510,STOP,XMM0=modified,EDX=1,R8D=1)
        stacked = self.x()
        self.put(AGGREGATOR+0x10,POWER_RECORD)
        self.put(AGGREGATOR+0x18,1,"i")
        self.put(AGGREGATOR+0x1c,1,"i")
        self.put(POWER_RECORD+0x10,stacked,"I")
        self.put(POWER_RECORD+0x21,1,"B")
        self.execute(0x3d30e0,STOP,RCX=AGGREGATOR,XMM1=0x3f800000)
        effective = self.x()
        assert 0x3d3164 in self.trace and modified == scalar
        model_stack = exact_round(exact_decode(exact_round(exact_decode(scalar) - 1)) + 1)
        model_effective = exact_round(exact_decode(exact_round(1 + exact_decode(model_stack))) - 1)
        assert (stacked, effective) == (model_stack, model_effective)
        assert (scalar,effective) == (int(pin["scalarBits"],16),int(pin["effectiveQBits"],16))
        return {"scalar":f"{scalar:08x}", "stacked":f"{stacked:08x}", "q":f"{effective:08x}",
                "powfExponent":f"{exponent:08x}"}

def main():
    frozen = HOLDOUT.read_bytes()
    assert digest(frozen) == FROZEN
    holdout = json.loads(frozen)
    started = date_now()
    assert holdout["frozenAt"] < started
    capture = STAGE / "self-file-experiments/verified-copy-20261024-a"
    receipt = (capture / "continuous-run.json").read_bytes()
    image = (capture / "mapped-image.bin").read_bytes()
    raw = LOCAL / "archive-1.17.0.0/extracted/Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
    assert digest(raw.read_bytes()) == json.loads(receipt)["binarySha256"] == EXE
    assert digest(image) == json.loads(receipt)["mappedImageSha256"] == IMAGE
    assert digest(receipt) == RECEIPT
    vm = VM(image)
    vm.configure()
    attachment = vm.attached_once()
    outputs, execution = [], []
    for row in holdout["nativeCases"]:
        params = row["input"]
        assert row["claim"] == CLAIM and (params["attack"],params["provider"],params["powerEffect"]) == (ATTACK,PROVIDER,POWER_EFFECT)
        power = vm.reference_power(params["internalPowerBits"])
        end = vm.run_dispatch(params,int(power["q"],16))
        outputs.append({"id":row["id"],"claim":CLAIM,"terminal":TERMINAL,"bits":end["customReturn"]})
        execution.append({"id":row["id"],"powerReplay":power,**end})
    approved = json.loads(relative_checkout_bytes("research/native/melee-soul-knife-adoption/authenticated-build.json"))
    originals = {k:r["sha256"] for k,r in approved["originals"].items()}
    derived = {k:r["sha256"] for k,r in approved["derived"].items()}
    assert len(derived.keys() & originals.keys()) == 0
    verified = date_now()
    result = {
        "schemaVersion":1,
        **{key:holdout[key] for key in SCOPE},
        "verifier":VERIFIER,"startedAt":started,"verifiedAt":verified,
        "holdoutFrozenAt":holdout["frozenAt"],"holdoutSha256":FROZEN,"oracleSha256":digest(Path(__file__).read_bytes()),
        "sourceSha256":{**originals,**derived},"outputs":outputs,"attachment":attachment,"nativeExecution":execution,
        "sourceReceiptSha256":digest((THIS/"truthseeker-primary-lunge-source-read.json").read_bytes()),
        "fixtureBoundary": [
            "Reference source, target and accepted primary Lunge frame already selected. Exact captures at 0x3d4120 are held external after checking calling instruction, spec, descriptor, and output slot.",
            "Initialized registry, asset class resolution and component storage. Native receiver list enumeration, candidate filter, target weak resolution and HealthComponent lookup execute.",
            "Exact original data movement recorded. External fixture replaces allocator/release, approved bounded memory moves, class object allocation, diagnostics and tag/name interning.",
            "Endpoint is signed Melee Native return. Combat effect acceptance and Health application are out of scope."
        ]
    }
    print(json.dumps(result,indent=2))

if __name__ == "__main__":
    main()
