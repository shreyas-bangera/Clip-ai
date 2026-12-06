import type { Caption, Look, Options } from '../../types';

export function narrationSpeed(voiceSeconds: number, clipSeconds: number) {
  return Math.max(0.84, voiceSeconds / Math.max(0.1, clipSeconds - 0.4));
}

export function tempo(speed: number): string {
  if (speed <= 2) return 'atempo=' + speed.toFixed(5);
  return 'atempo=2,' + tempo(speed / 2);
}

/**
 * Colour grades for each edit look. They run on every 1080 × 1920 frame on a phone, so they use only
 * lookup-table filters (eq, lutyuv). RGB filters such as colorbalance or vignette were 5–12x slower.
 */
const grades: Record<Look, string> = {
  Clean: '',
  // Soft, bright and rosy: slightly lifted, gentler contrast and a pink-warm chroma shift.
  Romantic: ",eq=brightness=0.02:contrast=0.96:saturation=1.1,lutyuv=u='val+2':v='val+6'",
  // Bright, saturated and crisp for comedy.
  Funny: ',eq=brightness=0.015:contrast=1.06:saturation=1.24',
  // Contrasty, slightly desaturated and cool for tension.
  Dramatic: ",eq=contrast=1.12:saturation=0.86:gamma=0.97,lutyuv=u='val+4':v='val-1'",
};

export function renderArgs(input: {
  source: string; target: string; from: number; duration: number; hasAudio: boolean; audioTrack?: number; muteOriginalAudio?: boolean; framing?: Options['framing'];
  faceCenter?: number; voice?: string; voiceSpeed: number; captions?: string; fonts?: string; quality: Options['quality']; look?: Look;
}) {
  const { source, target, from, duration, voice, voiceSpeed, captions, fonts, hasAudio, quality, faceCenter } = input;
  const look = input.look ?? 'Clean';
  const includeOriginal = hasAudio && !input.muteOriginalAudio;
  const endFade = Math.max(0, duration - 0.5).toFixed(3);
  // Lanczos scaling, sharpening and the romantic glow are reserved for High: on a phone they add 20–40% render time.
  const high = quality === 'High';
  const scaler = high ? 'lanczos' : 'bicubic';
  const center = (faceCenter ?? 0.5).toFixed(4);
  const normalized = '[0:V:0]fps=30,scale=trunc(iw*sar/2)*2:ih,setsar=1';
  const filter = input.framing === 'Fit with blur' ? [
    normalized + ',split=2[background][foreground]',
    '[background]scale=216:384:force_original_aspect_ratio=increase:force_divisible_by=2,crop=216:384,boxblur=12:2,scale=1080:1920[blur]',
    '[foreground]' + (faceCenter == null ? '' :
      "crop=w='min(iw,trunc(ih*0.7)*2)':h=ih:x='max(0,min(iw-ow,iw*" + center + "-ow/2))',") +
      'scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=' + scaler + '[subject]',
    '[blur][subject]overlay=(W-w)/2:(H-h)/2[base]',
  ] : [
    // Fill the 9:16 frame and slide the crop toward a consistently detected face, otherwise keep it centred.
    normalized + ',scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2:flags=' + scaler +
      ",crop=1080:1920:x='max(0,min(iw-ow,iw*" + center + "-ow/2))':y='(ih-oh)/2'" + (high ? ',unsharp=3:3:0.5:3:3:0' : '') + '[base]',
  ];
  if (look === 'Romantic' && high) {
    // A soft "dreamy" glow: a blurred low-resolution copy screened over the luma only.
    filter.push('[base]split=2[sharp][soft]',
      '[soft]scale=270:480:flags=fast_bilinear,gblur=sigma=5,scale=1080:1920:flags=fast_bilinear[glow]',
      '[sharp][glow]blend=c0_mode=screen:c0_opacity=0.17:c1_opacity=0:c2_opacity=0[graded]');
  } else filter.push('[base]null[graded]');
  filter.push('[graded]setsar=1' + grades[look] +
    (captions ? ",ass=filename='" + captions + "'" + (fonts ? ":fontsdir='" + fonts + "'" : '') : '') +
    ',fade=t=in:d=0.4,fade=t=out:st=' + endFade + ':d=0.5,format=yuv420p[v]');

  const stereo = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
  // Levelled to roughly -14 LUFS, the loudness short-video apps normalise to, with a peak limiter and fades
  // so clips never click. dynaudnorm costs a fraction of loudnorm, which resamples everything to 192 kHz.
  const master = 'dynaudnorm=f=250:g=15:p=0.71:m=6,alimiter=limit=0.89:level=0,' + stereo +
    ',afade=t=in:d=0.3,afade=t=out:st=' + endFade + ':d=0.5[a]';
  const original = '[0:a:' + (input.audioTrack ?? 0) + ']';
  if (voice) {
    // Clean up the narration: remove rumble, even out the level and add a touch of presence.
    const narration = '[1:a:0]' + tempo(voiceSpeed) + ',' + stereo +
      ',highpass=f=80,acompressor=threshold=0.125:ratio=3:attack=5:release=120:makeup=2,equalizer=f=3500:t=q:w=1:g=2,apad';
    if (includeOriginal) {
      // The scene audio ducks under the narrator and swells back between lines, so reactions stay audible.
      filter.push(narration + ',asplit=2[narration][key]',
        original + stereo + ',volume=0.7[bed]',
        '[bed][key]sidechaincompress=threshold=0.015:ratio=9:attack=20:release=450:makeup=1[ducked]',
        '[narration][ducked]amix=inputs=2:duration=first:normalize=0,' + master);
    } else filter.push(narration + ',' + master);
  } else if (includeOriginal) {
    filter.push(original + stereo + ',' + master);
  }
  const hasMix = Boolean(voice || includeOriginal);

  const rate = { High: { crf: '18', max: '12000k', preset: 'faster' }, Medium: { crf: '21', max: '6000k', preset: 'veryfast' },
    Fast: { crf: '23', max: '3500k', preset: 'ultrafast' } }[quality];
  return [
    '-y', '-hide_banner', '-filter_complex_threads', '2', '-ss', String(from), '-i', source,
    ...(voice ? ['-i', voice] : []),
    '-filter_complex', filter.join(';'), '-map', '[v]', ...(hasMix ? ['-map', '[a]'] : []),
    '-t', String(duration), '-c:v', 'libx264', '-preset', rate.preset, '-profile:v', 'high', '-g', '60',
    '-threads', '3', '-pix_fmt', 'yuv420p', '-crf', rate.crf, '-maxrate', rate.max,
    '-bufsize', String(parseInt(rate.max, 10) * 2) + 'k', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', target,
  ];
}

const stamp = (seconds: number) => {
  const n = Math.round(Math.max(0, seconds) * 100);
  return Math.floor(n / 360000) + ':' + [Math.floor(n / 6000) % 60, Math.floor(n / 100) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(n % 100).padStart(2, '0');
};
const escapeAss = (value: string) => value.replace(/[{}\\\r\n]/g, ' ').trim();

export function timedWords(captions: Caption[]): Caption[] {
  return captions.flatMap(line => {
    const words = line.text.trim().split(/\s+/).filter(Boolean);
    return words.map((text, index) => ({
      start: line.start + (line.end - line.start) * index / words.length,
      end: line.start + (line.end - line.start) * (index + 1) / words.length, text,
    }));
  });
}

/** Turns FFmpeg silencedetect log lines into the spans where someone is speaking. */
export function speechSpans(log: string, length: number): {start: number; end: number}[] {
  const spans: {start: number; end: number}[] = [];
  let cursor = 0;
  for (const match of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const at = Math.max(0, Number(match[2]));
    if (match[1] === 'start') {
      if (at - cursor > 0.05) spans.push({start: cursor, end: Math.min(at, length)});
      cursor = Infinity;
    } else cursor = at;
  }
  if (cursor < length - 0.05) spans.push({start: cursor, end: length});
  return spans.filter(span => span.end > span.start);
}

/**
 * Times every word of the known script against the spoken parts of the narration audio.
 * Words share speaking time by length, silences are skipped, and sentence ends snap to pauses.
 * This replaces a second speech-to-text pass, so captions always match the script exactly.
 */
export function alignScript(script: string, spans: {start: number; end: number}[], length: number): Caption[] {
  const words = script.trim().split(/\s+/).filter(Boolean);
  const speech = spans.length ? spans : [{start: 0, end: length}];
  if (!words.length) return [];
  const weight = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[,;:]$/.test(word) ? 2 : /[.!?…]$/.test(word) ? 3 : 0);
  const weights = words.map(weight);
  const total = weights.reduce((sum, value) => sum + value, 0);
  const talking = speech.reduce((sum, span) => sum + span.end - span.start, 0);
  const at = (fraction: number) => {
    let remaining = fraction * talking;
    for (const span of speech) {
      const size = span.end - span.start;
      if (remaining <= size + 1e-6) return span.start + remaining;
      remaining -= size;
    }
    return speech[speech.length - 1].end;
  };
  const starts = speech.map(span => span.start);
  const ends = speech.map(span => span.end);
  const nearest = (values: number[], target: number) => values.reduce((best, value) =>
    Math.abs(value - target) < Math.abs(best - target) ? value : best, Infinity);
  let used = 0;
  const timed: Caption[] = words.map((text, index) => {
    const start = at(used / total);
    used += weights[index];
    return {start, end: at(used / total), text};
  });
  // Snap sentence boundaries to the nearest real pause when it is close, then keep the order consistent.
  for (let i = 0; i < timed.length - 1; i++) {
    if (!/[.!?…,;:]$/.test(timed[i].text)) continue;
    const end = nearest(ends, timed[i].end);
    const start = nearest(starts, timed[i + 1].start);
    if (Math.abs(end - timed[i].end) < 0.45 && Math.abs(start - timed[i + 1].start) < 0.6 && start >= end) {
      timed[i].end = end;
      timed[i + 1].start = start;
    }
  }
  for (let i = 1; i < timed.length; i++) {
    timed[i].start = Math.max(timed[i].start, timed[i - 1].start + 0.02);
    timed[i - 1].end = Math.min(Math.max(timed[i - 1].end, timed[i - 1].start + 0.02), timed[i].start + 0.3);
  }
  return timed.filter(word => word.start < length).map(word => ({...word, end: Math.min(word.end, length)}));
}

function wordGroups(words: Caption[]): Caption[][] {
  const groups: Caption[][] = [];
  for (const word of words) {
    const group = groups[groups.length - 1];
    if (!group || group.length >= 5 || group.map(w => w.text).join(' ').length + word.text.length > 30 ||
        word.start - group[group.length - 1].end > 0.5 || word.end - group[0].start > 2.6 ||
        /[.!?,;:…]$/.test(group[group.length - 1].text)) groups.push([word]);
    else group.push(word);
  }
  return groups;
}

/** ASS colours are &HAABBGGRR. */
const lookColors: Record<Look, {highlight: string; hookText: string; hookBox: string; outline: string}> = {
  Clean: { highlight: '&H0037DFFF', hookText: '&H00FFFFFF', hookBox: '&H00151228', outline: '&H000A080B' },
  Romantic: { highlight: '&H00B98CFF', hookText: '&H00FFFFFF', hookBox: '&H007A3FD9', outline: '&H00281426' },
  Funny: { highlight: '&H0000E1FF', hookText: '&H00101010', hookBox: '&H0000D7FF', outline: '&H00000000' },
  Dramatic: { highlight: '&H004B4BFF', hookText: '&H00FFFFFF', hookBox: '&H00101010', outline: '&H00000000' },
};

export function subtitleFile(captions: Caption[], style: Options['subtitleStyle'], position: 'Lower' | 'Middle', duration: number, font = 'DejaVu Sans', hook?: string, look: Look = 'Clean'): string {
  const groups = wordGroups(captions);
  const colors = lookColors[look];
  const main = style === 'Yellow' ? '&H0037DFFF' : '&H00FFFFFF';
  const header = [
    '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1080', 'PlayResY: 1920', 'WrapStyle: 0', 'ScaledBorderAndShadow: yes',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,' + font + ',74,' + main + ',&H00FFFFFF,' + colors.outline + ',&H990A080B,-1,0,0,0,100,100,0,0,1,6,3,2,80,80,' + (position === 'Middle' ? '700' : '360') + ',1',
    'Style: Hook,' + font + ',64,' + colors.hookText + ',&H00FFFFFF,' + colors.hookBox + ',' + colors.hookBox + ',-1,0,0,0,100,100,0,0,3,16,0,8,90,90,220,1',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const line = (from: number, to: number, text: string) =>
    to - from >= 0.015 ? 'Dialogue: 0,' + stamp(from) + ',' + stamp(to) + ',Default,,0,0,0,,' + text : '';
  // The active word pops in slightly larger and settles, which reads well on phones.
  const pop = look === 'Clean' ? '' : '\\fscx114\\fscy114\\t(0,110,\\fscx100\\fscy100)';
  const events = groups.flatMap((group, index) => {
    const start = group[0].start;
    const next = groups[index + 1]?.[0].start ?? duration;
    const end = Math.min(duration, next, group[group.length - 1].end + 0.3);
    const words = group.map(word => escapeAss(word.text));
    if (style !== 'Karaoke') return [line(start, end, '{\\fad(60,0)}' + words.join(' '))];
    return group.map((word, active) => line(word.start, Math.min(end, group[active + 1]?.start ?? end),
      words.map((text, i) => i === active ? '{\\c' + colors.highlight + '&' + pop + '}' + text + '{\\r}' : text).join(' ')));
  });
  const opening = hook?.trim() ? 'Dialogue: 1,' + stamp(0.15) + ',' + stamp(Math.min(duration, 3.4)) +
    ',Hook,,0,0,0,,{\\fad(180,220)\\fscx92\\fscy92\\t(0,220,\\fscx100\\fscy100)}' + escapeAss(hook.slice(0, 90)) : '';
  return [...header, opening, ...events.filter(Boolean), ''].filter(Boolean).join('\n') + '\n';
}
