#!/usr/bin/env python3
"""Independent bounded Windows x64 cooldown Native oracle; SDK powf by instruction execution."""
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
RAM=0x59000000
STACK_PAGE=0x5a000000
SP=STACK_PAGE+0x10008
RETURN=0x5b000000
HEAP_SIZE=0x80000
VERSION="1.17.0.0"
BUILD="12688467_cert_bugfixpatch1_2022-11-23"
FROZEN_COMMIT="4d185c640dfe9f4dcf8050c19a4f4662d6f475d5"
HOLDOUT_SHA="541b9966c9b8cbc49526eec687f01c50445d0af8cf6973fefb36ac22fd261223"
AUTH_SHA="d2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93"
INDEX_SHA="7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b"
MANIFEST_SHA="06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e"
EXE_SHA="eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8"
IMAGE_SHA="04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3"
RECEIPT_SHA="6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38"
PAK_INDEX_SHA="79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224"
LOC_SHA="ad2c5866665bc87a6267b234a9cc5c373c5f4376f230abfe3638826134d7b5f6"
CRT_SHA="fbed69a52fdcf571dd37fe4cc63cb86ed3732b5b998807f14968788027c00754"
FWD_SHA="6ea15153e8948e7fc9e0aee7cfc5cb7b9b8f872f94e6714bc510b9bc7291ad9b"
PE_READER_SHA="05c657cd5a1f73577fdaaaa6ab25e5fe9bf9070b9cc88970c95095658c6f9a2d"
READER_PINS={"Probe.dll":"8bf9a1137079397b126eef26c6118933feb1b24ca7cc3f0dd7dad812ecb43df2",
             "UAssetAPI.dll":"4048337707660c7c3d810b37747049c85c228d0ed602112685098047bd59dbab"}
EXE="Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe"
LOC="Dungeons/Content/Localization/Game/en/Game.locres"
# ItemType key, localization key for the displayed name, raw English name,
# CDO native parent, ItemType native name reference, catalogue writer, vtable constructor,
# named activation dispatch and entry into the getter route.
PROFILES={
 "boots-of-swiftness":("BootsOfSwiftness","BootsOfSwiftness","Boots of Swiftness","BootsOfSwiftnessInstance",0x14d863,0x14d96e,0x14d996,0xad8291,0x32c4688,0xae5e60,0xae6070,"ordinary"),
 "harvester":("Harvester","Harvester","Harvester","HarvesterInstance",0x161133,0x16124f,0x161264,0xb18731,0x32f9ec8,0xb41370,0xb413cc,"ordinary"),
 "lightning-rod":("LightningRod","LightningRod","Lightning Rod","TargetingStrikeItem",0x164453,0x16456f,0x164584,0xb19ec1,0x33010e0,0x833a80,0xb626c6,"targeting-end"),
 "corrupted-seeds":("CorruptedSeeds","CorruptedSeeds_Unique1","Corrupted Seeds","CorruptedSeeds",0x152ff9,0x15317d,0x1531a6,0xad8741,0x32c7938,0xae7470,0xae7936,"ordinary"),
 "gong-of-weakening":("GongOfWeakening","GongOfWeakening","Gong of Weakening","GongOfWeakeningInstance",0x15f3b3,0x15f4be,0x15f4e6,0xb18521,0x32f8f88,0xb41260,0xb41318,"ordinary"),
 "totem-of-shielding":("TotemOfShielding","TotemOfShielding","Totem of Shielding","TotemOfShieldingInstance",0x179024,0x17911f,0x179147,0xb1a6f9,0x330bf08,0xb44ee0,0xb44eed,"ordinary"),
 "enchanters-tome":("EnchantersTome","EnchantersTome","Enchanters Tome","EnchantersTome",0x158b43,0x158c4e,0x158c76,0xad89a1,0x32c9760,0x833a80,0xb06846,"targeting-end"),
 "shadow-shifter":("ShadowSplinter","ShadowSplinter","Shadow Shifter","ShadowSplinterInstance",0x16e7e3,0x16e902,0x16e92a,0xb19756,0x3302058,0xb437d0,0xb43a76,"card-only"),
}
EXTRA_BP={
 "guard-s-armor":("CowardsArmorInstance","CowardsArmor"),
 "item-cooldown-decrease":("ItemCooldownDecrease","ItemCooldownDecrease"),
 "cool-down":("Celerity","Celerity"),
}

def require(ok,message):
    if not ok:raise RuntimeError(message)

def sha(raw):return hashlib.sha256(raw).hexdigest()

def pinned(path,digest):
    raw=path.read_bytes();require(sha(raw)==digest,"source SHA-256 drift "+str(path));return raw

def stamp():return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")

def json_bytes(data):return (json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+"\n").encode()

def bits(x):return struct.unpack("<I",struct.pack("<f",x))[0]

def number(word):return struct.unpack("<f",struct.pack("<I",word&0xffffffff))[0]

def word(x):return f"{bits(x):08x}"

def locres(raw):
    require(sha(raw)==LOC_SHA and raw[:17].hex()=="0e147475674a03fc4a15909dc3377f1b02","authenticated English Locres")
    offset,key_count,namespaces=struct.unpack_from("<qII",raw,17)
    def string_at(pos):
        n,=struct.unpack_from("<i",raw,pos);end=pos+4+abs(n)*(2 if n<0 else 1)
        s=raw[pos+4:end].decode("utf-16le" if n<0 else "utf-8");require(s.endswith("\0"),"Locres terminator")
        return s[:-1],end
    expected={id:(p[1],p[2]) for id,p in PROFILES.items()}
    expected["guard-s-armor"]=("CowardsArmor","Guard's Armor")
    wanted={v[0] for v in expected.values()}
    position=33;count=0;keys={}
    for _ in range(namespaces):
        ns,position=string_at(position+4);n,=struct.unpack_from("<I",raw,position);position+=4
        for _ in range(n):
            start=position;key,position=string_at(position+4)
            _,index=struct.unpack_from("<Ii",raw,position);position+=8;count+=1
            if ns=="ItemType" and key in wanted:keys[key]=[index,start,position]
    require(position==offset and count==key_count,"Locres key table boundary")
    n,=struct.unpack_from("<i",raw,position);position+=4;strings=[]
    for _ in range(n):
        start=position;value,position=string_at(position);position+=4;strings.append([value,start,position])
    require(position==len(raw),"Locres string table boundary")
    result={}
    for id,(key,display) in expected.items():
        index,start,end=keys[key]
        require(0<=index<len(strings) and strings[index][0]==display,"ItemType Locres identity "+id)
        result[id]={"key":key,"display":display,"keyRange":[start,end],"stringRange":strings[index][1:]}
    return result

def authenticate(local,repo):
    auth_path="research/native/melee-soul-knife-adoption/authenticated-build.json"
    auth=json.loads(pinned(repo/auth_path,AUTH_SHA))
    official=local/"gameplay-evidence-20261206"
    index=pinned(official/"official-index.json",INDEX_SHA)
    manifest_raw=pinned(official/"official-manifest.json",MANIFEST_SHA)
    release,=[r for r in json.loads(index)["dungeons"] if r["version"]["name"]==BUILD]
    require(release["manifest"]["size"]==len(manifest_raw) and release["manifest"]["sha1"]==hashlib.sha1(manifest_raw).hexdigest(),"official release-to-manifest")
    manifest=json.loads(manifest_raw)["files"]
    archive=local/"archive-1.17.0.0/extracted"
    def original(name):
        path=archive/name;s1,s2=hashlib.sha1(),hashlib.sha256()
        with path.open("rb") as src:
            while block:=src.read(8*1024*1024):
                s1.update(block);s2.update(block)
        expected=manifest[name]["downloads"]["raw"]
        require(path.stat().st_size==expected["size"] and s1.hexdigest()==expected["sha1"],"manifest original "+name)
        record=auth["originals"]["originalExecutable" if name==EXE else name]
        require(s2.hexdigest()==record["sha256"],"authenticated original "+name)
        return {"size":path.stat().st_size,"sha1":s1.hexdigest(),"sha256":s2.hexdigest()}
    executable=original(EXE);require(executable["sha256"]==EXE_SHA,"EXE")
    stage=local/"phase6.8/native-stage2";recovery=stage/"self-file-experiments/verified-copy-20261024-a"
    receipt=json.loads(pinned(recovery/"continuous-run.json",RECEIPT_SHA));image=pinned(recovery/"mapped-image.bin",IMAGE_SHA)
    require(receipt["binarySha256"]==EXE_SHA and receipt["mappedImageSha256"]==IMAGE_SHA,"native reconstruction chain")
    idx=json.loads(pinned(local/"phase6.8/pak-indexes.json",PAK_INDEX_SHA))
    names={f"bp_{p[0]}instance.uasset".casefold():id for id,p in PROFILES.items()}
    names.update({f"bp_{r[0]}.uasset".casefold():id for id,r in EXTRA_BP.items()})
    paths={};archive_members={}
    for pak in idx:
        require(pak["indexSha1Verified"] and pak["mount"].startswith("../../../"),"Pak index verified")
        for row in pak["entries"]:
            full=pak["mount"][9:]+row["name"]
            leaf=Path(full).name.casefold()
            if leaf in names:
                id=names[leaf];require(id not in paths,"ambiguous named asset "+id);paths[id]=full.removesuffix(".uasset")
            archive_members[full]=("Dungeons/Content/Paks/"+pak["pak"],row)
    require(set(paths)==set(PROFILES)|set(EXTRA_BP),"all named Cooked assets")
    desired={LOC}|{stem+ext for stem in paths.values() for ext in (".uasset",".uexp")}
    require(desired<=archive_members.keys(),"Cooked source companions")
    originals={name:original(name) for name in sorted({archive_members[p][0] for p in desired})}
    reader=local/"phase6.8/uasset-probe/bin/Debug/net10.0/Probe.dll"
    for name,digest in READER_PINS.items():pinned(reader.with_name(name),digest)
    members={};packages={}
    with tempfile.TemporaryDirectory(prefix="cooldown-native-independent-") as directory:
        temp=Path(directory)
        for path in sorted(desired):
            pak,row=archive_members[path]
            with (archive/pak).open("rb") as file:
                file.seek(row["offset"])
                _off,n,size,method,s1,flags,bs=struct.unpack("<QQQB20sBI",file.read(50))
                require(n==size==row["size"] and row["headerSize"]==50 and (method,flags,bs)==(0,0,0) and s1.hex()==row["sha1"],"stored header "+path)
                data=file.read(size)
            require(len(data)==size and hashlib.sha1(data).digest()==s1,"stored source "+path)
            members[path]={"pak":pak,"headerOffset":row["offset"],"payloadOffset":row["offset"]+50,"size":size,"sha1":s1.hex(),"sha256":sha(data)}
            if path==LOC:identities=locres(data)
            else:
                target=temp/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
        ordered=list(paths.values());listing=temp/"requested.json";listing.write_text(json.dumps(ordered))
        env=dict(os.environ,DOTNET_CLI_HOME=str(temp),DOTNET_SKIP_FIRST_TIME_EXPERIENCE="1")
        subprocess.run([local/"phase6.8/tools/dotnet/dotnet",reader,temp,listing,temp],check=True,timeout=120,env=env,stdout=subprocess.DEVNULL)
        summary=json.loads((temp/"summary.json").read_bytes())
        require([r["path"] for r in summary]==ordered and all(r["binaryEquality"] for r in summary),"Cooked parser binary equality")
        for id,path in paths.items():
            data=json.loads((temp/(path.replace("/","_")+".json")).read_bytes())
            cdo,=[e for e in data["Exports"] if e["ObjectName"].casefold()==("Default__"+Path(path).name+"_C").casefold()]
            parent=data["Exports"][cdo["ClassIndex"]-1]["SuperIndex"]
            require(parent!=0,"CDO parent index "+id)
            parent_name=(data["Imports"][-parent-1] if parent<0 else data["Exports"][parent-1])["ObjectName"]
            fields={r["Name"]:r.get("Value") for r in cdo["Data"]}
            entry={"path":path,"export":cdo["ObjectName"],"nativeOrBlueprintParent":parent_name,"declaredFieldNames":sorted(fields),"binaryEquality":True}
            if id in PROFILES:
                raw=PROFILES[id][0]
                require(parent_name==PROFILES[id][3] and fields.get("ItemIdName")==raw,"named Artifact parent/identity "+id)
                require([r["Value"] for r in fields["ItemId"] if r["Name"]=="SerializedId"]==[raw],"serialized ItemId "+id)
                entry["rawItemType"]=raw
            elif id=="guard-s-armor":
                require(fields.get("ItemIdName")=="CowardsArmor","Guard exact Cooked ItemType")
                require([r["Value"] for r in fields["ItemId"] if r["Name"]=="SerializedId"]==["CowardsArmor"],"Guard serialized ItemId")
                entry["rawItemType"]="CowardsArmor"
            elif id=="cool-down":
                require(parent_name=="Celerity" and not fields,"Celerity inherited fields")
            elif id=="item-cooldown-decrease":
                require(parent_name=="ItemCooldownDecrease" and set(fields)=={"Effect","PropertyColorPrio"},"Guard property Cooked fields")
                effect=fields["Effect"];require(type(effect) is int and effect<0,"Native effect reference")
                target=data["Imports"][-effect-1]
                require(target["ObjectName"]=="ItemCooldownDecreaseGameplayEffect" and data["Imports"][-target["OuterIndex"]-1]["ObjectName"]=="/Script/Dungeons","Guard native GameplayEffect reference")
                entry["effectNativeClass"]=target["ObjectName"]
            packages[id]=entry
    pe_reader=repo/"research/native/ranged-final-20261101/pe_math.py"
    pinned(pe_reader,PE_READER_SHA)
    sys.path[:0]=[str(pe_reader.parent),str(stage/"tools")]
    from pe_math import PE
    sdk=local/"ranged-final-20261101/crt-sdk"
    crt=PE(sdk/"ucrtbase.dll");fwd=PE(sdk/"api-ms-win-crt-math-l1-1-0.dll")
    require(crt.sha256==CRT_SHA and fwd.sha256==FWD_SHA and crt.exports.get("powf")==0x34630 and fwd.exports.get("powf")=="ucrtbase.powf","authenticated reference SDK powf export")
    require(auth["originals"]["referenceUcrt"]["sha256"]==CRT_SHA and auth["originals"]["referenceCrtForwarder"]["sha256"]==FWD_SHA,"SDK original dossier linkage")
    proof={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
           "authenticatedBuildPath":auth_path,"authenticatedBuildSha256":AUTH_SHA,"releaseIndexSha256":INDEX_SHA,
           "manifestSha256":MANIFEST_SHA,"originalExecutable":executable,"mappedImageSha256":IMAGE_SHA,
           "reconstructionReceiptSha256":RECEIPT_SHA,"pakIndexSha256":PAK_INDEX_SHA,"originalPaks":originals,
           "readerSha256":READER_PINS,"members":members,"localizedItemTypeIdentities":identities,"packages":packages,
           "referenceUcrt":{"sha256":CRT_SHA,"locator":auth["originals"]["referenceUcrt"]["locator"],"powfExportRva":"0x34630"},
           "referenceCrtForwarder":{"sha256":FWD_SHA,"locator":auth["originals"]["referenceCrtForwarder"]["locator"],"powfForwardedTo":"ucrtbase.powf"},
           "referenceSdk":{"ucrtbaseSha256":CRT_SHA,"forwarderSha256":FWD_SHA,"readerSha256":PE_READER_SHA,
                           "readerPath":"research/native/ranged-final-20261101/pe_math.py","powfExportRva":"0x34630","forwarder":"ucrtbase.powf",
                           "dispatch":"reference SDK 10.0.22621.1 SSE2"}}
    return image,crt,proof

def missing(x):return x is None

def supported_seconds(x):
    if type(x) not in (int,float) or not math.isfinite(x) or not 0<=x<=1000:return False
    if x==0:return math.copysign(1.,x)>0
    return bits(x)!=0

def classify(family,x,eligible):
    fields={"level":{"level"},"card":{"artifactId"},"formatter":{"seconds"},"composition":{"artifactId","records","overrideSeconds"}}[family]
    if type(x) is not dict or set(x)-fields:return "unsupported"
    if fields-set(x) or any(missing(x[k]) for k in fields):return "unknown"
    if family=="level":return "supported" if type(x["level"]) is int and 1<=x["level"]<=12 else "unsupported"
    if family=="card":return "supported" if isinstance(x["artifactId"],str) and x["artifactId"] in eligible["card"] else "unsupported"
    if family=="formatter":return "supported" if supported_seconds(x["seconds"]) else "unsupported"
    if not isinstance(x["artifactId"],str) or x["artifactId"] not in eligible["composition"] or not supported_seconds(x["overrideSeconds"]):
        return "unsupported"
    rows=x["records"]
    if type(rows) is not list or len(rows)>2:return "unsupported"
    kinds=[]
    for row in rows:
        if row is None:return "unknown"
        if type(row) is not dict:return "unsupported"
        if "kind" not in row or row["kind"] is None:return "unknown"
        kind=row["kind"]
        if kind not in ("cool-down","guard"):return "unsupported"
        expected={"kind","qualified","level"} if kind=="cool-down" else {"kind","qualified"}
        if set(row)-expected:return "unsupported"
        if expected-set(row) or any(row[k] is None for k in expected):return "unknown"
        if type(row["qualified"]) is not bool:return "unsupported"
        if kind=="cool-down" and (type(row["level"]) is not int or not 1<=row["level"]<=12):return "unsupported"
        kinds.append(kind)
    return "supported" if len(set(kinds))==len(kinds) else "unsupported"

class Native:
    def __init__(self,image,crt):
        import unicorn
        from unicorn import x86_const
        require(unicorn.__version__=="2.1.4","Unicorn version")
        self.engine=unicorn;self.regs=x86_const;self.image=image;self.crt=crt
        self.cpu=unicorn.Uc(unicorn.UC_ARCH_X86,unicorn.UC_MODE_64)
        for address,data in ((BASE,image),(crt.base,bytes(crt.im))):
            self.cpu.mem_map(address,(len(data)+4095)&~4095)
            self.cpu.mem_write(address,data)
        self.cpu.mem_map(RAM,HEAP_SIZE);self.cpu.mem_map(STACK_PAGE,0x20000);self.cpu.mem_map(RETURN,4096)
        self.put(RETURN+8,"B",0xc3)
        self.put(BASE+0x3095e38,"Q",crt.base+crt.exports["powf"])
        self.put(crt.base+0x1007d4,"I",0)   # SDK explicit SSE2 selection
        self.set("MXCSR",0x1f80)
        self.saved=self.cpu.context_save()
        self.intervals=set();self.levels={};self.artifact_bases={}

    def reg(self,n):return self.cpu.reg_read(getattr(self.regs,"UC_X86_REG_"+n))
    def set(self,n,v):self.cpu.reg_write(getattr(self.regs,"UC_X86_REG_"+n),v)
    def put(self,addr,fmt,*values):self.cpu.mem_write(addr,struct.pack("<"+fmt,*values))
    def get(self,addr,fmt):return struct.unpack("<"+fmt,self.cpu.mem_read(addr,struct.calcsize("<"+fmt)))
    def field(self,addr,fmt):return self.get(addr,fmt)[0]
    def low(self,n):return self.reg(n)&0xffffffff
    def f_reg(self,n):return number(self.low(n))

    def clear(self):
        self.cpu.mem_write(RAM,bytes(HEAP_SIZE));self.cpu.ctl_flush_tb()
    def prepare(self,**registers):
        self.cpu.context_restore(self.saved)
        self.cpu.mem_write(STACK_PAGE,bytes(0x20000))
        self.put(SP,"Q",RETURN);self.set("RSP",SP)
        for n,v in registers.items():self.set(n,v)
    def run(self,start,end=None,*,reset=True,**registers):
        if reset:self.prepare(**registers)
        else:
            for n,v in registers.items():self.set(n,v)
        stop=RETURN if end is None else BASE+end
        self.cpu.emu_start(BASE+start,stop,count=200000)
        require(self.reg("RIP")==stop,f"unexpected Native endpoint {self.reg('RIP')-BASE:#x} from {start:#x}")
        self.intervals.add((start,end))
        return self.reg("RAX")

    @contextmanager
    def hooks(self,handlers):
        handles=[]
        try:
            for address,fn in handlers.items():
                def hook(_uc,_address,size,_user,handler=fn):handler(size)
                handles.append(self.cpu.hook_add(self.engine.UC_HOOK_CODE,hook,begin=address,end=address))
            yield
        finally:
            for handle in handles:self.cpu.hook_del(handle)

    def call_return(self,value=None):
        if value is not None:self.set("RAX",value)
        stack=self.reg("RSP");self.set("RIP",self.field(stack,"Q"));self.set("RSP",stack+8)
    def rip_target(self,site):
        require(self.image[site] in (0x48,0x4c) and self.image[site+1] in (0x8b,0x8d) and self.image[site+2]&0xc7==5,"RIP-relative native reference")
        return site+7+struct.unpack_from("<i",self.image,site+3)[0]
    def utf16(self,address):
        out=bytearray()
        for offset in range(0,256,2):
            pair=bytes(self.cpu.mem_read(address+offset,2))
            if pair==b"\0\0":return out.decode("utf-16le")
            out+=pair
        raise RuntimeError("unterminated native text")
    def edge(self,at,target):
        require(self.image[at] in (0xe8,0xe9) and at+5+struct.unpack_from("<i",self.image,at+1)[0]==target,"native dispatch edge")

    def catalogue(self,id,desc):
        raw,local_key,display,parent,xref,start,stop,ctor,vt,activation,dispatch,route=PROFILES[id]
        name_rva=self.rip_target(xref)
        require(self.utf16(BASE+name_rva)==raw,"Native item name reference "+id)
        builder=RAM+0x10000
        self.cpu.mem_write(builder,bytes(0x300))
        self.put(builder+0xa8,"f",-99.)
        self.put(desc+0x98,"f",-100.)
        args={"RAX":builder,"RSI":0,"R15D":0,"RSP":SP-8}
        self.run(start,stop,**args)
        if id in ("harvester","lightning-rod"):
            # Actual x64 parameter transfer of float literal into the native temporary builder.
            self.edge(stop,0xb672d0)
            self.run(0xb67306,0xb6730a,reset=False)
            self.run(0xb67320,0xb67344,reset=False,RDI=builder)
        self.run(0xb6500d,0xb65057,RBX=builder,RSP=SP-8)
        self.run(0xb1b575,0xb1b582,reset=False,RBP=SP-8-0x60,RBX=desc)
        self.run(0xb1b5ab,0xb1b5cb,reset=False)
        require(self.field(desc+0x89,"B")==14,"ordinary Artifact subtype")
        self.run(0x6df440,RCX=desc)
        base=self.low("XMM0")
        require(base==self.field(desc+0x98,"I") and self.f_reg("XMM0")>0,"native catalogue cooldown field")
        return base,name_rva

    def formatting(self,seconds_word):
        desc=RAM+0x18000;frame=RAM+0x19000
        self.put(desc+0x98,"I",seconds_word)
        observed={}
        def select(_size):
            observed["roundedCandidate"]=self.reg("EAX")
            observed["comparisonInputBits"]=f"{self.low('XMM1'):08x}"
            observed["comparisonRoundTripBits"]=f"{self.low('XMM0'):08x}"
        def stop(_size):
            endpoint=self.reg("RIP")-BASE
            observed["terminalRva"]=hex(endpoint)
            if endpoint==0xc86b7b:
                observed["formatterKind"]="integer"
                observed["cardSeconds"]=self.reg("R8D")
                observed["argumentBits"]=f"{self.reg('R8D'):08x}"
            elif endpoint==0xc86d7c:
                observed["formatterKind"]="fractional"
                w=self.reg("R8")
                observed["cardSeconds"]=struct.unpack("<d",struct.pack("<Q",w))[0]
                observed["argumentBits"]=f"{w:016x}"
            if endpoint!=0xaf4b77:
                observed["template"]=self.utf16(self.reg("RDX"))
            self.cpu.emu_stop()
        hooks={BASE+0xb4c4c8:select,BASE+0xaf4b77:stop,BASE+0xc86b7b:stop,BASE+0xc86d7c:stop}
        with self.hooks(hooks):
            self.prepare(RBP=frame,RSP=SP-8)
            self.put(SP-8+0x60,"Q",desc)
            self.cpu.emu_start(BASE+0xaf4aad,RETURN,count=100000)
        require(observed.get("terminalRva") in ("0xaf4b77","0xc86b7b","0xc86d7c"),"card visibility/formatter terminal")
        observed["inputBits"]=f"{seconds_word:08x}"
        if observed["terminalRva"]=="0xaf4b77":
            value={"visible":False}
        else:
            value={"visible":True,"cardSeconds":observed["cardSeconds"],"formatterKind":observed["formatterKind"]}
            expected="%i" if observed["formatterKind"]=="integer" else "%.1f"
            require(observed["template"]==expected,"real Native formatter template")
        require(self.utf16(BASE+0x3265cd8)=="{0} cooldown","outer localization template")
        return value,observed

    def level(self,x):
        tier=x["level"];self.clear()
        obj=RAM+0x20000;level_ref=RAM+0x21000
        self.run(0xa4d03e,0xa4d106,RBX=obj,RSP=SP-8)
        self.run(0xa47dca,0xa47e68,RBX=obj,RSP=SP-8)
        require(self.field(obj+0x1dc,"B")==94 and self.field(obj+0x110,"Q")==BASE+0x3291410 and self.field(obj+0x198,"Q")==BASE+0xc87a30,"Celerity native ID, functor and description binding")
        self.put(obj+0x1d8,"i",tier);self.put(level_ref,"i",tier)
        sdk_calls=[]
        def powf_entry(_size):
            sdk_calls.append({"baseBits":f"{self.low('XMM0'):08x}","exponentBits":f"{self.low('XMM1'):08x}"})
        with self.hooks({self.crt.base+self.crt.exports["powf"]:powf_entry}):
            self.run(0xa7a940,RDX=level_ref)
        q=self.low("XMM0")
        require(len(sdk_calls)==1 and 0<number(q)<1,"SDK powf actual call and result")
        trace={"powf":sdk_calls[0],"multiplierBits":f"{q:08x}"}
        value={"multiplierBits":f"{q:08x}"}
        if tier<=3:
            self.run(0xa64252,0xc87aa4,RBX=obj,R12D=tier,RBP=RAM+0x22000,XMM7=bits(10),RSP=SP-8)
            require(self.low("XMM1")==q and self.field(self.reg("RDI"),"B")==ord("-"),"actual card reduction sign/reference")
            # String allocation is outside the numeric formatter; retain the original XMM6 arithmetic input.
            self.run(0xc87afa,0xc87b16,reset=False)
            value["cardPercent"]=self.reg("R8D")
            trace["cardSign"]="-";trace["cardPercent"]=self.reg("R8D")
        key=0x832174bd00000731;other_key=key+1
        record=RAM+0x23000
        self.put(BASE+0x44ac388,"Q",key)
        self.prepare(RDI=obj,RSP=SP-8)
        spec=SP-8+0x90;mapping=spec+0x1e0
        self.put(mapping,"QI",record,1)
        self.put(mapping+0x34,"ii",0,0)
        self.put(mapping+0x40,"Qi",0,1)
        self.put(record,"Qfii",key,-773.0,-1,-1)
        self.run(0xa71ab0,0xa71af5,reset=False)
        divisor=self.field(record+8,"I")
        require(number(divisor)>1,"actual Celerity divisor spec write")
        # The lookup key is part of the capture boundary; a different requested key keeps the explicit fallback.
        self.put(SP,"Q",RETURN)
        self.run(0x3b5140,reset=False,RCX=spec,RDX=key,XMM3=bits(-62.25),RSP=SP)
        require(self.low("XMM0")==divisor,"same spec key read")
        self.put(SP,"Q",RETURN)
        self.run(0x3b5140,reset=False,RCX=spec,RDX=other_key,XMM3=bits(-62.25),RSP=SP)
        require(self.low("XMM0")==bits(-62.25),"different key control")
        value["divisionBits"]=f"{divisor:08x}";trace["specDivisionBits"]=value["divisionBits"]
        trace["specKeyRva"]="0x44ac388"
        self.levels[tier]=value
        return value,trace

    def configure(self,proof):
        self.clear()
        enum_rows=[(0x33c6280,6,"EArmorPropertyID::ItemCooldownDecrease"),(0x3414ec0,94,"EEnchantmentTypeID::Celerity")]
        for addr,id,name in enum_rows:
            ptr=self.field(BASE+addr,"Q")-BASE
            require(self.image[ptr:ptr+len(name)+1]==name.encode()+b"\0" and self.field(BASE+addr+8,"I")==id,"native enum identity")
        # Guard native ItemType register list writes ID6 and ID8 in this order.
        guard_ref=self.rip_target(0x15334a)
        require(self.utf16(BASE+guard_ref)=="CowardsArmor","Guard native item identity")
        self.prepare(RSP=SP-8)
        self.run(0x153364,0x15336b,reset=False)
        array=RAM+0x30000
        self.run(0x153457,0x15345f,reset=False,RDX=array)
        require(self.get(array,"BB")== (6,8),"Guard native property list ownership")
        obj=RAM+0x31000
        self.run(0x91eaee,0x91eaf8,RBX=obj)
        scalar=self.field(obj+0x128,"I")
        self.run(0x936421,0x936431,RSI=obj)
        guard=self.low("XMM2")
        require(scalar==bits(.6) and number(guard)>1,"Guard native divisor")
        self.guard=guard
        # The two effects define the same resolved attribute/key and their Native op byte is 2.
        self.edge(0xa47f12,0x7c33b0);self.edge(0x91ebd2,0x7c33b0)
        key_references=[self.rip_target(r) for r in (0xa71ae1,0xa47f46,0x936431,0x91ec06)]
        require(key_references==[0x44ac388,0x44ac388,0x449aa38,0x449aa38],"effect-specific application/definition spec key pairs")
        guard_key=0x456197b300000247;guard_record=RAM+0x31800
        self.put(BASE+0x449aa38,"Q",guard_key)
        self.prepare(RSI=obj,RSP=SP-8)
        spec=SP-8+0x90;mapping=spec+0x1e0
        self.put(mapping,"QI",guard_record,1)
        self.put(mapping+0x34,"ii",0,0)
        self.put(mapping+0x40,"Qi",0,1)
        self.put(guard_record,"Qfii",guard_key,-932.0,-1,-1)
        self.run(0x936421,0x936445,reset=False)
        require(self.field(guard_record+8,"I")==guard,"actual Guard spec divisor write")
        frame=RAM+0x32000
        for start,end in [(0xa48052,0xa48059),(0x91ed12,0x91ed19)]:
            self.put(frame+0xf0,"B",0xfe)
            self.run(start,end,RBP=frame)
            require(self.field(frame+0xf0,"B")==2,"native Division operation")
        require(self.field(BASE+0x327b5a0+0x4f0,"Q")==BASE+0xa71930,"Celerity attach dispatch")
        attr_name=self.rip_target(0x7c3412)
        require(self.utf16(BASE+attr_name)=="ItemCooldownMultiplier","cooldown multiplier descriptor")
        native_profiles={}
        for id,p in PROFILES.items():
            raw,local_key,display,parent,xref,start,stop,ctor,vt,activate,dispatch,route=p
            desc=RAM+0x35000
            base,name_rva=self.catalogue(id,desc)
            self.artifact_bases[id]=base
            item=RAM+0x36000
            self.run(ctor,ctor+10,RDI=item)
            require(self.field(item,"Q")==BASE+vt and self.field(BASE+vt+0x6d8,"Q")==BASE+activate,"named Artifact constructor and activation vtable "+id)
            if route=="ordinary":
                self.edge(dispatch,0xae8c90)
            elif route=="targeting-end":
                child=0xb62680 if id=="lightning-rod" else 0xb06830
                require(self.field(BASE+vt+0x730,"Q")==BASE+child,"targeting close dispatch")
                self.edge(dispatch,0x862b00);self.edge(0x862daf,0xaecae0)
            else:
                self.edge(dispatch,0xaecae0)
            info={"rawItemType":raw,"nameXrefRva":hex(xref),"nameStringRva":hex(name_rva),
                  "baseBits":f"{base:08x}","catalogWriterRvas":[hex(start),hex(stop)],"constructorStoreRva":hex(ctor),
                  "vtableRva":hex(vt),"activationEntryRva":hex(activate),"dispatchRva":hex(dispatch),"route":route}
            if id=="corrupted-seeds":
                name_key=self.rip_target(0x1530ad);display_text=self.rip_target(0x1530bb)
                require(self.utf16(BASE+name_key)=="CorruptedSeeds_Unique1" and self.utf16(BASE+display_text)=="Corrupted Seeds","Seeds distinct raw and localization identities")
                info["displayKeyXrefRva"]="0x1530ad"
            native_profiles[id]=info
        proof["nativeBinding"]={"enumRows":[{"rva":hex(a),"id":i,"name":n} for a,i,n in enum_rows],
                                "guard":{"rawItemType":"CowardsArmor","nameXrefRva":"0x15334a","propertyIds":[6,8],"ownerListWriterRva":"0x153364",
                                         "scalarBits":f"{scalar:08x}","divisorBits":f"{guard:08x}"},
                                "cooldownAttributeNameRva":hex(attr_name),"celeritySpecKeyRva":"0x44ac388","guardSpecKeyRva":"0x449aa38","divisionOp":2,
                                "nativeCatalogProfiles":native_profiles,
                                "formatterTemplates":{"outer":"{0} cooldown","integer":"%i","fractional":"%.1f"},
                                "targetingEndPath":{"activationEntryRva":"0x833a80","virtualSlot":"0x730","lightningRodEntryRva":"0xb62680",
                                                    "tomeEntryRva":"0xb06830","sharedTargetingEntryRva":"0x862b00","targetingEndBranchRva":"0x862cfd",
                                                    "inheritedBypassStoreRva":"0x82628b","getterBranchRva":"0x862d85","getterCallRva":"0x862daf"},
                                "unicorn":self.engine.__version__,"mxcsr":"1f80"}
        self.edge(0xae8d0d,0xaecae0)

    def card(self,x):
        id=x["artifactId"];self.clear()
        desc=RAM+0x38000
        base,name_rva=self.catalogue(id,desc)
        require(base==self.artifact_bases[id],"repeated named base")
        formatted,trace=self.formatting(base)
        require(formatted.get("visible") and formatted["formatterKind"]=="integer","reviewed named artifact card is integer")
        return {"baseSecondsBits":f"{base:08x}","cardSeconds":formatted["cardSeconds"]},{"baseBits":f"{base:08x}","nameStringRva":hex(name_rva),"format":trace}

    def formatter(self,x):
        self.clear()
        return self.formatting(bits(x["seconds"]))

    def channel(self,rows):
        group,records=RAM+0x40000,RAM+0x41000
        self.cpu.mem_write(group,bytes(0x80));self.cpu.mem_write(records,bytes(0x400))
        self.put(group+0x20,"QI",records,len(rows))
        trace=[]
        for i,row in enumerate(rows):
            magnitude=self.guard if row["kind"]=="guard" else int(self.levels[row["level"]]["divisionBits"],16)
            self.run(0x3d2510,EDX=1,R8D=2,XMM0=magnitude)
            stacked=self.low("XMM0")
            self.put(records+i*40+0x10,"I",stacked)
            self.put(records+i*40+0x21,"B",row["qualified"])
            trace.append({"kind":row["kind"],"qualified":row["qualified"],"inputMagnitudeBits":f"{magnitude:08x}","stackedMagnitudeBits":f"{stacked:08x}"})
        accum={"denominatorProgression":[]}
        def denominator(_size):accum["denominatorProgression"].append(f"{self.low('XMM2'):08x}")
        def ratio(_size):
            accum["numeratorBits"]=f"{self.low('XMM0'):08x}"
            accum["denominatorBits"]=f"{self.low('XMM2'):08x}"
        with self.hooks({BASE+0x3d3183:denominator,BASE+0x3d31a3:denominator,BASE+0x3d31ca:ratio}):
            self.run(0x3d30e0,RCX=group,XMM1=bits(1))
        require(len(accum["denominatorProgression"])==len(rows)+1 and "numeratorBits" in accum,"actual Division accumulation and final ratio")
        accum["divisionRecords"]=trace;accum["multiplierBits"]=f"{self.low('XMM0'):08x}"
        return self.low("XMM0"),accum

    def getter(self,id,multiplier,override):
        p=PROFILES[id]
        raw,local_key,display,parent,xref,catalog_start,catalog_end,ctor,vt,activation,dispatch,route=p
        desc,item,owner,owner_class,asc,provider,context,registry,reg_row,attr_mul,attr_override,asc_vtable=(RAM+n for n in
            (0x52000,0x54000,0x56000,0x58000,0x5a000,0x5c000,0x5e000,0x60000,0x62000,0x64000,0x66000,0x68000))
        actual_base,_=self.catalogue(id,desc)
        require(actual_base==self.artifact_bases[id],"getter named catalog base")
        self.run(0xad91e9,0xad91f9,RBX=item)
        if route=="targeting-end":
            self.run(0x826282,0x826299,RBX=item)
        require(self.field(item+0x489,"B")==int(route=="targeting-end"),"ordinary/targeting branch Native flag")
        self.run(ctor,ctor+10,RDI=item)
        require(self.field(item,"Q")==BASE+vt,"named getter class")
        self.put(item+0x108,"Q",owner); self.put(item+0x118,"B",3)
        registry_key=0x100003711
        self.put(item+0x4d0,"Q",registry_key)
        self.put(item+0x4b8,"Q",provider)
        self.put(provider,"Q",provider+0x100)
        self.put(owner+0x10,"Q",owner_class)
        self.put(owner_class+0x30,"Q",owner_class+0x80)
        self.put(owner_class+0x80,"Q",owner_class+0x30)
        self.put(owner+0x748,"Q",asc_vtable)
        self.put(asc_vtable+0x10,"Q",RETURN+8)
        self.put(registry,"QI",reg_row,1)
        self.put(registry+0x48,"I",1)
        self.put(reg_row,"QQi",registry_key,desc,-1)
        trace={"baseBits":f"{actual_base:08x}","route":route,"attributeReads":[],"overrideApplied":False}
        def owner_cls(_size):self.call_return(owner_class)
        def asc_lookup(_size):
            require(self.reg("RCX")==owner+0x748,"same owner ASC")
            self.call_return(asc)
        def type_key(_size):
            require(self.reg("RCX")==item+0x4d0,"same item catalogue key")
            self.call_return(item+0x4d0)
        def registry_lookup(_size):self.call_return(registry)
        def descriptor_read(desc_addr):
            return lambda _size:self.call_return(desc_addr)
        def attribute_read(_size):
            require(self.reg("RCX")==asc,"same resolved ASC for getter")
            key=self.reg("RDX")
            require(key in (attr_mul,attr_override),"ordinary getter attribute identity")
            trace["attributeReads"].append("multiplier" if key==attr_mul else "override")
            self.set("XMM0",multiplier if key==attr_mul else override)
            self.call_return()
        def native_compare(_size):
            trace["unoverriddenSecondsBits"]=f"{self.low('XMM0'):08x}"
            trace["overrideBits"]=f"{self.low('XMM6'):08x}"
        def terminal(_size):trace["getterReturnSeen"]=True
        def overridden(_size):trace["overrideApplied"]=True
        exposed={
            BASE+0xea7df0:owner_cls,RETURN+8:asc_lookup,BASE+0xb7f050:type_key,BASE+0xb54050:registry_lookup,
            BASE+0x7c33b0:descriptor_read(attr_mul),BASE+0x7c3470:descriptor_read(attr_override),
            BASE+0x37c370:attribute_read,BASE+0xaecc5f:native_compare,BASE+0xaecc70:overridden,BASE+0xaecc7c:terminal,
        }
        with self.hooks(exposed):
            if route=="targeting-end":
                # Explicitly reached targeting-end continuation. Execute the actual bypass-flag test and getter call.
                self.run(0x862d85,0x862db4,RSI=item,RBP=context,RDI=0,RSP=SP-8)
                trace["callerTerminalRva"]="0x862db4"
            else:
                require(route=="ordinary","getter requested outside named ordinary scope")
                rsp=SP-8 if self.image[dispatch]==0xe8 else SP
                self.run(dispatch,0xae8d12,RCX=item,RDX=context,RSP=rsp)
                trace["callerTerminalRva"]="0xae8d12"
        require(trace.get("getterReturnSeen") and trace["attributeReads"]==["multiplier","override"],"actual ordinary getter return with both attributes")
        return self.low("XMM0"),trace

    def composition(self,x):
        id=x["artifactId"];self.clear()
        multiplier,rows=self.channel(x["records"])
        result,trace=self.getter(id,multiplier,bits(x["overrideSeconds"]))
        trace.update(rows);trace["getterSecondsBits"]=f"{result:08x}"
        return {"multiplierBits":f"{multiplier:08x}","secondsBits":f"{result:08x}"},trace

def main():
    require(__debug__,"do not disable oracle checks")
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("local-root","repo","holdout","output-dir"):parser.add_argument("--"+name,type=Path,required=True)
    args=parser.parse_args()
    holdout=json.loads(pinned(args.holdout,HOLDOUT_SHA))
    require(set(holdout["eligible"]["card"])==set(PROFILES) and set(holdout["eligible"]["composition"])=={id for id,p in PROFILES.items() if p[-1]!="card-only"},"frozen eligible identity scope")
    started=stamp();require(holdout["frozenAt"]<started,"holdout precedes execution")
    args.output_dir.mkdir(parents=True,exist_ok=True)
    image,crt,source=authenticate(args.local_root,args.repo)
    print("Authenticated Shipping executable, recovered image, reference SDK and Cooked identities",flush=True)
    vm=Native(image,crt);vm.configure(source)
    print("Native catalogue, Guard property ownership and Division definitions verified",flush=True)
    results={"schemaVersion":1,"holdoutSha256":HOLDOUT_SHA,"cases":{},"nativeControls":{}}
    readers={"level":vm.level,"card":vm.card,"formatter":vm.formatter,"composition":vm.composition}
    for family,cases in holdout["cases"].items():
        outputs=[]
        for case in cases:
            status=classify(family,case["input"],holdout["eligible"])
            result={"id":case["id"],"status":status}
            if status=="supported":
                try:
                    value,trace=readers[family](case["input"])
                except Exception as error:
                    raise RuntimeError(f"{family}/{case['id']} failed") from error
                result.update({"status":"known","value":value,"trace":trace})
            else:
                result["reason"]="incomplete-explicit-input" if status=="unknown" else "outside-frozen-contract"
            require(result["status"]==case["expectedStatus"],"frozen applicability "+case["id"])
            outputs.append(result)
        results["cases"][family]=outputs
        print(family,dict(Counter(output["status"] for output in outputs)),flush=True)
    for case in holdout["nativeControls"]:
        value,trace=readers[case["family"]](case["input"])
        results["nativeControls"][case["id"]]={"value":value,"trace":trace,"promotion":"excluded-control"}
    # Supplemental original-source reconstruction after the frozen cases. It is
    # kept separate from the independent holdout population and never counted as
    # another frozen test. This exposes precision differences at other Levels.
    sensitivity=[]
    for level in range(1,13):
        cool={"kind":"cool-down","level":level,"qualified":True}
        guard={"kind":"guard","qualified":True}
        pairs=[]
        for rows in ([guard,cool],[cool,guard]):
            value,trace=vm.composition({"artifactId":"boots-of-swiftness","records":rows,"overrideSeconds":0})
            pairs.append({"value":value,"denominatorProgression":trace["denominatorProgression"]})
        sensitivity.append({"level":level,"guardFirst":pairs[0],"coolDownFirst":pairs[1]})
    results["supplementalOrderSensitivity"]={"purpose":"post-holdout native reconstruction, not independent frozen inputs","artifactId":"boots-of-swiftness","rows":sensitivity}
    windows=[(0xa7a940,0xa7a960),(0xa71ab0,0xa71af5),(0xc87a30,0xc87b16),(0xb4c480,0xb4c4ef),
             (0xc86b40,0xc86b7b),(0xc86d40,0xc86d7c),(0x3d2510,0x3d26a0),(0x3d30e0,0x3d31d6),
             (0xaecae0,0xaecc7d),(0xae8c90,0xae8d22),(0x833a80,0x833b2b),(0xb62680,0xb626cb),(0xb06830,0xb0684b),(0x862d85,0x862dc2)]
    source["nativeBinding"]["codeWindows"]=[{"beginRva":hex(a),"endRva":hex(b),"sha256":sha(image[a:b])} for a,b in windows]
    source["nativeBinding"]["replayedIntervals"]=[[hex(a),hex(b) if b else "return"] for a,b in sorted(vm.intervals,key=lambda x:(x[0],x[1] or 0))]
    proof=json_bytes(source);results["sourceProofSha256"]=sha(proof);out=json_bytes(results)
    (args.output_dir/"source-proof.json").write_bytes(proof)
    (args.output_dir/"oracle-result.json").write_bytes(out)
    verified=stamp()
    attestation={"schemaVersion":1,"gameVersion":VERSION,"build":BUILD,"platform":"windows-x64",
                 "nativeExecutor":"Codex /root/enchant_product_implementer (Cooldown Native verifier)",
                 "frozenCommit":FROZEN_COMMIT,"holdoutFrozenAt":holdout["frozenAt"],"startedAt":started,"verifiedAt":verified,
                 "holdoutSha256":HOLDOUT_SHA,"oracleSha256":sha(Path(__file__).read_bytes()),"sourceProofSha256":sha(proof),
                 "oracleResultSha256":sha(out),"replay":{"path":"research/native/cooldown-composition-adoption/oracle-result.json","sha256":sha(out)}}
    (args.output_dir/"r3-replay-attestation.json").write_bytes(json_bytes(attestation))
    print("All frozen cases reached their Native endpoints or expected applicability state",flush=True)

if __name__=="__main__":main()
