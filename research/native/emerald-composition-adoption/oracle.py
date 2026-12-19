#!/usr/bin/env python3
"""Independent, bounded Windows x64 Emerald Native oracle. Run with ordinary Python, never -O."""
import argparse
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

BASE = 0x140000000
REGION = 0x53000000
STACK_PAGE = 0x54000000
STACK_ENTRY = STACK_PAGE + 0x10008
RETURN = 0x55000000
HEAP_SIZE = 0x80000
VERSION = "1.17.0.0"
BUILD = "12688467_cert_bugfixpatch1_2022-11-23"
FROZEN_COMMIT = "130b925e849eeead9037604e5187d13793344de9"
HOLDOUT_SHA = "5ce9173e95c499bb4eb55dadc31fc9b804a3e39863968e5d2b13a7df1e25e384"
SOURCE_PIN = "d2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93"
INDEX_PIN = "7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST_PIN = "06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
EXE_PIN = "eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
MAPPED_PIN = "04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECEIPT_PIN = "6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
PAK_INDEX_PIN = "79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224"
READER_PINS = {
    "Probe.dll": "8bf9a1137079397b126eef26c6118933feb1b24ca7cc3f0dd7dad812ecb43df2",
    "UAssetAPI.dll": "4048337707660c7c3d810b37747049c85c228d0ed602112685098047bd59dbab",
}
EXE = "Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
PACKAGES = {
    "Ingame": "Dungeons/Content/GameModes/Ingame/Ingame",
    "Looting": "Dungeons/Content/Components/Enchantments/Looting/BP_Looting",
    "Prospector": "Dungeons/Content/Components/Enchantments/Prospector/BP_Prospector",
    "EmeraldDivination": "Dungeons/Content/Content_DLC3/Components/Enchantments/EmeraldDivination/BP_EmeraldDivination",
}
CATEGORY_NAMES = {0: "EDropCategory::Food", 1: "EDropCategory::Consumable", 4: "EDropCategory::Arrow", 5: "EDropCategory::Emerald"}
CONTEXT = {
    "selection": "ordinary eligible role3 owner, enabled, Ingame four rows; already aggregated same-instance Levels with normal flags",
    "quantity": "record kind 4, range 1..5, explicit valid profile service",
    "lucky": "same resolved owner, zero initialized carry, each positive ordinary notification, all spawn returns succeed",
}

def require(predicate, message):
    if not predicate:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def pinned(path, digest):
    raw = path.read_bytes()
    require(sha(raw) == digest, "SHA-256 drift: " + str(path))
    return raw

def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")

def json_bytes(data):
    return (json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()

def authenticate(local, repo):
    auth_path = repo / "research/native/melee-soul-knife-adoption/authenticated-build.json"
    auth = json.loads(pinned(auth_path, SOURCE_PIN))
    official = local / "gameplay-evidence-20261206"
    release_raw = pinned(official / "official-index.json", INDEX_PIN)
    manifest_raw = pinned(official / "official-manifest.json", MANIFEST_PIN)
    release, = [r for r in json.loads(release_raw)["dungeons"] if r["version"]["name"] == BUILD]
    require(release["manifest"]["size"] == len(manifest_raw) and release["manifest"]["sha1"] == hashlib.sha1(manifest_raw).hexdigest(), "manifest release link")
    manifest = json.loads(manifest_raw)["files"]
    archive = local / "archive-1.17.0.0/extracted"

    def verify_original(name):
        file_path = archive / name
        m1, m2 = hashlib.sha1(), hashlib.sha256()
        with file_path.open("rb") as src:
            while chunk := src.read(8*1024*1024):
                m1.update(chunk)
                m2.update(chunk)
        expected = manifest[name]["downloads"]["raw"]
        require(file_path.stat().st_size == expected["size"] and m1.hexdigest() == expected["sha1"], f"official manifest mismatch: {name}")
        digest = m2.hexdigest()
        record = auth["originals"]["originalExecutable" if name == EXE else name]
        require(digest == record["sha256"], f"pinned original mismatch: {name}")
        return {"sha256": digest, "sha1": m1.hexdigest(), "size": file_path.stat().st_size}

    original_exe = verify_original(EXE)
    require(original_exe["sha256"] == EXE_PIN, "exe identity")
    stage = local / "phase6.8/native-stage2"
    recovered = stage / "self-file-experiments/verified-copy-20261024-a"
    receipt = json.loads(pinned(recovered / "continuous-run.json", RECEIPT_PIN))
    image = pinned(recovered / "mapped-image.bin", MAPPED_PIN)
    require(receipt["binarySha256"] == EXE_PIN and receipt["mappedImageSha256"] == MAPPED_PIN, "mapped image receipt link")
    index = json.loads(pinned(local / "phase6.8/pak-indexes.json", PAK_INDEX_PIN))
    wanted = {p + ext: family for family, p in PACKAGES.items() for ext in ((".umap" if family=="Ingame" else ".uasset"),".uexp")}
    locators = {}
    for pak in index:
        require(pak["indexSha1Verified"] and pak["mount"].startswith("../../../"), "PAK mount/index validation")
        matching = {pak["mount"][9:]+row["name"]: row for row in pak["entries"] if pak["mount"][9:]+row["name"] in wanted}
        for path, row in matching.items():
            require(path not in locators, "ambiguous Cooked path " + path)
            locators[path] = ("Dungeons/Content/Paks/"+pak["pak"], row)
    require(set(locators) == set(wanted), "Cooked member population")
    original_paks = {name:verify_original(name) for name in sorted({entry[0] for entry in locators.values()})}
    reader = local / "phase6.8/uasset-probe/bin/Debug/net10.0/Probe.dll"
    for name,digest in READER_PINS.items():
        pinned(reader.with_name(name),digest)
    evidence = {}
    with tempfile.TemporaryDirectory(prefix="emerald-native-independent-") as directory:
        temp = Path(directory)
        for member,(pak,row) in sorted(locators.items()):
            with (archive/pak).open("rb") as f:
                f.seek(row["offset"])
                offset,stored,size,method,digest,flags,block_size = struct.unpack("<QQQB20sBI",f.read(50))
                require(stored==size==row["size"] and row["headerSize"]==50 and (method,flags,block_size)==(0,0,0) and digest.hex()==row["sha1"],"member header mismatch: "+member)
                payload=f.read(stored)
                require(len(payload)==stored and hashlib.sha1(payload).digest()==digest,"member content mismatch: "+member)
            # Probe opens the level package as a UAsset; the original member remains .umap.
            target=temp/(member.removesuffix(".umap")+".uasset" if member.endswith(".umap") else member)
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(payload)
            evidence[member]={"pak":pak,"headerOffset":row["offset"],"payloadOffset":row["offset"]+50,"size":size,"sha1":digest.hex(),"sha256":sha(payload)}
        paths=list(PACKAGES.values())
        listing=temp/"requested.json"
        listing.write_text(json.dumps(paths))
        env=dict(os.environ,DOTNET_CLI_HOME=str(temp),DOTNET_SKIP_FIRST_TIME_EXPERIENCE="1")
        subprocess.run([local/"phase6.8/tools/dotnet/dotnet",reader,temp,listing,temp],check=True,timeout=120,env=env,stdout=subprocess.DEVNULL)
        summary=json.loads((temp/"summary.json").read_text())
        require([row["path"] for row in summary]==paths and all(row["binaryEquality"] for row in summary),"Cooked parsed binary equality")
        packages={}
        for family, path in PACKAGES.items():
            data=json.loads((temp/(path.replace("/","_")+".json")).read_text())
            if family=="Ingame":
                actor,=[e for e in data["Exports"] if e["ObjectName"]=="ItemDropChanceActor_2"]
                require(actor["ClassIndex"]<0 and data["Imports"][-actor["ClassIndex"]-1]["ObjectName"]=="ItemDropChanceActor","Ingame actor class")
                field,=[f for f in actor["Data"] if f["Name"]=="Drops"]
                rows=[{entry["Name"]:entry["Value"] for entry in row["Value"]} for row in field["Value"]]
                packages[family]={"path":path,"export":actor["ObjectName"],"class":"ItemDropChanceActor","field":"Drops","binaryEquality":True,"rows":rows}
            else:
                cdo,=[e for e in data["Exports"] if e["ObjectName"]==f"Default__BP_{family}_C"]
                cls=data["Exports"][cdo["ClassIndex"]-1]
                parent=cls["SuperIndex"]
                require(parent<0 and data["Imports"][-parent-1]["ObjectName"]==family,"CDO class link: "+family)
                fields={f["Name"]:f.get("Value") for f in cdo["Data"]}
                expected_field="PercentageToSpawn" if family=="EmeraldDivination" else "DropRateIncreasePerLevel"
                require(set(fields)=={expected_field}, "unexpected CDO overrides: "+family)
                packages[family]={"path":path,"export":cdo["ObjectName"],"nativeParent":family,"binaryEquality":True,"fields":fields}
    proof={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
           "authenticatedBuildPath":"research/native/melee-soul-knife-adoption/authenticated-build.json",
           "authenticatedBuildSha256":SOURCE_PIN,"releaseIndexSha256":INDEX_PIN,"manifestSha256":MANIFEST_PIN,
           "originalExecutable":original_exe,"mappedImageSha256":MAPPED_PIN,"reconstructionReceiptSha256":RECEIPT_PIN,
           "pakIndexSha256":PAK_INDEX_PIN,"originalPaks":original_paks,"readerSha256":READER_PINS,"members":evidence,"packages":packages}
    return image,stage/"tools",proof

def f32bits(value):
    return struct.unpack("<I",struct.pack("<f",value))[0]

def integer(value,minimum,maximum):
    return type(value) is int and minimum<=value<=maximum

def absent(value):
    return value is None or isinstance(value,list) and any(absent(x) for x in value)

def classify(family, request):
    required={"selection":{"prospector","looting","history","draws"},"quantity":{"draw","profile"},"lucky":{"tier","notifications","draws"}}[family]
    if type(request) is not dict or set(request)-required:
        return "unsupported"
    if required-set(request) or any(absent(request[field]) for field in required):
        return "unknown"
    if family=="quantity":
        profile=request["profile"]
        return "supported" if (integer(request["draw"],0,32767) and type(profile) is list and len(profile)==2
                               and integer(profile[0],1,3) and integer(profile[1],1,7)) else "unsupported"
    draws=request["draws"]
    if type(draws) is not list or any(not integer(x,0,32767) for x in draws):
        return "unsupported"
    if family=="lucky":
        notifications=request["notifications"]
        if not integer(request["tier"],1,3) or type(notifications) is not list or len(notifications)>64 or any(not integer(x,1,1000) for x in notifications) or len(draws)>len(notifications):
            return "unsupported"
        return "unknown" if len(draws)<len(notifications) else "supported"
    if len(draws)>8:
        return "unsupported"
    if any(type(request[key]) is not list or len(request[key])>maximum or any(not integer(tier,1,9) for tier in request[key])
           for key,maximum in (("prospector",3),("looting",1))):
        return "unsupported"
    history=request["history"]
    if history in ("absent","max"):
        return "supported"
    if not isinstance(history,dict) or set(history)-{"food","lastConsumable","lastArrow","now"}:
        return "unsupported"
    if any(history.get(key) is None for key in ("food","lastConsumable","lastArrow","now")):
        return "unknown"
    f=history["food"]
    times=[history[k] for k in ("lastConsumable","lastArrow","now")]
    return "supported" if type(f) in (float,int) and math.isfinite(f) and 0<=f<=1 and all(integer(t,0,2000) for t in times) and max(times[:2])<=times[2] else "unsupported"

class DrawMissing(Exception):
    pass

class Native:
    def __init__(self,image,tools):
        sys.path.insert(0,str(tools))
        import unicorn
        from unicorn import x86_const
        require(unicorn.__version__=="2.1.4","Unicorn identity")
        self.unicorn=unicorn
        self.regs=x86_const
        self.cpu=unicorn.Uc(unicorn.UC_ARCH_X86,unicorn.UC_MODE_64)
        self.cpu.mem_map(BASE,(len(image)+4095)&~4095)
        self.cpu.mem_write(BASE,image)
        self.cpu.mem_map(REGION,HEAP_SIZE)
        self.cpu.mem_map(STACK_PAGE,0x20000)
        self.cpu.mem_map(RETURN,4096)
        self.write_reg("MXCSR",0x1f80)
        self.initial_context=self.cpu.context_save()
        self.image=image
        self.need_draw=False

    def reg(self,name):
        return self.cpu.reg_read(getattr(self.regs,"UC_X86_REG_"+name))

    def write_reg(self,name,value):
        self.cpu.reg_write(getattr(self.regs,"UC_X86_REG_"+name),value)

    def put(self,address,format,*fields):
        self.cpu.mem_write(address,struct.pack("<"+format,*fields))

    def get(self,address,format):
        return struct.unpack("<"+format,self.cpu.mem_read(address,struct.calcsize("<"+format)))

    def field(self,address,format):
        return self.get(address,format)[0]

    def clear(self):
        self.cpu.mem_write(REGION,bytes(HEAP_SIZE))

    def prepare(self,**registers):
        self.cpu.context_restore(self.initial_context)
        self.cpu.mem_write(STACK_PAGE,bytes(0x20000))
        self.put(STACK_ENTRY,"Q",RETURN)
        self.write_reg("RSP",STACK_ENTRY)
        for name,value in registers.items():
            self.write_reg(name,value)

    @contextmanager
    def handlers(self,handlers):
        handles=[]
        try:
            for site,handler in handlers.items():
                address=BASE+site
                def callback(_cpu,_address,size,_user,fn=handler):
                    fn(size)
                handles.append(self.cpu.hook_add(self.unicorn.UC_HOOK_CODE,callback,begin=address,end=address))
            yield
        finally:
            for handle in handles:
                self.cpu.hook_del(handle)

    def skip(self,size,value=None):
        if value is not None:
            self.write_reg("RAX",value)
        self.write_reg("RIP",self.reg("RIP")+size)

    def execute(self,start,stop=None,**registers):
        if registers:
            self.prepare(**registers)
        self.need_draw=False
        endpoint=RETURN if stop is None else BASE+stop
        self.cpu.emu_start(BASE+start,endpoint,count=200000)
        if self.need_draw:
            raise DrawMissing()
        require(self.reg("RIP")==endpoint, f"unexpected Native endpoint {self.reg('RIP')-BASE:#x} from {start:#x}")

    def drain(self,stream,cursor,size):
        if cursor[0]>=len(stream):
            self.need_draw=True
            self.cpu.emu_stop()
            return
        value=stream[cursor[0]]
        cursor[0]+=1
        self.skip(size,value)
        return value

    def provenance(self,proof):
        def ptr_at(rva):
            return self.field(BASE+rva,"Q")
        def name_at(rva):
            value=bytes(self.cpu.mem_read(ptr_at(rva),70))
            return value.split(b"\x00")[0].decode()
        reflection={
            0x422c908:("Drops",0x338),0x4201b28:("DropRateIncreasePerLevel",0x204),
            0x4213958:("EmeraldToSpawnPerLevel",0x204),0x4213980:("EmeraldToSpawnBase",0x200),
            0x42139a8:("PercentageToSpawn",0x1fc),0x42139d0:("BlockThreshold",0x1f8),
            0x422cf60:("MinProbability",4),0x422cf38:("MaxProbability",8),
            0x422cf10:("MinAmount",12),0x422cee8:("MaxAmount",16),0x422cec0:("TimeToMaxSeconds",20),
        }
        for rva,(name,offset) in reflection.items():
            require((name_at(rva),self.field(BASE+rva+36,"I"))==(name,offset),"reflection field mismatch: "+name)
        enum={}
        for category,name in CATEGORY_NAMES.items():
            rva=0x343e630+category*16
            require((name_at(rva),self.field(BASE+rva+8,"I"))==(name,category),"Drop enum "+name)
            enum[str(category)]=name
        vtable={0x3281458+0x478:0xa68350,0x328e5c0+0x478:0xa68350,0x32916b0+0x10:0xa7acd0,0x32917a0+0x10:0xa7a740}
        for rva,target in vtable.items():
            require(ptr_at(rva)==BASE+target,"Native vtable identity")
        self.clear()
        constructor=REGION+0x70000
        self.execute(0xa4b6e9,0xa4b723,RBX=constructor)
        base_factor=self.get(constructor+0x200,"IIB")
        require(base_factor==(f32bits(1),f32bits(.05),9),"drop base initializer")
        self.execute(0xa9312f,0xa93136,RBX=constructor)
        self.execute(0xa93167,0xa9316e,RBX=constructor)
        require(self.field(constructor+0x1dc,"B")==4 and self.field(constructor+0x208,"B")==5,"Prospector ID/category store")
        self.execute(0xa54bb7,0xa54be1,RBX=constructor)
        self.execute(0xa54c12,0xa54c19,RBX=constructor)
        require(self.field(constructor+0x1dc,"B")==3 and self.field(constructor+0x208,"B")==1,"Looting ID/category store")
        self.execute(0xa4cc15,0xa4cca8,RBX=constructor)
        lucky_fields=self.get(constructor+0x1f8,"IIII")
        require(lucky_fields==(1,f32bits(.02),f32bits(1),f32bits(2)) and self.field(constructor+0x1dc,"B")==135,"Lucky Native initializer")
        packages=proof["packages"]
        rows=packages["Ingame"]["rows"]
        require([row["Category"] for row in rows]==list(CATEGORY_NAMES.values()),"Ingame row order")
        require([row["Exclusive"] for row in rows]==[True,True,True,False],"Ingame row exclusivity")
        require((rows[-1]["MinAmount"],rows[-1]["MaxAmount"])==(1,5),"Emerald record range")
        for kind in ("Prospector","Looting"):
            require(packages[kind]["fields"]["DropRateIncreasePerLevel"]==1,"authenticated drop modifier")
        require(f32bits(packages["EmeraldDivination"]["fields"]["PercentageToSpawn"])==f32bits(.05),"authenticated Lucky probability override")
        # The four decision/quantity calls resolve the same external integer
        # provider. Its actual distribution and independence remain external inputs.
        rng_sites=(0x858014,0xa68397,0xaf5e23,0xa7925b)
        for site in rng_sites:
            require(self.image[site:site+2]==b"\xff\x15" and
                    site+6+struct.unpack_from("<i",self.image,site+2)[0]==0x3096298,
                    "integer draw provider identity")
        float_scale=self.field(BASE+0x30ca83c,"I")
        require(float_scale==0x38000100,"Native integer draw conversion scale")
        # Hash only representative original code windows; no executable bytes are committed.
        windows=[(0x858014,0x85805b),(0xa68397,0xa68445),(0xaf5df0,0xaf5ea7),(0xa6c290,0xa6c2b4),(0xa7925b,0xa79297),(0xa79427,0xa79510),(0xa1db20,0xa1db68)]
        proof["nativeBinding"]={
            "reflection":{hex(site):[name,offset] for site,(name,offset) in reflection.items()},
            "categoryEnumeration":enum,"vtable":{hex(site):hex(target) for site,target in vtable.items()},
            "dropConstructor":{"baseFactorBits":[f"{x:08x}" for x in base_factor[:2]],"baseCategory":base_factor[2],
                               "Prospector":[4,5],"Looting":[3,1],"cookedFactor":1},
            "luckyConstructor":{"fields":[lucky_fields[0],*[f"{v:08x}" for v in lucky_fields[1:]]],"id":135,"cookedProbabilityBits":f"{f32bits(.05):08x}"},
            "codeWindows":[{"beginRva":hex(start),"endRva":hex(end),"sha256":sha(self.image[start:end])} for start,end in windows],
            "integerDrawProvider":{"iatRva":"0x3096298","callSites":[hex(site) for site in rng_sites],
                                   "float32ScaleRva":"0x30ca83c","float32ScaleBits":f"{float_scale:08x}"},
            "unicorn":self.unicorn.__version__,"mxcsr":"1f80",
        }

    def selection(self,request,packages,override=None):
        override=override or {}
        self.clear()
        self.cpu.ctl_flush_tb()
        actor,player,world,state,ctx,component=(REGION+n for n in (0x800,0x3000,0x5000,0x7000,0x9000,0xb000))
        effects,component_list,effect_list,rows,result,selected,generated,history=(REGION+n for n in (0x12000,0x1b000,0x1b100,0x1c000,0x1d000,0x1e000,0x1f000,0x20000))
        groups=[(4,level) for level in request["prospector"]]+[(3,level) for level in request["looting"]]
        for index,(kind,level) in enumerate(groups):
            address=effects+index*0x500
            owner_item=REGION+0x30000+index*0x1000
            self.put(effect_list+index*8,"Q",address)
            self.put(address,"Q",BASE+(0x3281458 if kind==4 else 0x328e5c0))
            self.put(address+0xe8,"Q",player)
            self.put(address+0x108,"Q",owner_item)
            self.put(address+0x148,"Q",address+0x280)
            self.put(address+0x280,"QQ",BASE+0x32916b0,address)
            self.put(address+0x1d8,"IB",level,kind)
            bp=packages["Prospector" if kind==4 else "Looting"]["fields"]["DropRateIncreasePerLevel"]
            self.put(address+0x200,"ffB",1,bp,5 if kind==4 else 1)
        self.put(component+0x110,"QII",effect_list,len(groups),len(groups))
        self.put(component_list,"Q",component)
        self.put(actor+0x118,"B",override.get("role",3))
        self.put(actor+0x338,"QII",rows,4,4)
        self.put(actor+0x348,"BB",override.get("disabled",0),override.get("excluded",0))
        self.put(ctx+0x10,"Q",player if override.get("owner",True) else 0)
        self.put(player+0x10,"Q",state)
        self.put(state+0x30,"Q",state+0x80)
        self.put(state+0x80,"Q",state+0x30)
        actual_history=request["history"]
        if actual_history!="absent":
            values={"food":1,"lastConsumable":0,"lastArrow":0,"now":200} if actual_history=="max" else actual_history
            self.put(world+0x530,"f",values["now"])
            self.put(actor+0x358,"QI",history,1)
            self.put(actor+0x3a0,"I",1)
            self.put(history,"QfB3xffB7xi",player,values["food"],1,values["lastConsumable"],values["lastArrow"],1,-1)
        for offset,(category,row) in enumerate(zip(CATEGORY_NAMES,packages["Ingame"]["rows"],strict=True)):
            self.put(rows+offset*28,"B3xffiifB3x",category,row["MinProbability"],row["MaxProbability"],row["MinAmount"],row["MaxAmount"],float(row["TimeToMaxSeconds"]),row["Exclusive"])
        next_draw=[0]
        trace={"drawSites":[],"thresholds":[],"notifications":[]}
        def supply(size):
            site=self.reg("RIP")-BASE
            value=self.drain(request["draws"],next_draw,size)
            if value is not None:
                trace["drawSites"].append([hex(site),value])
        def row_threshold(_size):
            row_type=self.field(self.reg("RBX"),"B")
            trace["thresholds"].append(["base",row_type,f"{self.reg('XMM6') & 0xffffffff:08x}",f"{self.reg('XMM1') & 0xffffffff:08x}"])
        def object_threshold(_size):
            at=self.reg("RBX")
            index=(at-effects)//0x500
            require(index<len(groups) and at==effects+index*0x500,"resolved effect pointer")
            trace["thresholds"].append(["additional",index,f"{self.reg('XMM6') & 0xffffffff:08x}",f"{self.reg('XMM7') & 0xffffffff:08x}"])
        def notify(size):
            at=self.reg("RBX")
            index=(at-effects)//0x500
            require(index<len(groups) and at==effects+index*0x500,"notification owner object")
            trace["notifications"].append(index)
            self.skip(size)
        def vector(buffer,count,size):
            out=self.reg("RDX")
            self.put(out,"QII",buffer,count,count)
            self.skip(size,out)
        def alloc(buffer,size):
            out=self.reg("RCX")
            self.put(out,"Q",buffer)
            self.put(out+12,"I",16)
            self.skip(size)
        def fixed(value=None):
            return lambda size:self.skip(size,value)
        services={
            0x839529:fixed(world),0x8580c6:fixed(world),0xaf2804:fixed(world),
            0xa68397:supply,0x858014:supply,0x858025:row_threshold,0xa68412:object_threshold,
            0xc1408a:lambda size:vector(component_list,1,size),0x9a4e4d:lambda size:vector(effect_list,len(groups),size),
            0x85806f:lambda size:alloc(selected,size),0x85826c:lambda size:alloc(generated,size),
            0xa6841c:fixed(),0xa6843a:notify,0xc140ef:fixed(),0x9a4ec4:fixed(),0x8582e3:fixed(),
            0x8581d0:fixed(state),0x8581f6:fixed(1),0xaf280d:fixed(1),
        }
        with self.handlers(services):
            self.execute(0x858170,RCX=actor,RDX=result,R8=ctx)
        records_ptr,count=self.get(result,"QI")
        require(0<=count<=4,"selection result bounds")
        actual_records=[self.get(records_ptr+40*i,"B23xB3xiif") for i in range(count)]
        require(all(row[0] in (0,1,3,4) for row in actual_records),"selected Native record kind")
        require(all(row==(4,0,1,5,1.) for row in actual_records if row[0]==4),"selected Emerald quantity record")
        require(len(trace["thresholds"])==next_draw[0],"actual RNG compare count")
        trace["recordFields"]=[list(row) for row in actual_records]
        trace["objectBusyAfter"]=[self.field(effects+i*0x500+0x102,"B") for i in range(len(groups))]
        if actual_history!="absent":
            trace["historyAfter"]=[self.field(history+0x10,"f"),self.field(history+0x14,"f")]
        return {"records":[row[0] for row in actual_records],"drawsUsed":next_draw[0]},trace

    def quantity(self,requests):
        self.clear()
        record,state,world=(REGION+n for n in (0x39000,0x3a000,0x3b000))
        self.put(record,"B23xB3xiif",4,0,1,5,1.)
        draw=[0]
        def rng(size):
            self.skip(size,draw[0])
        with self.handlers({0xaf5e23:rng,0xaf5e69:lambda size:self.skip(size,state)}):
            for request in requests:
                draw[0]=request["draw"]
                self.put(state+0x208,"BB",*request["profile"])
                self.execute(0xaf5df0,RCX=record,RDX=world)
                yield self.reg("EAX")

    def lucky(self,request,packages,override=None):
        override=override or {}
        self.clear()
        obj,world,player,item_type,spawn_actor,vtable=(REGION+n for n in (0x41000,0x43000,0x45000,0x47000,0x49000,0x4b000))
        self.put(obj+0xe8,"QQ",player,world)
        self.put(obj+0x148,"Q",obj+0x300)
        self.put(obj+0x300,"QQ",BASE+0x32917a0,obj)
        self.put(obj+0x1d8,"I",request["tier"])
        self.put(obj+0x1f8,"Ifff",1,packages["EmeraldDivination"]["fields"]["PercentageToSpawn"],1.,2.)
        self.put(BASE+0x44ae9b8,"Q",item_type)
        self.put(spawn_actor,"Q",vtable)
        attempt_count=[0]
        success_count=[0]
        consumed=[0]
        endpoint=[]
        traces=[]
        def decision(size):
            self.drain(request["draws"],consumed,size)
        def type_data(size):
            require(self.reg("RDX")==item_type and self.reg("XMM2")&0xffffffff==f32bits(1),"Emerald generation item identity and Power")
            self.skip(size,self.reg("RCX"))
        def spawn(size):
            require(self.reg("RCX")==world and self.field(self.reg("RSP")+0x20,"Q")==player,"world and player of requested unit")
            require(self.get(self.reg("R9"),"iB")== (1,1),"requested Emerald unit")
            attempt_count[0]+=1
            accepted=attempt_count[0]!=override.get("failureOrdinal")
            if accepted:
                success_count[0]+=1
            self.skip(size,spawn_actor if accepted else 0)
        def stop(_size):
            endpoint.append(self.reg("RIP")-BASE)
            self.cpu.emu_stop()
        hooks={0xa7925b:decision,0xa79331:lambda size:self.skip(size,7021),0xa7936a:lambda size:self.skip(size,28181),
               0xa79427:type_data,0xa7946b:spawn,
               # Object resolution and optional post-spawn visual component are synthetic.
               # No Native branch or loop is bypassed: the resolved actor is nonnull and optional component returns null.
               0xa794cb:lambda size:self.skip(size,REGION+0x4c000),0xa794d9:lambda size:self.skip(size,0),
               0xa79510:stop,0xa79612:stop}
        result=[]
        with self.handlers(hooks):
            for delta in request["notifications"]:
                old_attempts,old_success,old_draws=attempt_count[0],success_count[0],consumed[0]
                endpoint.clear()
                self.prepare(RCX=obj,RDX=delta)
                self.need_draw=False
                self.cpu.emu_start(BASE+0xa6c290,RETURN,count=100000)
                require(not self.need_draw,"unexpected missing Lucky decision")
                require(len(endpoint)==1 and endpoint[0] in (0xa79510,0xa79612),"Lucky terminal before presentation")
                require(consumed[0]-old_draws==1,"positive ordinary notification draws once")
                row=[self.field(obj+0x218,"i"),attempt_count[0]-old_attempts,success_count[0]-old_success]
                result.append(row)
                traces.append({"delta":delta,"draw":request["draws"][old_draws],"terminalRva":hex(endpoint[0]),"carry":row[0],"requestedUnits":row[1],"successfulReturns":row[2]})
        return result,traces

def main():
    require(__debug__,"do not disable oracle checks")
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local-root",type=Path,required=True)
    parser.add_argument("--repo",type=Path,required=True)
    parser.add_argument("--holdout",type=Path,required=True)
    parser.add_argument("--output-dir",type=Path,required=True)
    args=parser.parse_args()
    holdout=json.loads(pinned(args.holdout,HOLDOUT_SHA))
    started=timestamp()
    require(holdout["frozenAt"]<started,"holdout must precede execution")
    args.output_dir.mkdir(parents=True,exist_ok=True)
    image,tools,proof=authenticate(args.local_root,args.repo)
    print("Authenticated executable, reconstructed image, four Cooked packages",flush=True)
    native=Native(image,tools)
    native.provenance(proof)
    packages=proof["packages"]
    result={"schemaVersion":1,"holdoutSha256":HOLDOUT_SHA,"contexts":CONTEXT,"cases":{},"nativeControls":{}}
    for family,cases in holdout["cases"].items():
        values=[]
        supported_quantities=[]
        if family=="quantity":
            supported_quantities=[case["input"] for case in cases if classify(family,case["input"])=="supported"]
        quantity_results=iter(native.quantity(supported_quantities)) if family=="quantity" else None
        for case in cases:
            request=case["input"]
            status=classify(family,request)
            actual={"id":case["id"],"status":status}
            if status=="supported":
                try:
                    if family=="selection":
                        value,trace=native.selection(request,packages)
                    elif family=="quantity":
                        value=next(quantity_results)
                        trace={"terminalRva":"af5df0 return"}
                    else:
                        value,trace=native.lucky(request,packages)
                except DrawMissing:
                    actual["status"]="unknown"
                    actual["reason"]="native-required-draw-buffer-exhausted"
                else:
                    actual.update({"status":"known","value":value,"trace":trace})
            else:
                actual["reason"]="incomplete-explicit-input" if status=="unknown" else "outside-frozen-contract"
            require(actual["status"]==case["expectedStatus"],case["id"]+" classification "+str(actual))
            values.append(actual)
        result["cases"][family]=values
        print(f"{family}: {len(values)} frozen cases",flush=True)
    for case in holdout["nativeControls"]:
        if case["kind"]=="selection":
            value,trace=native.selection(case["input"],packages,case["override"])
        else:
            value,trace=native.lucky(case["input"],packages,case["override"])
        result["nativeControls"][case["id"]]={"value":value,"trace":trace,"promotion":"excluded-control"}
    # Full Native quantity getter on each draw under the unscaled (1,1) service.
    # Count histogram from actual register returns, without a quantity formula.
    histogram=Counter(native.quantity({"draw":draw,"profile":[1,1]} for draw in range(32768)))
    require(sum(histogram.values())==32768 and set(histogram)=={1,2,3,4,5},"full quantity draw partition")
    result["exhaustiveQuantityBase"]={"profile":[1,1],"draws":32768,"returnedCounts":{str(k):histogram[k] for k in sorted(histogram)}}
    proof_bytes=json_bytes(proof)
    result["sourceProofSha256"]=sha(proof_bytes)
    result_bytes=json_bytes(result)
    (args.output_dir/"source-proof.json").write_bytes(proof_bytes)
    (args.output_dir/"oracle-result.json").write_bytes(result_bytes)
    finished=timestamp()
    attestation={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
                 "nativeExecutor":"Codex independent Native verifier (not Emerald Product evaluator implementer)",
                 "frozenCommit":FROZEN_COMMIT,"holdoutFrozenAt":holdout["frozenAt"],"startedAt":started,"verifiedAt":finished,
                 "holdoutSha256":HOLDOUT_SHA,"oracleSha256":sha(Path(__file__).read_bytes()),
                 "sourceProofSha256":sha(proof_bytes),"oracleResultSha256":sha(result_bytes),
                 "replay":{"path":"research/native/emerald-composition-adoption/oracle-result.json","sha256":sha(result_bytes)}}
    (args.output_dir/"r3-replay-attestation.json").write_bytes(json_bytes(attestation))
    print("All frozen classifications matched; exhaustive Native quantity draws executed",flush=True)

if __name__=="__main__":
    main()
