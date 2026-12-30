# Overture Maps에서 서울 도심의 건물, 길, 물, 땅 자료만 골라 지금 폴더에 parquet으로 받는다
import sys,io,requests,re,pyarrow as pa,pyarrow.parquet as pq,threading
from concurrent.futures import ThreadPoolExecutor
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'; R='release/2026-12-16.0/'
W,E,Se,N=126.966,127.014,37.543,37.583
loc=threading.local()
def ses():
    if not hasattr(loc,'s'): loc.s=requests.Session()
    return loc.s
class F(io.RawIOBase):
    def __init__(s,k,n): s.k,s.n,s.p=k,n,0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o; return s.p
    def read(s,n=-1):
        if n<0: n=s.n-s.p
        if n==0: return b''
        for i in range(5):
            try:
                r=ses().get(B+s.k,headers={'Range':f'bytes={s.p}-{s.p+n-1}'},timeout=60); r.raise_for_status(); break
            except Exception as e:
                if i==4: raise
        s.p+=len(r.content); return r.content
def ls(p):
    out=[];t=''
    while True:
        x=requests.get(B,params={'list-type':2,'prefix':R+p,**({'continuation-token':t} if t else {})}).text
        out+=[(k,int(n)) for k,n in re.findall(r'<Key>(.*?)</Key>.*?<Size>(\d+)</Size>',x)]
        m=re.search('<NextContinuationToken>(.*?)<',x)
        if not m: return out
        t=m[1]
def scan(a):
    f=F(*a); p=pq.ParquetFile(f); md=p.metadata; g=[]
    ix={md.schema.column(i).path:i for i in range(md.num_columns)}
    for r in range(md.num_row_groups):
        st=lambda c:md.row_group(r).column(ix['bbox.'+c]).statistics
        if st('xmin').min<=E and st('xmax').max>=W and st('ymin').min<=N and st('ymax').max>=Se: g.append(r)
    return p,g
def grab(theme,type,cols):
    fs=ls(f'theme={theme}/type={type}/'); print(type,len(fs),sum(n for _,n in fs)/1e9,'GB',flush=True)
    with ThreadPoolExecutor(24) as ex: hits=[h for h in ex.map(scan,fs) if h[1]]
    print('hit',[(len(g)) for _,g in hits],flush=True)
    ts=[]
    for p,g in hits:
        have=[c for c in cols if c in p.schema_arrow.names]
        for r in g:
            t=p.read_row_group(r,columns=have+['bbox','geometry'])
            b=t['bbox'].combine_chunks()
            import pyarrow.compute as pc
            m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),E),pc.greater_equal(b.field('xmax'),W)),pc.and_(pc.less_equal(b.field('ymin'),N),pc.greater_equal(b.field('ymax'),Se)))
            ts.append(t.filter(m))
    t=pa.concat_tables(ts,promote_options='default'); print(type,t.num_rows,t.schema.names,flush=True); pq.write_table(t,type+'.parquet')
J={'segment':('transportation',['id','subtype','class','subclass','names','connectors','road_flags','level_rules','width_rules','access_restrictions','road_surface']),
'building':('buildings',['id','names','height','num_floors','class','subtype','roof_shape','facade_color','is_underground','min_height','has_parts']),
'water':('base',['id','names','subtype','class']),'land_use':('base',['id','names','subtype','class']),'land':('base',['id','names','subtype','class'])}
for k in sys.argv[1:]: grab(J[k][0],k,J[k][1])
