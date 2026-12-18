#!/usr/bin/env python3
"""Draws Tijori's icon themes: one safe, dressed in six metals.

Writes, per theme:
  assets/icons/<id>-mark.png            384 in-app brand mark (safe fills more of it)
  modules/sms-reader/android/src/main/res/drawable-nodpi/tijori_icon_<id>_fg.png   adaptive foreground (the background is transparent: just the safe)
  modules/sms-reader/android/src/main/res/mipmap-nodpi/tijori_icon_<id>.png                  pre-Android-8 icon
The default theme also becomes assets/icon.png, adaptive-icon.png, adaptive-icon-bg.png and brand-mark.png.

Needs rsvg-convert and Pillow. Run from apps/mobile:  python3 scripts/app-icons.py
"""
import math
import os
import subprocess
import sys
import tempfile

from PIL import Image

DEFAULT = 'gold'

# Each metal is five stops from light to dark: highlight, light, mid, shade, deep.
GOLD = ['#FFF6D2', '#F7D77C', '#D9A63A', '#A06A16', '#5E3A08']
BRIGHT_GOLD = ['#FFFBE6', '#FFE79A', '#E9BB4C', '#B07A1E', '#6A430C']
ROSE = ['#FFF0EA', '#F5C2AE', '#D98E74', '#A85C47', '#5E2C22']
PLATINUM = ['#FFFFFF', '#E6EAF0', '#B9C0CB', '#7E8794', '#3E4550']
STEEL_DARK = ['#6B6F78', '#3A3D44', '#24262B', '#15161A', '#08090B']

THEMES = {
    'gold': dict(glints=True, name='Solid Gold', bg=('#2A1E0C', '#0B0703'), glow='#E9B850', body=GOLD, trim=BRIGHT_GOLD, edge='#3A2405', face='#0E0B08', numeral='#F3D58A', brushed=0.22, sheen=0.55),
    'emerald': dict(name='Emerald', bg=('#24493A', '#0B1A14'), glow='#5FA884', body=['#8DB8A2', '#4E8268', '#2E5D47', '#1B3D2E', '#0B1F17'], trim=GOLD, edge='#06120C', face='#0D0F0E', numeral='#EDE3C4', brushed=0.14, sheen=0.25),
    'rose': dict(glints=True, name='Rose Gold', bg=('#4A2630', '#170A0E'), glow='#F1A58E', body=ROSE, trim=['#FFF4EE', '#FAD3C3', '#E2A189', '#B06A53', '#63322A'], edge='#3D1A14', face='#120C0C', numeral='#F8D9CC', brushed=0.2, sheen=0.5),
    'platinum': dict(glints=True, name='Platinum', bg=('#25303F', '#090D14'), glow='#AFC3DD', body=PLATINUM, trim=GOLD, edge='#20262F', face='#0B0D11', numeral='#E9EDF3', brushed=0.26, sheen=0.5),
    'midnight': dict(name='Midnight', bg=('#1A1A1F', '#040405'), glow='#C9A24A', body=STEEL_DARK, trim=BRIGHT_GOLD, edge='#000000', face='#050506', numeral='#E8C877', brushed=0.12, sheen=0.22),
    'royal': dict(name='Royal', bg=('#4A0E1C', '#160307'), glow='#E25A5A', body=['#E58B8B', '#B23A44', '#7E1A28', '#52101A', '#28060C'], trim=BRIGHT_GOLD, edge='#1A0306', face='#0E0708', numeral='#F2D48A', brushed=0.12, sheen=0.3),
}


def stops(cols, offs=(0, 0.22, 0.5, 0.78, 1)):
    return ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in zip(offs, cols))


def defs(t):
    b, m = t['body'], t['trim']
    return f'''
  <radialGradient id="bg" cx="0.5" cy="0.38" r="0.78">
    <stop offset="0" stop-color="{t['bg'][0]}"/><stop offset="1" stop-color="{t['bg'][1]}"/>
  </radialGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="{t['glow']}" stop-opacity="0.38"/><stop offset="0.6" stop-color="{t['glow']}" stop-opacity="0.08"/><stop offset="1" stop-color="{t['glow']}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="body" x1="0" y1="0" x2="1" y2="1">{stops([b[1], b[2], b[2], b[3], b[4]], (0, 0.3, 0.55, 0.85, 1))}</linearGradient>
  <linearGradient id="door" x1="0.1" y1="0" x2="0.9" y2="1">{stops([b[0], b[1], b[2], b[3], b[3]], (0, 0.18, 0.5, 0.88, 1))}</linearGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">{stops([b[0], b[1], b[3], b[4], b[4]])}</linearGradient>
  <linearGradient id="rimIn" x1="1" y1="1" x2="0" y2="0">{stops([b[0], b[1], b[3], b[4], b[4]])}</linearGradient>
  <linearGradient id="trim" x1="0" y1="0" x2="1" y2="1">{stops(m)}</linearGradient>
  <linearGradient id="trimV" x1="0" y1="0" x2="1" y2="0">{stops([m[3], m[1], m[0], m[2], m[4]], (0, 0.25, 0.45, 0.7, 1))}</linearGradient>
  <linearGradient id="trimH" x1="0" y1="0" x2="0" y2="1">{stops([m[0], m[1], m[2], m[3], m[4]], (0, 0.2, 0.5, 0.8, 1))}</linearGradient>
  <radialGradient id="ball" cx="0.36" cy="0.3" r="0.75">{stops([m[0], m[1], m[2], m[3], m[4]], (0, 0.18, 0.5, 0.8, 1))}</radialGradient>
  <radialGradient id="knob" cx="0.38" cy="0.32" r="0.8">{stops([m[0], m[1], m[2], m[3], m[4]], (0, 0.25, 0.55, 0.85, 1))}</radialGradient>
  <radialGradient id="face" cx="0.45" cy="0.38" r="0.7">
    <stop offset="0" stop-color="#2A2826"/><stop offset="0.7" stop-color="{t['face']}"/><stop offset="1" stop-color="#000"/>
  </radialGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0.18" stop-color="#fff" stop-opacity="0"/><stop offset="0.3" stop-color="#fff" stop-opacity="{t['sheen']}"/>
    <stop offset="0.36" stop-color="#fff" stop-opacity="0"/><stop offset="0.42" stop-color="#fff" stop-opacity="{t['sheen'] * 0.45:.3f}"/><stop offset="0.47" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="env" x1="0" y1="0" x2="0.25" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.28" stop-color="#fff" stop-opacity="0.08"/>
    <stop offset="0.52" stop-color="#000" stop-opacity="0.5"/><stop offset="0.6" stop-color="#000" stop-opacity="0.15"/>
    <stop offset="0.78" stop-color="#fff" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/>
  </linearGradient>
  <linearGradient id="recess" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="0.12" stop-color="#000" stop-opacity="0"/>
    <stop offset="0.9" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.3"/>
  </linearGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.04"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <filter id="brushed" x="0" y="0" width="1" height="1">
    <feTurbulence type="fractalNoise" baseFrequency="0.0025 0.55" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.62"/>
  </filter>
  <filter id="grain" x="0" y="0" width="1" height="1">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="3" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 -0.42"/>
  </filter>
  <filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="26"/></filter>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="drop" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#000" flood-opacity="0.55"/></filter>
  <clipPath id="bodyClip"><rect x="-300" y="-300" width="600" height="600" rx="118"/></clipPath>
'''


def bolt(x, y, r=13):
    return f'''<g transform="translate({x},{y})" filter="url(#drop)"><circle r="{r}" fill="url(#ball)"/><circle r="{r}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="1.5"/>
    <path d="M{-r*0.62},{r*0.2} L{r*0.62},{-r*0.2}" stroke="#000" stroke-opacity="0.35" stroke-width="2.4" stroke-linecap="round"/></g>'''


def hinge(y):
    # A barrel on the left edge with its leaf screwed to the door.
    return f'''<g transform="translate(-300,{y})" filter="url(#drop)">
    <rect x="6" y="-34" width="44" height="68" rx="7" fill="url(#trim)" stroke="#000" stroke-opacity="0.35" stroke-width="1.5"/>
    <circle cx="34" cy="-17" r="4.5" fill="#000" fill-opacity="0.45"/><circle cx="34" cy="17" r="4.5" fill="#000" fill-opacity="0.45"/>
    <rect x="-24" y="-44" width="30" height="88" rx="14" fill="url(#trimV)" stroke="#000" stroke-opacity="0.4" stroke-width="1.5"/>
    <rect x="-24" y="-2.5" width="30" height="5" fill="#000" fill-opacity="0.35"/>
    <rect x="-18" y="-40" width="6" height="80" rx="3" fill="#fff" fill-opacity="0.35"/></g>'''


def dial(t, cx, cy, R=132, simple=False):
    out = [f'<g transform="translate({cx},{cy})">']
    out.append(f'<circle r="{R + 16}" fill="#000" fill-opacity="0.45" filter="url(#soft)" transform="translate(0,10)"/>')
    out.append(f'<circle r="{R + 12}" fill="url(#trim)"/><circle r="{R + 12}" fill="none" stroke="#000" stroke-opacity="0.4" stroke-width="2"/>')
    out.append(f'<circle r="{R}" fill="url(#rimIn)"/>')
    out.append(f'<circle r="{R - 10}" fill="url(#face)"/>')
    for i in range(0, 100, 5 if simple else 1):
        a = math.radians(i * 3.6 - 90)
        long = i % 10 == 0
        mid = i % 5 == 0
        r1 = R - 14
        r2 = r1 - (22 if long else 14 if mid else 9)
        w = (6 if long else 3.5) if simple else 3.2 if long else 2 if mid else 1.3
        out.append(f'<line x1="{r1 * math.cos(a):.1f}" y1="{r1 * math.sin(a):.1f}" x2="{r2 * math.cos(a):.1f}" y2="{r2 * math.sin(a):.1f}" stroke="{t["numeral"]}" stroke-opacity="{1 if long else 0.85}" stroke-width="{w}"/>')
    # Numbers are lost at launcher size, so the simple dial has only bold ticks.
    for i in range(0, 0 if simple else 100, 10):
        a = math.radians(i * 3.6 - 90)
        r = R - 52
        x, y = r * math.cos(a), r * math.sin(a)
        out.append(f'<text x="{x:.1f}" y="{y:.1f}" transform="rotate({i * 3.6:.1f} {x:.1f} {y:.1f})" font-family="DejaVu Sans" font-weight="bold" font-size="19" fill="{t["numeral"]}" text-anchor="middle" dominant-baseline="central">{i}</text>')
    # Knurled grip, then the polished knob.
    kr = R * (0.52 if simple else 0.47)
    out.append(f'<circle r="{kr + 10}" fill="#000" fill-opacity="0.6" filter="url(#soft)" transform="translate(0,6)"/>')
    out.append(f'<circle r="{kr + 6}" fill="url(#trimV)"/>')
    for i in range(72):
        a = math.radians(i * 5)
        out.append(f'<line x1="{(kr + 6) * math.cos(a):.1f}" y1="{(kr + 6) * math.sin(a):.1f}" x2="{(kr - 2) * math.cos(a):.1f}" y2="{(kr - 2) * math.sin(a):.1f}" stroke="#000" stroke-opacity="0.38" stroke-width="2"/>')
    out.append(f'<circle r="{kr - 4}" fill="url(#knob)"/><circle r="{kr - 4}" fill="none" stroke="#000" stroke-opacity="0.3" stroke-width="1.5"/>')
    out.append(f'<circle r="{kr * 0.55}" fill="none" stroke="#000" stroke-opacity="0.18" stroke-width="2"/><circle r="{kr * 0.55}" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="1.2" transform="translate(-1,-1)"/>')
    out.append(f'<ellipse cx="{-kr * 0.3:.1f}" cy="{-kr * 0.38:.1f}" rx="{kr * 0.42:.1f}" ry="{kr * 0.22:.1f}" fill="#fff" fill-opacity="0.45" transform="rotate(-30 {-kr * 0.3:.1f} {-kr * 0.38:.1f})"/>')
    # Glass over the face.
    out.append(f'<circle r="{R - 10}" fill="url(#glass)"/>')
    # Index mark above the dial.
    out.append(f'<path d="M-11,{-R - 34} L11,{-R - 34} L0,{-R - 18} Z" fill="url(#trim)" stroke="#000" stroke-opacity="0.35" stroke-width="1.2"/>')
    out.append('</g>')
    return ''.join(out)


def handle(cx, cy, k=1.0):
    # A spoked wheel: three polished spokes with ball ends.
    out = [f'<g transform="translate({cx},{cy}) scale({k})">', '<g transform="translate(0,9)" opacity="0.55" filter="url(#soft)"><circle r="30" fill="#000"/>']
    for k in range(3):
        a = math.radians(k * 120 - 90)
        out.append(f'<line x1="0" y1="0" x2="{56 * math.cos(a):.1f}" y2="{56 * math.sin(a):.1f}" stroke="#000" stroke-width="18" stroke-linecap="round"/><circle cx="{62 * math.cos(a):.1f}" cy="{62 * math.sin(a):.1f}" r="17" fill="#000"/>')
    out.append('</g>')
    for k in range(3):
        a = math.radians(k * 120 - 90)
        x, y = 56 * math.cos(a), 56 * math.sin(a)
        out.append(f'<line x1="0" y1="0" x2="{x:.1f}" y2="{y:.1f}" stroke="#000" stroke-opacity="0.45" stroke-width="19" stroke-linecap="round"/>')
        out.append(f'<line x1="0" y1="0" x2="{x:.1f}" y2="{y:.1f}" stroke="url(#trimH)" stroke-width="15" stroke-linecap="round"/>')
        out.append(f'<line x1="{-3 * math.sin(a):.1f}" y1="{3 * math.cos(a) - 2:.1f}" x2="{x - 3 * math.sin(a):.1f}" y2="{y + 3 * math.cos(a) - 2:.1f}" stroke="#fff" stroke-opacity="0.35" stroke-width="3" stroke-linecap="round"/>')
    for k in range(3):
        a = math.radians(k * 120 - 90)
        x, y = 62 * math.cos(a), 62 * math.sin(a)
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="18" fill="url(#ball)" stroke="#000" stroke-opacity="0.35" stroke-width="1.5"/>')
    out.append('<circle r="30" fill="url(#knob)" stroke="#000" stroke-opacity="0.4" stroke-width="1.5"/><circle r="12" fill="url(#trimV)" stroke="#000" stroke-opacity="0.4" stroke-width="1.2"/>')
    out.append('<ellipse cx="-9" cy="-12" rx="11" ry="6" fill="#fff" fill-opacity="0.45" transform="rotate(-30 -9 -12)"/>')
    out.append('</g>')
    return ''.join(out)


def glint(x, y, r):
    # A four-point star of light where polished metal catches the lamp.
    return f'''<g transform="translate({x},{y})" opacity="0.95"><circle r="{r * 0.5}" fill="#fff" opacity="0.5" filter="url(#soft)"/>
    <path d="M0,{-r} Q{r * 0.08},{-r * 0.08} {r},0 Q{r * 0.08},{r * 0.08} 0,{r} Q{-r * 0.08},{r * 0.08} {-r},0 Q{-r * 0.08},{-r * 0.08} 0,{-r} Z" fill="#fff"/></g>'''


def safe(t, simple=False):
    """The safe, drawn around (0,0) with a 600 wide body. Simple: fewer, bigger parts for launcher size."""
    s = ['<g>']
    s.append('<rect x="-290" y="-262" width="580" height="590" rx="120" fill="#000" fill-opacity="0.45" filter="url(#shadow)"/>')
    # Feet.
    s.append('<rect x="-230" y="282" width="78" height="34" rx="9" fill="url(#trimH)" stroke="#000" stroke-opacity="0.45" stroke-width="2"/>')
    s.append('<rect x="152" y="282" width="78" height="34" rx="9" fill="url(#trimH)" stroke="#000" stroke-opacity="0.45" stroke-width="2"/>')
    # Body and its rolled rim.
    s.append(f'<rect x="-300" y="-300" width="600" height="600" rx="118" fill="url(#rim)"/>')
    s.append(f'<rect x="-300" y="-300" width="600" height="600" rx="118" fill="none" stroke="{t["edge"]}" stroke-width="5"/>')
    s.append('<rect x="-284" y="-284" width="568" height="568" rx="104" fill="url(#body)"/>')
    # Door: raised panel with a dark seam round it.
    s.append('<rect x="-256" y="-256" width="512" height="512" rx="82" fill="#000" fill-opacity="0.55"/>')
    s.append('<rect x="-250" y="-250" width="500" height="500" rx="78" fill="url(#rimIn)"/>')
    s.append('<rect x="-242" y="-242" width="484" height="484" rx="72" fill="url(#door)"/>')
    # Brushed metal and fine grain, clipped to the body.
    s.append(f'<g clip-path="url(#bodyClip)" style="mix-blend-mode:overlay"><rect x="-300" y="-300" width="600" height="600" filter="url(#brushed)" opacity="{t["brushed"]}"/></g>')
    s.append('<g clip-path="url(#bodyClip)" style="mix-blend-mode:soft-light"><rect x="-300" y="-300" width="600" height="600" filter="url(#grain)" opacity="0.25"/></g>')
    # Polished metal mirrors the room: light above, a dark horizon, a lit floor.
    s.append(f'<g clip-path="url(#bodyClip)" style="mix-blend-mode:soft-light"><rect x="-300" y="-300" width="600" height="600" fill="url(#env)" opacity="{t.get("env", 0.9)}"/></g>')
    s.append('<rect x="-242" y="-242" width="484" height="484" rx="72" fill="url(#recess)"/>')
    # A sweep of reflected light across the metal.
    s.append('<g clip-path="url(#bodyClip)"><rect x="-300" y="-300" width="600" height="600" fill="url(#sheen)"/></g>')
    # Top edge catches the light.
    s.append('<path d="M-182,-296 L182,-296" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>')
    s.append('<path d="M-150,-246 L150,-246" stroke="#fff" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>')
    for x, y in ((-206, -206), (206, -206), (-206, 206), (206, 206)):
        s.append(bolt(x, y))
    s.append(hinge(-150))
    s.append(hinge(150))
    if simple:
        s.append(dial(t, -68, 6, R=148, simple=True))
        s.append(handle(178, 6, 1.1))
    else:
        s.append(dial(t, -52, 6))
        s.append(handle(170, 6))
    if t.get('glints') and not simple:
        s.append(glint(238, -262, 34) + glint(-148, -96, 20))
    s.append('</g>')
    return ''.join(s)


def bleed(t):
    """The safe's door filling the whole icon: metal to every edge, so the launcher's own shape is the safe. No clear pixels."""
    k = 1.06
    s = ['<rect width="1024" height="1024" fill="url(#rim)"/>', '<rect x="14" y="14" width="996" height="996" fill="url(#body)"/>']
    s.append(f'<g transform="translate(512,512) scale({k})">')
    s.append('<rect x="-256" y="-256" width="512" height="512" rx="82" fill="#000" fill-opacity="0.55"/>')
    s.append('<rect x="-250" y="-250" width="500" height="500" rx="78" fill="url(#rimIn)"/>')
    s.append('<rect x="-242" y="-242" width="484" height="484" rx="72" fill="url(#door)"/>')
    s.append('</g>')
    s.append(f'<g style="mix-blend-mode:overlay"><rect width="1024" height="1024" filter="url(#brushed)" opacity="{t["brushed"]}"/></g>')
    s.append(f'<g style="mix-blend-mode:soft-light"><rect width="1024" height="1024" fill="url(#env)" opacity="{t.get("env", 0.9)}"/></g>')
    s.append('<rect width="1024" height="1024" fill="url(#sheen)"/>')
    s.append(f'<g transform="translate(512,512) scale({k})">')
    s.append('<rect x="-242" y="-242" width="484" height="484" rx="72" fill="url(#recess)"/>')
    s.append('<path d="M-150,-246 L150,-246" stroke="#fff" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>')
    for x, y in ((-200, -200), (200, -200), (-200, 200), (200, 200)):
        s.append(bolt(x, y, 15))
    s.append(dial(t, -70, 0, R=146, simple=True))
    s.append(handle(160, 0, 1.0))
    s.append('</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs>{defs(t)}</defs>{"".join(s)}</svg>'


def background(t, size=1024):
    return f'''<rect width="{size}" height="{size}" fill="url(#bg)"/>
  <circle cx="{size / 2}" cy="{size * 0.46}" r="{size * 0.52}" fill="url(#glow)"/>
  <rect width="{size}" height="{size}" filter="url(#grain)" opacity="0.08"/>'''


def svg(t, scale, with_bg=True, with_safe=True, dy=0, simple=False):
    body = safe(t, simple) if with_safe else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs>{defs(t)}</defs>
  {background(t) if with_bg else ''}
  <g transform="translate(512,{512 + dy}) scale({scale})">{body}</g></svg>'''


def render(src, out, size):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(src)
        path = f.name
    tmp = out + '.tmp.png'
    subprocess.run(['rsvg-convert', '-w', '1024', '-h', '1024', path, '-o', tmp], check=True)
    os.unlink(path)
    im = Image.open(tmp).convert('RGBA')
    os.unlink(tmp)
    if size != 1024:
        im = im.resize((size, size), Image.LANCZOS)
    im.save(out)


ADAPTIVE = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/tijori_icon_{id}_fg"/>
  <foreground android:drawable="@drawable/tijori_icon_{id}_fg"/>
</adaptive-icon>
'''


def main():
    only = sys.argv[1:] or list(THEMES)
    res = 'modules/sms-reader/android/src/main/res'
    for d in ('assets/icons', f'{res}/drawable-nodpi', f'{res}/mipmap-nodpi', f'{res}/mipmap-anydpi-v26'):
        os.makedirs(d, exist_ok=True)
    for tid in only:
        t = THEMES[tid]
        full = os.path.join(tempfile.gettempdir(), f'tijori-icon-{tid}.png')
        render(svg(t, 1.5, with_bg=False, dy=-22), full, 1024)
        render(svg(t, 1.5, with_bg=False, dy=-22), f'assets/icons/{tid}-mark.png', 384)
        # Adaptive: launchers show the middle 72 of 108 units, and may mask it to a circle.
        # Full bleed: launchers cut the icon to their own shape and fill clear parts (black or white), so leave none.
        render(bleed(t), f'{res}/drawable-nodpi/tijori_icon_{tid}_fg.png', 432)
        Image.open(f'{res}/drawable-nodpi/tijori_icon_{tid}_fg.png').convert('RGB').save(f'{res}/drawable-nodpi/tijori_icon_{tid}_fg.png')
        small = os.path.join(tempfile.gettempdir(), f'tijori-icon-{tid}-simple.png')
        render(svg(t, 1.5, with_bg=False, dy=-22, simple=True), small, 1024)
        Image.open(small).resize((384, 384), Image.LANCZOS).save(f'{res}/mipmap-nodpi/tijori_icon_{tid}.png')
        with open(f'{res}/mipmap-anydpi-v26/tijori_icon_{tid}.xml', 'w') as f:
            f.write(ADAPTIVE.format(id=tid))
        if tid == DEFAULT:
            Image.open(full).save('assets/icon.png')
            Image.open(f'assets/icons/{tid}-mark.png').save('assets/brand-mark.png')
            render(bleed(t), 'assets/adaptive-icon.png', 1024)
        print('drew', tid)


if __name__ == '__main__':
    main()
