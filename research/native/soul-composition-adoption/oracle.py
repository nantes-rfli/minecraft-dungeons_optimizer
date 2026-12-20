#!/usr/bin/env python3
"""Independent bounded Soul Native oracle from authenticated Windows x64 originals."""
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

BASE=0x140000000
RAM=0x56000000
STACK_PAGE=0x57000000
SP=STACK_PAGE+0x10008
RETURN=0x58000000
HEAP_SIZE=0x200000
BUILD="12688467_cert_bugfixpatch1_2022-11-23"
VERSION="1.17.0.0"
FROZEN_COMMIT="3a7d99ffc702b78317a011442c0792a80e12a625"
HOLDOUT_SHA="537ff26d5bbfc3ba0ce38ebbd31319fc2a9158aeefd6c0b8901ed8dbc59af058"
AUTH_SHA="d2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93"
INDEX_SHA="7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST_SHA="06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
EXE_SHA="eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
IMAGE_SHA="04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECEIPT_SHA="6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
PAK_INDEX_SHA="79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224"
LOC_SHA="ad2c5866665bc87a6267b234a9cc5c373c5f4376f230abfe3638826134d7b5f6"
READER_PINS={"Probe.dll":"8bf9a1137079397b126eef26c6118933feb1b24ca7cc3f0dd7dad812ecb43df2",
             "UAssetAPI.dll":"4048337707660c7c3d810b37747049c85c228d0ed602112685098047bd59dbab"}
EXE="Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
LOC="Dungeons/Content/Localization/Game/en/Game.locres"
# ItemType key and exact English Locres display, first authentic code cross-reference,
# and the item's own builder+9c store. Ordinary Sword and Bow retain constructor zero.
CATALOG={
 "soul-knife":("SoulKnife","Soul Knife",0x1727bf,0x1728be),
 "eternal-knife":("SoulKnife_Unique2","Eternal knife",0x172d0f,0x172e39),
 "truthseeker":("SoulKnife_Unique1","Truthseeker",0x172a68,0x172b81),
 "soul-scythe":("SoulScythe","Soul Scythe",0x173733,0x173806),
 "frost-scythe":("SoulScythe_Unique2","Frost Scythe",0x173e6c,0x173f58),
 "jailors-scythe":("SoulScythe_Unique1","Jailor's Scythe",0x173c0c,0x173cf8),
 "skull-scythe":("SoulScythe_Spooky2","Skull Scythe",0x17399c,0x173a8e),
 "moon-daggers":("Daggers_Unique2","Moon Daggers",0x1553f8,0x155505),
 "soul-fists":("Gauntlets_Unique1","Soul Fists",0x15d108,0x15d215),
 "sword":("Sword","Sword",0x176bb3,None),
 "soul-bow":("SoulBow","Soul Bow",0x171483,0x171556),
 "bow-of-lost-souls":("SoulBow_Unique2","Bow of Lost Souls",0x17194c,0x171a38),
 "nocturnal-bow":("SoulBow_Unique1","Nocturnal Bow",0x1716ec,0x1717d8),
 "shivering-bow":("SoulBow_Winter1","Shivering Bow",0x171bac,0x171c9e),
 "soul-crossbow":("SoulCrossbow","Soul Crossbow",0x171df3,0x171ec6),
 "feral-soul-crossbow":("SoulCrossbow_Unique1","Feral Soul Crossbow",0x172051,0x17214c),
 "soul-hunter-crossbow":("BurstCrossbow_Unique1","Soul Hunter Crossbow",0x14f618,0x14f739),
 "voidcaller":("SoulCrossbow_Unique2","Voidcaller",0x1722cc,0x1723b8),
 "bow":("Bow","Bow",0x14db23,None),
 "harvester":("Harvester","Harvester",0x161133,0x1611d6),
 "lightning-rod":("LightningRod","Lightning Rod",0x164453,0x1644f6),
 "corrupted-beacon":("CorruptedBeacon","Corrupted Beacon",0x152a53,0x152af6),
 "corrupted-pumpkin":("CorruptedBeacon_Spooky1","Corrupted Pumpkin",0x152d03,0x152dad),
 "shadow-shifter":("ShadowSplinter","Shadow Shifter",0x16e7e3,0x16e8cb),
 "soul-healer":("SoulHealer","Soul Healer",0x172510,0x1725da),
 "soul-lantern":("SoulLantern","Soul Lantern",0x172fb4,0x173088),
 "tome-of-duplication":("TomeOfDuplication","Tome Of Duplication",0x178623,0x1786c6),
 "torment-quiver":("TormentQuiver","Torment Quiver",0x178ab0,0x178b7a),
 "totem-of-casting":("SoulTotemOfCasting","Totem of Casting",0x1740a3,0x174146),
}
EFFECTS={
 "soul-siphon":("SoulSiphon",0x16,0x143c28),
 "anima-conduit-melee":("AnimaConduitMelee",0x10,0x137cc0),
 "anima-conduit-ranged":("AnimaConduitRanged",0x3d,0x137e7e),
 "soul-gathering-boost":("SoulGatheringBoost",None,None),
}

def require(ok,message):
    if not ok:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def pinned(path,digest):
    raw=path.read_bytes(); require(sha(raw)==digest,"SHA-256 drift "+str(path)); return raw

def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")

def json_bytes(value):
    return (json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False)+"\n").encode()

def bits(value):
    return struct.unpack("<I",struct.pack("<f",value))[0]

def f32(value):
    return struct.unpack("<f",struct.pack("<f",value))[0]

def bit_word(value):
    return f"{bits(value):08x}"

def locres(raw):
    require(sha(raw)==LOC_SHA and raw[:17].hex()=="0e147475674a03fc4a15909dc3377f1b02","official English Locres")
    offset,key_count,namespaces=struct.unpack_from("<qII",raw,17)
    def string_at(pos):
        length,=struct.unpack_from("<i",raw,pos)
        end=pos+4+abs(length)*(2 if length<0 else 1)
        require(end<=len(raw),"Locres string bounds")
        s=raw[pos+4:end].decode("utf-16le" if length<0 else "utf-8")
        require(s.endswith("\0"),"Locres terminator")
        return s[:-1],end
    position=33
    count=0
    keys={}
    requested={r[0] for r in CATALOG.values()}
    for _ in range(namespaces):
        namespace,position=string_at(position+4)
        n,=struct.unpack_from("<I",raw,position)
        position+=4
        for _ in range(n):
            start=position
            key,position=string_at(position+4)
            _,index=struct.unpack_from("<Ii",raw,position)
            position+=8;count+=1
            if namespace=="ItemType" and key in requested:
                keys[key]=[index,start,position]
    require(count==key_count and position==offset,"Locres key table extent")
    n,=struct.unpack_from("<i",raw,position);position+=4
    strings=[]
    for _ in range(n):
        start=position
        s,position=string_at(position)
        position+=4
        strings.append([s,start,position])
    require(position==len(raw),"Locres string table extent")
    evidence={}
    for id,(key,display,_,__) in CATALOG.items():
        record=keys[key]
        require(0<=record[0]<len(strings) and strings[record[0]][0]==display,"canonical ItemType identity "+id)
        evidence[id]={"key":key,"display":display,"keyRange":record[1:],"stringRange":strings[record[0]][1:]}
    return evidence

def authenticate(local,repo):
    auth_path=repo/"research/native/melee-soul-knife-adoption/authenticated-build.json"
    auth=json.loads(pinned(auth_path,AUTH_SHA))
    documents=local/"gameplay-evidence-20261206"
    release_data=pinned(documents/"official-index.json",INDEX_SHA)
    manifest_data=pinned(documents/"official-manifest.json",MANIFEST_SHA)
    release,=[r for r in json.loads(release_data)["dungeons"] if r["version"]["name"]==BUILD]
    require(release["manifest"]["size"]==len(manifest_data) and release["manifest"]["sha1"]==hashlib.sha1(manifest_data).hexdigest(),"official manifest link")
    manifest=json.loads(manifest_data)["files"]
    archive=local/"archive-1.17.0.0/extracted"
    def original(path):
        s1,s2=hashlib.sha1(),hashlib.sha256();source=archive/path
        with source.open("rb") as f:
            while block:=f.read(8*1024*1024):
                s1.update(block);s2.update(block)
        raw=manifest[path]["downloads"]["raw"]
        require(source.stat().st_size==raw["size"] and s1.hexdigest()==raw["sha1"],"manifest original "+path)
        expected=auth["originals"]["originalExecutable" if path==EXE else path]["sha256"]
        require(s2.hexdigest()==expected,"pinned original "+path)
        return {"size":source.stat().st_size,"sha1":s1.hexdigest(),"sha256":s2.hexdigest()}
    executable=original(EXE)
    require(executable["sha256"]==EXE_SHA,"Shipping EXE")
    stage=local/"phase6.8/native-stage2"
    recovered=stage/"self-file-experiments/verified-copy-20261024-a"
    receipt=json.loads(pinned(recovered/"continuous-run.json",RECEIPT_SHA))
    image=pinned(recovered/"mapped-image.bin",IMAGE_SHA)
    require(receipt["binarySha256"]==EXE_SHA and receipt["mappedImageSha256"]==IMAGE_SHA,"recovery receipt binding")
    pak_index=json.loads(pinned(local/"phase6.8/pak-indexes.json",PAK_INDEX_SHA))
    filenames={f"bp_{r[0]}instance.uasset".casefold():id for id,r in CATALOG.items()}
    del filenames["bp_swordinstance.uasset"]
    filenames["bp_sword_steelinstance.uasset"]="sword"
    filenames.update({f"bp_{r[0]}.uasset".casefold():id for id,r in EFFECTS.items()})
    paths={}
    all_members={}
    for pak in pak_index:
        require(pak["indexSha1Verified"] and pak["mount"].startswith("../../../"),"PAK index verification")
        for row in pak["entries"]:
            full=pak["mount"][9:]+row["name"]
            leaf=Path(full).name.casefold()
            if leaf in filenames:
                id=filenames[leaf]
                require(id not in paths,"ambiguous Cooked source "+id)
                paths[id]=full.removesuffix(".uasset")
            all_members[full]=(pak["pak"],row)
    require(set(paths)==set(CATALOG)|set(EFFECTS),"all eligible Cooked identity packages")
    wanted={LOC}|{path+ext for path in paths.values() for ext in (".uasset",".uexp")}
    require(wanted<=all_members.keys(),"missing Cooked companion")
    sources=sorted({all_members[path][0] for path in wanted})
    original_paks={"Dungeons/Content/Paks/"+name:original("Dungeons/Content/Paks/"+name) for name in sources}
    reader=local/"phase6.8/uasset-probe/bin/Debug/net10.0/Probe.dll"
    for name,digest in READER_PINS.items():
        pinned(reader.with_name(name),digest)
    members={};package_proofs={}
    with tempfile.TemporaryDirectory(prefix="soul-native-independent-") as directory:
        temp=Path(directory)
        for path in sorted(wanted):
            pak,row=all_members[path]
            with (archive/"Dungeons/Content/Paks"/pak).open("rb") as f:
                f.seek(row["offset"])
                _offset,n,size,method,digest,flags,bs=struct.unpack("<QQQB20sBI",f.read(50))
                require(n==size==row["size"] and row["headerSize"]==50 and (method,flags,bs)==(0,0,0) and digest.hex()==row["sha1"],"stored member header "+path)
                payload=f.read(size)
            require(len(payload)==size and hashlib.sha1(payload).digest()==digest,"stored member bytes "+path)
            members[path]={"pak":"Dungeons/Content/Paks/"+pak,"headerOffset":row["offset"],"payloadOffset":row["offset"]+50,"size":size,"sha1":digest.hex(),"sha256":sha(payload)}
            if path==LOC:
                identities=locres(payload)
            else:
                target=temp/path
                target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(payload)
        listing=temp/"requested.json"
        ordered=list(paths.values())
        listing.write_text(json.dumps(ordered))
        env=dict(os.environ,DOTNET_CLI_HOME=str(temp),DOTNET_SKIP_FIRST_TIME_EXPERIENCE="1")
        subprocess.run([local/"phase6.8/tools/dotnet/dotnet",reader,temp,listing,temp],check=True,timeout=120,env=env,stdout=subprocess.DEVNULL)
        summary=json.loads((temp/"summary.json").read_bytes())
        require([r["path"] for r in summary]==ordered and all(r["binaryEquality"] for r in summary),"Cooked binary equality")
        for id,path in paths.items():
            data=json.loads((temp/(path.replace("/","_")+".json")).read_bytes())
            name=Path(path).name
            cdo,=[r for r in data["Exports"] if r["ObjectName"].casefold()==f"Default__{name}_C".casefold()]
            cls=data["Exports"][cdo["ClassIndex"]-1]
            parent=cls["SuperIndex"]
            require(parent!=0,"Cooked class parent "+id)
            parent_name=(data["Imports"][-parent-1] if parent<0 else data["Exports"][parent-1])["ObjectName"]
            fields={r["Name"]:r.get("Value") for r in cdo["Data"]}
            relevant={k:v for k,v in fields.items() if k in {"ItemType","ItemId","ItemIdName","BaseSoulSpawnAmount","PerLevelSoulSpawnAmount","TriggerChance","HealingPerSoulFactorBase","HealingPerSoulFactorPerLevel","SoulGathering"}}
            package_proofs[id]={"path":path,"export":cdo["ObjectName"],"nativeOrBlueprintParent":parent_name,
                                "binaryEquality":True,"relevantDeclaredFields":relevant}
            if id in CATALOG and "ItemIdName" in fields:
                require(fields["ItemIdName"]==CATALOG[id][0],"Cooked ItemIdName "+id)
                stored_id=[field["Value"] for field in fields["ItemId"] if field["Name"]=="SerializedId"]
                require(stored_id==[CATALOG[id][0]],"Cooked serialized ItemId "+id)
            if id in EFFECTS:
                require(parent_name==EFFECTS[id][0],"effect parent identity "+id)
                package_proofs[id]["declaredFieldNames"]=sorted(fields)
    require(package_proofs["harvester"]["nativeOrBlueprintParent"]=="HarvesterInstance","Harvester parent")
    require(package_proofs["lightning-rod"]["nativeOrBlueprintParent"]=="TargetingStrikeItem","Lightning Rod parent")
    siphon=package_proofs["soul-siphon"]["relevantDeclaredFields"]
    require(siphon.get("BaseSoulSpawnAmount")==1 and bits(siphon["TriggerChance"])==0x3e4ccccd,"Siphon Cooked override")
    require(package_proofs["soul-gathering-boost"]["declaredFieldNames"]==["PropertyColorPrio"] and
            not package_proofs["soul-gathering-boost"]["relevantDeclaredFields"],"Boost only color-priority Cooked override")
    require(bits(package_proofs["anima-conduit-ranged"]["relevantDeclaredFields"]["HealingPerSoulFactorBase"])==0x3d23d70a,"ranged Anima Cooked override")
    proof={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
           "authenticatedBuildPath":"research/native/melee-soul-knife-adoption/authenticated-build.json",
           "authenticatedBuildSha256":AUTH_SHA,"releaseIndexSha256":INDEX_SHA,"manifestSha256":MANIFEST_SHA,
           "originalExecutable":executable,"mappedImageSha256":IMAGE_SHA,"reconstructionReceiptSha256":RECEIPT_SHA,
           "pakIndexSha256":PAK_INDEX_SHA,"originalPaks":original_paks,"readerSha256":READER_PINS,
           "members":members,"localizedItemTypeIdentities":identities,"packages":package_proofs}
    return image,stage/"tools",proof

def integer(x,a,b):
    return type(x) is int and a<=x<=b

def numeric(x,a,b):
    return type(x) in (int,float) and math.isfinite(x) and a<=x<=b

def partial(x):
    return x is None or isinstance(x,list) and any(partial(i) for i in x)

def classify(family,x,groups):
    keys={
        "capture":{"gathering","multiplier","start","maximum","applications"},
        "siphon":{"tier","seed","role","soulComponent"},
        "gathering":{"contributions"},
        "gate":{"artifact","slot","souls","cooldownCounts","role","owner","bypass"},
        "affector":{"count","multiplier"},
    }[family]
    if type(x) is not dict or set(x)-keys:
        return "unsupported"
    if keys-set(x) or any(partial(x[k]) for k in keys):
        return "unknown"
    if family=="capture":
        return "supported" if (numeric(x["gathering"],0,16) and numeric(x["multiplier"],0,4) and
            numeric(x["maximum"],0,1000) and numeric(x["start"],0,x["maximum"]) and
            f32(x["start"])<=f32(x["maximum"]) and integer(x["applications"],0,10000)) else "unsupported"
    if family=="siphon":
        return "supported" if integer(x["tier"],1,3) and integer(x["seed"],0,2**32-1) and integer(x["role"],2,3) and type(x["soulComponent"]) is bool else "unsupported"
    if family=="gate":
        rows=x["cooldownCounts"]
        return "supported" if (x["artifact"] in ("harvester","lightning-rod") and integer(x["slot"],1,3) and numeric(x["souls"],0,1000) and
            type(rows) is list and len(rows)==3 and all(integer(i,0,1000) for i in rows) and x["role"]==3 and type(x["role"]) is int and
            x["owner"] is True and x["bypass"] is False) else "unsupported"
    if family=="affector":
        return "supported" if integer(x["count"],0,10000) and integer(x["multiplier"],1,2) else "unsupported"
    rows=x["contributions"]
    ids=set().union(*map(set,groups.values()))
    if type(rows) is not list or any(type(row) is not list or len(row)!=2 or not isinstance(row[0],str) or row[0] not in ids or type(row[1]) is not bool for row in rows):
        return "unsupported"
    selected=[row[0] for row in rows]
    if len(set(selected))!=len(selected) or any(sum(id in groups[k] for id in selected)>maximum for k,maximum in (("melee",1),("ranged",1),("artifact",3))):
        return "unsupported"
    return "supported"

class Native:
    def __init__(self,image,tools):
        sys.path.insert(0,str(tools))
        import unicorn
        from unicorn import x86_const
        require(unicorn.__version__=="2.1.4","Unicorn 2.1.4")
        self.uc=unicorn;self.regs=x86_const
        self.cpu=unicorn.Uc(unicorn.UC_ARCH_X86,unicorn.UC_MODE_64)
        self.cpu.mem_map(BASE,(len(image)+4095)&~4095)
        self.cpu.mem_write(BASE,image)
        self.cpu.mem_map(RAM,HEAP_SIZE)
        self.cpu.mem_map(STACK_PAGE,0x20000)
        self.cpu.mem_map(RETURN,4096)
        self.cpu.mem_write(RETURN+0x10,b"\xc3")
        self.set("MXCSR",0x1f80)
        self.context=self.cpu.context_save()
        self.image=image
        self.intervals=set()
        self.contributions={}
        self.native_prices={}

    def reg(self,n):
        return self.cpu.reg_read(getattr(self.regs,"UC_X86_REG_"+n))

    def set(self,n,v):
        self.cpu.reg_write(getattr(self.regs,"UC_X86_REG_"+n),v)

    def put(self,addr,fmt,*values):
        self.cpu.mem_write(addr,struct.pack("<"+fmt,*values))

    def get(self,addr,fmt):
        return struct.unpack("<"+fmt,self.cpu.mem_read(addr,struct.calcsize("<"+fmt)))

    def field(self,addr,fmt):
        return self.get(addr,fmt)[0]

    def f_reg(self,n):
        return struct.unpack("<f",struct.pack("<I",self.reg(n)&0xffffffff))[0]

    def clear(self):
        self.cpu.mem_write(RAM,bytes(HEAP_SIZE))
        self.put(RAM+0x1f0058,"Q",RAM+0x1f0100)
        self.put(RAM+0x1f0100,"Q",RAM+0x1f0200)
        self.put(RAM+0x1f0220,"i",0x7fffffff)
        self.cpu.ctl_flush_tb()

    def prepare(self,**registers):
        self.cpu.context_restore(self.context)
        self.cpu.mem_write(STACK_PAGE,bytes(0x20000))
        self.put(SP,"Q",RETURN)
        self.set("RSP",SP);self.set("GS_BASE",RAM+0x1f0000)
        for reg,value in registers.items():
            self.set(reg,value)

    @contextmanager
    def hooks(self,entries):
        handles=[]
        try:
            for rva,callback in entries.items():
                addr=BASE+rva
                def hook(_cpu,_address,size,_user,handler=callback):
                    handler(size)
                handles.append(self.cpu.hook_add(self.uc.UC_HOOK_CODE,hook,begin=addr,end=addr))
            yield
        finally:
            for handle in handles:self.cpu.hook_del(handle)

    def skip(self,size,rax=None):
        if rax is not None:self.set("RAX",rax)
        self.set("RIP",self.reg("RIP")+size)

    def run(self,begin,end=None,*,reset=True,**registers):
        if reset:self.prepare(**registers)
        else:
            for n,v in registers.items():self.set(n,v)
        stop=RETURN if end is None else BASE+end
        self.cpu.emu_start(BASE+begin,stop,count=200000)
        require(self.reg("RIP")==stop,f"unexpected Native endpoint {self.reg('RIP')-BASE:#x} from {begin:#x}")
        self.intervals.add((begin,end))
        return self.reg("RAX")

    def catalogue(self,id,addresses):
        raw,display,xref,writer=CATALOG[id]
        image=self.image
        require(image[xref] in (0x48,0x4c) and image[xref+1]==0x8d and image[xref+2]&0xc7==5,"catalogue RIP name reference "+id)
        target=xref+7+struct.unpack_from("<i",image,xref+3)[0]
        require(image[target:target+len(raw.encode("utf-16le"))+2]==(raw+"\0").encode("utf-16le"),"authenticated native ItemType "+id)
        builder,copy_one,copy_two,descriptor=addresses
        # A non-zero decoy proves the constructor writes the default.
        self.put(builder+0x9c,"I",99)
        self.run(0xb1c17c,0xb1c1e7,RBX=builder)
        require(self.field(builder+0x9c,"I")==0,"builder default")
        if writer is not None:
            self.run(writer,writer+(20 if id in ("harvester","lightning-rod") else 10),RAX=builder)
            require(self.field(builder+0x9c,"I")==1,"own catalog contribution write "+id)
        else:
            # Both normal registrations contain no +9c store after constructor.
            # The helper calls write independent payloads (builder+0xb8,+0x1d8,+0x48).
            begin,end=(0x176c1e,0x176c8d) if id=="sword" else (0x14db8e,0x14dbfd)
            for p in range(begin,end):
                require(not (image[p]==0xc7 and image[p+1]&0xf8==0x80 and image[p+2:p+6]==b"\x9c\x00\x00\x00"),"ordinary registration override")
        for source,dest in ((builder,copy_one),(copy_one,copy_two)):
            self.run(0xb1bd12,0xb1bd36,RBX=source,RDI=dest)
        self.run(0xb65029,0xb6504c,RBX=copy_two,RSP=SP,RBP=SP-0x60)
        self.run(0xb1b58f,0xb1b5ab,reset=False,RBX=descriptor)
        amount=self.run(0xa20090,RCX=descriptor)&0xffffffff
        self.run(0xaea85f,0xaea861,reset=False)
        if amount:
            self.run(0xaea936,0xaea948,reset=False)
            magnitude=self.f_reg("XMM2")
        else:
            self.run(0xaea861,0xaeaaa2,reset=False)
            magnitude=0
        require(amount==magnitude and amount==(1 if writer is not None else 0),"catalogue contribution "+id)
        return float(magnitude),self.field(descriptor+0x94,"f"),target

    def configure(self,proof):
        self.clear()
        reflection={
            0x4271270:("TriggerChance",0x200),0x4271298:("PerLevelSoulSpawnAmount",0x1fc),
            0x42712c0:("BaseSoulSpawnAmount",0x1f8),0x41e3660:("HealingPerSoulFactorBase",0x204),
            0x41e3688:("HealingPerSoulFactorPerLevel",0x200),0x422c000:("MaxSouls",0x54),
            0x422c028:("Souls",0x50),0x422c0f0:("SoulGathering",0x3c),0x422c0c8:("SoulGatheringMultiplier",0x40),
        }
        for rva,(name,offset) in reflection.items():
            ptr=self.field(BASE+rva,"Q")-BASE
            require(self.image[ptr:ptr+len(name)+1]==name.encode()+b"\0" and self.field(BASE+rva+0x24,"I")==offset,"reflected field "+name)
        item=RAM+0x1000
        self.run(0xf165e9,0xf1662a,RBX=item)
        default_fields={name:self.field(item+offset,"f") for _,(name,offset) in reflection.items() if name in ("SoulGathering","SoulGatheringMultiplier","Souls","MaxSouls")}
        require(default_fields=={"MaxSouls":300,"Souls":0,"SoulGathering":0,"SoulGatheringMultiplier":1},"ItemAttributeSet Native defaults")
        catalogue_proof={}
        for index,id in enumerate(CATALOG):
            addresses=[RAM+0x20000+index*0x4000+i*0x800 for i in range(4)]
            g,price,name_rva=self.catalogue(id,addresses)
            self.contributions[id]=g
            self.native_prices[id]=price
            raw,display,xref,writer=CATALOG[id]
            catalogue_proof[id]={"rawItemType":raw,"nameXrefRva":hex(xref),"nameStringRva":hex(name_rva),
                                  "builderWriterRva":hex(writer) if writer else None,"gathering":g,
                                  "descriptorGatheringRva":"0xa20090"}
            if id in ("harvester","lightning-rod"):
                catalogue_proof[id]["catalogFieldPrice"]=price
        require(self.native_prices["harvester"]==40 and self.native_prices["lightning-rod"]==15,"named Artifact price stores")
        # Original fixed Eternal Knife record, with no reuse of its G contribution.
        self.run(0x172c95,0x172ccc,RBP=RAM+0x190000,RSP=SP-8)
        require(self.get(SP-8+0x78,"B3xI")== (0x16,1),"fixed Eternal Knife Siphon I")
        registry=RAM+0x125000
        self.put(BASE+0x44ac430,"Q",registry)
        effect_records={}
        for id,(raw,eid,writer) in EFFECTS.items():
            if eid is None:continue
            metadata=RAM+0x130000+eid*0x180
            enchant=RAM+0x160000
            self.run(0xa7b525,0xa7b548,RSI=eid,RBX=metadata,RSP=SP-8)
            require(self.field(registry+eid*8,"Q")==metadata,"resolved Enchant registration")
            self.run(0xa44feb,0xa45002,RBX=metadata,RDI=0)
            self.run(writer,writer+10,RAX=metadata)
            self.put(enchant+0x1dc,"B",eid)
            self.run(0xa5ba6f,0xa5ba88,RDI=enchant)
            self.run(0xa5bc67,0xa5bc7a,reset=False)
            g=self.f_reg("XMM2")
            require(g==1,"Native enchant contribution")
            self.contributions[id]=g
            effect_records[id]={"registryId":eid,"writerRva":hex(writer),"gathering":g}
        boost=RAM+0x170000
        self.run(0x92176f,0x921779,RBX=boost)
        self.run(0x937f01,0x937f18,RSI=boost)
        self.contributions["soul-gathering-boost"]=self.f_reg("XMM2")
        require(self.contributions["soul-gathering-boost"]==1.5,"Boost initial magnitude")
        effect_records["soul-gathering-boost"]={"constructorRva":"0x92176f","multiplierBits":bit_word(self.contributions["soul-gathering-boost"]),
                                               "setByCallerRva":"0x937f01","modifierOpRva":"0x921972"}
        def rip_target(rva):
            # The reviewed instruction is a seven-byte x64 RIP-relative load or LEA.
            require(self.image[rva] in (0x48,0x4c) and self.image[rva+1] in (0x8b,0x8d),"RIP reference")
            return rva+7+struct.unpack_from("<i",self.image,rva+3)[0]
        attribute_binding={"gatheringAttribute":hex(rip_target(0x7d3412)),
                           "multiplierAttribute":hex(rip_target(0x7d34d2)),
                           "gatheringSetByCallerKey":hex(rip_target(0xaea93d)),
                           "enchantSetByCallerKey":hex(rip_target(0xa5bc6f)),
                           "boostSetByCallerKey":hex(rip_target(0x937f09)),
                           "boostModifierKey":hex(rip_target(0x921866))}
        require(attribute_binding=={"gatheringAttribute":"0x4484f38","multiplierAttribute":"0x4484f60",
                                   "gatheringSetByCallerKey":"0x44844b8","enchantSetByCallerKey":"0x44844b8",
                                   "boostSetByCallerKey":"0x449aa90","boostModifierKey":"0x449aa90"},"attribute identity and SetByCaller linkage")
        # Independently execute definition stores for additive Gathering, multiplicative Boost,
        # and additive Soul.Absorb balance. The captured values remain explicit resolved inputs.
        frame=RAM+0x180000
        for begin,end,offset,expected in [(0x7a48e0,0x7a48e7,0xf0,0),(0x921972,0x921979,0xf0,1),(0xa080f4,0xa080fb,0x160,0)]:
            self.put(frame+offset,"B",0xfe)
            self.run(begin,end,RBP=frame)
            require(self.field(frame+offset,"B")==expected,"modifier operation Native store")
        attribute_binding["nativeModifierOperations"]={"gathering":0,"multiplier":1,"absorb":0}
        proof["nativeBinding"]={
            "catalogue":catalogue_proof,"enchantments":effect_records,"attributeDefaults":default_fields,
            "reflection":{hex(rva):[name,off] for rva,(name,off) in reflection.items()},
            "attributeBinding":attribute_binding,
            "fixedEternalKnife":{"enchantmentId":22,"tier":1,"writerRva":"0x172c95"},
            "normalCatalogDefault":{"defaultSlice":["0xb1c17c","0xb1c1e7"],"swordRegistration":["0x176c1e","0x176c8d"],
                                    "bowRegistration":["0x14db8e","0x14dbfd"],"otherHelperFields":["0xb8","0x1d8","0x48"]},
            "unicorn":self.uc.__version__,"mxcsr":"1f80",
        }

    def channel(self,initial,entries,operation):
        group,slots=RAM+0x8000,RAM+0x9000
        self.cpu.mem_write(group,bytes(0x200))
        self.cpu.mem_write(slots,bytes(0x1000))
        self.put(group+operation*16,"QI",slots,len(entries))
        for i,(value,qualified) in enumerate(entries):
            self.run(0x3d2510,XMM0=bits(value),R8=operation,RDX=1)
            self.put(slots+i*40+0x10,"f",self.f_reg("XMM0"))
            self.put(slots+i*40+0x21,"B",qualified)
        self.run(0x3d30e0,RCX=group,XMM1=bits(initial))
        return self.f_reg("XMM0")

    def gathering(self,x):
        self.clear()
        additions=[];multipliers=[]
        for id,qualified in x["contributions"]:
            group=multipliers if id=="soul-gathering-boost" else additions
            # A catalogue zero never requests a new modifier; skipping it is distinct from an unknown contribution.
            magnitude=self.contributions[id]
            if magnitude==0:continue
            group.append((magnitude,qualified))
        gather=self.channel(0,additions,0)
        multiplier=self.channel(1,multipliers,1)
        return {"gathering":gather,"multiplier":multiplier},{"gatheringBits":bit_word(gather),"multiplierBits":bit_word(multiplier)}

    def capture(self,x):
        self.clear()
        obj,spec=RAM+0xc000,RAM+0xf000
        for index,value in enumerate((x["gathering"],x["multiplier"])):
            desc=obj+(0x40 if index==0 else 0x68)
            slot=RAM+0x12000+index*0x1000
            aggregator=RAM+0x15000+index*0x1000
            self.put(desc+16,"Q",RAM+0x18000+index*0x100)
            # Actual capture-definition instructions set Source/Target plus snapshot flags.
            if index==0:
                self.run(0xa05fe5,0xa05feb,RBP=desc)
            else:
                self.run(0xa0605a,0xa06060,RSI=desc)
            require(self.field(desc+32,"H")==0x100+index,"Native capture source/target snapshot flags")
            self.put(spec+0x20+index*16,"QI",slot,2)
            for which in range(2):
                record=slot+which*0x38
                self.cpu.mem_write(record,bytes(self.cpu.mem_read(desc,0x28)))
                if not which:self.put(record+33,"B",0)
                self.put(record+0x28,"Q",aggregator+which*0x100)
                self.put(aggregator+which*0x100+0x4c,"f",value if which else (37.25 if index==0 else 2.875))
        self.run(0xa14220,RCX=obj,RDX=spec)
        magnitude=self.f_reg("XMM0")
        item,prop_key,prop,tmp=RAM+0x21000,RAM+0x22000,RAM+0x23000,RAM+0x24000
        self.put(item,"Q",BASE+0x343db20)
        self.put(BASE+0x4484fd8+0x10,"Q",prop_key)
        self.put(prop_key,"Q",BASE+0x351fa80)
        self.put(prop_key+0x44,"I",0x50)
        self.put(prop+0x10,"Q",prop_key)
        self.put(item+0x50,"f",x["start"])
        self.put(item+0x54,"f",x["maximum"])
        balances=[];integer_counts=[];candidates=[]
        for _ in range(x["applications"]):
            before=self.field(item+0x50,"f")
            candidate=self.channel(before,[(magnitude,True)],0)
            candidates.append(bit_word(candidate))
            self.put(tmp,"f",candidate)
            self.run(0x3c9c1f,0x3c9c4f,RDI=prop_key,R14=item,RSI=prop,RBP=tmp,RSP=SP-8)
            after=self.field(item+0x50,"f");balances.append(after)
            self.run(0xa22097,0xa2209b,XMM0=bits(after))
            integer_counts.append(self.reg("EAX"))
        return {"perApplication":magnitude,"balances":balances,"integerCounts":integer_counts},{
            "captureInputBits":[bit_word(x[k]) for k in ("gathering","multiplier","start","maximum")],
            "perApplicationBits":bit_word(magnitude),"candidateBeforeClampBits":candidates,
            "balanceBits":[bit_word(v) for v in balances],"integerReadout":integer_counts,
        }

    def siphon(self,x,proof):
        self.clear()
        enchant,stream,target,owner,component,class_desc=(RAM+n for n in (0x31000,0x33000,0x35000,0x37000,0x39000,0x3b000))
        self.run(0xa98975,0xa989f0,RBX=enchant,RSP=SP-8)
        require(self.field(enchant+0x1f8,"I")==2 and self.field(enchant+0x1fc,"I")==2 and self.field(enchant+0x200,"I")==bits(.05),"Siphon parent defaults")
        cooked=proof["packages"]["soul-siphon"]["relevantDeclaredFields"]
        self.put(enchant+0x1f8,"I",cooked["BaseSoulSpawnAmount"])
        self.put(enchant+0x200,"f",cooked["TriggerChance"])
        # Native ctor resolves the Tier functor vtable.
        vtable=self.field(enchant,"Q")
        require(self.field(vtable+0x3d8,"Q")==BASE+0xab65d0 and self.field(vtable+0x440,"Q")==BASE+0xab7d90,"Siphon eligibility dispatch")
        self.run(0xa74c20,RCX=enchant,RDX=x["tier"])
        self.put(stream+4,"I",x["seed"])
        self.put(owner+0x118,"B",x["role"])
        self.put(owner,"Q",RAM+0x3d000)
        outcome={}
        def record_compare(_size):
            outcome["randomBits"]=f"{self.reg('XMM1')&0xffffffff:08x}"
            outcome["thresholdBits"]=f"{self.field(enchant+0x200,'I'):08x}"
        def stop(_size):
            outcome["terminal"]=self.reg("RIP")-BASE
            self.cpu.emu_stop()
        sites={0xac940a:record_compare,0xac9417:stop,0xac965d:stop}
        with self.hooks(sites):
            self.prepare(RCX=enchant,RDX=target,R8=stream)
            self.cpu.emu_start(BASE+0xac93b0,RETURN,count=100000)
        require(outcome.get("terminal") in (0xac9417,0xac965d),"Native Siphon strict comparison")
        success=outcome["terminal"]==0xac9417
        next_seed=self.field(stream+4,"I")
        count=0;path=hex(outcome["terminal"])
        if success:
            # Preserve Native prologue registers and resolved external owner/component results.
            def terminal_stop(_size):
                outcome["requestTerminal"]=self.reg("RIP")-BASE
                self.cpu.emu_stop()
            handlers={
                0xac9417:lambda size:self.skip(size,owner),
                0xac942c:lambda size:self.skip(size,class_desc),
                0xac943a:lambda size:self.skip(size,component if x["soulComponent"] else 0),
                0xac94f6:terminal_stop,0xac94fb:terminal_stop,0xac9505:terminal_stop,
            }
            with self.hooks(handlers):
                self.cpu.emu_start(BASE+0xac9417,RETURN,count=100000)
            require(outcome.get("requestTerminal") in (0xac94f6,0xac94fb,0xac9505),"Siphon owner/component terminal")
            path=hex(outcome["requestTerminal"])
            if outcome["requestTerminal"]==0xac94f6:
                require(self.reg("RCX")==component and self.f_reg("XMM3")==2 and self.field(self.reg("RSP")+0x20,"f")==5,"Siphon generation request arguments")
                count=self.reg("R8D")
        return {"nextSeed":next_seed,"low23":next_seed&0x7fffff,"success":success,"requested":count},{
            "decision":outcome,"requestTerminalRva":path,"nextSeedStoredAt":"stream+4","requested":count,
        }

    def gate(self,x,override=None):
        override=override or {}
        self.clear()
        owner,cls,asc,tag_rows,component,tag_ref=(RAM+n for n in (0x41000,0x43000,0x45000,0x47000,0x49000,0x4b000))
        self.put(owner+0x10,"Q",cls)
        self.put(cls+0x30,"Q",cls+0x80)
        self.put(cls+0x80,"Q",cls+0x30)
        self.put(component+0xe8,"Q",owner)
        self.put(owner,"Q",RAM+0x4d000)
        self.put(owner+0x118,"B",x["role"])
        # Deliberately all three named tags share a one-bucket hash chain.
        # First decoy has the same lower 32 bits as the tested slot but a different upper half.
        keys=[0x100000581,0x200000582,0x300000583]
        tested=keys[x["slot"]-1]
        rows=[(tested^0x1000000000,18)]+list(zip(keys,x["cooldownCounts"],strict=True))+[(0x900000099,31)]
        self.put(asc+0xf88,"Qi",tag_rows,len(rows))
        self.put(asc+0xfc0,"i",0)
        self.put(asc+0xfd0,"i",1)
        for index,(key,count) in enumerate(rows):
            self.put(tag_rows+index*20,"Qiii",key,count,index+1 if index+1<len(rows) else -1,index)
        slot,provider,item=RAM+0x50000,RAM+0x52000,RAM+0x54000
        slot_rvas=[(0x31d5640,0x31d5668,0x7e1fbb,0x7e1fca),(0x31d5688,0x31d56b0,0x7e203a,0x7e2049),(0x31d56d0,0x31d56f8,0x7e20c2,0x7e20d1)]
        slot_string,tag_string,begin,end=slot_rvas[x["slot"]-1]
        for rva,name in ((slot_string,"ArtifactItemSlot"),(tag_string,"Cooldown.Slot")):
            value=(name+str(x["slot"])+"\0").encode("utf-16le")
            require(self.image[rva:rva+len(value)]==value,"slot/tag native name binding")
        self.put(slot+0xf8,"Q",BASE+0x32f7840)
        self.put(slot+0x230,"Q",provider)
        self.put(provider+0x28,"QQ",BASE+0x3344a90,owner+0x748)
        self.put(tag_ref,"Q",tested)
        self.run(begin,end,RDI=slot,RBX=tag_ref)
        require(self.field(provider+0x38,"Q")==tested,"own provider tag key write")
        self.put(item+0x108,"Q",owner)
        self.run(0xb028e3,0xb028ea,RCX=item,RDX=slot+0xf8)
        require(self.field(item+0x4b8,"Q")==slot+0xf8,"item slot binding")
        descriptor=RAM+0x5c000
        self.catalogue(x["artifact"],[RAM+0x56000,RAM+0x58000,RAM+0x5a000,descriptor])
        ctor,vtable,entry=((0xb18731,0x32f9ec8,0xaecd90) if x["artifact"]=="harvester" else (0xb19ec1,0x33010e0,0x839680))
        self.run(ctor,ctor+10,RDI=item)
        require(self.field(item,"Q")==BASE+vtable and self.field(BASE+vtable+0x638,"Q")==BASE+entry and
                self.field(BASE+vtable+0x6b8,"Q")==BASE+0xaf7c70,"named Artifact vtable")
        catalog=BASE+0x41db770;directory=RAM+0x5e000
        self.put(catalog,"Qi",directory,1)
        self.put(catalog+0x34,"ii",0,0)
        self.put(catalog+0x40,"Qi",0,1)
        self.put(item+0x4d0,"QB",98123,1)
        self.put(directory,"QQi",98123,descriptor,-1)
        self.put(item+0x4f1,"BB",int(override.get("bypass",False)),int(override.get("flag",False)))
        require(self.field(BASE+0x4792398,"I")==0,"Native catalog TLS guard")
        trace={"slot":x["slot"],"slotTagKey":hex(tested),"decoyTagKey":hex(rows[0][0]),"checkedSouls":False,
               "soulsInputBits":bit_word(x["souls"]),"terminalRva":hex(entry)}
        def get_balance(size):
            require(self.reg("RCX")==asc and self.reg("RDX")==BASE+0x4484fd8,"same ASC Soul value")
            trace["checkedSouls"]=True
            self.set("XMM0",bits(x["souls"]))
            self.skip(size)
        def compare(_size):
            trace["thresholdBits"]=f"{self.reg('XMM6')&0xffffffff:08x}"
            trace["integerComparisonBits"]=f"{self.reg('XMM1')&0xffffffff:08x}"
        def readout(_size):
            trace["integerReadout"]=self.reg("EAX")
        def fixed(value):
            return lambda size:self.skip(size,value)
        services={
            0xc124f4:fixed(asc),0xaecdbb:fixed(cls),0xaecdc9:fixed(component),
            0xa22052:fixed(cls),0xa22081:fixed(asc),0xa22087:fixed(BASE+0x4484fd8),0xa22092:get_balance,
            0xa2209b:readout,0xaecdf6:compare,
        }
        with self.hooks(services):
            self.run(entry,RCX=item,GS_BASE=RAM+0x1f0000)
        return {"canUse":bool(self.reg("AL")),"checkedSouls":trace["checkedSouls"]},trace

    def affector(self,x,override=None):
        override=override or {}
        self.clear()
        table,rows,identity,decoy,asc,vtable,spec=(RAM+n for n in (0x61000,0x63000,0x65000,0x66000,0x68000,0x6a000,0x6c000))
        self.run(0x12a64c,0x12a64e)
        require(self.reg("CL")==13,"soulCountMul Native descriptor ID")
        self.put(BASE+0x4487878,"Q",identity)
        self.put(identity,"B",13)
        self.put(decoy,"B",11)
        self.put(table+0x40,"QI",rows,1 if override.get("missingEntry") else 2)
        self.put(rows,"Q",decoy)
        self.put(rows+0x18,"I",53)
        self.put(rows+40,"Q",identity)
        self.put(rows+40+0x18,"I",x["multiplier"])
        if override.get("missingEntry"):
            self.run(0x8478c0,0x8478f2,RCX=table)
            require(self.reg("RAX")==0,"missing affector terminal before invalid read")
            return None,{"missingEntry":True,"terminalRva":"0x8478f2"}
        self.run(0xa30a2c,0xa30a3b,RAX=table,RBX=x["count"],RSP=SP)
        count=self.field(SP+0x40,"i")
        self.put(asc,"Q",vtable)
        self.put(vtable+0x590,"Q",RETURN+0x10)
        applied=[0]
        def callback(_size):
            require(self.reg("RCX")==asc and self.reg("R8")==spec,"same ASC and spec repetition")
            applied[0]+=1
        with self.hooks({0xa26c59:callback}):
            self.run(0xa26c0c,0xa26c65,RBP=count,RSI=asc,RBX=spec,R14=0,RSP=SP-8)
        require(count==applied[0],"Native affector result and requested callbacks")
        return count,{"integerStore":count,"requestedCallbacks":applied[0],"entryId":13,"entryValue":x["multiplier"]}

def main():
    require(__debug__,"do not disable oracle checks")
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local-root",type=Path,required=True)
    parser.add_argument("--repo",type=Path,required=True)
    parser.add_argument("--holdout",type=Path,required=True)
    parser.add_argument("--output-dir",type=Path,required=True)
    args=parser.parse_args()
    holdout=json.loads(pinned(args.holdout,HOLDOUT_SHA))
    require(set(CATALOG)|set(EFFECTS)==set().union(*map(set,holdout["eligibleContributions"].values())),"frozen contribution population")
    started=stamp();require(holdout["frozenAt"]<started,"pre-execution holdout")
    args.output_dir.mkdir(parents=True,exist_ok=True)
    image,tools,source=authenticate(args.local_root,args.repo)
    print("Authenticated original EXE, image, Locres, and all eligible Cooked item/effect packages",flush=True)
    vm=Native(image,tools)
    vm.configure(source)
    print("Native catalog identities and contribution magnitude sources read",flush=True)
    outputs={"schemaVersion":1,"holdoutSha256":HOLDOUT_SHA,"cases":{},"nativeControls":{}}
    families={"capture":vm.capture,"siphon":lambda x:vm.siphon(x,source),"gathering":vm.gathering,"gate":vm.gate,"affector":vm.affector}
    for family,cases in holdout["cases"].items():
        values=[]
        for case in cases:
            x=case["input"];status=classify(family,x,holdout["eligibleContributions"])
            result={"id":case["id"],"status":status}
            if status=="supported":
                try:
                    actual,trace=families[family](x)
                except Exception as error:
                    raise RuntimeError(f"{family}/{case['id']} failed") from error
                result.update({"status":"known","value":actual,"trace":trace})
            else:
                result["reason"]="incomplete-explicit-input" if status=="unknown" else "outside-frozen-contract"
            require(result["status"]==case["expectedStatus"],"frozen classification "+case["id"])
            values.append(result)
        outputs["cases"][family]=values
        print(family,dict(Counter(r["status"] for r in values)),flush=True)
    for case in holdout["nativeControls"]:
        fn=vm.gate if case["family"]=="gate" else vm.affector
        actual,trace=fn(case["input"],case["override"])
        outputs["nativeControls"][case["id"]]={"value":actual,"trace":trace,"promotion":"excluded-control"}
    windows=[(0xb1c17c,0xb1c1e7),(0xb67770,0xb67958),(0xb64820,0xb64898),(0xa7b460,0xa7b4d8),
             (0xa14220,0xa142e0),(0x3c9c1f,0x3c9c4f),(0xac93d8,0xac9417),(0xac9417,0xac94f6),
             (0xc124e0,0xc125b6),(0xaecd90,0xaece10),(0x839680,0x839696),(0x8478c0,0x8478f6),(0xa26c0c,0xa26c65)]
    source["nativeBinding"]["codeWindows"]=[{"beginRva":hex(a),"endRva":hex(b),"sha256":sha(image[a:b])} for a,b in windows]
    source["nativeBinding"]["replayedIntervals"]=[[hex(a),hex(b) if b else "return"] for a,b in sorted(vm.intervals,key=lambda r:(r[0],r[1] or 0))]
    source_bytes=json_bytes(source)
    outputs["sourceProofSha256"]=sha(source_bytes)
    result_bytes=json_bytes(outputs)
    (args.output_dir/"source-proof.json").write_bytes(source_bytes)
    (args.output_dir/"oracle-result.json").write_bytes(result_bytes)
    verified=stamp()
    attest={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
            "nativeExecutor":"Codex /root/enchant_product_implementer (Soul Native verifier)",
            "frozenCommit":FROZEN_COMMIT,"holdoutFrozenAt":holdout["frozenAt"],"startedAt":started,"verifiedAt":verified,
            "holdoutSha256":HOLDOUT_SHA,"oracleSha256":sha(Path(__file__).read_bytes()),"sourceProofSha256":sha(source_bytes),
            "oracleResultSha256":sha(result_bytes),"replay":{"path":"research/native/soul-composition-adoption/oracle-result.json","sha256":sha(result_bytes)}}
    (args.output_dir/"r3-replay-attestation.json").write_bytes(json_bytes(attest))
    print("All frozen cases matched independent Native execution/classification",flush=True)

if __name__=="__main__":
    main()
