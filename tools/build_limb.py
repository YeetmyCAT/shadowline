"""LOLA LDEM_16 -> height map of the zone around the lunar limb: 3600 position angles x 145 depths (+-18 deg, 0.25 deg)."""
import sys,os,numpy as np
OUT=os.path.join(os.path.dirname(__file__),'..','data')
h=np.fromfile(sys.argv[1]+'/ldem16.img','<f4').reshape(2880,5760); print('range km',h.min(),h.max())
th=np.radians(np.arange(3600)*0.1)[:,None]; de=np.radians(np.arange(-72,73)*0.25)[None,:]
x=np.sin(de)*np.ones_like(th); y=np.cos(de)*np.sin(th); z=np.cos(de)*np.cos(th)      # x to Earth, y east, z north
lat=np.degrees(np.arcsin(z)); lon=np.degrees(np.arctan2(y,x))%360
r=(90-lat)*16-.5; c=lon*16-.5; r0=np.floor(r).astype(int); c0=np.floor(c).astype(int); fr,fc=r-r0,c-c0
g=lambda i,j:h[np.clip(i,0,2879),j%5760]
v=(g(r0,c0)*(1-fc)+g(r0,c0+1)*fc)*(1-fr)+(g(r0+1,c0)*(1-fc)+g(r0+1,c0+1)*fc)*fr
np.round(v*1000/.5).clip(-32767,32767).astype('<i2').tofile(OUT+'/limb.bin'); print(v.shape,v.min(),v.max())
