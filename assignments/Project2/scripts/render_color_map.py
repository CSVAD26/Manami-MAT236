#!/usr/bin/env python3
"""Render the production JavaScript color mapping as shareable PNG/SVG figures."""
import json
import os
from pathlib import Path
import subprocess

os.environ.setdefault('MPLCONFIGDIR', '/private/tmp/mat236-matplotlib')
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def main():
    data = json.loads(subprocess.check_output(['node', str(ROOT / 'scripts/sample_color_map.mjs')], text=True))
    background, text, muted = '#080d18', '#edf1f8', '#a7b3c7'
    plt.rcParams.update({'font.family':'DejaVu Sans', 'font.size':11, 'text.color':text,
        'axes.labelcolor':text, 'xtick.color':muted, 'ytick.color':muted, 'axes.edgecolor':muted})
    fig, ax = plt.subplots(figsize=(10, 6.5), facecolor=background)
    fig.subplots_adjust(left=.13, right=.95, top=.84, bottom=.18)
    ax.imshow(np.array(data['rows']), origin='lower', extent=(0,1,0,1), aspect='auto', interpolation='bilinear')
    ax.set_xlabel('Valence   /   negative  →  positive', labelpad=13)
    ax.set_ylabel('Energy   /   low  →  high', labelpad=13)
    ax.set_xticks([0,.25,.5,.75,1]); ax.set_yticks([0,.25,.5,.75,1])
    ax.tick_params(length=0, pad=8)
    for spine in ax.spines.values(): spine.set_visible(False)
    fig.text(.13,.885,'Valence × Energy', fontsize=24, weight='medium')
    output = ROOT / 'visualization'
    fig.savefig(output / 'color-map.png', dpi=180, facecolor=background)
    fig.savefig(output / 'color-map.svg', facecolor=background)
    plt.close(fig)
    print('Rendered visualization/color-map.png and color-map.svg from the JavaScript mapping.')


if __name__ == '__main__':
    main()
