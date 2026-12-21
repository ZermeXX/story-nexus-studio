"""Adaptation of approved V8 lower_third_overlay.py (blob 6b118e9b821b330e642d07fd935ea4960657bbe4).
Same panel geometry and cubic animation; global profile supplies color/opacity/font.
Outputs only a local alpha panel, not a second film renderer.
"""
import json, sys, subprocess
from PIL import Image,ImageDraw,ImageFont,ImageColor
cfg=json.loads(sys.argv[1]);logo,font,out=sys.argv[2:5]
style=cfg['style'];duration=cfg['end']-cfg['start']
def color(k,a=1):return (*ImageColor.getrgb(style[k]),round(255*a))
def fitted(d,text,size,width):
 while size>=20:
  f=ImageFont.truetype(font,size)
  if d.textlength(text,font=f)<=width:return f
  size-=3
 raise ValueError('V8 text too wide')
p=Image.new('RGBA',(3470,420));panel=Image.new('RGBA',(3470,390))
d=ImageDraw.Draw(panel);d.rectangle((0,0,3469,389),fill=color('background',style['backgroundOpacity']),outline=color('accent',style['accentOpacity']),width=2)
top=ImageColor.getrgb(style['fill']);bot=tuple(round(c*r) for c,r in zip(top,(100/175,18/45,24/25)))
for y in range(390):
 u=y/389;rgb=tuple(round(a+(b-a)*u) for a,b in zip(top,bot));d.line((0,y,389,y),fill=(*rgb,round(255*style['opacity'])))
d.rectangle((0,0,389,389),outline=color('accent',style['accentOpacity']),width=3)
im=Image.open(logo).convert('RGBA');im=im.crop(im.getbbox());im.thumbnail((320,320),Image.Resampling.LANCZOS);panel.alpha_composite(im,((390-im.width)//2,(390-im.height)//2))
d.rectangle((390,215,3469,389),fill=color('background',style['backgroundOpacity']))
d.line((390,215,3469,215),fill=color('accent',style['accentOpacity']),width=4)
d.rectangle((390,222,418,384),fill=color('accent',style['accentOpacity']))
d.rectangle((3422,222,3465,384),fill=color('accent',style['accentOpacity']))
txt=cfg['text'].upper().split('\n',1)
if len(txt)==1:txt=txt[0].split(' • ',1)
d.text((455,108),txt[0],font=fitted(d,txt[0],155,2975),fill=color('text',style['textOpacity']),anchor='lm')
if len(txt)>1:d.text((455,303),txt[1],font=fitted(d,txt[1],96,2975),fill=color('text',style['textOpacity']),anchor='lm')
proc=subprocess.Popen(['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgba','-s','3470x420','-r','30','-i','pipe:0','-c:v','qtrle','-pix_fmt','argb','-threads','1',out],stdin=subprocess.PIPE)
def ease(t):return 1-(1-max(0,min(1,t)))**3
try:
 for n in range(duration):
  a=min(ease(n/16.5),ease((duration-n)/16.5))
  frame=p.copy();q=panel.copy();q.putalpha(q.getchannel('A').point(lambda v:round(v*a)));frame.alpha_composite(q,(0,round(30*(1-a))))
  proc.stdin.write(frame.tobytes())
 proc.stdin.close()
 if proc.wait():raise RuntimeError('V8 panel encoding failed')
finally:
 if proc.poll() is None:proc.kill();proc.wait()
