"""Rebuild original 48 kHz looping scores, geological beds, and measured audit plates."""
from pathlib import Path
import json, subprocess as sp, tempfile, re
import numpy as np
from scipy import signal
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'assets/audio'
AUDIT=ROOT/'docs/audio'
SR=48000
RNG=np.random.default_rng(63571)
SCORES=['explore','discovery','tension','still']
MUSIC_NAMES=['くらやみのちず','いしのなかのほし','あつりょくのこどう','まんなかのしじま']
AIR_NAMES=['しずくのほらあな','いわのおく','かんらんがん','おもいいわ','てつのうず','てつのけっしょう']
# Eight bars shared across stems. D Dorian; all stems return to D/A.
CHORDS=[(38,57,60,65),(41,57,60,67),(43,55,62,65),(38,57,64,65),
        (36,55,62,64),(43,59,62,65),(45,55,62,64),(38,57,60,64)]
def deposit(target,x,start,pan):
    n=len(target); i=round(start*SR)%n
    l=len(x); a=min(n-i,l)
    for c,g in enumerate([np.cos(pan*np.pi/2),np.sin(pan*np.pi/2)]):
        target[i:i+a,c]+=x[:a]*g
        if a<l:target[:l-a,c]+=x[a:]*g

def note(midi,secs,kind):
    t=np.arange(round(SR*secs))/SR
    freq=440*2**((midi-69)/12);p=2*np.pi*freq*t
    if kind=='glass':
        y=sum(a*np.sin(h*p)*np.exp(-t*k) for h,a,k in [(1,.8,1.5),(2.014,.3,2.3),(3.98,.16,3.6),(6.12,.08,4.7)])
        env=1-np.exp(-t*65)
    elif kind=='pluck':
        y=sum(np.sin(h*p+.2*h)/h**1.25*np.exp(-t*(1.6+.45*h)) for h in range(1,9))
        env=1-np.exp(-t*90)
    elif kind=='pulse':
        y=np.sin(p+.9*np.sin(2*p)*np.exp(-8*t))+.18*np.sin(2*p)
        env=(1-np.exp(-t*55))*np.exp(-t*4)
    else:
        v=.07*np.sin(2*np.pi*t*4.2)
        y=.7*np.sin(p+v)+.19*np.sin(2.001*p+v)+.13*np.sin(3*p)+.09*np.sin(4*p+.7)
        env=np.sin(np.pi*t/secs)**1.7
    return (y*env*np.minimum(1,(secs-t)/.18)).astype('f')
def music(k):
    out=np.zeros((24*SR,2),'f')
    for b,chord in enumerate(CHORDS):
        st=b*3
        if k==0:
            deposit(out,note(chord[0],4.3,'bow')*.70,st-.65,.43)
            for j,(pos,ix) in enumerate([(0,1),(1.5,2),(2.625,3)]):
                if b%2==1 and j==2:continue
                deposit(out,note(chord[ix],2.2,'pluck')*.36,st+pos,.24+j*.24)
        elif k==1:
            for j,ix in enumerate([1,3,2,1]):
                deposit(out,note(chord[ix]+(12 if j!=2 else 0),2.8,'glass')*(.46 if j==0 else .29),st+[0,.75,1.875,2.625][j],.22+.17*j)
            deposit(out,note(chord[2],3.7,'bow')*.40,st-.4,.61)
        elif k==2:
            for j in range(8):
                deposit(out,note(chord[0]+(12 if j%3==2 else 0),.65,'pulse')*(.66 if j%4==0 else .30),st+j*.375,.45+.12*(j%2))
            deposit(out,note(chord[2]-12,4.8,'bow')*.35,st-.9,.32)
        else:
            for j in range(3):
                deposit(out,note(chord[j+1]-12,5.6,'bow')*(.48-.055*j),st-1.25+j*.15,.22+j*.28)
            if b in (1,4,7):deposit(out,note(chord[2]+12,3,'glass')*.22,st+1.5,.65)
    dry=out.copy()
    for j in range(1,7):
        out+=np.roll(dry[:,::(-1 if j%2 else 1)],int(SR*(.168*j+.012*j*j)),axis=0)*(.23*.69**j)
    return out
def air(k):
    n=12*SR;t=np.arange(n)/SR;out=np.empty((n,2),'f')
    for c in range(2):
        n0=RNG.standard_normal(n)
        # Circular filtering preserves continuous boundaries.
        f=np.fft.rfftfreq(n,1/SR)
        center=[490,175,230,92,60,175][k]
        shape=(f/(f+22))/(1+(f/center)**2)
        rn=np.fft.irfft(np.fft.rfft(n0)*shape,n)
        mod=.7+.16*np.cos(t*2*np.pi/12+.31*c)+.1*np.sin(t*2*np.pi/4)
        out[:,c]=rn/np.std(rn)*.12*mod
        out[:,c]+=.06*np.sin(2*np.pi*t*[73,61,55,43,37,49][k]+.5*c+np.sin(t*2*np.pi/12)*.5)
    for j in range([11,14,8,8,7,2][k]):
        pos=RNG.uniform(0,12);pan=RNG.uniform(.12,.88)
        timbre=['glass','pulse','pluck','pulse','bow','glass'][k]
        pitch=RNG.uniform(*[(66,82),(28,42),(49,59),(24,37),(24,32),(72,81)][k])
        deposit(out,note(pitch,RNG.uniform(.6,1.8),timbre)*[.13,.12,.045,.08,.08,.035][k],pos,pan)
    return out
def loud(x):
    # EBU R128 integrated loudness (including gating).
    p=sp.run(['ffmpeg','-hide_banner','-nostats','-f','f32le','-ar',str(SR),'-ac',str(x.shape[1]),'-i','-','-af','ebur128','-f','null','-'],input=x.astype('<f4').tobytes(),capture_output=True,check=True)
    return float(re.findall(r'I:\s+([-\d.]+) LUFS',p.stderr.decode())[-1])
def level(x,lufs):
    return x*min(10**((lufs-loud(x))/20),.91/np.max(abs(x)))
def encode_aac(x,id):
    sp.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-',
            '-c:a','aac','-b:a','160k','-movflags','+faststart',str(ASSETS/(id+'.m4a'))],
           input=x.astype('<f4').tobytes(),check=True)

def encode(x,id):
    encode_aac(x,id)
    path=ASSETS/(id+'.opus')
    sp.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libopus','-b:a','112k','-vbr','on',str(path)],input=x.astype('<f4').tobytes(),check=True)
    raw=sp.check_output(['ffmpeg','-loglevel','error','-i',str(path),'-f','f32le','-ac','2','-ar',str(SR),'-'])
    return np.frombuffer(raw,'<f4').reshape(-1,2)
def plot(x,id):
    w=520;h=194;mono=x.mean(axis=1)
    im=Image.new('RGB',(w,h),'#101820');dr=ImageDraw.Draw(im)
    dr.line((0,36,w,36),fill='#384650')
    for i,y in enumerate(np.array_split(mono,w)):
        dr.line((i,36-int(max(y)*34),i,36-int(min(y)*34)),fill='#efbb78')
    freq,t,s=signal.spectrogram(mono,SR,nperseg=1024,noverlap=512,mode='magnitude')
    band=np.rint(np.geomspace(500,1,110)).astype(int)
    d=np.clip((20*np.log10(s[band,:]+1e-12)+110)/95,0,1)
    rgb=np.stack([(18+225*d**1.6),(25+172*d**1.9),(38+50*d)],axis=-1).astype('uint8')
    im.paste(Image.fromarray(rgb).resize((w,110)),(0,80))
    dr.text((5,2),'amplitude  |  '+id,fill='white');dr.text((5,81),'24 kHz',fill='white');dr.text((5,174),'47 Hz',fill='white')
    path=AUDIT/(id+'.webp');im.save(path,quality=78)
    return str(path.relative_to(ROOT))
def analyze(x,id,group,label,show):
    peak=float(np.max(np.abs(x)));mean=float(np.mean(x,dtype=np.float64))
    row=dict(id=id,label=label,group=group,peakDb=round(20*np.log10(max(1e-12,peak)),2),lufs=loud(x),dc=round(mean,8),clipped=int(np.count_nonzero(abs(x)>=1)),finite=bool(np.isfinite(x).all()),seconds=round(len(x)/SR,2),quietFraction=round(float(np.mean(np.max(abs(x),axis=1)<.0001)),5))
    if show:row['plot']=plot(x,id)
    return row
def main():
    clips=[];mix=None
    for k,id in enumerate(SCORES):
        x=encode(level(music(k),-18),id)
        clips.append(analyze(x,id,'music',MUSIC_NAMES[k],True))
        if k==0:mix=x.copy()
    for k in range(6):
        id='air'+str(k)
        x=encode(level(air(k),-23),id);clips.append(analyze(x,id,'ambience',AIR_NAMES[k],False))
        if k==0:mix+=np.tile(x,(2,1))
    with tempfile.TemporaryDirectory() as tmp:
        sp.run(['node',str(ROOT/'tools/render-fx.mjs'),tmp],check=True)
        names=json.loads((ROOT/'shared/text/sound.json').read_text())['names']
        for id,label in names.items():
            p=Path(tmp)/(id+'.f32')
            x=np.fromfile(p,'<f4')[:,None]
            id=p.stem
            row=analyze(x,id,'sfx',label,id in ['sonar','echo','sample','rock','drill','cool','iron','camera'])
            clips.append(row)
            if id in ['sonar','drill','rock','sample']:
                pos={'sonar':3,'drill':9,'rock':15,'sample':20}[id]*SR
                mix[pos:pos+len(x)]+=.50*x
    clips.append(analyze(mix,'expedition-mix','mix','たんけんのミックス',True))
    (AUDIT/'audit.json').write_text(json.dumps(dict(rate=SR,clips=clips,note='音楽・環境音は配信用Opusの復号後、効果音はWorkletと同じ合成器の出力を計測。ミックスは探索曲・浅層環境・4効果音の24秒。0.4秒未満の音は積分LUFSの測定窓より短い。実機の定位・畳み込み後の音量と耳での評価は未確認。'),ensure_ascii=False,indent=2))
if __name__=='__main__':main()
