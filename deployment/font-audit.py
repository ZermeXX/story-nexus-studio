import hashlib, json, pathlib, urllib.request, urllib.parse
from fontTools.ttLib import TTFont
root=pathlib.Path("font-audit")
root.mkdir(exist_ok=True)
inventory=json.loads(pathlib.Path("deployment/font-inventory.json").read_text())
report=[]
css=[]
for family in inventory["families"]:
    weights=[400] if family["requested"]=="regular" else list(map(int,family["requested"].split("@")[1].split(";")))
    covered=set()
    for entry in family["files"]:
        path=entry["path"]
        if not path.endswith((".ttf","OFL.txt","LICENSE.txt")): continue
        if path.endswith(".ttf") and "italic" in path.lower(): continue
        url="https://raw.githubusercontent.com/google/fonts/"+inventory["revision"]+"/"+urllib.parse.quote(path)
        with urllib.request.urlopen(url,timeout=60) as response:
            data=response.read(20000000)
        assert len(data)==entry["size"],path
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==entry["git_blob_sha"],path
        dest=root/path
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(data)
        item={"path":path,"sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data)}
        if path.endswith(".ttf"):
            font=TTFont(dest)
            axes={a.axisTag:[a.minValue,a.maxValue] for a in font["fvar"].axes} if "fvar" in font else {}
            weight=font["OS/2"].usWeightClass
            available=[w for w in weights if (axes["wght"][0]<=w<=axes["wght"][1] if "wght" in axes else w==weight)]
            cmap=font.getBestCmap()
            item.update(axes=axes,weight=weight,requested_covered=available,cyrillic_missing=[c for c in "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюяІіЇїЄєҐґ" if ord(c) not in cmap])
            covered.update(available)
            if available:
                for w in available:
                    css.append("@font-face { font-family: "+json.dumps(family["name"])+"; font-style: normal; font-weight: "+str(w)+"; font-display: swap; src: url("+json.dumps("./"+path)+") format('truetype'); }")
            font.close()
        report.append(item)
    assert covered==set(weights),(family["name"],covered,weights)
(root/"fonts.css").write_text("\n".join(css))
(root/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
