import numpy as np, os
from PIL import Image, ImageFilter
O=os.path.join(os.path.dirname(__file__),'..','icons')
def make(n,s,f):
    N=n*2; y,x=np.mgrid[0:N,0:N]/N-.5; r=np.hypot(x,y)/s; a=np.arctan2(y,x)
    st=1+.35*np.cos(2*a)+.18*np.cos(5*a+1)+.12*np.cos(9*a+2); c=np.where(r>.24,(.24/np.maximum(r,.24))**(3.4/np.clip(st,.7,2)),0)
    bg=np.array([7,11,22])/255; im=bg+(c**.8)[...,None]*np.array([.93,.96,1])
    dx,dy=x/s-.17,y/s+.17; d=np.hypot(dx,dy); im+=(np.exp(-(d/.035)**2)*2+.012/(d**1.6+.01)*.05)[...,None]*np.array([1,.86,.6])
    ring=np.exp(-((r-.243)/.004)**2)*.6; im+=ring[...,None]*np.array([1,.3,.4]); im[r<.238]=im[r<.238]*.0+bg*.35+np.clip(np.exp(-(d/.03)**2),0,1)[r<.238][:,None]
    Image.fromarray((np.clip(im,0,1)*255).astype('u1')).resize((n,n),Image.LANCZOS).save(f'{O}/{f}')
make(192,1,'icon-192.png');make(512,1,'icon-512.png');make(512,.78,'icon-maskable.png')
