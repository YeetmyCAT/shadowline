# ERA5 1990-2019 climatology (WeatherBench2, public) -> monthly cloud % and 10 m wind for 00/06/12/18 UTC, 512x256 grid.
import sys,os,json,urllib.request,numpy as np
from numcodecs import Blosc
B='https://storage.googleapis.com/weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_512x256_equiangular_conservative.zarr/'
out=os.path.join(os.path.dirname(__file__),'..','data')
def get(p): return urllib.request.urlopen(B+p,timeout=300).read()
z=json.loads(get('.zmetadata'))['metadata']; bl=Blosc()
def arr1(n):
    m=z[n+'/.zarray']; return np.frombuffer(bl.decode(get(n+'/0')),m['dtype'])[:m['shape'][0]]
lon,lat=arr1('longitude'),arr1('latitude'); print(lon[:3],lat[:3],lat[-1],arr1('hour'))
def full(n):
    m=z[n+'/.zarray']; s,c=m['shape'],m['chunks']; print(n,s,c); a=np.zeros(s,'f4')
    import itertools
    from concurrent.futures import ThreadPoolExecutor
    def f(ix):
        b=np.frombuffer(bl.decode(get(n+'/'+'.'.join(map(str,ix)))),m['dtype']).reshape(c)
        sl=tuple(slice(i*k,min((i+1)*k,t)) for i,k,t in zip(ix,c,s)); a[sl]=b[tuple(slice(0,q.stop-q.start) for q in sl)]
    with ThreadPoolExecutor(6) as ex: list(ex.map(f,itertools.product(*[range(-(-t//k)) for t,k in zip(s,c)])))
    return a
cl,wi=full('total_cloud_cover'),full('10m_wind_speed')
days=np.cumsum([0,31,29,31,30,31,30,31,31,30,31,30,31])
for m in range(12):
    o=[]
    for a,k in((cl,100),(wi,10)):
        x=np.nanmean(a[:,days[m]:days[m+1]],axis=1)          # hour, lon, lat
        x=np.transpose(x,(0,2,1))                          # hour, lat, lon
        if lat[0]<lat[-1]: x=x[:,::-1]                     # north first
        o.append(np.clip(np.round(x*k),0,255).astype('u1'))
    np.concatenate(o).tofile(f'{out}/clim{m+1:02d}.bin'); print(m+1,o[0].mean(),o[1].mean()/10)
