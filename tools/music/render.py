"""Original instrumental scores for Tide Tycoon. Requires numpy and FFmpeg with libmp3lame."""

import math
import os
from pathlib import Path
import shutil
import subprocess

import numpy as np


HERE = Path(__file__).resolve().parent
WEB = HERE.parents[1] / 'web' / 'assets' / 'music'
SR = 48000
TAU = math.tau

# Each row gives the bass, its alternate note, then a close guitar voicing.
VOICINGS = {
    'F6':    'F2 C3 A3 D4 F4 C5',
    'Bb9':   'Bb2 F2 A3 D4 F4 C5',
    'Bb6':   'Bb2 F2 Bb3 D4 G4 F5',
    'Bbm6':  'Bb2 F2 Bb3 Db4 G4 F5',
    'Am7':   'A2 E2 A3 C4 G4 E5',
    'D7':    'D2 A2 A3 D4 F#4 C5',
    'Gm9':   'G2 D3 Bb3 D4 F4 A4',
    'C13':   'C2 G2 Bb3 E4 A4 D5',
    'C7':    'C2 G2 Bb3 E4 G4 C5',
    'F7':    'F2 C3 A3 Eb4 F4 C5',
    'D6':    'D2 A2 B3 D4 F#4 A4',
    'A/C#':  'C#2 A2 C#4 E4 A4 E5',
    'Bm7':   'B2 F#2 A3 D4 F#4 B4',
    'F#m7':  'F#2 C#3 A3 C#4 E4 A4',
    'F#7':   'F#2 C#3 A#3 C#4 E4 F#4',
    'G9':    'G2 D3 B3 D4 F#4 A4',
    'D/F#':  'F#2 D3 A3 D4 F#4 A4',
    'Em7':   'E2 B2 B3 D4 E4 G4',
    'A7':    'A2 E2 A3 C#4 G4 E5',
    'G6':    'G2 D3 B3 D4 E4 G4',
    'E7':    'E2 B2 B3 D4 G#4 B4',
}

# One bar per line, one token per eighth note. "-" ties, "." rests.
LOBBY = """
F6    . C5 A4 C5 F5 - E5 D5
Bb9   C5 - - A4 Bb4 D5 . C5
Am7   E5 - C5 A4 G4 - A4 C5
D7    D5 - - . . A4 C5 F#5
Gm9   G5 - F5 D5 . A4 Bb4 D5
C13   E5 - D5 - C5 . A4 G4
F6    F4 - A4 . C5 - D5 C5
C7    G4 - - . . E4 G4 Bb4
F6    A4 C5 . C5 F5 - A5 G5
Bb9   F5 - D5 C5 . Bb4 C5 D5
Am7   E5 - G5 E5 C5 - . A4
D7    A4 - F#4 A4 C5 - D5 E5
Gm9   D5 - Bb4 G4 A4 Bb4 D5 F5
C13   E5 - . D5 . C5 G4 E4
F6    F4 - - . A4 C5 D5 -
F7    C5 - Eb5 - - C5 . A4
Bb6   Bb4 - D5 - G5 F5 D5 C5
Bbm6  Db5 - F5 - - Db5 C5 Bb4
Am7   A4 C5 E5 - - G5 . E5
D7    F#5 - D5 C5 . A4 C5 D5
Gm9   F5 - . D5 Bb4 A4 G4 Bb4
C13   A4 - G4 . E4 - G4 E4
F6    F4 - . C5 A4 - . G4
C7    E4 - - . . G4 Bb4 C5
"""

MATCH = """
D6    F#4 A4 . B4 A4 - D5 -
A/C#  . C#5 E5 C#5 A4 - E4 -
Bm7   F#4 - B4 D5 . F#5 E5 D5
F#m7  C#5 A4 - . . E4 F#4 A4
G9    B4 - . A4 G4 B4 D5 -
D/F#  A4 - F#4 A4 . D5 F#5 A5
Em7   G5 - E5 D5 B4 D5 . E5
A7    C#5 - - A4 G4 E4 . A4
D6    F#4 A4 D5 . B4 - A4 D5
F#7   C#5 - A#4 C#5 . E5 F#5 -
Bm7   D5 F#5 . E5 D5 B4 A4 -
A7    C#5 - E5 - G5 . E5 C#5
G6    D5 - . B4 G4 A4 B4 D5
F#m7  E5 - C#5 A4 . F#4 A4 C#5
Em7   B4 E5 . D5 B4 - G4 B4
A7    A4 - - . . E4 G4 C#5
Bm7   D5 - - B4 . F#4 B4 -
F#m7  A4 C#5 - - . A4 E4 F#4
G9    G4 - A4 B4 D5 - . F#5
A7    E5 - . D5 C#5 A4 - .
Bm7   B4 - F#5 - F#5 E5 D5 B4
Em7   G4 - B4 E5 . G5 F#5 E5
E7    D5 B4 - G#4 B4 D5 E5 -
A7    C#5 - - . A4 E5 C#5 A4
D6    F#4 A4 . B4 A4 - D5 -
A/C#  . E5 C#5 E5 A5 - . E5
Bm7   F#5 D5 - B4 . A4 B4 D5
F#m7  E5 - - C#5 A4 . C#5 E5
G6    D5 - B4 A4 . G4 B4 D5
A7    E5 . C#5 E5 G5 - F#5 E5
D6    D5 - F#4 A4 . B4 A4 -
A7    E4 - - . . A4 G4 E4
"""


def midi(name):
    pitch = [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.index(name[0])]
    return 12 * (int(name[-1]) + 1) + pitch + ('#' in name) - ('b' in name)


def note(voice, key, length, detune=0):
    """Synthesize individual instruments with a distinct attack and decay for each partial."""
    tail = {'flute': .15, 'bass': .06, 'uke': .09, 'pad': .45}.get(voice, .36)
    t = np.arange(round((length + tail) * SR)) / SR
    freq = 440 * (2 ** ((key + detune / 100 - 69) / 12))
    phase = TAU * freq * t
    attack = .0028
    if voice == 'flute':
        # Tongued onset, delayed vibrato and soft airy overtones.
        depth = 1 - np.exp(-5*t)
        phase -= .17 * np.sin(TAU*5.35*t) * depth + .35*(1 - np.exp(-80*t))
        y = (np.sin(phase) + .12 * np.sin(2*phase) + .08*np.sin(3*phase)) * (1 - depth*.14)
        attack = .029
    elif voice == 'pad':
        y = (.5*np.sin(phase*1.002) + .5*np.sin(phase*.998) + .15*np.sin(2*phase))
        attack = .29
    elif voice == 'bass':
        phase += freq * .0025 * (1 - np.exp(-70*t))
        y = (np.sin(phase) + .37*np.sin(phase*2)*np.exp(-5*t)
             + .13*np.sin(phase*3)*np.exp(-19*t)) * np.exp(-1.65*t)
        attack = .006
    elif voice == 'uke':
        phase += freq * .0011 * (1 - np.exp(-85*t))
        y = sum(weight * np.sin(phase*h*math.sqrt(1+h*h*.00007)) *
                np.exp(-(4.9+h*1.55)*t)
                for h, weight in enumerate([1, .47, -.13, -.26, -.17, .075, .09], 1))
    elif voice == 'marimba':
        y = (np.sin(phase)*np.exp(-5*t) + .36*np.sin(phase*4.01)*np.exp(-24*t)
             + .17*np.sin(phase*9.7)*np.exp(-72*t))
    elif voice == 'pan':
        y = (np.sin(phase + 1.02*np.exp(-10*t)*np.sin(phase*2.009))*np.exp(-3.05*t)
             + .39*np.sin(phase*2.007)*np.exp(-6.5*t)
             + .18*np.sin(phase*4.136)*np.exp(-18*t))
    else:
        raise ValueError(voice)
    start = np.minimum(t/attack, 1)
    release = np.clip(1 - (t-length)/tail, 0, 1)
    return y * start * release**2


def drum(kind, rng):
    t = np.arange(round(.52 * SR))/SR
    noise = rng.standard_normal(t.shape)
    if kind == 'kick':
        phase = TAU * (64*t + 1.6*(1 - np.exp(-61*t)))
        y = np.sin(phase)*np.exp(-14*t) + .13*noise*np.exp(-320*t)
    elif kind == 'shaker':
        bright = np.diff(noise, prepend=0)
        y = bright * np.exp(-26*t) * (1 - np.exp(-115*t))
    elif kind == 'snap':
        ring = .6*np.sin(TAU*1690*t) + np.sin(TAU*835*t)
        y = .55*noise*np.exp(-35*t) + ring*np.exp(-80*t)
    else:
        freq = 221 if kind=='high' else 164
        phase = TAU * (freq*t + .28*(1 - np.exp(-88*t)))
        y = np.sin(phase)*np.exp(-19*t) + .3*np.sin(phase*1.58)*np.exp(-43*t)
    return y * np.minimum(t*900, 1)


class Band:
    def __init__(self, piece, bpm, sailing):
        self.bars = [bar.split() for bar in piece.strip().splitlines()]
        self.beat = 60 / bpm
        self.out = np.zeros((round(len(self.bars)*4*self.beat*SR), 2), dtype=np.float32)
        self.sailing = sailing
        self.rng = np.random.default_rng(66 if sailing else 27)
        self.drums = {k: drum(k, self.rng) for k in ['kick', 'shaker', 'snap', 'high', 'low']}

    def place(self, beat, sample, volume, pan):
        # Wrap tails across the loop boundary, including any early beat-one attacks.
        start = round((beat*self.beat + self.rng.uniform(-.006, .006))*SR) % len(self.out)
        gain = volume * self.rng.uniform(.94, 1.06)
        for ch, p in enumerate([-pan, pan]):
            x = sample * gain * math.sqrt(.5 + .5*p)
            n = min(len(x), len(self.out)-start)
            self.out[start:start+n, ch] += x[:n]
            self.out[:len(x)-n, ch] += x[n:]

    def play(self, beat, voice, key, duration, volume, pan):
        sound = note(voice, key, self.beat*duration, self.rng.uniform(-4, 4))
        self.place(beat, sound, volume, pan)

    def rhythm(self, i, chord):
        base = i*4
        root, fifth, *voicing = map(midi, VOICINGS[chord].split())
        bridge = 16 <= i < 24
        if self.sailing and not bridge:
            bass = [(0,root,1.25), (1.53,root+12,.32), (2,fifth,.81), (3.5,root,.38)]
            strums = [(.52,.8), (1,.52), (1.53,.92), (2.78,.68), (3.53,.95)]
        else:
            bass = [(0,root,1.31), (1.54,fifth,.36), (2,root,1.25)]
            strums = [(.05,.84), (.79,.59), (1.54,.99), (2.54,.66), (3.05,.70)]
        for beat, key, duration in bass:
            self.play(base+beat, 'bass', key, duration, .31 if duration>=.8 else .22, 0)
        for j, (beat, weight) in enumerate(strums):
            if bridge and j in (1,4):
                continue
            for f, key in enumerate(reversed(voicing) if j%2 else voicing):
                self.play(base+beat+.019*f, 'uke', key, .31, weight*.103, -.39)
        if i>=4:
            for j, key in enumerate(voicing[:3]):
                self.play(base, 'pad', key, 3.56, .034, -.69 + j*.67)
        # Mallet counterpoint leaves holes for the lead line.
        if (i//4)%2 or bridge:
            for j, step in enumerate([.27, 1.54, 2.03, 3.28]):
                key = voicing[[1,2,0,3][j]]
                self.play(base+step, 'marimba', key, .47, .088, .55)
        for beat in ([0,1.52,2,3.53] if self.sailing and not bridge else [0,2]):
            self.place(base+beat, self.drums['kick'], .31 if beat%1==0 else .19, 0)
        if i or self.sailing:
            for j in range(8):
                self.place(base+.5*j+.035*(j%2), self.drums['shaker'], .043 if j%2 else .022, .39)
        if self.sailing or i>=4:
            for beat in [1,3]:
                self.place(base+beat, self.drums['snap'], .096, -.17)
        if self.sailing or (i>1 and i%2):
            hits = ([1.25, 2.52, 3.51, 3.76] if i%4==3 else [.78, 2.53, 3.24])
            for j, beat in enumerate(hits):
                self.place(base+beat, self.drums[['high','low'][j%2]], .113, .28)

    def melody(self, i, line):
        assert len(line)==8, (i, line)
        voice = ('pan' if self.sailing else 'marimba')
        if (self.sailing and 16<=i<24) or (not self.sailing and 8<=i<16):
            voice = 'flute'
        for j, key in enumerate(line):
            if key in ['-', '.']:
                continue
            end = j+1
            while end<len(line) and line[end]=='-':
                end += 1
            beat = 4*i + .5*j + .035*(j%2)
            duration = (end-j)*.5 - .12
            volume = {'pan': .264, 'flute': .17, 'marimba': .37}[voice]
            self.play(beat, voice, midi(key), duration, volume*(.89 if j%2 else 1), .08)
            if i>=len(self.bars)-8 and j%2==0:
                self.play(beat+.03, 'flute', midi(key)-12, duration, .096, .21)

    def render(self):
        for i, (chord, *line) in enumerate(self.bars):
            self.rhythm(i, chord)
            self.melody(i, line)
        # Short, dark room. Circular convolution keeps the reverb through the seam.
        n = len(self.out)
        t = np.arange(int(SR*1.1))/SR
        mono = np.fft.rfft(np.mean(self.out, axis=1))
        for channel in range(2):
            ir = self.rng.normal(size=len(t))*np.exp(-6.4*t)*(t>.025)
            ir = np.convolve(ir, np.hanning(10), 'same')
            ir *= .12/np.linalg.norm(ir)
            self.out[:,channel] += np.fft.irfft(mono * np.fft.rfft(ir, n), n)
        self.out -= self.out.mean(axis=0)
        return .81*np.tanh(self.out * (.175/np.std(self.out)))


def export(name, samples):
    ffmpeg = os.environ.get('FFMPEG') or shutil.which('ffmpeg')
    if not ffmpeg:
        import imageio_ffmpeg
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    for directory, channels, bitrate in [(WEB, 2, '160k'), (HERE/'mini', 1, '40k')]:
        directory.mkdir(exist_ok=True, parents=True)
        path = directory / (name+'.mp3')
        rate = SR if channels==2 else SR//2
        subprocess.run([ffmpeg, '-hide_banner','-loglevel','error','-y',
                        '-f','f32le','-ar',str(SR),'-ac','2','-i','pipe:0',
                        '-ar',str(rate),'-ac',str(channels),'-codec:a','libmp3lame',
                        '-b:a',bitrate, '-write_xing', '1', str(path)],
                       input=samples.astype('<f4').tobytes(), check=True)
        pcm = subprocess.check_output([ffmpeg,'-loglevel','error','-i',str(path),
                                       '-f','f32le','pipe:1'])
        wav = np.frombuffer(pcm, dtype='<f4').reshape(-1, channels)
        peak, rms = abs(wav).max(), np.std(wav)
        assert len(wav)/rate == len(samples)/SR and peak<.98 and .08<rms<.24
        assert np.abs(wav[0]-wav[-1]).max()<.1
        print(path.name, rate, path.stat().st_size, 'bytes,', round(len(wav)/rate,2),
              's, peak', round(float(peak),3), 'rms', round(float(rms),3))


if __name__=='__main__':
    export('lobby', Band(LOBBY, 100, False).render())
    export('match', Band(MATCH, 112.5, True).render())
