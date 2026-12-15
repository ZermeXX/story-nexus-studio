import base64, hashlib, io, json, tarfile, urllib.request, urllib.parse
VERSION = "2.27.0"
NAME = "@zip.js/zip.js"
SHA = "2580ae0e4b057ed367d49abcbc7d40f1d556d08d"
def get(url, cap, body=None):
    req=urllib.request.Request(url,data=body,headers={"Accept":"application/json","Content-Type":"application/json","User-Agent":"nexus-readonly-package-audit"})
    with urllib.request.urlopen(req,timeout=20) as r:
        if urllib.parse.urlsplit(r.geturl()).hostname != urllib.parse.urlsplit(url).hostname:
            raise ValueError("unexpected redirect host")
        raw=r.read(cap+1)
        if len(raw)>cap: raise ValueError("response cap")
        return raw
def check(label, fn):
    try:
        print(label,json.dumps(fn(),sort_keys=True,separators=(",",":")),flush=True)
    except Exception as e:
        print(label+"_BLOCKED",type(e).__name__,flush=True)
def npm():
    m=json.loads(get("https://registry.npmjs.org/@zip.js%2fzip.js/latest", 262144))
    assert m["name"]==NAME and m["version"]==VERSION
    dist=m["dist"]
    url="https://registry.npmjs.org/@zip.js/zip.js/-/zip.js-"+VERSION+".tgz"
    assert dist["tarball"]==url
    raw=get(url, 8000000)
    actual="sha512-"+base64.b64encode(hashlib.sha512(raw).digest()).decode()
    assert actual==dist["integrity"]
    with tarfile.open(fileobj=io.BytesIO(raw),mode="r:gz") as archive:
        members={}
        total=0
        for item in archive:
            assert len(members)<3000 and item.name not in members
            assert item.name.startswith("package/") and ".." not in item.name.split("/")
            assert item.isfile() or item.isdir()
            total+=item.size
            assert total<=40000000
            members[item.name]=item
        def read(name):
            item=members["package/"+name]
            assert item.isfile() and item.size<=500000
            return archive.extractfile(item).read()
        pkg=json.loads(read("package.json"))
        assert pkg["name"]==NAME and pkg["version"]==VERSION
        source=json.loads(get("https://raw.githubusercontent.com/gildas-lormeau/zip.js/"+SHA+"/package.json", 500000))
        license_source=get("https://raw.githubusercontent.com/gildas-lormeau/zip.js/"+SHA+"/LICENSE", 500000)
        lifecycle={k:v for k,v in pkg.get("scripts",{}).items() if k in ("preinstall","install","postinstall","prepare","prepublish","prepublishOnly","prepack","postpack")}
        return {"version":m["version"],"integrity":actual,"bytes":len(raw),"gitHead":m.get("gitHead"),"gitHead_matches_tag":m.get("gitHead")==SHA,"license":pkg.get("license"),"license_matches_source":read("LICENSE")==license_source,"runtime_dependencies":pkg.get("dependencies",{}),"optional_dependencies":pkg.get("optionalDependencies",{}),"peer_dependencies":pkg.get("peerDependencies",{}),"lifecycle_scripts":lifecycle,"manifest_matches_source":pkg==source,"members":len(members),"unpacked_bytes":total,"attestations":bool(dist.get("attestations"))}
def osv():
    data=json.dumps({"package":{"name":NAME,"ecosystem":"npm"},"version":VERSION}).encode()
    j=json.loads(get("https://api.osv.dev/v1/query", 1000000,data))
    return {"ids":[v["id"] for v in j.get("vulns",[])]}
def ghsa():
    q=urllib.parse.urlencode({"ecosystem":"npm","affects":NAME+"@"+VERSION,"per_page":100})
    j=json.loads(get("https://api.github.com/advisories?"+q,1000000))
    assert isinstance(j,list)
    return {"ids":[v["ghsa_id"] for v in j],"possible_pagination":len(j)==100}
def nvd():
    q=urllib.parse.urlencode({"keywordSearch":"zip.js","resultsPerPage":100})
    j=json.loads(get("https://services.nvd.nist.gov/rest/json/cves/2.0?"+q,2000000))
    return {"keyword":"zip.js","total":j["totalResults"],"ids":[v["cve"]["id"] for v in j.get("vulnerabilities",[])],"note":"keyword search only; not exact package coverage"}
check("ZIP_NPM",npm)
check("ZIP_OSV",osv)
check("ZIP_GHSA",ghsa)
check("ZIP_NVD",nvd)
