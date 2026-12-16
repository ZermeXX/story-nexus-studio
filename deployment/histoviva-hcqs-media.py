"""Local-only, read-only technical HCQS media gate; never certifies a film for release."""
import argparse
import hashlib
import json
import stat
import subprocess
import sys
import threading
from fractions import Fraction
from pathlib import Path

FPS = 30
MAX_SECONDS = 1200
MAX_FRAMES = MAX_SECONDS * FPS
MAX_FILE_BYTES = MAX_SECONDS * 52_000_000 // 8 + 512 * 1024 * 1024
MIN_VIDEO_BPS, MAX_VIDEO_BPS = 35_000_000, 45_000_000
LOCAL = ['-protocol_whitelist', 'file,pipe']


def run(args, timeout=300):
    result = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, check=False, timeout=timeout)
    if result.returncode or result.stderr:
        raise ValueError('Local media tool failed: ' + args[0])
    return result.stdout


def inspect_packets(path, streams, expected_frames):
    """Bounded packet scan. PTS order is sorted because H.264 B-frames are reordered."""
    command = ['ffprobe', '-v', 'error', *LOCAL, '-i', str(path), '-show_packets',
               '-show_entries', 'packet=stream_index,pts,duration,size',
               '-of', 'compact=p=0:nk=0']
    groups = {streams[0]['index']: [], streams[1]['index']: []}
    limits = {streams[0]['index']: expected_frames, streams[1]['index']: MAX_SECONDS * 100 + 2}
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True) as proc:
        timer = threading.Timer(300, proc.kill)
        timer.start()
        try:
            for line in proc.stdout:
                if not line.strip():
                    continue
                fields = dict(part.split('=', 1) for part in line.strip().split('|') if '=' in part)
                index = int(fields['stream_index'])
                if index not in groups or len(groups[index]) >= limits[index]:
                    raise ValueError('Unexpected stream or packet count exceeds timeline limit')
                pts, duration, size = (int(fields[k]) for k in ('pts', 'duration', 'size'))
                if duration <= 0 or size <= 0:
                    raise ValueError('Invalid packet size or time interval')
                groups[index].append((pts, duration, size))
            if proc.wait() != 0:
                raise ValueError('Packet probe failed')
        finally:
            timer.cancel()
            if proc.poll() is None:
                proc.kill()
                proc.wait()
    v, a = (sorted(groups[s['index']]) for s in streams)
    if not v or not a:
        raise ValueError('Missing video or audio packets')
    vt, at = (Fraction(s['time_base']) for s in streams)
    video_clock = len(v) == expected_frames and all(
        pts * vt == Fraction(i, FPS) and duration * vt == Fraction(1, FPS)
        for i, (pts, duration, _) in enumerate(v))
    # AAC priming may start before zero. The presentation interval is [0, expected duration).
    audio_clock = a[0][0] * at <= 0 and a[0][0] * at >= Fraction(-2048, 48000)
    audio_clock = audio_clock and any(pts == 0 for pts, _, _ in a)
    audio_clock = audio_clock and all(x[0] + x[1] == y[0] for x, y in zip(a, a[1:]))
    audio_clock = audio_clock and (a[-1][0] + a[-1][1]) * at == Fraction(expected_frames, FPS)
    video_bytes = sum(size for _, _, size in v)
    span = (v[-1][0] + v[-1][1] - v[0][0]) * vt
    if span <= 0:
        raise ValueError('Invalid video presentation span')
    rate = Fraction(video_bytes * 8, 1) / span
    return dict(video_packets=len(v), audio_packets=len(a), video_payload_bytes=video_bytes,
                measured_video_bitrate_bps=float(rate), video_pts_cfr=video_clock,
                audio_pts_contiguous=audio_clock,
                bitrate_in_range=MIN_VIDEO_BPS <= rate <= MAX_VIDEO_BPS)


def verify(path, expected_frames):
    path = path.resolve(strict=True)
    before = path.stat()
    if not stat.S_ISREG(before.st_mode) or not 0 < before.st_size <= MAX_FILE_BYTES:
        raise ValueError('Expected bounded local regular media file')
    if not 1 <= expected_frames <= MAX_FRAMES:
        raise ValueError('Expected timeline frame count must be 1..36000')
    if path.suffix.lower() != '.mp4':
        raise ValueError('Expected local .mp4')
    with path.open('rb') as source:
        head = source.read(12)
    if len(head) != 12 or head[4:8] != b'ftyp':
        raise ValueError('Expected ISO BMFF file type box')
    probe = json.loads(run(['ffprobe', '-v', 'error', *LOCAL, '-i', str(path),
                            '-show_entries', 'stream=index,codec_type,codec_name,width,height,sample_aspect_ratio,color_space,color_primaries,color_transfer,avg_frame_rate,r_frame_rate,sample_rate,channels,channel_layout,duration,duration_ts,time_base:format=format_name:format_tags=major_brand,compatible_brands', '-of', 'json']))
    streams = probe['streams']
    videos, audios = ([s for s in streams if s.get('codec_type') == kind]
                      for kind in ('video', 'audio'))
    if len(streams) != 2 or len(videos) != 1 or len(audios) != 1:
        raise ValueError('Expected one video and one audio stream')
    v, a = videos[0], audios[0]
    if any(Fraction(s['duration']) <= 0 or Fraction(s['duration']) > MAX_SECONDS + 1 for s in (v, a)):
        raise ValueError('Media duration exceeds bounded local profile')
    expected = Fraction(expected_frames, FPS)
    tags = probe['format'].get('tags', {})
    brands = tags.get('major_brand', '') + tags.get('compatible_brands', '')
    valid_mp4 = 'mp4' in probe['format']['format_name'].split(',') and any(
        brand in brands for brand in ('isom', 'mp41', 'mp42', 'avc1', 'iso2'))
    checks = {
        'mp4_container': valid_mp4,
        'uhd_dimensions_sar': (v.get('width'), v.get('height'), v.get('sample_aspect_ratio')) == (3840, 2160, '1:1'),
        'h264': v.get('codec_name') == 'h264',
        'rec709_tags': all(v.get(k) == 'bt709' for k in ('color_space', 'color_primaries', 'color_transfer')),
        'declared_30fps': Fraction(v['avg_frame_rate']) == FPS and Fraction(v['r_frame_rate']) == FPS,
        'aac_48k_stereo': a.get('codec_name') == 'aac' and a.get('sample_rate') == '48000' and a.get('channels') == 2 and a.get('channel_layout') == 'stereo',
        'timeline_duration': Fraction(v['duration_ts']) * Fraction(v['time_base']) == expected and Fraction(a['duration_ts']) * Fraction(a['time_base']) == expected,
    }
    packets = inspect_packets(path, (v, a), expected_frames)
    checks.update({k: packets[k] for k in ('video_pts_cfr', 'audio_pts_contiguous', 'bitrate_in_range')})
    # Decode actual native-sized video and audio. No encoding, upscaling or filler.
    # Refuse huge/non-UHD frames before invoking the decoder.
    decoded = 0
    if checks['uhd_dimensions_sar'] and checks['h264'] and checks['aac_48k_stereo'] and checks['timeline_duration'] and packets['video_pts_cfr'] and packets['audio_pts_contiguous']:
        progress = run(['ffmpeg', '-v', 'error', '-xerror', '-nostdin', '-threads', '4',
                        *LOCAL, '-i', str(path), '-map', '0:v:0', '-map', '0:a:0',
                        '-fps_mode', 'passthrough', '-progress', 'pipe:1', '-nostats',
                        '-f', 'null', '-'], timeout=3*60*60)
        frames = [int(line.split('=', 1)[1]) for line in progress.decode().splitlines() if line.startswith('frame=')]
        decoded = frames[-1] if frames else 0
    checks['full_decode'] = decoded == expected_frames
    with path.open('rb') as source:
        sha = hashlib.file_digest(source, 'sha256').hexdigest()
    after = path.stat()
    if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        raise ValueError('File changed during inspection')
    passed = all(checks.values())
    return {'schema': 'histoviva-hcqs-technical-media-v1', 'status': 'technical_profile_pass' if passed else 'technical_profile_blocked',
            'technical_profile_pass': passed, 'production_ready': False,
            'blocked_checks': [k for k, ok in checks.items() if not ok], 'checks': checks,
            'expected_frames': expected_frames, 'decoded_frames': decoded, 'duration_seconds': float(expected),
            'file_bytes': before.st_size, 'sha256': sha, 'video_dimensions': [v.get('width'), v.get('height')],
            'video_codec': v.get('codec_name'), 'audio_codec': a.get('codec_name'), 'video_bitrate_target_bps': [MIN_VIDEO_BPS, MAX_VIDEO_BPS],
            'packet_measurements': packets,
            'not_verified': ['source native detail or provenance', 'calibrated color fidelity', 'human narration and semantic anchors',
                             'historical accuracy, rights, waveform continuity and manual QC', 'full HCQS-1.0 release readiness']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', type=Path)
    parser.add_argument('--expected-frames', type=int, required=True)
    args = parser.parse_args()
    try:
        report = verify(args.file, args.expected_frames)
        print(json.dumps(report, indent=2))
        return 0 if report['technical_profile_pass'] else 2
    except (OSError, ValueError, KeyError, TypeError, ZeroDivisionError, subprocess.SubprocessError) as error:
        print(json.dumps({'schema': 'histoviva-hcqs-technical-media-v1',
                          'status': 'technical_profile_blocked', 'technical_profile_pass': False,
                          'production_ready': False, 'error': str(error)[:300]}, indent=2))
        return 2

if __name__ == '__main__':
    sys.exit(main())
