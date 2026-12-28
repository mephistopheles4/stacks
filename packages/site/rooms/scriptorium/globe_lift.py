"""The scriptorium globe (STACKS-63): the ball's plain colour and its baked look, each as a picture laid out by longitude and latitude about its own axis"""
import bpy,sys,math,numpy as np,bmesh,json,time
from mathutils import Vector
from mathutils.bvhtree import BVHTree
blend,scans,png,out=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=blend)
def parts(o):
    bm=bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); bm.faces.ensure_lookup_table(); return bm
g=bpy.data.objects['globe']; bm=parts(g)
uvl=next(l.name for l in g.data.uv_layers if l.active_render)
seen=set(); comps=[]
for f in bm.faces:
    if f in seen: continue
    st=[f]; seen.add(f); c=[]
    while st:
        h=st.pop(); c.append(h)
        for e in h.edges:
            for k in e.link_faces:
                if k not in seen: seen.add(k); st.append(k)
    comps.append(c)
comps.sort(key=len,reverse=True)
def ptsof(c): return np.array([v.co[:] for v in {v for f in c for v in f.verts}])
ball=min(comps,key=lambda c: abs(len(c)-4882)); P=ptsof(ball)
A=np.c_[2*P,np.ones(len(P))]; s=np.linalg.lstsq(A,(P**2).sum(1),rcond=None)[0]; C=s[:3]; R=math.sqrt(s[3]+C@C)
d=np.linalg.norm(P-C,axis=1); print('BALL centre',C,'r',R,'spread',d.min(),d.max(),'mat',{f.material_index for f in ball})
for c in comps:
    q=np.linalg.norm(ptsof(c)-C,axis=1); print('comp',len(c),'mats',{f.material_index for f in c},'radial',round(q.min()/R,4),round(q.max()/R,4))
small=sorted([c for c in comps if len(c) in (88,86)],key=lambda c:ptsof(c)[:,2].mean())
ax=ptsof(small[1]).mean(0)-ptsof(small[0]).mean(0); ax/=np.linalg.norm(ax); print('axis',ax,'tilt',math.degrees(math.acos(ax[2])))
def basis(ax):
    x=np.cross([0,0,1],ax); x/=np.linalg.norm(x); return x,np.cross(ax,x)
X,Y=basis(ax)
W,H=2048,1024
lon=(np.arange(W)+.5)/W*2*math.pi; lat=math.pi/2-(np.arange(H)+.5)/H*math.pi
def dirs(): 
    cl,sl=np.cos(lat)[:,None],np.sin(lat)[:,None]
    return (cl*np.cos(lon))[...,None]*X+(cl*np.sin(lon))[...,None]*Y+(sl*np.ones(W))[...,None]*ax
D=dirs()
def image(im):
    v=np.empty(im.size[0]*im.size[1]*4,np.float32); im.pixels.foreach_get(v); return v.reshape(im.size[1],im.size[0],4)[:,:,:3]
def look(V,T,UV,img):
    """shoot from outside toward the centre, only at the ball's own triangles"""
    bvh=BVHTree.FromPolygons([tuple(v) for v in V],[tuple(t) for t in T]); h,w=img.shape[:2]
    out=np.zeros((H,W,3),np.float32); hit=np.zeros((H,W),bool); c=Vector(C)
    I=np.full((H,W),-1); L=np.zeros((H,W,3))
    for y in range(H):
        for x in range(W):
            dd=Vector(D[y,x]); loc,n,i,_=bvh.ray_cast(c+dd*R*1.05,-dd,R*.2)
            if i is not None: I[y,x]=i; L[y,x]=loc
    ok=I>=0; tri=V[T[I[ok]]]; p=L[ok]; a,b,cc=tri[:,0],tri[:,1],tri[:,2]
    v0,v1,v2=b-a,cc-a,p-a; d00=(v0*v0).sum(1);d01=(v0*v1).sum(1);d11=(v1*v1).sum(1);d20=(v2*v0).sum(1);d21=(v2*v1).sum(1); de=d00*d11-d01*d01
    vv=(d11*d20-d01*d21)/de; ww=(d00*d21-d01*d20)/de; uv=UV[I[ok]]; q=uv[:,0]*(1-vv-ww)[:,None]+uv[:,1]*vv[:,None]+uv[:,2]*ww[:,None]
    fx=np.mod(q[:,0],1)*w-.5; fy=np.mod(q[:,1],1)*h-.5; x0=np.floor(fx).astype(int);y0=np.floor(fy).astype(int); tx=(fx-x0)[:,None];ty=(fy-y0)[:,None]
    gx=lambda k:np.clip(k,0,w-1); gy=lambda k:np.clip(k,0,h-1)
    out[ok]=(img[gy(y0),gx(x0)]*(1-tx)+img[gy(y0),gx(x0+1)]*tx)*(1-ty)+(img[gy(y0+1),gx(x0)]*(1-tx)+img[gy(y0+1),gx(x0+1)]*tx)*ty
    where=np.zeros((H,W,2),np.float32); where[ok]=np.mod(q,1)
    return out,ok,where
t=time.time()
bmt=bmesh.new(); 
mat=g.material_slots[ball[0].material_index].material; im=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'].links[0].from_node.image
print('image',im.name,im.size[:],im.colorspace_settings.name,'mat',mat.name)
lay=bm.loops.layers.uv[uvl]; V=[];T=[];UV=[]
ix={}
import mathutils.geometry as mg
for f in ball:
    ls=list(f.loops)
    for k in range(1,len(ls)-1):
        t3=[]; u3=[]
        for l in (ls[0],ls[k],ls[k+1]):
            t3.append(ix.setdefault(l.vert.index,len(ix))); u3.append(l[lay].uv[:])
        T.append(t3);UV.append(u3)
bm.verts.ensure_lookup_table(); V=np.array([bm.verts[i].co[:] for i in ix])
a8=image(im); print('src range',a8.max()); alb,oka,_=look(V,np.array(T),np.array(UV),a8)
print('albedo',time.time()-t,oka.mean())
bpy.ops.import_scene.gltf(filepath=scans); s=bpy.context.selected_objects[0]; m=s.data; m.calc_loop_triangles()
V=np.array([(s.matrix_world@v.co)[:] for v in m.vertices]); T=np.array([t.vertices[:] for t in m.loop_triangles]); lp=np.array([t.loops[:] for t in m.loop_triangles]); u=np.array([l.uv[:] for l in m.uv_layers[0].data])[lp]
r=np.linalg.norm(V-C,axis=1); on=(r>d.min()-1e-4)&(r<d.max()+1e-4); keep=on[T].all(1); print('baked ball tris',keep.sum(),'of',len(T))
b8=image(bpy.data.images.load(png)); bak,okb,where=look(V,T[keep],u[keep],b8)
print('baked',time.time()-t,okb.mean())
# where: the place on the scans sheet each point of the ball is drawn from, for globe_shares.py
np.savez(out,where=where,albedo=alb,baked=bak,oka=oka,okb=okb,C=C,R=R,ax=ax,X=X,Y=Y)
