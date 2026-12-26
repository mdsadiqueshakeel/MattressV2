"""blender -b --factory-startup --python tools/blender/studio.py"""
import bpy
from pathlib import Path
from math import cos, sin, pi, sqrt
import numpy as np
import zlib, struct

OUT = Path(__file__).resolve().parents[2] / 'Frontend/public/studio'
OUT.mkdir(parents=True, exist_ok=True)

# Reference shape is 1.5 m across, 2 m long and 100 mm high. Keep origin centered.
# Separate cap and perimeter UV islands use real metres, so tiling follows dimensions.
def panel(name, bevel, sides_only=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    verts, faces, uvs = [], [], []
    n = 9
    rings = []
    profile = []
    if sides_only:
        # Rounded upholstered shoulders and a recessed, twin-stitched border band.
        profile=[(y/1000, .073+d/1000) for y,d in [
            (-50,-4),(-48,-1),(-46,0),(-43,2),(-30,4),(-18,3),
            (-13,1),(-12,0),(-11,-1.8),(-10,0),(-9,1),(-7,1.3),
            (7,1.3),(9,1),(10,0),(11,-1.8),(12,0),(13,1),
            (18,3),(30,4),(43,2),(46,0),(48,-1),(50,-4)]]
    else:
        for edge in [-1,1]:
            for step in range(5):
                theta=(step if edge>0 else 4-step)*pi/8
                profile.append((edge*(.05-bevel+bevel*sin(theta)),.073-bevel*(1-cos(theta))))
    for z,r in profile:
            ring = []
            for corner, (x,y) in enumerate([(.677,.927),(-.677,.927),(-.677,-.927),(.677,-.927)]):
                for j in range(n):
                    a = (corner+j/(n-1))*pi/2
                    ring.append(len(verts))
                    verts.append((x+r*cos(a), y+r*sin(a), z))
            rings.append(ring)
    for a,b in zip(rings, rings[1:]):
        u = 0
        for j,i in enumerate(a):
            k = (j+1)%len(a)
            du = sum((v-w)**2 for v,w in zip(verts[i],verts[a[k]]))**.5
            v0,v1 = verts[i][2]+.05, verts[b[j]][2]+.05
            faces.append((i,a[k],b[k],b[j]))
            uvs.extend([(u,v0),(u+du,v0),(u+du,v1),(u,v1)])
            u += du
    if not sides_only:
        for ring in [rings[0][::-1], rings[-1]]:
            faces.append(ring)
            uvs.extend([(verts[i][0]+.75,verts[i][1]+1) for i in ring])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uv=mesh.uv_layers.new()
    for loop,xy in zip(uv.data,uvs):
        loop.uv=xy
    for poly in mesh.polygons:
        poly.use_smooth=True
    # Occlusion at the gusset seams and the rounded lower lip.
    attr=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    for i,(_,_,z) in enumerate(verts):
        h=abs(z)
        value=1.
        if sides_only:
            value=(.69 if h<.010 else 1.)*(1-.53*np.exp(-((h-.011)/.0012)**2))*(1-.41*max(0,(h-.042)/.008))
        elif name=='foam-layer':
            value=.87+.12*(z+.05)/.1
        attr.data[i].color=(value,value,value,1.)
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mat=bpy.data.materials.new(name+' neutral')
    mat.diffuse_color=(.92,.89,.83,1)
    mat.roughness=.88
    obj.data.materials.append(mat)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB', export_yup=True,export_vertex_color='ACTIVE')

def png(name, rgb):
    def block(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    buf=b''.join(b'\0'+row.tobytes() for row in np.clip(rgb,0,255).astype(np.uint8))
    (OUT/(name+'.png')).write_bytes(b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('>IIBBBBB',N,N,8,2,0,0,0))+block(b'IDAT',zlib.compress(buf,9))+block(b'IEND',b''))

def bake():
    # Temporary seamless textile/foam detail. Tangent-space normals with stitch seams.
    y,x=np.mgrid[0:N,0:N]*2*pi/N
    rng=np.random.default_rng(142)
    grain=rng.normal(0,1,(N,N))
    pores=rng.random((N,N))<.045
    grain=grain-pores*3.2
    knit=.66*sin_grid(48*x+1.4*sin_grid(35*y))+.38*sin_grid(42*y)+grain*.22+.22*sin_grid(10*x+8*y)
    def puff(t):
        return (1-np.exp(-20*(1-np.cos(t))))*.32+np.sqrt((1-np.cos(t))*.5)*.68
    for name,pattern in [('diamond',puff(x+y)*puff(x-y)),('wave',puff(2*y+.85*sin_grid(2*x))),
                         ('channel',puff(3*y)),('plain',0),('foam',0)]:
        h=grain*.65 if name=='foam' else knit*.48+pattern*19
        dx,dy=[np.roll(h,1,axis=i)-np.roll(h,-1,axis=i) for i in [1,0]]
        norm=np.stack([dx,-dy,np.full_like(dx,2.2)],axis=2)
        png(name,np.round((norm/np.linalg.norm(norm,axis=2,keepdims=True)+1)*31)*4)
    for name,m in [('grain',grain*24+234),('knit',knit*24+229),('roughness',grain*8+216)]:
        png(name,np.repeat((np.round(m/4)*4)[:,:,None],3,axis=2))

N=256
sin_grid=np.sin
for name,b in [('foam-layer',.006),('top-cover',.037),('bottom-cover',.027),('side-border',.005)]:
    panel(name,b,name=='side-border')
bake()
