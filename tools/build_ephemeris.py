"""Finds every solar eclipse 1900-2200 in JPL DE440 and stores polynomial Sun/Moon positions for each.

Frame: true equator + CIO of date (IAU 2006/2000A), geocentric, km, seen from the Earth's own rest frame
(light-time and aberration included). The app only has to rotate by the Earth Rotation Angle (UT1) to reach ITRF.
Lunar orientation: DE440 principal axes -> mean-Earth frame, so LOLA topography can be laid on the limb.
"""
import sys,os,json,struct,numpy as np,erfa
from jplephem.spk import SPK
from jplephem.daf import DAF
R=sys.argv[1]; OUT=os.path.join(os.path.dirname(__file__),'..','data')
k=SPK.open(R+'/de440.bsp'); C=299792.458; AU=149597870.7
EMB,SUN,MOON,EARTH=k[0,3],k[0,10],k[3,301],k[3,399]
def pv(seg,jd):
    p,v=seg.compute_and_differentiate(jd,0.0) if np.ndim(jd)==0 else seg.compute_and_differentiate(jd); return p,v/86400
def sunmoon_gcrs(tt):                      # tt array of JD
    e,ve=pv(EMB,tt); a,va=pv(EARTH,tt); E=e+a; VE=ve+va
    ts=np.full(tt.shape,499.0)
    for _ in range(3):
        s=SUN.compute(tt-ts/86400)-E; ts=np.linalg.norm(s,axis=0)/C
    s=s+VE*ts                              # aberration (first order; the v^2/c^2 term is 0.5 mas)
    tm=np.full(tt.shape,1.28)
    for _ in range(3):
        m=MOON.compute(tt-tm/86400)-EARTH.compute(tt-tm/86400); tm=np.linalg.norm(m,axis=0)/C
    return s,m,tm
# lunar orientation kernel
d=DAF(open(R+'/moon_pa.bpc','rb')); segs=[]
for _,sm in d.summaries(): segs.append(sm)
def bpc(jd):
    et=(jd-2451545.0)*86400
    for s in segs:
        if s[0]<=et<s[1]:
            i0,i1=int(s[-2]),int(s[-1]); init,L,rs,n=d.map_array(i1-3,i1); rs=int(rs);n=int(n)
            i=min(int((et-init)//L),n-1); rec=np.array(d.map_array(i0+i*rs,i0+(i+1)*rs-1)); nc=(rs-2)//3
            x=(et-rec[0])/rec[1]; return [np.polynomial.chebyshev.chebval(x,rec[2+j*nc:2+(j+1)*nc]) for j in range(3)]
    raise ValueError(jd)
def Rx(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,s],[0,-s,c]])
def Ry(a): c,s=np.cos(a),np.sin(a); return np.array([[c,0,-s],[0,1,0],[s,0,c]])
def Rz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,s,0],[-s,c,0],[0,0,1]])
as2=np.pi/180/3600
PA2ME=Rx(-0.2785*as2)@Ry(-78.6944*as2)@Rz(-67.8526*as2)
def moonrot(jd): p,t,w=bpc(jd); return PA2ME@Rz(w)@Rx(t)@Rz(p)          # GCRS -> lunar mean-Earth
# conjunction search
J0,J1=erfa.cal2jd(1900,1,1),erfa.cal2jd(2201,1,1); J0=sum(J0);J1=sum(J1)
t=np.arange(J0,J1,0.25); s,m,_=sunmoon_gcrs(t)
su=s/np.linalg.norm(s,axis=0); mu=m/np.linalg.norm(m,axis=0); c=(su*mu).sum(0)
idx=np.where((c[1:-1]>c[:-2])&(c[1:-1]>=c[2:])&(c[1:-1]>np.cos(np.radians(4))))[0]+1
RE,RS,RM=6378.137,695700*959.95/959.63*1.0,1737.4
RS=np.sin(959.95*as2)*AU
def axis(tt):
    s,m,_=sunmoon_gcrs(np.atleast_1d(tt)); z=s-m; g=np.linalg.norm(z,axis=0); z/=g
    zm=(m*z).sum(0); return np.linalg.norm(m-z*zm,axis=0),zm,g
ecl=[]
for i in idx:
    a,b=t[i]-0.3,t[i]+0.3
    for _ in range(6):
        x=np.linspace(a,b,41); q=axis(x)[0]; j=int(np.argmin(q)); h=x[1]-x[0]; a,b=x[j]-h,x[j]+h
    t0=x[j]; q0,zm,g=axis(t0); q0,zm,g=q0[0],zm[0],g[0]
    lpen=zm*(RS+RM)/g+RM                   # penumbral radius on the fundamental plane
    if q0<RE*1.0+lpen: ecl.append(t0)
print(len(ecl),'eclipse candidates')
H=3.6/24; N=9; ncheb=np.cos(np.pi*(np.arange(24)+.5)/24)
rec=[];meta=[];worst=0
for t0 in ecl:
    t0=round(t0*48)/48                      # epoch on a half hour (TT)
    tt=t0+ncheb*H; s,m,tm=sunmoon_gcrs(tt); cols=[]
    S=np.empty((3,24));M=np.empty((3,24));Q=np.empty((9,24))
    for i,x in enumerate(tt):
        c2i=erfa.c2i06a(x,0.0); S[:,i]=c2i@s[:,i]; M[:,i]=c2i@m[:,i]; Q[:,i]=(moonrot(x-tm[i]/86400)@c2i.T).ravel()
    row=[]
    for A,n in((S,N),(M,N)):
        for r in A:
            p=np.polynomial.Polynomial.fit(ncheb,r,n,domain=[-1,1]).convert(); worst=max(worst,abs(p(ncheb)-r).max() if A is M else 0); co=p.coef; row+=list(co)+[0]*(n+1-len(co))
    for r in Q: 
        co=np.polynomial.polynomial.polyfit(ncheb,r,3); row+=list(co)
    rec.append(row); meta.append(t0)
print('worst Moon fit km',worst)
a=np.array(rec,'<f8'); a.tofile(OUT+'/eph.bin'); print(a.shape,a.nbytes)
json.dump({'n':len(meta),'halfDays':H,'deg':N,'stride':a.shape[1],'t0':meta},open(OUT+'/eph.json','w'))
