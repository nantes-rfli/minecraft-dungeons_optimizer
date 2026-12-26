#!/usr/bin/env python3
"""Damage composition independent Native replay of frozen explicit synthetic cases."""
import argparse
from collections import Counter
from contextlib import contextmanager
from datetime import datetime,timezone
import hashlib,json,math,os,re,runpy,struct,subprocess,sys,tempfile
from pathlib import Path
from types import SimpleNamespace

BASE=0x140000000; RAM=0x57000000; STACK=0x58000000; SP=STACK+0x10008; STOP=0x59000000
VERSION='1.17.0.0'; BUILD='12688467_cert_bugfixpatch1_2022-11-23'
FROZEN_COMMIT='8bc22f745530d694e42eb1624137607c465a087d'; HOLDOUT_SHA='e1df883f1dc0daf02f8772b9d5650e770cf06bfcb8277df38329a57e8a66a805'
AUTH_SHA='d2f23c245dcbd385c0308f511c6c797b29bc7dab7705f772600de04e1a2e5b93'
INDEX_SHA='7da7ab5f24489b1e6028d9e6fa76bbd2f89da234d588a5dd1fb6a7287af6643b'
MANIFEST_SHA='06d1340bf9f5818c3336e6e8c7718a3bda2426ab6778f19ee389a05cdca5232e'
EXE_SHA='eab80a0ba0c3c4c1bbae6e0e40ed8ada5dc26bf3008b7385579168b793bf0eb8'
IMAGE_SHA='04a990ccbc67454505724a28043eccc595f613a0a877ae55386a4fa8656434d3'
RECEIPT_SHA='6e8f165c019b9e29ff4284e52a452b570257cc364dc293d12cb75ec283533a38'
PAK_INDEX_SHA='79503c4ba296fbd02bab113461529e4e54a66205825fae6f795eb74a5ea3d224'
CRT_SHA='fbed69a52fdcf571dd37fe4cc63cb86ed3732b5b998807f14968788027c00754'
FWD_SHA='6ea15153e8948e7fc9e0aee7cfc5cb7b9b8f872f94e6714bc510b9bc7291ad9b'
PE_READER_SHA='05c657cd5a1f73577fdaaaa6ab25e5fe9bf9070b9cc88970c95095658c6f9a2d'
READER_PINS={'Probe.dll':'8bf9a1137079397b126eef26c6118933feb1b24ca7cc3f0dd7dad812ecb43df2','UAssetAPI.dll':'4048337707660c7c3d810b37747049c85c228d0ed602112685098047bd59dbab'}
EXE='Dungeons/Binaries/Win64/Dungeons-Win64-Shipping.exe'
LOC='Dungeons/Content/Localization/Game/en/Game.locres'
LOC_SHA='ad2c5866665bc87a6267b234a9cc5c373c5f4376f230abfe3638826134d7b5f6'
ITEM_NAMES={'hunter-s-armor':('ArchersStrappings',"Hunter's Armor"),'archer-s-armor':('ArchersStrappings_Unique1',"Archer's Armor"),'phantom-armor':('PhantomArmor','Phantom Armor'),'frost-bite':('PhantomArmor_Unique1','Frost Bite'),'guardian-bow':('Longbow_Unique1','Guardian Bow')}
EXTRA_PACKAGES={k:'BP_'+v for k,v in {'power':'Power','sharpness':'Sharpness','ranged-armor':'RangedDamageBoost','unchanting':'Unchanting','committed':'Committed','supercharge':'Supercharge','hunter-s-armor':'ArchersStrappingsInstance','archer-s-armor':'ArchersStrappings_Unique1Instance','phantom-armor':'PhantomArmorInstance','frost-bite':'PhantomArmor_Unique1Instance','guardian-bow':'Longbow_Unique1Instance','guardian-arrow':'Longbow_Unique1Arrow'}.items()}
EXPECTED_PARENT={'power':'Power','sharpness':'Sharpness','ranged-armor':'RangedDamageBoost','unchanting':'Unchanting','committed':'Committed','supercharge':'Supercharge'}
IDS={'power':3,'sharpness':12,'ranged-armor':1}; WEAPONS={'bow':2,'shortbow':2,'longbow':2,'power-bow':2,'heavy-crossbow':1}

def require(condition,detail):
    if not condition:raise RuntimeError(detail)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def pinned(path,digest):
    raw=path.read_bytes();require(sha(raw)==digest,'source SHA256 '+str(path));return raw
def json_bytes(x):return (json.dumps(x,indent=2,allow_nan=False)+'\n').encode()
def stamp():return datetime.now(timezone.utc).isoformat(timespec='microseconds').replace('+00:00','Z')
def bits(x):return struct.unpack('<I',struct.pack('<f',x))[0]
def number(x):return struct.unpack('<f',struct.pack('<I',x&0xffffffff))[0]
def word(x):return f'{x&0xffffffff:08x}'
def f32(x):return number(bits(x))

def read_locres(raw):
    require(sha(raw)==LOC_SHA and raw[:17].hex()=='0e147475674a03fc4a15909dc3377f1b02','authenticated English Locres')
    offset,key_count,namespaces=struct.unpack_from('<qII',raw,17)
    def text_at(pos):
        n,=struct.unpack_from('<i',raw,pos);end=pos+4+abs(n)*(2 if n<0 else 1)
        value=raw[pos+4:end].decode('utf-16le' if n<0 else 'utf-8');require(value.endswith('\0'),'Locres string terminator');return value[:-1],end
    wanted={v[0] for v in ITEM_NAMES.values()};pos=33;count=0;keys={}
    for _ in range(namespaces):
        ns,pos=text_at(pos+4);n,=struct.unpack_from('<I',raw,pos);pos+=4
        for _ in range(n):
            start=pos;key,pos=text_at(pos+4);_,index=struct.unpack_from('<Ii',raw,pos);pos+=8;count+=1
            if ns=='ItemType' and key in wanted:keys[key]=(index,start,pos)
    require(pos==offset and count==key_count,'Locres key table boundary');n,=struct.unpack_from('<i',raw,pos);pos+=4;strings=[]
    for _ in range(n):
        start=pos;value,pos=text_at(pos);refs,=struct.unpack_from('<i',raw,pos);pos+=4;strings.append((value,start,pos))
    require(pos==len(raw),'Locres string table boundary');out={}
    for ident,(key,display) in ITEM_NAMES.items():
        index,start,end=keys[key];actual,s0,s1=strings[index];require(actual==display,'localized ItemType identity '+ident+': '+actual)
        out[ident]={'key':key,'display':display,'keyRange':[start,end],'stringRange':[s0,s1]}
    return out

def authenticate(local,repo):
    auth_path='research/native/melee-soul-knife-adoption/authenticated-build.json';auth=json.loads(pinned(repo/auth_path,AUTH_SHA))
    official=local/'gameplay-evidence-20261206';index_raw=pinned(official/'official-index.json',INDEX_SHA);manifest_raw=pinned(official/'official-manifest.json',MANIFEST_SHA)
    release,=[r for r in json.loads(index_raw)['dungeons'] if r['version']['name']==BUILD]
    require(release['manifest']['size']==len(manifest_raw) and release['manifest']['sha1']==hashlib.sha1(manifest_raw).hexdigest(),'official manifest link')
    manifest=json.loads(manifest_raw)['files'];archive=local/'archive-1.17.0.0/extracted'
    def original(path):
        p=archive/path;s1,s2=hashlib.sha1(),hashlib.sha256()
        with p.open('rb') as stream:
            while block:=stream.read(8*1024*1024):s1.update(block);s2.update(block)
        expected=manifest[path]['downloads']['raw'];require(p.stat().st_size==expected['size'] and s1.hexdigest()==expected['sha1'],'official original '+path)
        record=auth['originals']['originalExecutable' if path==EXE else path];require(s2.hexdigest()==record['sha256'],'original SHA256 '+path)
        return {'size':p.stat().st_size,'sha1':s1.hexdigest(),'sha256':s2.hexdigest()}
    exe=original(EXE);require(exe['sha256']==EXE_SHA,'executable')
    stage=local/'phase6.8/native-stage2';recovery=stage/'self-file-experiments/verified-copy-20261024-a'
    receipt=json.loads(pinned(recovery/'continuous-run.json',RECEIPT_SHA));image=pinned(recovery/'mapped-image.bin',IMAGE_SHA)
    require(receipt['binarySha256']==EXE_SHA and receipt['mappedImageSha256']==IMAGE_SHA,'EXE to image provenance')
    idx=json.loads(pinned(local/'phase6.8/pak-indexes.json',PAK_INDEX_SHA));paths={};archive_members={}
    keys={v.casefold()+'.uasset':k for k,v in EXTRA_PACKAGES.items()}
    for pak in idx:
        require(pak['indexSha1Verified'] and pak['mount'].startswith('../../../'),'PAK verified index')
        for row in pak['entries']:
            full=pak['mount'][9:]+row['name'];leaf=Path(full).name.casefold()
            if leaf in keys:
                ident=keys[leaf];require(ident not in paths,'ambiguous asset '+ident);paths[ident]=full.removesuffix('.uasset')
            archive_members[full]=('Dungeons/Content/Paks/'+pak['pak'],row)
    require(set(paths)==set(EXTRA_PACKAGES),'extra Cooked assets complete')
    desired={LOC}|{stem+ext for stem in paths.values() for ext in ('.uasset','.uexp')};require(desired<=archive_members.keys(),'asset companions')
    originals={name:original(name) for name in sorted({archive_members[path][0] for path in desired})}
    reader=local/'phase6.8/uasset-probe/bin/Debug/net10.0/Probe.dll'
    for name,digest in READER_PINS.items():pinned(reader.with_name(name),digest)
    members={};packages={}
    with tempfile.TemporaryDirectory(prefix='damage-independent-') as folder:
        temp=Path(folder)
        for path in sorted(desired):
            pak,row=archive_members[path]
            with (archive/pak).open('rb') as stream:
                stream.seek(row['offset']);_,n,size,method,s1,flags,bs=struct.unpack('<QQQB20sBI',stream.read(50))
                require(n==size==row['size'] and row['headerSize']==50 and (method,flags,bs)==(0,0,0) and s1.hex()==row['sha1'],'stored member '+path)
                data=stream.read(size)
            require(len(data)==size and hashlib.sha1(data).digest()==s1,'member payload '+path)
            members[path]={'pak':pak,'headerOffset':row['offset'],'payloadOffset':row['offset']+50,'size':size,'sha1':s1.hex(),'sha256':sha(data)}
            if path==LOC:identities=read_locres(data)
            else:
                target=temp/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
        ordered=list(paths.values());listing=temp/'requested.json';listing.write_text(json.dumps(ordered))
        subprocess.run([local/'phase6.8/tools/dotnet/dotnet',reader,temp,listing,temp],check=True,timeout=120,env=dict(os.environ,DOTNET_CLI_HOME=str(temp),DOTNET_SKIP_FIRST_TIME_EXPERIENCE='1'),stdout=subprocess.DEVNULL)
        summary=json.loads((temp/'summary.json').read_text());require([r['path'] for r in summary]==ordered and all(r['binaryEquality'] for r in summary),'Cooked binary equality')
        for ident,path in paths.items():
            data=json.loads((temp/(path.replace('/','_')+'.json')).read_text());cdo,=[e for e in data['Exports'] if e['ObjectName'].casefold()==('Default__'+Path(path).name+'_C').casefold()]
            parent=data['Exports'][cdo['ClassIndex']-1]['SuperIndex'];require(parent<0,'native or external Blueprint parent')
            parent_name=data['Imports'][-parent-1]['ObjectName'];fields={r['Name']:r.get('Value') for r in cdo['Data']}
            row={'path':path,'export':cdo['ObjectName'],'nativeOrBlueprintParent':parent_name,'declaredFieldNames':sorted(fields),'binaryEquality':True}
            if ident in EXPECTED_PARENT:
                require(parent_name==EXPECTED_PARENT[ident],'effect CDO parent '+ident)
                if ident=='ranged-armor':
                    require('Multiplier' in fields and bits(fields['Multiplier'])==bits(1.3),'CDO ranged armor override');row['multiplierBits']=word(bits(fields['Multiplier']))
                else:require(not fields,'no individual effect overrides '+ident)
            else:
                if ident in ITEM_NAMES:
                    raw=ITEM_NAMES[ident][0];serialized=[v['Value'] for v in fields['ItemId'] if v['Name']=='SerializedId']
                    require(fields['ItemIdName']==raw and serialized==[raw],'Cooked equipment ItemType identity '+ident);row['rawItemType']=raw
                if ident=='guardian-bow':
                    require(parent_name=='BP_LongbowInstance_C','Guardian inherited weapon class')
                    projectile,=[v for v in fields['AttackDefintion'] if v['Name']=='ProjectileDefinition'];params0={v['Name']:v['Value'] for v in projectile['Value'][0]['Value']}
                    index=params0['Projectile'];require(index<0 and data['Imports'][-index-1]['ObjectName']=='BP_Longbow_Unique1Arrow_C' and params0['NumberOfProjectiles']==1,'Guardian Cooked unique projectile binding');row['projectileBinding']={'projectileClass':data['Imports'][-index-1]['ObjectName'],'projectileCount':1,'declaredAttackFields':[v['Name'] for v in fields['AttackDefintion']]}
                elif ident=='guardian-arrow':require(parent_name=='BP_LongBowArrow_C','Guardian arrow parent')
            packages[ident]=row
    # Re-read independently authenticated ordinary ranged raw source bytes using only the existing source-reader, not its evaluator.
    source_reader=repo/'research/native/ranged-custom-magnitude-adoption/ranged-magnitude-sources.py'
    source=runpy.run_path(str(source_reader));sdk=local/'ranged-final-20261101/crt-sdk'
    image2,params,source_pins=source['authenticate'](SimpleNamespace(local_root=local,index=official/'official-index.json',manifest=official/'official-manifest.json',sdk_root=sdk,write_authentication=False))
    require(sha(image2)==IMAGE_SHA,'ranged reader must agree with recovered image');del image2
    ranged_raw=repo/'research/native/ranged-20261031/raw-evidence.json';records={r['path']:r for r in json.loads(ranged_raw.read_text())};ranged_prefix='Dungeons/Content/Actors/Equipment/RangedWeapons/'
    charge_time={};source_bits={}
    for ident,(instance,projectile,modes) in source['WEAPONS'].items():
        gear=records[ranged_prefix+instance];arrow=records[ranged_prefix+projectile];chain=[arrow]+[records[h['targetPackage']] for h in arrow['inheritance'][0]['hops'] if h.get('targetPackage') in records]
        require(all(not any(l['path']=='SerializedExplosionDamage' for l in row['leaves']) for row in chain),'ordinary arrow does not override explosion stat '+ident)
        times=[l['value'] for l in gear['leaves'] if l['path']=='AttackDefintion.ChargeTimeSecond']
        require(len(times)==int(len(modes)==2),'charge mode source '+ident)
        charge_time[ident]=bits(times[0]) if times else 0
        dmg,factor,charge,_=params[ident]
        source_bits[ident]={'projectileBaseBits':word(dmg),'projectileFactorBits':word(factor),'chargeMultiplierBits':word(charge),'chargeTimeBits':word(charge_time[ident]),'ordinaryModes':list(modes),'projectileCount':1,'condition':'normal projectile, explosion no greater than direct base, no selected projectile-class override','noCookedExplosionOverrideChain':[r['path'] for r in chain]}
    pe_reader=repo/'research/native/ranged-final-20261101/pe_math.py';pinned(pe_reader,PE_READER_SHA);sys.path[:0]=[str(pe_reader.parent),str(stage/'tools')]
    from pe_math import PE
    crt=PE(sdk/'ucrtbase.dll');fwd=PE(sdk/'api-ms-win-crt-math-l1-1-0.dll')
    require(crt.sha256==CRT_SHA and fwd.sha256==FWD_SHA and crt.exports['powf']==0x34630 and fwd.exports['powf']=='ucrtbase.powf','reference SDK export and forwarder')
    require(auth['originals']['referenceUcrt']['sha256']==CRT_SHA and auth['originals']['referenceCrtForwarder']['sha256']==FWD_SHA,'SDK dossier')
    ranged_receipt=repo/'research/native/ranged-custom-magnitude-adoption/ranged-magnitude-source-read.json'
    proof={'schemaVersion':1,'gameVersion':VERSION,'build':BUILD,'platform':'windows-x64','authenticatedBuildPath':auth_path,'authenticatedBuildSha256':AUTH_SHA,'releaseIndexSha256':INDEX_SHA,'manifestSha256':MANIFEST_SHA,'originalExecutable':exe,'mappedImageSha256':IMAGE_SHA,'reconstructionReceiptSha256':RECEIPT_SHA,'pakIndexSha256':PAK_INDEX_SHA,'originalPaks':originals,'members':members,'localizedItemTypeIdentities':identities,'packages':packages,'readerSha256':READER_PINS,'rangedSourceReader':{'path':str(source_reader.relative_to(repo)),'sha256':sha(source_reader.read_bytes()),'rawEvidenceSha256':sha(ranged_raw.read_bytes()),'receiptSha256':sha(ranged_receipt.read_bytes()),'verifiedSourcePins':source_pins,'parameters':source_bits},'referenceUcrt':{'sha256':CRT_SHA,'locator':auth['originals']['referenceUcrt']['locator'],'powfExportRva':'0x34630'},'referenceCrtForwarder':{'sha256':FWD_SHA,'locator':auth['originals']['referenceCrtForwarder']['locator'],'powfForwardedTo':'ucrtbase.powf'},'referenceSdk':{'ucrtbaseSha256':CRT_SHA,'forwarderSha256':FWD_SHA,'readerSha256':PE_READER_SHA,'readerPath':str(pe_reader.relative_to(repo)),'powfExportRva':'0x34630','forwarder':'ucrtbase.powf','dispatch':'reference SDK 10.0.22621.1 SSE2','memcpyExportRva':'0x511f0','gameMemcpyIatRva':'0x3095770'}}
    return image,crt,proof,params,charge_time

class Boundary(Exception):
    def __init__(self,status,reason):self.status=status;self.reason=reason

def unsupported(reason):raise Boundary('unsupported',reason)
def fields(x,keys):
    if x is None:raise Boundary('unknown','required record absent')
    if type(x) is not dict or set(x)-keys:unsupported('not an explicit scoped record')
    if keys-set(x) or any(x[k] is None for k in keys):raise Boundary('unknown','required field absent')
def integer(x,lo,hi):return type(x) is int and lo<=x<=hi
def scalar(x,lo,hi,zero=False):
    return type(x) in (int,float) and math.isfinite(x) and lo<=x<=hi and ((x==0 and zero and math.copysign(1,x)>0) or (x>0 and 0x800000<=bits(x)<0x7f800000 and lo<=f32(x)<=hi))
def boolean(x):return type(x) is bool
def classify(family,x):
    keys={'coefficient':{'kind','level','role'},'hit':{'attack','base','itemPowerMagnitude','increase','records','preModifiers','directCue'},'card':{'weaponId','itemPowerMagnitudeBits'},'inverse':{'weaponId','readings'},'guardian':{'tier','role','charged','base','chargeMultiplier','aux'}}[family]
    fields(x,keys)
    if family=='coefficient':
        if type(x['kind']) is not str or x['kind'] not in IDS or not integer(x['level'],1,IDS[x['kind']]) or not integer(x['role'],3,3):unsupported('coefficient role, identity or level outside scope')
    elif family in ('card','inverse'):
        if type(x['weaponId']) is not str or x['weaponId'] not in WEAPONS:unsupported('non-ordinary or unidentified profile')
        if family=='card':
            w=x['itemPowerMagnitudeBits']
            if type(w) is not str or not re.fullmatch('[0-9a-f]{8}',w) or not 0x3f800000<=int(w,16)<=0x4b800000:unsupported('magnitude word outside closed domain')
        else:
            readings=x['readings']
            if type(readings) is not list or len(readings)!=WEAPONS[x['weaponId']]:unsupported('card arity')
            if any(v is None for v in readings):raise Boundary('unknown','missing reading')
            if not all(integer(v,0,0x7fffffff) for v in readings):unsupported('integer readings outside scope')
    elif family=='guardian':
        if not integer(x['tier'],1,1) or not integer(x['role'],2,3) or not boolean(x['charged']) or not scalar(x['base'],0,1000) or not scalar(x['chargeMultiplier'],0,16) or not scalar(x['aux'],0,1000,True):unsupported('Guardian conditional inputs outside scope')
    else:
        attack=x['attack'];records=x['records'];pre=x['preModifiers']
        if attack not in ('melee','ranged') or not scalar(x['base'],0,1000) or not scalar(x['itemPowerMagnitude'],1,16777216) or not scalar(x['increase'],0,1000,True) or not boolean(x['directCue']):unsupported('hit inputs outside scope')
        if type(records) is not list or type(pre) is not list or len(records)>2 or len(pre)>2:unsupported('record cardinality')
        kinds=[]
        for rec in records:
            fields(rec,{'kind','level','qualified'});k=rec['kind']
            if type(k) is not str or k not in ({'power','ranged-armor'} if attack=='ranged' else {'sharpness'}) or not integer(rec['level'],1,IDS[k]) or not boolean(rec['qualified']) or k in kinds:unsupported('duplicate/unsupported effect record')
            kinds.append(k)
        kinds=[]
        for mod in pre:
            if mod is None or type(mod) is dict and mod.get('kind') is None:raise Boundary('unknown','unknown modifier')
            if type(mod) is not dict:unsupported('modifier record')
            k=mod['kind']
            if k in kinds:unsupported('duplicate modifier')
            if k=='unchanting':
                flags={'gearMatches','targetResolved','targetIsMob','enchanted'};fields(mod,{'kind','tier','role'}|flags)
                if not integer(mod['tier'],1,3) or not integer(mod['role'],2,3) or not all(boolean(mod[key]) for key in flags):unsupported('Unchanting input')
            elif k=='committed' and attack=='melee':
                fields(mod,{'kind','current','maximum'})
                if not scalar(mod['current'],0,2**30,True) or not scalar(mod['maximum'],0,2**30) or mod['current']>mod['maximum'] or f32(mod['current'])>f32(mod['maximum']):unsupported('HP ratio input')
            else:unsupported('unsupported pre-H modifier')
            kinds.append(k)

class Native:
    E=RAM+0x1000; OWNER=RAM+0x2000; MOB=RAM+0x3000; SCRATCH=RAM+0x4000; TLS=RAM+0x5000
    CALC=RAM+0x6000; SPEC=RAM+0x7000; ARR=RAM+0x8000; AGG=RAM+0x10000
    TYPE=RAM+0x19000; GE=RAM+0x1a000; SLOT=RAM+0x1b000; U=RAM+0x20000; GEAR=RAM+0x21000; DESC=RAM+0x22000
    TARGET=RAM+0x23000; ASC=RAM+0x24000; REG=RAM+0x25000; HIT=RAM+0x26000
    C=RAM+0x27000; PROJ=RAM+0x28000; CONFIG=RAM+0x29000; CLASS=RAM+0x2a000; OTHER=RAM+0x2b000; LOCALS=RAM+0x2c000
    KEY=0x420000123
    def __init__(self,image,crt,proof,params,charge_time):
        import unicorn
        from unicorn import x86_const
        require(unicorn.__version__=='2.1.4','Unicorn version');self.engine=unicorn;self.regs=x86_const;self.cpu=unicorn.Uc(unicorn.UC_ARCH_X86,unicorn.UC_MODE_64);self.image=image;self.crt=crt
        for address,data in ((BASE,image),(crt.base,bytes(crt.im))):self.cpu.mem_map(address,(len(data)+4095)&~4095);self.cpu.mem_write(address,data)
        self.cpu.mem_map(RAM,0x40000);self.cpu.mem_map(STACK,0x20000);self.cpu.mem_map(STOP,4096)
        self.put(BASE+0x3095e38,'Q',crt.base+0x34630);self.put(crt.base+0x1007d4,'I',0)
        require(crt.exports.get('memcpy')==0x511f0,'reference SDK memcpy export');self.put(BASE+0x3095770,'Q',crt.base+crt.exports['memcpy'])
        self.set('MXCSR',0x1f80);self.set('GS_BASE',self.TLS);self.context=self.cpu.context_save()
        self.levels={};self.profiles={};self.intervals=Counter();self.counts=Counter();self.sdk_calls=0
        self.cpu.hook_add(unicorn.UC_HOOK_CODE,self.observe_sdk,begin=crt.base+0x34630,end=crt.base+0x34630)
        self.proof=proof;self.params=params;self.charge_time=charge_time
    def observe_sdk(self,*_args):self.sdk_calls+=1
    def reg(self,n):return self.cpu.reg_read(getattr(self.regs,'UC_X86_REG_'+n))
    def set(self,n,v):self.cpu.reg_write(getattr(self.regs,'UC_X86_REG_'+n),v)
    def put(self,addr,fmt,*values):self.cpu.mem_write(addr,struct.pack('<'+fmt,*values))
    def get(self,addr,fmt):return struct.unpack('<'+fmt,self.cpu.mem_read(addr,struct.calcsize('<'+fmt)))[0]
    def low(self,n):return self.reg(n)&0xffffffff
    def init_case(self):
        self.cpu.context_restore(self.context);self.cpu.mem_write(RAM,bytes(0x40000));self.cpu.mem_write(STACK,bytes(0x20000))
        self.put(self.TLS+0x58,'Q',self.TLS+0x100);self.put(self.TLS+0x100,'Q',self.TLS+0x200);self.put(self.TLS+0x220,'I',0x7fffffff)
        require(self.get(BASE+0x4792398,'I')==0,'TLS initialized index')
    def run(self,start,end=None,*,entry=False,keep_stack=False,**regs):
        if not keep_stack:
            sp=SP if entry or end is None else SP-8;self.set('RSP',sp);self.put(sp,'Q',STOP)
        self.set('MXCSR',0x1f80)
        for name,v in regs.items():self.set(name,v)
        stop=STOP if end is None else BASE+end
        try:self.cpu.emu_start(BASE+start,stop,count=30000)
        except Exception as e:raise RuntimeError(f'Native {start:#x} at {self.reg("RIP")-BASE:#x}') from e
        require(self.reg('RIP')==stop,f'Native endpoint {start:#x} {self.reg("RIP")-BASE:#x} vs {stop-BASE:#x}')
        self.intervals[f'{start:x}..{end:x}' if end else f'{start:x}..ret']+=1
        return self.low('XMM0')
    @contextmanager
    def hooks(self,handlers):
        handles=[]
        try:
            for at,fn in handlers.items():
                def callback(_cpu,_address,_size,_data,handler=fn):handler()
                handles.append(self.cpu.hook_add(self.engine.UC_HOOK_CODE,callback,begin=BASE+at,end=BASE+at))
            yield
        finally:
            for h in handles:self.cpu.hook_del(h)
    def keyed(self,spec,entry,key):
        self.put(spec+0x1e0,'Q',entry);self.put(spec+0x1e8,'I',1);self.put(spec+0x218,'I',0);self.put(spec+0x228,'I',1);self.put(entry,'Q',key);self.put(entry+8,'I',0xbf800000);self.put(entry+12,'i',-1)
    def coefficient(self,kind,level,role=3,mob=False):
        self.init_case();e=self.E;owner=self.OWNER;s=self.SCRATCH;start=self.sdk_calls
        if kind=='ranged-armor':
            self.run(0x9210df,0x92110c,RBX=e);require(self.get(e+0x120,'B')==11,'armor property ID');default=self.get(e+0x128,'I')
            raw=int(self.proof['packages'][kind]['multiplierBits'],16);self.put(e+0x128,'I',raw);self.put(BASE+0x449aa80,'Q',self.KEY+11)
            self.keyed(SP-8+0x90,s+0x300,self.KEY+11);self.run(0x937981,0x93799d,RSI=e);m=self.get(s+0x308,'I')
            trace={'id':11,'nativeDefaultBits':word(default),'cdoOverrideBits':word(raw),'writer':'937981','writtenBits':word(m)}
        else:
            ranged=kind=='power';ident=51 if ranged else 1
            self.put(BASE+0x450e450,'Q',self.MOB+0x300);self.put(BASE+0x450fca8,'Q',self.MOB+0x400);self.put(BASE+0x450c2e0,'Q',self.MOB)
            self.put(owner+0x10,'Q',owner+0x100);self.put(owner+0x130,'Q',owner+0x200);self.put(owner+0x200,'Q',(self.MOB if mob else owner+0x100)+0x30)
            self.put(e+0xe8,'Q',owner);self.put(owner+0x118,'B',role)
            self.run(*( (0xa92d2f,0xa92dd2) if ranged else (0xa9712f,0xa971c8)),RBX=e)
            require(self.get(e+0x1dc,'B')==ident,'enchantment identity');vt=self.get(e,'Q');entry=0xabf8a0 if ranged else 0xac09b0
            require(self.get(vt+0x4f0,'Q')==BASE+entry,'registered virtual activation');functor=self.get(e+0x148,'Q');require(self.get(self.get(functor,'Q')+0x10,'Q')==BASE+0xacffb0,'registered tier functor')
            self.run(0xa74c20,RCX=e,EDX=level);require(self.get(e+0x1d8,'I')==level,'actual level writer')
            role_stop=(0xabf8e7 if ranged else 0xac09f7) if role==3 else (0xabfaa6 if ranged else 0xac0ba0)
            self.run(entry,role_stop,entry=True,RCX=e)
            if role!=3:
                return None,{'identity':ident,'level':level,'role':role,'roleExitRva':f'{role_stop:x}','sdkPowfCalls':self.sdk_calls-start,'noSpecWriteObserved':True}
            key=self.KEY+ident;self.put(BASE+(0x44acc38 if ranged else 0x44acca0),'Q',key);self.keyed(SP-8+0x90,s+0x300,key)
            self.run(*((0xabf9f5,0xabfa47) if ranged else (0xac0b05,0xac0b41)),RDI=e)
            m=self.get(s+0x308,'I');got=self.run(0x3b5140,RCX=SP-8+0x90,RDX=key,R8D=0,XMM3=bits(-1));require(m==got,'actual keyed spec read')
            trace={'id':ident,'resolvedLevel':level,'normalRole':role,'roleExitRva':f'{role_stop:x}','functorRva':'acffb0','specWrittenBits':word(m),'specReadBits':word(got),'sdkPowfCalls':self.sdk_calls-start,'mobControl':mob}
            require(trace['sdkPowfCalls']==int(not (mob and ranged)),'reference powf route or mob branch')
        if role==3 and not mob:self.levels[(kind,level)]=m
        return {'multiplierBits':word(m)},trace
    def initialize_capture(self,attack):
        ranged=attack=='ranged';calc=self.CALC;spec=self.SPEC
        names=(0x4485718,0x44856c8,0x44857e0,0x4484bf0) if ranged else (0x44851b8,0x4485168,0x44852d0,0x4484bc8)
        props=[self.TYPE+16*i for i in range(8)]
        for i,global_id in enumerate(names,4):self.put(BASE+global_id+0x10,'Q',props[i])
        self.run(*((0x7a35f0,0x7a37dd) if ranged else (0x7a2000,0x7a21ed)),R12=calc,RBP=self.LOCALS)
        require(self.get(self.get(calc,'Q')+0x240,'Q')==BASE+0x7b0370,'registered magnitude calculation')
        self.put(BASE+0x4484498,'Q',self.KEY);self.keyed(spec,spec+0x500,self.KEY)
        counts=[0,0]
        for i,tags in enumerate((1,256,256,256,256,256,0 if ranged else 256,1)):
            addr=calc+0x40+40*i
            if i<4:self.put(addr+0x10,'Q',props[i]);self.put(addr+0x20,'H',tags)
            require(self.get(addr+0x10,'Q')==props[i] and self.get(addr+0x20,'H')==tags,'captured property and flags')
            side=tags&1;row=self.ARR+side*0x400+counts[side]*0x38;counts[side]+=1
            self.cpu.mem_write(row,bytes(self.cpu.mem_read(addr,40)));agg=self.AGG+0x1000*i
            self.put(row+0x28,'Q',agg);self.put(agg+0x4c,'I',0 if i==6 else bits(1))
        for side,count in enumerate(counts):self.put(spec+0x20+0x10*side,'Q',self.ARR+side*0x400);self.put(spec+0x28+0x10*side,'I',count)
    def build_channel(self,index,rows):
        agg=self.AGG+index*0x1000;self.cpu.mem_write(agg+0x50,bytes(0xf00));self.put(agg+0x50,'Q',agg+0x100);self.put(agg+0x60,'I',1);self.put(agg+0x78,'I',1)
        values=[]
        for j,(m,qualified) in enumerate(rows):
            start=agg+0x400;row=start+0x28*j;self.put(agg+0x118,'Q',start);self.put(agg+0x120,'I',j+1)
            out=self.run(0x3d2510,EDX=1,R8D=1,XMM0=m);self.put(row+0x10,'I',out);self.put(row+0x18,'i',-1);self.put(row+0x20,'B',int(not qualified));values.append(word(out))
        return values
    def verify_ge(self,attack):
        # The GE constructor installs the actual attribute, operation, magnitude mode, and key. Synthetic allocator capacity, no active effects instantiated.
        groups=[('power',0xa92ec2,0xa93049,0x44acc38),('ranged-armor',0x9211b2,0x921339,0x449aa80)] if attack=='ranged' else [('sharpness',0xa972c2,0xa97449,0x44acca0)]
        # Sharpness end is checked separately below after disassembly; its constructor layout is analogous.
        results={}
        for kind,start,end,key in groups:
            self.cpu.mem_write(self.GE,bytes(0x1000));self.cpu.mem_write(self.SLOT,bytes(0x1000));self.put(BASE+key,'Q',self.KEY+key)
            self.put(self.GE+0x1f0,'Q',self.SLOT);self.put(self.GE+0x1fc,'I',1)
            self.cpu.mem_write(SP-8,bytes(0x600));self.run(start,end,RSI=self.GE,RBP=SP-8+0xf8)
            require(self.get(self.GE+0x1f8,'I')==1 and self.get(self.SLOT+0x10,'Q')==self.get(self.CALC+0xf0,'Q') and self.get(self.SLOT+0x20,'B')==1 and self.get(self.SLOT+0x48,'B')==3 and self.get(self.SLOT+0x1c0,'Q')==self.get(BASE+key,'Q'),'native GE channel and magnitude')
            results[kind]={'op':1,'magnitudeKind':3,'keyRva':f'{key:x}','channelCaptureOffset':'e0'}
        return results
    def unchanting(self,attack,mod):
        ranged=attack=='ranged';u=self.U;owner=self.OWNER;gear=self.GEAR;target=self.TARGET;desc=self.DESC;reg=self.REG;asc=self.ASC;s=self.SPEC;hit=self.HIT
        self.run(0xa9c5f5,0xa9c661,RBX=u);self.run(0xa74c20,RCX=u,EDX=mod['tier']);require(self.get(u+0x1dc,'B')==68,'Unchanting ID')
        entry=0xaba500 if ranged else 0xab9fc0
        require(self.get(self.get(u,'Q')+(0x438 if ranged else 0x3d0),'Q')==BASE+entry,'Unchanting callback virtual')
        require(self.get(self.get(self.get(u+0x148,'Q'),'Q')+0x10,'Q')==BASE+0xad0600,'Unchanting tier dispatch')
        require(bytes(self.cpu.mem_read(BASE+0x323fc98,23))==b'StatusEffect.Enchanted\0','Native named status identity')
        self.put(u+0xe8,'Q',owner);self.put(u+0x108,'Q',gear);self.put(owner+0x118,'B',mod['role'])
        gear_type=gear+0x600
        for addr,klass in ((0x44ffd98,gear_type),(0x450c2e0,self.MOB)):
            self.put(BASE+addr,'Q',klass);self.put(klass+0x30,'Q',klass+0x100);self.put(klass+0x100,'Q',klass+0x30)
        self.put(gear+0x10,'Q',gear_type);self.put(gear+0x4d0,'Q',0x43a9);self.put(gear+0x4d8,'B',1)
        cat=BASE+0x41db770;self.put(cat,'Q',desc+0x500);self.put(cat+8,'i',1);self.put(cat+0x34,'i',0);self.put(cat+0x38,'i',0);self.put(cat+0x40,'Q',0);self.put(cat+0x48,'i',1)
        self.put(desc+0x500,'Q',0x43a9);self.put(desc+0x508,'Q',desc);self.put(desc+0x510,'i',-1)
        self.put(desc+0x19c,'B',14+int(ranged!= (not mod['gearMatches'])));self.put(target+0x10,'Q',self.MOB if mod['targetIsMob'] else gear_type)
        self.put(BASE+0x4653588,'Q',reg+0x100);self.put(BASE+0x465359c,'i',32);self.put(reg+0x100,'Q',reg+0x260);self.put(reg+0x260+3*24,'Q',target);self.put(reg+0x270+3*24,'i',173)
        self.put(asc+0x448,'Q',asc+0x600);self.put(asc+0x610,'i',3);self.put(asc+0x614,'i',173 if mod['targetResolved'] else 174)
        self.put(SP+0x30,'Q',target if mod['targetResolved'] else 0)
        eligible=mod['role']==3 and mod['gearMatches'] and mod['targetResolved'] and mod['targetIsMob']
        predicate=0xaba562 if ranged else 0xaba03f;terminal=(0xaba5a3 if (mod['role']!=3 or not mod['gearMatches']) else 0xaba59e) if ranged else 0xaba0a2
        before=self.get(s+0x508,'I');self.put(hit,'I',before^0x80000000)
        self.run(entry,predicate if eligible else terminal,entry=True,RCX=u,RDX=hit,R8=s,R9=asc)
        after_predicate=False
        if eligible:
            require(self.reg('RCX')==target,'resolved Mob target at status predicate')
            # The game's status system lookup and notification are explicitly provided facts at these call boundaries. No mutations assumed across notification.
            self.run(0xaba567 if ranged else 0xaba044,(0xaba570 if ranged else 0xaba04d) if mod['enchanted'] else terminal,keep_stack=True,AL=int(mod['enchanted']))
            if mod['enchanted']:
                self.run(0xaba575 if ranged else 0xaba052,terminal,keep_stack=True);after_predicate=True
        if ranged:
            require(self.get(s+0x508,'I')==before,'ranged modifier writes the hit argument, not spec yet')
            self.run(0x82f7cd,0x82f7e7,RAX=hit,RSI=s)
        after=self.get(s+0x508,'I');require(after_predicate or after==before,'guarded no-op')
        return {'kind':'unchanting','tier':mod['tier'],'entryRva':f'{entry:x}','guardExitRva':f'{(predicate if eligible else terminal):x}','statusPredicateSupplied':mod['enchanted'] if eligible else None,'applied':after_predicate,'beforeBits':word(before),'afterBits':word(after)}
    def committed(self,mod):
        s=self.SPEC;c=self.C;tmp=self.LOCALS;before=self.get(s+0x508,'I')
        self.run(0xa49525,0xa495a7,RBX=c);self.run(0xa74c20,RCX=c,EDX=1)
        self.run(0xa5c0af,0xa5c0b3,XMM6=bits(mod['current']),XMM0=bits(mod['maximum']));ratio=self.low('XMM6')
        self.run(0xa5c0e0,0xa5c133,RDI=c,RBP=tmp,XMM6=ratio);q=self.get(tmp,'I');self.put(SP-8+0x50,'I',q)
        self.run(0xa6a831,0xa6a85e,RBP=s);after=self.get(s+0x508,'I')
        return {'kind':'committed','tier':1,'currentBits':word(bits(mod['current'])),'maximumBits':word(bits(mod['maximum'])),'ratioBits':word(ratio),'coefficientBits':word(q),'beforeBits':word(before),'afterBits':word(after)}
    def hit_result(self,x):
        self.init_case();self.initialize_capture(x['attack']);s=self.SPEC;self.put(s+0x508,'I',bits(x['base'])^0x80000000)
        pre=[self.unchanting(x['attack'],mod) if mod['kind']=='unchanting' else self.committed(mod) for mod in x['preModifiers']]
        before=self.get(s+0x508,'I');self.put(self.AGG+6*0x1000+0x4c,'I',bits(x['increase']))
        rows=[(self.levels[(rec['kind'],rec['level'])],rec['qualified']) for rec in x['records']];channel=self.build_channel(4,rows);stacked=self.build_channel(5,[(bits(x['itemPowerMagnitude']),True)])
        reads=[];observed={};handlers={}
        for at in (0x7af7c3,0x7aef90,0x7af053,0x7af538,0x7cf3ac,0x7b0408,0x7b0427,0x7b0446):
            def success(addr=at):reads.append([f'{addr:x}',self.reg('AL')])
            handlers[at]=success
        def magnitudes():
            reads.append(['7b0446',self.reg('AL')]);rbp=self.reg('RBP');observed.update(channelBits=word(self.get(rbp+0x77,'I')),powerChannelBits=word(self.get(rbp+0x67,'I')),targetBits=word(self.get(rbp+0x7f,'I')))
        handlers[0x7b0446]=magnitudes
        with self.hooks(handlers):native=self.run(0x7b0370,RCX=self.CALC,RDX=s)
        require(len(reads)==8 and all(row[1]==1 for row in reads),'all eight actual native capture reads')
        require(observed['targetBits']=='3f800000' and native&0x80000000,'explicit target multiplier and signed custom')
        trace={'baseBits':word(bits(x['base'])),'increaseBits':word(bits(x['increase'])),'powerMagnitudeBits':word(bits(x['itemPowerMagnitude'])),'recordMagnitudeBits':[word(m) for m,_ in rows],'stackedRecordBits':channel,'qualifiedRecords':[q for _,q in rows],'stackedPowerBits':stacked[0],'preModifiers':pre,'captureReads':reads,**observed,'signedCustomBits':word(native)}
        value={'preHitBits':word(before),'channelBits':observed['channelBits'],'signedCustomBits':word(native)}
        if x['directCue']:
            widget=self.OTHER;self.put(widget+0x268,'i',-1);self.run(0x783aa0,0x783ae1,entry=True,RCX=widget,XMM1=native&0x7fffffff);hud=self.get(widget+0x268,'i');trace['nativeHudI32']=hud
            if hud<0:return 'unsupported',None,trace,'conditional HUD not int32 representable'
            value['hudInteger']=hud
        return 'known',value,trace,None
    def profile(self,id,explosion=0):
        self.init_case();dmg,factor,charge,modes=self.params[id];c=self.CONFIG;r=self.SCRATCH;cls=self.CLASS;p=self.PROJ
        self.put(BASE+0x4501868,'Q',cls);self.put(cls+0x30,'Q',cls+0x100);self.put(cls+0x38,'i',0);self.put(cls+0x100,'Q',cls+0x30);self.put(cls+0xf8,'Q',p)
        self.put(c+0x18,'Q',r);self.put(c+0x20,'I',1);self.put(r,'Q',cls);self.put(r+8,'I',1)
        self.put(c+0x40,'I',self.charge_time[id]);self.put(c+0x48,'I',charge);self.put(c+0x54,'I',factor);self.put(p+0x3fc,'I',dmg);self.put(p+0xca8,'I',bits(explosion))
        actual=[self.run(0xa20e30,RCX=c,RDX=0,R8D=stat) for stat in (13,14,16)];require(actual[2]==bits(1),'actual single projectile stat16')
        combat=[]
        for mode in modes:
            charged=mode=='charged';self.put(c+0x3f8,'I',charge);self.put(c+0x404,'I',factor);self.put(p+0xc28,'I',bits(1));self.put(p+0x3fc,'I',dmg)
            self.run(0xa19894,0xa198b8,RSI=p,R14=c,R13=int(charged),XMM7=bits(1));self.run(0x83b7a8,0x83b7c0,RSI=p);combat.append(self.low('XMM4'))
        if len(modes)==1:require(actual[0]==actual[1],'equal min/max of single projectile mode')
        if explosion==0:self.profiles[id]=actual[:len(modes)]
        return {'sourceStat13Bits':word(actual[0]),'sourceStat14Bits':word(actual[1]),'projectileCountBits':word(actual[2]),'combatBaselineBits':list(map(word,combat)),'explicitExplosionBits':word(bits(explosion)),'selectedOverrideAbsent':True,'statRoute':'a20e30','modes':list(modes)}
    def format_reading(self,stat,m,index):
        if index==0:self.run(0xb81c81,0xb81c89,XMM6=m,XMM8=stat)
        else:self.run(0xb81cd1,0xb81cd8,XMM6=m,XMM7=stat)
        raw=self.low('XMM1');self.run(0xc868f0,0xc8696d,entry=True,RCX=self.LOCALS,XMM1=raw);reading=self.reg('R8D');require(0<=reading<0x80000000,'card Native displayed positive i32')
        return reading,word(raw)
    def card(self,x):
        ident=x['weaponId'];m=int(x['itemPowerMagnitudeBits'],16);source=self.profiles[ident];pairs=[self.format_reading(stat,m,i) for i,stat in enumerate(source)]
        return {'readings':[v for v,_ in pairs]},{'sourceStatBits':list(map(word,source)),'magnitudeBits':word(m),'scaledRawBits':[b for _,b in pairs],'formatterReads':[v for v,_ in pairs]}
    def inverse(self,x):
        minimum=0x3f800000;past=0x4b800001;stats=self.profiles[x['weaponId']];wanted=x['readings'];queries=0
        def actual(stat,m,i):
            nonlocal queries
            queries+=1;return self.format_reading(stat,m,i)[0]
        def first(stat,wanted,i):
            low,high=minimum,past
            while low<high:
                mid=low+(high-low)//2
                if actual(stat,mid,i)<wanted:low=mid+1
                else:high=mid
            return low
        intervals=[];boundary=[]
        for i,(stat,reading) in enumerate(zip(stats,wanted,strict=True)):
            lo=first(stat,reading,i);hi=first(stat,reading+1,i);intervals.append((lo,hi));neighbors=[]
            for m in sorted({lo-1,lo,hi-1,hi}):
                if minimum<=m<past:
                    v=actual(stat,m,i);require((v==reading)==(lo<=m<hi),'Native inverse single-stat adjacent endpoints');neighbors.append([word(m),v])
            boundary.append(neighbors)
        lo=max(v[0] for v in intervals);hi=min(v[1] for v in intervals);edges=[]
        for m in sorted({lo-1,lo,hi-1,hi}):
            if minimum<=m<past:
                pair=[actual(stat,m,i) for i,stat in enumerate(stats)];require((pair==wanted)==(lo<=m<hi),'Native intersection boundaries');edges.append([word(m),pair])
        trace={'statBits':list(map(word,stats)),'perStatBoundsHalfOpen':[[word(a),word(b)] for a,b in intervals],'perStatNeighbors':boundary,'intersectionEndpointReads':edges,'nativeQueries':queries,'domainInclusive':['3f800000','4b800000']}
        if lo>=hi:return {'state':'empty'},trace
        return {'state':'bounded','minBits':word(lo),'maxBits':word(hi-1),'count':hi-lo},trace
    def read_native_name(self,xref,register='RDX'):
        self.run(xref,xref+7);address=self.reg(register);raw=bytearray()
        for offset in range(0,200,2):
            pair=bytes(self.cpu.mem_read(address+offset,2))
            if pair==b'\0\0':return raw.decode('utf-16-le')
            raw+=pair
        raise RuntimeError('unterminated catalog name')
    def reserve_array(self):
        arr=self.reg('RCX');require(self.get(arr,'Q')==0,'allocator requested only empty array')
        pointer=self.allocated_next;self.allocated_next+=0x100;self.put(arr,'Q',pointer);self.put(arr+0xc,'I',8)
        rsp=self.reg('RSP');self.set('RIP',self.get(rsp,'Q'));self.set('RSP',rsp+8)
    def armor_catalog(self,parent_id,child_id,parent_xref,parent_literal,child_xref,child_parent_load,registry,own_rva=None):
        self.init_case();self.allocated_next=RAM+0x35000
        parent=self.OTHER;builder=self.CONFIG;child=self.C;own_rows=self.LOCALS+0x100;parent_rows=self.LOCALS+0x200
        parent_name=self.read_native_name(parent_xref);require(parent_name==ITEM_NAMES[parent_id][0],'named parent catalog')
        self.run(parent_literal,parent_literal+7);slot_offset=0x34;raw_ids=list(self.get(SP-8+slot_offset,'H').to_bytes(2,'little'));require(11 in raw_ids,'native parent literal ID11')
        byte_list=self.LOCALS;self.put(byte_list,'Q',byte_list+0x20);self.put(byte_list+8,'I',len(raw_ids));self.put(byte_list+0xc,'I',len(raw_ids));self.cpu.mem_write(byte_list+0x20,bytes(raw_ids))
        self.put(builder+0x1a0,'Q',parent_rows);self.put(builder+0x1ac,'I',8)
        with self.hooks({0x351f30:self.reserve_array,0x38cdf0:self.reserve_array}):
            self.run(0xb648a0,0xb649c7,entry=True,RCX=byte_list,RDX=builder)
        count=self.get(builder+0x1a8,'I');records=[self.get(parent_rows+2*i,'H') for i in range(count)];require(count==len(raw_ids) and records==raw_ids,'actual standard native parent records')
        self.put(parent+0x1a8,'Q',parent_rows);self.put(parent+0x1b0,'I',count)
        child_name=self.read_native_name(child_xref);require(child_name==ITEM_NAMES[child_id][0],'named child catalog')
        require(self.proof['packages'][child_id]['nativeOrBlueprintParent']=='BP_'+parent_name+'Instance_C','Cooked parent agrees with named Native catalog')
        self.put(child+0x1a0,'Q',own_rows);self.put(child+0x1ac,'I',8);own=[]
        if own_rva is not None:
            self.run(own_rva,0x149e8c,RBP=self.SCRATCH+0x500);own=[self.get(SP-8+0x34,'H')];require(own==[0x020d],'Archer own aura native record')
            self.put(self.LOCALS+0x40,'Q',self.LOCALS+0x50);self.put(self.LOCALS+0x48,'I',1);self.put(self.LOCALS+0x50,'H',own[0]);self.run(0xb64480,RCX=child,RDX=self.LOCALS+0x40)
        self.put(BASE+registry,'Q',parent);self.run(child_parent_load,child_parent_load+7);require(self.reg('RCX')==parent,'actual child parent pointer load')
        with self.hooks({0x351f30:self.reserve_array,0x38cdf0:self.reserve_array}):self.run(0xb64ad0,0xb649c7,RSI=parent,RBX=child)
        child_count=self.get(child+0x1a8,'I');child_records=[self.get(own_rows+2*i,'H') for i in range(child_count)];require(child_records==own+records and sum((v&255)==11 for v in child_records)==1,'one inherited standard ranged damage boost')
        return {parent_id:{'rawItemType':parent_name,'nativeLiteralRva':f'{parent_literal:x}','propertyRecords':records,'standardRangedBoostId11Count':1},child_id:{'rawItemType':child_name,'nativeParentPointerRva':f'{child_parent_load:x}','parentRawItemType':parent_name,'ownPropertyRecords':own,'inheritedPropertyRecords':records,'propertyRecords':child_records,'standardRangedBoostId11Count':1,'nativeInheritancePath':['b64ad0','b65f70','b648a0','b64480']}}
    def guardian_catalog_transfer(self):
        self.init_case();self.allocated_next=RAM+0x35000;record_src=self.SCRATCH;name=self.read_native_name(0x164dd8)
        require(name==ITEM_NAMES['guardian-bow'][0],'named Guardian Native catalog')
        self.run(0x164d60,0x164d95,RBP=self.LOCALS);record=bytes(self.cpu.mem_read(SP-8+0x70,20));self.cpu.mem_write(record_src+0x20,record)
        self.put(record_src,'Q',record_src+0x20);self.put(record_src+8,'I',1);self.put(record_src+0xc,'I',1)
        builder=self.CONFIG;copied=self.OTHER;catalog=self.C
        with self.hooks({0x6e7a50:self.reserve_array}):
            self.run(0xb67390,0xb67400,entry=True,RCX=builder,RDX=record_src)
            self.run(0xb1bc40,0xb1bc89,RDI=copied,RBX=builder,R15=0)
            self.run(0xb64dea,0xb64e25,RBP=self.LOCALS,RBX=copied,RDI=0)
            self.put(self.LOCALS-0x58,'Q',self.LOCALS-0x50)
            self.run(0xb1b6a2,0xb1b6ea,RBP=self.LOCALS,RBX=catalog,RCX=0)
        lists=[builder+0x70,copied+0x70,self.LOCALS-0x50,catalog+0x1b8]
        results=[bytes(self.cpu.mem_read(self.get(addr,'Q'),20)) for addr in lists]
        require(all(self.get(addr+8,'I')==1 for addr in lists) and all(r==record for r in results),'Native fixed record transfer unity')
        return {'rawItemType':name,'nameReferenceRva':'164dd8','recordPath':['164d60','b67390','b1bc40','b64dea','b1b6a2'],'fixedRecordCopies':[r.hex() for r in results],'nativePropertyId':66,'fixedTier':1,'rarity':2}
    def guardian_fixed(self):
        self.init_case();self.run(0x164d60,0x164d95,RBP=self.LOCALS)
        row=SP-8+0x70;ident=self.get(row,'B');level=self.get(row+4,'i');rarity=self.get(row+16,'B')
        require((ident,level,rarity)==(66,1,2),'Guardian fixed ID, level and rarity')
        return {'enchantmentId':ident,'fixedTier':level,'rarity':rarity,'nativeRecordBytes':bytes(self.cpu.mem_read(row,20)).hex(),'entryRva':'164d60','endpointRva':'164d95'}
    def guardian(self,x,tier2_control=False):
        fixed=self.guardian_fixed();self.init_case();e=self.E;owner=self.OWNER;p=self.PROJ;c=self.CONFIG
        self.run(0xa4d03e,0xa4d106,RBX=e);self.run(0xa99785,0xa99847,RBX=e);require(self.get(e+0x1dc,'B')==66 and self.get(self.get(e,'Q')+0x418,'Q')==BASE+0xab8fd0,'Supercharge identity and callback')
        self.run(0xa74c20,RCX=e,EDX=x['tier']);self.put(e+0xe8,'Q',owner);self.put(owner+0x118,'B',x['role']);self.put(p+0x348,'I',bits(x['aux']));self.put(p+0xc28,'I',bits(1));self.put(p+0x3fc,'I',bits(x['base']));self.put(c+0x3f8,'I',bits(x['chargeMultiplier']));self.put(c+0x404,'I',bits(1))
        self.run(0xa19828,0xa1982f,RSI=p,R13=int(x['charged']));self.run(0xa19894,0xa198b8,RSI=p,R14=c,R13=int(x['charged']),XMM7=bits(1));before=self.get(p+0xc24,'I');enabled=x['charged'] and x['role']==3
        self.run(0xab8fd0,0xab8ffc if enabled else 0xab9063,entry=True,RCX=e,R9=p);coefficients=[]
        if enabled:
            def capture():coefficients.append(self.low('XMM0'))
            with self.hooks({0xab9022:capture,0xab9053:capture}):self.run(0xab9001,0xab9063,keep_stack=True)
            require(len(coefficients)==2 and coefficients[0]==coefficients[1],'two actual Supercharge callback multipliers')
        q=coefficients[0] if enabled else bits(1);updated=self.get(p+0xc24,'I');aux=self.get(p+0x348,'I')
        if not enabled:require(updated==before and aux==bits(x['aux']),'no-op guard')
        self.run(0x83b7a8,0x83b7c0,RSI=p);base=self.low('XMM4')
        trace={**fixed,'callbackTier':x['tier'],'callbackEnabled':enabled,'projectileChargeBitsBefore':word(before),'projectileChargeBitsAfter':word(updated),'auxBeforeBits':word(bits(x['aux'])),'bothMultiplierReadBits':list(map(word,coefficients)),'explicitBaseBits':word(bits(x['base'])),'chargedFlagByte':self.get(p+0x3b4,'B')}
        return {'fixedTier':fixed['fixedTier'],'rarity':fixed['rarity'],'multiplierBits':word(q),'chargedBaseBits':word(base),'auxBits':word(aux)},trace


def execute(options):
    started=stamp();holdout_raw=pinned(options.holdout,HOLDOUT_SHA);holdout=json.loads(holdout_raw);require(started>holdout['frozenAt'],'holdout precedes replay')
    frozen_data=subprocess.check_output(['git','-C',str(options.repo),'show',FROZEN_COMMIT+':research/native/damage-composition-adoption/holdout.json']);require(frozen_data==holdout_raw,'frozen commit bytes')
    image,crt,proof,params,charge_time=authenticate(options.local_root,options.repo);options.output.mkdir(parents=True,exist_ok=True)
    vm=Native(image,crt,proof,params,charge_time);out={key:[] for key in holdout['cases']};controls={}
    for family,rows in holdout['cases'].items():
        print('family',family,len(rows),file=sys.stderr,flush=True)
        if family=='hit':
            controls['GERegistration']={}
            for attack in ('melee','ranged'):
                vm.init_case();vm.initialize_capture(attack);controls['GERegistration'][attack]=vm.verify_ge(attack)
        if family=='card':
            controls['profiles']={id:vm.profile(id) for id in WEAPONS}
            controls['alternateExplosionControl']=vm.profile('power-bow',67.25)
        for row in rows:
            id=row['id'];x=row['input'];print(id,file=sys.stderr,flush=True)
            try:
                classify(family,x)
                if family=='coefficient':value,trace=vm.coefficient(x['kind'],x['level'],x['role'])
                elif family=='hit':
                    stat,value,trace,reason=vm.hit_result(x)
                    if stat!='known':out[family].append({'id':id,'status':stat,'reason':reason,'trace':trace});continue
                elif family=='card':value,trace=vm.card(x)
                elif family=='inverse':value,trace=vm.inverse(x)
                elif family=='guardian':value,trace=vm.guardian(x)
                else:raise RuntimeError('unexpected family')
                out[family].append({'id':id,'status':'known','value':value,'trace':trace})
            except Boundary as b:out[family].append({'id':id,'status':b.status,'reason':b.reason})
    controls['standardRangedArmorCatalog']={**vm.armor_catalog('hunter-s-armor','archer-s-armor',0x149c6a,0x149c84,0x149efb,0x149fc5,0x44ae548,0x149e76),**vm.armor_catalog('phantom-armor','frost-bite',0x168fc6,0x168fe0,0x169251,0x169354,0x44ae5f0)}
    controls['guardianCatalogTransfer']=vm.guardian_catalog_transfer()
    controls['powerRole2']=vm.coefficient('power',2,2)[1];controls['sharpnessRole2']=vm.coefficient('sharpness',5,2)[1];controls['powerMob']=dict(zip(('value','trace'),vm.coefficient('power',2,3,True)))
    controls['superchargeTier2DistinctFromGuardian']=dict(zip(('value','trace'),vm.guardian(dict(tier=2,role=3,charged=True,base=71.284,chargeMultiplier=3.17,aux=18.25))))
    controls['executedIntervals']=dict(sorted(vm.intervals.items()));controls['referenceSdkPowfEntries']=vm.sdk_calls
    proof_bytes=json_bytes(proof);(options.output/'source-proof.json').write_bytes(proof_bytes)
    result={'schemaVersion':1,'holdoutSha256':HOLDOUT_SHA,'sourceProofSha256':sha(proof_bytes),'cases':out,'nativeControls':controls,'summary':{family:dict(Counter(row['status'] for row in rows)) for family,rows in out.items()}}
    result_bytes=json_bytes(result);(options.output/'oracle-result.json').write_bytes(result_bytes)
    verification={'schemaVersion':1,'nativeExecutor':'Codex /root/enchant_product_implementer (Damage Native verifier)','frozenCommit':FROZEN_COMMIT,'holdoutFrozenAt':holdout['frozenAt'],'startedAt':started,'verifiedAt':stamp(),'holdoutSha256':HOLDOUT_SHA,'oracleSha256':sha(Path(__file__).read_bytes()),'oracleResultSha256':sha(result_bytes),'sourceProofSha256':sha(proof_bytes)}
    (options.output/'run-metadata.json').write_bytes(json_bytes(verification));print(json.dumps(result['summary'],indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for option in ('local-root','repo','holdout','output'):p.add_argument('--'+option,type=Path,required=True)
    execute(p.parse_args())
