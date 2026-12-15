"""Fixed, owner-only VMV GPU pilot. Procedural 3D, no generated executable input."""
import argparse, math, os, subprocess, time, json, shutil
from pathlib import Path
os.environ.setdefault("VTK_DEFAULT_OPENGL_WINDOW","vtkEGLRenderWindow")
import vtk
import numpy as np
from vtk.util.numpy_support import vtk_to_numpy,numpy_to_vtk
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.io.wavfile import write
from PIL import Image, ImageDraw, ImageFont

def render(output,width=720,height=1280,require_gpu=True,frames=360):
    started=time.perf_counter()
    W,H=width,height
    fps=24; duration=frames/fps
    rng=np.random.default_rng(19)
    R=vtk.vtkRenderer();R.SetBackground(.032,.075,.105);R.SetBackground2(.18,.29,.32);R.GradientBackgroundOn();R.UseFXAAOn();R.SetUseDepthPeeling(True);R.SetMaximumNumberOfPeels(12);R.SetOcclusionRatio(.08)
    win=vtk.vtkEGLRenderWindow();win.SetOffScreenRendering(1);win.SetMultiSamples(0);win.SetAlphaBitPlanes(1);win.AddRenderer(R);win.SetSize(W,H)
    win.Render()
    caps=win.ReportCapabilities()
    gl=next((x.strip() for x in caps.splitlines() if "OpenGL renderer string" in x),"unknown")
    if require_gpu and ("NVIDIA" not in gl.upper() or any(s in gl.lower() for s in ("llvmpipe","software","mesa"))):
        win.Finalize()
        raise RuntimeError("Hardware OpenGL unavailable: "+gl[:200])
    print("RENDERER",gl,flush=True)
    cam=R.GetActiveCamera();cam.SetViewUp(0,0,1);cam.SetViewAngle(35)
    def color(h):return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
    def act(data,c,opacity=1,metal=0):
        m=vtk.vtkPolyDataMapper();m.SetInputData(data);m.ScalarVisibilityOff();o=vtk.vtkActor();o.SetMapper(m);p=o.GetProperty();p.SetColor(*color(c));p.SetOpacity(opacity);p.SetAmbient(.22);p.SetDiffuse(.78);p.SetSpecular(.42 if metal else .27);p.SetSpecularPower(42 if metal else 28);p.SetInterpolationToPhong();R.AddActor(o);return o
    def mesh(verts,faces,c,opacity=1,metal=0):
        pts=vtk.vtkPoints();pts.SetData(numpy_to_vtk(np.asarray(verts,dtype=np.float32),deep=True));cells=vtk.vtkCellArray()
        for face in faces:
            cells.InsertNextCell(len(face))
            for i in face:cells.InsertCellPoint(int(i))
        pd=vtk.vtkPolyData();pd.SetPoints(pts);pd.SetPolys(cells);n=vtk.vtkPolyDataNormals();n.SetInputData(pd);n.SplittingOff();n.ConsistencyOn();n.ComputePointNormalsOn();n.Update();return act(n.GetOutput(),c,opacity,metal)
    def cube(x,y,z,dx,dy,dz,c):
        s=vtk.vtkCubeSource();s.SetCenter(x,y,z);s.SetXLength(dx);s.SetYLength(dy);s.SetZLength(dz);s.Update();return act(s.GetOutput(),c)
    def sphere(pos,scale,c,opacity=1,metal=0,res=20):
        s=vtk.vtkSphereSource();s.SetRadius(1);s.SetThetaResolution(res);s.SetPhiResolution(res);s.Update();o=act(s.GetOutput(),c,opacity,metal);o.SetPosition(*pos);o.SetScale(*scale);return o
    def rounded_box(pos,scale,c):
        v=[];f=[];N=48;M=28
        sp=lambda x:np.sign(x)*abs(x)**.24
        for j in range(M+1):
            p=-math.pi/2+math.pi*j/M
            for i in range(N):
                t=2*math.pi*i/N;v.append((pos[0]+scale[0]*sp(math.cos(p))*sp(math.cos(t)),pos[1]+scale[1]*sp(math.cos(p))*sp(math.sin(t)),pos[2]+scale[2]*sp(math.sin(p))))
        for j in range(M):
            for i in range(N):f.append((j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i))
        return mesh(v,f,c)
    def lathe(profile,c,sy=1.20,cy=-.12):
        v=[];f=[];N=72
        for rad,z in profile:
            for i in range(N):
                t=i*math.tau/N;v.append((rad*math.cos(t),cy+rad*sy*math.sin(t),z))
        for j in range(len(profile)-1):
            for i in range(N):f.append((j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i))
        return mesh(v,f,c)
    def torus(center,r,minor,c,sy=1.2):
        prof=[(r+minor*math.cos(i*math.tau/20),center[2]+minor*math.sin(i*math.tau/20)) for i in range(21)];return lathe(prof,c,sy,center[1])
    bath=[]
    def mark(fn,*args):
        o=fn(*args);bath.append(o);return o
    for i in range(-3,4):
        for j in range(-3,4):mark(cube,i*.5,j*.5,-.065,.492,.492,.13,'839da2' if (i+j)%2 else 'a0b8b9')
    mark(cube,0,0,-.18,3.5,3.5,.10,'4d636b')
    for i in range(-3,4):
        for j in range(5):mark(cube,i*.5,1.73,.24+j*.5,.49,.085,.49,'c0d0cd' if (i+j)%3 else 'afc4c4')
    mark(cube,0,1.67,.10,3.5,.12,.20,'7e9c9b')
    mark(rounded_box,(-1.18,1.36,.84),(.40,.32,.14),'50767a');mark(cube,-1.18,1.36,.61,.73,.53,.38,'2b555b')
    mark(rounded_box,(-1.18,1.35,1.0),(.44,.33,.07),'e3e9e6');mark(sphere,(-1.18,1.32,1.04),(.27,.20,.04),'bad0d1')
    mark(cube,1.04,1.65,1.16,.44,.08,.055,'879ba1');mark(sphere,(1.04,1.52,1.16),(.20,.095,.095),'f4f4ed')
    underground=[]
    for i in range(-2,13):
        for j in range(-1,2):underground.append(cube(i*.95,j*1.1,-2.02,.94,1.09,.10,'293e45' if (i+j)%2 else '314850'))
    cer='e9f0ed';toilet=[]
    for profile in [[(.00,.015),(.30,.015),(.35,.07),(.34,.30),(.24,.53),(.29,.62)],[(.26,.40),(.31,.51),(.43,.65),(.51,.86),(.52,1.02),(.50,1.085),(.46,1.09),(.423,1.03),(.39,.90),(.31,.73),(.19,.61),(.085,.58),(.05,.57)]]:toilet.append(lathe(profile,cer))
    toilet.append(torus((0,-.12,1.085),.475,.033,'fbfcf4'));toilet.append(torus((0,-.12,1.14),.48,.045,'f2f5ed'))
    toilet.append(rounded_box((0,.66,1.28),(.48,.23,.39),cer));toilet.append(rounded_box((0,.66,1.68),(.50,.25,.045),'f7faf4'))
    button=sphere((.03,.65,1.73),(.085,.061,.015),'8fa7a8',1,1);toilet.append(button)
    for x in [-.21,.21]:toilet.append(rounded_box((x,.39,1.13),(.072,.06,.035),'adb9b7'))
    water=sphere((0,-.12,.91),(.36,.42,.022),'159bad',.98,1,res=48)
    bowldeb=[]
    for k in range(5):
        angle=k*2.4;bowldeb.append(sphere((.10*math.cos(angle),-.12+.12*math.sin(angle),.94),(.075,.055,.045),'754b30',1,res=16))
    swirls=[sphere((0,0,0),(.035,.014,.012),'e4fdfa',.88,res=10) for k in range(40)]
    knots=np.array([[0,-.12,.60],[.035,-.12,.39],[.10,-.12,.47],[.14,-.12,.22],[.16,-.12,-.48],[.47,-.12,-.99],[1.33,-.12,-1.12],[2.2,-.12,-1.12],[3.4,-.12,-1.14],[4.6,-.12,-1.19],[5.6,-.12,-1.35],[6.4,-.12,-1.48],[7.6,-.12,-1.52],[9.0,-.12,-1.55],[10.5,-.12,-1.60]])
    u=np.r_[0,np.cumsum(np.linalg.norm(np.diff(knots,axis=0),axis=1))];cs=CubicSpline(u,knots,axis=0,bc_type='natural');L=u[-1]
    def loc(s):return cs(np.clip(s,0,L))
    def basis(s):
        t=cs(np.clip(s,0,L),1);t=t/np.linalg.norm(t);n=np.array([0.,-1,0]);b=np.cross(t,n);b/=np.linalg.norm(b);return t,n,b
    rad=.235;sstart=u[3];svals=np.linspace(sstart,L,220)
    def pipe_mesh(lo,hi,r,c,opacity=1,srange=svals):
        v=[];f=[];N=26
        for s in srange:
            p=loc(s);_,n,b=basis(s)
            for angle in np.linspace(lo,hi,N+1):v.append(p+r*(n*math.cos(angle)+b*math.sin(angle)))
        for j in range(len(srange)-1):
            for k in range(N):i=j*(N+1)+k;f.append((i,i+1,i+N+2,i+N+1))
        return mesh(v,f,c,opacity,1)
    back=pipe_mesh(math.pi/2,3*math.pi/2,rad,'607f87');front=pipe_mesh(-math.pi/2,math.pi/2,rad,'8eb0b7');innerback=pipe_mesh(math.pi/2,3*math.pi/2,rad-.025,'3e606a');innerfront=pipe_mesh(-math.pi/2,math.pi/2,rad-.025,'496e76')
    seams=[]
    for s in np.arange(sstart+.5,L,.65):seams.append(pipe_mesh(0,math.tau,rad-.031,'769fa4',1,np.linspace(s-.015,s+.015,3)))
    rails=[]
    for ang in [-math.pi/2,math.pi/2]:
        pts=[]
        for s in svals:
            p=loc(s);_,n,b=basis(s);pts.append(p+rad*(n*math.cos(ang)+b*math.sin(ang)))
        points=vtk.vtkPoints()
        for p in pts:points.InsertNextPoint(*p)
        line=vtk.vtkPolyLine();line.GetPointIds().SetNumberOfIds(len(pts))
        for i in range(len(pts)):line.GetPointIds().SetId(i,i)
        cells=vtk.vtkCellArray();cells.InsertNextCell(line);pd=vtk.vtkPolyData();pd.SetPoints(points);pd.SetLines(cells);t=vtk.vtkTubeFilter();t.SetInputData(pd);t.SetRadius(.012);t.SetNumberOfSides(8);t.Update();rails.append(act(t.GetOutput(),'b4d8dc',1,1))
    collars=[];halves=[]
    for s in np.arange(sstart+.5,L,.9):
        for lo,hi,arr in [(math.pi/2,3*math.pi/2,collars),(-math.pi/2,math.pi/2,halves)]:arr.append(pipe_mesh(lo,hi,rad+.028,'adc5c7',1,np.linspace(s-.035,s+.035,3)))
    flow=[];specs=[]
    for i in range(120):
        waste=i<12;rr=rng.uniform(.029,.052) if waste else rng.uniform(.009,.026);o=sphere((0,0,0),(rr*1.40,rr,rr*.85),rng.choice(['68452c','825638','96704a']) if waste else rng.choice(['4ac4d0','72e0e4','b6f3f2','2799ba']),1 if waste else .87,res=12 if waste else 10);flow.append(o);specs.append((rng.uniform(0,1.75),rng.uniform(-.105,.105),rng.uniform(-.14,-.045),rng.uniform(0,math.tau),waste,rr))
    N=100;K=9;verts=[(0,0,0)]*(N*K);faces=[]
    for j in range(N-1):
        for i in range(K-1):q=j*K+i;faces.append((q,q+1,q+K+1,q+K))
    stream=mesh(verts,faces,'35aab8',.80,1);stream.GetProperty().LightingOff();stream.GetProperty().SetOpacity(.95);stream.GetProperty().SetSpecular(.75);stream.GetProperty().SetSpecularPower(64)
    pd=stream.GetMapper().GetInput();points=pd.GetPoints()
    R.RemoveAllLights()
    for pos,focus,co,intensity in [((3,-4,6),(0,0,0),'fff3dc',1.0),((-4,-1,3),(0,0,.6),'b6e8ff',.65),((1,5,4),(0,0,0),'b2e6ef',.78)]:
        l=vtk.vtkLight();l.SetLightTypeToSceneLight();l.SetPosition(*pos);l.SetFocalPoint(*focus);l.SetColor(*color(co));l.SetIntensity(intensity);R.AddLight(l)
    head=vtk.vtkLight();head.SetLightTypeToHeadlight();head.SetIntensity(.25);R.AddLight(head)
    smooth=lambda x:(lambda q:q*q*(3-2*q))(np.clip(x,0,1))
    def mix(a,b,t):return np.array(a)*(1-t)+np.array(b)*t
    def setcam(p,f,angle=35):cam.SetPosition(*p);cam.SetFocalPoint(*f);cam.SetViewAngle(angle);cam.SetViewUp(0,0,1);cam.SetClippingRange(.018,45)
    # Keep a single capture filter; explicitly avoid a second render.
    cap=vtk.vtkWindowToImageFilter();cap.SetInput(win);cap.ReadFrontBufferOff();cap.ShouldRerenderOff()
    def scene(t):
        pov=8.8<=t<12.9;intro=t<3.2;wide=t>=12.9
        for o in bath:o.SetVisibility(not pov and not wide)
        for o in underground:o.SetVisibility(not intro and not pov)
        for o in toilet:o.SetVisibility(not pov and not wide)
        water.SetVisibility(not pov and not wide)
        fall=smooth((t-1.9)/1.0);refill=smooth((t-2.85)/1.4)
        button.SetPosition(.03,.65,1.73-.025*math.sin(math.pi*smooth((t-.60)/.45)))
        water.SetScale(.36*(1-.68*fall+.57*refill),.42*(1-.68*fall+.57*refill),.022);water.SetPosition(0,-.12,.91-.25*fall+.22*refill)
        for k,o in enumerate(bowldeb):
            ang=k*2.4+5*max(0,t-.8);r=.12*(1-fall);o.SetPosition(r*math.cos(ang),-.12+r*math.sin(ang),.94-.30*fall);o.SetVisibility(not pov and not wide and t<2.7)
        for k,o in enumerate(swirls):
            phase=k/40*math.tau+max(0,t-.8)*7;rr=(.11+.16*(k%5)/4)*(1-.7*fall);o.SetPosition(rr*math.cos(phase),-.12+rr*1.2*math.sin(phase),.935-.25*fall);o.SetOrientation(0,0,math.degrees(phase)+90);o.SetVisibility(not pov and not wide and .8<t<3.0)
        openq=0 if intro or pov else smooth((t-3.45)/.95) if not wide else 1
        for o in [front,innerfront,*halves]:o.GetProperty().SetOpacity(1-openq);o.SetVisibility(bool(not intro and openq<.999))
        for o in rails:o.SetVisibility(not intro and not pov)
        for o in seams:o.SetVisibility(pov)
        for o in [back,innerback,*collars]:o.SetVisibility(not intro)
        center=.30+max(0,t-1.2)*.77
        for o,(delay,side,depth,phase,waste,rr) in zip(flow,specs):
            s=center-delay*.92;vis=(s>sstart and s<L-.1 and not intro);o.SetVisibility(bool(vis))
            if vis:
                p=loc(s);_,n,b=basis(s);p=p+n*(side+.015*math.sin(t*9+phase))+b*(-depth+.014*math.sin(t*8+phase));o.SetPosition(*p);o.SetOrientation(t*120+phase*50,t*80,phase*57)
        start=max(sstart,center-2.1);end=min(L,center+.22);stream.SetVisibility(bool(not intro and end>start+.02))
        if end>start+.02:
            # Vectorize the moving water ribbon.
            ss=np.linspace(start,end,N);ps=cs(ss);ts=cs(ss,1);ts/=np.linalg.norm(ts,axis=1,keepdims=True);nn=np.array([0.,-1,0]);bb=np.cross(ts,nn);bb/=np.linalg.norm(bb,axis=1,keepdims=True)
            jj=np.arange(N);taper=np.minimum(1,np.minimum(.15+jj/8,.15+(N-1-jj)/8))
            xs=taper[:,None]*np.linspace(-.16,.16,K)[None,:]
            ys=.123+.022*np.sin(ss[:,None]*17-t*8+np.arange(K)[None,:]*.8)+.026*(xs/.16)**2
            arr=ps[:,None,:]+xs[:,:,None]*nn+ys[:,:,None]*bb[:,None,:]
            points.SetData(numpy_to_vtk(np.asarray(arr.reshape(-1,3),dtype=np.float32),deep=True));points.Modified();pd.Modified()
        if intro:
            q=smooth(t/3.2);setcam(mix((2.9,-4.6,3.15),(1.85,-2.9,3.65),q),mix((0,0,.75),(0,-.03,.88),q),34);head.SetIntensity(.25)
        elif t<8.8:
            q=smooth((t-3.6)/2.5);p=loc(max(sstart,center-.6));f=mix((.25,-.05,.22),p,q);pos=f+mix((2.7,-5.8,1.65),(.95,-3.8,1.05),q);setcam(pos,f,40);head.SetIntensity(.32)
        elif pov:
            s=min(L-2.2,center-2.15);pos=loc(s)+np.array([0,0,.105]);target=loc(s+.9)+np.array([0,0,-.015]);setcam(pos,target,83);head.SetIntensity(.6)
        else:
            q=smooth((t-12.9)/2.1);s=min(L-.4,center-.6);p=loc(s);setcam(p+mix((.9,-3.0,1.65),(1.7,-4.3,2.4),q),p+np.array([.25,0,0]),36);head.SetIntensity(.4)
        win.Render();cap.Modified();cap.Update()
        return Image.fromarray(vtk_to_numpy(cap.GetOutput().GetPointData().GetScalars()).reshape(H,W,-1)[::-1,:,:3].copy())
    # Cache static graphics rather than regenerate fonts and gradients 360 times.
    labels=[('01 / DESCARGA','Todo comienza aquí'),('02 / CORTE TRANSPARENTE','El agua arrastra los residuos'),('03 / CÁMARA INTERIOR','Dentro del desagüe'),('04 / RUMBO AL ALCANTARILLADO','El viaje apenas empieza')]
    s=W/720;x=int(37*s);y=int(42*s)
    def font(n,b=True):return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if b else '')+'.ttf',max(9,int(n*s)))
    layers=[]
    for title,subtitle in labels:
        lay=Image.new('RGBA',(W,H));d=ImageDraw.Draw(lay)
        for j in range(int(165*s)):d.line((0,j,W,j),fill=(7,18,25,int(120*(1-j/(165*s))**2)))
        for j in range(int(155*s)):d.line((0,H-1-j,W,H-1-j),fill=(7,18,25,int(150*(1-j/(155*s))**2)))
        d.rounded_rectangle((x,y,x+int(7*s),y+int(22*s)),radius=max(1,int(3*s)),fill=(91,225,223,255));d.text((x+int(19*s),y),title,font=font(19),fill=(199,240,240,255));d.text((x,H-int(115*s)),subtitle,font=font(30),fill=(247,250,246,255),stroke_width=1,stroke_fill=(10,25,31,160));d.text((x,H-int(65*s)),'VMV / CIENCIA EN 3D',font=font(15,False),fill=(172,209,213,255));d.rounded_rectangle((x,H-int(29*s),W-x,H-int(25*s)),radius=2,fill=(255,255,255,55));layers.append(lay)
    def overlay(im,t):
        seg=0 if t<3.2 else 1 if t<8.8 else 2 if t<12.9 else 3
        out=Image.alpha_composite(im.convert('RGBA'),layers[seg]).convert('RGB')
        ImageDraw.Draw(out).rounded_rectangle((x,H-int(29*s),x+int((W-2*x)*max(.005,t/15)),H-int(25*s)),radius=2,fill=(94,222,218));return out
    rate=48000;n=int(duration*rate);tt=np.arange(n)/rate;rg=np.random.default_rng(73);noise=rg.normal(0,1,n);lo=gaussian_filter1d(noise,12);hi=gaussian_filter1d(noise,2)-lo;env=np.clip((tt-.7)/.5,0,1)*np.exp(-np.maximum(tt-1.1,0)/3.8);audio=(lo*.9+hi*.13)*env
    for t0 in [1.1,1.45,1.85,2.2,2.5,3.05,4.1,5.5,7.1,9,9.4,10.05,10.8,11.5,12.1,13.3]:
        ix=tt-t0;audio+=.026*np.sin(2*np.pi*(75*ix+46*ix**2))*np.exp(-np.maximum(ix,0)*8)*(ix>=0)
    povenv=np.clip((tt-8.7)*4,0,1)*np.clip((13-tt)*4,0,1);audio+=gaussian_filter1d(noise,4)*povenv*.20;audio*=np.clip((duration-tt)*2,0,1)
    wav=str(Path(output).with_suffix('.wav'));write(wav,rate,(np.clip(audio,-.85,.85)*32767).astype(np.int16))
    # Prefer actual NVENC availability, not merely the encoder name in ffmpeg.
    probe=subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=size=128x128:rate=24','-frames:v','1','-c:v','h264_nvenc','-f','null','-'],capture_output=True,timeout=10)
    enc='h264_nvenc' if probe.returncode==0 else 'libx264'
    codec=['-c:v',enc,'-preset','p4','-rc','vbr','-cq','21'] if enc=='h264_nvenc' else ['-c:v',enc,'-preset','veryfast','-crf','21','-threads','4']
    cmd=['ffmpeg','-nostdin','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(fps),'-i','-','-i',wav,*codec,'-b:v','1400k','-maxrate','1600k','-bufsize','1600k','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-movflags','+faststart','-shortest',str(output)]
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    t0=time.perf_counter()
    try:
        for j in range(frames):
            proc.stdin.write(np.asarray(overlay(scene(j/fps),j/fps)).tobytes())
            if j%48==0:print("FRAME",j,round(time.perf_counter()-t0,3),flush=True)
        proc.stdin.close()
        if proc.wait(timeout=30)!=0:raise RuntimeError("FFmpeg failed")
    finally:
        if proc.poll() is None:proc.kill();proc.wait()
        win.Finalize();Path(wav).unlink(missing_ok=True)
    elapsed=time.perf_counter()-t0
    meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,width,height,nb_frames:format=duration,size','-of','json',str(output)]))
    video=next(x for x in meta['streams'] if x['codec_type']=='video')
    if video['width']!=W or video['height']!=H or int(video['nb_frames'])!=frames or abs(float(meta['format']['duration'])-duration)>.15:raise RuntimeError("MP4 verification failed")
    subprocess.run(['ffmpeg','-v','error','-i',str(output),'-f','null','-'],check=True,timeout=30)
    return {'renderer':gl,'encoder':enc,'frames':frames,'width':W,'height':H,'duration':duration,'renderSeconds':round(elapsed,3),'totalSeconds':round(time.perf_counter()-started,3),'bytes':Path(output).stat().st_size,'targetUnder30Seconds':elapsed<30}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',default='/tmp/toilet.mp4');p.add_argument('--cpu-test',action='store_true');p.add_argument('--frames',type=int,default=360);p.add_argument('--width',type=int,default=720);p.add_argument('--height',type=int,default=1280);a=p.parse_args()
    print(json.dumps(render(a.output,a.width,a.height,not a.cpu_test,a.frames)),flush=True)
