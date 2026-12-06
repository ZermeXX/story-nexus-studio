import zipfile, pathlib, sys
p=pathlib.Path('deployment/premium_neon_installer_v1_2.zip')
d=pathlib.Path('/tmp/neon'); d.mkdir(exist_ok=True)
with zipfile.ZipFile(p) as z:
    for n in ['install_premium_neon.py','premium-neon.css','story_nexus_premium_neon_v1.zip','story_nexus_v9_assets.zip']:
        (d/n).write_bytes(z.read(n))
sys.path.insert(0,str(d))
import install_premium_neon as i
assets=i.load_assets(d)
out=pathlib.Path('public/premium-neon'); out.mkdir(parents=True,exist_ok=True)
for n,b in assets.items(): (out/n).write_bytes(b)
# Resolve original artwork by actual installer filenames, never invent URLs.
import json, re
names=list(assets)
print('Original PNG inventory:',json.dumps(names))
icons={'verbaflow':'script.png','voice':'voice.png','art':'ai-generation.png','combine':'montage.png','loop':'ambient.png','thumb':'thumbnails.png','seo':'seo.png'}
manifest={k:{'icon':v,'hero':f'approved/banner-{k}.webp'} for k,v in icons.items()}
manifest['background']='light_waves.png'
assert all(n in assets for n in [*icons.values(),'banner_script.png','light_waves.png','shorts.png','templates.png','projects.png']), 'Original artwork missing'
import hashlib
approved_hashes={
    'verbaflow':'549e7fb54286b4c0b570b7596454d07258320a0130ba796f4c00b1a16021cbae',
    'voice':'5839d1d4678b5f936464c9c90dc58ca0285865b6437565cf09786b42306c3728',
    'art':'d38bb88581451da573e4e9c281d334db3dc909d84bec63ccf458d427b2e607d0',
    'combine':'45f79a5db0a43bfaa272e401631ceff2e8b258b7f2d94e3b5d42d070b5a09589',
    'loop':'e205f92aed7af10152af7d0e914025a54782a46cce00d151cc8322bb507ebac0',
    'thumb':'71196141aa99872b1ddf7de39938173f881f681fe607a0061f9cf302fb3a966e',
    'seo':'13df6ed1accad0f64f14dd4d2bc3c261df52ce072f82b799637cdb69765aeb07'}
for k,expected in approved_hashes.items():
    file=out/manifest[k]['hero']
    assert file.is_file() and hashlib.sha256(file.read_bytes()).hexdigest()==expected, f'Approved artwork mismatch: {k}'
print('Seven approved banner hashes verified')
(out/'dashboard-assets.json').write_text(json.dumps(manifest))
print('Original dashboard assets:',json.dumps(manifest))
editor=pathlib.Path(i.EDITOR)
source=editor.read_text()
# AppShell owns navigation; legacy installer must not rewrite JSX.
if "import './premium-neon.css';" not in source:
    editor.write_text("import './premium-neon.css';\n"+source)
editor.with_name('premium-neon.css').write_bytes((d/'premium-neon.css').read_bytes()+b'\n'+pathlib.Path('deployment/premium-neon-layout.css').read_bytes())
