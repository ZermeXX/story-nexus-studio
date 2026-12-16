"""Physical integration test of the new reopen gate on the real renderer output.

Only copies of the synthetic fixture and draft are altered. No source or artifact
is modified by the gate; no new encoding, publication or production approval.
"""
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path.cwd()
INPUTS = ('project.json', 'master.wav', 'boundaries.json', 'art.json')
PACKAGE = ('histoviva-4k-draft.mp4', 'report.json', 'hcqs-technical-qc.json', 'ffprobe.json')


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def snapshot(inputs, draft):
    return {str(p): 'symlink:' + os.readlink(p) if p.is_symlink() else sha(p) if p.is_file() else None
            for p in [*(inputs / name for name in INPUTS), *(draft / name for name in PACKAGE)]}


def run(inputs, draft, expected):
    before = snapshot(inputs, draft)
    result = subprocess.run(['bun', str(ROOT / 'deployment/histoviva-long-reopen.ts'),
                             *(str(inputs / name) for name in INPUTS), str(draft)],
                            cwd=ROOT, text=True, capture_output=True, timeout=180)
    assert result.returncode == expected, (result.returncode, result.stdout, result.stderr)
    out = json.loads(result.stdout)
    assert out['production_ready'] is False and out['release_blocked'] is True
    assert out['package_verified'] is (expected != 3)
    assert before == snapshot(inputs, draft), 'reopen changed inputs or draft'
    return out


def change_json(path, change, reseal=False):
    data = json.loads(path.read_text())
    def compact(content):
        return json.dumps(content, ensure_ascii=False, separators=(',', ':')).encode()
    if reseal:
        assert hashlib.sha256(compact(data['content'])).hexdigest() == data['sha256']
    change(data)
    if reseal:
        data['sha256'] = hashlib.sha256(compact(data['content'])).hexdigest()
    path.write_bytes(compact(data))


def flip(path):
    with path.open('r+b') as f:
        offset = path.stat().st_size // 2
        f.seek(offset)
        byte = f.read(1)
        f.seek(offset)
        f.write(bytes([byte[0] ^ 1]))


def main():
    inputs, draft = ROOT / 'fixture', ROOT / 'evidence'
    baseline = snapshot(inputs, draft)
    good = run(inputs, draft, 2)
    receipt = json.loads((draft / 'hcqs-technical-qc.json').read_text())
    report = json.loads((draft / 'report.json').read_text())
    assert good['status'] == 'current_package_technical_blocked'
    assert good['frames'] == receipt['decoded_frames'] == 360
    assert good['input_binding'] == report['input_binding']
    assert good['media_sha256'] == receipt['sha256'] == sha(draft / PACKAGE[0])
    assert good['report_sha256'] == sha(draft / 'report.json')
    assert good['ffprobe_sha256'] == sha(draft / 'ffprobe.json')
    assert good['technical_qc']['report_sha256'] == sha(draft / 'hcqs-technical-qc.json')
    assert good['technical_qc']['blocked_checks'] == ['bitrate_in_range']
    assert good['technical_qc']['technical_profile_pass'] is False

    negatives = []
    with tempfile.TemporaryDirectory(prefix='nexus-reopen-test-') as temp:
        temp = Path(temp)
        def rejected(name, mutate, reason=None):
            a, b = temp / name / 'inputs', temp / name / 'draft'
            a.mkdir(parents=True); b.mkdir()
            for n in INPUTS: shutil.copyfile(inputs / n, a / n)
            for n in PACKAGE: shutil.copyfile(draft / n, b / n)
            mutate(a, b)
            out = run(a, b, 3)
            assert out['status'] == 'package_blocked' and out.get('error')
            if reason: assert reason in out['error'], (name, out)
            negatives.append({'case': name, 'exit_code': 3, 'error': out['error'], 'release_blocked': True})
            shutil.rmtree(a.parent)

        rejected('project_changed_same_revision', lambda a,b: change_json(a/'project.json', lambda d:d['content']['project'].update(name='Changed project snapshot'), True), 'stale')
        rejected('master_changed', lambda a,b: flip(a/'master.wav'), 'Master binding mismatch')
        rejected('boundary_changed', lambda a,b: change_json(a/'boundaries.json', lambda d:d['boundaries'][1].update(sample=193600)), 'stale')
        rejected('art_changed_resealed', lambda a,b: change_json(a/'art.json', lambda d:d['content']['assets'][0].update(name='changed.png'), True), 'stale')
        rejected('media_byte_changed', lambda a,b: flip(b/PACKAGE[0]), 'receipt media identity')
        rejected('receipt_missing', lambda a,b: (b/'hcqs-technical-qc.json').unlink())
        rejected('receipt_changed', lambda a,b: change_json(b/'hcqs-technical-qc.json', lambda d:d.update(production_ready=True)), 'invalid validator receipt')
        rejected('report_changed', lambda a,b: change_json(b/'report.json', lambda d:d.update(output_bytes=1)), 'Stored draft report')
        rejected('legacy_unbound', lambda a,b: change_json(b/'report.json', lambda d:d.pop('input_binding')), 'stale')
        rejected('forged_release', lambda a,b: change_json(b/'report.json', lambda d:d.update(production_ready=True)), 'stale')
        rejected('ffprobe_changed', lambda a,b: (b/'ffprobe.json').write_bytes((b/'ffprobe.json').read_bytes()+b'\n'), 'Stored draft report')
        def symlink(a,b):
            (b/'hcqs-technical-qc.json').unlink()
            (b/'hcqs-technical-qc.json').symlink_to(draft/'hcqs-technical-qc.json')
        rejected('receipt_symlink', symlink, 'non-regular')
        # Even a consistent reseal of non-measurement receipt fields must be compared
        # to actual validator output, not accepted just because stored SHA agrees.
        def resealed_receipt(a,b):
            p=b/'hcqs-technical-qc.json'
            change_json(p, lambda d:d['not_verified'].append('altered stored receipt'))
            change_json(b/'report.json', lambda d:d['technical_qc'].update(report_sha256=sha(p)))
        rejected('coordinated_receipt_reseal', resealed_receipt, 'Stored QC differs')

    assert baseline == snapshot(inputs, draft)
    assert not temp.exists()
    out={'schema':'histoviva-long-reopen-physical-v1','verified_draft':good,'negative_cases':negatives,'originals_unchanged':True,'test_temp_removed':True,'passed':True}
    (draft/'reopen-verification.json').write_text(json.dumps(out,indent=2)+'\n')
    # Synthetic inputs only; needed for independent reopening after CI exits.
    archived=draft/'reopen-inputs';archived.mkdir()
    for n in INPUTS: shutil.copyfile(inputs/n,archived/n)
    print('LONG_UHD_REOPEN_PHYSICAL_PASS',len(negatives),'negative cases')


if __name__ == '__main__':
    main()
