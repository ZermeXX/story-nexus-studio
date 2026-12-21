"""New target: shared V8 font scaling and independent transparency in physically encoded alpha panels."""
import json,subprocess,sys,hashlib
from pathlib import Path
from PIL import Image
import io
root=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
logo=root/'Histoviva_Logo_01_Dark_Gold_Transparent.png';font=root/'Raleway_700Bold.ttf'
assert hashlib.sha256(logo.read_bytes()).hexdigest()=='355089bb879bb9897a6c7ba020831a4a30859457cfac57da5f80018e2f1d3234'
assert hashlib.sha256(font.read_bytes()).hexdigest()=='dc26a12a68cb78a83d13dcea38848af687b6d0260fa2df7ace13381508516ae1'
style={'font':'Raleway','weight':700,'text':'#FEDCBA','fill':'#112233','accent':'#ABCDEF','background':'#334455','textOpacity':1,'opacity':.6,'accentOpacity':.7,'backgroundOpacity':.2,'duration':5}
results=[]
def render(name,label,scale,opacity):
 p=out/(name+'.mov')
 subprocess.run(['python3','-I','deployment/histoviva-v8-panel.py',json.dumps({'start':0,'end':34,'text':label,'style':{**style,'fontScale':scale,'textOpacity':opacity}}),str(logo),str(font),str(p)],check=True)
 probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_frames','-of','json',str(p)]))['streams'][0]
 assert probe['codec_name']=='qtrle' and probe['pix_fmt']=='argb' and probe['r_frame_rate']=='30/1' and probe['nb_frames']=='34',probe
 frame=Image.open(io.BytesIO(subprocess.check_output(['ffmpeg','-v','error','-i',str(p),'-vf','select=eq(n\\,17)','-frames:v','1','-threads','1','-f','image2pipe','-vcodec','png','-'])))
 bg=frame.getpixel((3000,100));fill=frame.getpixel((10,10));assert bg==(51,68,85,51),bg
 assert fill[3]==153,fill
 # upper text only, away from borders and logo.
 region=frame.crop((455,20,2000,200))
 count=sum(1 for px in region.getdata() if px[0]>110 and px[3]>51)
 results.append({'name':name,'scale':scale,'text_opacity':opacity,'text_pixels':count,'background_rgba':bg,'fill_rgba':fill,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'probe':probe})
 frame.thumbnail((900,200));frame.save(out/(name+'.png'))
 return count
large=render('font100','HISTOVIVA DATE',1,1)
small=render('font80','HISTOVIVA DATE',.8,1)
zero=render('text_zero','HISTOVIVA LOCATION',.8,0)
assert 0<small<large and zero==0,(large,small,zero)
(out/'physical.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results))
