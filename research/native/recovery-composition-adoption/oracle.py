#!/usr/bin/env python3
"""Independent Windows x64 recovery terminal replay with a pre-frozen case population."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import runpy
import struct
import subprocess
import tempfile

FROZEN_COMMIT = 'b110f0c9842d7f0671d7413fcf9c1f1526cc64de'
HOLDOUT_SHA = '8e6b8fa213af72ee35dbf069680ebdf5569fba8d6872418623f2f8e4dc240982'
PATH_PREFIX = 'research/native/recovery-composition-adoption'
EXECUTOR = 'Codex /root/recovery_native (Recovery Native verifier)'
SCOPE = {'gameVersion': '1.17.0.0', 'build': '12688467_cert_bugfixpatch1_2022-11-23', 'platform': 'windows-x64'}
AUTH_PATH = 'research/native/melee-soul-knife-adoption/authenticated-build.json'
AUTH_SHA = 'd2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93'
MACHINE_PATH = 'research/native/soul-composition-adoption/oracle.py'
MACHINE_SHA = 'e2c5daeb7538564f97256c5c01e10ed1cf02523ff0df3022e2944b8d32b73e41'
INDEX_SHA = '7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b'
MANIFEST_SHA = '06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e'
IMAGE_SHA = '04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3'
RECEIPT_SHA = '6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38'
PAK_INDEX_SHA = '79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224'
PACKAGE_NAMES = {'leeching': 'BP_Leeching', 'anima-melee': 'BP_AnimaConduitMelee',
                 'anima-ranged': 'BP_AnimaConduitRanged', 'heartstealer': 'BP_Claymore_Unique1Instance'}
PARENTS = {'leeching': 'Leeching', 'anima-melee': 'AnimaConduitMelee', 'anima-ranged': 'AnimaConduitRanged'}
READER_PINS = {'Probe.dll':'8bf9a1137079397b126eef26c6118933feb1b24ca7cc3f0dd7dad812ecb43df2',
               'UAssetAPI.dll':'4048337707660c7c3d810b37747049c85c228d0ed602112685098047bd59dbab'}
EXE = 'Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe'
LOC = 'Dungeons/Content/Localization/Game/en/Game.locres'
LOC_SHA = 'ad2c5866665bc87a6267b234a9cc5c373c5f4376f230abfe3638826134d7b5f6'
MAX_HP = 2**30
NORMAL = 2**-126

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def pin(path, digest):
    data = path.read_bytes()
    require(sha(data) == digest, f'wrong SHA-256 for {path}')
    return data

def stamp():
    return datetime.now(timezone.utc).isoformat(timespec='microseconds').replace('+00:00', 'Z')

def json_bytes(data):
    return (json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n').encode()

def bits(x):
    return struct.unpack('<I', struct.pack('<f', x))[0]

def number(word):
    return struct.unpack('<f', struct.pack('<I', int(word, 16) if isinstance(word, str) else word))[0]

def word(x):
    return f'{bits(x):08x}'

def hexword(x):
    return f'{x:08x}'

def heartstealer_locres(data):
    require(sha(data) == LOC_SHA and data[:17].hex() == '0e147475674a03fc4a15909dc3377f1b02', 'English Locres')
    string_offset, key_count, namespace_count = struct.unpack_from('<qII', data, 17)
    def read_string(offset):
        length, = struct.unpack_from('<i', data, offset)
        end = offset + 4 + abs(length)*(2 if length < 0 else 1)
        require(end <= len(data), 'Locres string bounds')
        text = data[offset+4:end].decode('utf-16-le' if length < 0 else 'utf-8')
        require(text.endswith('\0'), 'Locres string terminator')
        return text[:-1], end
    pos = 33
    found = []
    actual_key_count = 0
    for _ in range(namespace_count):
        namespace, pos = read_string(pos+4)
        count, = struct.unpack_from('<I', data, pos)
        pos += 4
        actual_key_count += count
        for _ in range(count):
            start = pos
            key, pos = read_string(pos+4)
            _, index = struct.unpack_from('<Ii', data, pos)
            pos += 8
            if namespace == 'ItemType' and key == 'Claymore_Unique1':
                found.append((index, start, pos))
    require(pos == string_offset and actual_key_count == key_count and len(found) == 1, 'Locres key extent')
    count, = struct.unpack_from('<i', data, pos)
    pos += 4
    strings = []
    for _ in range(count):
        start = pos
        text, pos = read_string(pos)
        pos += 4  # compact Locres reference count
        strings.append((text, start, pos))
    index, key_start, key_end = found[0]
    require(pos == len(data) and 0 <= index < len(strings) and strings[index][0] == 'Heartstealer', 'named English item identity')
    text, start, end = strings[index]
    return {'key': 'Claymore_Unique1', 'display': text, 'keyRange': [key_start, key_end], 'stringRange': [start, end]}

def authenticate(local, repo):
    auth = json.loads(pin(repo/AUTH_PATH, AUTH_SHA))
    official = local/'gameplay-evidence-20261206'
    index = pin(official/'official-index.json', INDEX_SHA)
    manifest_data = pin(official/'official-manifest.json', MANIFEST_SHA)
    release, = [r for r in json.loads(index)['dungeons'] if r['version']['name'] == SCOPE['build']]
    require(release['manifest']['size'] == len(manifest_data) and release['manifest']['sha1'] == hashlib.sha1(manifest_data).hexdigest(), 'release index -> official manifest')
    manifest = json.loads(manifest_data)['files']
    archive = local/'archive-1.17.0.0/extracted'
    def original(path):
        hs1, hs256 = hashlib.sha1(), hashlib.sha256()
        with (archive/path).open('rb') as stream:
            while block := stream.read(8*1024*1024):
                hs1.update(block)
                hs256.update(block)
        size = (archive/path).stat().st_size
        expected = manifest[path]['downloads']['raw']
        previous = auth['originals']['originalExecutable' if path == EXE else path]['sha256']
        require(size == expected['size'] and hs1.hexdigest() == expected['sha1'] and hs256.hexdigest() == previous, f'original manifest and SHA256: {path}')
        return {'size': size, 'sha1': hs1.hexdigest(), 'sha256': hs256.hexdigest()}
    executable = original(EXE)
    stage = local/'phase6.8/native-stage2'
    recovered = stage/'self-file-experiments/verified-copy-20261024-a'
    receipt = json.loads(pin(recovered/'continuous-run.json', RECEIPT_SHA))
    image = pin(recovered/'mapped-image.bin', IMAGE_SHA)
    require(receipt['binarySha256'] == executable['sha256'] and receipt['mappedImageSha256'] == IMAGE_SHA, 'mapped-image linkage')
    pin(repo/MACHINE_PATH,MACHINE_SHA)
    machine = runpy.run_path(str(repo/MACHINE_PATH))
    pak_index = json.loads(pin(local/'phase6.8/pak-indexes.json', PAK_INDEX_SHA))
    lookup = {name.casefold()+'.uasset': id for id,name in PACKAGE_NAMES.items()}
    paths, archive_rows = {}, {}
    for pak in pak_index:
        require(pak['indexSha1Verified'] and pak['mount'].startswith('../../../'), 'PAK index integrity')
        for row in pak['entries']:
            full = pak['mount'][9:]+row['name']
            archive_rows[full] = ('Dungeons/Content/Paks/'+pak['pak'], row)
            ident = lookup.get(Path(full).name.casefold())
            if ident:
                require(ident not in paths, f'duplicate Cooked identity {ident}')
                paths[ident] = full.removesuffix('.uasset')
    require(set(paths) == set(PACKAGE_NAMES), 'all recovery package identities')
    member_paths = {LOC} | {stem+ext for stem in paths.values() for ext in ('.uasset','.uexp')}
    paks = {name: original(name) for name in sorted({archive_rows[path][0] for path in member_paths})}
    reader = local/'phase6.8/uasset-probe/bin/Debug/net10.0/Probe.dll'
    for name, digest in READER_PINS.items():
        pin(reader.with_name(name), digest)
    members, package_proof = {}, {}
    with tempfile.TemporaryDirectory(prefix='recovery-native-pak-') as directory:
        root = Path(directory)
        for path in sorted(member_paths):
            pak,row = archive_rows[path]
            with (archive/pak).open('rb') as stream:
                stream.seek(row['offset'])
                _,length,size,method,digest,flags,blocks = struct.unpack('<QQQB20sBI', stream.read(50))
                require(length == size == row['size'] and row['headerSize'] == 50 and method == flags == blocks == 0 and digest.hex() == row['sha1'], f'stored member structure {path}')
                raw = stream.read(size)
            require(len(raw) == size and hashlib.sha1(raw).digest() == digest, f'stored member hash {path}')
            members[path] = {'pak': pak, 'headerOffset': row['offset'], 'payloadOffset': row['offset']+50, 'size': size, 'sha1': digest.hex(), 'sha256': sha(raw)}
            if path == LOC:
                identity = heartstealer_locres(raw)
            else:
                member_path = root/path
                member_path.parent.mkdir(parents=True, exist_ok=True)
                member_path.write_bytes(raw)
        listing = root/'requested.json'
        ordered = list(paths.values())
        listing.write_text(json.dumps(ordered))
        subprocess.run([local/'phase6.8/tools/dotnet/dotnet',reader,root,listing,root], check=True, timeout=120,
                       env=dict(os.environ,DOTNET_CLI_HOME=str(root),DOTNET_SKIP_FIRST_TIME_EXPERIENCE='1'),stdout=subprocess.DEVNULL)
        compare = json.loads((root/'summary.json').read_bytes())
        require([r['path'] for r in compare]==ordered and all(r['binaryEquality'] for r in compare), 'Cooked probe binary equality')
        for id,path in paths.items():
            data = json.loads((root/(path.replace('/','_')+'.json')).read_bytes())
            cdo, = [x for x in data['Exports'] if x['ObjectName'].casefold() == ('Default__'+PACKAGE_NAMES[id]+'_C').casefold()]
            parent = data['Exports'][cdo['ClassIndex']-1]['SuperIndex']
            require(parent < 0, f'Cooked class parent for {id}')
            parent_name = data['Imports'][-parent-1]['ObjectName']
            fields = {x['Name']: x.get('Value') for x in cdo['Data']}
            row = {'path':path,'export':cdo['ObjectName'],'nativeOrBlueprintParent':parent_name,'declaredFieldNames':sorted(fields),'binaryEquality':True}
            if id == 'heartstealer':
                require(fields.get('ItemIdName') == 'Claymore_Unique1' and [x['Value'] for x in fields['ItemId'] if x['Name']=='SerializedId'] == ['Claymore_Unique1'], 'Heartstealer item name and serialized ID')
                row['rawItemType'] = 'Claymore_Unique1'
            else:
                require(parent_name == PARENTS[id], f'Native effect class {id}')
                if id == 'anima-ranged':
                    require(set(fields)=={'HealingPerSoulFactorBase'} and bits(fields['HealingPerSoulFactorBase'])==0x3d23d70a, 'ranged Cooked 0.04f override')
                    row['factorBaseBits'] = word(fields['HealingPerSoulFactorBase'])
                else:
                    require(not fields, f'{id} has no override')
            package_proof[id] = row
    return machine, image, stage/'tools', {
        'schemaVersion':1,**SCOPE,'authenticatedBuildPath':AUTH_PATH,'authenticatedBuildSha256':AUTH_SHA,
        'machineRunner':{'path':MACHINE_PATH,'sha256':MACHINE_SHA},'releaseIndexSha256':INDEX_SHA,'manifestSha256':MANIFEST_SHA,
        'originalExecutable':executable,'mappedImageSha256':IMAGE_SHA,'reconstructionReceiptSha256':RECEIPT_SHA,
        'pakIndexSha256':PAK_INDEX_SHA,'originalPaks':paks,'readerSha256':READER_PINS,'members':members,
        'localizedItemTypeIdentities':{'heartstealer':identity},'packages':package_proof,
    }

class Boundary(Exception):
    def __init__(self, status, reason, trace=None):
        super().__init__(reason)
        self.status = status
        self.reason = reason
        self.trace = trace

def unknown(reason):
    raise Boundary('unknown',reason)

def unsupported(reason, trace=None):
    raise Boundary('unsupported',reason,trace)

def fields(x, keys):
    if type(x) is not dict or set(x)-keys:
        unsupported('foreign fields or input type')
    if any(x.get(k) is None for k in keys):
        unknown('missing or null required input')

def finite_scalar(x, lower, upper, *, zero=False):
    if type(x) not in (int,float) or not math.isfinite(x) or x < lower or x > upper:
        return False
    if x == 0:
        return zero and bits(x) == 0
    return abs(number(bits(x))) >= NORMAL and abs(x) >= NORMAL

def owner_health(current, maximum):
    if not finite_scalar(maximum,0,MAX_HP) or not finite_scalar(current,0,maximum):
        unsupported('living owner Health range')

def request_input(x):
    base = {'kind','tier','role','ownerCurrent','ownerMax'}
    if type(x) is not dict or set(x)-base-{'victimCurrent','victimMax'}:
        unsupported('request object or foreign fields')
    if x.get('kind') is None:
        unknown('missing recovery kind')
    victim = {'victimCurrent','victimMax'} if x.get('kind')=='leeching' else set()
    fields(x,base|victim)
    if type(x['kind']) is not str or x['kind'] not in PARENTS or type(x['tier']) is not int or not 1<=x['tier']<=3 or type(x['role']) is not int or x['role']!=3:
        unsupported('unsupported recovery kind, Tier, or role')
    owner_health(x['ownerCurrent'],x['ownerMax'])
    if victim and (not finite_scalar(x['victimMax'],0,MAX_HP) or
                   not finite_scalar(x['victimCurrent'],-MAX_HP,x['victimMax'],zero=True)):
        unsupported('victim Health range')

def apply_input(x):
    fields(x,{'ownerCurrent','ownerMax','setByCaller','multiplier'})
    owner_health(x['ownerCurrent'],x['ownerMax'])
    if not finite_scalar(x['setByCaller'],0,MAX_HP,zero=True) or not finite_scalar(x['multiplier'],0,4,zero=True):
        unsupported('SetByCaller or receive snapshot range')

def sequence_input(x):
    fields(x,{'ownerCurrent','ownerMax','events'})
    owner_health(x['ownerCurrent'],x['ownerMax'])
    if type(x['events']) is not list or not 1<=len(x['events'])<=32:
        unsupported('event list range')
    seen = set()
    for event in x['events']:
        if event is None:
            unknown('missing event')
        if type(event) is not dict:
            unsupported('event type')
        id = event.get('id')
        if id is None:
            unknown('missing event id')
        if type(id) is not str or re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,63}',id) is None or id in seen:
            unsupported('invalid or duplicate event id')
        seen.add(id)
        kind=event.get('kind')
        if kind is None:
            unknown('missing event kind')
        if kind=='health-observation':
            fields(event,{'id','kind','current'})
            owner_health(event['current'],x['ownerMax'])
        else:
            if type(kind) is not str or kind not in PARENTS:
                unsupported('unsupported event kind')
            if event.get('multiplier') is None:
                unknown('missing event receive snapshot')
            if not finite_scalar(event['multiplier'],0,4,zero=True):
                unsupported('event receive snapshot range')
            request = {k:v for k,v in event.items() if k not in ('id','multiplier')}
            request_input({**request,'ownerCurrent':x['ownerCurrent'],'ownerMax':x['ownerMax']} if 'ownerCurrent' not in request and 'ownerMax' not in request else {**request,'foreign-owner-health':0})

def replay_type(machine):
    Native, base, ram, sp = (machine[n] for n in ('Native','BASE','RAM','SP'))
    class Recovery(Native):
        ownerActor, victimActor, owner, victim, enchant = [ram+i*0x1000 for i in range(16,21)]
        asc, actorVtable, ascVtable, health, prop = [ram+i*0x1000 for i in range(21,26)]
        calc, spec, cap, agg, rows = [ram+i*0x1000 for i in range(26,31)]
        temp, effect = [ram+i*0x1000 for i in range(31,33)]
        key = 0x20000000f

        def __init__(self, image, tools, proof):
            super().__init__(image,tools)
            self.proof = proof
            self.assert_original_bindings()

        def rip_target(self,rva):
            require(self.image[rva:rva+2] in (b'\x48\x8b',b'\x48\x8d',b'\x4c\x8b',b'\x4c\x8d'),f'RIP reference {rva:x}')
            return rva+7+struct.unpack_from('<i',self.image,rva+3)[0]

        def assert_original_bindings(self):
            self.clear()
            for insn,dest,name in [(0xa675de,0x4484498,'Leeching setter'),(0x9893f3,0x4484498,'Anima setter'),
                                   (0x7b015d,0x4484498,'common getter'),(0x7d0492,0x4484d30,'ReceiveHealingMultiplier'),
                                   (0x7c1832,0x4484a88,'Health')]:
                require(self.rip_target(insn)==dest,name+' key/attribute identity')
            for rva,field,offset in [(0x4234548,'BaseHealFactor',0x1fc),(0x4234570,'HealPerLevelFactor',0x1f8),
                                     (0x41e3660,'HealingPerSoulFactorBase',0x204),(0x41e3688,'HealingPerSoulFactorPerLevel',0x200)]:
                ptr=self.field(base+rva,'Q')-base
                require(self.image[ptr:ptr+len(field)+1]==field.encode()+b'\0' and self.field(base+rva+0x24,'I')==offset,'original reflected field '+field)
            require(self.field(base+0x31bcb80+0x240,'Q')==base+0x7b0090,'common calculator vtable')
            require(self.field(base+0x342f8c0+0x250,'Q')==base+0x7cebc0,'Health pre-write vtable')
            require(self.field(base+0x351fa80+0x350,'Q')==base+0x1230d60,'FloatProperty store vtable')
            self.run(0x7d0460)
            require(self.reg('RAX')==base+0x4484d30,'actual ReceiveHealingMultiplier descriptor return')
            self.run(0x7c1800)
            require(self.reg('RAX')==base+0x4484a88,'actual Health descriptor return')
            self.run(0x79eb9c,0x79eba2,RDI=self.calc+0x40)
            snapshot=self.field(self.calc+0x60,'H')
            self.run(0xa53929,0xa53930,RBP=self.temp)
            leech_op=self.field(self.temp+0x160,'B')
            self.run(0x97cb56,0x97cb5c,RBP=self.temp,RSP=sp-8)
            self.run(0x99cd81,0x99cd86,reset=False)
            self.run(0x99cf20,0x99cf24,reset=False)
            anima_op=self.field(self.temp-0x78+0x20,'B')
            require(snapshot==0x101 and leech_op==anima_op==0,'native target snapshot and additive operation')
            self.run(0xa2c5bb,0xa2c5c7,RSP=sp-8)
            require(self.field(sp-8+0x38,'Q')==base+0xa2ba60,'original OnSoul.Absorb callback pointer write')
            soul_name=self.rip_target(0xa07576)
            require(self.image[soul_name:soul_name+12]==b'Soul.Absorb\0' and self.rip_target(0xa07f0f)==soul_name and self.rip_target(0xa27ba0)==soul_name,'Soul.Absorb original name binding')
            self.run(0x150b20,0x150b55,RBP=self.temp+0x200,RSP=sp-8)
            fixed=bytes(self.cpu.mem_read(sp-8+0x78,20))
            require(struct.unpack_from('<B3xI',fixed)==(12,1) and fixed[16]==2,'Heartstealer catalog Leeching I and separate rarity')
            name=self.rip_target(0x150bb9)
            display=self.rip_target(0x150c80)
            require(self.image[name:name+34]=='Claymore_Unique1\0'.encode('utf-16-le') and self.image[display:display+24]=='Heartstealer'.encode('utf-16-le'),'Heartstealer named catalog registration')
            self.proof['nativeBinding']={
                'sharedSetByCallerKeyRva':'0x4484498','receiveHealingAttributeRva':'0x4484d30','healthAttributeRva':'0x4484a88',
                'customCalculator':'0x7b0090','healthPreWrite':'0x7cebc0','floatPropertyWrite':'0x1230d60',
                'soulAbsorb':{'nameRva':hex(soul_name),'delegateCallbackRva':'0xa2ba60','delegatePointerWriteRva':'0xa2c5c2'},
                'heartstealer':{'rawItemType':'Claymore_Unique1','fixedRecordBits':fixed.hex(),'enchantmentId':12,'tier':1,'rarity':2,
                  'recordWriterInterval':['0x150b20','0x150b55'],'sameRegistrationIdentityRvas':['0x150bb9','0x150c80'],'registeredFixedArrayCallRva':'0x150cd9'},
                'captureDescriptorFlags':hex(snapshot),'healModifierOperation':{'leeching':leech_op,'anima':anima_op},
                'mxcsr':'1f80','unicornVersion':self.uc.__version__,
            }

        def configure(self,current,maximum,victim_current,victim_maximum):
            self.clear()
            self.max_by_component={self.owner:maximum,self.victim:victim_maximum}
            for actor,comp,value in [(self.ownerActor,self.owner,current),(self.victimActor,self.victim,victim_current)]:
                self.put(comp+0xe8,'Q',actor)
                self.put(comp+0x2b0,'IB',bits(value),1)
                self.put(actor+0x118,'B',3)
                self.put(actor,'Q',self.actorVtable)
                self.put(actor+0x748,'Q',self.actorVtable)
            self.put(self.asc,'Q',self.ascVtable)
            self.put(self.effect,'Q',self.actorVtable)
            self.put(self.enchant+0xe8,'Q',self.ownerActor)
            self.put(base+0x454ced0,'B',0)  # explicit direct processing branch
            self.put(base+0x4484498,'Q',self.key)
            for descriptor in (self.calc+0x40,self.cap):
                self.put(descriptor+0x10,'Q',self.prop+0x100)
                self.put(descriptor+0x20,'H',0x101)
            self.put(self.cap+0x28,'Q',self.agg)
            self.put(base+0x4484a98,'Q',self.prop)
            self.put(self.prop,'Q',base+0x351fa80)
            self.put(self.prop+0x44,'i',0x34)
            self.put(base+0x44b0938,'Q',self.prop+0x500)
            self.put(self.prop+0x500,'i',0)
            self.put(self.health,'Q',base+0x342f8c0)
            self.put(self.health+0x34,'ff',current,maximum)
            self.put(self.health+0x4c,'f',0)
            self.put(self.health+0x6c,'f',0)

        def prepare_spec(self,spec,value=-77):
            self.put(spec+0x30,'QI',self.cap,1)
            self.put(spec+0x1e0,'QI',self.rows,2)
            self.put(spec+0x218,'i',0)
            self.put(spec+0x228,'i',1)
            self.put(self.rows,'QfiiQfii',self.key+2**32,-33,1,0,self.key,value,-1,0)

        def max_provider(self,trace):
            comp=self.reg('RCX')
            require(comp in self.max_by_component,'MaxHealth read belongs to scoped owner or victim')
            value=self.max_by_component[comp]
            trace.setdefault('explicitMaxHealthReads',[]).append(['owner' if comp==self.owner else 'victim',word(value)])
            rsp=self.reg('RSP')
            ret=self.field(rsp,'Q')
            self.set('XMM0',bits(value))
            self.set('RSP',rsp+8)
            self.set('RIP',ret)

        def terminal(self,start,ends,handlers,**registers):
            stop_at=[]
            def stop(rva):
                def handler(_size):
                    stop_at.append(rva)
                    self.cpu.emu_stop()
                return handler
            self.prepare(**registers)
            with self.hooks({**handlers,**{rva:stop(rva) for rva in ends}}):
                try:
                    self.cpu.emu_start(base+start,machine['RETURN'],count=100000)
                except Exception as error:
                    raise RuntimeError(f'Native {start:#x} at {self.reg("RIP")-base:#x}') from error
            require(len(stop_at)==1 and self.reg('RIP')==base+stop_at[0],f'actual terminal halt after {start:x}: {self.reg("RIP")-base:x}')
            self.intervals.add((start,stop_at[0]))
            return stop_at[0]

        def request(self,x):
            request_input(x)
            current,maximum=x['ownerCurrent'],x['ownerMax']
            self.configure(current,maximum,x.get('victimCurrent',0),x.get('victimMax',maximum))
            kind=x['kind']
            trace={'enchantmentId':{'leeching':12,'anima-melee':16,'anima-ranged':61}[kind],
                   'ownerCurrentBits':word(current),'ownerMaxBits':word(maximum),'resolvedTier':x['tier'],'role':3}
            value=self.leech(x,trace) if kind=='leeching' else self.anima(x,trace)
            if value['requested'] and (number(value['rawBits'])<NORMAL or 0<number(value['setByCallerBits'])<NORMAL):
                unsupported('Native request outside normal arithmetic scope',trace)
            return value,trace

        def leech(self,x,trace):
            self.run(0xa53635,0xa536a6,RBX=self.enchant,RSP=sp-8)
            require(self.field(self.enchant+0x1dc,'B')==12 and self.field(self.field(self.enchant,'Q')+0x3d8,'Q')==base+0xa67440,'Leeching Native virtual binding')
            require(self.get(self.enchant+0x1f8,'II')==(0x3ca3d70a,0x3d4ccccd),'Leeching Native default coefficient fields')
            self.run(0xa74c20,RCX=self.enchant,RDX=x['tier'])
            require(self.field(self.enchant+0x1d8,'I')==x['tier'],'resolved Leeching Tier setter')
            trace.update({'victimCurrentBits':word(x['victimCurrent']),'victimMaxBits':word(x['victimMax']),
                          'callbackRva':'a67440','bindingRva':'328d508','observedRole':None,'preApplyNotification':False})
            self.prepare_spec(self.spec)
            def max_value(_):
                self.max_provider(trace)
            def notify(size):
                trace['preApplyNotification']=True
                self.skip(size)
            def death(_):
                trace['targetDead']=(self.reg('RAX')&255)!=0
            def role(_):
                trace['observedRole']=self.reg('EAX')
            def full(_):
                trace['ownerFull']=(self.reg('RAX')&255)!=0
            def make_spec(size):
                require(self.reg('RCX')==self.spec and self.reg('RDX')==self.asc,'Leeching initializes scoped owner ASC spec')
                self.skip(size,self.spec)
            def coefficient(_):
                trace['coefficientBits']=hexword(self.reg('XMM0')&0xffffffff)
            def keyed_write(_):
                require(self.reg('RCX')==self.spec and self.reg('RDX')==self.key,'Leeching writes exact selected key in same spec')
                trace['rawBits']=hexword(self.reg('XMM2')&0xffffffff)
            end=self.terminal(0xa67534,(0xa6779a,0xa6777e),{
                0x99e4f0:max_value,0xa67545:death,0xa67555:role,0xa67562:full,0xa6756b:notify,
                0xa6757a:lambda size:self.skip(size,self.asc),0xa67593:make_spec,0xa675a0:self.skip,
                0xa675cc:coefficient,0xa675e9:keyed_write,0xa67751:lambda size:self.skip(size,self.temp),
            },RSP=sp-8,RBP=self.spec+0x60,R14=self.enchant,RBX=self.victim,RDI=self.owner,RSI=self.ownerActor,R15=self.temp)
            trace['terminalRva']=f'{end:x}'
            if end==0xa6779a:
                require(trace['targetDead'] is False and self.field(self.rows+28,'f')==-77,'live target skips Leeching SetByCaller')
                return {'requested':False}
            require(trace['targetDead'] and trace['observedRole']==3 and trace['ownerFull']==(bits(x['ownerCurrent'])==bits(x['ownerMax'])),'Native Leeching target/owner branches')
            require(trace['preApplyNotification']==(not trace['ownerFull']),'owner-full suppresses notification only')
            require(self.reg('RCX')==self.asc and self.reg('R8')==self.spec,'actual Leeching scoped owner ASC application boundary')
            require(self.field(self.rows+8,'f')==-33 and self.field(self.rows+28,'I')==int(trace['rawBits'],16),'Leeching exact keyed write and collision decoy')
            return {'requested':True,'rawBits':trace['rawBits'],'setByCallerBits':hexword(self.field(self.rows+28,'I'))}

        def anima(self,x,trace):
            ranged=x['kind']=='anima-ranged'
            start,end=(0xa065e8,0xa0665d) if ranged else (0xa064c5,0xa0653a)
            self.run(start,end,RBX=self.enchant,RSP=sp-8)
            if ranged:
                self.run(0xa066d6,0xa06700,RBX=self.enchant,RSP=sp-8)
                self.put(self.enchant+0x204,'I',int(self.proof['packages']['anima-ranged']['factorBaseBits'],16))
            require(self.field(self.enchant+0x1dc,'B')==trace['enchantmentId'] and self.field(self.enchant+0x200,'I')==0x3ca3d70a,'Anima Native kind and per-level field')
            self.run(0xa74c20,RCX=self.enchant,RDX=x['tier'])
            require(self.field(self.enchant+0x1d8,'I')==x['tier'],'resolved Anima Tier setter')
            trace.update({'callbackRva':'a2ba60','bindingRva':'a2c5c2','appliedFactorBaseBits':hexword(self.field(self.enchant+0x204,'I')),
                          'directHealEntered':False,'directHealPassedLivingRoleGuard':False})
            spec_pointer=[]
            def max_value(_):
                self.max_provider(trace)
            def full(_):
                trace['ownerFull']=(self.reg('RAX')&255)!=0
            def coefficient(_):
                trace['coefficientBits']=hexword(self.reg('XMM0')&0xffffffff)
            def direct_entry(_):
                require(self.reg('RCX')==self.owner and self.reg('R8')==0,'Anima invokes actual direct heal owner entry')
                trace['directHealEntered']=True
                trace['rawBits']=hexword(self.reg('XMM1')&0xffffffff)
            def direct_guard(_):
                trace['directHealPassedLivingRoleGuard']=True
            def owner_current(_):
                trace.setdefault('directCurrentReadBits',[]).append(hexword(self.reg('XMM0')&0xffffffff))
            def preclamp(_):
                trace['preMultiplierCappedAmountBits']=hexword(self.reg('XMM8')&0xffffffff)
            def copy_spec(size):
                self.prepare_spec(self.reg('RCX'))
                spec_pointer.append(self.reg('RCX'))
                self.skip(size)
            def keyed_write(_):
                require(spec_pointer and self.reg('RCX')==spec_pointer[0] and self.reg('RDX')==self.key,'Anima writes exact selected key in same spec')
                trace['setByCallerBits']=hexword(self.reg('XMM2')&0xffffffff)
            end=self.terminal(0xa2babe,(0xa2bbb1,0x98950b),{
                0x99e4f0:max_value,0xa2bacb:lambda size:self.skip(size,self.prop),0xa2bad9:lambda size:self.skip(size,self.owner),
                0xa2baf4:full,0xa2bb27:coefficient,0x9890d0:direct_entry,0x9891e7:direct_guard,0x9891ef:owner_current,0x9891fa:owner_current,
                0x989215:preclamp,0x989219:self.skip,0x989222:lambda size:self.skip(size,self.asc),
                0x989319:lambda size:self.skip(size,self.temp),0x989323:lambda size:self.skip(size,self.effect),
                0x98933d:self.skip,0x98938f:lambda size:self.skip(size,self.reg('RCX')),0x9893dd:copy_spec,0x9893ea:self.skip,
                0x9893fe:keyed_write,0x9894cf:lambda size:self.skip(size,self.asc),
            },RBX=self.ownerActor,RSI=self.enchant,RSP=sp-8)
            trace['terminalRva']=f'{end:x}'
            if end==0xa2bbb1:
                require(trace['ownerFull'] and not trace['directHealEntered'],'filled Anima owner skips direct heal callback')
                return {'requested':False}
            require(trace['directHealPassedLivingRoleGuard'] and not trace['ownerFull'],'Anima branches and delivered scoped request')
            require(trace['directCurrentReadBits']==[word(x['ownerCurrent'])]*2,'same owner current read twice')
            require(self.reg('RCX')==self.asc and self.reg('R8')==spec_pointer[0],'actual Anima scoped owner ASC application boundary')
            require(self.field(self.rows+8,'f')==-33 and self.field(self.rows+28,'I')==int(trace['setByCallerBits'],16),'Anima exact keyed write and collision decoy')
            return {'requested':True,'rawBits':trace['rawBits'],'setByCallerBits':trace['setByCallerBits']}

        def apply(self,x):
            apply_input(x)
            current,maximum,sbc,multiplier=(x[k] for k in ('ownerCurrent','ownerMax','setByCaller','multiplier'))
            self.configure(current,maximum,0,maximum)
            self.prepare_spec(self.spec,sbc)
            self.put(self.agg+0x4c,'I',bits(multiplier))
            trace={'ownerCurrentBits':word(current),'ownerMaxBits':word(maximum),'setByCallerBits':word(sbc),
                   'receiveHealingMultiplierBits':word(multiplier),'captureRva':'7b0101','setterRva':'1230d67'}
            def capture(_):
                trace['targetSnapshotCaptured']=(self.reg('RAX')&255)!=0
                trace['capturedMultiplierBits']=hexword(self.field(self.reg('RBP')+0x67,'I'))
            def read_key(_):
                trace['keyedSpecReadBits']=hexword(self.reg('XMM0')&0xffffffff)
            with self.hooks({0x7b0106:capture,0x7b016c:read_key}):
                self.run(0x7b0090,RCX=self.calc,RDX=self.spec)
            require(trace['targetSnapshotCaptured'] and trace['keyedSpecReadBits']==word(sbc) and
                    trace['capturedMultiplierBits']==word(multiplier),'actual requested key and snapshot capture')
            custom=self.f_reg('XMM0')
            trace['customBits']=word(custom)
            if (0<abs(custom)<NORMAL) or (custom==0 and sbc>0 and multiplier>0):
                unsupported('Native multiply underflow or nonnormal',trace)
            proposed=self.channel(current,[(custom,1)],0)
            self.put(self.temp,'f',proposed)
            trace['stackedModifierBits']=hexword(self.field(ram+0x9000+0x10,'I'))
            trace['proposedBits']=word(proposed)
            def write(_):
                require(self.reg('RDX')==self.health+0x34,'Health+0x34 FloatProperty write target')
                trace['floatWriteReached']=True
                trace['binary32WriteBits']=hexword(self.reg('XMM0')&0xffffffff)
            with self.hooks({0x1230d67:write}):
                self.run(0x3c9c1f,0x3c9c4f,RDI=self.prop,R14=self.health,RSI=base+0x4484a88,RBP=self.temp,RSP=sp-8)
            after=self.field(self.health+0x34,'I')
            require(trace['floatWriteReached'] and int(trace['binary32WriteBits'],16)==after,'actual bit exact Health property write')
            trace['capActivated']=proposed>number(bits(maximum))
            return {'customBits':word(custom),'proposedBits':word(proposed),'afterBits':hexword(after)},trace

        def sequence(self,x):
            sequence_input(x)
            current,maximum=(number(bits(x[k])) for k in ('ownerCurrent','ownerMax'))
            rows,traces=[],[]
            for event in x['events']:
                before=word(current)
                if event['kind']=='health-observation':
                    current=number(bits(event['current']))
                    rows.append({'id':event['id'],'requested':False,'afterBits':word(current)})
                    traces.append({'id':event['id'],'beforeBits':before,'ownerCurrentReadBits':word(current)})
                    continue
                supplied={k:v for k,v in event.items() if k not in ('id','multiplier')}
                request,request_trace=self.request({**supplied,'ownerCurrent':current,'ownerMax':maximum})
                trace={'id':event['id'],'beforeBits':before,'request':request_trace}
                row={'id':event['id'],**request,'afterBits':before}
                if request['requested']:
                    application,trace['apply']=self.apply({'ownerCurrent':current,'ownerMax':maximum,
                        'setByCaller':number(request['setByCallerBits']),'multiplier':event['multiplier']})
                    row.update(application)
                    current=number(application['afterBits'])
                rows.append(row)
                traces.append(trace)
            return {'events':rows,'afterBits':word(current)},{'events':traces}
    return Recovery

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo',type=Path,required=True)
    parser.add_argument('--local-root',type=Path,required=True)
    parser.add_argument('--holdout',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    opts=parser.parse_args()
    started=stamp()
    holdout_bytes=pin(opts.holdout,HOLDOUT_SHA)
    frozen=json.loads(holdout_bytes)
    require(frozen['frozenAt']<started and frozen['author']==EXECUTOR,'holdout frozen before execution')
    git_holdout=subprocess.check_output(['git','-C',str(opts.repo),'show',FROZEN_COMMIT+':'+PATH_PREFIX+'/holdout.json'])
    require(git_holdout==holdout_bytes,'holdout commit bytes')
    machine,image,tools,proof=authenticate(opts.local_root,opts.repo)
    vm=replay_type(machine)(image,tools,proof)
    cases,summary={},{}
    for family,inputs in frozen['cases'].items():
        cases[family]=[]
        for row in inputs:
            case={'id':row['id']}
            try:
                value,trace=getattr(vm,family)(row['input'])
                case.update(status='known',value=value,trace=trace)
            except Boundary as boundary:
                case.update(status=boundary.status,reason=boundary.reason)
                if boundary.trace is not None:
                    case['trace']=boundary.trace
            except Exception as error:
                raise RuntimeError(f'{family}/{row["id"]} original terminal replay') from error
            require(case['status']==row['expectedStatus'],f'{family}/{row["id"]}: expected {row["expectedStatus"]} got {case}')
            cases[family].append(case)
        summary[family]={k:v for k,v in sorted(Counter(x['status'] for x in cases[family]).items())}
    verified=stamp()
    proof_bytes=json_bytes(proof)
    raw={'schemaVersion':1,'holdoutSha256':HOLDOUT_SHA,'sourceProofSha256':sha(proof_bytes),'cases':cases,
         'nativeControls':{'executedIntervals':[[hex(s),hex(e) if e is not None else 'return'] for s,e in sorted(vm.intervals,key=lambda p:(p[0],p[1] or 0))]},'summary':summary}
    replay_bytes=json_bytes(raw)
    attest={'schemaVersion':1,**SCOPE,'nativeExecutor':EXECUTOR,'frozenCommit':FROZEN_COMMIT,'holdoutFrozenAt':frozen['frozenAt'],
            'startedAt':started,'verifiedAt':verified,'holdoutSha256':HOLDOUT_SHA,'oracleSha256':sha(Path(__file__).read_bytes()),
            'sourceProofSha256':sha(proof_bytes),'oracleResultSha256':sha(replay_bytes),
            'replay':{'path':PATH_PREFIX+'/oracle-result.json','sha256':sha(replay_bytes)}}
    opts.output.mkdir(parents=True,exist_ok=True)
    for name,data in [('source-proof.json',proof_bytes),('oracle-result.json',replay_bytes),('r3-replay-attestation.json',json_bytes(attest))]:
        (opts.output/name).write_bytes(data)
    print(json.dumps(summary),flush=True)

if __name__=='__main__':
    main()
