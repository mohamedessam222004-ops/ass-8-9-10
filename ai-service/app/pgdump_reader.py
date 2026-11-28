import struct, zlib
class R:
    def __init__(s,path): s.f=open(path,'rb')
    def byte(s): return s.f.read(1)[0]
    def int(s):
        sign=s.byte(); v=int.from_bytes(s.f.read(s.isz),'little',signed=False)
        return -v if sign else v
    def str(s):
        n=s.int()
        return None if n<0 else s.f.read(n).decode('utf8','replace')
def read_toc(path):
    r=R(path); assert r.f.read(5)==b'PGDMP'
    r.maj,r.min,r.rev=r.byte(),r.byte(),r.byte(); r.isz=r.byte(); r.osz=r.byte(); fmt=r.byte()
    comp = r.byte() if (r.maj,r.min)>=(1,15) else r.int()
    for _ in range(7): r.int()
    r.str(); r.str(); r.str()
    n=r.int(); toc=[]
    for _ in range(n):
        e={}
        e['id']=r.int(); r.int(); r.str(); r.str()
        e['tag']=r.str(); e['desc']=r.str(); r.int(); e['defn']=r.str(); r.str(); e['copy']=r.str()
        e['ns']=r.str(); r.str(); r.str(); r.int(); r.str(); r.str()
        while r.str() is not None: pass
        flag=r.byte(); off=int.from_bytes(r.f.read(r.osz),'little')
        e['flag']=flag; e['off']=off; toc.append(e)
    return r,comp,toc
def table_rows(path,table,schema='public'):
    r,comp,toc=read_toc(path)
    for e in toc:
        if e['desc']=='TABLE DATA' and e['tag']==table and e['ns']==schema:
            r.f.seek(e['off']); assert r.byte()==1; r.int()
            chunks=[]
            while True:
                n=r.int()
                if n==0: break
                chunks.append(r.f.read(n))
            raw=b''.join(chunks)
            if comp!=0:
                raw=zlib.decompressobj().decompress(raw)
            cols=e['copy'][e['copy'].index('(')+1:e['copy'].index(')')].replace('"','').split(', ')
            rows=[]
            for line in raw.decode('utf8').split('\n'):
                if line=='' or line=='\\.': continue
                rows.append(dict(zip(cols,[None if x=='\\N' else x for x in line.split('\t')])))
            return rows
    raise KeyError(table)
if __name__=='__main__':
    import sys
    r,comp,toc=read_toc(sys.argv[1]); print('ver',r.maj,r.min,'comp',comp,'entries',len(toc))
    for e in toc:
        if e['desc']=='TABLE DATA': print(e['tag'],e['off'])

