import sys,os
from PIL import Image, ImageChops
a,b=sys.argv[1],sys.argv[2]
for n in sorted(os.listdir(a)):
    A=Image.open(os.path.join(a,n)).convert('RGB');B=Image.open(os.path.join(b,n)).convert('RGB')
    if A.size!=B.size: print(n,'size',A.size,B.size);continue
    d=ImageChops.difference(A,B).convert('L').point(lambda v:255 if v>0 else 0)
    cnt=d.histogram()[255];tot=A.size[0]*A.size[1]
    bb=d.getbbox()
    print(f"{n.split('__screenshots___')[-1]}: {cnt} px ({100*cnt/tot:.3f}%) bbox={bb} size={A.size}")
